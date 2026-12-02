#!/usr/bin/env python3
"""Static Trading Academy web app checks (no network)."""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = ROOT / "trading-class"
REMOTE_URL = re.compile(r"https?://[^\s\"')]+")


class TradingAcademyAppTests(unittest.TestCase):
    def test_app_files_exist_and_the_old_library_is_gone(self) -> None:
        for name in ("index.html", "app.js", "styles.css", "academy.json"):
            self.assertTrue((APP / name).is_file(), name)
        for name in ("course-1.json", "course-2.json", "course-3.json"):
            self.assertTrue((APP / "courses" / name).is_file(), name)
        self.assertFalse((APP / "lessons.json").exists())

    def test_page_introduces_the_academy_for_new_traders(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        self.assertIn("Educational only, not financial advice", html)
        self.assertIn("never traded", html.lower())
        self.assertIn("Trading Academy", html)
        self.assertIn("styles.css", html)
        self.assertIn("app.js", html)
        self.assertIn("viewport", html)
        self.assertIn('data-nav="glossary"', html)

    def test_app_uses_only_local_assets_and_per_course_progress(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        css = (APP / "styles.css").read_text(encoding="utf-8")
        js = (APP / "app.js").read_text(encoding="utf-8")
        for label, blob in (("html", html), ("css", css), ("js", js)):
            remote = REMOTE_URL.findall(blob)
            unexpected = [url for url in remote if "winningedge24.github.io" not in url]
            self.assertEqual(unexpected, [], f"{label} has remote URLs: {unexpected}")
        self.assertIn('ACADEMY_URL = "academy.json"', js)
        self.assertIn("academy.courses", js)
        self.assertIn("localStorage", js)
        self.assertIn("tsc-trading-academy-v1", js)
        self.assertIn("progress.courses", js)
        self.assertNotIn("tsc-trading-class-v1", js)
        self.assertNotIn("lessons.json", js)
        self.assertIn('course.status === "live"', js)
        self.assertIn("Coming soon", js)
        self.assertIn("data-status", js)
        self.assertIn("data-category", js)
        self.assertIn("glossary-lesson", js)
        self.assertIn("#/course/", js)
        self.assertIn("lesson.quiz", js)

    def test_home_page_links_to_the_academy(self) -> None:
        calc = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="trading-class/"', calc)
        self.assertIn("Trading Academy", calc)
        self.assertNotIn("Trading Class", calc)
        tape = (ROOT / "meme-screener" / "index.html").read_text(encoding="utf-8")
        pit = (ROOT / "meme-coins" / "index.html").read_text(encoding="utf-8")
        self.assertIn("../trading-class/", tape)
        self.assertIn("../trading-class/", pit)

    def test_catalog_matches_the_files_the_app_fetches(self) -> None:
        academy = json.loads((APP / "academy.json").read_text(encoding="utf-8"))
        self.assertEqual(len(academy["courses"]), 3)
        loaded = []
        for relative in academy["courses"]:
            path = APP / relative
            self.assertTrue(path.is_file(), relative)
            loaded.append(json.loads(path.read_text(encoding="utf-8")))
        self.assertEqual([course["status"] for course in loaded], ["live", "coming_soon", "coming_soon"])
        course = loaded[0]
        self.assertEqual(len(course["lessons"]), 9)
        self.assertTrue(all(3 <= len(lesson["quiz"]) <= 5 for lesson in course["lessons"]))
        self.assertTrue(all(lesson["terms"] for lesson in course["lessons"]))
        self.assertGreaterEqual(sum(len(lesson["terms"]) for lesson in course["lessons"]), 70)
        self.assertEqual(loaded[1]["lessons"], [])
        self.assertEqual(loaded[2]["lessons"], [])
        self.assertGreaterEqual(len(loaded[1]["preview"]), 4)
        self.assertGreaterEqual(len(loaded[2]["preview"]), 4)


if __name__ == "__main__":
    unittest.main()
