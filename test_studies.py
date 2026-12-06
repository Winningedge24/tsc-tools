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
        self.assertIn('src="studies.js?v=', html)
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


if __name__ == "__main__":
    unittest.main()
