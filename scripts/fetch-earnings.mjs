#!/usr/bin/env node
/* Pull the next two weeks of earnings from Nasdaq's public calendar.
   No API key. One request per day, with retries. Writes normalized JSON
   for the static Earnings page. */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ENDPOINT = "https://api.nasdaq.com/api/calendar/earnings";
const MAJOR_CAP = 100000000000;
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://www.nasdaq.com/"
};

/* Mega-caps and index names futures traders watch for NQ and ES.
   Anything at or above $100B is marked too, even if it is not listed. */
const MAJOR_SYMBOLS = new Set([
  "AAPL", "ABNB", "ACN", "ADBE", "AMAT", "AMD", "AMGN", "AMZN", "ARM",
  "ASML", "AVGO", "AXP", "BA", "BAC", "BKNG", "BLK", "BRK.A", "BRK.B",
  "C", "CAT", "CDNS", "CMCSA", "COIN", "COST", "CRM", "CRWD", "CSCO",
  "CVX", "DE", "DIS", "GE", "GOOG", "GOOGL", "GS", "HD", "HON", "IBM",
  "INTC", "INTU", "ISRG", "JNJ", "JPM", "KLAC", "KO", "LIN", "LLY",
  "LOW", "LRCX", "MA", "MCD", "MELI", "META", "MRK", "MRVL", "MS",
  "MSFT", "MU", "NFLX", "NKE", "NOW", "NVDA", "ORCL", "PANW", "PEP",
  "PFE", "PG", "PLTR", "PM", "PYPL", "QCOM", "RTX", "SBUX", "SCHW",
  "SHOP", "SMCI", "SNPS", "SPGI", "T", "TMO", "TMUS", "TSLA", "TSM",
  "TXN", "UBER", "UNH", "UNP", "V", "VZ", "WFC", "WMT", "XOM"
]);

export function isoAdd(iso, days) {
  const parts = String(iso || "").split("-");
  const dt = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  if (!Number.isFinite(dt.getTime())) return iso;
  dt.setUTCDate(dt.getUTCDate() + days);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return y + "-" + m + "-" + d;
}

export function weekMonday(iso) {
  const parts = String(iso || "").split("-");
  const dt = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  if (!Number.isFinite(dt.getTime())) return iso;
  const day = dt.getUTCDay();
  if (day === 0) return isoAdd(iso, 1);
  if (day === 6) return isoAdd(iso, 2);
  return isoAdd(iso, 1 - day);
}

/* Monday of the current trading week (or the coming Monday on a weekend)
   through 14 days after today, so This Week and Next Week both have data. */
export function calendarDates(todayIso) {
  const startMonday = weekMonday(todayIso);
  const start = startMonday < todayIso ? startMonday : todayIso;
  const nextFriday = isoAdd(startMonday, 11);
  const horizon = isoAdd(todayIso, 13);
  const end = nextFriday > horizon ? nextFriday : horizon;
  const dates = [];
  for (let cursor = start; cursor <= end; cursor = isoAdd(cursor, 1)) dates.push(cursor);
  return dates;
}

export function etToday(now) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  return fmt.format(now instanceof Date ? now : new Date(now));
}

export function parseNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value == null) return null;
  const text = String(value).trim();
  if (!text || /^n\/?a$/i.test(text)) return null;
  const negative = /^\(.*\)$/.test(text);
  const num = Number(text.replace(/[$,%\s]/g, "").replace(/[()]/g, ""));
  if (!Number.isFinite(num)) return null;
  return negative ? -Math.abs(num) : num;
}

export function parseEps(value) {
  return parseNumber(value);
}

export function parseSurprise(value) {
  return parseNumber(value);
}

export function parseMarketCap(value) {
  const num = parseNumber(value);
  if (num == null || num <= 0) return null;
  return num;
}

export function timingOf(value) {
  const text = String(value || "").toLowerCase();
  if (text.indexOf("pre") !== -1 || text === "bmo" || text.indexOf("before") !== -1) return "BMO";
  if (text.indexOf("after") !== -1 || text === "amc") return "AMC";
  return "TBD";
}

