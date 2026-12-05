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
        for rel in (
            "calculator/index.html",
            "meme-screener/index.html",
            "meme-coins/index.html",
            "trading-class/index.html",
            "journal/index.html",
        ):
            html = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn("Journal</a>", html)
            self.assertIn('data-nav="journal"', html)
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


if __name__ == "__main__":
    unittest.main()
