from app.features.liveness import analyze as liveness_analyze
from app.config import get_settings

settings = get_settings()

def analyze(frame, yaw_threshold=None, cached_liveness_result=None):
    result = cached_liveness_result if cached_liveness_result is not None else liveness_analyze(frame)

    if result.get("status") != "ok":
        return {
            **result,
            "looking_away": None,
        }

    yaw = result.get("yaw") or 0.0
    pitch = result.get("pitch") or 0.0
    gaze_away = result.get("gaze_away", False)

    threshold = (
        settings.head_turn_yaw_threshold
        if yaw_threshold is None
        else yaw_threshold
    )

    # Looking away condition:
    # 1. Yaw angle exceeds threshold (head turned horizontally > 13°)
    # 2. Pitch angle exceeds threshold (head tilted down at lap/notes > 14° or up > 16°)
    # 3. Gaze deflection (irises turned sharply away from center)
    is_looking_away = (
        abs(yaw) > threshold or
        pitch > 14.0 or pitch < -16.0 or
        gaze_away
    )

    return {
        "status": "ok",
        "yaw": float(round(float(yaw), 2)),
        "pitch": float(round(float(pitch), 2)),
        "gaze_away": bool(gaze_away),
        "looking_away": bool(is_looking_away),
    }
