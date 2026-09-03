from datetime import datetime
import json
import logging
from sqlalchemy import create_engine, text
from app.config import get_settings

logger = logging.getLogger("db_direct")
settings = get_settings()

_engine = None

def get_db_engine():
    global _engine
    if _engine is None:
        try:
            _engine = create_engine(
                settings.mysql_database_url,
                pool_pre_ping=True,
                pool_recycle=3600,
                pool_size=10,
                max_overflow=20,
            )
            logger.info("Direct MySQL database engine initialized successfully.")
        except Exception as e:
            logger.error(f"Failed to initialize direct MySQL connection: {e}")
            return None
    return _engine


def update_proctoring_analysis(
    image_id: int,
    session_id: int,
    risk_score: float,
    has_violation: bool,
    face_detected: bool,
    multiple_faces: bool,
    phone_detected: bool,
    analysis_result: dict,
    status: str = "COMPLETED",
) -> bool:
    """
    Updates or inserts proctoring_analyses directly in MySQL.
    """
    engine = get_db_engine()
    if not engine:
        return False

    def _default_ser(o):
        if hasattr(o, 'tolist'):
            return o.tolist()
        if hasattr(o, 'item'):
            return o.item()
        return str(o)
    result_json_str = json.dumps(analysis_result, default=_default_ser) if isinstance(analysis_result, dict) else str(analysis_result)
    suspicion_score = min(1.0, max(0.0, float(risk_score) / 100.0)) if risk_score is not None else 0.0

    query = text("""
        UPDATE proctoring_analyses
        SET face_detected = :face_detected,
            multiple_faces = :multiple_faces,
            phone_detected = :phone_detected,
            suspicion_score = :suspicion_score,
            risk_score = :risk_score,
            has_violation = :has_violation,
            analysis_result = :analysis_result,
            analysis_status = :status,
            analyzed_at = :analyzed_at
        WHERE image_id = :image_id
    """)

    try:
        with engine.begin() as conn:
            res = conn.execute(query, {
                "face_detected": face_detected,
                "multiple_faces": multiple_faces,
                "phone_detected": phone_detected,
                "suspicion_score": suspicion_score,
                "risk_score": risk_score,
                "has_violation": has_violation,
                "analysis_result": result_json_str,
                "status": status,
                "analyzed_at": now,
                "image_id": image_id,
            })
            if res.rowcount == 0:
                # If row was not pre-created by Spring Boot, insert it directly
                insert_query = text("""
                    INSERT INTO proctoring_analyses
                    (image_id, session_id, face_detected, multiple_faces, phone_detected,
                     suspicion_score, risk_score, has_violation, analysis_result,
                     analysis_status, analyzed_at, created_at)
                    VALUES
                    (:image_id, :session_id, :face_detected, :multiple_faces, :phone_detected,
                     :suspicion_score, :risk_score, :has_violation, :analysis_result,
                     :status, :analyzed_at, :created_at)
                """)
                conn.execute(insert_query, {
                    "image_id": image_id,
                    "session_id": session_id,
                    "face_detected": face_detected,
                    "multiple_faces": multiple_faces,
                    "phone_detected": phone_detected,
                    "suspicion_score": suspicion_score,
                    "risk_score": risk_score,
                    "has_violation": has_violation,
                    "analysis_result": result_json_str,
                    "status": status,
                    "analyzed_at": now,
                    "created_at": now,
                })
        return True
    except Exception as exc:
        logger.error(f"Error updating proctoring_analysis for image {image_id}: {exc}")
        return False


def log_proctoring_event(
    session_id: int,
    student_id: int,
    contest_id: int,
    event_type: str,
    metadata: str = None,
) -> bool:
    """
    Inserts a proctoring event directly into MySQL.
    """
    engine = get_db_engine()
    if not engine:
        return False

    query = text("""
        INSERT INTO proctoring_events
        (session_id, student_id, contest_id, event_type, event_time, metadata)
        VALUES
        (:session_id, :student_id, :contest_id, :event_type, :event_time, :metadata)
    """)

    try:
        with engine.begin() as conn:
            conn.execute(query, {
                "session_id": session_id,
                "student_id": student_id,
                "contest_id": contest_id,
                "event_type": event_type,
                "event_time": datetime.now(),
                "metadata": metadata or "",
            })
        return True
    except Exception as exc:
        logger.error(f"Error logging proctoring event ({event_type}) for session {session_id}: {exc}")
        return False


def get_contest_problems_summary(contest_id: int) -> str:
    """
    Retrieves problem titles and descriptions for a contest to provide context to Ollama LLM.
    """
    engine = get_db_engine()
    if not engine:
        return ""

    query = text("""
        SELECT p.title, p.description, p.difficulty
        FROM problems p
        INNER JOIN contest_problems cp ON cp.problem_id = p.id
        WHERE cp.contest_id = :contest_id
        ORDER BY cp.display_order ASC
    """)

    try:
        with engine.connect() as conn:
            rows = conn.execute(query, {"contest_id": contest_id}).fetchall()
            if not rows:
                return ""
            summary_parts = []
            for row in rows:
                title = row[0]
                desc = (row[1] or "")[:300] # concise description
                diff = row[2] or "MEDIUM"
                summary_parts.append(f"Problem: {title} ({diff})\nSummary: {desc}")
            return "\n---\n".join(summary_parts)
    except Exception as exc:
        logger.error(f"Error fetching contest problems for contest {contest_id}: {exc}")
        return ""
