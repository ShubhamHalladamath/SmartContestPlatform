from app.features.liveness import analyze as liveness_analyze
from app.config import get_settings

settings = get_settings()

def analyze(frame, yaw_threshold=None):
    result = liveness_analyze(frame)

    if result.get("status") != "ok":
        return {
            **result,
            "looking_away": None,
        }

    yaw = result.get("yaw") or 0.0

    threshold = (
        settings.head_turn_yaw_threshold
        if yaw_threshold is None
        else yaw_threshold
    )

    return {
        "status": "ok",
        "yaw": yaw,
        "pitch": None,
        "looking_away": (
            abs(yaw) >
            threshold
        ),
    }
