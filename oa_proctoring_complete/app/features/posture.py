import numpy as np
from app.services.inference import pose_model, pose_lock, reset_pose_model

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
        with pose_lock:
            result = model.process(frame[:, :, ::-1])
    except Exception as exc:
        reset_pose_model()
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

    # Key landmark indices:
    # Shoulders: 11, 12 | Hips: 23, 24 | Knees: 25, 26 | Ankles: 27, 28
    left_knee_vis = landmarks[25].visibility
    right_knee_vis = landmarks[26].visibility
    left_ankle_vis = landmarks[27].visibility
    right_ankle_vis = landmarks[28].visibility

    # If both knees or both ankles are occluded/hidden (e.g., under desk or chair),
    # the candidate is seated at their desk. Do NOT false-flag standing!
    legs_occluded = (left_knee_vis < 0.5 and right_knee_vis < 0.5) or (left_ankle_vis < 0.5 and right_ankle_vis < 0.5)

    if legs_occluded:
        return {
            "status": "ok",
            "posture": "sitting",
            "knee_angle": None,
            "note": "legs_occluded_by_desk"
        }

    # Compute knee angles for visible leg joints
    angles = []
    if left_knee_vis >= 0.5 and left_ankle_vis >= 0.5:
        angles.append(_angle(point(23), point(25), point(27)))
    if right_knee_vis >= 0.5 and right_ankle_vis >= 0.5:
        angles.append(_angle(point(24), point(26), point(28)))

    if not angles:
        return {
            "status": "ok",
            "posture": "sitting",
            "knee_angle": None,
        }

    knee_angle = float(sum(angles) / len(angles))

    # Check thigh vertical drop relative to torso:
    # When seated at a desk, thighs are horizontal (small dy from hip to knee).
    # When standing upright in the room, thighs are vertical (large dy from hip to knee).
    hip_y = (landmarks[23].y + landmarks[24].y) / 2.0
    knee_y = (landmarks[25].y + landmarks[26].y) / 2.0
    shoulder_y = (landmarks[11].y + landmarks[12].y) / 2.0

    thigh_dy = abs(knee_y - hip_y)
    torso_dy = max(0.01, abs(hip_y - shoulder_y))

    # Candidate is only standing if knees are nearly completely straight (> 165°)
    # AND thighs are hanging vertically (not horizontal sitting position)
    is_standing = (knee_angle > 165.0) and (thigh_dy > 0.75 * torso_dy)

    return {
        "status": "ok",
        "posture": "standing" if is_standing else "sitting",
        "knee_angle": round(knee_angle, 2),
    }
