import logging
from app.config import get_settings
from app.services.ollama_client import analyze_speech_for_cheating

logger = logging.getLogger("voice_monitoring")
settings = get_settings()


def analyze_audio_or_transcript(
    audio_bytes: bytes = None,
    client_transcript: str = None,
    contest_context: str = ""
) -> dict:
    """
    Main entry point for Voice Monitoring:
    1. Transcribes audio if needed.
    2. Runs LLM classification via Ollama for DSA cheating intent.
    """
    transcript = (client_transcript or "").strip()

    if not transcript and audio_bytes:
        transcript = transcribe_audio_bytes(audio_bytes)

    if not transcript:
        return {
            "status": "ok",
            "voice_detected": False,
            "transcript": "",
            "is_cheating": False,
            "risk_score": 0.0,
            "violations": []
        }

    # Evaluate transcript with Ollama LLM
    llm_analysis = analyze_speech_for_cheating(transcript, contest_context)

    is_cheating = llm_analysis.get("is_cheating", False)
    confidence = llm_analysis.get("confidence", 0.0)
    intent = llm_analysis.get("intent", "UNKNOWN")
    reason = llm_analysis.get("reason", "")
    flagged_quote = llm_analysis.get("flagged_quote", "")

    risk_penalty = 0.0
    violations = []
    if is_cheating:
        risk_penalty = 40.0 * confidence
        violations.append(f"Suspicious DSA discussion detected: {reason}")

    return {
        "status": "ok",
        "voice_detected": True,
        "transcript": transcript,
        "is_cheating": is_cheating,
        "intent": intent,
        "reason": reason,
        "flagged_quote": flagged_quote,
        "confidence": confidence,
        "risk_score": round(risk_penalty, 2),
        "violations": violations,
        "llm_evaluated": True
    }


def analyze(audio_bytes):
    """Backward compatibility wrapper for existing tick endpoint."""
    return analyze_audio_or_transcript(audio_bytes=audio_bytes)
