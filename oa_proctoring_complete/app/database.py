from pathlib import Path
from datetime import datetime, timezone
import json

def _json_serialize_default(o):
    if hasattr(o, 'tolist'):
        return o.tolist()
    if hasattr(o, 'item'):
        return o.item()
    return str(o)

from sqlalchemy import (
    create_engine,
    Column,
    Integer,
    String,
    Text,
    DateTime,
)
from sqlalchemy.orm import declarative_base, sessionmaker

from .config import get_settings


settings = get_settings()

Path("data").mkdir(exist_ok=True)


engine = create_engine(
    settings.database_url,
    connect_args={
        "check_same_thread": False
    }
    if settings.database_url.startswith("sqlite")
    else {},
)


Session = sessionmaker(
    bind=engine
)


Base = declarative_base()


# ============================================================
# ENROLLMENT
# ============================================================

class Enrollment(Base):

    __tablename__ = "enrollments"

    id = Column(
        Integer,
        primary_key=True
    )

    session_id = Column(
        String(128),
        unique=True,
        index=True
    )

    face_embedding = Column(
        Text
    )

    liveness_result = Column(
        Text
    )

    # Explicit session-level state
    liveness_passed = Column(
        Integer,
        default=0
    )

    created_at = Column(
        DateTime(timezone=True),
        nullable=False
    )

    liveness_completed_at = Column(
        DateTime(timezone=True),
        nullable=True
    )


# ============================================================
# TICK RESULT
# ============================================================

class TickResult(Base):

    __tablename__ = "tick_results"

    id = Column(
        Integer,
        primary_key=True
    )

    session_id = Column(
        String(128),
        index=True
    )

    tick_id = Column(
        String(128),
        index=True
    )

    source = Column(
        String(32),
        index=True
    )

    result_json = Column(
        Text
    )

    created_at = Column(
        DateTime(timezone=True),
        nullable=False
    )


# ============================================================
# TIME
# ============================================================

def now_utc():

    return datetime.now(
        timezone.utc
    )


# ============================================================
# INIT DATABASE
# ============================================================

def init_db():

    Base.metadata.create_all(
        engine
    )

    # --------------------------------------------------------
    # Simple migration for an existing SQLite database.
    #
    # This prevents the server from breaking if the database
    # was created by an earlier version.
    # --------------------------------------------------------

    if settings.database_url.startswith(
        "sqlite"
    ):

        import sqlite3

        db_path = settings.database_url.replace(
            "sqlite:///",
            "",
            1
        )

        conn = sqlite3.connect(
            db_path
        )

        try:

            columns = [
                row[1]
                for row in conn.execute(
                    "PRAGMA table_info(enrollments)"
                ).fetchall()
            ]

            if (
                "liveness_passed"
                not in columns
            ):

                conn.execute(
                    """
                    ALTER TABLE enrollments
                    ADD COLUMN liveness_passed INTEGER DEFAULT 0
                    """
                )

            if (
                "liveness_completed_at"
                not in columns
            ):

                conn.execute(
                    """
                    ALTER TABLE enrollments
                    ADD COLUMN liveness_completed_at DATETIME
                    """
                )

            conn.commit()

        finally:

            conn.close()


# ============================================================
# SAVE ENROLLMENT
# ============================================================

def save_enrollment(
    session_id,
    embedding,
    liveness
):

    db = Session()

    try:

        row = (
            db.query(
                Enrollment
            )
            .filter_by(
                session_id=session_id
            )
            .first()
        )

        if row is None:

            row = Enrollment(
                session_id=session_id
            )

            db.add(row)


        row.face_embedding = (
            json.dumps(
                embedding.tolist()
            )
            if embedding is not None
            else None
        )


        row.liveness_result = (
            json.dumps(
                liveness
            )
        )


        # Enrollment alone is NOT liveness PASS.
        row.liveness_passed = 0


        row.created_at = now_utc()


        db.commit()

    finally:

        db.close()


# ============================================================
# MARK LIVENESS AS PASSED
# ============================================================

def mark_liveness_passed(
    session_id,
    details=None
):

    db = Session()

    try:

        row = (
            db.query(
                Enrollment
            )
            .filter_by(
                session_id=session_id
            )
            .first()
        )

        if row is None:

            raise ValueError(
                "Session has not been enrolled."
            )


        row.liveness_passed = 1


        row.liveness_result = (
            json.dumps(
                details
                or {
                    "status": "passed",
                    "live": True
                }
            )
        )


        row.liveness_completed_at = (
            now_utc()
        )


        db.commit()

    finally:

        db.close()


# ============================================================
# GET ENROLLMENT
# ============================================================

def get_enrollment(
    session_id
):

    db = Session()

    try:

        return (
            db.query(
                Enrollment
            )
            .filter_by(
                session_id=session_id
            )
            .first()
        )

    finally:

        db.close()


# ============================================================
# CHECK LIVENESS
# ============================================================

def is_liveness_passed(
    session_id
):

    row = get_enrollment(
        session_id
    )

    if row is None:

        return False

    return bool(
        row.liveness_passed
    )


# ============================================================
# SAVE TICK
# ============================================================

def save_tick(
    session_id,
    tick_id,
    source,
    result
):

    db = Session()

    try:

        db.add(
            TickResult(
                session_id=session_id,
                tick_id=tick_id,
                source=source,
                result_json=json.dumps(
                    result,
                    default=_json_serialize_default
                ),
                created_at=now_utc(),
            )
        )

        db.commit()

    finally:

        db.close()


# ============================================================
# GET RESULTS
# ============================================================

def get_results(
    session_id
):

    db = Session()

    try:

        rows = (
            db.query(
                TickResult
            )
            .filter_by(
                session_id=session_id
            )
            .order_by(
                TickResult.id.asc()
            )
            .all()
        )


        return [

            {
                "id": row.id,

                "tick_id":
                    row.tick_id,

                "source":
                    row.source,

                "result":
                    json.loads(
                        row.result_json
                    ),

                # Stored as UTC.
                # Browser converts this to local time.
                "created_at":
                    (
                        row.created_at.isoformat()
                        if row.created_at
                        else None
                    ),
            }

            for row in rows

        ]

    finally:

        db.close()