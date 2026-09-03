from pathlib import Path
from typing import Optional

import json
import numpy as np
import cv2

from fastapi import (
    FastAPI,
    UploadFile,
    File,
    Form,
    HTTPException,
    Request,
)

from fastapi.middleware.cors import (
    CORSMiddleware
)

from fastapi.responses import (
    FileResponse
)

def _json_clean(obj):
    if hasattr(obj, 'tolist'):
        return obj.tolist()
    if hasattr(obj, 'item'):
        return obj.item()
    if isinstance(obj, dict):
        return {k: _json_clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_json_clean(v) for v in obj]
    return obj

from .config import get_settings

from .database import (
    init_db,
    save_enrollment,
    get_enrollment,
    save_tick,
    get_results,
    mark_liveness_passed,
    is_liveness_passed,
)

from .features import (
    face_match,
    liveness,
    face_count,
    device_detection,
    head_position,
    voice_monitoring,
    occupant_count,
    posture,
    typing_writing,
)
from .services.kafka_consumer import start_kafka_consumer, stop_kafka_consumer
from .services.db_direct import get_db_engine


settings = get_settings()


# ============================================================
# APP
# ============================================================

app = FastAPI(
    title="OA Proctoring Server",
    version="2.2.0",
)


# ============================================================
# CORS
# ============================================================

app.add_middleware(
    CORSMiddleware,

    allow_origins=
        settings.cors_origin_list,

    allow_credentials=False,

    allow_methods=["*"],

    allow_headers=["*"],
)


# ============================================================
# STARTUP / SHUTDOWN
# ============================================================

@app.on_event("startup")
def startup():
    Path("data").mkdir(exist_ok=True)
    init_db()
    # Try initializing direct MySQL connection and Kafka worker
    try:
        get_db_engine()
    except Exception as e:
        print(f"[WARN] Direct DB engine not connected yet: {e}")

    try:
        start_kafka_consumer()
    except Exception as e:
        print(f"[WARN] Kafka consumer not started: {e}")


@app.on_event("shutdown")
def shutdown():
    try:
        stop_kafka_consumer()
    except Exception:
        pass


# ============================================================
# AUTH
# ============================================================

def check_auth(
    request: Request
):

    if settings.api_key:

        if (
            request.headers.get(
                "X-API-Key"
            )
            != settings.api_key
        ):

            raise HTTPException(
                status_code=401,
                detail="Invalid API key",
            )


# ============================================================
# IMAGE
# ============================================================

async def read_image(
    upload: Optional[UploadFile]
):

    if upload is None:

        return None


    raw = await upload.read()


    if (
        len(raw)
        >
        settings.max_image_mb
        * 1024
        * 1024
    ):

        raise HTTPException(
            status_code=413,
            detail="Image is too large.",
        )


    frame = cv2.imdecode(
        np.frombuffer(
            raw,
            np.uint8
        ),
        cv2.IMREAD_COLOR,
    )


    if frame is None:

        raise HTTPException(
            status_code=400,
            detail="Invalid image.",
        )


    return frame


# ============================================================
# AUDIO
# ============================================================

async def read_audio(
    upload: Optional[UploadFile]
):

    if upload is None:

        return None


    raw = await upload.read()


    if (
        len(raw)
        >
        settings.max_audio_mb
        * 1024
        * 1024
    ):

        raise HTTPException(
            status_code=413,
            detail="Audio is too large.",
        )


    return raw


# ============================================================
# REFERENCE EMBEDDING
# ============================================================

