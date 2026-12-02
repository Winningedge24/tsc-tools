#!/usr/bin/env python3
"""Build a static JSON file of currently hyped crypto meme coins.

The Meme Pit is rules-based and is meant to run on a low-frequency GitHub
Actions schedule. Buzz and market data come from free public APIs:

- CoinGecko meme-token markets and search/trending
- DexScreener token boosts plus pooled pair stats (liquidity, volume, txns)
- ApeWisdom all-crypto mentions, when the ticker matches a coin on the board
"""

from __future__ import annotations

import argparse
import json
import os
import math
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import requests

from talk_sources import attach_talk
from board_discord import mark_stage_changes, post_board

PT = ZoneInfo("America/Los_Angeles")
USER_AGENT = "TSC-Tools-Meme-Pit/1.0 (https://winningedge24.github.io/tsc-tools/meme-coins/)"
CG_MARKETS = "https://api.coingecko.com/api/v3/coins/markets"
CG_TRENDING = "https://api.coingecko.com/api/v3/search/trending"
APEWISDOM_CRYPTO = "https://apewisdom.io/api/v1.0/filter/all-crypto"
DEX_BOOSTS_TOP = "https://api.dexscreener.com/token-boosts/top/v1"
DEX_TOKENS_V1 = "https://api.dexscreener.com/tokens/v1/{chain}/{addresses}"
# One free call. Includes each coin's platform contract addresses. No API key.
CG_PLATFORM_LIST = "https://api.coingecko.com/api/v3/coins/list?include_platform=true"

# Display names for chain ids we actually see. Unknown ids are title-cased
# from the id itself so a new chain still shows up without a made-up address.
CHAIN_LABELS = {
    "solana": "Solana",
    "ethereum": "Ethereum",
    "eth": "Ethereum",
    "base": "Base",
    "bsc": "BNB",
    "binance-smart-chain": "BNB",
    "bnb": "BNB",
    "arbitrum": "Arbitrum",
    "arbitrum-one": "Arbitrum",
    "polygon": "Polygon",
    "polygon-pos": "Polygon",
    "avalanche": "Avalanche",
    "avax": "Avalanche",
    "optimism": "Optimism",
    "optimistic-ethereum": "Optimism",
    "sui": "Sui",
    "ton": "TON",
    "the-open-network": "TON",
    "tron": "Tron",
    "elysium": "Elysium",
    "aptos": "Aptos",
    "abstract": "Abstract",
    "unichain": "Unichain",
    "hyperevm": "HyperEVM",
    "hyperliquid": "Hyperliquid",
    "robinhood": "Robinhood",
    "neon-evm": "Neon",
    "blast": "Blast",
    "mantle": "Mantle",
    "scroll": "Scroll",
    "linea": "Linea",
    "fantom": "Fantom",
    "cronos": "Cronos",
}

_EVM_RE = re.compile(r"^0x[0-9a-fA-F]{40}$")
_LONGHEX_RE = re.compile(r"^0x[0-9a-fA-F]{64}$")
_BASE58_RE = re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")
_TRON_RE = re.compile(r"^T[1-9A-HJ-NP-Za-km-z]{33}$")
_CMC_RE = re.compile(
    r"https?://(?:www\.)?coinmarketcap\.com/currencies/([a-z0-9-]+)/?",
    re.IGNORECASE,
)

OUTPUT_LIMIT = 25
CG_PER_PAGE = 40
MAX_HISTORY = 48
MAX_DEX_TOKENS = 24
MIN_DEX_LIQUIDITY = 10_000
MIN_DEX_VOLUME = 10_000

# Dex tickers that squat on major assets should not enter the pit or inherit
# Reddit mention counts meant for the real coin.
MAJOR_TICKERS = {
    "BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "DOT", "AVAX", "MATIC", "POL",
    "SUI", "TON", "TRX", "LTC", "BCH", "UNI", "LINK", "HYPE", "USDT", "USDC",
    "DAI", "WETH", "WBTC", "STETH", "TRX", "ATOM", "NEAR", "APT", "FIL",
}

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
    "thin_tape": "The move is running on thin liquidity",
    "steady": "Steady tape",
}


def as_int(value: Any, default: int | None = 0) -> int | None:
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


def turnover(volume: float | None, market_cap: float | None) -> float | None:
    if volume is None or market_cap is None or market_cap <= 0:
        return None
    return round(volume / market_cap, 4)


def mention_growth(mentions: int, mentions_24h_ago: int | None) -> float:
    mentions = max(int(mentions or 0), 0)
    if mentions_24h_ago is None or mentions_24h_ago <= 0:
        return float(mentions)
    return (mentions - mentions_24h_ago) / mentions_24h_ago


