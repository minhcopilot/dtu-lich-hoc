"""One shared read-only SSE stream for the three public DTU timetables."""

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from threading import BoundedSemaphore, Condition, Thread
import time

import requests

from build import COURSES, SOURCE, read_course


INTERVAL = 0.5
MAX_AGE = 5
PATH = "/dtu-live/v1/events"
ORIGIN = "https://minhcopilot.github.io"


def cooldown(header):
    if header and header.isdigit():
        return max(1, int(header))
    try:
        return max(1, parsedate_to_datetime(header).timestamp() - time.time())
    except (ValueError, TypeError, OverflowError):
        return 60


class Board:
    def __init__(self):
        self.condition = Condition()
        self.courses = {}
        self.times = {}
        self.revision = 0
        self.sequence = 0
        self.paused_until = 0
        self.viewers = 0

    def publish(self, code, course, now=None):
        with self.condition:
            self.times[code] = time.time() if now is None else now
            changed = course != self.courses.get(code)
            if changed:
                self.courses[code] = course
                self.revision += 1
            # Push any change immediately. Use CUL 379 as the regular clock.
            if changed or code == "CUL 379":
                self.sequence += 1
                self.condition.notify_all()

    def snapshot(self, now, revision=None):
        with self.condition:
            if any(now - self.times.get(k, float("-inf")) > MAX_AGE for k in COURSES):
                return None
            updated = datetime.fromtimestamp(max(self.times.values()), timezone.utc)
            item = {"updated": updated.isoformat(timespec="milliseconds"), "revision": self.revision}
            if revision != self.revision:
                item["courses"] = [self.courses[k] for k in COURSES]
            return item

    def scan(self, code, course_id):
        backoff = INTERVAL
        with requests.Session() as client:
            while True:
                with self.condition:
                    self.condition.wait_for(lambda: self.viewers > 0)
                    pause = self.paused_until - time.monotonic()
                if pause > 0:
                    time.sleep(min(60, pause))
                    continue
                started = time.monotonic()
                try:
                    params = {"courseid": course_id, "semesterid": 96, "timespan": 96,
                              "t": int(time.time() * 1000)}
                    response = client.get(SOURCE, params=params, timeout=(4, 8))
                    if response.status_code in (403, 429, 503):
                        until = time.monotonic() + cooldown(response.headers.get("Retry-After"))
                        with self.condition:
                            self.paused_until = max(self.paused_until, until)
                        continue
                    response.raise_for_status()
                    self.publish(code, read_course(code, response.content))
                except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError) as exc:
                    backoff = min(300, 2 * backoff)
                    print(code, type(exc).__name__, "retry in", backoff, flush=True)
                    time.sleep(backoff)
                    continue
                backoff = INTERVAL
                time.sleep(max(0, started + INTERVAL - time.monotonic()))


class Events(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path != PATH:
            self.send_error(404)
            return
        if self.headers.get("Origin") not in (None, ORIGIN):
            self.send_error(403)
            return
        if not self.server.clients.acquire(blocking=False):
            self.send_error(503)
            return
        board = self.server.board
        with board.condition:
            board.viewers += 1
            board.condition.notify_all()
        try:
            self.connection.settimeout(8)
            self.send_response(200)
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store, no-transform")
            self.end_headers()
            self.wfile.write(b"retry: 2500\n\n")
            sequence = revision = None
            while True:
                with board.condition:
                    board.condition.wait_for(lambda: board.sequence != sequence, timeout=3)
                    sequence = board.sequence
                    item = board.snapshot(time.time(), revision)
                if item is None:
                    self.wfile.write(b": waiting\n\n")
                    revision = None
                else:
                    revision = item["revision"]
                    body = json.dumps(item, ensure_ascii=False, separators=(",", ":"))
                    self.wfile.write(f"data: {body}\n\n".encode())
        except OSError:
            pass
        finally:
            with board.condition:
                board.viewers -= 1
            self.server.clients.release()


class Feed(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 64

    def __init__(self, board, port=48732):
        self.board = board
        self.clients = BoundedSemaphore(160)
        super().__init__(("127.0.0.1", port), Events)


if __name__ == "__main__":
    board = Board()
    with Feed(board) as server:
        for name, number in COURSES.items():
            Thread(target=board.scan, args=(name, number), daemon=True).start()
        server.serve_forever()
