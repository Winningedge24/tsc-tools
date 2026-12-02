# Trading Words

A picture book of beginner trading jargon for someone who has never traded.

Live book: https://winningedge24.github.io/tsc-tools/trading-class/

Open the cover and tap a chapter. Each page is one trading word: a big picture and one or two short sentences. A short practice shows up at the end of the chapter. The Picture Dictionary is one card per word.

The app is static: `index.html`, `styles.css`, `app.js`, and [`book.json`](book.json). There is no account. Progress stays in `localStorage` on your device. Nothing calls an AI model or a live data API.

[`trading_class.py`](../trading_class.py) can post one chapter to Discord. The action is `workflow_dispatch` only until a sample is approved.

```bash
python trading_class.py --lesson 1 --render /tmp/chapter1.md
```
