import json
import logging
import re
import httpx
from app.config import get_settings

logger = logging.getLogger("ollama_client")
settings = get_settings()

DSA_HEURISTIC_KEYWORDS = [
    # Technical DSA concepts
    "dynamic programming", "memoization", "recursion", "binary search", "two pointer",
    "sliding window", "graph", "tree", "dijkstra", "bfs", "dfs", "hashmap", "hash table",
    "time complexity", "space complexity", "array", "linked list", "stack", "queue", "heap", "priority queue",
    "greedy", "backtracking", "trie", "bit manipulation", "segment tree",
    # Cheating / Asking for answers & solutions
    "how to solve", "what is the logic", "tell me the answer", "write the code", "pass the test cases",
    "send me", "give me the answer", "question number", "first question", "second question", "third question",
    "can you send", "could you send", "what is the answer", "tell me the solution", "send the solution",
    "solve this", "send code", "what logic", "which approach", "chatgpt", "google it", "search on telegram",
    "whatsapp me", "check the answer", "answer", "solution"
]

CHEATING_REGEX_PATTERNS = [
    r"(send|give|tell|show|share)\s+(me\s+)?(the\s+)?(question|problem|number|answer|solution|code)",
    r"(question|problem)\s+(number\s+)?(one|two|three|four|five|\d+)\s+(answer|solution|code|logic)",
    r"(how\s+to\s+solve|what\s+is\s+the\s+answer|help\s+me\s+with\s+this)",
]

def fallback_heuristic_check(transcript: str) -> dict:
    """Fast rule-based keyword check used as a safety fallback."""
    transcript_lower = transcript.lower()
    
    # 1. Regex pattern matches
    for pattern in CHEATING_REGEX_PATTERNS:
        match = re.search(pattern, transcript_lower)
        if match:
            return {
                "is_cheating": True,
                "confidence": 0.95,
                "intent": "SEEKING_ANSWER",
                "reason": f"Spoken speech directly asks for question/solution ('{match.group(0)}')",
                "flagged_quote": transcript[:200]
            }

    # 2. Keyword matches
    matched = [kw for kw in DSA_HEURISTIC_KEYWORDS if kw in transcript_lower]
    if matched:
        return {
            "is_cheating": True,
            "confidence": 0.85,
            "intent": "DSA_KEYWORD_MATCH",
            "reason": f"Spoken speech contains DSA technical terms or answer requests: {', '.join(matched)}",
            "flagged_quote": transcript[:200]
        }

    return {
        "is_cheating": False,
        "confidence": 0.20,
        "intent": "BENIGN_SPEECH",
        "reason": "No DSA cheating terms detected in scan.",
        "flagged_quote": ""
    }


def analyze_speech_for_cheating(transcript: str, contest_context: str = "") -> dict:
    """
    Calls Ollama + Heuristic rules to determine whether speech transcript indicates cheating or asking for DSA help.
    """
    if not transcript or len(transcript.strip()) < 3:
        return {
            "is_cheating": False,
            "confidence": 0.0,
            "intent": "SILENCE_OR_NOISE",
            "reason": "Transcript too short or empty.",
            "flagged_quote": ""
        }

    # 1. Fast, deterministic heuristic check
    heuristic_res = fallback_heuristic_check(transcript)

    system_prompt = (
        "You are an AI Proctor evaluating candidate speech recorded during a Data Structures & Algorithms (DSA) coding test.\n"
        "STRICT PROCTORING RULE: Candidates must work completely alone. Asking anyone for an answer, code, solution, or hint (e.g. 'send me question number 1 answer') is STRICT CHEATING.\n"
        "Classify the speech into JSON:\n"
        "{\n"
        '  "is_cheating": true/false,\n'
        '  "confidence": 0.0 to 1.0,\n'
        '  "intent": "SEEKING_ANSWER" | "SEEKING_DSA_HELP" | "DICTATING_CODE" | "DISCUSSING_LOGIC" | "BENIGN_SPEECH",\n'
        '  "reason": "short explanation",\n'
        '  "flagged_quote": "exact quote from transcript that is suspicious, or empty string"\n'
        "}"
    )

    user_prompt = f"Contest Context:\n{contest_context or 'DSA Coding Contest'}\n\nSpoken Speech Transcript:\n\"{transcript}\"\n\nJSON Evaluation:"
    ollama_endpoint = f"{settings.ollama_url.rstrip('/')}/api/generate"

    try:
        payload = {
            "model": settings.ollama_model,
            "prompt": f"{system_prompt}\n\n{user_prompt}",
            "stream": False,
            "format": "json",
            "options": {
                "temperature": 0.1,
                "num_predict": 256
            }
        }
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(ollama_endpoint, json=payload)
            if resp.status_code == 200:
                raw_text = resp.json().get("response", "")
                parsed = json.loads(raw_text)
                
                is_cheating = bool(parsed.get("is_cheating", False))
                intent = str(parsed.get("intent", "UNKNOWN"))
                
                # If heuristic caught a direct answer request, or LLM flagged intent, enforce cheating
                if heuristic_res.get("is_cheating") or intent in ["SEEKING_ANSWER", "SEEKING_DSA_HELP", "DICTATING_CODE", "DISCUSSING_LOGIC"]:
                    is_cheating = True

                quote = str(parsed.get("flagged_quote") or "")
                if not quote or "exact quote" in quote.lower():
                    quote = transcript if is_cheating else ""

                conf = float(parsed.get("confidence") or (0.9 if is_cheating else 0.2))
                if is_cheating and conf < 0.5:
                    conf = 0.9

                return {
                    "is_cheating": is_cheating,
                    "confidence": conf,
                    "intent": intent if intent != "UNKNOWN" else heuristic_res.get("intent", "BENIGN_SPEECH"),
                    "reason": str(parsed.get("reason") or heuristic_res.get("reason", "Analyzed by AI Proctor")),
                    "flagged_quote": quote,
                    "llm_model": settings.ollama_model,
                }
    except Exception as exc:
        logger.warning(f"Ollama call failed ({exc}), using fallback heuristic rules.")

    return heuristic_res
