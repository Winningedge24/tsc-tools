#!/usr/bin/env python3
"""Build a static JSON file of currently hyped meme / retail stocks.

Buzz comes from the public ApeWisdom API (r/wallstreetbets). Prices, volume,
market cap, and short percent come from Yahoo Finance via yfinance. The script
is rules-based and is meant to run on a weekday GitHub Actions schedule.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import requests

APEWISDOM_WSB = "https://apewisdom.io/api/v1.0/filter/wallstreetbets"
APEWISDOM_ALL = "https://apewisdom.io/api/v1.0/filter/all-stocks"
USER_AGENT = "TSC-Tools-Meme-Screener/1.0 (https://winningedge24.github.io/tsc-tools/meme-screener/)"
PT = ZoneInfo("America/Los_Angeles")
ENRICH_CANDIDATES = 30
OUTPUT_LIMIT = 25

# Broad index products — not useful as "meme stock" names.
INDEX_ETFS = {
    "DIA", "DOG", "DXD", "IVV", "IWB", "IWD", "IWF", "IWM", "IWV", "PSQ",
    "QLD", "QID", "QQQ", "QQQE", "QQQM", "RSP", "SDS", "SH", "SOXL", "SOXS",
    "SPX", "SPXL", "SPXS", "SPXU", "SPY", "SPYG", "SPYV", "SQQQ", "SRTY",
    "SSO", "SVIX", "TNA", "TQQQ", "TZA", "UPRO", "URTY", "UWM", "UVIX",
    "UVXY", "VIX", "VOO", "VOOG", "VOOV", "VTI", "VTV", "VUG", "VXX",
}

# Words and jargon ApeWisdom often treats as tickers, plus names that are not
# publicly traded. Real companies with these tickers are left out on purpose.
FALSE_POSITIVES = {
    "A", "AI", "ALL", "AM", "AN", "AND", "ANY", "ARE", "AT", "ATH", "ATL",
    "BAG", "BE", "CAN", "CEO", "CFO", "CPI", "DD", "DTE", "EOD", "EOW",
    "EPS", "ETF", "EU", "FA", "FOMO", "FOMC", "FOR", "GDP", "GO", "HODL",
    "I", "IMO", "IN", "IPO", "IS", "IT", "ITM", "LINK", "LOL", "ME", "MY",
    "NO", "NOT", "NOW", "OF", "OK", "OMG", "ON", "OR", "OTC", "OTM", "OUT",
    "PDT", "RH", "RIP", "SO", "SPCX", "TA", "THE", "TO", "TV", "UP", "US",
    "USA", "USD", "WAS", "WE", "WSB", "YES", "YOU", "YOLO",
}

DENYLIST = INDEX_ETFS | FALSE_POSITIVES


def as_int(value: Any, default: int | None = 0) -> int | None:
    """Coerce ApeWisdom ints/strings to int. Missing or invalid → default."""
    if value is None or value == "":
        return default
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def as_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(n) or math.isinf(n):
        return None
    return n


def is_valid_ticker(ticker: str) -> bool:
    if not ticker or len(ticker) > 5:
        return False
    return ticker.isalpha()


def mention_growth(mentions: int, mentions_24h_ago: int | None) -> float:
    """Fractional change vs 24 hours ago. A new name (no prior count) uses 0 as the base."""
    mentions = max(int(mentions or 0), 0)
    if mentions_24h_ago is None or mentions_24h_ago <= 0:
        return float(mentions)
    return (mentions - mentions_24h_ago) / mentions_24h_ago


def compute_score(mentions: int, growth: float, rel_volume: float | None) -> float:
    """Higher is hotter. Combines mention count, 24h growth, and relative volume."""
    buzz = math.log1p(max(int(mentions or 0), 0))
    growth_clamped = max(min(float(growth), 10.0), -1.0)
    if rel_volume is None or rel_volume < 0:
        rvol_term = 0.0
    else:
        rvol_term = math.log1p(min(rel_volume, 8.0))
    # Mentions are the base; rising mentions and unusual volume boost the rank.
    score = (
        2.0 * buzz
        + 2.5 * max(growth_clamped, 0.0)
        + 0.4 * growth_clamped
        + 1.5 * rvol_term
    )
    return round(score, 4)


def compute_flags(mentions: int, growth: float, rel_volume: float | None) -> list[str]:
    flags: list[str] = []
    if (growth >= 0.5 and mentions >= 4) or (growth >= 2.0 and mentions >= 3):
        flags.append("surging")
    if rel_volume is not None and rel_volume >= 2.0:
        flags.append("unusual_volume")
    return flags


def parse_apewisdom(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Parse one ApeWisdom list endpoint into normalized rows, dropping denylisted tickers."""
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in payload.get("results") or []:
        if not isinstance(item, dict):
            continue
        ticker = str(item.get("ticker") or "").strip().upper()
        if not is_valid_ticker(ticker) or ticker in DENYLIST or ticker in seen:
            continue
        seen.add(ticker)
        mentions = as_int(item.get("mentions"), 0) or 0
        mentions_24h = as_int(item.get("mentions_24h_ago"), None)
        growth = mention_growth(mentions, mentions_24h)
        rows.append({
            "ticker": ticker,
            "name": str(item.get("name") or ticker).strip(),
            "mentions": mentions,
            "mentions_24h_ago": mentions_24h,
            "mention_growth": round(growth, 4),
            "upvotes": as_int(item.get("upvotes"), 0) or 0,
            "wsb_rank": as_int(item.get("rank"), None),
            "rank_24h_ago": as_int(item.get("rank_24h_ago"), None),
        })
    return rows


