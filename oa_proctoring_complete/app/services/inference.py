from functools import lru_cache
import numpy as np
from app.config import get_settings

settings = get_settings()

@lru_cache
def face_model():
    if not settings.enable_face_match:
        return None

    try:
        from insightface.app import FaceAnalysis

        model = FaceAnalysis(
            name="buffalo_l",
            providers=settings.provider_list,
        )

        # CPU/CoreML-independent context. InsightFace uses the
        # execution providers supplied above.
        model.prepare(ctx_id=0, det_size=(640, 640))
        return model

    except Exception as exc:
        print(f"[WARN] InsightFace unavailable: {exc}")
        return None

@lru_cache
def object_model():
    if not settings.enable_device_detection:
        return None

    try:
        from ultralytics import YOLO
        return YOLO("yolov8n.pt")
    except Exception as exc:
        print(f"[WARN] YOLO unavailable: {exc}")
        return None

@lru_cache
def face_mesh():
    if not settings.enable_liveness and not settings.enable_head_position:
        return None

    try:
        import mediapipe as mp

        return mp.solutions.face_mesh.FaceMesh(
            static_image_mode=True,
            max_num_faces=5,
            refine_landmarks=True,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5,
        )
    except Exception as exc:
        print(f"[WARN] MediaPipe FaceMesh unavailable: {exc}")
        return None

@lru_cache
def pose_model():
    if not settings.enable_posture:
        return None

    try:
        import mediapipe as mp

        return mp.solutions.pose.Pose(
            static_image_mode=True,
            model_complexity=1,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5,
        )
    except Exception as exc:
        print(f"[WARN] MediaPipe Pose unavailable: {exc}")
        return None

def cosine_similarity(a, b):
    a = np.asarray(a, dtype=np.float32)
    b = np.asarray(b, dtype=np.float32)

    denom = np.linalg.norm(a) * np.linalg.norm(b)

    if denom == 0:
        return 0.0

    return float(np.dot(a, b) / denom)
