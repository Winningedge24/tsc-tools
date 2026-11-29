# TSC Trading Class

A 26-week pre-written class for Traders Support Collective, posted to `#🎓│trading-class`.

The source of truth is [`lessons.json`](lessons.json). [`trading_class.py`](../trading_class.py) picks the lesson from a start date (or a manual lesson number), builds one Discord embed plus a native 24-hour poll, and posts it. Nothing in the run calls an AI model or writes a commit.

## Units

1. Futures Jargon (lessons 1–10)
2. Risk Management (lessons 11–14)
3. Expectancy & Profit Factor (lessons 15–17)
4. Momentum Setups (lessons 18–21)
5. Trade Management (lessons 22–23)
6. Psychology & Journaling (lessons 24–26)

## How to run a lesson

Dry run, no Discord post:

```bash
python trading_class.py --lesson 1 --render /tmp/lesson1.md
```

The GitHub Action is `workflow_dispatch` only until a sample is approved. After that:

1. Confirm `CLASS_START_DATE` in [`.github/workflows/trading-class.yml`](../.github/workflows/trading-class.yml) (Monday, `YYYY-MM-DD`).
2. Uncomment the `schedule` cron. `0 15 * * 1` is 7:00 AM PT during PST and 8:00 AM PT during PDT.
3. Set the `TRADING_CLASS_WEBHOOK_URL` repository secret if it is not already set.
4. Dispatch the workflow, or wait for the next Monday run.

Manual dispatch can post a specific lesson with the `lesson` input, which is the way to post Lesson 1 once the sample is approved.
