#!/usr/bin/env python3
"""Post one Trading Academy lesson to Discord.

Course files are static JSON. No model is called at runtime.
The weekly position is computed from the course start date; this script never commits.

Webhook URLs come from TRADING_CLASS_WEBHOOK_URL or --webhook-file.
This module never logs a webhook URL.

Course 1 is the live course. Later courses are separate JSON files listed in
academy.json. Flip a course to "live" and add lessons; this poster does not
need a rewrite.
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

DEFAULT_ACADEMY = Path(__file__).resolve().parent / "trading-class" / "academy.json"
DEFAULT_COURSE_ID = "course-1"
DEFAULT_COLOR = 0xE6B450
CLASS_APP_URL = "https://winningedge24.github.io/tsc-tools/trading-class/"
DEFAULT_START = date(2026, 12, 7)
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
CALLOUT_KINDS = {"example", "watch", "try", "picture", "math"}

CONTRACT_FACTS = {
    "MNQ": {"point": 2.0, "tick_size": 0.25, "tick_value": 0.50},
    "NQ": {"point": 20.0, "tick_size": 0.25, "tick_value": 5.00},
    "MES": {"point": 5.0, "tick_size": 0.25, "tick_value": 1.25},
    "ES": {"point": 50.0, "tick_size": 0.25, "tick_value": 12.50},
}


def load_json(path: str | Path) -> Any:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def load_academy(path: str | Path) -> dict[str, Any]:
    data = load_json(path)
    if not isinstance(data, dict) or not isinstance(data.get("courses"), list):
        raise ValueError("Academy file must be an object with a courses array.")
    if not data["courses"] or not all(isinstance(item, str) and item.strip() for item in data["courses"]):
        raise ValueError("Academy courses must be a list of relative file paths.")
    return data


def resolve_course_path(academy_path: str | Path, relative: str) -> Path:
    rel = Path(relative)
    if rel.is_absolute() or any(part == ".." for part in rel.parts):
        raise ValueError(f"Course path must stay inside the academy folder: {relative}")
    root = Path(academy_path).resolve().parent
    full = (root / rel).resolve()
    if full != root and root not in full.parents:
        raise ValueError(f"Course path must stay inside the academy folder: {relative}")
    return full


def load_course(path: str | Path) -> dict[str, Any]:
    data = load_json(path)
    if not isinstance(data, dict):
        raise ValueError(f"Course file must be a JSON object: {path}")
    return data


def load_catalog(academy_path: str | Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    path = Path(academy_path)
    academy = load_academy(path)
    courses = [load_course(resolve_course_path(path, relative)) for relative in academy["courses"]]
    return academy, courses


def course_by_id(courses: list[dict[str, Any]], course_id: str) -> dict[str, Any]:
    matches = [course for course in courses if course.get("id") == course_id]
    if not matches:
        known = ", ".join(str(course.get("id") or "?") for course in courses) or "none"
        raise ValueError(f"Unknown course '{course_id}'. Known courses: {known}.")
    return matches[0]


def _nonempty(value: Any) -> bool:
    return bool(str(value or "").strip())


def validate_course(course: dict[str, Any]) -> list[str]:
    """Return schema problems for one course module. Empty means the module is usable."""
    errors: list[str] = []
    label = str(course.get("id") or course.get("title") or "course")
    if not SLUG.match(str(course.get("id") or "")):
        errors.append(f"{label}: id must be a lowercase slug")
    if not isinstance(course.get("number"), int) or course["number"] < 1:
        errors.append(f"{label}: number must be a positive integer")
    for field in ("title", "summary", "status"):
        if not _nonempty(course.get(field)):
            errors.append(f"{label}: {field} is required")
    status = course.get("status")
    if status not in {"live", "coming_soon"}:
        errors.append(f"{label}: status must be live or coming_soon")
    lessons = course.get("lessons")
    preview = course.get("preview")
    if not isinstance(lessons, list):
        errors.append(f"{label}: lessons must be a list")
        lessons = []
    if not isinstance(preview, list):
        errors.append(f"{label}: preview must be a list")
        preview = []
    modules = course.get("modules") if isinstance(course.get("modules"), list) else []
    module_ids = {str(item.get("id")) for item in modules if isinstance(item, dict)}

    if status == "coming_soon":
        if lessons:
            errors.append(f"{label}: coming_soon courses keep lessons empty until they go live")
        if len(preview) < 4:
            errors.append(f"{label}: coming_soon courses need at least 4 preview topics")
        for index, topic in enumerate(preview, start=1):
            if not isinstance(topic, dict) or not _nonempty(topic.get("title")) or not _nonempty(topic.get("blurb")):
                errors.append(f"{label}: preview topic {index} needs a title and a blurb")
        return errors

    if status == "live" and not lessons:
        errors.append(f"{label}: a live course needs lessons")
    if status == "live" and not modules:
        errors.append(f"{label}: a live course needs modules so lessons can be grouped")

    numbers = [lesson.get("number") for lesson in lessons if isinstance(lesson, dict)]
    if numbers != list(range(1, len(lessons) + 1)):
        errors.append(f"{label}: lesson numbers must be 1..{len(lessons)} in order")

    seen_ids: set[str] = set()
    for lesson in lessons:
        if not isinstance(lesson, dict):
            errors.append(f"{label}: a lesson is not an object")
            continue
        lesson_label = f"{label} lesson {lesson.get('number')}"
        lesson_id = str(lesson.get("id") or "")
        if not SLUG.match(lesson_id):
            errors.append(f"{lesson_label}: id must be a lowercase slug")
        elif lesson_id in seen_ids:
            errors.append(f"{lesson_label}: duplicate id {lesson_id}")
        seen_ids.add(lesson_id)
        for field in ("title", "summary", "one_sentence", "takeaway", "module"):
            if not _nonempty(lesson.get(field)):
                errors.append(f"{lesson_label}: {field} is required")
        if len(str(lesson.get("summary") or "")) > 140:
            errors.append(f"{lesson_label}: summary is longer than 140 characters")
        if str(lesson.get("module") or "") not in module_ids:
            errors.append(f"{lesson_label}: module is not listed on the course")
        sections = lesson.get("sections")
        if not isinstance(sections, list) or len(sections) < 2:
            errors.append(f"{lesson_label}: needs at least 2 sections")
            sections = []
        callouts = 0
        for section in sections:
            if not isinstance(section, dict) or not _nonempty(section.get("heading")) or not _nonempty(section.get("body")):
                errors.append(f"{lesson_label}: each section needs a heading and a body")
                continue
            note = section.get("callout")
            if note is None:
                continue
            callouts += 1
            if not isinstance(note, dict) or note.get("kind") not in CALLOUT_KINDS or not _nonempty(note.get("text")):
                errors.append(f"{lesson_label}: callout needs a known kind and text")
        if callouts < 1:
            errors.append(f"{lesson_label}: needs at least one callout")
        terms = lesson.get("terms")
        if not isinstance(terms, list) or len(terms) < 3:
            errors.append(f"{lesson_label}: needs at least 3 glossary terms")
            terms = []
        for term in terms:
            if not isinstance(term, dict):
                errors.append(f"{lesson_label}: a glossary term is not an object")
                continue
            for field in ("term", "definition", "example", "category"):
                if not _nonempty(term.get(field)):
                    errors.append(f"{lesson_label}: glossary term missing {field}")
        quiz = lesson.get("quiz")
        if not isinstance(quiz, list) or not (3 <= len(quiz) <= 5):
            errors.append(f"{lesson_label}: quiz needs 3 to 5 questions")
            quiz = []
        for q_index, question in enumerate(quiz, start=1):
            if not isinstance(question, dict):
                errors.append(f"{lesson_label}: quiz question {q_index} is not an object")
                continue
            prompt = str(question.get("question") or "")
            answers = question.get("answers")
            if not prompt.strip() or len(prompt) > POLL_QUESTION_LIMIT:
                errors.append(f"{lesson_label}: quiz question {q_index} must be 1–{POLL_QUESTION_LIMIT} characters")
            if not isinstance(answers, list) or not (POLL_MIN_ANSWERS <= len(answers) <= POLL_MAX_ANSWERS):
                errors.append(f"{lesson_label}: quiz question {q_index} needs {POLL_MIN_ANSWERS}–{POLL_MAX_ANSWERS} answers")
                answers = []
            if len({str(answer) for answer in answers}) != len(answers):
                errors.append(f"{lesson_label}: quiz question {q_index} has duplicate answers")
            for answer in answers:
                text = str(answer or "")
                if not text.strip() or len(text) > POLL_ANSWER_LIMIT:
                    errors.append(
                        f"{lesson_label}: an answer on question {q_index} must be 1–{POLL_ANSWER_LIMIT} characters"
                    )
            correct = question.get("correct_index")
            if not isinstance(correct, int) or not answers or not (0 <= correct < len(answers)):
                errors.append(f"{lesson_label}: quiz question {q_index} has a bad correct_index")
            explanation = str(question.get("explanation") or "")
            if not explanation.strip() or len(explanation) > 400:
                errors.append(f"{lesson_label}: quiz question {q_index} needs an explanation of 1–400 characters")
        diagram = lesson.get("diagram")
        if diagram is not None:
            if not isinstance(diagram, dict) or not _nonempty(diagram.get("type")) or not _nonempty(diagram.get("caption")):
                errors.append(f"{lesson_label}: diagram needs a type and a caption")
    return errors


def validate_catalog(academy: dict[str, Any], courses: list[dict[str, Any]]) -> list[str]:
    errors: list[str] = []
    if not _nonempty(academy.get("title")) or not _nonempty(academy.get("disclaimer")):
        errors.append("Academy needs a title and a disclaimer.")
    if len(courses) != len(academy.get("courses") or []):
        errors.append("Loaded course count does not match academy.json.")
    ids = [str(course.get("id") or "") for course in courses]
    if len(ids) != len(set(ids)):
        errors.append("Course ids must be unique.")
    numbers = sorted(course.get("number") for course in courses if isinstance(course.get("number"), int))
    if numbers != list(range(1, len(courses) + 1)):
        errors.append("Course numbers must be 1..N with no gaps.")
    for course in courses:
        errors.extend(validate_course(course))
    return errors


def scheduled_lessons(course: dict[str, Any]) -> list[dict[str, Any]]:
    """Lessons a live course can post, in lesson-number order."""
    lessons = [lesson for lesson in course.get("lessons") or [] if isinstance(lesson, dict)]
    return sorted(lessons, key=lambda lesson: int(lesson.get("number") or 0))


def lesson_by_number(course: dict[str, Any], number: int) -> dict[str, Any]:
    lessons = scheduled_lessons(course)
    if number < 1 or number > len(lessons):
        raise ValueError(f"Lesson {number} is out of range (1–{len(lessons)}).")
    return lessons[number - 1]


def previous_lesson(course: dict[str, Any], lesson: dict[str, Any]) -> dict[str, Any] | None:
    number = int(lesson.get("number") or 0)
    if number <= 1:
        return None
    matches = [item for item in scheduled_lessons(course) if int(item.get("number") or 0) == number - 1]
    return matches[0] if matches else None


def first_question(lesson: dict[str, Any]) -> dict[str, Any]:
    quiz = lesson.get("quiz") or []
    if not quiz or not isinstance(quiz[0], dict):
        raise ValueError(f"Lesson {lesson.get('id')} has no quiz question for the poll.")
    return quiz[0]


def parse_start_date(value: str | None, course: dict[str, Any] | None = None, academy: dict[str, Any] | None = None) -> date:
    """CLI override, then the course file, then CLASS_START_DATE, then the academy default."""
    if value and value.strip():
        return date.fromisoformat(value.strip())
    if course and str(course.get("start_date") or "").strip():
        return date.fromisoformat(str(course["start_date"]).strip())
    env = (os.environ.get("CLASS_START_DATE") or "").strip()
    if env:
        return date.fromisoformat(env)
    raw = ""
    if academy:
        raw = str(academy.get("default_start_date") or "").strip()
    return date.fromisoformat(raw or DEFAULT_START.isoformat())


def today_pt(now: datetime | None = None) -> date:
    current = now or datetime.now(PT)
    if current.tzinfo is None:
        current = current.replace(tzinfo=PT)
    return current.astimezone(PT).date()


def week_index(today: date, start: date, lesson_count: int) -> int | None:
    """0-based lesson index, or None if the course has not started or is finished."""
    if today < start or lesson_count <= 0:
        return None
    index = (today - start).days // 7
    if index < 0 or index >= lesson_count:
        return None
    return index


def format_reveal(prev: dict[str, Any]) -> str:
    question = first_question(prev)
    answers = question["answers"]
    correct = answers[int(question["correct_index"])]
    return (
        f"**Last lesson's answer**\n"
        f"Lesson {prev['number']} ({prev['title']}): **{correct}**\n"
        f"{str(question['explanation']).strip()}"
    )


def compose_description(
    course: dict[str, Any],
    lesson: dict[str, Any],
    prev: dict[str, Any] | None,
) -> str:
    parts: list[str] = []
    if prev is not None:
        parts.append(format_reveal(prev))
        parts.append("────────")
    parts.append(f"**Course {course['number']}: {course['title']}**")
    parts.append(f"**Lesson {lesson['number']}: {lesson['title']}**")
    parts.append("")
    one = str(lesson.get("one_sentence") or "").strip()
    if one:
        parts.append(f"**In one sentence:** {one}")
        parts.append("")
    for section in lesson.get("sections") or []:
        parts.append(f"**{str(section.get('heading') or '').strip()}**")
        parts.append(str(section.get("body") or "").strip())
        note = section.get("callout") or {}
        if str(note.get("text") or "").strip():
            title = str(note.get("title") or "Note").strip()
            parts.append(f"**{title}:** {str(note.get('text') or '').strip()}")
        parts.append("")
    takeaway = str(lesson.get("takeaway") or "").strip()
    if takeaway:
        parts.append(f"**Remember this:** {takeaway}")
        parts.append("")
    parts.append("The poll is question 1 of this lesson. The full quiz is in the academy.")
    sources = [str(src.get("name") or "").strip() for src in (lesson.get("sources") or []) if isinstance(src, dict)]
    sources = [name for name in sources if name]
    if sources:
        parts.append("")
        parts.append("*Sources: " + "; ".join(sources) + "*")
    return "\n".join(parts).strip()


def compose_title(course: dict[str, Any], lesson: dict[str, Any]) -> str:
    return f"Course {course['number']} · Lesson {lesson['number']} · {lesson['title']}"


def lesson_url(course: dict[str, Any], lesson: dict[str, Any]) -> str:
    return f"{CLASS_APP_URL}#/course/{course['id']}/lesson/{lesson['id']}"


def build_poll(academy: dict[str, Any], lesson: dict[str, Any]) -> dict[str, Any]:
    question = first_question(lesson)
    duration = int(academy.get("poll_duration_hours") or 24)
    return {
        "question": {"text": str(question["question"]).strip()},
        "answers": [{"poll_media": {"text": str(answer)}} for answer in question["answers"]],
        "duration": duration,
        "allow_multiselect": False,
    }


def build_message(academy: dict[str, Any], course: dict[str, Any], lesson: dict[str, Any]) -> dict[str, Any]:
    prev = previous_lesson(course, lesson)
    color = int(academy.get("embed_color") or DEFAULT_COLOR)
    footer = str(academy.get("disclaimer") or "").strip()
    embed: dict[str, Any] = {
        "title": compose_title(course, lesson),
        "description": compose_description(course, lesson, prev),
        "color": color,
        "author": {"name": "TSC Trading Academy"},
    }
    if footer:
        embed["footer"] = {"text": footer}
    return {
        "content": f"Read this lesson, and take the full quiz, in the academy: {lesson_url(course, lesson)}",
        "allowed_mentions": {"parse": []},
        "embeds": [embed],
        "poll": build_poll(academy, lesson),
    }


def validate_message(message: dict[str, Any]) -> list[str]:
    """Return human-readable limit violations. Empty means the Discord payload fits."""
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


def render_markdown(course: dict[str, Any], lesson: dict[str, Any], message: dict[str, Any]) -> str:
    embed = (message.get("embeds") or [{}])[0]
    poll = message.get("poll") or {}
    answers = poll.get("answers") or []
    question = first_question(lesson)
    correct = question["answers"][int(question["correct_index"])]
    color = embed.get("color") or 0
    lines = [
        f"# TSC Trading Academy — Course {course['number']} Lesson {lesson['number']} sample",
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
        "Question 1 only. The rest of the quiz stays in the academy app.",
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
            f"**Explanation:** {question['explanation']}",
            "",
            "## Full quiz (academy only, not posted)",
            "",
        ]
    )
    for index, item in enumerate(lesson.get("quiz") or [], start=1):
        lines.append(f"{index}. {item.get('question')}")
    lines.append("")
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
    course: dict[str, Any],
    *,
    lesson_number: int | None,
    start: date,
    today: date,
) -> tuple[dict[str, Any] | None, str]:
    lessons = scheduled_lessons(course)
    if lesson_number is not None:
        return lesson_by_number(course, lesson_number), f"lesson {lesson_number} (manual)"
    index = week_index(today, start, len(lessons))
    if today < start:
        return None, f"Course has not started (start {start.isoformat()}, today {today.isoformat()})."
    if index is None:
        return None, f"Course is complete ({len(lessons)} lessons from {start.isoformat()})."
    lesson = lessons[index]
    return lesson, f"week index {index} (lesson {lesson['number']}) from start {start.isoformat()}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Post or render a TSC Trading Academy lesson.")
    parser.add_argument("--academy", default=str(DEFAULT_ACADEMY), help="Path to academy.json")
    parser.add_argument("--course", default=DEFAULT_COURSE_ID, help="Course id (default: course-1)")
    parser.add_argument("--lesson", type=int, default=None, help="1-based lesson number inside the course")
    parser.add_argument("--start-date", default=None, help="YYYY-MM-DD schedule start. Overrides the course file.")
    parser.add_argument("--post", action="store_true", help="POST the lesson to Discord. Off by default.")
    parser.add_argument("--webhook-file", default=None, help="Read the webhook URL from this file.")
    parser.add_argument("--render", default=None, help="Write a markdown preview to this path.")
    parser.add_argument("--json-out", default=None, help="Write the webhook payload JSON to this path.")
    args = parser.parse_args(argv)

    academy, courses = load_catalog(args.academy)
    try:
        course = course_by_id(courses, args.course)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    problems = validate_course(course)
    if problems:
        print(f"{course.get('title') or args.course} failed validation:", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        return 1
    if course.get("status") != "live":
        print(f"{course.get('title')} is not live yet (status: {course.get('status')}). Nothing was posted.")
        return 1

    start = parse_start_date(args.start_date, course, academy)
    today = today_pt()
    try:
        lesson, reason = resolve_lesson(course, lesson_number=args.lesson, start=start, today=today)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    if lesson is None:
        print(reason)
        return 0

    message = build_message(academy, course, lesson)
    errors = validate_message(message)
    if errors:
        print("Message failed Discord limits:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(f"Prepared {reason}. Title: {compose_title(course, lesson)}")
    if args.render:
        path = Path(args.render)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(render_markdown(course, lesson, message), encoding="utf-8")
        print(f"Wrote preview to {path}")
    if args.json_out:
        path = Path(args.json_out)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(message, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote payload to {path}")
    if args.post:
        message_id = post_message(read_webhook(args.webhook_file), message)
        print(f"Posted lesson {lesson['number']} (message id {message_id or 'unknown'}).")
    else:
        print("Dry run. Nothing was posted.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
