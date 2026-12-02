#!/usr/bin/env python3
"""Build and post The Hype Tape / The Meme Pit as Discord embeds.

Webhook URLs must come from the environment or a file the caller already
opened. This module never logs a webhook URL.
"""

from __future__ import annotations

import json
import sys
import time
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import requests

PT = ZoneInfo("America/Los_Angeles")
POST_LIMIT = 8
NAMES_PER_EMBED = 4
HYPE_TAPE_COLOR = 0xFFB84A
MEME_PIT_COLOR = 0xD4F07A
FOOTER_TEXT = "Educational only, not financial advice."
# Discord caps: description 4096, and the sum of title, description, fields,
# footer, and author name across every embed in one message is 6000.
EMBED_DESCRIPTION_LIMIT = 4096
EMBED_MESSAGE_LIMIT = 6000
EMBED_TITLE_LIMIT = 256
EMBED_FIELD_NAME_LIMIT = 256
EMBED_FIELD_VALUE_LIMIT = 1024
EMBED_FOOTER_LIMIT = 2048
EMBED_AUTHOR_LIMIT = 256
EMBED_FIELD_COUNT_LIMIT = 25
USER_AGENT = "TSC-Tools/1.0 (https://winningedge24.github.io/tsc-tools/)"

BOARDS = {
    "hype_tape": {
        "title": "The Hype Tape",
        "tagline": "Retail talk versus the tape.",
        "color": HYPE_TAPE_COLOR,
        "kind": "stock",
        "page_url": "https://winningedge24.github.io/tsc-tools/meme-screener/",
    },
    "meme_pit": {
        "title": "The Meme Pit",
        "tagline": "On-chain heat versus the tape.",
        "color": MEME_PIT_COLOR,
        "kind": "crypto",
        "page_url": "https://winningedge24.github.io/tsc-tools/meme-coins/",
    },
}


def format_issued_pt(value: str | datetime | None) -> str:
    if value is None:
        return "time unknown PT"
    if isinstance(value, datetime):
        dt = value
    else:
        try:
            dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        except ValueError:
            return "time unknown PT"
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=PT)
    else:
        dt = dt.astimezone(PT)
    hour = dt.strftime("%I").lstrip("0") or "12"
    return f"{dt.strftime('%a %b')} {dt.day}, {hour}:{dt.strftime('%M')} {dt.strftime('%p')} PT"


def fmt_price(n: Any) -> str:
    try:
        n = float(n)
    except (TypeError, ValueError):
        return "—"
    if not (n == n) or n == float("inf") or n == float("-inf"):
        return "—"
    abs_n = abs(n)
    if abs_n >= 1000:
        return f"${n:,.2f}"
    if abs_n >= 1:
        return f"${n:,.2f}" if abs_n >= 100 else f"${n:,.4f}".rstrip("0").rstrip(".")
    if abs_n >= 0.01:
        return f"${n:.4f}".rstrip("0").rstrip(".") if abs_n >= 0.1 else f"${n:.5f}".rstrip("0").rstrip(".")
    if abs_n >= 0.0001:
        return f"${n:.6f}".rstrip("0").rstrip(".")
    return f"${n:.8f}".rstrip("0").rstrip(".")


def fmt_pct(n: Any, signed: bool = True) -> str:
    try:
        n = float(n)
    except (TypeError, ValueError):
        return "—"
    if not (n == n):
        return "—"
    sign = "+" if signed and n > 0 else ""
    digits = 0 if abs(n) >= 100 else 1
    return f"{sign}{n:.{digits}f}%"


def fmt_money(n: Any) -> str:
    try:
        n = float(n)
    except (TypeError, ValueError):
        return "—"
    if n <= 0 or not (n == n):
        return "—"
    abs_n = abs(n)
    if abs_n >= 1e12:
        return f"${n / 1e12:.2f}T"
    if abs_n >= 1e9:
        return f"${n / 1e9:.2f}B"
    if abs_n >= 1e6:
        return f"${n / 1e6:.1f}M"
    if abs_n >= 1e3:
        return f"${n / 1e3:.0f}K"
    return f"${n:,.0f}"


def fmt_x(n: Any, suffix: str = "×") -> str:
    try:
        n = float(n)
    except (TypeError, ValueError):
        return "—"
    if not (n == n):
        return "—"
    digits = 1 if n >= 10 else 2
    return f"{n:.{digits}f}{suffix}"