def fetch_apewisdom(url: str, timeout: int = 20) -> dict[str, Any]:
    r = requests.get(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}, timeout=timeout)
    r.raise_for_status()
    data = r.json()
    if not isinstance(data, dict):
        raise ValueError(f"Unexpected ApeWisdom response from {url}")
    return data


def load_buzz(timeout: int = 20) -> tuple[list[dict[str, Any]], str]:
    """Prefer r/wallstreetbets. If that call fails, fall back to all-stocks."""
    errors: list[str] = []
    for url, label in ((APEWISDOM_WSB, "ApeWisdom r/wallstreetbets"), (APEWISDOM_ALL, "ApeWisdom all-stocks")):
        try:
            payload = fetch_apewisdom(url, timeout=timeout)
            rows = parse_apewisdom(payload)
            if rows:
                return rows, label
            errors.append(f"{label}: no usable tickers")
        except Exception as exc:  # noqa: BLE001 — keep going and try the fallback
            errors.append(f"{label}: {exc}")
    raise RuntimeError("Could not load buzz data (" + "; ".join(errors) + ")")


def _frame_for_ticker(data: Any, ticker: str) -> Any | None:
    import pandas as pd

    if data is None or getattr(data, "empty", True):
        return None
    cols = data.columns
    if isinstance(cols, pd.MultiIndex):
        level0 = set(cols.get_level_values(0))
        if ticker in level0:
            frame = data[ticker]
        elif ticker in set(cols.get_level_values(-1)):
            frame = data.xs(ticker, axis=1, level=-1)
        else:
            return None
    else:
        frame = data
    if frame is None or getattr(frame, "empty", True):
        return None
    return frame


def session_stats(frame: Any) -> dict[str, Any]:
    """Latest session price, percent change, volume, 20-day average volume, relative volume."""
    out: dict[str, Any] = {
        "price": None,
        "change_pct": None,
        "volume": None,
        "avg_volume_20d": None,
        "rel_volume": None,
    }
    if frame is None or "Close" not in frame.columns:
        return out
    close = frame["Close"].dropna()
    if close.empty:
        return out
    last = as_float(close.iloc[-1])
    out["price"] = None if last is None else round(last, 4)
    if len(close) >= 2:
        prev = as_float(close.iloc[-2])
        if last is not None and prev not in (None, 0):
            out["change_pct"] = round((last - prev) / prev * 100.0, 2)

    if "Volume" not in frame.columns:
        return out
    vol = frame["Volume"].dropna()
    if vol.empty:
        return out
    today = as_float(vol.iloc[-1])
    if today is not None:
        out["volume"] = int(today)
    prior = vol.iloc[:-1]
    window = prior.tail(20)
    avg = as_float(window.mean()) if len(window) else None
    if avg is not None and avg > 0:
        out["avg_volume_20d"] = int(avg)
        if today is not None:
            out["rel_volume"] = round(today / avg, 2)
    return out