def reference_embedding(session_id):
    row = get_enrollment(session_id)
    if row and row.face_embedding:
        return np.asarray(json.loads(row.face_embedding), dtype=np.float32)

    # Resilient Auto-Enrollment: Look up stored demo verification photos in MySQL
    try:
        from app.services.db_direct import get_engine
        import cv2
        from app.services.inference import face_model
        from sqlalchemy import text
        engine = get_engine()
        if engine:
            with engine.connect() as conn:
                res = conn.execute(
                    text("SELECT image_data FROM proctoring_images WHERE session_id = :sid AND capture_type = 'DEMO' ORDER BY id ASC LIMIT 1"),
                    {"sid": session_id}
                ).fetchone()
                if res and res[0]:
                    img_bytes = res[0]
                    nparr = np.frombuffer(img_bytes, np.uint8)
                    frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                    if frame is not None:
                        fmodel = face_model()
                        if fmodel:
                            faces = fmodel.get(frame)
                            if faces and len(faces) > 0:
                                emb = np.asarray(faces[0].embedding, dtype=np.float32)
                                try:
                                    from app.database import create_enrollment
                                    create_enrollment(session_id, [emb.tolist()])
                                except Exception:
                                    pass
                                return emb
    except Exception as exc:
        print(f"[WARN] Auto-enrollment from DB demo photo failed: {exc}")

    return None


# ============================================================
# HOME
# ============================================================

@app.get("/")
def home():

    return FileResponse(
        "app/static/index.html"
    )


# ============================================================
# HEALTH
# ============================================================

@app.get(
    "/api/v1/health"
)
def health():

    return {
        "status": "ok",
        "server": "macbook",
        "version": "2.1.0",
    }


# ============================================================
# IMMEDIATE DEMO PHOTO FACE VERIFICATION
# ============================================================

@app.post("/api/v1/verify-face")
async def verify_face(
    image_file: UploadFile = File(...)
):
    try:
        frame = await read_image(image_file)
        if frame is None:
            return {"ok": False, "face_count": 0, "message": "Failed to decode image data"}

        face_res = face_count.analyze(frame)
        count = face_res.get("face_count")
        if count is None or count == 0:
            return {
                "ok": False,
                "face_count": 0,
                "message": "Rejected: No face detected. Please face the camera directly in good lighting."
            }
        elif count == 1:
            return {
                "ok": True,
                "face_count": 1,
                "message": "Valid: Exactly one person detected."
            }
        else:
            return {
                "ok": False,
                "face_count": count,
                "message": f"Rejected: Multiple people ({count}) detected in frame. Exactly 1 person must be visible."
            }
    except Exception as exc:
        return {"ok": False, "face_count": 0, "message": f"Verification error: {exc}"}



# ============================================================
# ENROLLMENT
# ============================================================

@app.post(
    "/api/v1/enroll"
)
async def enroll(

    request: Request,

    session_id: str = Form(...),

    image_file: UploadFile =
        File(...),

):

    check_auth(request)


    try:

        # ----------------------------------------------------
        # Capture reference image
        # ----------------------------------------------------

        frame = await read_image(
            image_file
        )


        # ----------------------------------------------------
        # Extract ArcFace embedding
        # ----------------------------------------------------

        embedding, face_info = (
            face_match.enroll(
                frame
            )
        )


        if embedding is None:

            return {

                "ok": False,

                "session_id":
                    session_id,

                "face_embedding_stored":
                    False,

                "face_info":
                    face_info,

                "message":
                    (
                        "Enrollment failed. "
                        "Exactly one face must be visible."
                    ),
            }


        # ----------------------------------------------------
        # Initial landmark analysis only.
        #
        # IMPORTANT:
        # This is NOT liveness PASS.
        # Actual PASS happens after the browser completes
        # blink + head-turn challenge.
        # ----------------------------------------------------

        initial_liveness = (
            liveness.analyze(
                frame
            )
        )


        save_enrollment(

            session_id,

            embedding,

            initial_liveness,

        )


        return {

            "ok": True,

            "session_id":
                session_id,

            "face_embedding_stored":
                True,

            "face_info":
                face_info,

            "initial_liveness":
                initial_liveness,

            "liveness_passed":
                False,

            "message":
                "Face enrolled. Complete liveness challenge.",

        }


    except HTTPException:

        raise


    except Exception as exc:

        print(
            "[ENROLL ERROR]",
            repr(exc)
        )


        raise HTTPException(

            status_code=500,

            detail=
                f"Enrollment failed: {exc}",

        )


# ============================================================
# LIVENESS FRAME
# ============================================================

