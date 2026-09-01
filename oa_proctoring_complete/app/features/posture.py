import numpy as np
from app.services.inference import pose_model

def _angle(a, b, c):
    v1 = a - b
    v2 = c - b

    denominator = (
        np.linalg.norm(v1) *
        np.linalg.norm(v2)
    )

    if denominator == 0:
        return 0.0

    value = np.dot(v1, v2) / denominator

    return float(
        np.degrees(
            np.arccos(
                np.clip(value, -1.0, 1.0)
            )
        )
    )

def analyze(frame):
    model = pose_model()

    if model is None:
        return {
            "status": "model_unavailable",
            "posture": "unknown",
        }

    try:
        height, width = frame.shape[:2]
        result = model.process(frame[:, :, ::-1])
    except Exception as exc:
        return {
            "status": "inference_error",
            "message": str(exc),
            "posture": "unknown",
        }

    if not result.pose_landmarks:
        return {
            "status": "no_pose",
            "posture": "unclear",
        }

    landmarks = result.pose_landmarks.landmark

    def point(index):
        return np.array(
            [
                landmarks[index].x * width,
                landmarks[index].y * height,
            ],
            dtype=np.float32,
        )

    # MediaPipe pose indices.
    left_knee = _angle(
        point(23),
        point(25),
        point(27),
    )

    right_knee = _angle(
        point(24),
        point(26),
        point(28),
    )

    knee_angle = (
        left_knee + right_knee
    ) / 2.0

    return {
        "status": "ok",
        "posture": (
            "standing"
            if knee_angle > 150
            else "sitting"
        ),
        "knee_angle": knee_angle,
    }
