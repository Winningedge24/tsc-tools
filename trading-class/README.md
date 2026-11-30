# TSC Trading Class

A 26-week class for Traders Support Collective, written for people who have never traded, around a 15-year-old reading level. The web app also includes a short Lesson 0 intro before week 1.

Live app: https://winningedge24.github.io/tsc-tools/trading-class/

The app is static: `index.html`, `styles.css`, `app.js`, and [`lessons.json`](lessons.json). There is no account and no backend. Progress and quiz answers stay in `localStorage` on your device. A run never calls an AI model or a live data API.

## What’s in the app

- A course map by unit, with a progress bar
- One page per lesson, in short sections, with a few simple diagrams
- An “In one sentence” box at the top of each lesson, and a “Remember this” takeaway at the end
- Trader-word chips: everyday language first, then the term
- A tap-to-answer quiz after each lesson, with instant feedback
- A searchable glossary of every term introduced in class, with a plain-English one-liner and an example
- A footer on every page: educational only, not financial advice

## Units

0. Before You Start (Lesson 0, web app only)
1. How These Deals Work (lessons 1–10)
2. Protecting Your Money (lessons 11–14)
3. Does This Add Up? (lessons 15–17)
4. Riding a Move (lessons 18–21)
5. Managing a Trade (lessons 22–23)
6. Your Head and Your Notes (lessons 24–26)

## Discord posts (optional, off until approved)

[`trading_class.py`](../trading_class.py) can still post a weekly lesson to `#🎓│trading-class`. Lesson 0 stays in the web app; the weekly series is lessons 1–26. Each post will link to the matching lesson in this app. The GitHub Action is `workflow_dispatch` only. The weekly cron is commented out until a sample is approved. Do not turn it on without that approval.

```bash
python trading_class.py --lesson 1 --render /tmp/lesson1.md
```
