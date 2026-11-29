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
HYPE_TAPE_COLOR = 0xE0A15A
MEME_PIT_COLOR = 0xD4F07A
FOOTER_TEXT = "Educational only, not financial advice."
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
    description = f"{meta['tagline']}\nIssued **{issued}** · Top {n}."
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



def format_ticker_block(
    board: str,
    row: dict[str, Any],
    *,
    include_blurb: bool = True,
    include_voices: bool = True,
    include_risks: bool = True,
) -> str:
    """One compact block for a name in the channel post."""
    meta = BOARDS[board]
    symbol = _symbol(row)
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
    lead.append(_coin_stats(row) if meta["kind"] == "crypto" else _stock_stats(row))
    lines = [head, " · ".join(p for p in lead if p)]

    if include_blurb:
        blurb = str(row.get("blurb") or "").strip()
        if blurb:
            lines.append(_clip(blurb, 120))

    if include_risks:
        risks = _risk_lines(row)
        if risks:
            lines.append("⚠ " + " · ".join(_clip(r, 80) for r in risks[:2]))

    if include_voices:
        voices = _voices(row, limit=3)
        if voices:
            lines.append("Voices: " + ", ".join(voices))
    return "\n".join(lines)


CONTENT_LIMIT = 2000


def build_board_content(board: str, payload: dict[str, Any], limit: int = POST_LIMIT) -> str:
    """Compact markdown for a single Discord message, within the 2000-character cap."""
    meta = BOARDS[board]
    tickers = list(payload.get("tickers") or [])[:limit]
    issued = format_issued_pt(payload.get("updated_at"))
    header = [
        f"**{meta['title']}**",
        meta["tagline"],
        f"Issued **{issued}** · Top {len(tickers)}." if tickers else f"Issued **{issued}**.",
        f"Full board: {meta['page_url']}",
    ]

    def pack(include_blurb: bool, include_voices: bool, include_risks: bool) -> str:
        lines = list(header)
        lines.append("")
        if not tickers:
            lines.append("No names in this print.")
        else:
            blocks = [
                format_ticker_block(
                    board,
                    row,
                    include_blurb=include_blurb,
                    include_voices=include_voices,
                    include_risks=include_risks,
                )
                for row in tickers
            ]
            lines.append("\n\n".join(blocks))
        lines.append("")
        lines.append(f"_{FOOTER_TEXT}_")
        return "\n".join(lines).strip()

    for include_blurb, include_voices, include_risks in (
        (True, True, True),
        (False, True, True),
        (False, False, True),
        (False, False, False),
    ):
        text = pack(include_blurb, include_voices, include_risks)
        if len(text) <= CONTENT_LIMIT:
            return text
    # Last resort: clip, keeping the footer.
    footer = f"\n_{FOOTER_TEXT}_"
    budget = CONTENT_LIMIT - len(footer) - 1
    return text[:budget].rstrip() + "…" + footer


def build_board_messages(board: str, payload: dict[str, Any], limit: int = POST_LIMIT) -> list[dict[str, Any]]:
    """Return a single compact webhook message with allowed_mentions parse []."""
    if board not in BOARDS:
        raise ValueError(f"Unknown board: {board}")
    # Use message content, not embeds. Some server automod setups strip webhook embeds
    # and would otherwise leave an empty post.
    return [{
        "content": build_board_content(board, payload, limit=limit),
        "allowed_mentions": {"parse": []},
    }]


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
