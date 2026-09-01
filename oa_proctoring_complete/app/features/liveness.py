import math
import numpy as np
from app.services.inference import face_mesh
from app.config import get_settings

settings = get_settings()

# MediaPipe FaceMesh landmark indices.
LEFT_EYE = [33, 160, 158, 133, 153, 144]
RIGHT_EYE = [362, 385, 387, 263, 373, 380]
NOSE = 1
LEFT_EYE_CORNER = 33
RIGHT_EYE_CORNER = 263

# In-memory history for passive micro-movement temporal variance check
_session_landmark_history = {}

def _point(landmark, width, height):
    return np.array(
        [landmark.x * width, landmark.y * height],
        dtype=np.float32,
    )

def _distance(a, b):
    return float(np.linalg.norm(a - b))

def _ear(points):
    vertical_1 = _distance(points[1], points[5])
    vertical_2 = _distance(points[2], points[4])
    horizontal = _distance(points[0], points[3])

    if horizontal == 0:
        return 0.0

    return (vertical_1 + vertical_2) / (2.0 * horizontal)

def _yaw_degrees(landmarks, width, height):
    left = _point(landmarks[LEFT_EYE_CORNER], width, height)
    right = _point(landmarks[RIGHT_EYE_CORNER], width, height)
    nose = _point(landmarks[NOSE], width, height)

    eye_mid = (left + right) / 2.0
    eye_width = _distance(left, right)

    if eye_width == 0:
        return 0.0

    return float(
        ((nose[0] - eye_mid[0]) / eye_width) * 90.0
    )


def check_passive_temporal_variance(session_id: str, landmarks_array: np.ndarray) -> bool:
    """
    Checks if landmarks are unnaturally static (static printed photo held in front of camera).
    Returns True if a static photo spoof is suspected.
    """
    if not session_id or landmarks_array is None:
        return False

    history = _session_landmark_history.setdefault(str(session_id), [])
    history.append(landmarks_array)
    if len(history) > 5:
        history.pop(0)

    if len(history) >= 3:
        # Calculate coordinate variance across the recent frames
        variances = []
        for i in range(1, len(history)):
            diff = np.linalg.norm(history[i] - history[i - 1], axis=1)
            variances.append(float(np.mean(diff)))

        avg_variance = sum(variances) / len(variances)
        # If mean landmark displacement is < 0.15 pixels across 3+ frames, candidate is static photo
        if avg_variance < 0.15:
            return True

    return False


def analyze(frame, session_id: str = None):
    mesh = face_mesh()

    if mesh is None:
        return {
            "status": "model_unavailable",
            "face_count": 0,
            "ear": None,
            "yaw": None,
            "static_photo_spoof": False,
        }

    try:
        rgb = frame[:, :, ::-1]
        result = mesh.process(rgb)
    except Exception as exc:
        return {
            "status": "inference_error",
            "message": str(exc),
            "face_count": 0,
            "ear": None,
            "yaw": None,
            "static_photo_spoof": False,
        }

    faces = result.multi_face_landmarks or []

    if len(faces) != 1:
        return {
            "status": "invalid_face_count",
            "face_count": len(faces),
            "ear": None,
            "yaw": None,
            "static_photo_spoof": False,
        }

    height, width = frame.shape[:2]
    landmarks = faces[0].landmark

    left_eye = [
        _point(landmarks[i], width, height)
        for i in LEFT_EYE
    ]

    right_eye = [
        _point(landmarks[i], width, height)
        for i in RIGHT_EYE
    ]

    ear = (
        _ear(left_eye) +
        _ear(right_eye)
    ) / 2.0

    yaw = _yaw_degrees(
        landmarks,
        width,
        height,
    )

    # Key landmark points for temporal movement check: nose, eyes, mouth corners
    key_indices = [1, 33, 263, 61, 291, 199]
    key_points = np.array([
        _point(landmarks[idx], width, height) for idx in key_indices
    ])

    static_spoof = check_passive_temporal_variance(session_id, key_points) if session_id else False

    return {
        "status": "ok",
        "face_count": 1,
        "ear": round(float(ear), 4),
        "yaw": round(float(yaw), 2),
        "eye_closed": bool(ear < settings.blink_ear_threshold),
        "static_photo_spoof": static_spoof,
    }


def initial_status():
    return {
        "blink_count": 0,
        "blink_confirmed": False,
        "head_turn_confirmed": False,
        "live": False,
        "status": "challenge_required",
    }
