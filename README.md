# TSC Tools

Public tools for Traders Support Collective.

- [TSC Tools](https://winningedge24.github.io/tsc-tools/) — home for the academy and the boards.
- [Futures Position Size Calculator](https://winningedge24.github.io/tsc-tools/calculator/) — account, risk, and stop in, contract count and reward-to-risk out.
- [Trading journal](https://winningedge24.github.io/tsc-tools/journal/) — log a trade in a few taps, then journal the lesson or the day. Broker CSV import stays in the browser. Saved on this device, and synced to the Supabase project in `assets/supabase-config.js` when you sign in with Discord. Turning on the Discord provider is still a dashboard step; until then the button explains that sign-in is not on yet. See [SETUP.md](SETUP.md).
- [The Hype Tape](https://winningedge24.github.io/tsc-tools/meme-screener/) — meme and retail-hype stocks, ranked by talk versus the tape. The page refreshes hourly from 6:30 AM to 12:30 PM PT on weekdays, and a compact print of the top 8 names is posted to the `#📈│stock-screener` Discord channel with a link back to the full board.
- [The Meme Pit](https://winningedge24.github.io/tsc-tools/meme-coins/) — crypto meme coins, ranked by on-chain heat versus the tape. The page refreshes every two hours from 7 AM to 11 PM PT, all days, and a compact print of the top 8 names is posted to the `#🪙│memecoin-screener` Discord channel with a link back to the full board.
- [Trading Academy](https://winningedge24.github.io/tsc-tools/trading-class/) — picture books for people who have never traded. Trading Words is one word and one picture per page. Indicators & Tools covers the chart tools beginners actually see. ICT Concepts explains Inner Circle Trader ideas in plain words. A quick practice shows up at the end of a chapter. The app is static (no account, no live data calls). Progress stays on your device.

The boards run on GitHub Actions. Buzz and prices come from free public APIs (ApeWisdom, Yahoo Finance, CoinGecko, and DexScreener). The picture book is static JSON, so the app does not call an AI model and does not create a commit. Its optional Discord Action posts one chapter at a time and is dispatch-only until a sample post is approved. Posts and pages are educational only, not financial advice.
