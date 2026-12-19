#!/usr/bin/env python3
"""Replay backtest: parser script plus the page contract."""

from __future__ import annotations

import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PAGE = ROOT / "backtest"


class BacktestScriptTests(unittest.TestCase):
    def test_parser_engine_and_journal_adapter(self) -> None:
        completed = subprocess.run(
            ["node", "backtest/selftest.js"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        if completed.returncode != 0:
            self.fail(completed.stderr or completed.stdout)
        self.assertIn("all passed", completed.stdout)

    def test_page_is_local_and_explains_the_data(self) -> None:
        html = (PAGE / "index.html").read_text(encoding="utf-8")
        css = (PAGE / "backtest.css").read_text(encoding="utf-8")
        ui = (PAGE / "backtest.js").read_text(encoding="utf-8")
        jobs = (PAGE / "data-jobs.js").read_text(encoding="utf-8")
        worker = (PAGE / "data-worker.js").read_text(encoding="utf-8")
        self.assertIn('data-page="backtest"', html)
        self.assertIn("../assets/site.css?v=", html)
        self.assertIn("backtest.css?v=", html)
        self.assertIn("lightweight-charts.standalone.production.js", html)
        self.assertIn("TradingView Lightweight Charts", html)
        self.assertIn("https://www.tradingview.com/lightweight-charts/", html)
        self.assertIn("Apache-2.0", html)
        self.assertIn("Demo data: BTC", html)
        self.assertIn("GLBX.MDP3", html)
        self.assertIn("ohlcv-1m", html)
        self.assertIn("NinjaTrader 8", html)
        self.assertIn("NinjaTrader connection", html)
        self.assertIn("does not publish how far back", html)
        self.assertIn("Databento is the reliable way", html)
        self.assertIn("Export chart data", html)
        self.assertIn("not affiliated with NinjaTrader, Databento, TradingView, or CME Group", html)
        self.assertIn("Signed out, the file stays in this browser", html)
        self.assertIn("Educational only, not financial advice", html)
        self.assertIn("do not guarantee future results", html)
        self.assertIn('class="page-foot"', html)
        self.assertIn("If one bar touches both the stop and the target, the stop fills — that is the conservative assumption.", html)
        self.assertIn('id="chart"', html)
        self.assertIn("dataJobs.resample", ui)
        self.assertIn("new WorkerFn(workerScript())", jobs)
        self.assertRegex(jobs, r'return "data-worker\.js(?:\?v=\d+)?";')
        self.assertIn("indexedDB", (PAGE / "store.js").read_text(encoding="utf-8"))
        self.assertIn("tsc-journal-v1", (PAGE / "journal-adapter.js").read_text(encoding="utf-8"))
        self.assertIn("Backtest", (PAGE / "journal-adapter.js").read_text(encoding="utf-8"))
        self.assertIn("data-api.binance.vision", ui)
        self.assertIn("BTCUSDT", ui)
        self.assertIn("importScripts", worker)
        self.assertIn("max-width: 768px", css)
        self.assertIn(".bt-fab", css)
        self.assertIn('id="ind-btn"', html)
        self.assertIn('id="toolbar"', html)
        self.assertIn('id="tf-buttons"', html)
        self.assertIn("Indicators", html)
        self.assertIn("drawings.js?v=", html)
        self.assertIn("chart-ui.js?v=", html)
        ui_chart = (PAGE / "chart-ui.js").read_text(encoding="utf-8")
        draw = (PAGE / "drawings.js").read_text(encoding="utf-8")
        self.assertIn("Directional Movement Index", ui_chart)
        self.assertIn("Keltner Channels", ui_chart)
        self.assertIn("localStorage", draw)
        self.assertIn("--surface", css)
        self.assertIn("--ok", css)
        self.assertIn("var(--font)", css)
        license_js = (PAGE / "vendor" / "lightweight-charts.standalone.production.js").read_text(encoding="utf-8", errors="ignore")
        self.assertIn("Apache License 2.0", license_js)
        self.assertTrue((PAGE / "vendor" / "lightweight-charts-LICENSE.txt").exists())
        for path in PAGE.rglob("*.js"):
            text = path.read_text(encoding="utf-8")
            for url in ("http://", "https://"):
                self.assertNotIn("cme.com", text.lower())
                self.assertNotIn("cmegroup.com", text.lower())
        bundled = [p.name for p in PAGE.rglob("*") if p.suffix.lower() in {".csv", ".txt"} and "LICENSE" not in p.name]
        self.assertEqual(bundled, [])

    def test_hub_and_nav_link_the_tool(self) -> None:
        home = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="backtest/"', home)
        self.assertIn(">Replay backtest<", home)
        nav = (ROOT / "assets" / "site-nav.js").read_text(encoding="utf-8")
        self.assertIn('page === "backtest"', nav)
        self.assertIn('data-nav", "backtest"', nav)
        chrome = (ROOT / "assets" / "app-chrome.js").read_text(encoding="utf-8")
        self.assertIn('backtestLink.href = siteRoot() + "backtest/"', nav)
        self.assertIn('backtest: "Backtest"', chrome)
        self.assertIn('backtest.textContent = "Backtesting"', nav)
        self.assertIn('[home, journal, backtest, studies, news, earnings]', nav)


if __name__ == "__main__":
    unittest.main()
