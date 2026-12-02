#!/usr/bin/env python3
"""Tests for compact Discord board posts (no network, no webhooks)."""

import unittest
from datetime import datetime

from board_discord import (
    EMBED_MESSAGE_LIMIT,
    FOOTER_TEXT,
    POST_LIMIT,
    PT,
    build_board_messages,
    embed_char_count,
    format_issued_pt,
    format_ticker_block,
    fmt_pct,
    fmt_price,
    mark_stage_changes,
    message_within_limits,
)

BONK_SOL = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"


def _stock(rank, ticker, **kwargs):
    row = {
        "rank": rank,
        "ticker": ticker,
        "name": ticker,
        "stage": "early_buzz",
        "stage_label": "Early buzz",
        "hype": 80,
        "hype_vs_reality_label": "Talk without volume",
        "blurb": "Talk jumped 200% vs yesterday, but volume is quiet.",
        "price": 26.34,
        "change_pct": -2.3,
        "mentions": 5,
        "mention_growth": 4.0,
        "rel_volume": 0.44,
        "is_new": False,
        "talk": {
            "breadth_label": "Broad crowd",
            "stocktwits": {
                "status": "ok",
                "users": [
                    {"username": "Alice", "followers": 100, "posts": 3},
                    {"username": "Bob", "followers": 50, "posts": 2},
                ],
            },
        },
    }
    row.update(kwargs)
    return row


def _coin(rank, symbol, **kwargs):
    row = {
        "rank": rank,
        "symbol": symbol,
        "name": symbol,
        "stage": "peak_frenzy",
        "stage_label": "Peak frenzy",
        "hype": 97,
        "hype_vs_reality_label": "Volume leading the talk",
        "blurb": f"{symbol} is up +1066% in 24 hours — an extreme pump that can unwind just as fast.",
        "price": 0.0457,
        "change_24h": 1066.2,
        "change_1h": 47.0,
        "turnover": 4.557,
        "volume_24h": 208_000_000,
        "is_new": False,
        "risk_flags": [{"id": "extreme_pump", "label": "Extreme 24h pump — late, crowded, and fragile."}],
        "talk": {"breadth_label": "Too little chatter to tell", "stocktwits": {"status": "missing", "users": []}},
    }
    row.update(kwargs)
    return row


def _all_text(msgs):
    chunks = []
    for msg in msgs:
        for embed in msg["embeds"]:
            chunks.append(embed.get("title") or "")
            chunks.append(embed.get("description") or "")
    return "\n".join(chunks)


class FormatTests(unittest.TestCase):
    def test_issued_time_is_pt(self):
        text = format_issued_pt(datetime(2026, 11, 29, 14, 15, tzinfo=PT))
        self.assertIn("PT", text)
        self.assertIn("Nov", text)
        self.assertIn("29", text)
        self.assertIn("2:15", text)
        self.assertIn("PM", text)

    def test_price_and_pct(self):
        self.assertEqual(fmt_price(26.34), "$26.34")
        self.assertTrue(fmt_price(3.41e-6).startswith("$0.000003"))
        self.assertEqual(fmt_pct(4.0), "+4.0%")
        self.assertEqual(fmt_pct(-2.3), "-2.3%")
        self.assertEqual(fmt_pct(1066.2), "+1066%")


