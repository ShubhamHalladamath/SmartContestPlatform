import base64
import json
import logging
import threading
import time
import cv2
import numpy as np
from app.config import get_settings
from app.features import face_match, face_count, device_detection, head_position, occupant_count, posture, liveness, voice_monitoring
from app.services.db_direct import update_proctoring_analysis, log_proctoring_event, get_contest_problems_summary

logger = logging.getLogger("kafka_consumer")
settings = get_settings()

_consumer_thread = None
_running = False

def decode_image_base64(base64_str: str):
    if not base64_str:
        return None
    try:
        if "," in base64_str:
            base64_str = base64_str.split(",")[1]
        img_bytes = base64.b64decode(base64_str)
        nparr = np.frombuffer(img_bytes, np.uint8)
        return cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    except Exception as exc:
        logger.error(f"Failed to decode frame from base64: {exc}")
        return None


def process_frame_message(data: dict):
    image_id = data.get("imageId")
    session_id = data.get("sessionId")
    contest_id = data.get("contestId")
    student_id = data.get("studentId")
    device_type = (data.get("deviceType") or "LAPTOP").upper()
    image_base64 = data.get("imageBase64")

    if not image_id or not session_id:
        return

    frame = decode_image_base64(image_base64)
    if frame is None:
        update_proctoring_analysis(
            image_id=image_id,
            session_id=session_id,
            risk_score=0.0,
            has_violation=False,
            face_detected=False,
            multiple_faces=False,
            phone_detected=False,
            analysis_result={"error": "Failed to decode image frame"},
            status="FAILED"
        )
        return

    risk = 0.0
    violations = []
    face_detected = None
    multiple_faces = None
    phone_detected = None
    raw_results = {}

    if device_type == "LAPTOP":
        # 1. Face Count
        fc_res = face_count.analyze(frame)
        raw_results["face_count"] = fc_res
        if fc_res.get("status") == "ok":
            count = fc_res.get("face_count", 0)
            face_detected = count > 0
            multiple_faces = count > 1
            if count == 0:
                risk += 40
                violations.append("No face detected in laptop camera")
            elif count > 1:
                risk += 50
                violations.append(f"Multiple faces detected in laptop camera ({count})")

        # 2. Face Match
        ref_emb = None
        try:
            from app.database import get_enrollment
            row = get_enrollment(str(session_id))
            if row and row.face_embedding:
                ref_emb = np.asarray(json.loads(row.face_embedding), dtype=np.float32)
        except Exception:
            pass

        if ref_emb is not None:
            fm_res = face_match.verify(frame, ref_emb)
            raw_results["face_match"] = fm_res
            if fm_res.get("status") == "ok" and not fm_res.get("matched", True):
                risk += 60
                sim = fm_res.get("similarity", 0.0)
                violations.append(f"Face does not match enrolled candidate (similarity {sim:.2f})")

        # 3. Devices (YOLO)
        dev_res = device_detection.analyze(frame)
        raw_results["device_detection"] = dev_res
        if dev_res.get("status") == "ok":
            phone_count = dev_res.get("cell_phone_count") or 0
            other_electronics = (dev_res.get("electronics_count") or 0) - (dev_res.get("laptop_count") or 0)
            phone_detected = phone_count > 0 or other_electronics > 0
            if phone_count > 0:
                risk += 50
                violations.append(f"Mobile phone visible in front camera ({phone_count})")
            elif other_electronics > 0:
                risk += 40
                violations.append("Unauthorized electronic device/screen visible in front camera")

        # 4. Passive Liveness & Static Photo Check (Run ONCE so MediaPipe graph never errors)
        live_res = liveness.analyze(frame, session_id=str(session_id))
        raw_results["liveness"] = live_res
        if live_res.get("static_photo_spoof"):
            risk += 60
            violations.append("Static photo spoof detected (zero micro-movement across consecutive frames)")

        # 5. Head Pose / Gaze Deflection (reusing cached liveness result)
        hp_res = head_position.analyze(frame, cached_liveness_result=live_res)
        raw_results["head_position"] = hp_res
        if hp_res.get("status") == "ok" and hp_res.get("looking_away"):
            risk += 15
            violations.append("Candidate looking away from the screen")
        elif (fc_res.get("face_count", 0) > 0) and live_res.get("status") == "invalid_face_count":
            # Candidate is in front of laptop but turned head away from camera (profile / turned away)
            risk += 15
            violations.append("Candidate looking away from the screen (head turned away)")

    elif device_type == "MOBILE_FRONT":
        # Phone selfie check
        fc_res = face_count.analyze(frame)
        raw_results["face_count"] = fc_res
        if fc_res.get("status") == "ok":
            count = fc_res.get("face_count", 0)
            face_detected = count > 0
            multiple_faces = count > 1
            if count > 0:
                risk += 60
                violations.append(f"Person detected in phone selfie check ({count})")

    else:
        # Phone room back camera (Workstation & Room Monitoring)
        occ_res = occupant_count.analyze_occupants(frame)
        raw_results["occupant_count"] = occ_res
        if occ_res.get("status") == "ok":
            count = occ_res.get("occupant_count", 0)
            face_detected = count > 0
            multiple_faces = count > 1
            if count == 0:
                risk += 30
                violations.append("No person visible in the room camera view")
            elif count > 1:
                risk += 50
                violations.append(f"Multiple people detected in the room ({count})")

        dev_res = device_detection.analyze(frame)
        raw_results["device_detection"] = dev_res
        if dev_res.get("status") == "ok":
            phone_count = dev_res.get("cell_phone_count") or 0
            laptop_count = dev_res.get("laptop_count") or 0
            tv_count = dev_res.get("tv_count") or 0
            phone_detected = phone_count > 0 or tv_count > 0

            # 1. Multiple Laptops / Screens Check (Secondary laptops)
            if laptop_count > 1:
                risk += 45
                violations.append(f"Multiple laptops/screens detected in room camera ({laptop_count})")

            # 2. Extra Phone or Other Electronic Device
            if phone_count > 0:
                risk += 50
                violations.append(f"Extra mobile phone detected in the room ({phone_count})")
            if tv_count > 0:
                risk += 40
                violations.append(f"External monitor / TV screen detected in the room ({tv_count})")

        pos_res = posture.analyze(frame)
        raw_results["posture"] = pos_res
        if pos_res.get("status") == "ok" and pos_res.get("posture") == "standing":
            risk += 10
            violations.append("Candidate appears to be standing/moving in the room")

    analysis_payload = {
        "riskScore": min(100.0, risk),
        "violations": violations,
        "raw": raw_results
    }

    # Direct MySQL update
    update_proctoring_analysis(
        image_id=image_id,
        session_id=session_id,
        risk_score=min(100.0, risk),
        has_violation=risk > 0,
        face_detected=face_detected,
        multiple_faces=multiple_faces,
        phone_detected=phone_detected,
        analysis_result=analysis_payload,
        status="COMPLETED"
    )

    # If severe violation, log event directly
    if violations and student_id and contest_id:
        log_proctoring_event(
            session_id=session_id,
            student_id=student_id,
            contest_id=contest_id,
            event_type="AI_VIOLATION_FLAGGED",
            metadata=f"[{device_type}] " + "; ".join(violations)
        )