def volume_change(volume: float | None, volume_ago: float | None) -> float | None:
    if volume is None or volume_ago is None or volume_ago <= 0:
        return None
    return (volume - volume_ago) / volume_ago


def hype_meter(score: float) -> int:
    score = max(float(score or 0.0), 0.0)
    return int(max(0, min(100, round(100 * (1 - math.exp(-score / 9.0))))))


def compute_score(
    volume: float | None,
    turnover_ratio: float | None,
    change_24h: float | None,
    change_1h: float | None,
    trending_rank: int | None,
    mentions: int,
    growth: float,
    boosts: int | None,
    vol_change: float | None,
) -> float:
    """Higher is hotter. Combines tape (volume, turnover, price) and talk (trend, mentions, boosts)."""
    vol_term = math.log1p(max(volume or 0.0, 0.0) / 1_000_000.0)
    turn = 0.0 if turnover_ratio is None else math.log1p(min(max(turnover_ratio, 0.0), 20.0))
    chg24 = 0.0 if change_24h is None else max(min(change_24h, 300.0), -50.0) / 40.0
    chg1h = 0.0 if change_1h is None else max(min(change_1h, 80.0), -30.0) / 25.0
    trend = 0.0 if not trending_rank else max(0.0, 16.0 - trending_rank) / 5.0
    mention_term = math.log1p(max(mentions, 0)) + 1.6 * max(growth, 0.0)
    boost_term = math.log1p(max(boosts or 0, 0) / 20.0)
    vchg = 0.0 if vol_change is None else max(min(vol_change, 4.0), -1.0)
    score = (
        2.1 * vol_term
        + 2.0 * turn
        + 1.6 * max(chg24, 0.0)
        + 0.35 * chg24
        + 0.8 * max(chg1h, 0.0)
        + 1.8 * trend
        + 1.2 * mention_term
        + 1.1 * boost_term
        + 0.9 * max(vchg, 0.0)
    )
    return round(score, 4)


def momentum_stage(
    change_24h: float | None,
    change_1h: float | None,
    turnover_ratio: float | None,
    is_new: bool,
    market_cap: float | None,
    growth: float,
) -> str:
    chg24 = float(change_24h or 0.0)
    chg1h = float(change_1h or 0.0)
    turn = float(turnover_ratio or 0.0)
    if chg24 <= -20 or (chg24 <= -8 and chg1h <= -3):
        return "cooling_off"
    if chg24 >= 80 or (turn >= 2.5 and chg24 >= 30):
        return "peak_frenzy"
    if (is_new or (market_cap is not None and market_cap < 5_000_000)) and chg24 >= 15:
        return "early_buzz"
    if is_new and (chg24 >= 5 or growth >= 0.5):
        return "early_buzz"
    if chg24 >= 10 or chg1h >= 5 or growth >= 0.5 or turn >= 0.8:
        return "heating_up"
    if chg24 < 0 and chg1h <= 0:
        return "cooling_off"
    if abs(chg24) < 8 and chg1h < 3 and growth < 0.3:
        return "cooling_off"
    return "heating_up"


def hype_vs_reality(
    trending_rank: int | None,
    growth: float,
    boosts: int | None,
    turnover_ratio: float | None,
    vol_change: float | None,
    change_24h: float | None,
    liquidity: float | None,
) -> str:
    rising_talk = bool(trending_rank) or growth >= 0.5 or (boosts is not None and boosts >= 50)
    heavy_tape = (turnover_ratio is not None and turnover_ratio >= 0.4) or (
        vol_change is not None and vol_change >= 0.5
    )
    quiet_tape = turnover_ratio is not None and turnover_ratio < 0.08
    fading = change_24h is not None and change_24h <= -15
    pumping = change_24h is not None and change_24h >= 30
    thin = liquidity is not None and liquidity < 150_000
    if pumping and thin:
        return "thin_tape"
    if rising_talk and heavy_tape:
        return "volume_confirming"
    if rising_talk and quiet_tape:
        return "talk_without_volume"
    if fading and (vol_change is None or vol_change <= 0):
        return "hype_fading"
    if heavy_tape and not rising_talk:
        return "volume_leading"
    if rising_talk and fading:
        return "talk_while_selling"
    if rising_talk:
        return "talk_building"
    if fading:
        return "hype_fading"
    return "steady"