class MessageTests(unittest.TestCase):
    def test_hype_tape_is_one_compact_message(self):
        payload = {
            "updated_at": "2026-11-29T14:15:44-08:00",
            "tickers": [_stock(i, f"T{i}") for i in range(1, 11)],
        }
        payload["tickers"][0]["is_new"] = True
        msgs = build_board_messages("hype_tape", payload)
        self.assertEqual(len(msgs), 1)
        self.assertEqual(msgs[0]["allowed_mentions"], {"parse": []})
        embeds = msgs[0]["embeds"]
        self.assertEqual(len(embeds), 3)  # header + two groups of 4
        header = embeds[0]
        self.assertEqual(header["title"], "The Hype Tape")
        self.assertIn("Retail talk versus the tape", header["description"])
        self.assertIn("PT", header["description"])
        self.assertIn("Top 8", header["description"])
        self.assertIn("https://winningedge24.github.io/tsc-tools/meme-screener/", header["description"])
        self.assertEqual(header["color"], 0xFFB84A)
        self.assertEqual(embeds[1]["color"], 0xFFB84A)
        self.assertNotIn("footer", header)
        self.assertEqual(embeds[-1]["footer"]["text"], FOOTER_TEXT)
        body = "\n".join(e["description"] for e in embeds[1:])
        self.assertIn("#1 T1", body)
        self.assertIn("Early buzz", body)
        self.assertIn("New today", body)
        self.assertIn("Talk without volume", body)
        self.assertIn("Broad crowd", body)
        self.assertIn("Hype 80", body)
        self.assertIn("Alice", body)
        self.assertIn("$26.34", body)
        self.assertIn("0.44× rel vol", body)
        self.assertIn("#8 T8", body)
        self.assertNotIn("#9 T9", body)
        self.assertNotIn("#10 T10", body)
        for embed in embeds:
            self.assertLessEqual(len(embed.get("description") or ""), 4096)
        total = sum(len(e.get("title") or "") + len(e.get("description") or "") for e in embeds)
        self.assertLessEqual(total, 6000)

    def test_meme_pit_includes_risk_and_crypto_stats(self):
        payload = {"updated_at": "2026-11-29T14:14:17-08:00", "tickers": [_coin(1, "SI")]}
        msgs = build_board_messages("meme_pit", payload)
        self.assertEqual(len(msgs), 1)
        header = msgs[0]["embeds"][0]
        self.assertEqual(header["title"], "The Meme Pit")
        self.assertIn("On-chain heat versus the tape", header["description"])
        self.assertIn("https://winningedge24.github.io/tsc-tools/meme-coins/", header["description"])
        self.assertEqual(header["color"], 0xD4F07A)
        body = msgs[0]["embeds"][1]["description"]
        self.assertIn("SI", body)
        self.assertIn("Peak frenzy", body)
        self.assertIn("Extreme 24h pump", body)
        self.assertIn("+1066% 24h", body)
        self.assertIn("Turnover 4.56×", body)
        self.assertIn("$208.0M", body)
        self.assertEqual(msgs[0]["embeds"][-1]["footer"]["text"], FOOTER_TEXT)

    def test_empty_payload_still_has_header(self):
        msgs = build_board_messages("hype_tape", {"updated_at": "2026-11-29T14:15:44-08:00", "tickers": []})
        self.assertEqual(len(msgs), 1)
        self.assertEqual(msgs[0]["embeds"][0]["title"], "The Hype Tape")
        self.assertIn("https://winningedge24.github.io/tsc-tools/meme-screener/", msgs[0]["embeds"][0]["description"])
        self.assertIn("No names", msgs[0]["embeds"][0]["description"])
        self.assertEqual(msgs[0]["embeds"][0]["footer"]["text"], FOOTER_TEXT)

    def test_respects_post_limit(self):
        payload = {"updated_at": "2026-11-29T14:15:44-08:00", "tickers": [_stock(i, f"T{i}") for i in range(1, 20)]}
        msgs = build_board_messages("hype_tape", payload)
        text = _all_text(msgs)
        for i in range(1, POST_LIMIT + 1):
            self.assertIn(f"#{i} T{i}", text)
        self.assertNotIn(f"#{POST_LIMIT + 1} T{POST_LIMIT + 1}", text)
        self.assertEqual(POST_LIMIT, 8)

    def test_marks_stage_change_from_last_print(self):
        rows = [_stock(1, "GME", stage="heating_up", stage_label="Heating up")]
        history = [{
            "updated_at": "2026-11-29T11:30:00-08:00",
            "mentions": {"GME": {"mentions": 3, "stage": "cooling_off"}},
        }]
        mark_stage_changes(rows, history)
        self.assertTrue(rows[0]["stage_changed"])
        self.assertEqual(rows[0]["previous_stage"], "cooling_off")
        block = format_ticker_block("hype_tape", rows[0])
        self.assertIn("Heating up ← Cooling off", block)
        unchanged = [_stock(1, "GME", stage="heating_up", stage_label="Heating up")]
        mark_stage_changes(unchanged, [{
            "updated_at": "2026-11-29T11:30:00-08:00",
            "mentions": {"GME": {"mentions": 3, "stage": "heating_up"}},
        }])
        self.assertFalse(unchanged[0]["stage_changed"])
        self.assertNotIn("←", format_ticker_block("hype_tape", unchanged[0]))