@app.post(
    "/api/v1/liveness/frame"
)
async def liveness_frame(

    request: Request,

    session_id: str =
        Form(...),

    tick_id: str =
        Form(...),

    laptop_frame: UploadFile =
        File(...),

):

    check_auth(request)


    try:

        # ----------------------------------------------------
        # Make sure enrollment exists
        # ----------------------------------------------------

        enrollment = get_enrollment(session_id)


        if enrollment is None:

            raise HTTPException(

                status_code=400,

                detail=
                    "Session is not enrolled.",

            )


        # ----------------------------------------------------
        # If already passed, don't need to challenge again.
        # ----------------------------------------------------

        if is_liveness_passed(
            session_id
        ):

            return {

                "ok": True,

                "session_id":
                    session_id,

                "tick_id":
                    tick_id,

                "liveness": {

                    "live": True,

                    "status":
                        "passed",

                    "message":
                        "Liveness already passed.",

                },

            }


        frame = await read_image(
            laptop_frame
        )


        result = (
            liveness.analyze(
                frame
            )
        )


        return {

            "ok": True,

            "session_id":
                session_id,

            "tick_id":
                tick_id,

            "liveness":
                result,

        }


    except HTTPException:

        raise


    except Exception as exc:

        print(
            "[LIVENESS ERROR]",
            repr(exc)
        )


        raise HTTPException(

            status_code=500,

            detail=
                f"Liveness failed: {exc}",

        )


# ============================================================
# LIVENESS COMPLETE
# ============================================================

@app.post(
    "/api/v1/liveness/complete"
)
async def liveness_complete(

    request: Request,

    session_id: str =
        Form(...),

    blink_count: int =
        Form(...),

    head_turn_confirmed: bool =
        Form(...),

):

    check_auth(request)


    # --------------------------------------------------------
    # Validate enrollment
    # --------------------------------------------------------

    enrollment = get_enrollment(session_id)


    if enrollment is None:

        raise HTTPException(

            status_code=400,

            detail=
                "Session is not enrolled.",

        )


    # --------------------------------------------------------
    # Validate challenge
    # --------------------------------------------------------

    blink_ok = blink_count >= 2


    head_ok = head_turn_confirmed is True


    if not blink_ok:

        raise HTTPException(

            status_code=400,

            detail=
                "Liveness failed: two blinks required.",

        )


    if not head_ok:

        raise HTTPException(

            status_code=400,

            detail=
                "Liveness failed: head turn required.",

        )


    # --------------------------------------------------------
    # THIS is the important part.
    #
    # Persist liveness PASS to the session.
    # --------------------------------------------------------

    details = {

        "status":
            "passed",

        "live":
            True,

        "blink_count":
            blink_count,

        "head_turn_confirmed":
            True,

        "message":
            "Active liveness challenge passed.",

    }


    mark_liveness_passed(

        session_id,

        details,

    )


    return {

        "ok": True,

        "session_id":
            session_id,

        "liveness": details,

    }


# ============================================================
# DEVICE DETECTION FLAGS (camera-context-specific)
# ============================================================

def with_laptop_electronics_violation(device_result):

    if device_result.get("status") != "ok":

        return {
            **device_result,
            "electronics_violation": None,
        }

    return {
        **device_result,
        "electronics_violation":
            bool(device_result.get("electronics_detected")),
    }


def with_phone_device_flags(device_result):

    if device_result.get("status") != "ok":

        return {
            **device_result,
            "extra_phone_detected": None,
            "laptop_visible": None,
            "multiple_laptops": None,
        }

    laptop_count = device_result.get("laptop_count") or 0

    return {
        **device_result,
        "extra_phone_detected":
            (device_result.get("cell_phone_count") or 0) > 0,
        "laptop_visible":
            laptop_count == 1,
        "multiple_laptops":
            laptop_count > 1,
    }


# ============================================================
# CONTINUOUS TICK
# ============================================================

