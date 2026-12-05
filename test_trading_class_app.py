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


class IndicatorsCourseTests(unittest.TestCase):
    def test_shelf_keeps_words_links_progress_and_cache_busters(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        js = (APP / "app.js").read_text(encoding="utf-8")
        css = (APP / "styles.css").read_text(encoding="utf-8")
        self.assertIn('href="#/"', html)
        self.assertIn('href="#/words"', html)
        self.assertIn('href="#/tools"', html)
        self.assertIn('href="#/glossary"', html)
        self.assertIn('data-nav="home"', html)
        self.assertIn('data-nav="words"', html)
        self.assertIn('data-nav="tools"', html)
        self.assertIn('"#/words"', js)
        self.assertIn('"#/tools"', js)
        self.assertIn('"#/read/"', js)
        self.assertIn('"#/glossary"', js)
        self.assertIn('"#/tools/glossary"', js)
        self.assertIn('"#/tools/read/"', js)
        self.assertIn('TOOLS_URL = "indicators.json"', js)
        self.assertEqual(js.count("tsc-trading-academy-v1"), 1)
        self.assertIn("completed: Array.isArray(data.completed)", js)
        self.assertNotIn("slider", js.lower())
        css_version = re.search(r"styles\.css\?v=(\d+)", html)
        js_version = re.search(r"app\.js\?v=(\d+)", html)
        self.assertIsNotNone(css_version)
        self.assertIsNotNone(js_version)
        self.assertEqual(css_version.group(1), js_version.group(1))
        self.assertGreaterEqual(int(css_version.group(1)), 19)
        mobile = re.search(r"@media \(max-width: 720px\) \{(.+?)\n\}", css, re.S)
        self.assertIsNotNone(mobile)
        self.assertIn(".course-grid { grid-template-columns: 1fr; }", mobile.group(1))

    def test_tools_pages_have_pictures_and_icons(self) -> None:
        js = (APP / "app.js").read_text(encoding="utf-8")
        tools = json.loads((APP / "indicators.json").read_text(encoding="utf-8"))
        self.assertTrue((APP / "indicators.json").is_file())
        self.assertFalse((APP / "courses").exists())
        for chapter in tools["chapters"]:
            self.assertEqual(len(chapter["quiz"]), 1)
            for item in chapter["pages"]:
                self.assertIn('"' + item["scene"] + '"', js)
                self.assertNotIn("Slide", item["text"])
            for term in chapter["terms"]:
                self.assertIn("\n      " + term["icon"] + ":", js)


class IctCourseTests(unittest.TestCase):
    def test_shelf_adds_ict_without_dropping_the_other_routes(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        js = (APP / "app.js").read_text(encoding="utf-8")
        css = (APP / "styles.css").read_text(encoding="utf-8")
        self.assertIn('href="#/words"', html)
        self.assertIn('href="#/tools"', html)
        self.assertIn('href="#/ict"', html)
        self.assertIn('href="#/glossary"', html)
        self.assertIn('data-nav="ict"', html)
        self.assertIn('"#/words"', js)
        self.assertIn('"#/tools"', js)
        self.assertIn('"#/ict"', js)
        self.assertIn('"#/read/"', js)
        self.assertIn('"#/glossary"', js)
        self.assertIn('"#/tools/glossary"', js)
        self.assertIn('"#/tools/read/"', js)
        self.assertIn('"#/ict/glossary"', js)
        self.assertIn('"#/ict/read/"', js)
        self.assertIn('["words", "tools", "ict"]', js)
        self.assertIn('TOOLS_URL = "indicators.json"', js)
        self.assertIn('ICT_URL = "ict.json"', js)
        self.assertEqual(js.count("tsc-trading-academy-v1"), 1)
        self.assertIn("Three picture books", js)
        css_version = re.search(r"styles\.css\?v=(\d+)", html)
        js_version = re.search(r"app\.js\?v=(\d+)", html)
        self.assertIsNotNone(css_version)
        self.assertIsNotNone(js_version)
        self.assertEqual(css_version.group(1), js_version.group(1))
        self.assertGreaterEqual(int(css_version.group(1)), 20)
        mobile = re.search(r"@media \(max-width: 720px\) \{(.+?)\n\}", css, re.S)
        self.assertIsNotNone(mobile)
        self.assertIn(".course-grid { grid-template-columns: 1fr; }", mobile.group(1))
        self.assertIn("grid-template-columns: repeat(3, 1fr);", css)

    def test_ict_pages_have_pictures_and_icons(self) -> None:
        js = (APP / "app.js").read_text(encoding="utf-8")
        ict = json.loads((APP / "ict.json").read_text(encoding="utf-8"))
        self.assertTrue((APP / "ict.json").is_file())
        self.assertFalse((APP / "courses").exists())
        self.assertFalse((APP / "course-3.json").exists())
        for chapter in ict["chapters"]:
            self.assertEqual(len(chapter["quiz"]), 1)
            for item in chapter["pages"]:
                self.assertIn('"' + item["scene"] + '"', js)
                self.assertNotIn("Slide", item["text"])
            for term in chapter["terms"]:
                self.assertIn("\n      " + term["icon"] + ":", js)


class CatalogMenuTests(unittest.TestCase):
    def test_sticky_menu_catalog_and_progress_route(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        css = (APP / "styles.css").read_text(encoding="utf-8")
        js = (APP / "app.js").read_text(encoding="utf-8")
        self.assertIn('class="topbar"', html)
        self.assertIn('id="nav-toggle"', html)
        self.assertIn('aria-controls="site-menu"', html)
        self.assertIn('aria-expanded="false"', html)
        self.assertIn('aria-controls="courses-panel"', html)
        self.assertIn('id="courses-panel"', html)
        self.assertIn('id="chapters-panel"', html)
        self.assertIn('id="chapters-item"', html)
        self.assertIn('href="#/progress"', html)
        self.assertIn('data-nav="progress"', html)
        self.assertIn(">Dictionary<", html)
        self.assertIn(">My Progress<", html)
        self.assertRegex(html, r">\s*Tools\s*<")
        self.assertIn(">Trading Words<", html)
        self.assertIn("Indicators &amp; Tools", html)
        self.assertIn(">ICT Concepts<", html)
        self.assertIn("Picture Dictionary", html)
        self.assertIn("position: sticky", css)
        self.assertIn(".nav-toggle", css)
        self.assertIn(":focus-visible", css)
        self.assertIn("translateX(100%)", css)
        self.assertIn('"#/progress"', js)
        self.assertIn("chapters-panel", js)
        self.assertIn("Beginner", js)
        self.assertIn("Level 2", js)
        self.assertIn("Level 3", js)
        self.assertIn("progress-fill", js)
        self.assertIn('role="progressbar"', js)
        self.assertIn("aria-expanded", js)
        self.assertIn("ArrowDown", js)
        self.assertIn("Escape", js)
        self.assertIn("inert", js)
        self.assertIn("sceneThumb", js)


class SharedChromeTests(unittest.TestCase):
    def test_every_html_page_includes_the_shared_stylesheet_and_nav(self) -> None:
        pages = [
            ROOT / "index.html",
            ROOT / "calculator" / "index.html",
            ROOT / "meme-screener" / "index.html",
            ROOT / "meme-coins" / "index.html",
            ROOT / "trading-class" / "index.html",
            ROOT / "journal" / "index.html",
        ]
        for path in pages:
            html = path.read_text(encoding="utf-8")
            with self.subTest(page=str(path.relative_to(ROOT))):
                self.assertIn("assets/site.css?v=", html)
                self.assertIn('class="topbar"', html)
                self.assertIn('id="nav-toggle"', html)
                self.assertIn('id="site-menu"', html)
                self.assertIn('aria-controls="site-menu"', html)
                self.assertIn('id="courses-panel"', html)
                self.assertIn('id="more-panel"', html)
                self.assertIn(">Home<", html)
                self.assertIn("Trading Academy", html)
                self.assertIn("Trading Words", html)
                self.assertIn("Hype Tape", html)
                self.assertIn("Position calculator", html)
                self.assertIn("Meme Pit", html)
                self.assertIn('data-nav="journal"', html)
                self.assertRegex(html, r">\s*Tools\s*<")
                self.assertIn('class="page-foot"', html)
                self.assertIn("Educational only, not financial advice", html)
                if path.parent.name == "trading-class":
                    self.assertIn("app.js?v=", html)
                    self.assertIn('href="#/"', html)
                else:
                    self.assertIn("assets/site-nav.js?v=", html)


if __name__ == "__main__":
    unittest.main()