def risk_flags(
    market_cap: float | None,
    liquidity: float | None,
    change_24h: float | None,
) -> list[dict[str, str]]:
    flags: list[dict[str, str]] = []
    if market_cap is not None and market_cap < 1_000_000:
        flags.append({
            "id": "tiny_cap",
            "label": "Tiny market cap — moves can be violent and easy to fake.",
        })
    elif market_cap is not None and market_cap < 5_000_000:
        flags.append({
            "id": "small_cap",
            "label": "Small market cap — swings can get wild.",
        })
    if liquidity is not None and liquidity < 50_000:
        flags.append({
            "id": "thin_liquidity",
            "label": "Thin liquidity — orders can slip hard.",
        })
    elif liquidity is not None and liquidity < 150_000:
        flags.append({
            "id": "low_liquidity",
            "label": "Low liquidity — size will move the price.",
        })
    if change_24h is not None and change_24h >= 100:
        flags.append({
            "id": "extreme_pump",
            "label": "Extreme 24h pump — late, crowded, and fragile.",
        })
    elif change_24h is not None and change_24h >= 50:
        flags.append({
            "id": "hot_pump",
            "label": "Sharp 24h pump — the easy part may already be done.",
        })
    return flags


def one_liner(row: dict[str, Any]) -> str:
    symbol = str(row.get("symbol") or "").upper()
    chg24 = as_float(row.get("change_24h"))
    chg1h = as_float(row.get("change_1h"))
    turn = as_float(row.get("turnover"))
    vs = row.get("hype_vs_reality")
    is_new = bool(row.get("is_new"))
    risks = {f["id"] for f in (row.get("risk_flags") or [])}
    turn_txt = f"{turn:.1f}× market cap in 24h volume" if turn is not None else None
    chg_txt = f"{chg24:+.0f}%" if chg24 is not None else None

    if "extreme_pump" in risks:
        extra = f", with {turn_txt}" if turn_txt else ""
        return f"{symbol} is up {chg_txt or 'sharply'} in 24 hours{extra} — an extreme pump that can unwind just as fast."
    if is_new and (chg24 or 0) >= 15:
        return f"New to the pit today, and already {chg_txt or 'moving'} on the 24h tape."
    if vs == "volume_confirming":
        return f"Talk and the tape are lining up{(' — ' + turn_txt) if turn_txt else ''}."
    if vs == "talk_without_volume":
        return f"{symbol} is getting attention, but 24h turnover is still light — more chatter than trade."
    if vs == "thin_tape":
        return f"{symbol} is running {chg_txt or 'higher'}, but liquidity is thin, so fills can slip."
    if vs == "hype_fading":
        return f"The 24h tape is {chg_txt or 'soft'} and the crowd is backing off."
    if vs == "volume_leading":
        bit = f" at {turn_txt}" if turn_txt else ""
        return f"Volume is heavy{bit}, ahead of the social buzz."
    if vs == "talk_while_selling":
        return f"People are still talking about {symbol}, but the price is {chg_txt or 'sliding'}."
    if vs == "talk_building":
        return f"{symbol} is picking up mentions or trending attention, with the tape still catching up."
    if chg1h is not None and abs(chg1h) >= 8:
        return f"Last hour is {chg1h:+.1f}% — short-term heat is {'building' if chg1h > 0 else 'fading'}."
    if chg24 is not None and abs(chg24) >= 8:
        return f"{symbol} is {chg_txt} over 24 hours, with no burst beyond that on this print."
    return f"{symbol} is a quieter print — no strong momentum burst right now."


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
    return [s for s in snaps if isinstance(s, dict) and isinstance(s.get("coins"), dict)]


def save_history(path: Path, snapshots: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"snapshots": snapshots}, indent=2) + "\n", encoding="utf-8")


def is_new_today(coin_id: str, history: list[dict[str, Any]], now: datetime) -> bool:
    today = now.astimezone(PT).date()
    prior = [s for s in history if snapshot_date(s) is not None and snapshot_date(s) < today]
    if not prior:
        return False
    return coin_id not in (prior[-1].get("coins") or {})


def _history_point(snapshot: dict[str, Any], coin_id: str, field: str) -> float | None:
    item = (snapshot.get("coins") or {}).get(coin_id)
    if isinstance(item, dict):
        return as_float(item.get(field))
    if field == "price":
        return as_float(item)
    return None


def price_series(coin_id: str, history: list[dict[str, Any]], current_price: float | None) -> list[float]:
    series: list[float] = []
    for snap in history:
        value = _history_point(snap, coin_id, "price")
        if value is not None:
            series.append(round(value, 10))
    if current_price is not None:
        series.append(round(current_price, 10))
    return series[-MAX_HISTORY:]


