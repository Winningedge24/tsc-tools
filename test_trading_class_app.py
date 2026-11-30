#!/usr/bin/env python3
"""Static Trading Class web app checks (no network)."""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = ROOT / "trading-class"
REMOTE_URL = re.compile(r"https?://[^\s\"')]+")


class TradingClassAppTests(unittest.TestCase):
    def test_app_files_exist(self) -> None:
        for name in ("index.html", "app.js", "styles.css", "lessons.json"):
            self.assertTrue((APP / name).is_file(), name)

    def test_footer_disclaimer_is_on_the_page(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        self.assertIn("Educational only, not financial advice", html)
        self.assertIn("never traded", html.lower())
        self.assertIn("styles.css", html)
        self.assertIn("app.js", html)
        self.assertIn("viewport", html)

    def test_app_uses_only_local_assets(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        css = (APP / "styles.css").read_text(encoding="utf-8")
        js = (APP / "app.js").read_text(encoding="utf-8")
        for label, blob in (("html", html), ("css", css), ("js", js)):
            remote = REMOTE_URL.findall(blob)
            unexpected = [url for url in remote if "winningedge24.github.io" not in url]
            self.assertEqual(unexpected, [], f"{label} has remote URLs: {unexpected}")
        self.assertIn('LESSONS_URL = "lessons.json"', js)
        self.assertIn("localStorage", js)
        self.assertIn("tsc-trading-class-v1", js)

    def test_calculator_and_screener_pages_link_to_the_class(self) -> None:
        calc = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertTrue("href=\"trading-class/\"" in calc)
        self.assertIn("Trading Class", calc)
        tape = (ROOT / "meme-screener" / "index.html").read_text(encoding="utf-8")
        pit = (ROOT / "meme-coins" / "index.html").read_text(encoding="utf-8")
        self.assertIn("../trading-class/", tape)
        self.assertIn("../trading-class/", pit)

    def test_library_is_the_same_file_the_app_loads(self) -> None:
        data = json.loads((APP / "lessons.json").read_text(encoding="utf-8"))
        self.assertEqual(len(data["lessons"]), 27)
        ids = sorted(lesson["id"] for lesson in data["lessons"])
        self.assertEqual(ids, list(range(0, 27)))
        self.assertTrue(all("quiz" in lesson and "summary" in lesson for lesson in data["lessons"]))
        self.assertTrue(all("one_sentence" in lesson and "takeaway" in lesson for lesson in data["lessons"]))
        intro = next(lesson for lesson in data["lessons"] if lesson["id"] == 0)
        self.assertIn("Trading", intro["title"])


if __name__ == "__main__":
    unittest.main()