def _symbol(row: dict[str, Any]) -> str:
    return str(row.get("ticker") or row.get("symbol") or "").upper()


def _voices(row: dict[str, Any], limit: int = 3) -> list[str]:
    talk = row.get("talk") or {}
    st = talk.get("stocktwits") or {}
    names: list[str] = []
    for user in st.get("users") or []:
        name = str((user or {}).get("username") or "").strip()
        if name:
            names.append(name)
        if len(names) >= limit:
            break
    return names


def _risk_lines(row: dict[str, Any]) -> list[str]:
    lines = []
    for flag in row.get("risk_flags") or []:
        if isinstance(flag, dict):
            label = str(flag.get("label") or "").strip()
        else:
            label = str(flag).strip()
        if label:
            lines.append(label)
    return lines


def _clip(text: str, limit: int) -> str:
    text = " ".join(text.split())
    if len(text) <= limit:
        return text
    return text[: limit - 1].rstrip() + "…"



STAGE_LABELS = {
    "early_buzz": "Early buzz",
    "heating_up": "Heating up",
    "peak_frenzy": "Peak frenzy",
    "cooling_off": "Cooling off",
}


def previous_stages(history: list[dict[str, Any]] | None) -> dict[str, str]:
    """Map ticker / coin id from the last snapshot to a stage key."""
    if not history:
        return {}
    last = history[-1]
    bag = last.get("coins") if isinstance(last.get("coins"), dict) else last.get("mentions")
    if not isinstance(bag, dict):
        return {}
    out: dict[str, str] = {}
    for key, val in bag.items():
        stage = None
        symbol = None
        if isinstance(val, dict):
            stage = val.get("stage")
            symbol = val.get("symbol") or val.get("ticker")
        if stage:
            out[str(key)] = str(stage)
            if symbol:
                out[str(symbol).upper()] = str(stage)
    return out