def volume_ago_near_24h(coin_id: str, history: list[dict[str, Any]], now: datetime) -> float | None:
    """Use the snapshot closest to 24 hours ago (and at least 18 hours old)."""
    target_age = 24 * 3600
    best: tuple[float, float] | None = None
    for snap in history:
        dt = parse_ts(snap.get("updated_at"))
        if dt is None:
            continue
        age = (now - dt.astimezone(PT)).total_seconds()
        if age < 18 * 3600:
            continue
        vol = _history_point(snap, coin_id, "volume")
        if vol is None:
            continue
        gap = abs(age - target_age)
        if best is None or gap < best[0]:
            best = (gap, vol)
    return None if best is None else best[1]


def append_snapshot(
    history: list[dict[str, Any]],
    when_iso: str,
    coins: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    snap = {
        "updated_at": when_iso,
        "coins": {
            str(r["id"]): {
                "price": r.get("price"),
                "volume": r.get("volume_24h"),
                "symbol": r.get("symbol"),
                "stage": r.get("stage"),
            }
            for r in coins
        },
    }
    out = list(history)
    if out and out[-1].get("updated_at") == when_iso:
        out[-1] = snap
    else:
        out.append(snap)
    return out[-MAX_HISTORY:]


def looks_like_address(value: Any) -> bool:
    """True for address shapes we will store. Anything else is dropped, not invented."""
    if not isinstance(value, str):
        return False
    addr = value.strip()
    if not addr or any(ch.isspace() for ch in addr):
        return False
    return bool(
        _EVM_RE.match(addr)
        or _LONGHEX_RE.match(addr)
        or _BASE58_RE.match(addr)
        or _TRON_RE.match(addr)
    )


def chain_label(chain_id: Any) -> str | None:
    if chain_id is None:
        return None
    key = str(chain_id).strip().lower()
    if not key:
        return None
    if key in CHAIN_LABELS:
        return CHAIN_LABELS[key]
    parts = [part for part in key.replace("_", "-").split("-") if part]
    if not parts:
        return None
    return " ".join(part.capitalize() for part in parts)


def extract_cmc_url(*nodes: Any) -> str | None:
    """Return a CoinMarketCap currency URL only when one is already in the payload.

    A ticker or CoinGecko id is not a CMC slug, so those are ignored.
    """
    found: list[str] = []

    def walk(node: Any) -> None:
        if isinstance(node, str):
            match = _CMC_RE.search(node.strip())
            if match:
                found.append(f"https://coinmarketcap.com/currencies/{match.group(1).lower()}/")
        elif isinstance(node, dict):
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    for node in nodes:
        walk(node)
    return found[0] if found else None


def _platform_entries(platforms: Any, detail_platforms: Any) -> list[tuple[str, str]] | None:
    """Ordered (platform id, address) pairs. None when the payload has no platform field."""
    if isinstance(detail_platforms, dict) and detail_platforms:
        entries: list[tuple[str, str]] = []
        for pid, info in detail_platforms.items():
            if isinstance(info, dict):
                addr = str(info.get("contract_address") or "").strip()
            else:
                addr = str(info or "").strip()
            entries.append((str(pid or "").strip().lower(), addr))
        return entries
    if isinstance(platforms, dict):
        return [
            (str(pid or "").strip().lower(), str(addr or "").strip())
            for pid, addr in platforms.items()
        ]
    if platforms is None and detail_platforms is None:
        return None
    return []


def choose_primary_contract(
    platforms: Any = None,
    detail_platforms: Any = None,
    asset_platform_id: Any = None,
) -> dict[str, Any] | None:
    """Pick the primary token contract, or a Native marker when there is none.

    CoinGecko lists the primary platform first. When ``asset_platform_id`` is
    present it wins, and a different chain is not substituted for it. An
    address that does not look real is omitted rather than replaced.
    """
    entries = _platform_entries(platforms, detail_platforms)
    if entries is None:
        return None
    usable = [(pid, addr) for pid, addr in entries if pid and addr]
    if not usable:
        return {
            "chain": "Native",
            "chain_id": None,
            "contract_address": None,
            "native": True,
        }
    preferred = str(asset_platform_id or "").strip().lower()
    chosen: tuple[str, str] | None = None
    if preferred:
        for pid, addr in usable:
            if pid == preferred:
                chosen = (pid, addr)
                break
        if chosen is None:
            return None
    else:
        chosen = usable[0]
    pid, addr = chosen
    if not looks_like_address(addr):
        return None
    return {
        "chain": chain_label(pid),
        "chain_id": pid,
        "contract_address": addr,
        "native": False,
    }


def parse_coingecko_platform_list(
    payload: Any,
    only_ids: set[str] | None = None,
) -> dict[str, dict[str, Any]]:
    """Map CoinGecko id → primary contract (or Native) from /coins/list or /coins/{id}."""
    out: dict[str, dict[str, Any]] = {}
    items = payload if isinstance(payload, list) else [payload] if isinstance(payload, dict) else []
    for item in items:
        if not isinstance(item, dict):
            continue
        cg_id = str(item.get("id") or "").strip()
        if not cg_id:
            continue
        if only_ids is not None and cg_id not in only_ids:
            continue
        if "platforms" not in item and "detail_platforms" not in item:
            continue
        chosen = choose_primary_contract(
            platforms=item.get("platforms"),
            detail_platforms=item.get("detail_platforms"),
            asset_platform_id=item.get("asset_platform_id"),
        )
        if not chosen:
            continue
        cmc = extract_cmc_url(item.get("links"))
        if cmc:
            chosen = dict(chosen)
            chosen["cmc_url"] = cmc
        out[cg_id] = chosen
    return out


def attach_platform_contracts(rows: list[dict[str, Any]], index: dict[str, dict[str, Any]]) -> None:
    """Copy primary contracts onto CoinGecko rows. Missing ids are left blank."""
    for row in rows:
        cg_id = str(row.get("coingecko_id") or "").strip()
        if not cg_id:
            continue
        row.setdefault("contract_address", None)
        row.setdefault("chain", None)
        info = index.get(cg_id)
        if not info:
            continue
        if info.get("native"):
            row["native"] = True
            row["contract_address"] = None
            row["chain"] = "Native"
        else:
            row.pop("native", None)
            row["contract_address"] = info.get("contract_address")
            row["chain"] = info.get("chain")
        if info.get("cmc_url"):
            row["cmc_url"] = info["cmc_url"]


def parse_coingecko_markets(payload: Any) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    if not isinstance(payload, list):
        return rows
    seen: set[str] = set()
    for item in payload:
        if not isinstance(item, dict):
            continue
        cg_id = str(item.get("id") or "").strip()
        symbol = str(item.get("symbol") or "").strip().upper()
        price = as_float(item.get("current_price"))
        if not cg_id or not symbol or price is None or cg_id in seen:
            continue
        seen.add(cg_id)
        volume = as_float(item.get("total_volume"))
        cap = as_float(item.get("market_cap"))
        rows.append({
            "id": f"cg:{cg_id}",
            "coingecko_id": cg_id,
            "symbol": symbol,
            "name": str(item.get("name") or symbol).strip(),
            "price": price,
            "change_1h": as_float(item.get("price_change_percentage_1h_in_currency")),
            "change_24h": as_float(item.get("price_change_percentage_24h_in_currency") or item.get("price_change_percentage_24h")),
            "change_7d": as_float(item.get("price_change_percentage_7d_in_currency")),
            "volume_24h": volume,
            "market_cap": int(cap) if cap is not None and cap > 0 else None,
            "turnover": turnover(volume, cap),
            "chain": None,
            "contract_address": None,
            "url": f"https://www.coingecko.com/en/coins/{cg_id}",
            "source": "coingecko",
        })
    return rows


def parse_coingecko_trending(payload: Any) -> dict[str, int]:
    """Map CoinGecko id -> 1-based trending rank."""
    ranks: dict[str, int] = {}
    coins = payload.get("coins") if isinstance(payload, dict) else None
    if not isinstance(coins, list):
        return ranks
    for item in coins:
        if not isinstance(item, dict):
            continue
        inner = item.get("item") or item
        if not isinstance(inner, dict):
            continue
        cg_id = str(inner.get("id") or "").strip()
        if not cg_id:
            continue
        score = as_int(inner.get("score"), 0) or 0
        ranks[cg_id] = score + 1
    return ranks


def parse_apewisdom_crypto(payload: Any) -> dict[str, dict[str, Any]]:
    """Map ticker (PEPE, DOGE, …) to mention stats. Strips the .X suffix."""
    out: dict[str, dict[str, Any]] = {}
    results = payload.get("results") if isinstance(payload, dict) else None
    if not isinstance(results, list):
        return out
    for item in results:
        if not isinstance(item, dict):
            continue
        raw = str(item.get("ticker") or "").strip().upper()
        if raw.endswith(".X"):
            raw = raw[:-2]
        if not raw or not raw.isalpha() or len(raw) > 10 or raw in out:
            continue
        mentions = as_int(item.get("mentions"), 0) or 0
        mentions_24h = as_int(item.get("mentions_24h_ago"), None)
        out[raw] = {
            "mentions": mentions,
            "mentions_24h_ago": mentions_24h,
            "mention_growth": round(mention_growth(mentions, mentions_24h), 4),
        }
    return out


def parse_dex_boosts(payload: Any) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    if not isinstance(payload, list):
        return rows
    seen: set[tuple[str, str]] = set()
    for item in payload:
        if not isinstance(item, dict):
            continue
        chain = str(item.get("chainId") or "").strip()
        addr = str(item.get("tokenAddress") or "").strip()
        if not chain or not addr or (chain, addr.lower()) in seen:
            continue
        seen.add((chain, addr.lower()))
        rows.append({
            "chain": chain,
            "address": addr,
            "boosts": as_int(item.get("totalAmount") or item.get("amount"), 0) or 0,
            "url": item.get("url"),
        })
    return rows


def _best_dex_pair(payload: Any) -> dict[str, Any] | None:
    pairs = payload if isinstance(payload, list) else (payload.get("pairs") if isinstance(payload, dict) else None)
    if not isinstance(pairs, list) or not pairs:
        return None
    def key(p: Any) -> float:
        if not isinstance(p, dict):
            return -1.0
        liq = as_float((p.get("liquidity") or {}).get("usd")) or 0.0
        vol = as_float((p.get("volume") or {}).get("h24")) or 0.0
        return liq + vol / 10.0
    best = max(pairs, key=key)
    return best if isinstance(best, dict) else None


def parse_dex_pair(pair: dict[str, Any], boosts: int | None = None) -> dict[str, Any] | None:
    base = pair.get("baseToken") or {}
    if not isinstance(base, dict):
        return None
    symbol = str(base.get("symbol") or "").strip().upper()
    address = str(base.get("address") or "").strip()
    chain = str(pair.get("chainId") or "").strip()
    price = as_float(pair.get("priceUsd") or pair.get("priceNative"))
    if not symbol or not address or not chain or price is None:
        return None
    volume = as_float((pair.get("volume") or {}).get("h24"))
    cap = as_float(pair.get("marketCap") or pair.get("fdv"))
    liq = as_float((pair.get("liquidity") or {}).get("usd"))
    chg = pair.get("priceChange") or {}
    txns = (pair.get("txns") or {}).get("h24") or {}
    buys = as_int(txns.get("buys"), 0) or 0
    sells = as_int(txns.get("sells"), 0) or 0
    boost_count = boosts
    if boost_count is None:
        boost_count = as_int((pair.get("boosts") or {}).get("active"), 0)
    info = pair.get("info") if isinstance(pair.get("info"), dict) else {}
    contract = address if looks_like_address(address) else None
    row = {
        "id": f"dex:{chain}:{address}",
        "symbol": symbol,
        "name": str(base.get("name") or symbol).strip(),
        "price": price,
        "change_1h": as_float(chg.get("h1")),
        "change_24h": as_float(chg.get("h24")),
        "change_7d": None,
        "volume_24h": volume,
        "market_cap": int(cap) if cap is not None and cap > 0 else None,
        "turnover": turnover(volume, cap),
        "liquidity_usd": liq,
        "txns_24h": buys + sells if (buys or sells) else None,
        "boosts": boost_count or 0,
        "chain": chain_label(chain),
        "contract_address": contract,
        "url": pair.get("url") or f"https://dexscreener.com/{chain}/{address}",
        "source": "dexscreener",
    }
    cmc = extract_cmc_url(info.get("websites"), info.get("socials"))
    if cmc:
        row["cmc_url"] = cmc
    return row


def keep_dex_row(row: dict[str, Any]) -> bool:
    if (row.get("symbol") or "").upper() in MAJOR_TICKERS:
        return False
    liq = row.get("liquidity_usd") or 0
    vol = row.get("volume_24h") or 0
    return liq >= MIN_DEX_LIQUIDITY and vol >= MIN_DEX_VOLUME


def http_get(url: str, timeout: int = 20, retries: int = 1) -> Any:
    last_exc: Exception | None = None
    for attempt in range(retries + 1):
        try:
            r = requests.get(
                url,
                headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
                timeout=timeout,
            )
            if r.status_code == 429 and attempt < retries:
                time.sleep(2.0)
                continue
            r.raise_for_status()
            return r.json()
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            if attempt < retries:
                time.sleep(1.5)
                continue
            raise
    raise RuntimeError(str(last_exc))


def fetch_dex_pairs(boosts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    from collections import defaultdict

    by_chain: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in boosts[:MAX_DEX_TOKENS]:
        by_chain[item["chain"]].append(item)
    boost_map = {(b["chain"], b["address"].lower()): b["boosts"] for b in boosts}
    rows: list[dict[str, Any]] = []
    for chain, items in by_chain.items():
        # One request per chain, addresses batched.
        addrs = [i["address"] for i in items[:20]]
        if not addrs:
            continue
        url = DEX_TOKENS_V1.format(chain=chain, addresses=",".join(addrs))
        try:
            payload = http_get(url, timeout=20, retries=1)
        except Exception as exc:
            print(f"DexScreener pairs failed for {chain}: {exc}", file=sys.stderr)
            continue
        pairs = payload if isinstance(payload, list) else []
        # The v1 endpoint returns one (best) pair per token when several
        # addresses are passed. If a list of many pools for one token slips
        # through, group by base token and pick the deepest pool.
        grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for pair in pairs:
            if not isinstance(pair, dict):
                continue
            base = pair.get("baseToken") or {}
            addr = str((base or {}).get("address") or "").lower()
            if addr:
                grouped[addr].append(pair)
        for addr, group in grouped.items():
            best = _best_dex_pair(group)
            if not best:
                continue
            parsed = parse_dex_pair(best, boosts=boost_map.get((chain, addr)))
            if parsed and keep_dex_row(parsed):
                rows.append(parsed)
        time.sleep(0.3)
    return rows


def merge_rows(
    cg_rows: list[dict[str, Any]],
    dex_rows: list[dict[str, Any]],
    trending: dict[str, int],
    mentions: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    merged: dict[str, dict[str, Any]] = {}
    for row in cg_rows:
        item = dict(row)
        item["trending_rank"] = trending.get(row.get("coingecko_id") or "")
        stats = mentions.get(row["symbol"])
        if stats:
            item.update(stats)
        else:
            item.setdefault("mentions", 0)
            item.setdefault("mentions_24h_ago", None)
            item.setdefault("mention_growth", 0.0)
        item.setdefault("liquidity_usd", None)
        item.setdefault("txns_24h", None)
        item.setdefault("boosts", 0)
        item.setdefault("chain", None)
        item.setdefault("contract_address", None)
        merged[item["id"]] = item
    # On-chain names not already represented by a CoinGecko row of the same
    # symbol+name stay as their own early-pit entries.
    cg_identity = {(r["symbol"], r["name"].strip().lower()) for r in cg_rows}
    for row in dex_rows:
        ident = (row["symbol"], row["name"].strip().lower())
        if ident in cg_identity:
            # Attach liquidity / boosts to the listed coin when the name matches.
            for item in merged.values():
                if item.get("symbol") == row["symbol"] and str(item.get("name") or "").strip().lower() == ident[1]:
                    item["liquidity_usd"] = item.get("liquidity_usd") or row.get("liquidity_usd")
                    item["txns_24h"] = item.get("txns_24h") or row.get("txns_24h")
                    item["boosts"] = max(int(item.get("boosts") or 0), int(row.get("boosts") or 0))
                    # A native coin (DOGE) must not inherit a wrapped pool's mint.
                    if not item.get("native") and not item.get("contract_address") and row.get("contract_address"):
                        item["contract_address"] = row["contract_address"]
                    item["chain"] = item.get("chain") or row.get("chain")
                    if not item.get("cmc_url") and row.get("cmc_url"):
                        item["cmc_url"] = row["cmc_url"]
                    if item.get("source") == "coingecko":
                        item["source"] = "both"
                    break
            continue
        item = dict(row)
        if row["symbol"] not in MAJOR_TICKERS:
            stats = mentions.get(row["symbol"])
            if stats:
                item.update(stats)
        item.setdefault("mentions", 0)
        item.setdefault("mentions_24h_ago", None)
        item.setdefault("mention_growth", 0.0)
        item.setdefault("trending_rank", None)
        merged[item["id"]] = item
    return list(merged.values())


def annotate_rows(
    rows: list[dict[str, Any]],
    history: list[dict[str, Any]],
    now: datetime,
) -> list[dict[str, Any]]:
    for row in rows:
        vol_ago = volume_ago_near_24h(row["id"], history, now)
        row["volume_change_24h"] = (
            round(volume_change(as_float(row.get("volume_24h")), vol_ago), 4)
            if volume_change(as_float(row.get("volume_24h")), vol_ago) is not None
            else None
        )
        growth = float(row.get("mention_growth") or 0.0)
        row["is_new"] = is_new_today(row["id"], history, now)
        row["score"] = compute_score(
            as_float(row.get("volume_24h")),
            as_float(row.get("turnover")),
            as_float(row.get("change_24h")),
            as_float(row.get("change_1h")),
            row.get("trending_rank"),
            int(row.get("mentions") or 0),
            growth,
            as_int(row.get("boosts"), 0),
            as_float(row.get("volume_change_24h")),
        )
        row["hype"] = hype_meter(row["score"])
        row["stage"] = momentum_stage(
            as_float(row.get("change_24h")),
            as_float(row.get("change_1h")),
            as_float(row.get("turnover")),
            row["is_new"],
            as_float(row.get("market_cap")),
            growth,
        )
        row["stage_label"] = STAGE_LABELS[row["stage"]]
        row["hype_vs_reality"] = hype_vs_reality(
            row.get("trending_rank"),
            growth,
            as_int(row.get("boosts"), 0),
            as_float(row.get("turnover")),
            as_float(row.get("volume_change_24h")),
            as_float(row.get("change_24h")),
            as_float(row.get("liquidity_usd")),
        )
        row["hype_vs_reality_label"] = HYPE_LABELS[row["hype_vs_reality"]]
        row["risk_flags"] = risk_flags(
            as_float(row.get("market_cap")),
            as_float(row.get("liquidity_usd")),
            as_float(row.get("change_24h")),
        )
        row["price_history"] = price_series(row["id"], history, as_float(row.get("price")))
        row["blurb"] = one_liner(row)
    rows.sort(key=lambda r: (-float(r.get("score") or 0), -float(r.get("volume_24h") or 0), r.get("symbol") or ""))
    for i, row in enumerate(rows, start=1):
        row["rank"] = i
    return rows


def fetch_sources() -> tuple[list[dict[str, Any]], str]:
    errors: list[str] = []
    markets_url = (
        f"{CG_MARKETS}?vs_currency=usd&category=meme-token&order=volume_desc"
        f"&per_page={CG_PER_PAGE}&page=1&price_change_percentage=1h,24h,7d&sparkline=false"
    )
    try:
        cg_rows = parse_coingecko_markets(http_get(markets_url, timeout=20, retries=1))
    except Exception as exc:
        raise RuntimeError(f"CoinGecko markets failed: {exc}") from exc
    if not cg_rows:
        raise RuntimeError("CoinGecko returned no meme-token rows")
    time.sleep(0.5)

    trending: dict[str, int] = {}
    try:
        trending = parse_coingecko_trending(http_get(CG_TRENDING, timeout=20, retries=1))
    except Exception as exc:
        errors.append(f"trending: {exc}")
    time.sleep(0.4)

    try:
        ids = {str(row.get("coingecko_id") or "") for row in cg_rows if row.get("coingecko_id")}
        index = parse_coingecko_platform_list(
            http_get(CG_PLATFORM_LIST, timeout=45, retries=1),
            only_ids=ids,
        )
        attach_platform_contracts(cg_rows, index)
    except Exception as exc:
        errors.append(f"platforms: {exc}")

    mentions: dict[str, dict[str, Any]] = {}
    try:
        mentions = parse_apewisdom_crypto(http_get(APEWISDOM_CRYPTO, timeout=20, retries=0))
    except Exception as exc:
        errors.append(f"apewisdom: {exc}")

    dex_rows: list[dict[str, Any]] = []
    try:
        boosts = parse_dex_boosts(http_get(DEX_BOOSTS_TOP, timeout=20, retries=1))
        dex_rows = fetch_dex_pairs(boosts)
    except Exception as exc:
        errors.append(f"dexscreener: {exc}")

    if errors:
        print("Optional source issues: " + "; ".join(errors), file=sys.stderr)
    bits = ["CoinGecko meme-token markets"]
    if trending:
        bits.append("CoinGecko trending")
    if mentions:
        bits.append("ApeWisdom crypto")
    if dex_rows:
        bits.append("DexScreener boosts")
    return merge_rows(cg_rows, dex_rows, trending, mentions), " · ".join(bits)


def build_payload(
    now: datetime | None = None,
    history: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    rows, source = fetch_sources()
    when = now or datetime.now(PT)
    if when.tzinfo is None:
        when = when.replace(tzinfo=PT)
    else:
        when = when.astimezone(PT)
    ranked = annotate_rows(rows, history or [], when)[:OUTPUT_LIMIT]
    mark_stage_changes(ranked, history or [])
    talk_status = attach_talk(ranked, kind="crypto")
    return {
        "updated_at": when.isoformat(timespec="seconds"),
        "source": source,
        "timezone": "America/Los_Angeles",
        "talk_status": talk_status,
        "tickers": ranked,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Refresh The Meme Pit JSON")
    parser.add_argument("--output", default="meme-coins/data.json")
    parser.add_argument("--history", default="meme-coins/history.json")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--post-discord",
        action="store_true",
        help="Post a compact Meme Pit print to COIN_SCREENER_WEBHOOK_URL. Never logs the URL.",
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
    print(f"Wrote {len(payload.get('tickers') or [])} coins to {path}", file=sys.stderr)
    if args.post_discord:
        url = (os.environ.get("COIN_SCREENER_WEBHOOK_URL") or "").strip()
        if not url:
            raise SystemExit("COIN_SCREENER_WEBHOOK_URL is not set")
        ids = post_board(url, "meme_pit", payload)
        print(f"Posted The Meme Pit ({len(ids)} message)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
