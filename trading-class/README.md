# TSC Trading Class

A 26-week futures class for Traders Support Collective, written so a beginner (including a 15-year-old) can follow it.

Live app: https://winningedge24.github.io/tsc-tools/trading-class/

The app is static: `index.html`, `styles.css`, `app.js`, and [`lessons.json`](lessons.json). There is no account and no backend. Progress and quiz answers stay in `localStorage` on your device. A run never calls an AI model or a live data API.

## What’s in the app

- A course map by unit, with a progress bar
- One page per lesson, in short sections, with a few simple diagrams
- A tap-to-answer quiz after each lesson, with instant feedback
- A searchable glossary of every jargon word introduced in class
- A footer on every page: educational only, not financial advice

## Units

1. Futures Jargon (lessons 1–10)
2. Risk Management (lessons 11–14)
3. Expectancy & Profit Factor (lessons 15–17)
4. Momentum Setups (lessons 18–21)
5. Trade Management (lessons 22–23)
6. Psychology & Journaling (lessons 24–26)

## Discord posts (optional, off until approved)

[`trading_class.py`](../trading_class.py) can still post a weekly lesson to `#🎓│trading-class`. Each post will link to the matching lesson in this app. The GitHub Action is `workflow_dispatch` only. The weekly cron is commented out until a sample is approved. Do not turn it on without that approval.

```bash
python trading_class.py --lesson 1 --render /tmp/lesson1.md
```
