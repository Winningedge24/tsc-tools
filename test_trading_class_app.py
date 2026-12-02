#!/usr/bin/env python3
"""Static Trading Words picture-book checks (no network)."""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = ROOT / "trading-class"
REMOTE_URL = re.compile(r"https?://[^\s\"')]+")


class PictureBookAppTests(unittest.TestCase):
    def test_book_files_exist_and_the_old_catalog_is_gone(self) -> None:
        for name in ("index.html", "app.js", "styles.css", "book.json"):
            self.assertTrue((APP / name).is_file(), name)
        self.assertFalse((APP / "academy.json").exists())
        self.assertFalse((APP / "lessons.json").exists())
        self.assertFalse((APP / "courses").exists())

    def test_page_is_a_picture_book_for_new_readers(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        self.assertIn("Educational only, not financial advice", html)
        self.assertIn("never traded", html.lower())
        self.assertIn("picture book", html.lower())
        self.assertIn('data-nav="glossary"', html)
        self.assertIn("Picture Dictionary", html)
        self.assertIn("viewport", html)

    def test_app_is_local_and_has_a_play_widget_for_every_chapter(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        css = (APP / "styles.css").read_text(encoding="utf-8")
        js = (APP / "app.js").read_text(encoding="utf-8")
        for label, blob in (("html", html), ("css", css), ("js", js)):
            remote = [url for url in REMOTE_URL.findall(blob) if "winningedge24.github.io" not in url]
            self.assertEqual(remote, [], label)
        self.assertIn('BOOK_URL = "book.json"', js)
        self.assertIn("tsc-trading-academy-v1", js)
        self.assertIn("localStorage", js)
        self.assertIn("page-next", js)
        self.assertIn("dict-card", js)
        self.assertNotIn('type="range"', js)
        self.assertNotIn("slider", js.lower())
        book = json.loads((APP / "book.json").read_text(encoding="utf-8"))
        self.assertEqual(len(book["chapters"]), 10)
        for chapter in book["chapters"]:
            self.assertEqual(len(chapter["quiz"]), 1)
            for item in chapter["pages"]:
                self.assertIn('"' + item["scene"] + '"', js)
        self.assertNotIn("coming_soon", js)
        self.assertNotIn("Coming soon", js)

    def test_home_page_still_links_here(self) -> None:
        calc = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="trading-class/"', calc)
        self.assertIn("Trading", calc)
        tape = (ROOT / "meme-screener" / "index.html").read_text(encoding="utf-8")
        pit = (ROOT / "meme-coins" / "index.html").read_text(encoding="utf-8")
        self.assertIn("../trading-class/", tape)
        self.assertIn("../trading-class/", pit)


if __name__ == "__main__":
    unittest.main()
