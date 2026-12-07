"""
Append-only Audit Log Repository.
Persists complete, verifiable human-in-the-loop decision records using SQLite.
Strictly append-only application behavior (no UPDATE or DELETE queries).
"""

from __future__ import annotations
import json
import sqlite3
from pathlib import Path
from typing import List, Optional
from backend.schemas.decision import AuditRecord


class AuditRepository:
    def __init__(self, db_path: str = "data/audit.db"):
        self.db_path = db_path
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._get_connection() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS audit_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    record_id TEXT NOT NULL UNIQUE,
                    timestamp TEXT NOT NULL,
                    predicted_deficit_mw REAL NOT NULL,
                    beta REAL NOT NULL,
                    operator_action TEXT NOT NULL,
                    operator_id TEXT NOT NULL,
                    operator_reason TEXT,
                    is_gemini_fallback INTEGER NOT NULL,
                    raw_record_json TEXT NOT NULL
                )
            """)
            conn.commit()

    def append(self, record: AuditRecord) -> str:
        """
        Appends a verified decision record.
        Strictly INSERT only.
        """
        raw_json = json.dumps(record.model_dump(), default=str)
        with self._get_connection() as conn:
            conn.execute(
                """
                INSERT INTO audit_log (
                    record_id,
                    timestamp,
                    predicted_deficit_mw,
                    beta,
                    operator_action,
                    operator_id,
                    operator_reason,
                    is_gemini_fallback,
                    raw_record_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record.record_id,
                    record.timestamp.isoformat(),
                    record.predicted_deficit_mw,
                    record.beta,
                    record.operator_action.value,
                    record.operator_id,
                    record.operator_reason,
                    1 if record.is_gemini_fallback else 0,
                    raw_json,
                )
            )
            conn.commit()
        return record.record_id

    def list_records(self, limit: int = 50) -> List[AuditRecord]:
        """
        Retrieves recent audit records in descending chronological order.
        """
        with self._get_connection() as conn:
            cursor = conn.execute(
                "SELECT raw_record_json FROM audit_log ORDER BY id DESC LIMIT ?",
                (limit,)
            )
            rows = cursor.fetchall()
            records = []
            for row in rows:
                data = json.loads(row["raw_record_json"])
                records.append(AuditRecord(**data))
            return records

    def get_by_id(self, record_id: str) -> Optional[AuditRecord]:
        with self._get_connection() as conn:
            cursor = conn.execute(
                "SELECT raw_record_json FROM audit_log WHERE record_id = ?",
                (record_id,)
            )
            row = cursor.fetchone()
            if row:
                return AuditRecord(**json.loads(row["raw_record_json"]))
            return None