def mark_stage_changes(rows: list[dict[str, Any]], history: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    """Set previous_stage / stage_changed from the last stored print."""
    prev = previous_stages(history)
    for row in rows:
        keys = [row.get("id"), row.get("ticker"), row.get("symbol")]
        prior = None
        for key in keys:
            if not key:
                continue
            prior = prev.get(str(key)) or prev.get(str(key).upper())
            if prior:
                break
        row["previous_stage"] = prior
        row["previous_stage_label"] = STAGE_LABELS.get(prior or "", prior)
        current = row.get("stage")
        row["stage_changed"] = bool(prior and current and prior != current)
    return rows


def format_stage(row: dict[str, Any]) -> str:
    stage = row.get("stage_label") or STAGE_LABELS.get(row.get("stage") or "", row.get("stage") or "")
    if row.get("stage_changed") and row.get("previous_stage_label"):
        return f"{stage} ← {row['previous_stage_label']}"
    if row.get("is_new"):
        return f"{stage} · New today" if stage else "New today"
    return str(stage or "")


def build_header_embed(board: str, payload: dict[str, Any]) -> dict[str, Any]:
    meta = BOARDS[board]
    issued = format_issued_pt(payload.get("updated_at"))
    n = min(POST_LIMIT, len(payload.get("tickers") or []))
    description = (
        f"{meta['tagline']}\n"
        f"Issued **{issued}** · Top {n}.\n"
        f"Full board: {meta['page_url']}"
    )
    return {
        "title": meta["title"],
        "description": description,
        "color": meta["color"],
        "author": {"name": "Traders Support Collective"},
    }


def _stock_stats(row: dict[str, Any]) -> str:
    bits = [fmt_price(row.get("price")), f"{fmt_pct(row.get('change_pct'))} today"]
    if row.get("mentions") is not None:
        growth = row.get("mention_growth")
        if growth is not None:
            bits.append(f"{row['mentions']} mentions ({fmt_pct(growth * 100)})")
        else:
            bits.append(f"{row['mentions']} mentions")
    if row.get("rel_volume") is not None:
        bits.append(f"{fmt_x(row.get('rel_volume'))} rel vol")
    return " · ".join(bits)


def _coin_stats(row: dict[str, Any]) -> str:
    bits = [fmt_price(row.get("price")), f"{fmt_pct(row.get('change_24h'))} 24h"]
    if row.get("change_1h") is not None:
        bits.append(f"{fmt_pct(row.get('change_1h'))} 1h")
    if row.get("turnover") is not None:
        bits.append(f"Turnover {fmt_x(row.get('turnover'))}")
    if row.get("volume_24h") is not None:
        bits.append(f"Vol {fmt_money(row.get('volume_24h'))}")
    return " · ".join(bits)


def _contract_line(row: dict[str, Any]) -> str | None:
    """Chain plus the full address in backticks, or Native when there is no contract.

    Backticks are Discord's tap-to-copy span on mobile and desktop. The address
    is never shortened here — other lines are dropped first if the embed is tight.
    """
    addr = str(row.get("contract_address") or "").strip()
    if addr and "`" not in addr and "\n" not in addr and len(addr) <= 128:
        chain = str(row.get("chain") or "").strip()
        prefix = f"{chain} " if chain and chain.lower() != "native" else ""
        return f"{prefix}`{addr}`"
    chain = str(row.get("chain") or "").strip()
    if row.get("native") or chain.lower() == "native":
        return "Native"
    return None


def _cmc_line(row: dict[str, Any]) -> str | None:
    url = str(row.get("cmc_url") or "").strip()
    if url.startswith("https://coinmarketcap.com/currencies/") and " " not in url:
        return url
    return None


def format_ticker_block(
    board: str,
    row: dict[str, Any],
    *,
    blurb_limit: int = 160,
    lead_limit: int = 160,
    include_risks: bool = True,
    include_voices: bool = True,
    include_cmc: bool = True,
    head_limit: int | None = None,
) -> str:
    """One compact block for a name inside a grouped embed."""
    meta = BOARDS[board]
    symbol = _symbol(row)
    if head_limit is not None:
        symbol = symbol[:head_limit]
    rank = row.get("rank")
    head = f"**#{rank} {symbol}**" if rank is not None else f"**{symbol}**"
    stage = format_stage(row)
    if stage:
        head += f" · {stage}"
    if row.get("hype") is not None:
        head += f" · Hype {row['hype']}"

    talk = row.get("talk") or {}
    lead = [row.get("hype_vs_reality_label") or ""]
    if talk.get("breadth_label"):
        lead.append(talk["breadth_label"])
    lead_line = " · ".join(p for p in lead if p)
    lines = [head]
    if lead_line and lead_limit > 0:
        lines.append(_clip(lead_line, lead_limit))
    lines.append(_coin_stats(row) if meta["kind"] == "crypto" else _stock_stats(row))

    if meta["kind"] == "crypto":
        contract = _contract_line(row)
        if contract:
            lines.append(contract)
        if include_cmc:
            cmc = _cmc_line(row)
            if cmc:
                lines.append(cmc)

    blurb = str(row.get("blurb") or "").strip()
    if blurb and blurb_limit > 0:
        lines.append(_clip(blurb, blurb_limit))

    if include_risks:
        risks = _risk_lines(row)
        if risks:
            lines.append("⚠ " + " · ".join(_clip(r, 80) for r in risks[:2]))

    if include_voices:
        voices = _voices(row, limit=3)
        if voices:
            lines.append("Voices: " + ", ".join(voices))
    return "\n".join(lines)


def embed_char_count(embed: dict[str, Any]) -> int:
    """Characters Discord counts toward the 6000-per-message embed budget."""
    total = len(embed.get("title") or "")
    total += len(embed.get("description") or "")
    footer = embed.get("footer") or {}
    if isinstance(footer, dict):
        total += len(str(footer.get("text") or ""))
    author = embed.get("author") or {}
    if isinstance(author, dict):
        total += len(str(author.get("name") or ""))
    for field in embed.get("fields") or []:
        if isinstance(field, dict):
            total += len(str(field.get("name") or ""))
            total += len(str(field.get("value") or ""))
    return total


def message_within_limits(embeds: list[dict[str, Any]]) -> bool:
    if len(embeds) > 10:
        return False
    total = 0
    for embed in embeds:
        title = embed.get("title") or ""
        if len(title) > EMBED_TITLE_LIMIT:
            return False
        description = embed.get("description") or ""
        if len(description) > EMBED_DESCRIPTION_LIMIT:
            return False
        footer = embed.get("footer") or {}
        if isinstance(footer, dict) and len(str(footer.get("text") or "")) > EMBED_FOOTER_LIMIT:
            return False
        author = embed.get("author") or {}
        if isinstance(author, dict) and len(str(author.get("name") or "")) > EMBED_AUTHOR_LIMIT:
            return False
        fields = embed.get("fields") or []
        if len(fields) > EMBED_FIELD_COUNT_LIMIT:
            return False
        for field in fields:
            if not isinstance(field, dict):
                continue
            if len(str(field.get("name") or "")) > EMBED_FIELD_NAME_LIMIT:
                return False
            if len(str(field.get("value") or "")) > EMBED_FIELD_VALUE_LIMIT:
                return False
        total += embed_char_count(embed)
    return total <= EMBED_MESSAGE_LIMIT


# Richer text first. Contract lines are not part of these knobs — they stay whole.
_FIT_PROFILES: list[dict[str, Any]] = [
    {"blurb_limit": 160, "lead_limit": 160, "include_risks": True, "include_voices": True, "include_cmc": True, "head_limit": None},
    {"blurb_limit": 80, "lead_limit": 120, "include_risks": True, "include_voices": True, "include_cmc": False, "head_limit": None},
    {"blurb_limit": 0, "lead_limit": 80, "include_risks": True, "include_voices": False, "include_cmc": False, "head_limit": None},
    {"blurb_limit": 0, "lead_limit": 0, "include_risks": False, "include_voices": False, "include_cmc": False, "head_limit": 32},
]


def build_group_embed(
    board: str,
    rows: list[dict[str, Any]],
    *,
    footer: bool = False,
    **block_kwargs: Any,
) -> dict[str, Any]:
    meta = BOARDS[board]
    description = "\n\n".join(format_ticker_block(board, row, **block_kwargs) for row in rows)
    embed: dict[str, Any] = {
        "description": description,
        "color": meta["color"],
    }
    if footer:
        embed["footer"] = {"text": FOOTER_TEXT}
    return embed


def _assemble_embeds(board: str, payload: dict[str, Any], limit: int, **block_kwargs: Any) -> list[dict[str, Any]]:
    tickers = list(payload.get("tickers") or [])[:limit]
    header = build_header_embed(board, payload)
    if not tickers:
        header["description"] += "\nNo names in this print."
        header["footer"] = {"text": FOOTER_TEXT}
        return [header]
    groups = [tickers[i:i + NAMES_PER_EMBED] for i in range(0, len(tickers), NAMES_PER_EMBED)]
    embeds = [header]
    for i, group in enumerate(groups):
        embeds.append(build_group_embed(board, group, footer=(i == len(groups) - 1), **block_kwargs))
    return embeds


def build_board_messages(board: str, payload: dict[str, Any], limit: int = POST_LIMIT) -> list[dict[str, Any]]:
    """Return a single compact webhook message with allowed_mentions parse []."""
    if board not in BOARDS:
        raise ValueError(f"Unknown board: {board}")
    embeds: list[dict[str, Any]] = []
    for profile in _FIT_PROFILES:
        embeds = _assemble_embeds(board, payload, limit, **profile)
        if message_within_limits(embeds):
            break
    return [{"allowed_mentions": {"parse": []}, "embeds": embeds}]


def post_messages(webhook_url: str, messages: list[dict[str, Any]]) -> list[str]:
    """POST each message. Never logs the webhook URL. Returns Discord message IDs."""
    url = (webhook_url or "").strip()
    if not url:
        raise RuntimeError("Discord webhook URL is missing.")
    sep = "&" if "?" in url else "?"
    post_url = f"{url}{sep}wait=true"
    ids: list[str] = []
    headers = {"Content-Type": "application/json", "User-Agent": USER_AGENT, "Accept": "application/json"}
    for i, body in enumerate(messages):
        payload = dict(body)
        payload["allowed_mentions"] = {"parse": []}
        resp = requests.post(post_url, headers=headers, data=json.dumps(payload), timeout=20)
        if resp.status_code >= 400:
            # Do not include request URL or body secrets in the error.
            raise RuntimeError(f"Discord webhook failed with HTTP {resp.status_code}.")
        data = resp.json() if resp.content else {}
        mid = str((data or {}).get("id") or "")
        ids.append(mid)
        if i < len(messages) - 1:
            time.sleep(0.4)
    return ids


def post_board(webhook_url: str, board: str, payload: dict[str, Any], limit: int = POST_LIMIT) -> list[str]:
    return post_messages(webhook_url, build_board_messages(board, payload, limit=limit))
