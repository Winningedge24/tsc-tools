#!/usr/bin/env python3
"""Post a pre-written weekly Trading Class lesson to Discord.

The lesson library is static JSON. No model is called at runtime.
Week position is computed from CLASS_START_DATE; this script never commits.

Webhook URLs come from TRADING_CLASS_WEBHOOK_URL or --webhook-file.
This module never logs a webhook URL.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import date, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

PT = ZoneInfo("America/Los_Angeles")
USER_AGENT = "TSC-Tools/1.0 (https://winningedge24.github.io/tsc-tools/)"

# Discord limits
CONTENT_LIMIT = 2000
EMBED_TITLE_LIMIT = 256
EMBED_DESCRIPTION_LIMIT = 4096
EMBED_FOOTER_LIMIT = 2048
POLL_QUESTION_LIMIT = 300
POLL_ANSWER_LIMIT = 55
POLL_MIN_ANSWERS = 3
POLL_MAX_ANSWERS = 4

DEFAULT_LIBRARY = Path(__file__).resolve().parent / "trading-class" / "lessons.json"
DEFAULT_COLOR = 0xE6B450
CLASS_APP_URL = "https://winningedge24.github.io/tsc-tools/trading-class/"
DEFAULT_START = date(2026, 12, 7)  # Monday; used only after the schedule is approved

CONTRACT_FACTS = {
    "MNQ": {"point": 2.0, "tick_size": 0.25, "tick_value": 0.50},
    "NQ": {"point": 20.0, "tick_size": 0.25, "tick_value": 5.00},
    "MES": {"point": 5.0, "tick_size": 0.25, "tick_value": 1.25},
    "ES": {"point": 50.0, "tick_size": 0.25, "tick_value": 12.50},
}


def load_library(path: str | Path) -> dict[str, Any]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("lessons"), list):
        raise ValueError("Library must be an object with a lessons array.")
    return data


def parse_start_date(value: str | None) -> date:
    raw = (value or os.environ.get("CLASS_START_DATE") or DEFAULT_START.isoformat()).strip()
    return date.fromisoformat(raw)


def today_pt(now: datetime | None = None) -> date:
    current = now or datetime.now(PT)
    if current.tzinfo is None:
        current = current.replace(tzinfo=PT)
    return current.astimezone(PT).date()


def week_index(today: date, start: date, lesson_count: int) -> int | None:
    """0-based lesson index, or None if the class has not started or is finished."""
    if today < start:
        return None
    index = (today - start).days // 7
    if index < 0 or index >= lesson_count:
        return None
    return index


def weekly_lessons(library: dict[str, Any]) -> list[dict[str, Any]]:
    """Lessons that can go out on the weekly Discord schedule (id >= 1)."""
    return [lesson for lesson in library["lessons"] if int(lesson.get("id") or 0) >= 1]


def lesson_by_number(library: dict[str, Any], number: int) -> dict[str, Any]:
    lessons = weekly_lessons(library)
    if number < 1 or number > len(lessons):
        raise ValueError(f"Lesson {number} is out of range (1–{len(lessons)}).")
    return lessons[number - 1]


def previous_lesson(library: dict[str, Any], lesson: dict[str, Any]) -> dict[str, Any] | None:
    current_id = int(lesson["id"])
    if current_id <= 1:
        return None
    matches = [item for item in weekly_lessons(library) if int(item["id"]) == current_id - 1]
    return matches[0] if matches else None


def _join_sources(sources: list[dict[str, Any]]) -> str:
    names = []
    for src in sources:
        name = str(src.get("name") or "").strip()
        if name:
            names.append(name)
    return "; ".join(names)


def format_reveal(prev: dict[str, Any]) -> str:
    quiz = prev["quiz"]
    answers = quiz["answers"]
    correct = answers[int(quiz["correct_index"])]
    title = prev["title"]
    explanation = str(quiz["explanation"]).strip()
    return (
        f"**Last week's answer**\n"
        f"Lesson {prev['id']} ({title}): **{correct}**\n"
        f"{explanation}"
    )


def compose_description(lesson: dict[str, Any], prev: dict[str, Any] | None) -> str:
    parts: list[str] = []
    if prev is not None:
        parts.append(format_reveal(prev))
        parts.append("────────")
    parts.append(f"**Unit {lesson['unit']} — {lesson['unit_title']}**")
    parts.append(f"**Lesson {lesson['id']}: {lesson['title']}**")
    parts.append("")
    one = str(lesson.get("one_sentence") or lesson.get("summary") or "").strip()
    if one:
        parts.append(f"**In one sentence:** {one}")
        parts.append("")
    parts.append(str(lesson["hook"]).strip())
    parts.append("")
    parts.append("**The idea**")
    parts.append(str(lesson["concept"]).strip())
    parts.append("")
    parts.append("**A simple example**")
    parts.append(str(lesson["example"]).strip())
    parts.append("")
    parts.append("**What to do with this**")
    parts.append(str(lesson["apply"]).strip())
    parts.append("")
    parts.append("**Watch out for this**")
    parts.append(str(lesson["mistake"]).strip())
    parts.append("")
    parts.append("**Try this**")
    parts.append(str(lesson["homework"]).strip())
    takeaway = str(lesson.get("takeaway") or "").strip()
    if takeaway:
        parts.append("")
        parts.append(f"**Remember this:** {takeaway}")
    sources = _join_sources(list(lesson.get("sources") or []))
    if sources:
        parts.append("")
        parts.append(f"*Sources: {sources}*")
    parts.append("")
    parts.append("Answer the poll below. Next week's class posts the answer and a short explanation.")
    return "\n".join(parts).strip()


def compose_title(lesson: dict[str, Any]) -> str:
    return f"Week {lesson['id']} · {lesson['unit_title']} · {lesson['title']}"


def build_poll(lesson: dict[str, Any]) -> dict[str, Any]:
    quiz = lesson["quiz"]
    duration = int(quiz.get("duration_hours") or 24)
    return {
        "question": {"text": str(quiz["question"]).strip()},
        "answers": [{"poll_media": {"text": str(a)}} for a in quiz["answers"]],
        "duration": duration,
        "allow_multiselect": False,
    }


def build_message(library: dict[str, Any], lesson: dict[str, Any]) -> dict[str, Any]:
    prev = previous_lesson(library, lesson)
    color = int(library.get("embed_color") or DEFAULT_COLOR)
    footer = str(library.get("disclaimer") or "").strip()
    description = compose_description(lesson, prev)
    title = compose_title(lesson)
    embed: dict[str, Any] = {
        "title": title,
        "description": description,
        "color": color,
        "author": {"name": "TSC Trading Class"},
    }
    if footer:
        embed["footer"] = {"text": footer}
    app_url = CLASS_APP_URL + "#/lesson/" + str(lesson["id"])
    content = f"Read this week's lesson, and take the quiz, in the class app: {app_url}"
    return {
        "content": content,
        "allowed_mentions": {"parse": []},
        "embeds": [embed],
        "poll": build_poll(lesson),
    }


def validate_message(message: dict[str, Any]) -> list[str]:
    """Return human-readable limit violations (empty means OK)."""
    errors: list[str] = []
    content = message.get("content") or ""
    if len(content) > CONTENT_LIMIT:
        errors.append(f"content is {len(content)} chars (max {CONTENT_LIMIT})")
    for i, embed in enumerate(message.get("embeds") or []):
        title = embed.get("title") or ""
        desc = embed.get("description") or ""
        footer = (embed.get("footer") or {}).get("text") or ""
        if len(title) > EMBED_TITLE_LIMIT:
            errors.append(f"embed[{i}] title is {len(title)} chars (max {EMBED_TITLE_LIMIT})")
        if len(desc) > EMBED_DESCRIPTION_LIMIT:
            errors.append(f"embed[{i}] description is {len(desc)} chars (max {EMBED_DESCRIPTION_LIMIT})")
        if len(footer) > EMBED_FOOTER_LIMIT:
            errors.append(f"embed[{i}] footer is {len(footer)} chars (max {EMBED_FOOTER_LIMIT})")
    poll = message.get("poll") or {}
    question = ((poll.get("question") or {}).get("text") or "")
    if len(question) > POLL_QUESTION_LIMIT:
        errors.append(f"poll question is {len(question)} chars (max {POLL_QUESTION_LIMIT})")
    answers = poll.get("answers") or []
    if not (POLL_MIN_ANSWERS <= len(answers) <= POLL_MAX_ANSWERS):
        errors.append(f"poll has {len(answers)} answers (need {POLL_MIN_ANSWERS}–{POLL_MAX_ANSWERS})")
    for j, ans in enumerate(answers):
        text = ((ans.get("poll_media") or {}).get("text") or "")
        if len(text) > POLL_ANSWER_LIMIT:
            errors.append(f"poll answer {j + 1} is {len(text)} chars (max {POLL_ANSWER_LIMIT})")
    return errors


def render_markdown(library: dict[str, Any], lesson: dict[str, Any], message: dict[str, Any]) -> str:
    embed = (message.get("embeds") or [{}])[0]
    poll = message.get("poll") or {}
    answers = poll.get("answers") or []
    quiz = lesson["quiz"]
    correct = quiz["answers"][int(quiz["correct_index"])]
    color = embed.get("color") or 0
    lines = [
        f"# TSC Trading Class — Lesson {lesson['id']} sample",
        "",
        "Local preview only. This was not posted to Discord.",
        "",
        "## Embed",
        "",
        f"**Author:** {(embed.get('author') or {}).get('name') or ''}",
        f"**Title:** {embed.get('title') or ''}",
        f"**Color:** #{int(color):06X}",
        "",
        str(embed.get("description") or ""),
        "",
        f"**Footer:** {(embed.get('footer') or {}).get('text') or ''}",
        "",
        f"## Poll ({int(poll.get('duration') or 24)} hours, one choice)",
        "",
        f"**Question:** {(poll.get('question') or {}).get('text') or ''}",
        "",
    ]
    for i, ans in enumerate(answers, start=1):
        text = ((ans.get("poll_media") or {}).get("text") or "")
        lines.append(f"{i}. {text}")
    lines.extend(
        [
            "",
            f"**Correct answer** (revealed in the next lesson post, not shown on the Discord poll): {correct}",
            "",
            f"**Explanation:** {quiz['explanation']}",
            "",
        ]
    )
    return "\n".join(lines)


def read_webhook(webhook_file: str | None) -> str:
    env = (os.environ.get("TRADING_CLASS_WEBHOOK_URL") or "").strip()
    if env:
        return env
    if webhook_file:
        return Path(webhook_file).read_text(encoding="utf-8").strip()
    return ""


def post_message(webhook_url: str, message: dict[str, Any]) -> str:
    url = (webhook_url or "").strip()
    if not url:
        raise RuntimeError("Discord webhook URL is missing.")
    sep = "&" if "?" in url else "?"
    post_url = f"{url}{sep}wait=true"
    body = dict(message)
    body["allowed_mentions"] = {"parse": []}
    payload = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        post_url,
        data=payload,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read()
            data = json.loads(raw.decode("utf-8")) if raw else {}
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Discord webhook failed with HTTP {exc.code}.") from None
    except urllib.error.URLError as exc:
        raise RuntimeError("Discord webhook request failed.") from exc
    return str((data or {}).get("id") or "")


def resolve_lesson(
    library: dict[str, Any],
    *,
    lesson_number: int | None,
    start: date,
    today: date,
) -> tuple[dict[str, Any] | None, str]:
    lessons = weekly_lessons(library)
    if lesson_number is not None:
        return lesson_by_number(library, lesson_number), f"lesson {lesson_number} (manual)"
    index = week_index(today, start, len(lessons))
    if today < start:
        return None, f"Class has not started (start {start.isoformat()}, today {today.isoformat()})."
    if index is None:
        return None, f"Class is complete ({len(lessons)} weekly lessons from {start.isoformat()})."
    lesson = lessons[index]
    return lesson, f"week index {index} (lesson {lesson['id']}) from start {start.isoformat()}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Post or render a TSC Trading Class lesson.")
    parser.add_argument("--library", default=str(DEFAULT_LIBRARY), help="Path to lessons.json")
    parser.add_argument("--lesson", type=int, default=None, help="1-based lesson number (overrides the start date)")
    parser.add_argument("--start-date", default=None, help="YYYY-MM-DD start date (Monday). Or set CLASS_START_DATE.")
    parser.add_argument("--post", action="store_true", help="POST the lesson to Discord. Off by default.")
    parser.add_argument("--webhook-file", default=None, help="Read the webhook URL from this file.")
    parser.add_argument("--render", default=None, help="Write a markdown preview to this path.")
    parser.add_argument("--json-out", default=None, help="Write the webhook payload JSON to this path.")
    args = parser.parse_args(argv)

    library = load_library(args.library)
    start = parse_start_date(args.start_date)
    today = today_pt()
    lesson, reason = resolve_lesson(
        library, lesson_number=args.lesson, start=start, today=today
    )
    if lesson is None:
        print(reason)
        return 0

    message = build_message(library, lesson)
    errors = validate_message(message)
    if errors:
        print("Message failed Discord limits:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(f"Prepared {reason}. Title: {compose_title(lesson)}")
    if args.render:
        path = Path(args.render)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(render_markdown(library, lesson, message), encoding="utf-8")
        print(f"Wrote preview to {path}")
    if args.json_out:
        path = Path(args.json_out)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(message, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote payload to {path}")
    if args.post:
        message_id = post_message(read_webhook(args.webhook_file), message)
        print(f"Posted lesson {lesson['id']} (message id {message_id or 'unknown'}).")
    else:
        print("Dry run. Nothing was posted.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
