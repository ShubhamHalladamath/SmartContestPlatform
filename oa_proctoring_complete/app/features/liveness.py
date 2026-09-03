import math
import numpy as np
from app.services.inference import face_mesh, face_mesh_lock, reset_face_mesh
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

def _pitch_degrees(landmarks, width, height):
    # Forehead top: 10, Nose tip: 1, Chin bottom: 152
    forehead = _point(landmarks[10], width, height)
    nose = _point(landmarks[NOSE], width, height)
    chin = _point(landmarks[152], width, height)

    face_h = _distance(forehead, chin)
    if face_h == 0:
        return 0.0

    # Midpoint of forehead to chin
    face_mid_y = (forehead[1] + chin[1]) / 2.0
    # Downward pitch causes nose tip to drop relative to center
    pitch_val = ((nose[1] - face_mid_y) / face_h) * 100.0
    return float(pitch_val)

def _check_gaze(landmarks, width, height):
    """
    Checks horizontal iris position within eye corners using refined landmarks.
    Left eye: 33 (outer), 133 (inner), 468 (iris center)
    Right eye: 362 (inner), 263 (outer), 473 (iris center)
    """
    try:
        left_outer = _point(landmarks[33], width, height)
        left_inner = _point(landmarks[133], width, height)
        left_iris = _point(landmarks[468], width, height)

        right_inner = _point(landmarks[362], width, height)
        right_outer = _point(landmarks[263], width, height)
        right_iris = _point(landmarks[473], width, height)

        w_left = max(1.0, abs(left_inner[0] - left_outer[0]))
        ratio_left = (left_iris[0] - min(left_outer[0], left_inner[0])) / w_left

        w_right = max(1.0, abs(right_outer[0] - right_inner[0]))
        ratio_right = (right_iris[0] - min(right_outer[0], right_inner[0])) / w_right

        avg_ratio = float((ratio_left + ratio_right) / 2.0)
        # If eyes are turned sharply left (< 0.28) or sharply right (> 0.72)
        is_gaze_away = bool(avg_ratio < 0.28 or avg_ratio > 0.72)
        return is_gaze_away
    except Exception:
        return False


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
        # Calculate coordinate variance across recent frames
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
    try:
        rgb = frame[:, :, ::-1]
        with face_mesh_lock:
            mesh = face_mesh()
            if mesh is None:
                return {
                    "status": "model_unavailable",
                    "face_count": 0,
                    "ear": None,
                    "yaw": None,
                    "pitch": None,
                    "gaze_away": False,
                    "static_photo_spoof": False,
                }
            result = mesh.process(rgb)
    except Exception as exc:
        reset_face_mesh()
        return {
            "status": "inference_error",
            "message": str(exc),
            "face_count": 0,
            "ear": None,
            "yaw": None,
            "pitch": None,
            "gaze_away": False,
            "static_photo_spoof": False,
        }

    faces = result.multi_face_landmarks or []

    if len(faces) != 1:
        return {
            "status": "invalid_face_count",
            "face_count": len(faces),
            "ear": None,
            "yaw": None,
            "pitch": None,
            "gaze_away": False,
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

    pitch = _pitch_degrees(
        landmarks,
        width,
        height,
    )

    gaze_away = _check_gaze(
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
        "face_count": int(1),
        "ear": float(round(float(ear), 4)),
        "yaw": float(round(float(yaw), 2)),
        "pitch": float(round(float(pitch), 2)),
        "gaze_away": bool(gaze_away),
        "eye_closed": bool(ear < settings.blink_ear_threshold),
        "static_photo_spoof": bool(static_spoof),
    }


def initial_status():
    return {
        "blink_count": 0,
        "blink_confirmed": False,
        "head_turn_confirmed": False,
        "live": False,
        "status": "challenge_required",
    }