@app.post(
    "/api/v1/tick"
)
async def tick(

    request: Request,

    session_id: str =
        Form(...),

    tick_id: str =
        Form(...),

    laptop_frame:
        Optional[UploadFile] =
        File(None),

    phone_frame:
        Optional[UploadFile] =
        File(None),

    phone_selfie_frame:
        Optional[UploadFile] =
        File(None),

    audio_file:
        Optional[UploadFile] =
        File(None),

):

    check_auth(request)


    laptop = await read_image(
        laptop_frame
    )


    phone = await read_image(
        phone_frame
    )


    phone_selfie = await read_image(
        phone_selfie_frame
    )


    audio = await read_audio(
        audio_file
    )


    # --------------------------------------------------------
    # SESSION LIVENESS STATE
    # --------------------------------------------------------
    enrollment = get_enrollment(session_id)

    session_liveness_passed = (
        enrollment is not None
        and int(enrollment.liveness_passed or 0) == 1
    )


    # ========================================================
    # LAPTOP
    # ========================================================

    laptop_result = None


    if laptop is not None:

        # ----------------------------------------------------
        # Current-frame landmark analysis
        # ----------------------------------------------------

        current_liveness = (
            liveness.analyze(
                laptop
            )
        )


        # ----------------------------------------------------
        # IMPORTANT:
        #
        # Continuous liveness is based on the successful
        # active challenge already completed for this session.
        #
        # Therefore it stays PASS.
        # ----------------------------------------------------

        continuous_liveness = {

            "live":
                session_liveness_passed,

            "status":
                (
                    "passed"
                    if session_liveness_passed
                    else "not_passed"
                ),

            "message":
                (
                    "Active liveness challenge passed."
                    if session_liveness_passed
                    else "Liveness challenge not completed."
                ),

            # Current frame information is still useful.
            "current_frame":
                current_liveness,

        }


        laptop_result = {

            # ------------------------------------------------
            # Face match
            # ------------------------------------------------

            "face_match":
                (
                    face_match.verify(
                        laptop,
                        reference_embedding(
                            session_id
                        ),
                    )
                    if settings.enable_face_match
                    else {
                        "status":
                            "disabled"
                    }
                ),


            # ------------------------------------------------
            # LIVENESS
            # ------------------------------------------------

            "liveness":
                continuous_liveness,


            # ------------------------------------------------
            # Face count
            # ------------------------------------------------

            "face_count":
                (
                    face_count.analyze(
                        laptop
                    )
                    if settings.enable_face_count
                    else {
                        "status":
                            "disabled"
                    }
                ),


            # ------------------------------------------------
            # Head
            # ------------------------------------------------

            "head_position":
                (
                    head_position.analyze(
                        laptop,
                        cached_liveness_result=current_liveness
                    )
                    if settings.enable_head_position
                    else {
                        "status":
                            "disabled"
                    }
                ),


            # ------------------------------------------------
            # Devices
            #
            # The laptop camera should only ever see the
            # candidate's face. Any electronic device visible
            # here (phone, second laptop, external monitor) is
            # a violation.
            # ------------------------------------------------

            "device_detection":
                (
                    with_laptop_electronics_violation(
                        device_detection.analyze(
                            laptop
                        )
                    )
                    if settings.enable_device_detection
                    else {
                        "status":
                            "disabled"
                    }
                ),

        }


        save_tick(

            session_id,

            tick_id,

            "laptop",

            laptop_result,

        )


    # ========================================================
    # PHONE
    # ========================================================

    phone_result = None


    if phone is not None:

        phone_result = {

            "occupant_count":
                (
                    occupant_count.analyze_occupants(
                        phone
                    )
                    if settings.enable_occupant_count
                    else {
                        "status":
                            "disabled"
                    }
                ),

            "device_detection":
                (
                    with_phone_device_flags(
                        device_detection.analyze(
                            phone
                        )
                    )
                    if settings.enable_device_detection
                    else {
                        "status":
                            "disabled"
                    }
                ),

            "posture":
                (
                    posture.analyze(
                        phone
                    )
                    if settings.enable_posture
                    else {
                        "status":
                            "disabled"
                    }
                ),

            "head_position":
                (
                    head_position.analyze(
                        phone,
                        yaw_threshold=
                            settings.phone_head_turn_yaw_threshold,
                    )
                    if settings.enable_head_position
                    else {
                        "status":
                            "disabled"
                    }
                ),

            "typing_writing":
                (
                    typing_writing.analyze(
                        phone
                    )
                    if settings.enable_typing_writing
                    else {
                        "status":
                            "disabled"
                    }
                ),

        }


        save_tick(

            session_id,

            tick_id,

            "phone",

            phone_result,

        )


    # ========================================================
    # PHONE SELFIE CHECK
    #
    # Periodically the phone flips to its front camera and
    # sends a single selfie frame instead of the room frame.
    # This is evaluated for person-count ONLY, to catch a
    # substitute test-taker holding the phone.
    # ========================================================

    phone_selfie_result = None


    if phone_selfie is not None:

        phone_selfie_result = (

            face_count.analyze(
                phone_selfie
            )

            if settings.enable_selfie_check

            else {
                "status":
                    "disabled"
            }

        )


        save_tick(

            session_id,

            tick_id,

            "phone_selfie",

            phone_selfie_result,

        )


    # ========================================================
    # AUDIO
    # ========================================================

    audio_result = None


    if audio is not None:

        audio_result = (

            voice_monitoring.analyze(
                audio
            )

            if settings.enable_voice_monitoring

            else {
                "status":
                    "disabled"
            }

        )


        save_tick(

            session_id,

            tick_id,

            "audio",

            audio_result,

        )


    # ========================================================
    # RESPONSE
    # ========================================================

    return _json_clean({

        "ok":
            True,

        "session_id":
            session_id,

        "tick_id":
            tick_id,

        "liveness_passed":
            session_liveness_passed,

        "laptop":
            laptop_result,

        "phone":
            phone_result,

        "phone_selfie":
            phone_selfie_result,

        "audio":
            audio_result,

    })


