from .face_count import analyze

def analyze_occupants(frame):
    result = analyze(frame)

    return {
        **result,
        "occupant_count": result.get("face_count"),
        "single_occupant": result.get("face_count") == 1,
    }
