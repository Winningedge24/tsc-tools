#!/usr/bin/env python3
"""Build a static JSON file of currently hyped meme / retail stocks.

Buzz comes from the public ApeWisdom API (r/wallstreetbets). Prices, volume,
market cap, and short percent come from Yahoo Finance via yfinance. The script
is rules-based and is meant to run on a weekday GitHub Actions schedule.
"""

from __future__ import annotations

import argparse
import json
import os
import math
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import requests

from talk_sources import attach_talk
from board_discord import mark_stage_changes, post_board

APEWISDOM_WSB = "https://apewisdom.io/api/v1.0/filter/wallstreetbets"
APEWISDOM_ALL = "https://apewisdom.io/api/v1.0/filter/all-stocks"
USER_AGENT = "TSC-Tools-Meme-Screener/1.0 (https://winningedge24.github.io/tsc-tools/meme-screener/)"
PT = ZoneInfo("America/Los_Angeles")
ENRICH_CANDIDATES = 30
OUTPUT_LIMIT = 25
MAX_HISTORY = 40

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




STAGE_LABELS = {
    "early_buzz": "Early buzz",
    "heating_up": "Heating up",
    "peak_frenzy": "Peak frenzy",
    "cooling_off": "Cooling off",
}

HYPE_LABELS = {
    "volume_confirming": "Volume confirming the hype",
    "talk_without_volume": "Talk without volume",
    "hype_fading": "Hype fading",
    "volume_leading": "Volume leading the talk",
    "talk_while_selling": "Talk, but the price is sliding",
    "talk_building": "Talk is building",
    "steady": "Steady tape",
}


def hype_meter(score: float) -> int:
    """Map a raw score onto a stable 0–100 hype meter."""
    score = max(float(score or 0.0), 0.0)
    return int(max(0, min(100, round(100 * (1 - math.exp(-score / 8.0))))))


def momentum_stage(mentions: int, growth: float, is_new: bool, max_mentions: int) -> str:
    """Label the mention trajectory for a momentum read."""
    mentions = int(mentions or 0)
    growth = float(growth or 0.0)
    max_mentions = max(int(max_mentions or 0), 1)
    share = mentions / max_mentions
    if growth <= -0.25:
        return "cooling_off"
    loud = mentions >= 12 or share >= 0.55
    if loud and growth <= 0.35:
        return "peak_frenzy"
    if (is_new or mentions <= 6) and growth >= 0.5:
        return "early_buzz"
    if growth >= 0.3:
        return "heating_up"
    if loud:
        return "peak_frenzy"
    if growth < 0:
        return "cooling_off"
    if is_new:
        return "early_buzz"
    return "heating_up" if growth > 0 else "early_buzz"


def hype_vs_reality(growth: float, rel_volume: float | None, change_pct: float | None) -> str:
    """Compare mention growth with what the tape (price and volume) is doing."""
    growth = float(growth or 0.0)
    rising = growth >= 0.5
    fading = growth <= -0.25
    heavy = rel_volume is not None and rel_volume >= 2.0
    quiet = rel_volume is not None and rel_volume < 1.2
    if rising and heavy:
        return "volume_confirming"
    if rising and quiet:
        return "talk_without_volume"
    if fading:
        return "hype_fading"
    if heavy and growth <= 0.15:
        return "volume_leading"
    if rising and change_pct is not None and change_pct <= -3:
        return "talk_while_selling"
    if rising:
        return "talk_building"
    return "steady"


def one_liner(row: dict[str, Any]) -> str:
    """Short plain-English read, generated from rules (no model per run)."""
    mentions = int(row.get("mentions") or 0)
    growth = float(row.get("mention_growth") or 0.0)
    rvol = as_float(row.get("rel_volume"))
    change = as_float(row.get("change_pct"))
    vs = row.get("hype_vs_reality")
    is_new = bool(row.get("is_new"))
    pct = abs(growth) * 100
    mention_word = "mention" if mentions == 1 else "mentions"
    rvol_txt = f"{rvol:.1f}× average" if rvol is not None else None
    if is_new and growth >= 0.5:
        return f"New to the tape today — already {mentions} {mention_word} and rising fast."
    if vs == "volume_confirming":
        return f"Mentions are up {pct:.0f}% vs yesterday and volume is {rvol_txt} — the tape is confirming the buzz."
    if vs == "talk_without_volume":
        vol_bit = f", but volume is only {rvol_txt}" if rvol_txt else ", but volume is quiet"
        return f"Talk jumped {pct:.0f}% vs yesterday{vol_bit} — lots of chatter, not much trade."
    if vs == "hype_fading":
        return f"Mentions are down {pct:.0f}% from yesterday. The crowd is backing off."
    if vs == "volume_leading":
        return f"Volume is heavy at {rvol_txt}, but the mention count isn't keeping up yet."
    if vs == "talk_while_selling":
        ch = f"{change:.1f}%" if change is not None else "down"
        return f"Mentions are rising, but the price is {ch} — talk isn't showing up on the tape yet."
    if vs == "talk_building":
        return f"Mentions are up {pct:.0f}% vs yesterday, with {mentions} {mention_word} in the current window."
    if change is not None and abs(change) >= 3:
        direction = "up" if change > 0 else "down"
        return f"{mentions} {mention_word}, and the latest session is {direction} {abs(change):.1f}%."
    return f"{mentions} {mention_word}, roughly in line with yesterday's buzz."


