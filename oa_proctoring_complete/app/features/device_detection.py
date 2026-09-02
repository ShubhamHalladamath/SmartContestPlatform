from app.services.inference import object_model

# COCO classes treated as "an electronic device is visible in frame".
ELECTRONICS_CLASSES = {"cell phone", "remote", "laptop", "tv"}

def analyze(frame):
    model = object_model()

    if model is None:
        return {
            "status": "model_unavailable",
            "detections": [],
            "cell_phone_count": None,
            "laptop_count": None,
            "tv_count": None,
            "electronics_count": None,
            "electronics_detected": None,
        }

    try:
        # conf=0.15 allows high-sensitivity detection for partially occluded or hand-held phones
        result = model(frame, conf=0.15, verbose=False)[0]
    except Exception as exc:
        return {
            "status": "inference_error",
            "message": str(exc),
            "detections": [],
            "cell_phone_count": None,
            "laptop_count": None,
            "tv_count": None,
            "electronics_count": None,
            "electronics_detected": None,
        }

    names = model.names
    detections = []

    for box in result.boxes:
        cls_id = int(box.cls[0])
        label = names.get(cls_id, str(cls_id))

        detections.append(
            {
                "label": label,
                "confidence": float(box.conf[0]),
                "bbox": [
                    float(v)
                    for v in box.xyxy[0].tolist()
                ],
            }
        )

    electronics_count = sum(
        x["label"] in ELECTRONICS_CLASSES
        for x in detections
    )

    return {
        "status": "ok",
        "detections": detections,
        "cell_phone_count": sum(
            x["label"] in {"cell phone", "remote"}
            for x in detections
        ),
        "laptop_count": sum(
            x["label"] == "laptop"
            for x in detections
        ),
        "tv_count": sum(
            x["label"] == "tv"
            for x in detections
        ),
        "electronics_count": electronics_count,
        "electronics_detected": electronics_count > 0,
    }
