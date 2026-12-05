#!/usr/bin/env python3
"""Trading journal page and pure-logic checks (no network)."""

from __future__ import annotations

import json
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
JOURNAL = ROOT / "journal"
REMOTE_URL = re.compile(r"https?://[^\s\"')]+")

FIXTURE = r"""
function stamp(day, time) { return day + "T" + (time || "15:00:00.000Z"); }
function trade(p) {
  return {
    id: p.id,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt || p.createdAt,
    tradedAt: p.tradedAt,
    symbol: p.symbol || "MNQ",
    side: p.side || "long",
    size: p.size || 1,
    entry: p.entry == null ? null : p.entry,
    exit: p.exit == null ? null : p.exit,
    stop: p.stop == null ? null : p.stop,
    target: p.target == null ? null : p.target,
    pnl: p.pnl,
    pnlMode: p.pnlMode || "manual",
    pointValue: p.pointValue == null ? 2 : p.pointValue,
    setup: p.setup || "",
    tags: p.tags || [],
    followedRules: p.followedRules == null ? null : p.followedRules,
    emotions: p.emotions || [],
    mistakes: p.mistakes || [],
    notes: p.notes || "",
    chartUrl: p.chartUrl || "",
    sample: !!p.sample
  };
}
"""


class JournalPageTests(unittest.TestCase):
    def test_page_uses_shared_chrome_and_local_scripts(self) -> None:
        html = (JOURNAL / "index.html").read_text(encoding="utf-8")
        self.assertIn('data-page="journal"', html)
        self.assertIn("../assets/site.css?v=", html)
        self.assertIn("../assets/site-nav.js?v=", html)
        self.assertIn('class="topbar"', html)
        self.assertIn('id="nav-toggle"', html)
        self.assertIn('class="page-foot"', html)
        self.assertIn("Educational only, not financial advice", html)
        self.assertIn('href="journal.css?v=', html)
        self.assertIn('src="journal.js?v=', html)
        self.assertIn('src="journal-ui.js?v=', html)
        css_version = re.search(r"journal\.css\?v=(\d+)", html)
        logic_version = re.search(r"journal\.js\?v=(\d+)", html)
        ui_version = re.search(r"journal-ui\.js\?v=(\d+)", html)
        self.assertIsNotNone(css_version)
        self.assertEqual(css_version.group(1), logic_version.group(1))
        self.assertEqual(logic_version.group(1), ui_version.group(1))
        for name in ("journal.js", "journal-ui.js", "journal.css", "index.html"):
            blob = (JOURNAL / name).read_text(encoding="utf-8")
            self.assertEqual(REMOTE_URL.findall(blob), [], name)
        ui = (JOURNAL / "journal-ui.js").read_text(encoding="utf-8")
        logic = (JOURNAL / "journal.js").read_text(encoding="utf-8")
        self.assertIn("tsc-journal-v1", logic)
        self.assertIn("localStorage", ui)
        self.assertNotIn("readAsDataURL", ui)
        self.assertIn('accept="application/json,.json"', html)
        self.assertEqual(html.count('type="file"'), 1)
        self.assertIn('type="url"', html)
        for element_id in (
            "backup-banner",
            "export-json",
            "export-csv",
            "import-file",
            "import-merge",
            "import-replace",
            "import-replace-confirm",
            "trade-form",
            "equity",
            "filter-from",
            "filter-to",
            "filter-symbol",
            "filter-setup",
            "filter-side",
            "trade-search",
            "trade-cards",
            "note-form",
            "load-sample",
            "remove-sample",
        ):
            self.assertIn(f'id="{element_id}"', html)
        self.assertIn("only in this browser", html)
        self.assertIn("Last backup:", html)

    def test_journal_is_in_the_nav_and_on_the_hub(self) -> None:
        home = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="journal/"', home)
        self.assertIn(">Trading journal<", home)
        self.assertIn('data-nav="journal">Journal</a>', home)
        nav = (ROOT / "assets" / "site-nav.js").read_text(encoding="utf-8")
        self.assertIn('page === "journal"', nav)
        self.assertIn("journal-nav", home)
        tools = home.split('<h2 class="section-label">Tools</h2>', 1)[1]
        self.assertNotIn("journal/", tools)
        self.assertIn('id="hub-journal"', home)
        self.assertLess(home.index('id="hub-journal"'), home.index(">Learn<"))
        panel = home.split('id="more-panel"', 1)[1].split("</div>", 1)[0]
        self.assertNotIn("Journal", panel)
        for rel in (
            "calculator/index.html",
            "meme-screener/index.html",
            "meme-coins/index.html",
            "trading-class/index.html",
            "journal/index.html",
        ):
            html = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn("journal-nav", html)
            self.assertIn('data-nav="journal"', html)
            more = html.split('id="more-panel"', 1)[1].split("</div>", 1)[0]
            self.assertNotIn("Journal", more)
        versions = []
        for path in ROOT.rglob("*.html"):
            found = re.findall(r"site\.css\?v=(\d+)", path.read_text(encoding="utf-8"))
            if found:
                versions.append(found[0])
        self.assertGreaterEqual(len(versions), 5)
        self.assertEqual(set(versions), {versions[0]})


