#!/usr/bin/env python3
"""Post one Trading Words picture-book chapter to Discord.

The book is static JSON. No model is called at runtime.
Webhook URLs come from TRADING_CLASS_WEBHOOK_URL or --webhook-file.
This module never logs a webhook URL.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import date, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

PT = ZoneInfo("America/Los_Angeles")
USER_AGENT = "TSC-Tools/1.0 (https://winningedge24.github.io/tsc-tools/)"

CONTENT_LIMIT = 2000
EMBED_TITLE_LIMIT = 256
EMBED_DESCRIPTION_LIMIT = 4096
EMBED_FOOTER_LIMIT = 2048
POLL_QUESTION_LIMIT = 300
POLL_ANSWER_LIMIT = 55
POLL_MIN_ANSWERS = 3
POLL_MAX_ANSWERS = 4

DEFAULT_BOOK = Path(__file__).resolve().parent / "trading-class" / "book.json"
DEFAULT_COLOR = 0xE6B450
CLASS_APP_URL = "https://winningedge24.github.io/tsc-tools/trading-class/"
DEFAULT_START = date(2026, 12, 7)
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
WORD = re.compile(r"[A-Za-z0-9$']+")

CONTRACT_FACTS = {
    "MNQ": {"point": 2.0, "tick_size": 0.25, "tick_value": 0.50},
    "NQ": {"point": 20.0, "tick_size": 0.25, "tick_value": 5.00},
    "MES": {"point": 5.0, "tick_size": 0.25, "tick_value": 1.25},
    "ES": {"point": 50.0, "tick_size": 0.25, "tick_value": 12.50},
}



def load_book(path: str | Path) -> dict[str, Any]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Book file must be an object with a chapters array.")
    if isinstance(data.get("parts"), list) and data["parts"]:
        data["unit"] = "part"
        if not isinstance(data.get("chapters"), list):
            data["chapters"] = data["parts"]
    if not isinstance(data.get("chapters"), list):
        raise ValueError("Book file must be an object with a chapters array.")
    return data


def word_count(text: str) -> int:
    return len(WORD.findall(text or ""))


def validate_book(book: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    chapters = book.get("chapters") or []
    if not str(book.get("title") or "").strip():
        errors.append("Book needs a title.")
    if not str(book.get("disclaimer") or "").strip():
        errors.append("Book needs a disclaimer.")
    if [chapter.get("number") for chapter in chapters if isinstance(chapter, dict)] != list(range(1, len(chapters) + 1)):
        errors.append("Chapter numbers must be 1..N in order.")
    seen: set[str] = set()
    for chapter in chapters:
        if not isinstance(chapter, dict):
            errors.append("A chapter is not an object.")
            continue
        label = f"chapter {chapter.get('number')}"
        chapter_id = str(chapter.get("id") or "")
        if not SLUG.match(chapter_id):
            errors.append(f"{label}: id must be a lowercase slug")
        elif chapter_id in seen:
            errors.append(f"{label}: duplicate id")
        seen.add(chapter_id)
        for field in ("title", "summary"):
            if not str(chapter.get(field) or "").strip():
                errors.append(f"{label}: {field} is required")
        part_book = book.get("unit") == "part"
        page_min, page_max = (4, 6) if part_book else (2, 5)
        word_min, word_max = (18, 80) if part_book else (5, 45)
        quiz_min, quiz_max = (5, 8) if part_book else (1, 2)
        pages = chapter.get("pages")
        if not isinstance(pages, list) or not page_min <= len(pages) <= page_max:
            errors.append(f"{label}: needs {page_min} to {page_max} picture pages")
            pages = []
        for index, item in enumerate(pages, start=1):
            if not isinstance(item, dict):
                errors.append(f"{label} page {index}: not an object")
                continue
            if not str(item.get("term") or "").strip() or not str(item.get("scene") or "").strip():
                errors.append(f"{label} page {index}: needs a term and a scene")
            count = word_count(str(item.get("text") or ""))
            if not word_min <= count <= word_max:
                errors.append(f"{label} page {index}: {count} words (need {word_min}–{word_max})")
        quiz = chapter.get("quiz")
        if not isinstance(quiz, list) or not quiz_min <= len(quiz) <= quiz_max:
            if part_book:
                errors.append(f"{label}: practice needs {quiz_min} to {quiz_max} questions")
            else:
                errors.append(f"{label}: practice needs 1 or 2 questions")
            quiz = []
        for q_index, question in enumerate(quiz, start=1):
            if not isinstance(question, dict):
                errors.append(f"{label}: quiz {q_index} is not an object")
                continue
            prompt = str(question.get("question") or "")
            answers = question.get("answers")
            if not prompt.strip() or len(prompt) > POLL_QUESTION_LIMIT:
                errors.append(f"{label}: quiz {q_index} question length")
            if not isinstance(answers, list) or not (POLL_MIN_ANSWERS <= len(answers) <= POLL_MAX_ANSWERS):
                errors.append(f"{label}: quiz {q_index} needs 3 or 4 answers")
                answers = []
            for answer in answers:
                if not str(answer).strip() or len(str(answer)) > POLL_ANSWER_LIMIT:
                    errors.append(f"{label}: an answer is empty or longer than {POLL_ANSWER_LIMIT}")
            correct = question.get("correct_index")
            if not isinstance(correct, int) or not answers or not 0 <= correct < len(answers):
                errors.append(f"{label}: quiz {q_index} correct_index")
            if not str(question.get("explanation") or "").strip():
                errors.append(f"{label}: quiz {q_index} needs an explanation")
        terms = chapter.get("terms")
        if not isinstance(terms, list) or len(terms) < 3:
            errors.append(f"{label}: needs at least 3 dictionary words")
        else:
            for item in terms:
                if not isinstance(item, dict):
                    errors.append(f"{label}: a dictionary card is not an object")
                    continue
                for field in ("term", "definition", "example", "category", "icon"):
                    if not str(item.get(field) or "").strip():
                        errors.append(f"{label}: dictionary card missing {field}")
    return errors


def chapter_by_number(book: dict[str, Any], number: int) -> dict[str, Any]:
    chapters = book["chapters"]
    if number < 1 or number > len(chapters):
        raise ValueError(f"Chapter {number} is out of range (1–{len(chapters)}).")
    return chapters[number - 1]


def previous_chapter(book: dict[str, Any], chapter: dict[str, Any]) -> dict[str, Any] | None:
    number = int(chapter.get("number") or 0)
    if number <= 1:
        return None
    return chapter_by_number(book, number - 1)


def parse_start_date(value: str | None, book: dict[str, Any] | None = None) -> date:
    if value and value.strip():
        return date.fromisoformat(value.strip())
    if book and str(book.get("start_date") or "").strip():
        return date.fromisoformat(str(book["start_date"]).strip())
    env = (os.environ.get("CLASS_START_DATE") or "").strip()
    if env:
        return date.fromisoformat(env)
    return DEFAULT_START


def today_pt(now: datetime | None = None) -> date:
    current = now or datetime.now(PT)
    if current.tzinfo is None:
        current = current.replace(tzinfo=PT)
    return current.astimezone(PT).date()


def week_index(today: date, start: date, lesson_count: int) -> int | None:
    if today < start or lesson_count <= 0:
        return None
    index = (today - start).days // 7
    if index < 0 or index >= lesson_count:
        return None
    return index


def chapter_url(chapter: dict[str, Any]) -> str:
    return f"{CLASS_APP_URL}#/read/{chapter['id']}/0"


def compose_title(chapter: dict[str, Any]) -> str:
    return f"Chapter {chapter['number']} · {chapter['title']}"


def compose_description(book: dict[str, Any], chapter: dict[str, Any], prev: dict[str, Any] | None) -> str:
    parts: list[str] = []
    if prev is not None:
        question = prev["quiz"][0]
        correct = question["answers"][int(question["correct_index"])]
        parts.append(
            f"**Last chapter's answer**\nChapter {prev['number']} ({prev['title']}): **{correct}**\n{question['explanation']}"
        )
        parts.append("────────")
    parts.append(f"**{book['title']}**")
    parts.append(f"**Chapter {chapter['number']}: {chapter['title']}**")
    parts.append("")
    for item in chapter["pages"]:
        parts.append(f"**{str(item.get('term') or '').strip()}**")
        parts.append(str(item.get("text") or "").strip())
        parts.append("")
    parts.append("The poll is the short practice at the end of this chapter.")
    return "\n".join(parts).strip()


def build_message(book: dict[str, Any], chapter: dict[str, Any]) -> dict[str, Any]:
    question = chapter["quiz"][0]
    embed: dict[str, Any] = {
        "title": compose_title(chapter),
        "description": compose_description(book, chapter, previous_chapter(book, chapter)),
        "color": int(book.get("embed_color") or DEFAULT_COLOR),
        "author": {"name": "TSC Trading Academy"},
    }
    footer = str(book.get("disclaimer") or "").strip()
    if footer:
        embed["footer"] = {"text": footer}
    return {
        "content": f"Turn the pages, and take the quiz, in the picture book: {chapter_url(chapter)}",
        "allowed_mentions": {"parse": []},
        "embeds": [embed],
        "poll": {
            "question": {"text": str(question["question"]).strip()},
            "answers": [{"poll_media": {"text": str(answer)}} for answer in question["answers"]],
            "duration": int(book.get("poll_duration_hours") or 24),
            "allow_multiselect": False,
        },
    }


def validate_message(message: dict[str, Any]) -> list[str]:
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
    question = (poll.get("question") or {}).get("text") or ""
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


def render_markdown(chapter: dict[str, Any], message: dict[str, Any]) -> str:
    embed = (message.get("embeds") or [{}])[0]
    poll = message.get("poll") or {}
    question = chapter["quiz"][0]
    correct = question["answers"][int(question["correct_index"])]
    lines = [
        f"# Trading Words — Chapter {chapter['number']} sample",
        "",
        "Local preview only. This was not posted to Discord.",
        "",
        f"**Title:** {embed.get('title') or ''}",
        "",
        str(embed.get("description") or ""),
        "",
        f"**Question:** {(poll.get('question') or {}).get('text') or ''}",
        "",
    ]
    for index, ans in enumerate(poll.get("answers") or [], start=1):
        lines.append(f"{index}. {((ans.get('poll_media') or {}).get('text') or '')}")
    lines.extend(["", f"**Correct answer** (not shown on the poll): {correct}", "", f"**Explanation:** {question['explanation']}", ""])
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


def resolve_chapter(
    book: dict[str, Any],
    *,
    lesson_number: int | None,
    start: date,
    today: date,
) -> tuple[dict[str, Any] | None, str]:
    chapters = book["chapters"]
    if lesson_number is not None:
        return chapter_by_number(book, lesson_number), f"chapter {lesson_number} (manual)"
    index = week_index(today, start, len(chapters))
    if today < start:
        return None, f"Book has not started (start {start.isoformat()}, today {today.isoformat()})."
    if index is None:
        return None, f"Book is complete ({len(chapters)} chapters from {start.isoformat()})."
    chapter = chapters[index]
    return chapter, f"week index {index} (chapter {chapter['number']}) from start {start.isoformat()}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Post or render a Trading Words chapter.")
    parser.add_argument("--book", default=str(DEFAULT_BOOK), help="Path to book.json")
    parser.add_argument("--lesson", type=int, default=None, help="1-based chapter number")
    parser.add_argument("--start-date", default=None, help="YYYY-MM-DD schedule start. Overrides the book file.")
    parser.add_argument("--post", action="store_true", help="POST the chapter to Discord. Off by default.")
    parser.add_argument("--webhook-file", default=None, help="Read the webhook URL from this file.")
    parser.add_argument("--render", default=None, help="Write a markdown preview to this path.")
    parser.add_argument("--json-out", default=None, help="Write the webhook payload JSON to this path.")
    args = parser.parse_args(argv)

    book = load_book(args.book)
    problems = validate_book(book)
    if problems:
        print("Picture book failed validation:", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        return 1
    start = parse_start_date(args.start_date, book)
    try:
        chapter, reason = resolve_chapter(book, lesson_number=args.lesson, start=start, today=today_pt())
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    if chapter is None:
        print(reason)
        return 0
    message = build_message(book, chapter)
    errors = validate_message(message)
    if errors:
        print("Message failed Discord limits:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print(f"Prepared {reason}. Title: {compose_title(chapter)}")
    if args.render:
        path = Path(args.render)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(render_markdown(chapter, message), encoding="utf-8")
        print(f"Wrote preview to {path}")
    if args.json_out:
        path = Path(args.json_out)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(message, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote payload to {path}")
    if args.post:
        message_id = post_message(read_webhook(args.webhook_file), message)
        print(f"Posted chapter {chapter['number']} (message id {message_id or 'unknown'}).")
    else:
        print("Dry run. Nothing was posted.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
