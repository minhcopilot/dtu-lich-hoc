import json
from threading import Thread
import unittest

import requests

from build import COURSES
from live import Board, Feed, INTERVAL, PATH, cooldown


class LiveTests(unittest.TestCase):
    def test_complete_fresh_data_and_changes(self):
        board = Board()
        for code in COURSES:
            self.assertIsNone(board.snapshot(10))
            board.publish(code, {"code": code, "sections": [{"seats": 0}]}, 10)
        first = board.snapshot(10)
        self.assertEqual([c["code"] for c in first["courses"]], list(COURSES))
        board.publish("CUL 379", first["courses"][0], 10.5)
        tick = board.snapshot(10.5, first["revision"])
        self.assertNotIn("courses", tick)
        self.assertGreater(tick["updated"], first["updated"])
        board.publish("POS 351", {"code": "POS 351", "sections": [{"seats": 1}]}, 11)
        changed = board.snapshot(11, tick["revision"])
        self.assertEqual(changed["courses"][-1]["sections"][0]["seats"], 1)
        self.assertIsNone(board.snapshot(20))
        self.assertEqual(INTERVAL, 0.5)
        self.assertEqual(cooldown("23"), 23)
        self.assertGreaterEqual(cooldown("unknown"), 60)

    def test_shared_read_only_stream(self):
        board = Board()
        for code in COURSES:
            board.publish(code, {"code": code, "sections": []})
        feed = Feed(board, 0)
        self.addCleanup(feed.server_close)
        Thread(target=feed.serve_forever, daemon=True).start()
        self.addCleanup(feed.shutdown)
        url = f"http://127.0.0.1:{feed.server_port}{PATH}"
        self.assertEqual(requests.get(url + "/bad", timeout=2).status_code, 404)
        self.assertEqual(requests.get(url, headers={"Origin": "https://example.org"}, timeout=2).status_code, 403)
        with requests.get(url, stream=True, timeout=3) as response:
            self.assertEqual(response.headers["Content-Type"], "text/event-stream")
            lines = response.iter_lines(chunk_size=1)
            first = json.loads(next(line[6:] for line in lines if line.startswith(b"data: ")))
            self.assertEqual(len(first["courses"]), 3)
            board.publish("CUL 379", {"code": "CUL 379", "sections": [{"seats": 1}]})
            second = json.loads(next(line[6:] for line in lines if line.startswith(b"data: ")))
            self.assertEqual(second["courses"][0]["sections"][0]["seats"], 1)
