#!/usr/bin/env python3
"""
Class Expectations Check-In — Optional Classroom Sync Server
Uses only the Python 3 standard library (http.server + sqlite3).

Run:
    python3 server.py
    python3 server.py --port 8080
"""

from __future__ import annotations

import argparse
import json
import os
import socket
import sqlite3
import threading
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "checkin_data.db"
DB_LOCK = threading.Lock()

ALLOWED_STATIC_FILES = {
    "/": "index.html",
    "/index.html": "index.html",
    "/styles.css": "styles.css",
    "/app.js": "app.js",
    "/rubric-data.js": "rubric-data.js",
    "/hosford-logo.jpg": "hosford-logo.jpg",
}


def init_db() -> None:
    with DB_LOCK:
        conn = sqlite3.connect(DB_PATH)
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS submissions (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    timestamp TEXT NOT NULL,
                    period INTEGER NOT NULL,
                    nickname TEXT NOT NULL DEFAULT '',
                    eq_response TEXT NOT NULL DEFAULT '',
                    ratings_json TEXT NOT NULL,
                    scores_json TEXT NOT NULL,
                    total_score INTEGER NOT NULL,
                    indicators_json TEXT NOT NULL,
                    is_sample INTEGER NOT NULL DEFAULT 0
                )
                """
            )
            conn.commit()
        finally:
            conn.close()


def row_to_dict(row: tuple) -> dict:
    return {
        "id": row[0],
        "date": row[1],
        "timestamp": row[2],
        "period": row[3],
        "nickname": row[4],
        "eqResponse": row[5],
        "ratings": json.loads(row[6]),
        "scores": json.loads(row[7]),
        "totalScore": row[8],
        "indicators": json.loads(row[9]),
        "isSample": bool(row[10]),
    }


def list_submissions() -> list[dict]:
    with DB_LOCK:
        conn = sqlite3.connect(DB_PATH)
        try:
            cur = conn.execute(
                """
                SELECT id, date, timestamp, period, nickname, eq_response,
                       ratings_json, scores_json, total_score, indicators_json, is_sample
                FROM submissions
                ORDER BY timestamp DESC
                """
            )
            return [row_to_dict(r) for r in cur.fetchall()]
        finally:
            conn.close()


def save_submission(item: dict) -> None:
    period = int(item.get("period", 0))
    if period < 1 or period > 7:
        raise ValueError("Period must be between 1 and 7.")

    total_score = int(item.get("totalScore", 0))
    if total_score < 3 or total_score > 12:
        raise ValueError("Total score must be between 3 and 12.")

    sub_id = str(item.get("id", "")).strip()
    if not sub_id:
        raise ValueError("Submission id is required.")

    with DB_LOCK:
        conn = sqlite3.connect(DB_PATH)
        try:
            conn.execute(
                """
                INSERT OR REPLACE INTO submissions (
                    id, date, timestamp, period, nickname, eq_response,
                    ratings_json, scores_json, total_score, indicators_json, is_sample
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sub_id,
                    str(item.get("date", ""))[:10],
                    str(item.get("timestamp", ""))[:40],
                    period,
                    str(item.get("nickname", ""))[:60],
                    str(item.get("eqResponse", ""))[:500],
                    json.dumps(item.get("ratings", {})),
                    json.dumps(item.get("scores", {})),
                    total_score,
                    json.dumps(item.get("indicators", {})),
                    1 if item.get("isSample") else 0,
                ),
            )
            conn.commit()
        finally:
            conn.close()


def delete_submission(sub_id: str) -> None:
    with DB_LOCK:
        conn = sqlite3.connect(DB_PATH)
        try:
            conn.execute("DELETE FROM submissions WHERE id = ?", (sub_id,))
            conn.commit()
        finally:
            conn.close()


def clear_submissions(scope: dict) -> None:
    mode = scope.get("mode")
    with DB_LOCK:
        conn = sqlite3.connect(DB_PATH)
        try:
            if mode == "all":
                conn.execute("DELETE FROM submissions")
            elif mode == "sample":
                conn.execute("DELETE FROM submissions WHERE is_sample = 1")
            elif mode == "period":
                period = int(scope.get("period", 0))
                date_val = scope.get("date", "all")
                if date_val == "all":
                    conn.execute("DELETE FROM submissions WHERE period = ?", (period,))
                else:
                    conn.execute(
                        "DELETE FROM submissions WHERE period = ? AND date = ?",
                        (period, str(date_val)),
                    )
            conn.commit()
        finally:
            conn.close()


class CheckInHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def log_message(self, format: str, *args) -> None:
        # Clean concise console log
        print(f"[{self.address_string()}] {format % args}")

    def send_json(self, payload: dict, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 2_000_000:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self.send_json({"status": "ok", "mode": "classroom-server"})
            return

        if path == "/api/submissions":
            self.send_json({"submissions": list_submissions()})
            return

        if path in ALLOWED_STATIC_FILES:
            self.path = "/" + ALLOWED_STATIC_FILES[path]
            super().do_GET()
            return

        self.send_error(HTTPStatus.NOT_FOUND, "Not found")

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            data = self.read_json_body()
        except Exception:
            self.send_json({"error": "Invalid JSON body"}, HTTPStatus.BAD_REQUEST)
            return

        if path == "/api/submissions":
            try:
                save_submission(data)
                self.send_json({"status": "saved"}, HTTPStatus.CREATED)
            except Exception as exc:
                self.send_json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
            return

        if path == "/api/submissions/bulk":
            items = data.get("submissions", [])
            if not isinstance(items, list):
                self.send_json({"error": "Expected submissions list"}, HTTPStatus.BAD_REQUEST)
                return
            saved = 0
            for item in items:
                try:
                    save_submission(item)
                    saved += 1
                except Exception:
                    continue
            self.send_json({"status": "saved", "count": saved}, HTTPStatus.CREATED)
            return

        if path == "/api/submissions/clear":
            try:
                clear_submissions(data)
                self.send_json({"status": "cleared"})
            except Exception as exc:
                self.send_json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
            return

        self.send_error(HTTPStatus.NOT_FOUND, "Not found")

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        prefix = "/api/submissions/"
        if parsed.path.startswith(prefix):
            sub_id = unquote(parsed.path[len(prefix):]).strip()
            if sub_id:
                delete_submission(sub_id)
                self.send_json({"status": "deleted"})
                return
        self.send_error(HTTPStatus.NOT_FOUND, "Not found")


def get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"


def main() -> None:
    parser = argparse.ArgumentParser(description="Class Expectations Check-In Classroom Server")
    parser.add_argument("--host", default="0.0.0.0", help="Host interface to bind (default: 0.0.0.0)")
    parser.add_argument("--port", type=int, default=8080, help="Port to listen on (default: 8080)")
    args = parser.parse_args()

    init_db()
    lan_ip = get_lan_ip()
    server = ThreadingHTTPServer((args.host, args.port), CheckInHandler)

    print("\n========================================================")
    print("  Class Expectations Check-In — Classroom Server Ready")
    print("========================================================")
    print(f"  Teacher Dashboard:  http://localhost:{args.port}/?view=teacher")
    print(f"  Student Check-In:   http://{lan_ip}:{args.port}/?view=student&lock=1")
    print(f"  Data stored in:     {DB_PATH}")
    print("  Press Ctrl+C to stop.\n")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
