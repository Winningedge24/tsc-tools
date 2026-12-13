/* Earnings calendar. Reads earnings/data/earnings.json. Text from the file
   is written with textContent only. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscEarnings = api;
  if (root && root.document && root.document.getElementById && root.document.getElementById("earn-rows")) {
    var start = function () { api.mount(root.document); };
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", start);
    else start();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function dateUtc(iso) {
    var parts = String(iso || "").split("-");
    if (parts.length !== 3) return null;
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    var d = Number(parts[2]);
    if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
    return new Date(Date.UTC(y, m - 1, d));
  }

  function isoAdd(iso, days) {
    var dt = dateUtc(iso);
    if (!dt) return iso;
    dt.setUTCDate(dt.getUTCDate() + days);
    var y = dt.getUTCFullYear();
    var m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    var d = String(dt.getUTCDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function weekMonday(iso) {
    var dt = dateUtc(iso);
    if (!dt) return iso;
    var day = dt.getUTCDay();
    if (day === 0) return isoAdd(iso, 1);
    if (day === 6) return isoAdd(iso, 2);
    return isoAdd(iso, 1 - day);
  }

  function weekdayIndex(iso) {
    var dt = dateUtc(iso);
    return dt ? dt.getUTCDay() : 0;
  }

  function dayParts(iso) {
    var dt = dateUtc(iso);
    if (!dt) return { dow: "", date: iso, label: iso };
    return {
      dow: DOW[dt.getUTCDay()],
      date: MONTHS[dt.getUTCMonth()] + " " + dt.getUTCDate(),
      label: DOW_LONG[dt.getUTCDay()] + ", " + MONTHS[dt.getUTCMonth()] + " " + dt.getUTCDate()
    };
  }

  function etToday(now) {
    var when = now instanceof Date ? now : new Date(now || Date.now());
    var fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });
    return fmt.format(when);
  }

  function partMap(date, zone, options) {
    var spec = { timeZone: zone };
    Object.keys(options).forEach(function (key) { spec[key] = options[key]; });
    var parts = new Intl.DateTimeFormat("en-US", spec).formatToParts(date);
    var map = {};
    parts.forEach(function (part) {
      if (part.type !== "literal") map[part.type] = part.value;
    });
    return map;
  }

  function updatedStamp(iso) {
    var date = new Date(iso);
    if (!iso || !isFinite(date.getTime())) return "";
    var day = partMap(date, "America/New_York", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric"
    });
    function clock(zone) {
      var map = partMap(date, zone, { hour: "numeric", minute: "2-digit", hourCycle: "h12" });
      var period = String(map.dayPeriod || "").replace(/\./g, "").toUpperCase();
      return map.hour + ":" + map.minute + " " + period;
    }
    return "Last updated " + day.weekday + ", " + day.month + " " + day.day + ", " + day.year +
      ", " + clock("America/New_York") + " ET · " + clock("America/Los_Angeles") + " PT";
  }

  function formatMarketCap(value) {
    var n = Number(value);
    if (!isFinite(n) || n <= 0) return "—";
    var units = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
    for (var i = 0; i < units.length; i++) {
      if (n >= units[i][0]) {
        var scaled = n / units[i][0];
        var digits = scaled >= 100 ? 0 : 1;
        var text = scaled.toFixed(digits);
        if (digits) text = text.replace(/\.0$/, "");
        return "$" + text + units[i][1];
      }
    }
    return "$" + String(Math.round(n));
  }

  function formatEps(value) {
    if (value == null || value === "") return "—";
    var n = Number(value);
    if (!isFinite(n)) return "—";
    var abs = Math.abs(n).toFixed(2);
    if (n < 0) return "($" + abs + ")";
    return "$" + abs;
  }

  function formatSurprise(value) {
    if (value == null || value === "") return null;
    var n = Number(value);
    if (!isFinite(n)) return null;
    var sign = n > 0 ? "+" : "";
    return {
      text: sign + n.toFixed(2) + "%",
      tone: n > 0 ? "up" : n < 0 ? "down" : "flat"
    };
  }

  function rowVisible(row, filters) {
    if (!row || typeof row !== "object") return false;
    var timing = filters && filters.timing;
    if (timing && timing !== "all" && row.timing !== timing) return false;
    if (filters && filters.focus === "major" && !row.major) return false;
    var query = String((filters && filters.query) || "").trim().toLowerCase();
    if (!query) return true;
    var symbol = String(row.symbol || "").toLowerCase();
    var name = String(row.name || "").toLowerCase();
    return symbol.indexOf(query) !== -1 || name.indexOf(query) !== -1;
  }

  function emptyMessage(kind, label) {
    if (kind === "pending") return "The earnings calendar is still updating. It refreshes on weekday mornings.";
    if (kind === "unavailable") return label + " has not refreshed yet.";
    if (kind === "search") return "No companies match that search.";
    if (kind === "filtered") return "No reports match these filters for " + label + ".";
    return "No earnings reports scheduled for " + label + ".";
  }

  function dayRecord(payload, iso) {
    var days = payload && payload.days;
    if (!Array.isArray(days)) return { missing: true, status: "unavailable", rows: [] };
    for (var i = 0; i < days.length; i++) {
      var day = days[i];
      if (day && day.date === iso) {
        return {
          missing: false,
          status: day.status === "ok" ? "ok" : "unavailable",
          rows: Array.isArray(day.rows) ? day.rows : []
        };
      }
    }
    return { missing: true, status: "unavailable", rows: [] };
  }

  function emptyKind(record, shown, filters, pending) {
    if (pending) return "pending";
    if (!record || record.missing || record.status !== "ok") return "unavailable";
    if (!record.rows.length) return "unscheduled";
    if (shown.length) return "";
    if (String((filters && filters.query) || "").trim()) return "search";
    return "filtered";
  }

  function setHidden(el, hidden) {
    if (!el) return;
    el.hidden = !!hidden;
    if (hidden) el.setAttribute("hidden", "");
    else el.removeAttribute("hidden");
  }

  function addCell(doc, tr, label, text, className) {
    var td = doc.createElement("td");
    td.setAttribute("data-label", label);
    if (className) td.className = className;
    td.textContent = text;
    tr.appendChild(td);
    return td;
  }

  function renderRow(doc, row) {
    var tr = doc.createElement("tr");
    if (row.major) tr.className = "is-major";

    var ticker = doc.createElement("td");
    ticker.setAttribute("data-label", "Ticker");
    ticker.className = "earn-ticker-cell";
    var wrap = doc.createElement("span");
    wrap.className = "earn-ticker";
    var symbol = doc.createElement("span");
    symbol.className = "earn-symbol";
    symbol.textContent = row.symbol || "";
    wrap.appendChild(symbol);
    if (row.major) {
      var badge = doc.createElement("span");
      badge.className = "earn-major";
      badge.textContent = "Major";
      wrap.appendChild(badge);
    }
    ticker.appendChild(wrap);
    tr.appendChild(ticker);

    var company = doc.createElement("td");
    company.setAttribute("data-label", "Company");
    var name = doc.createElement("span");
    name.className = "earn-name";
    name.textContent = row.name || "";
    if (row.name) name.title = row.name;
    company.appendChild(name);
    tr.appendChild(company);

    var timing = doc.createElement("td");
    timing.setAttribute("data-label", "Timing");
    var code = row.timing === "BMO" || row.timing === "AMC" ? row.timing : "TBD";
    var pill = doc.createElement("span");
    pill.className = "earn-time earn-time-" + code.toLowerCase();
    pill.textContent = code;
    pill.title = code === "BMO" ? "Before the open" : code === "AMC" ? "After the close" : "Time not set";
    timing.appendChild(pill);
    tr.appendChild(timing);

    addCell(doc, tr, "Market cap", formatMarketCap(row.marketCap), "earn-num");
    addCell(doc, tr, "EPS forecast", formatEps(row.epsForecast), "earn-num");
    addCell(doc, tr, "Reported EPS", formatEps(row.epsReported), "earn-num");

    var surprise = doc.createElement("td");
    surprise.className = "earn-num";
    surprise.setAttribute("data-label", "Surprise");
    var info = formatSurprise(row.surprisePct);
    if (!info) surprise.textContent = "—";
    else {
      var mark = doc.createElement("span");
      mark.className = info.tone === "up" ? "good" : info.tone === "down" ? "bad" : "earn-flat";
      mark.textContent = info.text;
      surprise.appendChild(mark);
    }
    tr.appendChild(surprise);

    addCell(doc, tr, "Fiscal quarter", row.fiscalQuarter || "—", "earn-num");
    return tr;
  }

  function mount(doc, options) {
    var opts = options || {};
    var rowsEl = doc.getElementById("earn-rows");
    if (!rowsEl) return null;
    var daysEl = doc.getElementById("earn-days");
    var labelEl = doc.getElementById("earn-day-label");
    var metaEl = doc.getElementById("earn-day-meta");
    var emptyEl = doc.getElementById("earn-empty");
    var statusEl = doc.getElementById("earn-status");
    var boardEl = doc.getElementById("earn-board");
    var tableWrap = doc.getElementById("earn-table-wrap");
    var updatedEl = doc.getElementById("earn-updated");
    var searchEl = doc.getElementById("earn-search");
    var fetchImpl = opts.fetch || (typeof globalThis !== "undefined" ? globalThis.fetch : null);
    var now = opts.now || function () { return Date.now(); };
    var url = opts.url || "data/earnings.json";

    var today = etToday(new Date(now()));
    var state = {
      week: "this",
      thisMonday: weekMonday(today),
      monday: weekMonday(today),
      selected: "",
      timing: "all",
      focus: "all",
      query: "",
      payload: null,
      pending: false
    };
    var dow = weekdayIndex(today);
    state.selected = dow === 0 || dow === 6 ? state.thisMonday : today;

    function filters() {
      return { timing: state.timing, focus: state.focus, query: state.query };
    }

    function shownRows(iso) {
      var record = dayRecord(state.payload, iso);
      var rows = [];
      record.rows.forEach(function (row) {
        if (rowVisible(row, filters())) rows.push(row);
      });
      return { record: record, rows: rows };
    }

    function paintPressed() {
      Array.prototype.forEach.call(doc.querySelectorAll("[data-week]"), function (btn) {
        var on = btn.getAttribute("data-week") === state.week;
        btn.setAttribute("aria-selected", on ? "true" : "false");
      });
      Array.prototype.forEach.call(doc.querySelectorAll("[data-timing]"), function (btn) {
        btn.setAttribute("aria-pressed", btn.getAttribute("data-timing") === state.timing ? "true" : "false");
      });
      Array.prototype.forEach.call(doc.querySelectorAll("[data-focus]"), function (btn) {
        btn.setAttribute("aria-pressed", btn.getAttribute("data-focus") === state.focus ? "true" : "false");
      });
    }

    function ensureDays() {
      if (!daysEl) return;
      var dates = [0, 1, 2, 3, 4].map(function (offset) { return isoAdd(state.monday, offset); });
      var existing = daysEl.querySelectorAll("[data-date]");
      var same = existing.length === dates.length;
      for (var i = 0; same && i < dates.length; i++) {
        if (existing[i].getAttribute("data-date") !== dates[i]) same = false;
      }
      if (same) return;
      while (daysEl.firstChild) daysEl.removeChild(daysEl.firstChild);
      dates.forEach(function (iso) {
        var parts = dayParts(iso);
        var btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "earn-day";
        btn.setAttribute("role", "tab");
        btn.setAttribute("data-date", iso);
        var dowEl = doc.createElement("span");
        dowEl.className = "earn-day-dow";
        dowEl.textContent = parts.dow;
        var top = doc.createElement("span");
        top.className = "earn-day-top";
        var dateEl = doc.createElement("span");
        dateEl.className = "earn-day-date";
        dateEl.textContent = parts.date;
        var countEl = doc.createElement("span");
        countEl.className = "earn-count";
        top.appendChild(dateEl);
        top.appendChild(countEl);
        btn.appendChild(dowEl);
        btn.appendChild(top);
        daysEl.appendChild(btn);
      });
    }

    function paint() {
      paintPressed();
      ensureDays();
      var active = shownRows(state.selected);
      var parts = dayParts(state.selected);
      if (daysEl) {
        Array.prototype.forEach.call(daysEl.querySelectorAll("[data-date]"), function (btn) {
          var iso = btn.getAttribute("data-date");
          var count = shownRows(iso).rows.length;
          var on = iso === state.selected;
          btn.setAttribute("aria-selected", on ? "true" : "false");
          var countEl = btn.querySelector(".earn-count");
          if (countEl) countEl.textContent = String(count);
          var label = dayParts(iso).label;
          btn.setAttribute("aria-label", label + ", " + count + (count === 1 ? " report" : " reports"));
        });
      }
      if (labelEl) labelEl.textContent = parts.label;
      if (metaEl) {
        var n = active.rows.length;
        metaEl.textContent = n === 1 ? "1 company" : n + " companies";
      }
      if (updatedEl) updatedEl.textContent = state.payload && state.payload.updatedAt ? updatedStamp(state.payload.updatedAt) : "";
      while (rowsEl.firstChild) rowsEl.removeChild(rowsEl.firstChild);
      active.rows.forEach(function (row) { rowsEl.appendChild(renderRow(doc, row)); });
      var kind = emptyKind(active.record, active.rows, filters(), state.pending);
      if (emptyEl) {
        emptyEl.textContent = kind ? emptyMessage(kind, parts.label) : "";
        setHidden(emptyEl, !kind);
      }
      setHidden(tableWrap, !active.rows.length);
      if (boardEl) boardEl.setAttribute("aria-busy", "false");
    }

    function selectWeek(week) {
      state.week = week === "next" ? "next" : "this";
      var offset = weekdayIndex(state.selected);
      if (offset < 1 || offset > 5) offset = 1;
      state.monday = state.week === "next" ? isoAdd(state.thisMonday, 7) : state.thisMonday;
      state.selected = isoAdd(state.monday, offset - 1);
      paint();
    }

    if (daysEl) {
      daysEl.addEventListener("click", function (event) {
        var target = event.target && event.target.closest ? event.target.closest("[data-date]") : null;
        if (!target || (daysEl.contains && !daysEl.contains(target))) return;
        state.selected = target.getAttribute("data-date");
        paint();
      });
    }
    Array.prototype.forEach.call(doc.querySelectorAll("[data-week]"), function (btn) {
      btn.addEventListener("click", function () { selectWeek(btn.getAttribute("data-week")); });
    });
    Array.prototype.forEach.call(doc.querySelectorAll("[data-timing]"), function (btn) {
      btn.addEventListener("click", function () {
        state.timing = btn.getAttribute("data-timing") || "all";
        paint();
      });
    });
    Array.prototype.forEach.call(doc.querySelectorAll("[data-focus]"), function (btn) {
      btn.addEventListener("click", function () {
        state.focus = btn.getAttribute("data-focus") === "major" ? "major" : "all";
        paint();
      });
    });
    if (searchEl) {
      searchEl.addEventListener("input", function () {
        state.query = searchEl.value || "";
        paint();
      });
    }

    function showPending() {
      state.payload = { days: [], pending: true };
      state.pending = true;
      if (statusEl) {
        statusEl.textContent = "";
        setHidden(statusEl, true);
      }
      setHidden(boardEl, false);
      paint();
    }

    function applyPayload(payload) {
      state.payload = payload;
      state.pending = false;
      if (statusEl) {
        statusEl.textContent = "";
        setHidden(statusEl, true);
      }
      setHidden(boardEl, false);
      paint();
    }

    if (opts.data) {
      applyPayload(opts.data);
    } else if (typeof fetchImpl !== "function") {
      showPending();
    } else {
      if (statusEl) {
        statusEl.textContent = "Loading earnings…";
        setHidden(statusEl, false);
      }
      setHidden(boardEl, true);
      Promise.resolve(fetchImpl(url, {
        cache: "no-store",
        headers: { Accept: "application/json" }
      })).then(function (response) {
        if (!response || !response.ok) throw new Error("earnings");
        return response.json();
      }).then(function (payload) {
        if (!payload || !Array.isArray(payload.days)) throw new Error("earnings");
        applyPayload(payload);
      }).catch(function () { showPending(); });
    }

    return { paint: paint, state: state };
  }

  return {
    isoAdd: isoAdd,
    weekMonday: weekMonday,
    weekdayIndex: weekdayIndex,
    dayParts: dayParts,
    etToday: etToday,
    updatedStamp: updatedStamp,
    formatMarketCap: formatMarketCap,
    formatEps: formatEps,
    formatSurprise: formatSurprise,
    rowVisible: rowVisible,
    emptyMessage: emptyMessage,
    emptyKind: emptyKind,
    dayRecord: dayRecord,
    renderRow: renderRow,
    mount: mount
  };
});