class JournalLogicTests(unittest.TestCase):
    def js(self, body: str):
        script = "const j = require('./journal/journal.js');\n" + FIXTURE + body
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

    def test_schema_point_values_and_pnl(self) -> None:
        data = self.js(
            """
            process.stdout.write(JSON.stringify({
              version: j.SCHEMA_VERSION,
              key: j.STORAGE_KEY,
              mnq: j.POINT_VALUES.MNQ,
              nq: j.POINT_VALUES.NQ,
              es: j.POINT_VALUES.ES,
              mes: j.POINT_VALUES.MES,
              unknown: j.pointValueFor("es"),
              missing: j.pointValueFor("AAPL"),
              longMnq: j.calcPnlFromPrices({ side: "long", entry: 100, exit: 110, size: 2, pointValue: 2 }),
              shortNq: j.calcPnlFromPrices({ side: "short", entry: 100, exit: 90, size: 1, pointValue: 20 }),
              shortEs: j.calcPnlFromPrices({ side: "short", entry: 100, exit: 110, size: 1, pointValue: 50 }),
              blank: j.calcPnlFromPrices({ side: "long", entry: 100, size: 1, pointValue: 2 }),
              escaped: j.escapeHtml('<b>"x"&')
            }));
            """
        )
        self.assertEqual(data["version"], 1)
        self.assertEqual(data["key"], "tsc-journal-v1")
        self.assertEqual([data["mnq"], data["nq"], data["es"], data["mes"]], [2, 20, 50, 5])
        self.assertEqual(data["unknown"], 50)
        self.assertIsNone(data["missing"])
        self.assertEqual(data["longMnq"], 40)
        self.assertEqual(data["shortNq"], 200)
        self.assertEqual(data["shortEs"], -500)
        self.assertIsNone(data["blank"])
        self.assertEqual(data["escaped"], "&lt;b&gt;&quot;x&quot;&amp;")

    def test_stats_equity_and_filters(self) -> None:
        data = self.js(
            """
            const trades = [
              trade({ id: "a", tradedAt: "2026-12-01T09:30", createdAt: stamp("2026-12-01"), pnl: 100, symbol: "MNQ", setup: "Opening range", tags: ["trend"] }),
              trade({ id: "b", tradedAt: "2026-12-02T09:30", createdAt: stamp("2026-12-02"), pnl: 50, symbol: "NQ", setup: "Opening range" }),
              trade({ id: "c", tradedAt: "2026-12-03T09:30", createdAt: stamp("2026-12-03"), pnl: -40, symbol: "ES", notes: "chased it", emotions: ["FOMO"] }),
              trade({ id: "d", tradedAt: "2026-12-04T09:30", createdAt: stamp("2026-12-04"), pnl: -10, symbol: "MES" }),
              trade({ id: "e", tradedAt: "2026-12-05T09:30", createdAt: stamp("2026-12-05"), pnl: 0, symbol: "MNQ" })
            ];
            const ordered = [
              trade({ id: "1", tradedAt: "2026-12-01T09:00", createdAt: stamp("2026-12-01"), pnl: -5 }),
              trade({ id: "2", tradedAt: "2026-12-03T09:00", createdAt: stamp("2026-12-03"), pnl: 8 }),
              trade({ id: "3", tradedAt: "2026-12-02T09:00", createdAt: stamp("2026-12-02"), pnl: 10 })
            ];
            const stats = j.computeStats(trades);
            process.stdout.write(JSON.stringify({
              total: stats.total,
              wins: stats.wins,
              losses: stats.losses,
              scratches: stats.scratches,
              winRate: stats.winRate,
              net: stats.netPnl,
              avgWin: stats.avgWin,
              avgLoss: stats.avgLoss,
              profitFactor: stats.profitFactor,
              best: stats.best.pnl,
              worst: stats.worst.pnl,
              streak: stats.streak,
              winStreak: j.computeStats(ordered).streak,
              equity: j.equitySeries([{ pnl: 100, tradedAt: "2026-12-02T09:00", createdAt: stamp("2026-12-02"), id: "z" }, { pnl: -40, tradedAt: "2026-12-01T09:00", createdAt: stamp("2026-12-01"), id: "y" }]).map(p => p.equity),
              symbol: j.filterTrades(trades, { symbol: "es" }).map(t => t.id),
              setup: j.filterTrades(trades, { setup: "trend" }).map(t => t.id),
              side: j.filterTrades(trades, { side: "short" }).length,
              range: j.filterTrades(trades, { from: "2026-12-02", to: "2026-12-03" }).map(t => t.id),
              backwards: j.filterTrades(trades, { from: "2026-12-05", to: "2026-12-01" }).length,
              search: j.filterTrades(trades, { query: "fomo" }).map(t => t.id),
              sorted: j.sortTrades(trades, "pnl", "desc").map(t => t.pnl),
              infinite: j.computeStats([trade({ id: "w", tradedAt: "2026-12-01T09:00", createdAt: stamp("2026-12-01"), pnl: 12 })]).profitFactor
            }));
            """
        )
        self.assertEqual(data["total"], 5)
        self.assertEqual(data["wins"], 2)
        self.assertEqual(data["losses"], 2)
        self.assertEqual(data["scratches"], 1)
        self.assertEqual(data["winRate"], 0.4)
        self.assertEqual(data["net"], 100)
        self.assertEqual(data["avgWin"], 75)
        self.assertEqual(data["avgLoss"], -25)
        self.assertEqual(data["profitFactor"], 3)
        self.assertEqual(data["best"], 100)
        self.assertEqual(data["worst"], -40)
        self.assertEqual(data["streak"], {"type": "none", "count": 0})
        self.assertEqual(data["winStreak"], {"type": "win", "count": 2})
        self.assertEqual(data["equity"], [0, -40, 60])
        self.assertEqual(data["symbol"], ["c"])
        self.assertEqual(data["setup"], ["a"])
        self.assertEqual(data["side"], 0)
        self.assertEqual(data["range"], ["b", "c"])
        self.assertEqual(data["backwards"], 0)
        self.assertEqual(data["search"], ["c"])
        self.assertEqual(data["sorted"], [100, 50, 0, -10, -40])
        self.assertEqual(data["infinite"], "infinite")

    def test_import_validation_merge_and_backup(self) -> None:
        data = self.js(
            """
            const base = trade({
              id: "a",
              tradedAt: "2026-12-01T09:30",
              createdAt: stamp("2026-12-01"),
              updatedAt: stamp("2026-12-02"),
              pnl: 10,
              chartUrl: "https://charts.example/a.png"
            });
            const file = {
              app: "tsc-journal",
              schemaVersion: 1,
              trades: [base, trade({ id: "c", tradedAt: "2026-12-03T10:00", createdAt: stamp("2026-12-03"), pnl: -3 })],
              notes: [{
                id: "n1",
                createdAt: stamp("2026-12-01"),
                updatedAt: stamp("2026-12-01"),
                date: "2026-12-01",
                plan: "Wait for the open.",
                review: ""
              }],
              tombstones: [],
              backup: { lastBackupAt: null }
            };
            const ok = j.validateImport(file);
            const current = j.emptyJournal();
            current.trades = [trade({ id: "a", tradedAt: "2026-12-01T09:30", createdAt: stamp("2026-12-01"), updatedAt: stamp("2026-12-01"), pnl: 1 }), trade({ id: "b", tradedAt: "2026-12-02T09:30", createdAt: stamp("2026-12-02"), pnl: 4 })];
            const before = JSON.stringify(current);
            const merged = j.applyImport(current, ok.journal, "merge");
            const plan = j.importPlan(current, ok.journal);
            const replaced = j.applyImport(current, ok.journal, "replace");
            const deleted = j.deleteRecord(current, "trade", "a", stamp("2026-12-04"));
            const blocked = j.applyImport(deleted, ok.journal, "merge");
            const revivedSource = j.emptyJournal();
            revivedSource.tombstones = [{ id: "a", type: "trade", deletedAt: stamp("2026-12-01", "12:00:00.000Z") }];
            const revivedFile = j.validateImport(JSON.parse(JSON.stringify(file)));
            revivedFile.journal.trades[0].updatedAt = stamp("2026-12-03");
            const revived = j.applyImport(revivedSource, revivedFile.journal, "merge");
            const csv = j.tradesToCsv([trade({ id: "q", tradedAt: "2026-12-01T09:30", createdAt: stamp("2026-12-01"), pnl: -8, notes: 'hello, "world"', setup: "=cmd" })]);
            const sample = j.sampleJournal("2026-12-05T12:00:00.000Z", (() => { let n = 0; return () => "sample-" + (++n); })());
            const mixed = j.emptyJournal();
            mixed.trades = sample.trades.concat([trade({ id: "real", tradedAt: "2026-12-05T11:00", createdAt: stamp("2026-12-05"), pnl: 15 })]);
            mixed.notes = sample.notes;
            const stripped = j.stripSamples(mixed, stamp("2026-12-06"));
            const round = j.validateImport(JSON.parse(j.serializeJournal(ok.journal, { exportedAt: stamp("2026-12-05") })));
            const backed = j.rememberBackup(j.emptyJournal(), stamp("2026-12-01"));
            const withNew = j.emptyJournal();
            withNew.backup = { lastBackupAt: stamp("2026-12-04") };
            withNew.trades = Array.from({ length: 20 }, (_, i) => trade({ id: "t" + i, tradedAt: "2026-12-05T09:" + String(i).padStart(2, "0"), createdAt: stamp("2026-12-05"), pnl: 1 }));
            process.stdout.write(JSON.stringify({
              ok: ok.ok,
              newer: j.validateImport({ schemaVersion: 2, trades: [] }).ok,
              newerError: j.validateImport({ schemaVersion: 2, trades: [] }).errors[0],
              badApp: j.validateImport({ app: "other", schemaVersion: 1, trades: [] }).ok,
              dup: j.validateImport({ schemaVersion: 1, trades: [base, base] }).ok,
              dataUrl: j.normalizeTrade(Object.assign({}, base, { chartUrl: "data:image/png;base64,aaaa" })).ok,
              scriptUrl: j.normalizeTrade(Object.assign({}, base, { chartUrl: "javascript:alert(1)" })).ok,
              missingPnl: j.normalizeTrade(Object.assign({}, base, { pnl: "" })).ok,
              https: j.normalizeTrade(base).trade.chartUrl,
              plan,
              mergedIds: merged.trades.map(t => t.id).sort(),
              mergedA: merged.trades.find(t => t.id === "a").pnl,
              localUntouched: JSON.stringify(current) === before,
              replacedIds: replaced.trades.map(t => t.id).sort(),
              blockedIds: blocked.trades.map(t => t.id).sort(),
              revived: revived.trades.some(t => t.id === "a"),
              revivedTomb: revived.tombstones.some(t => t.id === "a"),
              csvHasQuote: csv.indexOf('hello, ""world""') !== -1,
              csvHasFormula: csv.includes("'=cmd"),
              csvKeepsLoss: csv.includes(",-8,"),
              sampleCount: sample.trades.length,
              sampleFlag: sample.trades.every(t => t.sample) && sample.notes.every(n => n.sample),
              sampleNet: j.computeStats(sample.trades).netPnl,
              strippedIds: stripped.trades.map(t => t.id),
              strippedNotes: stripped.notes.length,
              strippedTomb: stripped.tombstones.length,
              round: round.ok && round.journal.trades.length === 2,
              never: j.backupStatus(j.emptyJournal(), stamp("2026-12-05")).remind,
              neverLabel: j.backupStatus(j.emptyJournal(), stamp("2026-12-05")).label,
              oldTrade: j.backupStatus({ schemaVersion: 1, trades: [trade({ id: "old", tradedAt: "2026-11-01T09:00", createdAt: stamp("2026-11-01"), pnl: 1 })], notes: [], tombstones: [], backup: { lastBackupAt: null } }, stamp("2026-12-05")).remind,
              week: j.backupStatus(backed, stamp("2026-12-08")).label,
              weekRemind: j.backupStatus(backed, stamp("2026-12-08")).remind,
              quiet: j.backupStatus(backed, stamp("2026-12-06")).remind,
              many: j.backupStatus(withNew, stamp("2026-12-05")).remind,
              today: j.backupStatus({ schemaVersion: 1, trades: [], notes: [], tombstones: [], backup: { lastBackupAt: "2026-12-05T01:00:00.000Z" } }, "2026-12-05T20:00:00.000Z").label
            }));
            """
        )
        self.assertTrue(data["ok"])
        self.assertFalse(data["newer"])
        self.assertIn("newer journal", data["newerError"])
        self.assertFalse(data["badApp"])
        self.assertFalse(data["dup"])
        self.assertFalse(data["dataUrl"])
        self.assertFalse(data["scriptUrl"])
        self.assertFalse(data["missingPnl"])
        self.assertEqual(data["https"], "https://charts.example/a.png")
        self.assertEqual(data["plan"]["addTrades"], 1)
        self.assertEqual(data["plan"]["updateTrades"], 1)
        self.assertEqual(data["plan"]["skipTrades"], 0)
        self.assertEqual(data["plan"]["fileTrades"], 2)
        self.assertEqual(data["plan"]["fileNotes"], 1)
        self.assertEqual(data["mergedIds"], ["a", "b", "c"])
        self.assertEqual(data["mergedA"], 10)
        self.assertTrue(data["localUntouched"])
        self.assertEqual(data["replacedIds"], ["a", "c"])
        self.assertEqual(data["blockedIds"], ["b", "c"])
        self.assertTrue(data["revived"])
        self.assertFalse(data["revivedTomb"])
        self.assertTrue(data["csvHasQuote"])
        self.assertTrue(data["csvHasFormula"])
        self.assertTrue(data["csvKeepsLoss"])
        self.assertEqual(data["sampleCount"], 5)
        self.assertTrue(data["sampleFlag"])
        self.assertEqual(data["sampleNet"], 32)
        self.assertEqual(data["strippedIds"], ["real"])
        self.assertEqual(data["strippedNotes"], 0)
        self.assertGreaterEqual(data["strippedTomb"], 5)
        self.assertTrue(data["round"])
        self.assertFalse(data["never"])
        self.assertEqual(data["neverLabel"], "Last backup: never")
        self.assertTrue(data["oldTrade"])
        self.assertEqual(data["week"], "Last backup: 7 days ago")
        self.assertTrue(data["weekRemind"])
        self.assertFalse(data["quiet"])
        self.assertTrue(data["many"])
        self.assertEqual(data["today"], "Last backup: today")

    def test_unknown_import_mode_is_rejected(self) -> None:
        completed = subprocess.run(
            ["node", "-e", "const j = require('./journal/journal.js'); j.applyImport(j.emptyJournal(), j.emptyJournal(), 'append');"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertNotEqual(completed.returncode, 0)
        self.assertIn("Unknown import mode", completed.stderr)


class GuidedJournalTests(unittest.TestCase):
    def js(self, body: str):
        script = "const j = require('./journal/journal.js');\n" + FIXTURE + body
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

    def test_page_has_the_guided_flow_and_csv_import(self) -> None:
        html = (JOURNAL / "index.html").read_text(encoding="utf-8")
        for element_id in (
            "how-to-journal",
            "guide-dialog",
            "guide-progress",
            "guide-skip",
            "daily-recap",
            "insights",
            "latest-summary",
            "add-trade-manual",
            "import-csv",
            "csv-dialog",
            "csv-preview",
            "csv-map",
            "review-next",
            "plan-guide",
        ):
            self.assertIn(f'id="{element_id}"', html)
        self.assertIn("How to journal", html)
        self.assertIn("Advanced / manual entry", html)
        self.assertIn("Why we track this", (JOURNAL / "journal-ui.js").read_text(encoding="utf-8") + (JOURNAL / "guide.js").read_text(encoding="utf-8"))
        self.assertEqual(html.count('type="file"'), 1)
        versions = [
            re.search(r"journal\.css\?v=(\d+)", html).group(1),
            re.search(r"guide\.js\?v=(\d+)", html).group(1),
            re.search(r"csv-import\.js\?v=(\d+)", html).group(1),
            re.search(r"journal\.js\?v=(\d+)", html).group(1),
            re.search(r"journal-ui\.js\?v=(\d+)", html).group(1),
        ]
        self.assertEqual(set(versions), {versions[0]})
        for name in ("guide.js", "csv-import.js", "journal.js", "journal-ui.js", "journal.css", "index.html"):
            blob = (JOURNAL / name).read_text(encoding="utf-8")
            self.assertEqual(REMOTE_URL.findall(blob), [], name)

    def test_summary_coaching_recap_and_migration(self) -> None:
        data = self.js(
            r"""
            const steps = j.WIZARD_STEPS.map(s => s.id);
            const questions = j.WIZARD_STEPS.filter(s => s.question).map(s => s.question);
            const base = {
              symbol: "MNQ", side: "long", session: "ny-open", setup: "Pullback in trend",
              confluences: ["Trend aligned", "Key level", "VWAP"], planAdherence: "all",
              followedRules: true, exitReason: "target", pnl: 75, grade: "A", backtest: "50-plus",
              emotionBefore: "Calm", emotionDuring: "Confident", result: "win"
            };
            let variantId = "demo";
            for (let i = 0; i < 80; i++) {
              const candidate = i ? "demo-" + i : "demo";
              const seed = [candidate, "MNQ", "long", "ny-open", "Pullback in trend", 75, "A", "50-plus"].join("|");
              if (j.phraseVariant(seed, 3) === 0) { variantId = candidate; break; }
            }
            const summary = j.writeTradeSummary(Object.assign({ id: variantId }, base));
            let otherId = "";
            for (let i = 0; i < 80; i++) {
              const candidate = "alt-" + i;
              if (j.phraseVariant([candidate, "MNQ", "long", "ny-open", "Pullback in trend", 75, "A", "50-plus"].join("|"), 3) !== 0) {
                otherId = candidate; break;
              }
            }
            const other = j.writeTradeSummary(Object.assign({ id: otherId }, base));
            const day = [
              { id:"1", tradedAt:"2026-12-05T09:35", pnl:75, planAdherence:"all", followedRules:true, emotionBefore:"Calm", setup:"Pullback in trend" },
              { id:"2", tradedAt:"2026-12-05T10:00", pnl:-25, planAdherence:"none", followedRules:false, emotionBefore:"Anxious", setup:"Breakout", brokenRules:["Moved stop"], mistakes:["Moved stop"] },
              { id:"3", tradedAt:"2026-12-05T11:00", pnl:10, planAdherence:"all", followedRules:true, emotionBefore:"Calm", setup:"Pullback in trend" },
              { id:"4", tradedAt:"2026-12-05T12:00", pnl:0, planAdherence:"all", followedRules:true, emotionBefore:"Calm", setup:"Pullback in trend" }
            ];
            const recap = j.dailyRecap(day, "2026-12-05");
            const anxious = [];
            for (let i = 0; i < 2; i++) anxious.push({ id:"a"+i, tradedAt:"2026-12-01T09:0"+i, pnl:-10, emotionBefore:"Anxious", setup:"Breakout", backtest:"none", planAdherence:"none", followedRules:false });
            for (let i = 0; i < 2; i++) anxious.push({ id:"b"+i, tradedAt:"2026-12-02T09:0"+i, pnl:10, emotionBefore:"Anxious", setup:"Breakout", backtest:"none", planAdherence:"all", followedRules:true });
            for (let i = 0; i < 3; i++) anxious.push({ id:"c"+i, tradedAt:"2026-12-03T09:0"+i, pnl:20, emotionBefore:"Calm", setup:"Pullback in trend", backtest:"50-plus", planAdherence:"all", followedRules:true });
            anxious.push({ id:"d", tradedAt:"2026-12-03T10:00", pnl:-10, emotionBefore:"Calm", setup:"Pullback in trend", backtest:"50-plus", planAdherence:"all", followedRules:true });
            const patterns = j.patternInsights(anxious);
            const old = j.validateImport({
              app: "tsc-journal", schemaVersion: 1,
              trades: [trade({ id: "old", tradedAt: "2026-12-01T09:30", createdAt: stamp("2026-12-01"), pnl: 12, followedRules: true, emotions: ["Calm", "Confident"], mistakes: ["Chased"], setup: "Opening range" })],
              notes: [{ id: "n-old", createdAt: stamp("2026-12-01"), updatedAt: stamp("2026-12-01"), date: "2026-12-01", plan: "Wait.", review: "" }],
              tombstones: [], backup: { lastBackupAt: null }
            });
            const rich = trade({ id: "rich", tradedAt: "2026-12-02T09:30", createdAt: stamp("2026-12-02"), pnl: 5, followedRules: true });
            Object.assign(rich, { session: "ny-open", backtest: "none", grade: "A", summary: "Custom summary.", summaryEdited: true, confluences: ["VWAP"], entryVersion: 2, needsReview: true, importHash: "v1|2026-12-02T09:30|MNQ|long|1|1|2", importSource: "topstep-trades" });
            const round = j.validateImport({ app: "tsc-journal", schemaVersion: 1, trades: [rich], notes: [], tombstones: [], backup: { lastBackupAt: null } });
            process.stdout.write(JSON.stringify({
              steps,
              questions,
              tips: j.WIZARD_STEPS.every(s => s.tip && s.title && s.kind),
              summary,
              otherDifferent: other !== summary,
              otherHasFacts: other.indexOf("+$75") !== -1 && other.indexOf("Grade A") !== -1,
              discipline: j.coachingTakeaway(Object.assign({ id: "d1" }, base)).id,
              processLoss: j.coachingTakeaway(Object.assign({ id: "d2" }, base, { pnl: -40, backtest: "50-plus" })).id,
              lucky: j.coachingTakeaway(Object.assign({ id: "d3" }, base, { planAdherence: "none", followedRules: false, brokenRules: ["Moved stop"] })).id,
              fomo: j.coachingTakeaway(Object.assign({ id: "d4" }, base, { planAdherence: "none", mistakes: ["FOMO chase"], brokenRules: ["FOMO chase"] })).id,
              untestedWin: j.coachingTakeaway(Object.assign({ id: "d5" }, base, { backtest: "none" })).id,
              untestedLoss: j.coachingTakeaway(Object.assign({ id: "d6" }, base, { backtest: "none", pnl: -10 })).id,
              recapCount: recap.count, recapNet: recap.netPnl, recapWins: recap.wins, recapLosses: recap.losses,
              recapRules: recap.rulesFollowedPct, recapEmotion: recap.topEmotion, recapMistake: recap.topMistake,
              recapBest: recap.bestSetup.label, recapWorst: recap.worstSetup.label, recapText: recap.paragraph,
              headlines: patterns.headlines,
              testedNet: patterns.backtest.tested.netPnl, untestedNet: patterns.backtest.untested.netPnl,
              testedTrades: patterns.backtest.tested.count, untestedTrades: patterns.backtest.untested.count,
              oldOk: old.ok, entryVersion: old.journal.trades[0].entryVersion, adherence: old.journal.trades[0].planAdherence,
              before: old.journal.trades[0].emotionBefore, during: old.journal.trades[0].emotionDuring,
              oldBacktest: old.journal.trades[0].backtest, oldResult: old.journal.trades[0].result,
              oldSummary: old.journal.trades[0].summary, oldSchema: old.journal.schemaVersion,
              noteBias: old.journal.notes[0].planBias,
              richSummary: round.journal.trades[0].summary, richReview: round.journal.trades[0].needsReview,
              richHash: round.journal.trades[0].importHash, richBacktest: round.journal.trades[0].backtest
            }));
            """
        )
        self.assertEqual(data["questions"], [1, 2, 3])
        self.assertEqual([s for s in data["steps"] if s in ("setup", "plan", "emotion")], ["setup", "plan", "emotion"])
        self.assertNotIn("session", data["steps"])
        self.assertNotIn("confluences", data["steps"])
        self.assertTrue(data["tips"])
        self.assertIn("backtest", data["summary"].lower())
        self.assertIn("untested", (JOURNAL / "guide.js").read_text(encoding="utf-8").lower())
        self.assertEqual(
            data["summary"],
            "You went long MNQ during the NY open on a pullback in trend with 3 confluences. You followed your plan and exited at target for +$75. The setup is backtested (50+ trades). Grade A. That is the kind of rep worth repeating.",
        )
        self.assertTrue(data["otherDifferent"])
        self.assertTrue(data["otherHasFacts"])
        self.assertEqual(data["discipline"], "discipline")
        self.assertEqual(data["processLoss"], "process-loss")
        self.assertEqual(data["lucky"], "lucky-win")
        self.assertEqual(data["fomo"], "revenge-fomo")
        self.assertEqual(data["untestedWin"], "untested-win")
        self.assertEqual(data["untestedLoss"], "untested-loss")
        self.assertEqual(data["recapCount"], 4)
        self.assertEqual(data["recapNet"], 60)
        self.assertEqual([data["recapWins"], data["recapLosses"]], [2, 1])
        self.assertEqual(data["recapRules"], 0.75)
        self.assertEqual(data["recapEmotion"], "Calm")
        self.assertEqual(data["recapMistake"], "Moved stop")
        self.assertEqual(data["recapBest"], "Pullback in trend")
        self.assertEqual(data["recapWorst"], "Breakout")
        self.assertIn("75%", data["recapText"])
        self.assertIn("+$60", data["recapText"])
        self.assertTrue(any(line.startswith("Your best setup is") for line in data["headlines"]))
        self.assertTrue(any("anxious" in line.lower() and "lose" in line.lower() for line in data["headlines"]))
        self.assertTrue(any("Backtested" in line and "Untested" in line for line in data["headlines"]))
        self.assertEqual(data["testedTrades"], 4)
        self.assertEqual(data["untestedTrades"], 4)
        self.assertEqual(data["testedNet"], 50)
        self.assertEqual(data["untestedNet"], 0)
        self.assertTrue(data["oldOk"])
        self.assertEqual(data["entryVersion"], 2)
        self.assertEqual(data["adherence"], "all")
        self.assertEqual(data["before"], "Calm")
        self.assertEqual(data["during"], "Confident")
        self.assertEqual(data["oldBacktest"], "")
        self.assertEqual(data["oldResult"], "win")
        self.assertEqual(data["oldSummary"], "")
        self.assertEqual(data["oldSchema"], 1)
        self.assertEqual(data["noteBias"], "")
        self.assertEqual(data["richSummary"], "Custom summary.")
        self.assertTrue(data["richReview"])
        self.assertEqual(data["richHash"], "v1|2026-12-02T09:30|MNQ|long|1|1|2")
        self.assertEqual(data["richBacktest"], "none")

    def test_session_inference_custom_answers_and_equity(self) -> None:
        data = self.js(
            r"""
            const et = (at) => j.sessionFromLocal(at, "America/New_York");
            const pt = (at) => j.sessionFromLocal(at, "America/Los_Angeles");
            const made = j.materializeBrokerTrades([{
              tradedAt: "2026-12-05T09:47", symbol: "MNQ", side: "long", size: 1,
              entry: 21000, exit: 21010, pnl: 20, pointValue: 2, importHash: "v1|x", importSource: "topstep-trades"
            }], { now: "2026-12-05T16:00:00.000Z", timeZone: "America/New_York", createId: () => "imp-et" });
            const keptTrade = trade({ id: "keep", tradedAt: "2026-12-01T15:00", createdAt: stamp("2026-12-01"), pnl: 1 });
            keptTrade.session = "mid-morning";
            const kept = j.validateImport({
              schemaVersion: 1, app: "tsc-journal", tombstones: [], backup: { lastBackupAt: null }, notes: [],
              trades: [keptTrade]
            });
            let store = j.readCustomStore();
            store = j.addCustom(store, "setup", "<script>alert(1)</script>");
            store = j.addCustom(store, "setup", "Opening drive");
            store = j.addCustom(store, "emotion", "Locked in");
            const again = j.addCustom(store, "setup", "Opening drive");
            const removed = j.removeCustom(again, "emotion", "Locked in");
            const customSummary = j.writeTradeSummary({
              id: "custom-1", symbol: "MNQ", side: "long", session: "ny-open", setup: "Opening drive",
              planAdherence: "all", followedRules: true, pnl: 10, grade: "A", backtest: "50-plus", exitReason: "target"
            });
            const marks = j.equityMarks([
              { id: "a", pnl: 100, tradedAt: "2026-12-01T09:00" },
              { id: "b", pnl: -250, tradedAt: "2026-12-02T09:00" },
              { id: "c", pnl: 40, tradedAt: "2026-12-03T09:00" }
            ], 1000);
            const ticks = j.equityTickIndexes(marks.points);
            process.stdout.write(JSON.stringify({
              open: et("2026-12-05T09:47"),
              pre: et("2026-12-05T09:29").id,
              boundary: et("2026-12-05T09:30").id,
              asia: et("2026-12-05T02:59").id,
              london: et("2026-12-05T03:00").id,
              overnight: et("2026-12-05T18:00").id,
              after: et("2026-12-05T17:59").id,
              power: et("2026-12-05T15:00").id,
              afternoon: et("2026-12-05T14:00").id,
              midday: et("2026-12-05T11:00").id,
              ptWinter: pt("2026-12-05T06:47").text,
              ptSummer: pt("2026-07-15T06:47").text,
              spring: et("2026-03-08T09:30").id,
              fall: et("2026-11-01T01:30").id,
              gap: et("2026-03-08T02:30").id,
              imported: made.trades[0].session,
              kept: kept.journal.trades[0].session,
              custom: again.setups,
              removed: removed.emotions,
              escaped: j.sanitizeCustom("<script>alert(1)</script>"),
              summary: customSummary,
              ath: marks.ath.equity,
              athDay: marks.ath.tradedAt,
              atl: marks.atl.equity,
              dd: marks.drawdown,
              current: marks.current,
              ticks: ticks.length
            }));
            """
        )
        self.assertEqual(data["open"]["id"], "ny-open")
        self.assertEqual(data["open"]["text"], "NY open, 9:47 AM ET")
        self.assertEqual(data["pre"], "pre-market")
        self.assertEqual(data["boundary"], "ny-open")
        self.assertEqual(data["asia"], "asia")
        self.assertEqual(data["london"], "london")
        self.assertEqual(data["overnight"], "asia")
        self.assertEqual(data["after"], "after-hours")
        self.assertEqual(data["power"], "power-hour")
        self.assertEqual(data["afternoon"], "afternoon")
        self.assertEqual(data["midday"], "mid-day")
        self.assertEqual(data["ptWinter"], "NY open, 9:47 AM ET")
        self.assertEqual(data["ptSummer"], "NY open, 9:47 AM ET")
        self.assertEqual(data["spring"], "ny-open")
        self.assertEqual(data["fall"], "asia")
        self.assertTrue(data["gap"])
        self.assertEqual(data["imported"], "ny-open")
        self.assertEqual(data["kept"], "mid-morning")
        self.assertEqual(data["custom"], ["alert(1)", "Opening drive"])
        self.assertEqual(data["removed"], [])
        self.assertNotIn("<", data["escaped"])
        self.assertIn("opening drive", data["summary"].lower())
        self.assertNotIn("<script>", data["summary"])
        self.assertEqual(data["ath"], 1100)
        self.assertEqual(data["athDay"], "2026-12-01T09:00")
        self.assertEqual(data["atl"], 850)
        self.assertEqual(data["dd"], 210)
        self.assertEqual(data["current"], 890)
        self.assertGreaterEqual(data["ticks"], 2)

    def test_broker_csv_presets_pairing_and_dedupe(self) -> None:
        data = self.js(
            r"""
            const topstep = `Id,ContractName,EnteredAt,ExitedAt,EntryPrice,ExitPrice,Fees,PnL,Size,Type,TradeDay,Commissions
t1,MNQZ6,12/01/2026 09:35:00 -05:00,12/01/2026 09:50:00 -05:00,21000,21010,2.50,20,1,Long,12/01/2026,0
t2,MNQ DEC26,12/01/2026 10:15:00 -05:00,12/01/2026 10:20:00 -05:00,21020,21005,2.50,30,1,Short,12/01/2026,0
`;
            const orders = `Id,AccountName,ContractName,Status,Size,Side,FilledAt,ExecutePrice,PositionDisposition
1,EXPRESS,MNQH6,Filled,1,Bid,12/01/2026 09:32:00 -05:00,21449,Open
2,EXPRESS,MNQH6,Cancelled,1,Ask,,
3,EXPRESS,MNQH6,Filled,1,Ask,12/01/2026 09:40:00 -05:00,21459,Close
`;
            const tradovate = `symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration
MNQZ6,0,0,0.25,1,2,1,21000,21010,"$1,234.50",03/10/2026 09:35:00,03/10/2026 09:40:00,00:05:00
ESH6,0,0,0.25,3,4,1,5900,5912,$(36.00),03/10/2026 11:00:00,03/10/2026 10:00:00,01:00:00
`;
            const ninjaEx = `Instrument,Action,Quantity,Price,Time,ID,E/X,Position,Order ID,Name,Commission,Rate,Account,Connection
MNQ 12-26,Buy,2,21000,2026-12-01 09:35:00 AM,1,Entry,2,10,,1.00,1,Sim,Playback
MNQ 12-26,Sell,1,21010,2026-12-01 09:40:00 AM,2,Exit,1,11,,0.50,1,Sim,Playback
MNQ 12-26,Sell,1,21020,2026-12-01 09:45:00 AM,3,Exit,0,12,,0.50,1,Sim,Playback
`;
            const ninjaTr = `Trade number,Instrument,Account,Strategy,Market pos.,Qty,Entry price,Exit price,Entry time,Exit time,Entry name,Exit name,Profit,Cum. net profit,Commission,Clearing Fee,Exchange Fee,IP Fee,NFA Fee,MAE,MFE,ETD,Bars
1,MESZ6,Sim,,Long,1,5900,5902,2026-12-01 09:35:00 AM,2026-12-01 09:40:00 AM,,,10,8,1.20,0.20,0.40,0.10,0.10,0,0,0,1
`;
            const rithmic = `Working Orders
Account,Status,Buy/Sell,Symbol
A,Working,B,MNQZ6
Completed Orders
Account,Status,Buy/Sell,Qty To Fill,Symbol,Avg Fill Price,Order Number,Update Time (EDT),Qty Filled,Commission
APEX,Filled,B,1,MNQZ6,21000,1001,2026-12-01 09:35:00,1,1.20
APEX,Filled,S,1,MNQZ6,21010,1002,2026-12-01 09:40:00,1,1.20
APEX,Cancelled,S,1,MNQZ6,,1003,2026-12-01 09:41:00,0,
`;
            const rperf = `Symbol,Entry Buy/Sell,Exit Buy/Sell,Entry Price,Exit Price,Fill Size,Entry Time,Exit Time,Entry Order Number,Exit Order Number,Commission & Fees
MESH5,Buy,Sell,5900,5902,2,2026-12-01 12:30:00,2026-12-01 12:40:00,1,2,4.00
`;
            function brief(text) {
              const parsed = j.parseBrokerCsv(text);
              return { preset: parsed.preset, n: parsed.trades.length, rows: parsed.trades.map(t => ({ s: t.symbol, side: t.side, qty: t.size, pnl: t.pnl, at: t.tradedAt })) };
            }
            const first = j.parseBrokerCsv(topstep);
            const made = j.materializeBrokerTrades(first.trades, { now: stamp("2026-12-05"), createId: (() => { let n = 0; return () => "imp-" + (++n); })() });
            const again = j.dedupeBrokerTrades(made.trades, first.trades);
            const generic = "When,Market,B/S,Contracts,Open,Close,Net,Fee\n2026-12-01 09:35,MNQZ6,Buy,1,100,110,20,1\n";
            const unknown = j.parseBrokerCsv(generic);
            const mapped = j.parseBrokerCsv(generic, { mapping: { tradedAt: "When", symbol: "Market", side: "B/S", size: "Contracts", entry: "Open", exit: "Close", pnl: "Net", fees: "Fee" } });
            process.stdout.write(JSON.stringify({
              roots: ["MNQZ6", "MNQ DEC26", "MESH5", "NQH26", "ES"].map(s => j.rootSymbol(s)),
              money: [j.parseBrokerCsv(topstep).trades[0].pnl],
              paren: require("./journal/csv-import.js").parseMoney("(75.00)"),
              accounting: require("./journal/csv-import.js").parseMoney("$(36.00)"),
              dollars: require("./journal/csv-import.js").parseMoney("$1,234.50"),
              topstep: brief(topstep),
              orders: brief(orders),
              tradovate: brief(tradovate),
              ninjaEx: brief(ninjaEx),
              ninjaTr: brief(ninjaTr),
              rithmic: brief(rithmic),
              rperf: brief(rperf),
              review: made.trades.every(t => t.needsReview),
              hash: made.trades[0].importHash,
              dedupeAdd: again.add.length,
              dedupeSkip: again.skip.length,
              needsMap: unknown.needsMapping,
              mappedSymbol: mapped.trades[0] && mapped.trades[0].symbol,
              mappedPnl: mapped.trades[0] && mapped.trades[0].pnl
            }));
            """
        )
        self.assertEqual(data["roots"], ["MNQ", "MNQ", "MES", "NQ", "ES"])
        self.assertEqual(data["paren"], -75)
        self.assertEqual(data["accounting"], -36)
        self.assertEqual(data["dollars"], 1234.5)
        self.assertEqual(data["topstep"]["preset"], "topstep-trades")
        self.assertEqual(data["topstep"]["rows"][0]["pnl"], 17.5)
        self.assertEqual(data["topstep"]["rows"][1]["side"], "short")
        self.assertEqual(data["topstep"]["rows"][1]["pnl"], 27.5)
        self.assertEqual(data["orders"]["preset"], "topstep-orders")
        self.assertEqual(data["orders"]["n"], 1)
        self.assertEqual(data["orders"]["rows"][0]["pnl"], 20)
        self.assertEqual(data["tradovate"]["preset"], "tradovate-performance")
        self.assertEqual(data["tradovate"]["rows"][0]["pnl"], 1234.5)
        self.assertEqual(data["tradovate"]["rows"][1]["side"], "short")
        self.assertEqual(data["tradovate"]["rows"][1]["pnl"], -36)
        self.assertEqual(data["ninjaEx"]["preset"], "ninjatrader-executions")
        self.assertEqual(data["ninjaEx"]["n"], 2)
        self.assertEqual(data["ninjaEx"]["rows"][0]["s"], "MNQ")
        self.assertEqual(data["ninjaTr"]["preset"], "ninjatrader-trades")
        self.assertEqual(data["ninjaTr"]["rows"][0]["pnl"], 8)
        self.assertEqual(data["rithmic"]["preset"], "rithmic-orders")
        self.assertEqual(data["rithmic"]["n"], 1)
        self.assertEqual(data["rithmic"]["rows"][0]["pnl"], 17.6)
        self.assertEqual(data["rperf"]["preset"], "rithmic-performance")
        self.assertEqual(data["rperf"]["rows"][0]["s"], "MES")
        self.assertEqual(data["rperf"]["rows"][0]["pnl"], 16)
        self.assertTrue(data["review"])
        self.assertTrue(data["hash"].startswith("v1|"))
        self.assertEqual(data["dedupeAdd"], 0)
        self.assertEqual(data["dedupeSkip"], 2)
        self.assertTrue(data["needsMap"])
        self.assertEqual(data["mappedSymbol"], "MNQ")
        self.assertEqual(data["mappedPnl"], 19)


if __name__ == "__main__":
    unittest.main()