def parse_ts(value: Any) -> datetime | None:
    if not value:
        return None
    text = str(value).replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=PT)
    return dt


def snapshot_date(snapshot: dict[str, Any]):
    dt = parse_ts(snapshot.get("updated_at"))
    return dt.astimezone(PT).date() if dt else None


def load_history(path: Path | None) -> list[dict[str, Any]]:
    if path is None or not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    if isinstance(data, dict):
        snaps = data.get("snapshots") or []
    elif isinstance(data, list):
        snaps = data
    else:
        return []
    return [s for s in snaps if isinstance(s, dict) and isinstance(s.get("mentions"), dict)]


def save_history(path: Path, snapshots: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"snapshots": snapshots}, indent=2) + "\n", encoding="utf-8")


def is_new_today(ticker: str, history: list[dict[str, Any]], now: datetime) -> bool:
    """True when the ticker was not on the last pre-today snapshot. First run: not new."""
    today = now.astimezone(PT).date()
    prior = [s for s in history if snapshot_date(s) is not None and snapshot_date(s) < today]
    if not prior:
        return False
    return ticker not in (prior[-1].get("mentions") or {})


def mention_series(
    ticker: str,
    history: list[dict[str, Any]],
    current_mentions: int,
    mentions_24h_ago: int | None = None,
) -> list[int]:
    series: list[int] = []
    for snap in history:
        value = (snap.get("mentions") or {}).get(ticker)
        if isinstance(value, dict):
            value = value.get("mentions")
        if value is not None:
            series.append(int(value))
    if not series and mentions_24h_ago is not None:
        series.append(int(mentions_24h_ago))
    series.append(int(current_mentions or 0))
    return series[-MAX_HISTORY:]


def append_snapshot(
    history: list[dict[str, Any]],
    when_iso: str,
    tickers: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    snap = {
        "updated_at": when_iso,
        "mentions": {
            str(r["ticker"]): {
                "mentions": int(r.get("mentions") or 0),
                "stage": r.get("stage"),
            }
            for r in tickers
        },
    }
    out = list(history)
    if out and out[-1].get("updated_at") == when_iso:
        out[-1] = snap
    else:
        out.append(snap)
    return out[-MAX_HISTORY:]


def annotate_rows(
    rows: list[dict[str, Any]],
    history: list[dict[str, Any]],
    now: datetime,
) -> list[dict[str, Any]]:
    max_mentions = max((int(r.get("mentions") or 0) for r in rows), default=1) or 1
    for row in rows:
        growth = float(row.get("mention_growth") or 0.0)
        mentions = int(row.get("mentions") or 0)
        rvol = as_float(row.get("rel_volume"))
        change = as_float(row.get("change_pct"))
        row["is_new"] = is_new_today(row["ticker"], history, now)
        row["stage"] = momentum_stage(mentions, growth, row["is_new"], max_mentions)
        row["stage_label"] = STAGE_LABELS[row["stage"]]
        row["hype_vs_reality"] = hype_vs_reality(growth, rvol, change)
        row["hype_vs_reality_label"] = HYPE_LABELS[row["hype_vs_reality"]]
        row["hype"] = hype_meter(float(row.get("score") or 0.0))
        row["mention_history"] = mention_series(row["ticker"], history, mentions, row.get("mentions_24h_ago"))
        row["blurb"] = one_liner(row)
    return rows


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


def build_payload(
    now: datetime | None = None,
    history: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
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
    annotate_rows(ranked, history or [], when)
    mark_stage_changes(ranked, history or [])
    talk_status = attach_talk(ranked, kind="stock")
    return {
        "updated_at": when.isoformat(timespec="seconds"),
        "source": source,
        "timezone": "America/Los_Angeles",
        "talk_status": talk_status,
        "tickers": ranked,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Refresh the TSC Hype Tape JSON")
    parser.add_argument(
        "--output",
        default="meme-screener/data.json",
        help="Path to write the JSON file",
    )
    parser.add_argument(
        "--history",
        default="meme-screener/history.json",
        help="Rolling mention-history file used for sparklines and 'new today' badges",
    )
    parser.add_argument("--dry-run", action="store_true", help="Print JSON to stdout and do not write files")
    parser.add_argument(
        "--post-discord",
        action="store_true",
        help="Post a compact Hype Tape print to STOCK_SCREENER_WEBHOOK_URL. Never logs the URL.",
    )
    args = parser.parse_args(argv)

    history_path = Path(args.history)
    history = load_history(history_path)
    payload = build_payload(history=history)
    new_history = append_snapshot(history, payload["updated_at"], payload["tickers"])
    text = json.dumps(payload, indent=2)
    if args.dry_run:
        print(text)
        return 0
    path = Path(args.output)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text + "\n", encoding="utf-8")
    save_history(history_path, new_history)
    print(f"Wrote {len(payload.get('tickers') or [])} tickers to {path}", file=sys.stderr)
    if args.post_discord:
        url = (os.environ.get("STOCK_SCREENER_WEBHOOK_URL") or "").strip()
        if not url:
            raise SystemExit("STOCK_SCREENER_WEBHOOK_URL is not set")
        ids = post_board(url, "hype_tape", payload)
        print(f"Posted The Hype Tape ({len(ids)} message)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
