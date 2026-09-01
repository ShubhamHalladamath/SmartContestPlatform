from app.services.inference import face_model

def analyze(frame):
    model = face_model()

    if model is None:
        return {
            "status": "model_unavailable",
            "face_count": None,
            "single_face": None,
        }

    try:
        count = len(model.get(frame))
    except Exception as exc:
        return {
            "status": "inference_error",
            "message": str(exc),
            "face_count": None,
            "single_face": None,
        }

    return {
        "status": "ok",
        "face_count": count,
        "single_face": count == 1,
    }
