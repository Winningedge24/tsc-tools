# Trading Academy

Picture books for someone who has never traded.

Live books: https://winningedge24.github.io/tsc-tools/trading-class/

Open the shelf and pick a course.

**Trading Words** is the jargon book. Tap a chapter. Each page is one trading word: a big picture and one or two short sentences. A short practice shows up at the end of the chapter. The Picture Dictionary is one card per word. Those pages still open at `#/read/<chapter>/0`.

**Indicators & Tools** is the chart-tools book. Same cards: one picture, a short line, and a practice at the end of the chapter. It covers the indicators beginners actually see, and how to keep one or two of them without clutter.

**ICT Concepts** is the Inner Circle Trader book. Same cards. It covers the ideas beginners hear first: structure, liquidity, fair value gaps, order blocks, premium and discount, sessions, and one simple story with the loss named first. It is a framework, not a promise. Each short name is spelled out the first time it appears.

The app is static: `index.html`, `styles.css`, `app.js`, [`book.json`](book.json), [`indicators.json`](indicators.json), and [`ict.json`](ict.json). The sticky menu and page colors come from the shared site sheet at `../assets/site.css`. There is no account. Progress for all three courses stays in `localStorage` on your device. Nothing calls an AI model or a live data API.

[`trading_class.py`](../trading_class.py) can post one Trading Words chapter to Discord. The action is `workflow_dispatch` only until a sample is approved. Pass `--book` to preview another course instead.

```bash
python trading_class.py --lesson 1 --render /tmp/chapter1.md
python trading_class.py --book trading-class/indicators.json --lesson 1 --render /tmp/indicators1.md
python trading_class.py --book trading-class/ict.json --lesson 1 --render /tmp/ict1.md
```
