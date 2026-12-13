#!/usr/bin/env python3
"""Earnings calendar: sidebar placement, normalized Nasdaq rows, and empty days."""

from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def node_json(source: str) -> dict:
    completed = subprocess.run(
        ["node", "--input-type=module", "-e", source],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if completed.returncode != 0:
        raise AssertionError(completed.stderr or completed.stdout)
    return json.loads(completed.stdout)


class EarningsPageTests(unittest.TestCase):
    def test_sidebar_and_phone_sheet_place_earnings_under_news(self) -> None:
        chrome = (ROOT / "assets" / "app-chrome.js").read_text(encoding="utf-8")
        nav = (ROOT / "assets" / "site-nav.js").read_text(encoding="utf-8")
        self.assertIn('earnings: "Earnings"', chrome)
        self.assertIn('addSheetLink("Earnings", root + "earnings/")', chrome)
        self.assertLess(
            chrome.index('addSheetLink("News", root + "news/")'),
            chrome.index('addSheetLink("Earnings", root + "earnings/")'),
        )
        self.assertIn('page === "earnings"', chrome)
        self.assertNotIn('addLink("earnings"', chrome)
        self.assertEqual(chrome.count('addLink("'), 5)
        self.assertIn('data-nav", "earnings"', chrome)
        self.assertIn("[home, journal, backtest, studies, news, earnings]", nav)
        self.assertIn('paintIcon(earnings, "earnings")', nav)
        self.assertIn("siteRoot()", nav)
        self.assertIn('earnings.href = siteRoot() + "earnings/"', nav)

    def test_page_matches_shared_chrome_and_handles_an_empty_day(self) -> None:
        html = (ROOT / "earnings" / "index.html").read_text(encoding="utf-8")
        js = (ROOT / "earnings" / "earnings.js").read_text(encoding="utf-8")
        css = (ROOT / "earnings" / "earnings.css").read_text(encoding="utf-8")
        self.assertIn('data-page="earnings"', html)
        self.assertIn("../assets/site.css?v=", html)
        self.assertIn("../assets/site-nav.css?v=", html)
        self.assertIn("../assets/app-chrome.css?v=", html)
        self.assertIn("../assets/app-chrome.js?v=", html)
        self.assertIn("../assets/site-nav.js?v=", html)
        self.assertIn('src="earnings.js?v=', html)
        self.assertIn('data-nav="news"', html)
        for label in ("This Week", "Next Week", "Before Open", "After Close", "Major Movers", "All Companies"):
            self.assertIn(label, html)
        self.assertIn('id="earn-search"', html)
        self.assertIn("BMO", html)
        self.assertIn("AMC", html)
        self.assertIn("Educational only, not financial advice", html)
        self.assertNotIn("innerHTML", js)
        self.assertNotIn("insertAdjacentHTML", js)
        self.assertIn("textContent", js)
        self.assertIn("var(--surface)", css)
        self.assertIn("var(--accent)", css)
        self.assertIn("var(--ink)", css)
        self.assertIn("No earnings reports scheduled", js)

    def test_workflow_is_weekday_morning_and_uses_the_public_calendar(self) -> None:
        workflow = (ROOT / ".github" / "workflows" / "update-earnings.yml").read_text(encoding="utf-8")
        script = (ROOT / "scripts" / "fetch-earnings.mjs").read_text(encoding="utf-8")
        self.assertIn('cron: "0 11 * * 1-5"', workflow)
        self.assertIn("workflow_dispatch:", workflow)
        self.assertNotIn("secrets.", workflow)
        self.assertIn("https://api.nasdaq.com/api/calendar/earnings", script)
        self.assertIn("User-Agent", script)
        self.assertIn("application/json", script)
        self.assertIn("earnings/data/earnings.json", workflow)


class EarningsLogicTests(unittest.TestCase):
    def test_client_formats_weeks_and_filters_without_calling_the_network(self) -> None:
        data = node_json(
            r"""
            import { createRequire } from "node:module";
            const require = createRequire(import.meta.url);
            const e = require("./earnings/earnings.js");
            const messages = ["pending", "unavailable", "search", "filtered", "unscheduled"].map((kind) =>
              e.emptyMessage(kind, "Monday, Dec 14"));
            process.stdout.write(JSON.stringify({
              sunday: e.weekMonday("2026-12-13"),
              wednesday: e.weekMonday("2026-12-16"),
              saturday: e.weekMonday("2026-12-19"),
              friday: e.isoAdd("2026-12-14", 4),
              capT: e.formatMarketCap(3.2e12),
              capB: e.formatMarketCap(180e9),
              eps: e.formatEps(1.56),
              loss: e.formatEps(-1.27),
              blank: e.formatEps(null),
              up: e.formatSurprise(1.2),
              down: e.formatSurprise(-5.97),
              majorHit: e.rowVisible({ symbol: "NVDA", name: "NVIDIA", timing: "AMC", major: true }, { timing: "AMC", focus: "major", query: "nv" }),
              majorMiss: e.rowVisible({ symbol: "PLAY", name: "Dave", timing: "AMC", major: false }, { timing: "all", focus: "major", query: "" }),
              bmoMiss: e.rowVisible({ symbol: "NVDA", name: "NVIDIA", timing: "AMC", major: true }, { timing: "BMO", focus: "all", query: "" }),
              messages
            }));
            """
        )
        self.assertEqual(data["sunday"], "2026-12-14")
        self.assertEqual(data["wednesday"], "2026-12-14")
        self.assertEqual(data["saturday"], "2026-12-21")
        self.assertEqual(data["friday"], "2026-12-18")
        self.assertEqual(data["capT"], "$3.2T")
        self.assertEqual(data["capB"], "$180B")
        self.assertEqual(data["eps"], "$1.56")
        self.assertEqual(data["loss"], "($1.27)")
        self.assertEqual(data["blank"], "—")
        self.assertEqual(data["up"]["text"], "+1.20%")
        self.assertEqual(data["down"]["tone"], "down")
        self.assertTrue(data["majorHit"])
        self.assertFalse(data["majorMiss"])
        self.assertFalse(data["bmoMiss"])
        for message in data["messages"]:
            self.assertNotIn("error", message.lower())
        self.assertIn("No earnings reports scheduled", data["messages"][-1])

    def test_nasdaq_rows_normalize_timing_cap_and_an_empty_day(self) -> None:
        data = node_json(
            r"""
            const f = await import("./scripts/fetch-earnings.mjs");
            const upcoming = f.normalizeDay("2026-12-14", { data: { rows: [
              { symbol: "orcl", name: "Oracle Corporation", time: "time-after-hours", marketCap: "$292,576,690,000", fiscalQuarterEnding: "Nov/2026", epsForecast: "$1.56" },
              { symbol: "zdge", name: "Zedge, Inc.", time: "time-pre-market", marketCap: "$38,341,288", fiscalQuarterEnding: "Oct/2026", epsForecast: "$0.02" },
              { symbol: "htt", name: "High Templar Tech Limited", time: "time-not-supplied", marketCap: "$215,844,064", fiscalQuarterEnding: "Sep/2026", epsForecast: "" }
            ]}});
            const reported = f.normalizeRow({
              symbol: "AMZN", name: "Amazon.com, Inc.", time: "time-after-hours",
              marketCap: "$2,702,095,160,000", fiscalQuarterEnding: "Sep/2026",
              epsForecast: "$2.01", eps: "$1.89", surprise: "-5.97"
            });
            const empty = f.normalizeDay("2026-12-25", { data: { rows: [] } });
            const broken = f.normalizeDay("2026-12-25", {});
            process.stdout.write(JSON.stringify({
              dates: f.calendarDates("2026-12-13"),
              symbols: upcoming.rows.map((row) => row.symbol),
              orcl: upcoming.rows.find((row) => row.symbol === "ORCL"),
              zdge: upcoming.rows.find((row) => row.symbol === "ZDGE"),
              htt: upcoming.rows.find((row) => row.symbol === "HTT"),
              reported,
              empty: empty.status + ":" + empty.rows.length,
              broken: broken.status,
              nvda: f.isMajor("NVDA", 1),
              small: f.isMajor("ZZZZ", 50e6),
              huge: f.isMajor("ZZZZ", 150e9),
              bmo: f.timingOf("time-pre-market"),
              amc: f.timingOf("time-after-hours"),
              tbd: f.timingOf("time-not-supplied")
            }));
            """
        )
        self.assertEqual(data["dates"][0], "2026-12-13")
        self.assertIn("2026-12-26", data["dates"])
        self.assertEqual(data["symbols"][0], "ORCL")
        self.assertEqual(data["orcl"]["timing"], "AMC")
        self.assertTrue(data["orcl"]["major"])
        self.assertEqual(data["orcl"]["fiscalQuarter"], "Nov 2026")
        self.assertEqual(data["orcl"]["epsForecast"], 1.56)
        self.assertIsNone(data["orcl"]["epsReported"])
        self.assertEqual(data["zdge"]["timing"], "BMO")
        self.assertFalse(data["zdge"]["major"])
        self.assertEqual(data["htt"]["timing"], "TBD")
        self.assertEqual(data["reported"]["epsReported"], 1.89)
        self.assertEqual(data["reported"]["surprisePct"], -5.97)
        self.assertTrue(data["reported"]["major"])
        self.assertEqual(data["empty"], "ok:0")
        self.assertEqual(data["broken"], "unavailable")
        self.assertTrue(data["nvda"])
        self.assertFalse(data["small"])
        self.assertTrue(data["huge"])
        self.assertEqual(data["bmo"], "BMO")
        self.assertEqual(data["amc"], "AMC")
        self.assertEqual(data["tbd"], "TBD")


if __name__ == "__main__":
    unittest.main()