# ============================================================
# AUDIO / VOICE MONITORING
# ============================================================

@app.post("/api/v1/audio/analyze")
async def analyze_audio(
    request: Request,
    session_id: str = Form(...),
    contest_id: Optional[int] = Form(None),
    student_id: Optional[int] = Form(None),
    transcript: Optional[str] = Form(None),
    audio_file: Optional[UploadFile] = File(None),
):
    check_auth(request)
    audio_bytes = await read_audio(audio_file)
    contest_context = ""
    if contest_id:
        try:
            from .services.db_direct import get_contest_problems_summary
            contest_context = get_contest_problems_summary(contest_id)
        except Exception:
            pass

    analysis = voice_monitoring.analyze_audio_or_transcript(
        audio_bytes=audio_bytes,
        client_transcript=transcript,
        contest_context=contest_context,
    )

    if analysis.get("is_cheating") and student_id and contest_id:
        try:
            from .services.db_direct import log_proctoring_event
            reason = analysis.get("reason", "DSA cheating intent detected")
            quote = analysis.get("flagged_quote", "")
            log_proctoring_event(
                session_id=int(session_id),
                student_id=int(student_id),
                contest_id=int(contest_id),
                event_type="VOICE_DSA_CHEATING",
                metadata=f"Intent: {analysis.get('intent')}, Reason: {reason}, Quote: '{quote}'"
            )
        except Exception as exc:
            print(f"[WARN] Failed to log direct proctoring event: {exc}")

    return {
        "ok": True,
        "session_id": session_id,
        "analysis": analysis,
    }


# ============================================================
# RESULTS
# ============================================================

@app.get(
    "/api/v1/results/{session_id}"
)
def results(
    session_id: str
):

    return {

        "session_id":
            session_id,

        "results":
            get_results(
                session_id
            ),

    }


# ============================================================
# RUN DIRECTLY
# ============================================================

if __name__ == "__main__":

    import uvicorn

    uvicorn.run(

        "app.main:app",

        host=settings.host,

        port=settings.port,

        reload=settings.debug,

    )