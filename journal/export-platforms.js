/* Official workspace entry points, never guessed account-specific report URLs. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.TscJournalExports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var platforms = [
    { id: "topstepx", name: "TopstepX / Topstep", platformKey: "topstepx", tabName: "TopstepX", url: "https://www.topstepx.com/",
      steps: "TradePortal opens the Trades Export dialog for you → choose your trading dates → Export. The CSV is imported automatically.",
      note: "Use Trades rather than Orders for a closed-trade report." },
    { id: "tradovate", name: "Tradovate", platformKey: "tradovate", tabName: "Tradovate", url: "https://trader.tradovate.com/",
      steps: "Account dropdown → account gear / Account Reports → Performance → date range → Go → Download Report.",
      note: "Choose the Performance CSV for completed trades." },
    { id: "ninjatrader-web", name: "NinjaTrader Web (Classic)", platformKey: "ninjatrader-web", tabName: "NinjaTrader Web", url: "https://web.ninjatrader.com/",
      steps: "Open the Reports widget (+ if needed) → choose account and Performance → date range → Go → download CSV.",
      note: "Review the imported report; unfamiliar column formats may require mapping." },
    { id: "ninjatrader-desktop", name: "NinjaTrader Desktop",
      steps: "In NinjaTrader: New → Trade Performance → choose account and dates → Generate → Trades display → right-click grid → Export CSV.",
      note: "Return here and choose the exported file." },
    { id: "rithmic", name: "Rithmic / R | Trader Pro",
      steps: "In R | Trader Pro: Order History → account and date → Completed Orders → ensure Qty Filled, Avg Fill Price, Buy/Sell, Symbol, Order Number and Update Time are visible → Export as CSV.",
      note: "Choose the file below and review reconstructed fills before saving; include all fills for trades crossing sessions." },
    { id: "other", name: "Other platform / CSV",
      steps: "Export a closed-trade CSV from your trading platform, then choose or drop the file below.",
      note: "If the format is unfamiliar, you can map its columns." }
  ].map(function (p) { return Object.freeze(p); });
  Object.freeze(platforms);
  function get(id) { return platforms.find(function (p) { return p.id === id; }) || null; }
  async function open(id, bridge, external) {
    var p = get(id);
    if (!p || !p.url) return { ok: false, error: "This platform exports from its own app. Choose the CSV after exporting." };
    if (bridge && typeof bridge.openTab === "function") {
      var result = await bridge.openTab({ platformKey: p.platformKey, name: p.tabName, url: p.url, newTab: false });
      if (!result || result.ok === false) return { ok: false, error: result && result.error || "Could not open the trading workspace." };
      // Open the chosen panel at full size even when every layout slot is occupied.
      // Keep the original workspace layout and all platform tabs intact.
      if (result.tab && !result.tab.detached && typeof bridge.toggleMaximize === "function" && (!result.state || result.state.maximizedTabId !== result.tab.id)) {
        try { await bridge.toggleMaximize(result.tab.id); } catch (err) { /* workspace is still open */ }
      }
      return { ok: true, desktop: true, platform: p, tab: result.tab || null };
    }
    if (typeof external !== "function") return { ok: false, error: "Could not open the platform." };
    external(p.url);
    return { ok: true, desktop: false, platform: p };
  }
  // A journal is "Topstep" when its id is topstep / topstepx, or its id or name has
  // Topstep / TopstepX as a whole word (e.g. a custom "Topstep 50K #2" journal).
  function isTopstepJournal(id, name) {
    var key = String(id || "").trim().toLowerCase();
    if (key === "topstep" || key === "topstepx") return true;
    var words = function (v) { return String(v || "").toLowerCase().split(/[^a-z0-9]+/); };
    return words(key).concat(words(name)).some(function (w) { return w === "topstep" || w === "topstepx"; });
  }
  // Embedded (desktop) TopstepX export launch shared by "Open TopstepX" and the
  // direct "Import trades" shortcut on a Topstep journal. Shows the export guide,
  // opens + maximizes the TopstepX panel, then hands the opened tab to onStarted
  // (records the export target journal and arms the Trades -> Export finder).
  // Throws if the panel could not be opened; the caller falls back to the import dialog.
  async function launchTopstepExport(hooks) {
    var h = hooks || {};
    var doc = h.doc;
    if (doc) {
      var dialog = doc.getElementById("smart-import-dialog");
      // A native browser view cannot be controlled through a modal dialog.
      if (dialog && dialog.open) dialog.close();
      var logDialog = doc.getElementById("log-dialog");
      if (logDialog && logDialog.open) logDialog.close();
      doc.dispatchEvent(new CustomEvent("tsc-journal-export-guide", { detail: { id: "topstepx" } }));
    }
    var result = await open("topstepx", h.browser, null);
    if (!result || !result.ok) throw new Error(result && result.error || "Could not open the trading workspace.");
    if (typeof h.onStarted === "function") h.onStarted(result, h.browser);
    if (doc) doc.dispatchEvent(new CustomEvent("tsc-journal-export-ready", { detail: { id: "topstepx" } }));
    return result;
  }
  return { platforms: platforms, get: get, open: open, isTopstepJournal: isTopstepJournal, launchTopstepExport: launchTopstepExport };
});
