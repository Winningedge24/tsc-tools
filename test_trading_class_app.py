#!/usr/bin/env python3
"""Static Trading Words picture-book checks (no network)."""

from __future__ import annotations

import json
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = ROOT / "trading-class"
REMOTE_URL = re.compile(r"https?://[^\s\"')]+")
_LINK_TAG = re.compile(r"<link\b[^>]*>", re.IGNORECASE)
_REL_ATTR = re.compile(
    r"""\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""",
    re.IGNORECASE,
)
_HINT_RELS = frozenset({"preconnect", "dns-prefetch"})


def remote_urls(text: str) -> list[str]:
    """Remote URLs that load a script, stylesheet, or data.

    A URL that appears only in a rel=preconnect or rel=dns-prefetch link is
    a connection hint, so it is ignored. The same URL outside that hint is kept.
    """

    def strip_hint(match: re.Match[str]) -> str:
        tag = match.group(0)
        rel = _REL_ATTR.search(tag)
        if rel is None:
            return tag
        value = next(part for part in rel.groups() if part is not None)
        tokens = set(value.lower().split())
        if tokens and tokens <= _HINT_RELS:
            return ""
        return tag

    return REMOTE_URL.findall(_LINK_TAG.sub(strip_hint, text))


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
            remote = [url for url in remote_urls(blob) if "winningedge24.github.io" not in url]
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
        self.assertGreaterEqual(int(css_version.group(1)), 19)
        self.assertGreaterEqual(int(js_version.group(1)), 19)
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
        self.assertIn('["words", "tools", "ict", "grimes", "deep", "advanced"]', js)
        self.assertIn('TOOLS_URL = "indicators.json"', js)
        self.assertIn('ICT_URL = "ict.json"', js)
        self.assertRegex(js, r'GRIMES_URL = "grimes\.json(?:\?v=\d+)?"')
        self.assertEqual(js.count("tsc-trading-academy-v1"), 1)
        self.assertIn("Six picture books", js)
        css_version = re.search(r"styles\.css\?v=(\d+)", html)
        js_version = re.search(r"app\.js\?v=(\d+)", html)
        self.assertIsNotNone(css_version)
        self.assertIsNotNone(js_version)
        self.assertGreaterEqual(int(css_version.group(1)), 19)
        self.assertGreaterEqual(int(js_version.group(1)), 19)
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


