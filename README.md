# TSC Tools

Public tools for Traders Support Collective.

- [Futures Position Size Calculator](https://winningedge24.github.io/tsc-tools/)
- [The Hype Tape](https://winningedge24.github.io/tsc-tools/meme-screener/) — meme and retail-hype stocks, ranked by talk versus the tape. The page refreshes hourly from 6:30 AM to 12:30 PM PT on weekdays, and a compact print of the top 8 names is posted to the `#📈│stock-screener` Discord channel with a link back to the full board.
- [The Meme Pit](https://winningedge24.github.io/tsc-tools/meme-coins/) — crypto meme coins, ranked by on-chain heat versus the tape. The page refreshes every two hours from 7 AM to 11 PM PT, all days, and a compact print of the top 8 names is posted to the `#🪙│memecoin-screener` Discord channel with a link back to the full board.
- [TSC Trading Academy](https://winningedge24.github.io/tsc-tools/trading-class/) — three short courses for people who have never traded. Course 1, Beginner Trading Terms & Jargon, is open: plain-language lessons, a quiz after each one, and a searchable glossary. Courses 2 and 3 are previewed in the app and drop in later as their own JSON files. The app is static (no account, no live data calls). Progress stays on your device, separately for each course.

The boards run on GitHub Actions. Buzz and prices come from free public APIs (ApeWisdom, Yahoo Finance, CoinGecko, and DexScreener). The Trading Academy library is static JSON, so the app does not call an AI model and does not create a commit. Its optional Discord Action posts one Course 1 lesson at a time and is dispatch-only until a sample post is approved. Posts and pages are educational only, not financial advice.