def process_audio_message(data: dict):
    session_id = data.get("sessionId")
    student_id = data.get("studentId")
    contest_id = data.get("contestId")
    transcript = data.get("transcript")
    audio_base64 = data.get("audioBase64")

    if not session_id or (not transcript and not audio_base64):
        return

    audio_bytes = None
    if audio_base64:
        try:
            if "," in audio_base64:
                audio_base64 = audio_base64.split(",")[1]
            audio_bytes = base64.b64decode(audio_base64)
        except Exception as exc:
            logger.error(f"Failed to decode audio base64: {exc}")

    # Fetch problem context for contest
    contest_context = ""
    if contest_id:
        contest_context = get_contest_problems_summary(contest_id)

    # Analyze audio or transcript using Faster-Whisper + Ollama LLM
    result = voice_monitoring.analyze_audio_or_transcript(
        audio_bytes=audio_bytes,
        client_transcript=transcript,
        contest_context=contest_context
    )

    if student_id and contest_id:
        transcript_text = result.get("transcript") or transcript or ""
        if result.get("is_cheating"):
            reason = result.get("reason", "DSA cheating intent detected")
            quote = result.get("flagged_quote") or transcript_text
            metadata_str = f"Intent: {result.get('intent')}, Reason: {reason}, Spoken: '{quote}'"
            log_proctoring_event(
                session_id=session_id,
                student_id=student_id,
                contest_id=contest_id,
                event_type="VOICE_DSA_CHEATING",
                metadata=metadata_str
            )
        elif transcript_text:
            metadata_str = f"Intent: {result.get('intent', 'NORMAL')}, Spoken: '{transcript_text}'"
            log_proctoring_event(
                session_id=session_id,
                student_id=student_id,
                contest_id=contest_id,
                event_type="VOICE_TRANSCRIPT",
                metadata=metadata_str
            )


def kafka_worker_loop():
    global _running
    if not settings.kafka_enabled:
        logger.info("Kafka consumer disabled in configuration.")
        return

    try:
        from kafka import KafkaConsumer
    except ImportError:
        logger.warning("kafka-python-ng not installed; skipping Kafka consumer.")
        return

    topics = ["proctor-frames", "proctor-audio", "proctor-liveness"]
    logger.info(f"Starting Kafka consumer for topics {topics} on {settings.kafka_bootstrap_servers}...")

    while _running:
        try:
            consumer = KafkaConsumer(
                *topics,
                bootstrap_servers=settings.kafka_bootstrap_servers.split(","),
                group_id=settings.kafka_consumer_group,
                value_deserializer=lambda m: json.loads(m.decode("utf-8")),
                auto_offset_reset="latest",
                enable_auto_commit=True,
                session_timeout_ms=30000,
                max_poll_records=10,
            )
            logger.info("Kafka Consumer connected successfully.")

            for message in consumer:
                if not _running:
                    break
                try:
                    topic = message.topic
                    payload = message.value
                    if topic == "proctor-frames":
                        process_frame_message(payload)
                    elif topic == "proctor-audio":
                        process_audio_message(payload)
                    elif topic == "proctor-liveness":
                        logger.info(f"Received liveness event: {payload}")
                except Exception as exc:
                    logger.error(f"Error processing message from topic {message.topic}: {exc}")

        except Exception as exc:
            logger.warning(f"Kafka connection error ({exc}). Retrying in 5 seconds...")
            time.sleep(5)


def start_kafka_consumer():
    global _consumer_thread, _running
    if _consumer_thread is not None and _consumer_thread.is_alive():
        return
    _running = True
    _consumer_thread = threading.Thread(target=kafka_worker_loop, daemon=True, name="KafkaProctoringConsumer")
    _consumer_thread.start()


def stop_kafka_consumer():
    global _running
    _running = False