class GrimesCourseTests(unittest.TestCase):
    def test_price_action_is_on_the_shelf_and_in_the_menu(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        js = (APP / "app.js").read_text(encoding="utf-8")
        home = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="#/grimes"', html)
        self.assertIn('data-nav="grimes"', html)
        self.assertIn(">Price Action<", html)
        self.assertIn('href="trading-class/#/grimes"', home)
        self.assertIn('"#/grimes"', js)
        self.assertIn('"#/grimes/glossary"', js)
        self.assertIn('"#/grimes/read/"', js)
        self.assertRegex(js, r'GRIMES_URL = "grimes\.json(?:\?v=\d+)?"')
        self.assertIn("quiz-retry", js)
        self.assertIn("Try again", js)
        self.assertIn("Start over", js)
        book = json.loads((APP / "grimes.json").read_text(encoding="utf-8"))
        self.assertEqual(book["title"], "Price Action")
        self.assertGreaterEqual(len(book["chapters"]), 6)
        quiz = book["chapters"][-1]
        self.assertGreaterEqual(len(quiz["quiz"]), 8)
        seen = []
        for chapter in book["chapters"]:
            self.assertGreaterEqual(len(chapter["quiz"]), 1)
            if chapter["id"] != "gm-quiz":
                self.assertEqual(len(chapter["quiz"]), 1)
            for item in chapter["pages"]:
                self.assertIn('"' + item["scene"] + '"', js)
                self.assertNotIn("Slide", item["text"])
            for question in chapter["quiz"]:
                self.assertIn('"' + question["scene"] + '"', js)
                self.assertIn(question["explanation"], json.dumps(book))
                self.assertGreaterEqual(len(question["answers"]), 2)
            for term in chapter["terms"]:
                self.assertIn("\n      " + term["icon"] + ":", js)
                seen.append(term["term"].casefold())
        self.assertEqual(len(seen), len(set(seen)))
        joined = json.dumps(book)
        for word in ("Pivot", "Leg", "Pullback", "Failure test", "Anti", "Climax", "Accumulation"):
            self.assertIn(word, joined)
        guide = book["chapters"][0]
        self.assertEqual(guide["pages"][2]["term"], "Impulse and Pullback")
        self.assertIn("both trend legs", guide["pages"][2]["text"])
        self.assertEqual(guide["pages"][10]["scene"], "gm-measure")
        self.assertIn("gm-measure", js)


class GrimesDeepCourseTests(unittest.TestCase):
    def test_deep_dive_is_on_the_shelf_and_in_the_menu(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        js = (APP / "app.js").read_text(encoding="utf-8")
        home = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="#/deep"', html)
        self.assertIn('data-nav="deep"', html)
        self.assertIn(">Grimes: Deep Dive<", html)
        self.assertIn("Intermediate", html)
        self.assertIn('href="trading-class/#/deep"', home)
        self.assertIn('"#/deep"', js)
        self.assertIn('"#/deep/glossary"', js)
        self.assertIn('"#/deep/read/"', js)
        self.assertIn('DEEP_URL = "grimes-deep.json"', js)
        book = json.loads((APP / "grimes-deep.json").read_text(encoding="utf-8"))
        self.assertEqual(book["title"], "Grimes: Deep Dive")
        self.assertGreaterEqual(len(book["chapters"]), 7)
        self.assertLessEqual(len(book["chapters"]), 8)
        seen = []
        for chapter in book["chapters"]:
            self.assertGreaterEqual(len(chapter["pages"]), 2)
            self.assertLessEqual(len(chapter["pages"]), 5)
            self.assertGreaterEqual(len(chapter["quiz"]), 1)
            self.assertLessEqual(len(chapter["quiz"]), 2)
            for item in chapter["pages"]:
                self.assertIn('"' + item["scene"] + '"', js)
                self.assertNotIn("Slide", item["text"])
            for question in chapter["quiz"]:
                self.assertIn('"' + question["scene"] + '"', js)
                self.assertGreaterEqual(len(question["answers"]), 2)
            for term in chapter["terms"]:
                self.assertIn("\n      " + term["icon"] + ":", js)
                seen.append(term["term"].casefold())
        self.assertEqual(len(seen), len(set(seen)))
        joined = json.dumps(book)
        for word in ("Expectancy", "Spring", "Upthrust", "ATR", "Keltner", "MAE", "MFE"):
            self.assertIn(word, joined)


class GrimesAdvancedCourseTests(unittest.TestCase):
    def test_advanced_course_is_a_part_list(self) -> None:
        html = (APP / "index.html").read_text(encoding="utf-8")
        js = (APP / "app.js").read_text(encoding="utf-8")
        home = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="#/advanced"', html)
        self.assertIn('data-nav="advanced"', html)
        self.assertIn(">Grimes Advanced<", html)
        self.assertIn('href="trading-class/#/advanced"', home)
        self.assertIn('"#/advanced"', js)
        self.assertIn('"#/advanced/glossary"', js)
        self.assertIn('"#/advanced/read/"', js)
        self.assertIn('ADVANCED_URL = "grimes-advanced.json"', js)
        self.assertIn("Back to Parts", js)
        self.assertIn("Back to Chapters", js)
        self.assertIn("Back to Courses", js)
        book = json.loads((APP / "grimes-advanced.json").read_text(encoding="utf-8"))
        self.assertEqual(book["title"], "Grimes Advanced")
        self.assertEqual(book["unit"], "part")
        self.assertIn("not financial advice", book["disclaimer"].lower())
        parts = book["parts"]
        self.assertEqual(
            [part["title"] for part in parts],
            [
                "The Trader's Edge",
                "The Market Cycle and the Four Trades",
                "On Trends",
                "On Trading Ranges",
                "Interfaces between Trends and Ranges",
                "Practical Trading Templates",
                "Tools for Confirmation",
                "Trade Management",
                "Risk Management",
                "Trade Examples",
                "The Trader's Mind",
                "Becoming a Trader",
            ],
        )
        seen = []
        for part in parts:
            self.assertGreaterEqual(len(part["pages"]), 4)
            self.assertLessEqual(len(part["pages"]), 6)
            self.assertGreaterEqual(len(part["quiz"]), 5)
            self.assertLessEqual(len(part["quiz"]), 8)
            for item in part["pages"]:
                self.assertIn('"' + item["scene"] + '"', js)
                self.assertNotIn("Slide", item["text"])
            for question in part["quiz"]:
                self.assertIn('"' + question["scene"] + '"', js)
                self.assertGreaterEqual(len(question["answers"]), 3)
                self.assertTrue(question["explanation"].strip())
            for term in part["terms"]:
                self.assertIn("\n      " + term["icon"] + ":", js)
                seen.append(term["term"].casefold())
        self.assertEqual(len(seen), len(set(seen)))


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
        self.assertIn("translateX(-100%)", css)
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


class HubGreetingTests(unittest.TestCase):
    def test_greeting_replaces_the_old_heading(self) -> None:
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        hello = (ROOT / "assets" / "hub-hello.js").read_text(encoding="utf-8")
        self.assertIn('id="hub-greeting"', html)
        self.assertIn("Good morning, trader", html)
        self.assertIn("Traders Support Collective", html)
        self.assertNotIn("Tools and a trading academy", html)
        self.assertIn("tsc-profile-v1", hello)
        self.assertIn("hub-hello.js?v=", html)
        self.assertIn("<h1 id=\"hub-greeting\">", html)
        script = (
            "const h = require('./assets/hub-hello.js');\n"
            "const chips = h.resumeChips({\n"
            "  academy: { completed: ['what-indicators', 'ema', 'vwap'] },\n"
            "  courses: [{ short: 'Indicators', readHash: 'trading-class/#/tools/read/{id}/0', chapters: [\n"
            "    { id: 'what-indicators', number: 1 }, { id: 'ema', number: 2 }, { id: 'vwap', number: 3 }, { id: 'volume', number: 4 }\n"
            "  ]}],\n"
            "  journal: { trades: [{ needsReview: true }, { needsReview: true }, { needsReview: false }] }\n"
            "});\n"
            "process.stdout.write(JSON.stringify({\n"
            "  morning: h.greetingLine(9, ''),\n"
            "  edgeMorning: h.greetingWhen(5),\n"
            "  lateMorning: h.greetingWhen(11),\n"
            "  afternoon: h.greetingWhen(12),\n"
            "  lateAfternoon: h.greetingWhen(16),\n"
            "  evening: h.greetingLine(18, 'Sean'),\n"
            "  lateEvening: h.greetingWhen(21),\n"
            "  night: h.greetingWhen(22),\n"
            "  early: h.greetingWhen(4),\n"
            "  name: h.cleanName('  <b>Sean</b>  '),\n"
            "  clipped: h.cleanName('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcd'),\n"
            "  round: h.readProfile(h.profileJson('Sean')).name,\n"
            "  bio: h.readProfile(h.profileJson('Sean', 'Hello')).bio,\n"
            "  safeBio: h.cleanBio('  <img src=x onerror=alert(1)>I\\'m here<script>alert(1)</script>  '),\n"
            "  bioLimit: h.cleanBio('x'.repeat(180)).length,\n"
            "  missing: h.remoteUnavailable({ code: 'PGRST205', message: 'Could not find the table public.profiles in the schema cache' }),\n"
            "  denied: h.remoteUnavailable({ code: '42501', message: 'permission denied' }),\n"
            "  keptLocal: h.chooseProfile({ name: 'Sean', bio: 'Hi', updatedAt: '' }, null).source,\n"
            "  chips: chips.map(c => c.label),\n"
            "  stat: h.journalStatLine({ trades: [{ pnl: 10, needsReview: true }, { pnl: -5, needsReview: true }, { pnl: 1 }] })\n"
            "}));\n"
        )
        completed = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True, check=False)
        if completed.returncode != 0:
            self.fail(completed.stderr or completed.stdout)
        data = json.loads(completed.stdout)
        self.assertEqual(data["morning"], "Good morning, trader \U0001f44b")
        self.assertEqual(data["edgeMorning"], "Good morning")
        self.assertEqual(data["lateMorning"], "Good morning")
        self.assertEqual(data["afternoon"], "Good afternoon")
        self.assertEqual(data["lateAfternoon"], "Good afternoon")
        self.assertEqual(data["evening"], "Good evening, Sean \U0001f44b")
        self.assertEqual(data["lateEvening"], "Good evening")
        self.assertEqual(data["night"], "Still up")
        self.assertEqual(data["early"], "Still up")
        self.assertEqual(data["name"], "Sean")
        self.assertEqual(len(data["clipped"]), 32)
        self.assertEqual(data["round"], "Sean")
        self.assertEqual(data["bio"], "Hello")
        self.assertEqual(data["safeBio"], "I'm here")
        self.assertEqual(data["bioLimit"], 150)
        self.assertTrue(data["missing"])
        self.assertFalse(data["denied"])
        self.assertEqual(data["keptLocal"], "local")
        self.assertEqual(data["chips"], ["Continue: Indicators chapter 4", "3 trades to journal"])
        home = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('id="hub-journal"', home)
        self.assertIn("Log a trade", home)
        self.assertIn('href="journal/#journal"', home)
        tools = home.split('<h2 class="section-label">Tools</h2>', 1)[1]
        self.assertNotIn("journal/", tools)
        self.assertIn("journalStatLine", hello)
        self.assertEqual(data["stat"], "3 trades · 67% win rate · 3 to journal")


class SharedChromeTests(unittest.TestCase):
    def test_every_html_page_includes_the_shared_stylesheet_and_nav(self) -> None:
        pages = [
            ROOT / "index.html",
            ROOT / "calculator" / "index.html",
            ROOT / "meme-screener" / "index.html",
            ROOT / "meme-coins" / "index.html",
            ROOT / "trading-class" / "index.html",
            ROOT / "journal" / "index.html",
            ROOT / "studies" / "index.html",
            ROOT / "news" / "index.html",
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
                self.assertIn(">Dashboard<", html)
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