class ContractEmbedTests(unittest.TestCase):
    def test_contract_address_is_backticked_and_native_is_plain(self):
        payload = {
            "updated_at": "2026-11-29T14:14:17-08:00",
            "tickers": [
                _coin(1, "BONK", chain="Solana", contract_address=BONK_SOL,
                      cmc_url="https://coinmarketcap.com/currencies/bonk/"),
                _coin(2, "DOGE", chain="Native", contract_address=None, native=True),
                _coin(3, "OLD"),
            ],
        }
        msgs = build_board_messages("meme_pit", payload)
        self.assertTrue(message_within_limits(msgs[0]["embeds"]))
        body = msgs[0]["embeds"][1]["description"]
        blocks = body.split("\n\n")
        bonk = next(block for block in blocks if "BONK" in block)
        doge = next(block for block in blocks if "DOGE" in block)
        old = next(block for block in blocks if "OLD" in block)
        self.assertIn(f"Solana `{BONK_SOL}`", bonk)
        self.assertIn("https://coinmarketcap.com/currencies/bonk/", bonk)
        self.assertIn("Native", doge)
        self.assertNotIn("`", doge)
        self.assertNotIn("`", old)
        self.assertNotIn("None", old)

    def test_long_print_keeps_full_addresses_inside_limits(self):
        addr = BONK_SOL
        tickers = []
        for i in range(1, 9):
            tickers.append(_coin(
                i,
                "C" * 80 + str(i),
                chain="Solana",
                contract_address=addr,
                blurb="pump " * 200,
                hype_vs_reality_label="Volume leading the talk " * 12,
                risk_flags=[
                    {"label": "Extreme 24h pump — late, crowded, and fragile. " * 4},
                    {"label": "Thin liquidity — orders can slip hard. " * 4},
                ],
                talk={
                    "breadth_label": "Too little chatter to tell",
                    "stocktwits": {
                        "status": "ok",
                        "users": [{"username": "voice" * 8, "followers": 10, "posts": 2}] * 5,
                    },
                },
            ))
        msgs = build_board_messages("meme_pit", {
            "updated_at": "2026-11-29T14:14:17-08:00",
            "tickers": tickers,
        })
        embeds = msgs[0]["embeds"]
        self.assertTrue(message_within_limits(embeds))
        self.assertLessEqual(sum(embed_char_count(embed) for embed in embeds), EMBED_MESSAGE_LIMIT)
        text = _all_text(msgs)
        self.assertEqual(text.count(f"`{addr}`"), 8)
        self.assertEqual(text.count("`") % 2, 0)
        for embed in embeds:
            self.assertLessEqual(len(embed.get("description") or ""), 4096)
            self.assertLessEqual(len(embed.get("fields") or []), 25)
            self.assertNotIn(addr + "`" + addr, embed.get("description") or "")

    def test_overlong_description_is_rejected_by_the_limit_check(self):
        self.assertFalse(message_within_limits([{"description": "x" * 4097}]))
        self.assertFalse(message_within_limits([
            {"title": "t" * 257, "description": "ok"},
        ]))
        self.assertTrue(message_within_limits([
            {"description": "Solana `" + BONK_SOL + "`", "footer": {"text": FOOTER_TEXT}},
        ]))


if __name__ == "__main__":
    unittest.main()
