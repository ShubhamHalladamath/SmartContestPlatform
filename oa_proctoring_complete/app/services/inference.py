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

import threading

face_mesh_lock = threading.Lock()
pose_lock = threading.Lock()

_face_mesh_instance = None
_pose_instance = None

def face_mesh():
    global _face_mesh_instance
    if not settings.enable_liveness and not settings.enable_head_position:
        return None

    if _face_mesh_instance is None:
        try:
            import mediapipe as mp

            _face_mesh_instance = mp.solutions.face_mesh.FaceMesh(
                static_image_mode=True,
                max_num_faces=5,
                refine_landmarks=True,
                min_detection_confidence=0.5,
                min_tracking_confidence=0.5,
            )
        except Exception as exc:
            print(f"[WARN] MediaPipe FaceMesh unavailable: {exc}")
            return None
    return _face_mesh_instance

def reset_face_mesh():
    global _face_mesh_instance
    try:
        if _face_mesh_instance is not None:
            _face_mesh_instance.close()
    except Exception:
        pass
    _face_mesh_instance = None

def pose_model():
    global _pose_instance
    if not settings.enable_posture:
        return None

    if _pose_instance is None:
        try:
            import mediapipe as mp

            _pose_instance = mp.solutions.pose.Pose(
                static_image_mode=True,
                model_complexity=1,
                min_detection_confidence=0.5,
                min_tracking_confidence=0.5,
            )
        except Exception as exc:
            print(f"[WARN] MediaPipe Pose unavailable: {exc}")
            return None
    return _pose_instance

def reset_pose_model():
    global _pose_instance
    try:
        if _pose_instance is not None:
            _pose_instance.close()
    except Exception:
        pass
    _pose_instance = None

def cosine_similarity(a, b):
    a = np.asarray(a, dtype=np.float32)
    b = np.asarray(b, dtype=np.float32)

    denom = np.linalg.norm(a) * np.linalg.norm(b)

    if denom == 0:
        return 0.0

    return float(np.dot(a, b) / denom)
