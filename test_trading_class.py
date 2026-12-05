#!/usr/bin/env python3
"""Tests for the Trading Words picture book and Discord poster."""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import trading_class as tc

ROOT = Path(__file__).resolve().parent
BOOK_PATH = ROOT / "trading-class" / "book.json"
APP_JS = ROOT / "trading-class" / "app.js"

OLD_PHRASES = (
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
    "Coming soon",
    "course-2.json",
    "course-3.json",
)


class BookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.book = tc.load_book(BOOK_PATH)

    def test_one_picture_book_of_ten_chapters(self) -> None:
        self.assertEqual(self.book["title"], "Trading Words")
        self.assertEqual(self.book["channel_id"], "1576743870258094264")
        self.assertIn("not financial advice", self.book["disclaimer"].lower())
        self.assertEqual(self.book["start_date"], "2026-12-07")
        self.assertEqual(len(self.book["chapters"]), 10)
        self.assertEqual(tc.validate_book(self.book), [])
        self.assertFalse((ROOT / "trading-class" / "academy.json").exists())
        self.assertFalse((ROOT / "trading-class" / "courses").exists())

    def test_each_chapter_is_pictures_plus_one_practice(self) -> None:
        app = APP_JS.read_text(encoding="utf-8")
        self.assertNotIn('type="range"', app)
        self.assertNotIn("slider", app.lower())
        titles = [chapter["title"] for chapter in self.book["chapters"]]
        self.assertEqual(
            titles,
            [
                "Buy, Sell & Profit",
                "Candlesticks",
                "Long, Short, Bull & Bear",
                "Ticks, Points & Contracts",
                "Bid, Ask & Orders",
                "Stop-Loss, Take-Profit & Risk",
                "Win Rate & Profit Factor",
                "Market Sessions & Volatility",
                "Accounts & Drawdown",
                "Stocks, Index Funds & Futures",
            ],
        )
        for chapter in self.book["chapters"]:
            with self.subTest(chapter=chapter["id"]):
                self.assertGreaterEqual(len(chapter["pages"]), 2)
                self.assertLessEqual(len(chapter["pages"]), 5)
                self.assertEqual(len(chapter["quiz"]), 1)
                for item in chapter["pages"]:
                    self.assertIn(f'"{item["scene"]}"', app)
                    self.assertNotIn("Slide", item["text"])

    def test_mnq_tick_and_point_dollars_stay_correct(self) -> None:
        self.assertEqual(tc.CONTRACT_FACTS["MNQ"]["point"], 2.0)
        self.assertEqual(tc.CONTRACT_FACTS["MNQ"]["tick_value"], 0.50)
        blob = json.dumps(self.book)
        self.assertIn("$2", blob)
        self.assertIn("$0.50", blob)
        self.assertIn("MNQ", blob)

    def test_dictionary_cards_cover_the_picture_words(self) -> None:
        terms = [item["term"] for chapter in self.book["chapters"] for item in chapter["terms"]]
        self.assertEqual(len(terms), len({name.casefold() for name in terms}))
        for needed in ("Price", "Candlestick", "Long", "Short", "Tick", "Point", "Bid", "Ask", "Stop-loss", "Win rate", "RTH", "Sim", "Drawdown"):
            self.assertIn(needed, terms)

    def test_old_course_language_is_gone(self) -> None:
        paths = [
            ROOT / "trading_class.py",
            ROOT / "index.html",
            ROOT / "README.md",
            ROOT / ".github" / "workflows" / "trading-class.yml",
            ROOT / "trading-class" / "index.html",
            ROOT / "trading-class" / "app.js",
            ROOT / "trading-class" / "book.json",
            ROOT / "trading-class" / "ict.json",
            ROOT / "trading-class" / "README.md",
        ]
        for path in paths:
            text = path.read_text(encoding="utf-8")
            for phrase in OLD_PHRASES:
                self.assertNotIn(phrase, text, f"{phrase} in {path.name}")


class MessageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.book = tc.load_book(BOOK_PATH)

    def test_every_chapter_post_fits_discord(self) -> None:
        for chapter in self.book["chapters"]:
            message = tc.build_message(self.book, chapter)
            with self.subTest(chapter=chapter["id"]):
                self.assertEqual(tc.validate_message(message), [])
                self.assertIn("#/read/" + chapter["id"] + "/0", message["content"])
                self.assertEqual(message["poll"]["question"]["text"], chapter["quiz"][0]["question"])
                self.assertEqual(message["poll"]["duration"], 24)
                self.assertFalse(message["poll"]["allow_multiselect"])

    def test_later_chapters_reveal_the_previous_answer(self) -> None:
        first = tc.build_message(self.book, self.book["chapters"][0])
        self.assertNotIn("Last chapter's answer", first["embeds"][0]["description"])
        previous = self.book["chapters"][0]
        correct = previous["quiz"][0]["answers"][previous["quiz"][0]["correct_index"]]
        second = tc.build_message(self.book, self.book["chapters"][1])
        self.assertIn(correct, second["embeds"][0]["description"])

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
        self.assertGreaterEqual(len(errors), 5)


