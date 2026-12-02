#!/usr/bin/env python3
"""Tests for the Trading Academy catalog and lesson poster (no network, no webhooks)."""

from __future__ import annotations

import json
import os
import re
import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import trading_class as tc

ROOT = Path(__file__).resolve().parent
ACADEMY_PATH = ROOT / "trading-class" / "academy.json"
APP_JS = ROOT / "trading-class" / "app.js"

EXPECTED_TITLES = [
    "What Trading Actually Is",
    "Reading a Chart",
    "Buying, Selling, and Positions",
    "Contracts, Ticks, and Points",
    "Orders and Execution",
    "Risk and Reward Basics",
    "Trading Stats That Matter",
    "Market Sessions and Activity",
    "Accounts and Getting Started",
]
EXPECTED_MODULES = [
    "The Market and the Chart",
    "Taking a Trade",
    "Risk, Results, and the Day",
]
CATEGORIES = [
    "Markets",
    "Charts",
    "Positions",
    "Contracts",
    "Orders",
    "Risk",
    "Stats",
    "Sessions",
    "Accounts",
]
REQUIRED_TERMS = [
    "Market",
    "Price",
    "Stock",
    "Futures",
    "Crypto",
    "Ticker",
    "Nasdaq-100",
    "NQ",
    "MNQ",
    "ES",
    "MES",
    "Leverage",
    "Candlestick",
    "OHLC",
    "Open",
    "High",
    "Low",
    "Close",
    "Body",
    "Wick",
    "Green candle",
    "Red candle",
    "Timeframe",
    "Position",
    "Long",
    "Short",
    "Flat",
    "Entry",
    "Exit",
    "Scaling in",
    "Scaling out",
    "P&L",
    "Unrealized P&L",
    "Realized P&L",
    "Contract",
    "Mini",
    "Micro",
    "Tick",
    "Point",
    "Tick value",
    "Point value",
    "Order",
    "Market order",
    "Limit order",
    "Stop order",
    "Bid",
    "Ask",
    "Spread",
    "Fill",
    "Slippage",
    "Stop-loss",
    "Take-profit",
    "Risk-to-reward",
    "Drawdown",
    "Blowing an account",
    "Position sizing",
    "Win rate",
    "Profit factor",
    "Expectancy",
    "Edge",
    "Green day",
    "Red day",
    "Tilt",
    "Revenge trading",
    "RTH",
    "ETH",
    "Overnight",
    "Pre-market",
    "The open",
    "The close",
    "Volume",
    "Liquidity",
    "Volatility",
    "Chop",
    "Trend",
    "Sim",
    "Paper trading",
    "Live account",
    "Funded account",
    "Prop account",
    "Eval",
    "Max drawdown",
    "Margin",
]
OLD_COURSE_PHRASES = (
    "How These Deals Work",
    "Protecting Your Money",
    "Does This Add Up?",
    "Riding a Move",
    "Managing a Trade",
    "Your Head and Your Notes",
    "Before You Start",
    "26-week",
    "26 week",
    "Lesson 0",
    "tsc-trading-class-v1",
    "lessons.json",
)


def reading_words(lesson: dict) -> int:
    chunks = [lesson["one_sentence"], lesson["takeaway"]]
    for section in lesson["sections"]:
        chunks.append(section["body"])
        note = section.get("callout") or {}
        if note.get("text"):
            chunks.append(note["text"])
    return len(re.findall(r"[A-Za-z0-9$']+", " ".join(chunks)))


def lesson_blob(lesson: dict) -> str:
    parts = [lesson["title"], lesson["summary"], lesson["one_sentence"], lesson["takeaway"]]
    for section in lesson["sections"]:
        parts.append(section["body"])
        note = section.get("callout") or {}
        parts.append(str(note.get("text") or ""))
    for term in lesson["terms"]:
        parts.extend([term["term"], term["definition"], term["example"]])
    for question in lesson["quiz"]:
        parts.append(question["question"])
        parts.extend(question["answers"])
        parts.append(question["explanation"])
    return "\n".join(parts)


class CatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.academy, cls.courses = tc.load_catalog(ACADEMY_PATH)
        cls.by_id = {course["id"]: course for course in cls.courses}
        cls.course = cls.by_id["course-1"]
        cls.lessons = cls.course["lessons"]

    def test_academy_lists_three_course_modules(self) -> None:
        self.assertEqual(self.academy.get("title"), "TSC Trading Academy")
        self.assertEqual(self.academy.get("channel_id"), "1576743870258094264")
        self.assertIn("not financial advice", self.academy.get("disclaimer", "").lower())
        self.assertEqual(
            self.academy["courses"],
            ["courses/course-1.json", "courses/course-2.json", "courses/course-3.json"],
        )
        self.assertEqual([course["id"] for course in self.courses], ["course-1", "course-2", "course-3"])
        self.assertEqual([course["number"] for course in self.courses], [1, 2, 3])
        self.assertEqual(tc.validate_catalog(self.academy, self.courses), [])

    def test_course_one_is_live_and_the_others_are_previews(self) -> None:
        self.assertEqual(self.course["status"], "live")
        self.assertEqual(self.course["title"], "Beginner Trading Terms & Jargon")
        self.assertEqual(self.course["start_date"], "2026-12-07")
        self.assertEqual([module["title"] for module in self.course["modules"]], EXPECTED_MODULES)
        coming = [self.by_id["course-2"], self.by_id["course-3"]]
        self.assertEqual([course["status"] for course in coming], ["coming_soon", "coming_soon"])
        self.assertEqual([course["title"] for course in coming], ["Most Used Indicators & Tools", "Trading Concepts"])
        for course in coming:
            self.assertEqual(course["lessons"], [])
            self.assertGreaterEqual(len(course["preview"]), 4)
            for topic in course["preview"]:
                self.assertTrue(topic["title"].strip())
                self.assertTrue(topic["blurb"].strip())

    def test_coming_soon_previews_name_the_planned_topics(self) -> None:
        indicators = " ".join(
            f"{topic['title']} {topic['blurb']}" for topic in self.by_id["course-2"]["preview"]
        ).lower()
        for needle in ("ema", "vwap", "rsi", "keltner", "volume"):
            self.assertIn(needle, indicators)
        concepts = " ".join(
            f"{topic['title']} {topic['blurb']}" for topic in self.by_id["course-3"]["preview"]
        ).lower()
        for needle in ("trend", "pullback", "support", "resistance", "breakout", "risk"):
            self.assertIn(needle, concepts)

    def test_course_one_lessons_are_the_new_curriculum(self) -> None:
        self.assertEqual([lesson["title"] for lesson in self.lessons], EXPECTED_TITLES)
        self.assertEqual([lesson["number"] for lesson in self.lessons], list(range(1, 10)))
        ids = [lesson["id"] for lesson in self.lessons]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(all(tc.SLUG.match(lesson_id) for lesson_id in ids))
        weekly = tc.scheduled_lessons(self.course)
        self.assertEqual([lesson["id"] for lesson in weekly], ids)

    def test_every_lesson_is_short_and_has_a_quiz_and_terms(self) -> None:
        module_ids = {module["id"] for module in self.course["modules"]}
        for lesson in self.lessons:
            with self.subTest(lesson=lesson["id"]):
                self.assertIn(lesson["module"], module_ids)
                self.assertGreaterEqual(len(lesson["sections"]), 2)
                self.assertTrue(any(section.get("callout") for section in lesson["sections"]))
                words = reading_words(lesson)
                self.assertGreaterEqual(words, 250, words)
                self.assertLessEqual(words, 560, words)
                self.assertGreaterEqual(len(lesson["quiz"]), 3)
                self.assertLessEqual(len(lesson["quiz"]), 5)
                self.assertGreaterEqual(len(lesson["terms"]), 3)
                for term in lesson["terms"]:
                    self.assertIn(term["category"], CATEGORIES)
                    self.assertTrue(term["definition"].strip())
                    self.assertTrue(term["example"].strip())

    def test_glossary_covers_every_course_one_term(self) -> None:
        found = [term["term"] for lesson in self.lessons for term in lesson["terms"]]
        self.assertEqual(len(found), len({name.casefold() for name in found}))
        self.assertCountEqual(found, REQUIRED_TERMS)
        used = {term["category"] for lesson in self.lessons for term in lesson["terms"]}
        self.assertEqual(used, set(CATEGORIES))

    def test_contract_math_matches_the_exchange_facts(self) -> None:
        facts = tc.CONTRACT_FACTS
        self.assertEqual(facts["MNQ"], {"point": 2.0, "tick_size": 0.25, "tick_value": 0.50})
        self.assertEqual(facts["NQ"], {"point": 20.0, "tick_size": 0.25, "tick_value": 5.00})
        self.assertEqual(facts["MES"], {"point": 5.0, "tick_size": 0.25, "tick_value": 1.25})
        self.assertEqual(facts["ES"], {"point": 50.0, "tick_size": 0.25, "tick_value": 12.50})
        lesson = next(item for item in self.lessons if item["id"] == "contracts-ticks-points")
        blob = lesson_blob(lesson)
        for needle in ("$2 per point", "$0.50", "$20 per point", "$5 per point", "$50 per point", "$1.25", "$12.50"):
            self.assertIn(needle, blob)
        urls = " ".join(src.get("url") or "" for src in lesson["sources"])
        self.assertIn("cmegroup.com", urls)
        self.assertIn("micro-e-mini-nasdaq-100", urls)

    def test_diagrams_used_by_lessons_exist_in_the_app(self) -> None:
        app = APP_JS.read_text(encoding="utf-8")
        used = {lesson["diagram"]["type"] for lesson in self.lessons}
        self.assertGreaterEqual(len(used), 8)
        for diagram_type in used:
            self.assertIn(diagram_type, app, diagram_type)

    def test_old_single_course_is_gone(self) -> None:
        self.assertFalse((ROOT / "trading-class" / "lessons.json").exists())
        paths = [
            ROOT / "trading_class.py",
            ROOT / "index.html",
            ROOT / "README.md",
            ROOT / ".github" / "workflows" / "trading-class.yml",
        ]
        paths.extend(path for path in (ROOT / "trading-class").rglob("*") if path.is_file())
        for path in paths:
            text = path.read_text(encoding="utf-8")
            for phrase in OLD_COURSE_PHRASES:
                self.assertNotIn(phrase, text, f"{phrase} still in {path.relative_to(ROOT)}")


class MessageLimitTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.academy, courses = tc.load_catalog(ACADEMY_PATH)
        cls.course = tc.course_by_id(courses, "course-1")

    def test_every_lesson_post_fits_discord_and_links_the_lesson(self) -> None:
        lessons = tc.scheduled_lessons(self.course)
        for lesson in lessons:
            message = tc.build_message(self.academy, self.course, lesson)
            with self.subTest(lesson=lesson["id"]):
                self.assertEqual(message["allowed_mentions"], {"parse": []})
                self.assertIn(tc.lesson_url(self.course, lesson), message["content"])
                self.assertIn("#/course/course-1/lesson/" + lesson["id"], message["content"])
                self.assertEqual(len(message["embeds"]), 1)
                self.assertEqual(message["embeds"][0]["author"]["name"], "TSC Trading Academy")
                self.assertEqual(message["poll"]["duration"], 24)
                self.assertFalse(message["poll"]["allow_multiselect"])
                self.assertEqual(message["poll"]["question"]["text"], lesson["quiz"][0]["question"])
                self.assertEqual(tc.validate_message(message), [])

    def test_later_lessons_reveal_the_previous_poll_answer(self) -> None:
        lessons = tc.scheduled_lessons(self.course)
        first = tc.build_message(self.academy, self.course, lessons[0])
        self.assertNotIn("Last lesson's answer", first["embeds"][0]["description"])
        self.assertIsNone(tc.previous_lesson(self.course, lessons[0]))
        previous = lessons[0]
        correct = previous["quiz"][0]["answers"][previous["quiz"][0]["correct_index"]]
        second = tc.build_message(self.academy, self.course, lessons[1])
        description = second["embeds"][0]["description"]
        self.assertEqual(tc.previous_lesson(self.course, lessons[1])["id"], previous["id"])
        self.assertIn("Last lesson's answer", description)
        self.assertIn(correct, description)
        self.assertIn(previous["quiz"][0]["explanation"].split(".")[0], description)

    def test_validate_message_catches_overlong_fields(self) -> None:
        bad = {
            "content": "x" * (tc.CONTENT_LIMIT + 1),
            "embeds": [
                {
                    "title": "t" * (tc.EMBED_TITLE_LIMIT + 1),
                    "description": "d" * (tc.EMBED_DESCRIPTION_LIMIT + 1),
                    "footer": {"text": "f" * (tc.EMBED_FOOTER_LIMIT + 1)},
                }
            ],
            "poll": {
                "question": {"text": "q" * (tc.POLL_QUESTION_LIMIT + 1)},
                "answers": [{"poll_media": {"text": "a" * (tc.POLL_ANSWER_LIMIT + 1)}}],
            },
        }
        errors = tc.validate_message(bad)
        self.assertTrue(any("content" in err for err in errors))
        self.assertTrue(any("title" in err for err in errors))
        self.assertTrue(any("description" in err for err in errors))
        self.assertTrue(any("footer" in err for err in errors))
        self.assertTrue(any("poll question" in err for err in errors))
        self.assertTrue(any("poll answer" in err or "poll has" in err for err in errors))


class ScheduleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.academy, courses = tc.load_catalog(ACADEMY_PATH)
        cls.course = tc.course_by_id(courses, "course-1")

    def test_week_index_follows_the_start_date(self) -> None:
        start = date(2026, 12, 7)
        self.assertIsNone(tc.week_index(date(2026, 12, 6), start, 9))
        self.assertEqual(tc.week_index(date(2026, 12, 7), start, 9), 0)
        self.assertEqual(tc.week_index(date(2026, 12, 13), start, 9), 0)
        self.assertEqual(tc.week_index(date(2026, 12, 14), start, 9), 1)
        self.assertEqual(tc.week_index(date(2027, 2, 1), start, 9), 8)
        self.assertEqual(tc.week_index(date(2027, 2, 7), start, 9), 8)
        self.assertIsNone(tc.week_index(date(2027, 2, 8), start, 9))

    def test_resolve_lesson_uses_manual_override_or_explains_a_miss(self) -> None:
        start = date(2026, 12, 7)
        lesson, reason = tc.resolve_lesson(
            self.course, lesson_number=1, start=start, today=date(2026, 1, 1)
        )
        self.assertEqual(lesson["id"], "what-trading-is")
        self.assertIn("manual", reason)
        none, before = tc.resolve_lesson(
            self.course, lesson_number=None, start=start, today=date(2026, 12, 1)
        )
        self.assertIsNone(none)
        self.assertIn("has not started", before)
        done, after = tc.resolve_lesson(
            self.course, lesson_number=None, start=start, today=date(2027, 2, 8)
        )
        self.assertIsNone(done)
        self.assertIn("complete", after)
        weekly, weekly_reason = tc.resolve_lesson(
            self.course, lesson_number=None, start=start, today=date(2026, 12, 21)
        )
        self.assertEqual(weekly["number"], 3)
        self.assertIn("week index 2", weekly_reason)

    def test_start_date_prefers_the_course_file_over_the_environment(self) -> None:
        previous = os.environ.get("CLASS_START_DATE")
        os.environ["CLASS_START_DATE"] = "2030-01-01"
        try:
            self.assertEqual(tc.parse_start_date(None, self.course, self.academy), date(2026, 12, 7))
            self.assertEqual(tc.parse_start_date("2031-05-04", self.course, self.academy), date(2031, 5, 4))
            bare = {"id": "course-x"}
            self.assertEqual(tc.parse_start_date(None, bare, self.academy), date(2030, 1, 1))
        finally:
            if previous is None:
                os.environ.pop("CLASS_START_DATE", None)
            else:
                os.environ["CLASS_START_DATE"] = previous

    def test_today_pt_uses_los_angeles_calendar_date(self) -> None:
        late = datetime(2026, 12, 8, 7, 0, tzinfo=ZoneInfo("UTC"))
        self.assertEqual(tc.today_pt(late), date(2026, 12, 7))

    def test_course_paths_cannot_escape_the_academy_folder(self) -> None:
        with self.assertRaises(ValueError):
            tc.resolve_course_path(ACADEMY_PATH, "../trading_class.py")
        with self.assertRaises(ValueError):
            tc.resolve_course_path(ACADEMY_PATH, "/etc/passwd")


class RenderAndCliTests(unittest.TestCase):
    def test_render_markdown_includes_the_poll_and_hides_the_answer_from_discord(self) -> None:
        academy, courses = tc.load_catalog(ACADEMY_PATH)
        course = tc.course_by_id(courses, "course-1")
        lesson = tc.scheduled_lessons(course)[0]
        message = tc.build_message(academy, course, lesson)
        text = tc.render_markdown(course, lesson, message)
        self.assertIn("Local preview only", text)
        self.assertIn(lesson["title"], text)
        self.assertIn(lesson["quiz"][0]["question"], text)
        self.assertIn("Correct answer", text)
        self.assertIn(lesson["quiz"][0]["answers"][lesson["quiz"][0]["correct_index"]], text)
        self.assertIn("Full quiz", text)
        self.assertNotIn("discord.com/api/webhooks", text)

    def test_cli_dry_run_writes_a_course_one_preview(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            preview = Path(tmp) / "lesson1.md"
            payload = Path(tmp) / "payload.json"
            code = tc.main(
                [
                    "--academy",
                    str(ACADEMY_PATH),
                    "--course",
                    "course-1",
                    "--lesson",
                    "1",
                    "--render",
                    str(preview),
                    "--json-out",
                    str(payload),
                ]
            )
            self.assertEqual(code, 0)
            self.assertTrue(preview.exists())
            data = json.loads(payload.read_text(encoding="utf-8"))
            self.assertEqual(data["allowed_mentions"], {"parse": []})
            self.assertIn("poll", data)
            self.assertIn("#/course/course-1/lesson/what-trading-is", data["content"])

    def test_cli_refuses_a_coming_soon_course(self) -> None:
        code = tc.main(["--academy", str(ACADEMY_PATH), "--course", "course-2", "--lesson", "1"])
        self.assertEqual(code, 1)
        code_three = tc.main(["--academy", str(ACADEMY_PATH), "--course", "course-3"])
        self.assertEqual(code_three, 1)

    def test_webhook_errors_do_not_include_the_url(self) -> None:
        with self.assertRaises(RuntimeError) as ctx:
            tc.post_message("", {"allowed_mentions": {"parse": []}})
        self.assertNotIn("http", str(ctx.exception).lower())
        self.assertIn("missing", str(ctx.exception).lower())


if __name__ == "__main__":
    unittest.main()
