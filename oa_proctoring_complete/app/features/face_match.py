from app.services.inference import face_model, cosine_similarity
from app.config import get_settings

settings = get_settings()

def extract_embedding(frame):
    model = face_model()

    if model is None:
        return None, {
            "status": "model_unavailable",
            "message": "InsightFace could not be loaded.",
        }

    try:
        faces = model.get(frame)
    except Exception as exc:
        return None, {
            "status": "inference_error",
            "message": str(exc),
        }

    if len(faces) != 1:
        return None, {
            "status": "invalid_face_count",
            "face_count": len(faces),
            "message": "Exactly one face is required.",
        }

    return faces[0].embedding, {
        "status": "ok",
        "face_count": 1,
    }

def enroll(frame):
    embedding, info = extract_embedding(frame)

    return embedding, info

def verify(frame, reference_embedding):
    if reference_embedding is None:
        return {
            "status": "not_enrolled",
            "matched": False,
            "similarity": None,
            "message": "No enrollment reference exists.",
        }

    embedding, info = extract_embedding(frame)

    if embedding is None:
        return {
            **info,
            "matched": False,
            "similarity": None,
        }

    similarity = cosine_similarity(
        embedding,
        reference_embedding,
    )

    return {
        "status": "ok",
        "matched": similarity >= settings.face_match_threshold,
        "similarity": similarity,
        "threshold": settings.face_match_threshold,
    }