class ScheduleTests(unittest.TestCase):
    def test_week_index_and_resolve(self) -> None:
        book = tc.load_book(BOOK_PATH)
        start = date(2026, 12, 7)
        self.assertIsNone(tc.week_index(date(2026, 12, 6), start, 9))
        self.assertEqual(tc.week_index(date(2026, 12, 7), start, 9), 0)
        self.assertEqual(tc.week_index(date(2026, 12, 14), start, 9), 1)
        chapter, reason = tc.resolve_chapter(book, lesson_number=1, start=start, today=date(2026, 1, 1))
        self.assertEqual(chapter["id"], "buy-sell")
        self.assertIn("manual", reason)
        missed, before = tc.resolve_chapter(book, lesson_number=None, start=start, today=date(2026, 12, 1))
        self.assertIsNone(missed)
        self.assertIn("has not started", before)
        third, weekly = tc.resolve_chapter(book, lesson_number=None, start=start, today=date(2026, 12, 21))
        self.assertEqual(third["number"], 3)
        self.assertIn("week index 2", weekly)

    def test_start_date_prefers_the_book_file(self) -> None:
        book = tc.load_book(BOOK_PATH)
        previous = os.environ.get("CLASS_START_DATE")
        os.environ["CLASS_START_DATE"] = "2030-01-01"
        try:
            self.assertEqual(tc.parse_start_date(None, book), date(2026, 12, 7))
            self.assertEqual(tc.parse_start_date("2031-05-04", book), date(2031, 5, 4))
        finally:
            if previous is None:
                os.environ.pop("CLASS_START_DATE", None)
            else:
                os.environ["CLASS_START_DATE"] = previous

    def test_today_pt(self) -> None:
        late = datetime(2026, 12, 8, 7, 0, tzinfo=ZoneInfo("UTC"))
        self.assertEqual(tc.today_pt(late), date(2026, 12, 7))


class CliTests(unittest.TestCase):
    def test_render_and_dry_run(self) -> None:
        book = tc.load_book(BOOK_PATH)
        chapter = book["chapters"][0]
        message = tc.build_message(book, chapter)
        text = tc.render_markdown(chapter, message)
        self.assertIn("Local preview only", text)
        self.assertIn(chapter["title"], text)
        self.assertNotIn("discord.com/api/webhooks", text)
        with tempfile.TemporaryDirectory() as tmp:
            preview = Path(tmp) / "chapter.md"
            payload = Path(tmp) / "payload.json"
            code = tc.main(["--book", str(BOOK_PATH), "--lesson", "1", "--render", str(preview), "--json-out", str(payload)])
            self.assertEqual(code, 0)
            data = json.loads(payload.read_text(encoding="utf-8"))
            self.assertIn("#/read/buy-sell/0", data["content"])

    def test_webhook_errors_hide_the_url(self) -> None:
        with self.assertRaises(RuntimeError) as ctx:
            tc.post_message("", {"allowed_mentions": {"parse": []}})
        self.assertNotIn("http", str(ctx.exception).lower())
        self.assertIn("missing", str(ctx.exception).lower())


class IndicatorsBookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.path = ROOT / "trading-class" / "indicators.json"
        cls.book = tc.load_book(cls.path)
        cls.words = tc.load_book(BOOK_PATH)

    def test_tools_book_matches_the_picture_book_rules(self) -> None:
        self.assertEqual(self.book["title"], "Indicators & Tools")
        self.assertIn("not financial advice", self.book["disclaimer"].lower())
        self.assertEqual(tc.validate_book(self.book), [])
        self.assertEqual(
            [chapter["title"] for chapter in self.book["chapters"]],
            [
                "What Indicators Are",
                "Charting Tools",
                "Support, Resistance & Trendlines",
                "Volume",
                "Moving Averages",
                "VWAP",
                "RSI",
                "MACD",
                "Bollinger Bands",
                "Using Tools Together",
            ],
        )
        self.assertEqual(
            [chapter["id"] for chapter in self.book["chapters"]],
            [
                "what-indicators",
                "chart-tools",
                "floors-ceilings",
                "volume-clues",
                "moving-averages",
                "vwap",
                "rsi",
                "macd",
                "bollinger",
                "tool-kit",
            ],
        )

    def test_chapter_ids_do_not_collide_with_trading_words(self) -> None:
        word_ids = {chapter["id"] for chapter in self.words["chapters"]}
        tool_ids = [chapter["id"] for chapter in self.book["chapters"]]
        self.assertEqual(len(tool_ids), len(set(tool_ids)))
        self.assertFalse(word_ids & set(tool_ids))

    def test_dictionary_words_are_unique_and_cover_the_popular_tools(self) -> None:
        terms = [item["term"] for chapter in self.book["chapters"] for item in chapter["terms"]]
        folded = {name.casefold() for name in terms}
        self.assertEqual(len(terms), len(folded))
        for needed in ("Indicator", "Support", "Resistance", "Volume", "SMA", "EMA", "VWAP", "RSI", "MACD", "Bollinger Bands"):
            self.assertIn(needed, terms)

    def test_every_chapter_post_fits_discord(self) -> None:
        for chapter in self.book["chapters"]:
            message = tc.build_message(self.book, chapter)
            with self.subTest(chapter=chapter["id"]):
                self.assertEqual(tc.validate_message(message), [])
                self.assertIn("#/read/" + chapter["id"] + "/0", message["content"])

    def test_render_preview_stays_local(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            preview = Path(tmp) / "chapter.md"
            code = tc.main(["--book", str(self.path), "--lesson", "1", "--render", str(preview)])
            self.assertEqual(code, 0)
            text = preview.read_text(encoding="utf-8")
            self.assertIn("What Indicators Are", text)
            self.assertNotIn("discord.com/api/webhooks", text)


class IctBookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.path = ROOT / "trading-class" / "ict.json"
        cls.book = tc.load_book(cls.path)
        cls.words = tc.load_book(BOOK_PATH)
        cls.tools = tc.load_book(ROOT / "trading-class" / "indicators.json")

    def test_ict_book_matches_the_picture_book_rules(self) -> None:
        self.assertEqual(self.book["title"], "ICT Concepts")
        self.assertIn("not financial advice", self.book["disclaimer"].lower())
        self.assertIn("backtest", json.dumps(self.book).lower())
        self.assertEqual(tc.validate_book(self.book), [])
        self.assertEqual(
            [chapter["title"] for chapter in self.book["chapters"]],
            [
                "What ICT Is",
                "Market Structure",
                "Liquidity",
                "Fair Value Gaps",
                "Order Blocks",
                "Premium & Discount",
                "Sessions & Kill Zones",
                "Power of 3",
                "A Simple Setup",
            ],
        )
        self.assertEqual(
            [chapter["id"] for chapter in self.book["chapters"]],
            [
                "what-ict",
                "market-structure",
                "liquidity",
                "fair-value-gaps",
                "order-blocks",
                "premium-discount",
                "sessions-killzones",
                "power-of-three",
                "simple-setup",
            ],
        )

    def test_chapter_ids_do_not_collide_with_the_other_courses(self) -> None:
        word_ids = {chapter["id"] for chapter in self.words["chapters"]}
        tool_ids = {chapter["id"] for chapter in self.tools["chapters"]}
        ict_ids = [chapter["id"] for chapter in self.book["chapters"]]
        self.assertEqual(len(ict_ids), len(set(ict_ids)))
        self.assertFalse(word_ids & set(ict_ids))
        self.assertFalse(tool_ids & set(ict_ids))
        self.assertFalse(word_ids & tool_ids)

    def test_dictionary_defines_the_core_acronyms(self) -> None:
        terms = [item["term"] for chapter in self.book["chapters"] for item in chapter["terms"]]
        folded = {name.casefold() for name in terms}
        self.assertEqual(len(terms), len(folded))
        for needed in (
            "ICT",
            "Break of structure",
            "Change of character",
            "Market structure shift",
            "Buy-side liquidity",
            "Sell-side liquidity",
            "Equal highs",
            "Equal lows",
            "Liquidity sweep",
            "Fair value gap",
            "Order block",
            "Breaker block",
            "Equilibrium",
            "Premium",
            "Discount",
            "OTE",
            "Kill zone",
            "Power of 3",
            "Judas swing",
            "Daily bias",
        ):
            self.assertIn(needed, terms)
        blob = json.dumps(self.book)
        for acronym, spelled in (
            ("ICT", "Inner Circle Trader"),
            ("BOS", "break of structure"),
            ("CHoCH", "change of character"),
            ("MSS", "market structure shift"),
            ("FVG", "fair value gap"),
            ("OTE", "optimal trade entry"),
            ("AMD", "accumulation, manipulation, and distribution"),
        ):
            self.assertIn(acronym, blob)
            self.assertIn(spelled.lower(), blob.lower())
        self.assertIn("Pacific", blob)
        self.assertIn("Eastern", blob)
        self.assertNotIn("promise of profit", self.book["chapters"][0]["quiz"][0]["answers"][0])

    def test_every_chapter_post_fits_discord(self) -> None:
        for chapter in self.book["chapters"]:
            message = tc.build_message(self.book, chapter)
            with self.subTest(chapter=chapter["id"]):
                self.assertEqual(tc.validate_message(message), [])
                self.assertIn("#/read/" + chapter["id"] + "/0", message["content"])

    def test_render_preview_stays_local(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            preview = Path(tmp) / "chapter.md"
            code = tc.main(["--book", str(self.path), "--lesson", "1", "--render", str(preview)])
            self.assertEqual(code, 0)
            text = preview.read_text(encoding="utf-8")
            self.assertIn("What ICT Is", text)
            self.assertIn("Inner Circle Trader", text)
            self.assertNotIn("discord.com/api/webhooks", text)


if __name__ == "__main__":
    unittest.main()
