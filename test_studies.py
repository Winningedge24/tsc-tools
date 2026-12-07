#!/usr/bin/env python3
"""Strategy Studies page: sourced dataset and win-rate rendering."""

from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STUDIES = ROOT / "studies"
HTML_PAGES = [
    "index.html",
    "calculator/index.html",
    "meme-screener/index.html",
    "meme-coins/index.html",
    "trading-class/index.html",
    "journal/index.html",
    "studies/index.html",
    "news/index.html",
]


def esc(value: object) -> str:
    text = str(value)
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


class StudyPageTests(unittest.TestCase):
    def test_page_links_shared_css_nav_and_journal(self) -> None:
        html = (STUDIES / "index.html").read_text(encoding="utf-8")
        self.assertIn('data-page="studies"', html)
        self.assertIn("../assets/site.css?v=", html)
        self.assertIn("../assets/site-nav.js?v=", html)
        self.assertIn('class="topbar"', html)
        self.assertIn('id="nav-toggle"', html)
        self.assertIn('id="site-menu"', html)
        self.assertIn('class="page-foot"', html)
        self.assertIn("Educational only, not financial advice", html)
        self.assertIn('href="studies.css?v=', html)
        self.assertIn('src="expectancy.js?v=', html)
        self.assertIn('src="studies.js?v=', html)
        self.assertIn('id="expectancy-form"', html)
        self.assertIn('id="rr-table"', html)
        self.assertIn("How to be profitable with any setup", html)
        self.assertIn("Not a guarantee", html)
        self.assertIn('data-nav="studies"', html)
        self.assertIn('data-nav="journal"', html)
        self.assertIn('href="../journal/"', html)
        self.assertIn('href="../trading-class/"', html)
        self.assertIn('href="../trading-class/#/read/stars/0"', html)
        self.assertIn('href="#orb-5min-qqq"', html)
        self.assertIn("studies.json", (STUDIES / "studies.js").read_text(encoding="utf-8"))
        js = (STUDIES / "studies.js").read_text(encoding="utf-8")
        for leaked in ("1,795", "54.37", "675%", "Clock Out"):
            self.assertNotIn(leaked, js)

    def test_strategy_studies_is_in_the_nav_and_learn_area(self) -> None:
        home = (ROOT / "index.html").read_text(encoding="utf-8")
        learn = home.split(">Learn<", 1)[1].split('<h2 class="section-label">Tools</h2>', 1)[0]
        self.assertIn('id="hub-studies"', learn)
        self.assertIn('href="studies/"', learn)
        self.assertIn(">Strategy Studies<", learn)
        tools = home.split('<h2 class="section-label">Tools</h2>', 1)[1]
        self.assertNotIn("studies/", tools)
        for rel in HTML_PAGES:
            html = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn(">Strategy Studies<", html, rel)
            self.assertIn('data-nav="studies"', html, rel)


class StudyDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.studies = json.loads((STUDIES / "studies.json").read_text(encoding="utf-8"))
        cls.by_id = {study["id"]: study for study in cls.studies}

    def test_ten_entries_each_have_a_source_url(self) -> None:
        self.assertEqual(len(self.studies), 10)
        self.assertEqual(len(self.by_id), 10)
        for study in self.studies:
            url = study["source"]["url"]
            self.assertTrue(url.startswith("https://"), study["id"])
            self.assertTrue(study["source"]["canonical_url"].startswith("https://"), study["id"])
            self.assertIn(study["source_quality"], ("peer-reviewed", "book", "quant-research"))
            self.assertTrue(study["takeaway"])
            self.assertTrue(study["caveats"])
            self.assertTrue(study["costs_slippage"])
            self.assertTrue(study["beginner_guide"]["rules"])

    def test_published_figures_stay_as_given(self) -> None:
        self.assertEqual(self.by_id["orb-5min-qqq"]["win_rate_pct"], 24)
        self.assertEqual(
            self.by_id["orb-5min-qqq"]["win_rate_display"],
            "24% (published 'Win Rate'; 1,795 trades)",
        )
        self.assertEqual(
            self.by_id["vwap-trend-qqq"]["win_rate_display"],
            "17.0% on QQQ (published 'Hit Ratio'; 17.2% on TQQQ)",
        )
        self.assertEqual(self.by_id["rsi2-pullback-spy"]["win_rate_pct"], 75.9)
        self.assertIsNone(self.by_id["intraday-momentum-last-half-hour"]["win_rate_pct"])
        self.assertIsNone(self.by_id["time-series-momentum-futures"]["win_rate_pct"])
        self.assertIsNone(self.by_id["moving-average-rule-dow"]["win_rate_pct"])
        self.assertEqual(self.by_id["turtle-donchian-breakout"]["win_rate_pct"], 40)
        self.assertEqual(self.by_id["gap-fill-fade-es"]["win_rate_pct"], 50.0)
        self.assertEqual(self.by_id["bollinger-lower-band-reversion"]["win_rate_pct"], 74.3)
        self.assertIsNone(self.by_id["bull-flag-bulkowski"]["win_rate_pct"])
        self.assertEqual(
            self.by_id["bull-flag-bulkowski"]["win_rate_display"],
            "Not reported as a win rate. Published instead: break-even failure rate 44% for upward breakouts (share that fail to rise at least 5%)",
        )
        self.assertTrue(
            self.by_id["orb-5min-qqq"]["source"]["url"].endswith("Can-Day-Trading-Really-Be-Profitable.pdf")
        )
        self.assertIn("abstract_id=4416622", self.by_id["orb-5min-qqq"]["source"]["canonical_url"])
        self.assertIn("Zero slippage assumed", self.by_id["orb-5min-qqq"]["costs_slippage"])
        self.assertIn("lost money after costs", self.by_id["gap-fill-fade-es"]["win_rate_display"])