def _short_percent(info: dict[str, Any] | None) -> float | None:
    """Return short percent of float on a 0–100 scale (e.g. 8.83)."""
    if not info:
        return None
    raw = as_float(info.get("shortPercentOfFloat"))
    if raw is None:
        return None
    # Yahoo usually sends a fraction (0.0883). Values already in percent stay as-is.
    if raw <= 1.5:
        raw *= 100.0
    return round(raw, 2)


def _enrich_one(ticker: str) -> dict[str, Any]:
    import yfinance as yf

    out: dict[str, Any] = {"market_cap": None, "short_percent_of_float": None}
    try:
        t = yf.Ticker(ticker)
        try:
            cap = as_float(t.fast_info.get("marketCap"))
            if cap is not None and cap > 0:
                out["market_cap"] = int(cap)
        except Exception:
            pass
        try:
            info = t.get_info()
        except Exception:
            info = {}
        if out["market_cap"] is None and info:
            cap = as_float(info.get("marketCap"))
            if cap is not None and cap > 0:
                out["market_cap"] = int(cap)
        out["short_percent_of_float"] = _short_percent(info if isinstance(info, dict) else None)
    except Exception:
        pass
    return out


def enrich_tickers(tickers: list[str]) -> dict[str, dict[str, Any]]:
    """Add price, volume, market cap, and short % for each ticker. Failures stay empty."""
    import yfinance as yf

    result = {
        t: {
            "price": None,
            "change_pct": None,
            "volume": None,
            "avg_volume_20d": None,
            "rel_volume": None,
            "market_cap": None,
            "short_percent_of_float": None,
        }
        for t in tickers
    }
    if not tickers:
        return result

    try:
        data = yf.download(
            tickers=tickers,
            period="1mo",
            interval="1d",
            auto_adjust=False,
            threads=True,
            progress=False,
            group_by="ticker",
        )
        for t in tickers:
            try:
                result[t].update(session_stats(_frame_for_ticker(data, t)))
            except Exception:
                continue
    except Exception as exc:
        print(f"yfinance download failed: {exc}", file=sys.stderr)

    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = {pool.submit(_enrich_one, t): t for t in tickers}
        for fut in as_completed(futs):
            t = futs[fut]
            try:
                extra = fut.result(timeout=20)
            except Exception:
                continue
            result[t]["market_cap"] = extra.get("market_cap")
            result[t]["short_percent_of_float"] = extra.get("short_percent_of_float")
    return result


def rank_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    for row in rows:
        growth = float(row.get("mention_growth") or 0.0)
        rvol = row.get("rel_volume")
        rvol_f = as_float(rvol)
        row["score"] = compute_score(int(row.get("mentions") or 0), growth, rvol_f)
        row["flags"] = compute_flags(int(row.get("mentions") or 0), growth, rvol_f)
    rows.sort(key=lambda r: (-float(r["score"]), -int(r.get("mentions") or 0), r["ticker"]))
    for i, row in enumerate(rows, start=1):
        row["rank"] = i
    return rows


def build_payload(now: datetime | None = None) -> dict[str, Any]:
    buzz, source = load_buzz()
    buzz.sort(key=lambda r: (-int(r.get("mentions") or 0), r["ticker"]))
    candidates = buzz[:ENRICH_CANDIDATES]
    extras = enrich_tickers([r["ticker"] for r in candidates])
    merged = []
    for row in candidates:
        item = dict(row)
        item.update(extras.get(row["ticker"], {}))
        merged.append(item)
    ranked = rank_rows(merged)[:OUTPUT_LIMIT]
    when = now or datetime.now(PT)
    if when.tzinfo is None:
        when = when.replace(tzinfo=PT)
    else:
        when = when.astimezone(PT)
    return {
        "updated_at": when.isoformat(timespec="seconds"),
        "source": source,
        "timezone": "America/Los_Angeles",
        "tickers": ranked,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Refresh the TSC meme stock screener JSON")
    parser.add_argument(
        "--output",
        default="meme-screener/data.json",
        help="Path to write the JSON file",
    )
    parser.add_argument("--dry-run", action="store_true", help="Print JSON to stdout and do not write a file")
    args = parser.parse_args(argv)

    payload = build_payload()
    text = json.dumps(payload, indent=2)
    if args.dry_run:
        print(text)
        return 0
    path = Path(args.output)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text + "\n", encoding="utf-8")
    print(f"Wrote {len(payload.get('tickers') or [])} tickers to {path}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
