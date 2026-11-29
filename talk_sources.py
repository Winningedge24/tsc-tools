#!/usr/bin/env python3
"""Who's talking — Reddit public JSON + StockTwits public streams.

Used by The Hype Tape and The Meme Pit. Only the top names are fetched.
If Reddit refuses the request (common from GitHub Actions IPs), the rest of
the Reddit calls are skipped and the page says so. No paid APIs, no scraping
workarounds.
"""

from __future__ import annotations

import re
import sys
import time
from collections import Counter
from typing import Any

import requests

TALK_LIMIT = 12
USER_AGENT = (
    "TSC-Tools/1.0 (educational; +https://winningedge24.github.io/tsc-tools/; "
    "by Winningedge24)"
)
REDDIT_STOCK_SUBS = "wallstreetbets+stocks+pennystocks+Superstonk"
REDDIT_CRYPTO_SUBS = "CryptoMoonShots+SatoshiStreetBets+CryptoCurrency+memecoins"
STOCKTWITS_URL = "https://api.stocktwits.com/api/2/streams/symbol/{symbol}.json"
STOCKTWITS_PAGE = "https://stocktwits.com/symbol/{symbol}"

NAME_STOP = {
    "the", "and", "inc", "corp", "ltd", "llc", "plc", "class", "common", "stock",
    "coin", "token", "inu", "dao", "official", "protocol", "finance", "network",
    "group", "holdings", "company", "trust",
}


def _headers() -> dict[str, str]:
    return {"User-Agent": USER_AGENT, "Accept": "application/json"}


def _clean_symbol(symbol: str) -> str:
    text = (symbol or "").upper().strip()
    if text.endswith(".X"):
        text = text[:-2]
    return re.sub(r"[^A-Z0-9]", "", text)


def stocktwits_symbol(symbol: str, kind: str) -> str:
    clean = _clean_symbol(symbol)
    if not clean:
        return ""
    if kind == "crypto":
        return f"{clean}.X"
    return clean


def parse_reddit_search(payload: Any) -> dict[str, Any]:
    """Normalize a Reddit search.json listing into posts and a subreddit mix."""
    children = []
    if isinstance(payload, dict):
        children = (payload.get("data") or {}).get("children") or []
    posts: list[dict[str, Any]] = []
    mix: Counter[str] = Counter()
    authors: list[str] = []
    for child in children:
        if not isinstance(child, dict):
            continue
        data = child.get("data") or {}
        if not isinstance(data, dict):
            continue
        title = str(data.get("title") or "").strip()
        if not title:
            continue
        sub = str(data.get("subreddit") or "").strip()
        author = str(data.get("author") or "").strip() or "[deleted]"
        permalink = str(data.get("permalink") or "").strip()
        url = ("https://www.reddit.com" + permalink) if permalink.startswith("/") else str(data.get("url") or "")
        posts.append({
            "title": title[:180],
            "url": url,
            "author": author,
            "subreddit": sub,
            "score": int(data.get("score") or 0),
            "comments": int(data.get("num_comments") or 0),
            "created_utc": data.get("created_utc"),
        })
        if sub:
            mix[sub] += 1
        if author and author != "[deleted]":
            authors.append(author)
    posts = posts[:3]
    mix_list = [{"name": name, "posts": count} for name, count in mix.most_common(5)]
    return {"posts": posts, "subreddit_mix": mix_list, "authors": authors}


