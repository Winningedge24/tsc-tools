# TSC Trading Academy

Short courses for people who have never traded, written around a 15-year-old reading level.

Live app: https://winningedge24.github.io/tsc-tools/trading-class/

The app is static: `index.html`, `styles.css`, `app.js`, [`academy.json`](academy.json), and one JSON file per course in [`courses/`](courses/). There is no account and no backend. Progress and quiz answers stay in `localStorage` on your device, stored separately for each course. A run never calls an AI model or a live data API.

## The track

1. **Course 1: Beginner Trading Terms & Jargon** — live. Nine short lessons, a quiz of 3–5 questions on each, and a glossary of every term.
2. **Course 2: Most Used Indicators & Tools** — coming soon. The picker previews EMAs, VWAP, RSI, Keltner Channels, and volume tools.
3. **Course 3: Trading Concepts** — coming soon. The picker previews trend versus range, pullbacks, support and resistance, breakouts, and risk and execution.

Open a course from the academy home. Inside Course 1, lessons are grouped into three modules: the market and the chart, taking a trade, and risk, results, and the day.

## Adding Course 2 or Course 3 later

The app loads whatever `academy.json` lists. It already lists `courses/course-2.json` and `courses/course-3.json`. To open one:

1. Edit that course file.
2. Set `"status"` to `"live"`.
3. Add `modules` and `lessons` in the same shape as Course 1: sections, a callout, glossary terms with a `category`, and a quiz of 3 to 5 questions. Question 1 is also the Discord poll, so it needs 3 or 4 answers of 55 characters or fewer.
4. Leave `academy.json` alone. Progress for the new course is stored under its id inside `localStorage` key `tsc-trading-academy-v1`.

`trading_class.py` validates that shape. A course left on `coming_soon` is refused if someone tries to post it.

## Discord posts (optional, off until approved)

[`trading_class.py`](../trading_class.py) can post one Course 1 lesson to `#🎓│trading-class`. Each post links to that lesson in this app. The poll is question 1. The rest of the quiz stays in the app. The GitHub Action is `workflow_dispatch` only. The weekly cron is commented out until a sample is approved. Do not turn it on without that approval.

The schedule anchor is `start_date` on the course file (Course 1 uses 2026-12-07). One lesson per week after that date.

```bash
python trading_class.py --course course-1 --lesson 1 --render /tmp/lesson1.md
```