export function fiscalQuarter(value) {
  const text = String(value || "").trim();
  if (!text || /^n\/?a$/i.test(text)) return "";
  const match = text.match(/^([A-Za-z]{3,9})\/(\d{4})$/);
  if (!match) return text.replace(/\//g, " ");
  return match[1].slice(0, 3) + " " + match[2];
}

export function cleanSymbol(value) {
  const text = String(value || "").trim().toUpperCase().replace(/\//g, ".");
  if (!/^[A-Z][A-Z0-9.]{0,9}$/.test(text)) return "";
  return text;
}

function cleanName(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 120);
}

export function isMajor(symbol, marketCap) {
  if (MAJOR_SYMBOLS.has(symbol)) return true;
  return typeof marketCap === "number" && marketCap >= MAJOR_CAP;
}

export function normalizeRow(raw) {
  if (!raw || typeof raw !== "object") return null;
  const symbol = cleanSymbol(raw.symbol);
  if (!symbol) return null;
  const marketCap = parseMarketCap(raw.marketCap);
  const reported = raw.eps != null ? raw.eps : raw.epsReported;
  const surprise = raw.surprise != null ? raw.surprise : raw.surprisePct;
  return {
    symbol: symbol,
    name: cleanName(raw.name),
    timing: timingOf(raw.time || raw.timing),
    marketCap: marketCap,
    epsForecast: parseEps(raw.epsForecast),
    epsReported: parseEps(reported),
    surprisePct: parseSurprise(surprise),
    fiscalQuarter: fiscalQuarter(raw.fiscalQuarterEnding || raw.fiscalQuarter),
    major: isMajor(symbol, marketCap)
  };
}

function prefer(next, prev) {
  if (next.epsReported != null && prev.epsReported == null) return true;
  const nextCap = next.marketCap == null ? -1 : next.marketCap;
  const prevCap = prev.marketCap == null ? -1 : prev.marketCap;
  return nextCap > prevCap;
}

function compareRows(a, b) {
  const ac = a.marketCap == null ? -1 : a.marketCap;
  const bc = b.marketCap == null ? -1 : b.marketCap;
  if (bc !== ac) return bc - ac;
  if (a.symbol === b.symbol) return 0;
  return a.symbol < b.symbol ? -1 : 1;
}

export function normalizeDay(date, payload) {
  if (!payload || typeof payload !== "object" || !payload.data || typeof payload.data !== "object") {
    return { date: date, status: "unavailable", rows: [] };
  }
  const rawRows = payload.data.rows == null ? [] : payload.data.rows;
  if (!Array.isArray(rawRows)) return { date: date, status: "unavailable", rows: [] };
  const bySymbol = new Map();
  rawRows.forEach(function (raw) {
    const row = normalizeRow(raw);
    if (!row) return;
    const prev = bySymbol.get(row.symbol);
    if (!prev || prefer(row, prev)) bySymbol.set(row.symbol, row);
  });
  const rows = Array.from(bySymbol.values());
  rows.sort(compareRows);
  return { date: date, status: "ok", rows: rows };
}

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

export async function fetchDay(date, fetchImpl, tries) {
  const url = ENDPOINT + "?date=" + date;
  const attempts = tries || 3;
  let last = "request failed";
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetchImpl(url, {
        headers: HEADERS,
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined
      });
      if (!response || !response.ok) throw new Error("HTTP " + (response && response.status));
      const payload = await response.json();
      const day = normalizeDay(date, payload);
      if (day.status !== "ok") throw new Error("bad payload");
      return day;
    } catch (err) {
      last = err && err.message ? err.message : "request failed";
      if (i < attempts - 1) await sleep(400 * (i + 1));
    }
  }
  return { date: date, status: "unavailable", rows: [], detail: last };
}

function readPrevious(file) {
  const map = new Map();
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    const days = data && Array.isArray(data.days) ? data.days : [];
    days.forEach(function (day) {
      if (day && day.date && day.status === "ok" && Array.isArray(day.rows)) map.set(day.date, day);
    });
  } catch (err) { /* a missing file just means this is the first run */ }
  return map;
}

function arg(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return "";
  return process.argv[index + 1] || "";
}

export async function buildCalendar(options) {
  const opts = options || {};
  const today = opts.today || etToday(new Date());
  const dates = calendarDates(today);
  const previous = opts.previous || new Map();
  const fetchImpl = opts.fetch || fetch;
  const days = [];
  for (let i = 0; i < dates.length; i++) {
    const date = dates[i];
    const fetched = await fetchDay(date, fetchImpl, opts.tries || 3);
    let day;
    if (fetched.status === "ok") {
      day = { date: date, status: "ok", rows: fetched.rows };
    } else if (previous.has(date)) {
      const kept = previous.get(date);
      day = { date: date, status: "ok", rows: kept.rows };
    } else {
      day = { date: date, status: "unavailable", rows: [] };
    }
    days.push(day);
    if (opts.onDay) opts.onDay(day);
    if (opts.pause && i < dates.length - 1) await sleep(opts.pause);
  }
  return {
    updatedAt: opts.updatedAt || new Date().toISOString(),
    source: "nasdaq",
    timezone: "America/New_York",
    from: dates[0] || today,
    to: dates[dates.length - 1] || today,
    days: days
  };
}

async function main() {
  const output = path.resolve(arg("--output") || "earnings/data/earnings.json");
  const today = arg("--today") || etToday(new Date());
  const calendar = await buildCalendar({
    today: today,
    previous: readPrevious(output),
    pause: 200,
    onDay: function (day) {
      console.error(day.date + " " + day.status + " " + day.rows.length);
    }
  });
  const ok = calendar.days.filter(function (day) { return day.status === "ok"; }).length;
  if (!ok) {
    console.error("Nasdaq earnings calendar did not return any days");
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const tmp = output + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(calendar, null, 2) + "\n");
  fs.renameSync(tmp, output);
  const reports = calendar.days.reduce(function (sum, day) { return sum + day.rows.length; }, 0);
  console.log("Wrote " + calendar.days.length + " days, " + reports + " reports, to " + output);
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  main().catch(function (err) {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  });
}