def parse_stocktwits(payload: Any) -> dict[str, Any]:
    """Normalize a StockTwits symbol stream into sentiment, users, and counts."""
    symbol = payload.get("symbol") if isinstance(payload, dict) else {}
    if not isinstance(symbol, dict):
        symbol = {}
    messages = payload.get("messages") if isinstance(payload, dict) else []
    if not isinstance(messages, list):
        messages = []
    bull = bear = unlabeled = 0
    user_posts: Counter[str] = Counter()
    followers: dict[str, int] = {}
    for msg in messages:
        if not isinstance(msg, dict):
            continue
        entities = msg.get("entities") or {}
        sent = None
        if isinstance(entities, dict):
            raw = entities.get("sentiment")
            if isinstance(raw, dict):
                sent = raw.get("basic")
            else:
                sent = raw
        label = str(sent or "").strip().lower()
        if label == "bullish":
            bull += 1
        elif label == "bearish":
            bear += 1
        else:
            unlabeled += 1
        user = msg.get("user") or {}
        if not isinstance(user, dict):
            continue
        name = str(user.get("username") or "").strip()
        if not name:
            continue
        user_posts[name] += 1
        try:
            followers[name] = int(user.get("followers") or 0)
        except (TypeError, ValueError):
            followers[name] = 0
    users = []
    for name, posts in user_posts.most_common():
        users.append({
            "username": name,
            "followers": followers.get(name, 0),
            "posts": posts,
        })
    users.sort(key=lambda u: (-int(u["posts"]), -int(u["followers"]), u["username"]))
    st_symbol = str(symbol.get("symbol") or "")
    return {
        "status": "ok",
        "symbol": st_symbol,
        "title": symbol.get("title"),
        "instrument_class": symbol.get("instrument_class"),
        "watchers": symbol.get("watchlist_count"),
        "recent": len(messages),
        "bull": bull,
        "bear": bear,
        "unlabeled": unlabeled,
        "users": users[:5],
        "authors": [name for name, count in user_posts.elements()] if False else _authors_from_counter(user_posts),
        "url": STOCKTWITS_PAGE.format(symbol=st_symbol) if st_symbol else None,
    }


def _authors_from_counter(counter: Counter[str]) -> list[str]:
    authors: list[str] = []
    for name, count in counter.items():
        authors.extend([name] * int(count))
    return authors


def _name_tokens(text: str) -> set[str]:
    return {t for t in re.split(r"[^a-z0-9]+", (text or "").lower()) if len(t) >= 3 and t not in NAME_STOP}


def stocktwits_matches(info: dict[str, Any], wanted_symbol: str, wanted_name: str, kind: str) -> bool:
    """Reject obviously wrong matches (e.g. a meme ticker colliding with a stock)."""
    inst = str(info.get("instrument_class") or "").upper()
    if kind == "crypto" and inst and inst not in {"CRYPTO", "COIN"}:
        return False
    if kind == "stock" and inst == "CRYPTO":
        return False
    title = str(info.get("title") or "")
    display = str(info.get("symbol") or "").upper().removesuffix(".X")
    wanted = _clean_symbol(wanted_symbol)
    if display and wanted and display != wanted:
        return False
    wanted_tokens = _name_tokens(wanted_name)
    title_tokens = _name_tokens(title)
    if wanted_tokens and title_tokens and not (wanted_tokens & title_tokens):
        key = wanted.lower()
        # Short tickers like SI should not match inside "Siren".
        if len(key) >= 4 and any(tok.startswith(key) for tok in title_tokens):
            return True
        return False
    return True


def crowd_breadth(authors: list[str]) -> tuple[str, str]:
    """Classify whether chatter is concentrated or spread out."""
    names = [a for a in authors if a and a != "[deleted]"]
    n = len(names)
    if n < 4:
        return "too_thin", "Too little chatter to tell"
    counts = Counter(names)
    unique = len(counts)
    top_share = counts.most_common(1)[0][1] / n
    if unique == 1 or top_share >= 0.45:
        return "one_loud_account", "One loud account"
    if unique <= 3 or (top_share >= 0.3 and unique <= 5):
        return "handful", "A handful of accounts"
    if unique / n >= 0.6:
        return "broad_crowd", "Broad crowd"
    return "handful", "A handful of accounts"


def _empty_reddit(status: str, note: str | None = None) -> dict[str, Any]:
    out: dict[str, Any] = {"status": status, "posts": [], "subreddit_mix": []}
    if note:
        out["note"] = note
    return out


def _http_get(url: str, timeout: int = 10) -> requests.Response:
    return requests.get(url, headers=_headers(), timeout=timeout)


def _reddit_blocked(resp: requests.Response) -> bool:
    if resp.status_code in {401, 403, 429}:
        return True
    ctype = (resp.headers.get("content-type") or "").lower()
    if resp.status_code == 200 and "json" not in ctype:
        return True
    return False


