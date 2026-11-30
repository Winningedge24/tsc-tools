#!/usr/bin/env python3
"""Tests for the Trading Class library and poster (no network, no webhooks)."""

from __future__ import annotations

import json
import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import trading_class as tc

LIBRARY_PATH = Path(__file__).resolve().parent / "trading-class" / "lessons.json"
REQUIRED_LESSON_FIELDS = (
    "id",
    "week",
    "unit",
    "unit_title",
    "title",
    "hook",
    "concept",
    "example",
    "apply",
    "mistake",
    "homework",
    "sources",
    "quiz",
    "summary",
    "terms",
)
REQUIRED_QUIZ_FIELDS = ("question", "answers", "correct_index", "explanation", "duration_hours")
EXPECTED_UNITS = {
    1: "Futures Jargon",
    2: "Risk Management",
    3: "Expectancy & Profit Factor",
    4: "Momentum Setups",
    5: "Trade Management",
    6: "Psychology & Journaling",
}


class LibrarySchemaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.library = tc.load_library(LIBRARY_PATH)
        cls.lessons = cls.library["lessons"]

    def test_library_has_metadata_and_twenty_six_lessons(self) -> None:
        self.assertEqual(self.library.get("title"), "TSC Trading Class")
        self.assertEqual(self.library.get("channel_id"), "1576743870258094264")
        self.assertTrue(self.library.get("disclaimer"))
        self.assertEqual(len(self.lessons), 26)

    def test_lesson_ids_are_unique_and_sequential(self) -> None:
        ids = [lesson["id"] for lesson in self.lessons]
        self.assertEqual(ids, list(range(1, 27)))
        self.assertEqual([lesson["week"] for lesson in self.lessons], ids)

    def test_every_lesson_has_required_fields_and_nonempty_text(self) -> None:
        for lesson in self.lessons:
            with self.subTest(lesson=lesson["id"]):
                for field in REQUIRED_LESSON_FIELDS:
                    self.assertIn(field, lesson)
                for field in ("title", "hook", "concept", "example", "apply", "mistake", "homework"):
                    self.assertTrue(str(lesson[field]).strip(), f"{field} empty on lesson {lesson['id']}")
                self.assertIsInstance(lesson["sources"], list)
                self.assertGreaterEqual(len(lesson["sources"]), 1)
                for src in lesson["sources"]:
                    self.assertTrue(str(src.get("name") or "").strip())

    def test_units_cover_the_curriculum(self) -> None:
        titles = {lesson["unit"]: lesson["unit_title"] for lesson in self.lessons}
        self.assertEqual(titles, EXPECTED_UNITS)
        self.assertEqual(self.lessons[0]["unit"], 1)
        self.assertEqual(self.lessons[0]["unit_title"], "Futures Jargon")
        # Unit 1 is the jargon block and comes first.
        unit_one = [lesson for lesson in self.lessons if lesson["unit"] == 1]
        self.assertGreaterEqual(len(unit_one), 8)
        self.assertTrue(all(lesson["id"] <= 10 for lesson in unit_one))

    def test_every_lesson_has_a_valid_quiz(self) -> None:
        for lesson in self.lessons:
            quiz = lesson["quiz"]
            with self.subTest(lesson=lesson["id"]):
                for field in REQUIRED_QUIZ_FIELDS:
                    self.assertIn(field, quiz)
                answers = quiz["answers"]
                self.assertIsInstance(answers, list)
                self.assertGreaterEqual(len(answers), 3)
                self.assertLessEqual(len(answers), 4)
                self.assertTrue(str(quiz["question"]).strip())
                self.assertTrue(str(quiz["explanation"]).strip())
                self.assertEqual(int(quiz["duration_hours"]), 24)
                correct = int(quiz["correct_index"])
                self.assertGreaterEqual(correct, 0)
                self.assertLess(correct, len(answers))
                for answer in answers:
                    self.assertTrue(str(answer).strip())
                    self.assertLessEqual(len(str(answer)), tc.POLL_ANSWER_LIMIT)

    def test_mnq_contract_math_is_stated_correctly(self) -> None:
        """Lock the CME multipliers so a later edit cannot silently change them."""
        facts = tc.CONTRACT_FACTS
        self.assertEqual(facts["MNQ"], {"point": 2.0, "tick_size": 0.25, "tick_value": 0.50})
        self.assertEqual(facts["NQ"], {"point": 20.0, "tick_size": 0.25, "tick_value": 5.00})
        self.assertEqual(facts["MES"], {"point": 5.0, "tick_size": 0.25, "tick_value": 1.25})
        self.assertEqual(facts["ES"], {"point": 50.0, "tick_size": 0.25, "tick_value": 12.50})
        lesson_two = " ".join(
            str(self.lessons[1][field]) for field in ("concept", "example", "homework", "quiz")
        )
        # Lesson 2 is the contract-spec lesson and must teach these numbers.
        self.assertIn("$2 per point", lesson_two)
        self.assertIn("$0.50", lesson_two)
        self.assertIn("$20 per point", lesson_two)
        self.assertIn("$5 per point", lesson_two)
        self.assertIn("$50 per point", lesson_two)
        self.assertIn("$1.25", lesson_two)
        self.assertIn("$12.50", lesson_two)


    def test_every_lesson_has_a_short_summary_and_glossary_terms(self) -> None:
        for lesson in self.lessons:
            with self.subTest(lesson=lesson["id"]):
                self.assertTrue(str(lesson["summary"]).strip())
                self.assertLessEqual(len(str(lesson["summary"])), 140)
                terms = lesson["terms"]
                self.assertIsInstance(terms, list)
                self.assertGreaterEqual(len(terms), 1)
                for term in terms:
                    self.assertTrue(str(term.get("term") or "").strip())
                    self.assertTrue(str(term.get("definition") or "").strip())

    def test_known_diagram_types_are_supported_by_the_app(self) -> None:
        app = (Path(__file__).resolve().parent / "trading-class" / "app.js").read_text(encoding="utf-8")
        used = {
            (lesson.get("diagram") or {}).get("type")
            for lesson in self.lessons
            if (lesson.get("diagram") or {}).get("type")
        }
        for diagram_type in used:
            # The app registers each SVG under DIAGRAMS.<type> or "type": function
            self.assertIn(diagram_type, app, f"diagram type {diagram_type} missing from app.js")



class MessageLimitTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.library = tc.load_library(LIBRARY_PATH)

    def test_every_rendered_message_fits_discord_limits(self) -> None:
        for lesson in self.library["lessons"]:
            message = tc.build_message(self.library, lesson)
            with self.subTest(lesson=lesson["id"]):
                self.assertEqual(message["allowed_mentions"], {"parse": []})
                self.assertIn(tc.CLASS_APP_URL + "#/lesson/" + str(lesson["id"]), message.get("content") or "")
                self.assertEqual(len(message["embeds"]), 1)
                self.assertEqual(message["poll"]["duration"], 24)
                self.assertFalse(message["poll"]["allow_multiselect"])
                errors = tc.validate_message(message)
                self.assertEqual(errors, [], errors)

    def test_lesson_two_and_later_reveal_the_previous_answer(self) -> None:
        lesson_one = tc.build_message(self.library, self.library["lessons"][0])
        self.assertNotIn("Last week's answer", lesson_one["embeds"][0]["description"])
        previous = self.library["lessons"][0]
        correct = previous["quiz"]["answers"][previous["quiz"]["correct_index"]]
        lesson_two = tc.build_message(self.library, self.library["lessons"][1])
        description = lesson_two["embeds"][0]["description"]
        self.assertIn("Last week's answer", description)
        self.assertIn(correct, description)
        self.assertIn(previous["quiz"]["explanation"].split(".")[0], description)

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


class WeekIndexTests(unittest.TestCase):
    def test_week_index_is_computed_from_start_date_without_commits(self) -> None:
        start = date(2026, 12, 7)
        self.assertIsNone(tc.week_index(date(2026, 12, 6), start, 26))
        self.assertEqual(tc.week_index(date(2026, 12, 7), start, 26), 0)
        self.assertEqual(tc.week_index(date(2026, 12, 13), start, 26), 0)
        self.assertEqual(tc.week_index(date(2026, 12, 14), start, 26), 1)
        # Week 26 of a 26-lesson class is index 25 (May 31–June 6, 2027).
        self.assertEqual(tc.week_index(date(2027, 5, 31), start, 26), 25)
        self.assertEqual(tc.week_index(date(2027, 6, 6), start, 26), 25)
        self.assertIsNone(tc.week_index(date(2027, 6, 7), start, 26))

    def test_resolve_lesson_uses_manual_override_or_explains_a_miss(self) -> None:
        library = tc.load_library(LIBRARY_PATH)
        start = date(2026, 12, 7)
        lesson, reason = tc.resolve_lesson(
            library, lesson_number=1, start=start, today=date(2026, 1, 1)
        )
        self.assertEqual(lesson["id"], 1)
        self.assertIn("manual", reason)
        none, before = tc.resolve_lesson(
            library, lesson_number=None, start=start, today=date(2026, 12, 1)
        )
        self.assertIsNone(none)
        self.assertIn("has not started", before)
        done, after = tc.resolve_lesson(
            library, lesson_number=None, start=start, today=date(2027, 12, 1)
        )
        self.assertIsNone(done)
        self.assertIn("complete", after)
        weekly, weekly_reason = tc.resolve_lesson(
            library, lesson_number=None, start=start, today=date(2026, 12, 21)
        )
        self.assertEqual(weekly["id"], 3)
        self.assertIn("week index 2", weekly_reason)

    def test_today_pt_uses_los_angeles_calendar_date(self) -> None:
        # 11 p.m. PT on Dec 7 is already Dec 8 in UTC.
        late = datetime(2026, 12, 8, 7, 0, tzinfo=ZoneInfo("UTC"))
        self.assertEqual(tc.today_pt(late), date(2026, 12, 7))


class RenderAndCliTests(unittest.TestCase):
    def test_render_markdown_includes_embed_poll_and_hidden_answer(self) -> None:
        library = tc.load_library(LIBRARY_PATH)
        lesson = library["lessons"][0]
        message = tc.build_message(library, lesson)
        text = tc.render_markdown(library, lesson, message)
        self.assertIn("Local preview only", text)
        self.assertIn(lesson["title"], text)
        self.assertIn(lesson["quiz"]["question"], text)
        self.assertIn("Correct answer", text)
        self.assertIn(lesson["quiz"]["answers"][lesson["quiz"]["correct_index"]], text)
        self.assertNotIn("discord.com/api/webhooks", text)

    def test_cli_dry_run_writes_preview_and_does_not_post(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            preview = Path(tmp) / "lesson1.md"
            payload = Path(tmp) / "payload.json"
            code = tc.main(
                [
                    "--library",
                    str(LIBRARY_PATH),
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
            self.assertIn("embeds", data)

    def test_webhook_errors_do_not_include_the_url(self) -> None:
        with self.assertRaises(RuntimeError) as ctx:
            tc.post_message("", {"allowed_mentions": {"parse": []}})
        self.assertNotIn("http", str(ctx.exception).lower())
        self.assertIn("missing", str(ctx.exception).lower())


if __name__ == "__main__":
    unittest.main()