class StudyRenderTests(unittest.TestCase):
    def js(self, body: str):
        script = (
            "const e = require('./studies/expectancy.js');\n"
            "const s = require('./studies/studies.js');\n"
            "const studies = require('./studies/studies.json');\n" + body
        )
        completed = subprocess.run(
            ["node", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        if completed.returncode != 0:
            self.fail(completed.stderr or completed.stdout)
        return json.loads(completed.stdout)

    def test_not_reported_when_win_rate_pct_is_null(self) -> None:
        data = self.js(
            """
            const rendered = {};
            studies.forEach(function (study) { rendered[study.id] = s.winRateHtml(study); });
            const invented = s.winRateHtml({
              win_rate_pct: null,
              win_rate_display: "Published instead: positive in 58 markets",
              other_stats: { sharpe: "Sharpe above 1" }
            });
            const blank = s.winRateHtml({ win_rate_pct: 24, win_rate_display: "" });
            const hostile = s.winRateHtml({ win_rate_pct: null, win_rate_display: "<img src=x onerror=alert(1)>" });
            process.stdout.write(JSON.stringify({ rendered: rendered, invented: invented, blank: blank, hostile: hostile }));
            """
        )
        studies = json.loads((STUDIES / "studies.json").read_text(encoding="utf-8"))
        for study in studies:
            html = data["rendered"][study["id"]]
            self.assertIn(esc(study["win_rate_display"]), html, study["id"])
            if study["win_rate_pct"] is None:
                self.assertIn("Not reported", html, study["id"])
                self.assertIn('class="win-missing"', html, study["id"])
                self.assertNotIn('class="win-rate"', html, study["id"])
            else:
                self.assertNotIn("Not reported", html, study["id"])
                self.assertIn('class="win-rate"', html, study["id"])
                self.assertNotIn("win-missing", html, study["id"])
        self.assertIn("Not reported", data["invented"])
        self.assertIn("Published instead: positive in 58 markets", data["invented"])
        self.assertNotIn("Sharpe", data["invented"])
        self.assertNotIn("0%", data["invented"])
        self.assertNotIn("24", data["blank"])
        self.assertNotIn("<img", data["hostile"])
        self.assertIn("&lt;img", data["hostile"])

    def test_detail_keeps_source_links_caveats_and_deep_link(self) -> None:
        data = self.js(
            """
            const gap = studies.find(function (study) { return study.id === "gap-fill-fade-es"; });
            const orb = studies.find(function (study) { return study.id === "orb-5min-qqq"; });
            const momentum = studies.find(function (study) { return study.id === "intraday-momentum-last-half-hour"; });
            process.stdout.write(JSON.stringify({
              gap: s.renderDetail(gap, true),
              orb: s.renderDetail(orb, false),
              momentum: s.renderDetail(momentum, false),
              hash: s.studyIdFromHash("#orb-5min-qqq", studies),
              missing: s.studyIdFromHash("#orb-qqq", studies)
            }));
            """
        )
        studies = json.loads((STUDIES / "studies.json").read_text(encoding="utf-8"))
        gap = next(study for study in studies if study["id"] == "gap-fill-fade-es")
        orb = next(study for study in studies if study["id"] == "orb-5min-qqq")
        self.assertIn('id="gap-fill-fade-es"', data["gap"])
        self.assertIn("<details open>", data["gap"])
        self.assertIn("Canonical URL", data["gap"])
        self.assertIn(esc(gap["source"]["url"]), data["gap"])
        self.assertIn(esc(gap["source"]["canonical_url"]), data["gap"])
        self.assertIn(esc(gap["costs_slippage"]), data["gap"])
        self.assertIn(esc(gap["caveats"][0]), data["gap"])
        self.assertIn(esc(gap["takeaway"]), data["gap"])
        self.assertIn(esc(gap["beginner_guide"]["rules"][0]), data["gap"])
        self.assertIn(esc(gap["beginner_guide"]["mnq_es_application"]), data["gap"])
        self.assertIn('id="orb-5min-qqq"', data["orb"])
        self.assertNotIn("<details open>", data["orb"])
        self.assertIn(esc(orb["costs_slippage"]), data["orb"])
        self.assertIn("Not reported", data["momentum"])
        self.assertEqual(data["hash"], "orb-5min-qqq")
        self.assertEqual(data["missing"], "")

    def test_filter_and_sort_do_not_invent_a_win_rate(self) -> None:
        data = self.js(
            """
            const original = studies.map(function (study) { return study.id; });
            const filtered = s.filterStudies(studies, { horizon: "intraday", style: "mean-reversion" });
            const trend = s.filterStudies(studies, { style: "trend" }).map(function (study) { return study.id; });
            const high = s.sortStudies(studies, "win-desc").map(function (study) { return study.id; });
            const low = s.sortStudies(studies, "win-asc").map(function (study) { return study.id; });
            const named = s.sortStudies(studies, "name").map(function (study) { return study.id; });
            const quality = s.sortStudies(studies, "quality").map(function (study) { return study.id; });
            process.stdout.write(JSON.stringify({
              original: original,
              after: studies.map(function (study) { return study.id; }),
              gap: filtered.map(function (study) { return study.id; }),
              trend: trend,
              high: high,
              low: low,
              named: named,
              quality: quality,
              count: s.countLabel(4, 10),
              next: s.nextSort("win-desc", "win")
            }));
            """
        )
        self.assertEqual(data["original"], data["after"])
        self.assertEqual(data["gap"], ["gap-fill-fade-es"])
        self.assertIn("orb-5min-qqq", data["trend"])
        self.assertNotIn("gap-fill-fade-es", data["trend"])
        nulls = [
            "intraday-momentum-last-half-hour",
            "time-series-momentum-futures",
            "moving-average-rule-dow",
            "bull-flag-bulkowski",
        ]
        self.assertEqual(data["high"][:6], [
            "rsi2-pullback-spy",
            "bollinger-lower-band-reversion",
            "gap-fill-fade-es",
            "turtle-donchian-breakout",
            "orb-5min-qqq",
            "vwap-trend-qqq",
        ])
        self.assertEqual(data["high"][-4:], nulls)
        self.assertEqual(data["low"][-4:], nulls)
        self.assertEqual(data["low"][0], "vwap-trend-qqq")
        self.assertEqual(data["named"][0], "orb-5min-qqq")
        self.assertEqual(data["named"][-1], "vwap-trend-qqq")
        self.assertEqual(data["quality"][:3], [
            "intraday-momentum-last-half-hour",
            "time-series-momentum-futures",
            "moving-average-rule-dow",
        ])
        self.assertEqual(data["quality"][3], "bull-flag-bulkowski")
        self.assertEqual(data["count"], "Showing 4 of 10 studies")
        self.assertEqual(data["next"], "win-asc")

    def test_every_study_has_a_profitability_verdict_and_reason(self) -> None:
        data = self.js(
            """
            const allowed = ["Profitable", "Profitable before costs only", "Mixed", "Lost money", "Not reported"];
            const rows = studies.map(function (study) {
              return {
                id: study.id,
                verdict: study.profitability && study.profitability.verdict,
                reason: study.profitability && study.profitability.reason,
                cite: study.profitability && study.profitability.cite,
                winNull: study.win_rate_pct === null
              };
            });
            const lost = s.filterStudies(studies, { verdict: "Lost money" }).map(function (study) { return study.id; });
            const sorted = s.sortStudies(studies, "verdict").map(function (study) { return study.profitability.verdict; });
            const gap = s.renderCard(studies.find(function (study) { return study.id === "gap-fill-fade-es"; }));
            const bull = s.renderDetail(studies.find(function (study) { return study.id === "bull-flag-bulkowski"; }), false);
            const momentum = s.renderRow(studies.find(function (study) { return study.id === "intraday-momentum-last-half-hour"; }));
            process.stdout.write(JSON.stringify({
              rows: rows,
              summary: s.profitabilitySummary(studies),
              lost: lost,
              sorted: sorted,
              gap: gap,
              bull: bull,
              momentum: momentum
            }));
            """
        )
        allowed = {
            "Profitable",
            "Profitable before costs only",
            "Mixed",
            "Lost money",
            "Not reported",
        }
        self.assertEqual(len(data["rows"]), 10)
        for row in data["rows"]:
            self.assertIn(row["verdict"], allowed, row["id"])
            self.assertTrue(row["reason"] and row["reason"].strip(), row["id"])
            self.assertTrue(row["cite"] and row["cite"].strip(), row["id"])
            self.assertTrue(row["reason"].endswith("."), row["id"])
        by_id = {row["id"]: row for row in data["rows"]}
        self.assertEqual(by_id["rsi2-pullback-spy"]["verdict"], "Profitable")
        self.assertEqual(by_id["intraday-momentum-last-half-hour"]["verdict"], "Profitable")
        self.assertTrue(by_id["intraday-momentum-last-half-hour"]["winNull"])
        self.assertEqual(by_id["time-series-momentum-futures"]["verdict"], "Profitable before costs only")
        self.assertEqual(by_id["gap-fill-fade-es"]["verdict"], "Lost money")
        self.assertEqual(by_id["bull-flag-bulkowski"]["verdict"], "Not reported")
        self.assertEqual(data["summary"], "3 of 10 profitable after costs")
        self.assertEqual(data["lost"], ["gap-fill-fade-es"])
        self.assertEqual(data["sorted"][0], "Profitable")
        self.assertEqual(data["sorted"][-1], "Not reported")
        self.assertIn("Lost money", data["gap"])
        self.assertIn("Not reported", data["bull"])
        self.assertIn("Cited figure", data["bull"])
        self.assertIn("Profitable", data["momentum"])
        self.assertIn("6.52%", data["momentum"])


class ExpectancyTests(unittest.TestCase):
    def js(self, body: str):
        script = "const e = require('./studies/expectancy.js');\n" + body
        completed = subprocess.run(
            ["node", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        if completed.returncode != 0:
            self.fail(completed.stderr or completed.stdout)
        return json.loads(completed.stdout)

    def test_breakeven_reward_risk_table(self) -> None:
        data = self.js(
            """
            process.stdout.write(JSON.stringify({
              table: e.rewardRiskTable().map(function (row) { return [row.label, row.display, row.breakeven]; }),
              half: e.breakevenWinRate({ avgWin: 0.5, avgLoss: 1, cost: 0 }),
              even: e.breakevenWinRate({ avgWin: 1, avgLoss: 1, cost: 0 }),
              oneHalf: e.breakevenWinRate({ avgWin: 1.5, avgLoss: 1, cost: 0 }),
              two: e.breakevenWinRate({ avgWin: 2, avgLoss: 1, cost: 0 }),
              three: e.breakevenWinRate({ avgWin: 3, avgLoss: 1, cost: 0 }),
              withCost: e.breakevenWinRate({ avgWin: 10, avgLoss: 10, cost: 1 })
            }));
            """
        )
        self.assertEqual(
            [row[1] for row in data["table"]],
            ["66.7%", "50%", "40%", "33.3%", "25%"],
        )
        self.assertAlmostEqual(data["half"], 66.6667, places=3)
        self.assertAlmostEqual(data["even"], 50, places=4)
        self.assertAlmostEqual(data["oneHalf"], 40, places=4)
        self.assertAlmostEqual(data["two"], 33.3333, places=3)
        self.assertAlmostEqual(data["three"], 25, places=4)
        self.assertAlmostEqual(data["withCost"], 55, places=4)

    def test_expectancy_profit_factor_and_month(self) -> None:
        data = self.js(
            """
            const input = { winRatePct: 40, avgWin: 5.4, avgLoss: 2.2, cost: 0, tradesPerMonth: 10, unit: "%" };
            const result = e.calculatorResult(input);
            const afterCost = e.expectancyPerTrade({ winRatePct: 50, avgWin: 10, avgLoss: 10, cost: 1 });
            process.stdout.write(JSON.stringify({
              exp: e.expectancyPerTrade(input),
              pf: e.profitFactor(input),
              month: e.monthlyPnl(result.expectancy, 10),
              text: result.expectancyText,
              pfText: result.profitFactorText,
              afterCost: afterCost,
              bad: e.expectancyPerTrade({ winRatePct: 140, avgWin: 1, avgLoss: 1, cost: 0 }),
              example: e.MNQ_EXAMPLE_COST
            }));
            """
        )
        self.assertAlmostEqual(data["exp"], 0.84, places=2)
        self.assertAlmostEqual(data["pf"], 1.6364, places=3)
        self.assertAlmostEqual(data["month"], 8.4, places=2)
        self.assertEqual(data["text"], "+0.84 percentage points")
        self.assertEqual(data["pfText"], "1.64")
        self.assertAlmostEqual(data["afterCost"], -1, places=4)
        self.assertIsNone(data["bad"])
        self.assertEqual(data["example"], 2)

    def test_derived_label_never_invents_a_win_rate(self) -> None:
        data = self.js(
            """
            const studies = require('./studies/studies.json');
            const out = {};
            studies.forEach(function (study) {
              const tiles = e.derivedTiles(study);
              out[study.id] = {
                tiles: tiles,
                kinds: tiles.map(function (tile) { return tile.kind; }),
                reported: e.winRateReported(study)
              };
            });
            const bull = e.lessonFor(studies.find(function (study) { return study.id === "bull-flag-bulkowski"; }));
            const blank = e.derivedTiles({ id: "made-up", win_rate_pct: null, other_stats: { avg_rise: "9%" } });
            process.stdout.write(JSON.stringify({ out: out, bull: bull, blank: blank }));
            """
        )
        studies = json.loads((STUDIES / "studies.json").read_text(encoding="utf-8"))
        by_id = {study["id"]: study for study in studies}
        for study_id, payload in data["out"].items():
            self.assertNotIn("win-rate", payload["kinds"], study_id)
            for tile in payload["tiles"]:
                self.assertTrue(tile["derived"], study_id)
                self.assertEqual(tile["badge"], "Derived from published figures")
                self.assertTrue(tile["formula"], study_id)
                self.assertNotEqual(tile["kind"], "win-rate")
            if by_id[study_id]["win_rate_pct"] is None:
                self.assertEqual(payload["tiles"], [], study_id)
        self.assertEqual(data["blank"], [])
        self.assertIn("not reported", data["bull"]["money"].lower())
        self.assertNotIn("56%", data["bull"]["money"])
        self.assertNotIn("56%", data["bull"]["watch"])
        turtle = data["out"]["turtle-donchian-breakout"]["tiles"]
        self.assertIn("breakeven", [tile["kind"] for tile in turtle])
        breakeven = next(tile for tile in turtle if tile["label"].endswith("Turtle System 1"))
        self.assertEqual(breakeven["value"], "28.9%")
        self.assertIn("2.2 / (5.4 + 2.2)", breakeven["formula"])
        self.assertIn("System 1: winners averaged +5.4% vs losers -2.2%", breakeven["note"])

    def test_lessons_and_presets_use_published_figures(self) -> None:
        import re

        data = self.js(
            """
            const studies = require('./studies/studies.json');
            const lessons = {};
            const tiles = {};
            studies.forEach(function (study) {
              const lesson = e.lessonFor(study);
              lessons[study.id] = lesson;
              tiles[study.id] = e.publishedTiles(study).map(function (tile) { return tile.id; });
            });
            const presets = e.presets();
            const journal = e.journalInputs(JSON.stringify({
              trades: [{ pnl: 100 }, { pnl: 50 }, { pnl: -40 }, { pnl: 0 }]
            }));
            const empty = e.journalInputs('{"trades":[]}');
            const oneSided = e.journalInputs(JSON.stringify({ trades: [{ pnl: 25 }, { pnl: 25 }] }));
            process.stdout.write(JSON.stringify({
              lessons: lessons,
              tiles: tiles,
              presets: presets,
              journal: journal,
              empty: empty,
              oneSided: oneSided
            }));
            """
        )
        studies = json.loads((STUDIES / "studies.json").read_text(encoding="utf-8"))
        for study in studies:
            blob = json.dumps(study)
            lesson = data["lessons"][study["id"]]
            self.assertIsNotNone(lesson, study["id"])
            self.assertIn("money", lesson)
            self.assertTrue(lesson["watch"])
            for number in re.findall(r"\d+(?:\.\d+)?", lesson["money"] + " " + lesson["watch"]):
                self.assertIn(number, blob, f"{number} in {study['id']} lesson is not in the published study")
            for key in study["other_stats"]:
                self.assertIn(key, data["tiles"][study["id"]], study["id"])
            if study["win_rate_pct"] is None:
                self.assertIn("not reported", lesson["money"].lower())
        joined = json.dumps(data["presets"])
        self.assertIn("5.4", joined)
        self.assertIn("5.67", joined)
        self.assertIn("average winning trade about 5.67x the average losing trade", joined)
        for preset in data["presets"]:
            study = next(item for item in studies if item["id"] == preset["id"])
            self.assertIn(preset["source"], json.dumps(study))
        self.assertTrue(data["journal"]["ok"])
        self.assertAlmostEqual(data["journal"]["winRatePct"], 50, places=4)
        self.assertAlmostEqual(data["journal"]["avgWin"], 75, places=4)
        self.assertAlmostEqual(data["journal"]["avgLoss"], 40, places=4)
        self.assertEqual(data["journal"]["cost"], 0)
        self.assertFalse(data["empty"]["ok"])
        self.assertEqual(data["oneSided"]["reason"], "one-sided")


if __name__ == "__main__":
    unittest.main()