def fetch_reddit(symbol: str, kind: str) -> dict[str, Any]:
    clean = _clean_symbol(symbol)
    if not clean:
        return _empty_reddit("empty")
    subs = REDDIT_CRYPTO_SUBS if kind == "crypto" else REDDIT_STOCK_SUBS
    url = (
        f"https://www.reddit.com/r/{subs}/search.json"
        f"?q=${clean}&restrict_sr=1&sort=top&t=day&limit=10"
    )
    resp = _http_get(url, timeout=10)
    if _reddit_blocked(resp):
        return _empty_reddit(
            "blocked",
            "Reddit refused the request (common from cloud or GitHub Actions IPs).",
        )
    resp.raise_for_status()
    parsed = parse_reddit_search(resp.json())
    status = "ok" if parsed["posts"] else "empty"
    return {
        "status": status,
        "posts": parsed["posts"],
        "subreddit_mix": parsed["subreddit_mix"],
        "authors": parsed["authors"],
    }


def fetch_stocktwits(symbol: str, name: str, kind: str) -> dict[str, Any]:
    st_sym = stocktwits_symbol(symbol, kind)
    if not st_sym:
        return {"status": "missing"}
    url = STOCKTWITS_URL.format(symbol=st_sym)
    resp = _http_get(url, timeout=10)
    if resp.status_code == 404:
        return {"status": "missing"}
    resp.raise_for_status()
    parsed = parse_stocktwits(resp.json())
    if not stocktwits_matches(parsed, symbol, name, kind):
        return {
            "status": "mismatch",
            "note": f"StockTwits {st_sym} looks like a different asset, so it was skipped.",
        }
    if parsed["recent"] == 0:
        parsed["status"] = "empty"
    return parsed


def build_talk(symbol: str, name: str, kind: str, reddit: dict[str, Any], stocktwits: dict[str, Any]) -> dict[str, Any]:
    authors: list[str] = []
    authors.extend(reddit.get("authors") or [])
    authors.extend(stocktwits.get("authors") or [])
    breadth, label = crowd_breadth(authors)
    reddit_out = {k: v for k, v in reddit.items() if k != "authors"}
    st_out = {k: v for k, v in stocktwits.items() if k != "authors"}
    return {
        "reddit": reddit_out,
        "stocktwits": st_out,
        "breadth": breadth,
        "breadth_label": label,
    }


def attach_talk(
    rows: list[dict[str, Any]],
    kind: str,
    limit: int = TALK_LIMIT,
    sleep_s: float = 0.12,
) -> dict[str, str]:
    """Fetch talk for the top `limit` rows. Mutates rows in place. Returns source status."""
    status = {"reddit": "skipped", "stocktwits": "skipped"}
    reddit_blocked = False
    st_ok = 0
    targets = rows[:limit]
    for i, row in enumerate(targets):
        symbol = str(row.get("ticker") or row.get("symbol") or "")
        name = str(row.get("name") or symbol)
        reddit: dict[str, Any]
        if reddit_blocked:
            reddit = _empty_reddit(
                "blocked",
                "Reddit refused the request (common from cloud or GitHub Actions IPs).",
            )
        else:
            try:
                reddit = fetch_reddit(symbol, kind)
            except Exception as exc:  # noqa: BLE001
                print(f"Reddit talk failed for {symbol}: {exc}", file=sys.stderr)
                reddit = _empty_reddit("error", "Reddit request failed on this run.")
            if reddit.get("status") == "blocked":
                reddit_blocked = True
                print("Reddit blocked this run; skipping further Reddit calls.", file=sys.stderr)
        try:
            stocktwits = fetch_stocktwits(symbol, name, kind)
        except Exception as exc:  # noqa: BLE001
            print(f"StockTwits talk failed for {symbol}: {exc}", file=sys.stderr)
            stocktwits = {"status": "error", "note": "StockTwits request failed on this run."}
        if stocktwits.get("status") in {"ok", "empty"}:
            st_ok += 1
        row["talk"] = build_talk(symbol, name, kind, reddit, stocktwits)
        if i < len(targets) - 1 and sleep_s:
            time.sleep(sleep_s)
    status["reddit"] = "blocked" if reddit_blocked else ("ok" if any(
        (r.get("talk") or {}).get("reddit", {}).get("status") == "ok" for r in targets
    ) else "empty")
    status["stocktwits"] = "ok" if st_ok else "empty"
    return status
