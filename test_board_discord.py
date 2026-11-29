#!/usr/bin/env python3
"""Tests for compact Discord board posts (no network, no webhooks)."""

import unittest
from datetime import datetime

from board_discord import (
    CONTENT_LIMIT,
    FOOTER_TEXT,
    POST_LIMIT,
    PT,
    build_board_content,
    build_board_messages,
    format_issued_pt,
    format_ticker_block,
    fmt_pct,
    fmt_price,
    mark_stage_changes,
)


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
        "hype_vs_reality_label": "Volume leading the tape",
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
        self.assertNotIn("embeds", msgs[0])
        text = msgs[0]["content"]
        self.assertLessEqual(len(text), CONTENT_LIMIT)
        self.assertIn("**The Hype Tape**", text)
        self.assertIn("Retail talk versus the tape", text)
        self.assertIn("PT", text)
        self.assertIn("Top 8", text)
        self.assertIn("https://winningedge24.github.io/tsc-tools/meme-screener/", text)
        self.assertIn("#1 T1", text)
        self.assertIn("Early buzz", text)
        self.assertIn("New today", text)
        self.assertIn("Talk without volume", text)
        self.assertIn("Broad crowd", text)
        self.assertIn("Hype 80", text)
        self.assertIn("Alice", text)
        self.assertIn("$26.34", text)
        self.assertIn("0.44× rel vol", text)
        self.assertIn("#8 T8", text)
        self.assertNotIn("#9 T9", text)
        self.assertNotIn("#10 T10", text)
        self.assertIn(FOOTER_TEXT, text)

    def test_meme_pit_includes_risk_and_crypto_stats(self):
        payload = {"updated_at": "2026-11-29T14:14:17-08:00", "tickers": [_coin(1, "SI")]}
        msgs = build_board_messages("meme_pit", payload)
        self.assertEqual(len(msgs), 1)
        text = msgs[0]["content"]
        self.assertIn("**The Meme Pit**", text)
        self.assertIn("On-chain heat versus the tape", text)
        self.assertIn("https://winningedge24.github.io/tsc-tools/meme-coins/", text)
        self.assertIn("SI", text)
        self.assertIn("Peak frenzy", text)
        self.assertIn("Extreme 24h pump", text)
        self.assertIn("+1066% 24h", text)
        self.assertIn("Turnover 4.56×", text)
        self.assertIn("$208.0M", text)
        self.assertIn(FOOTER_TEXT, text)
        self.assertLessEqual(len(text), CONTENT_LIMIT)

    def test_empty_payload_still_has_header(self):
        msgs = build_board_messages("hype_tape", {"updated_at": "2026-11-29T14:15:44-08:00", "tickers": []})
        self.assertEqual(len(msgs), 1)
        self.assertIn("**The Hype Tape**", msgs[0]["content"])
        self.assertIn("https://winningedge24.github.io/tsc-tools/meme-screener/", msgs[0]["content"])
        self.assertIn("No names", msgs[0]["content"])
        self.assertIn(FOOTER_TEXT, msgs[0]["content"])

    def test_respects_post_limit(self):
        payload = {"updated_at": "2026-11-29T14:15:44-08:00", "tickers": [_stock(i, f"T{i}") for i in range(1, 20)]}
        text = build_board_content("hype_tape", payload)
        for i in range(1, POST_LIMIT + 1):
            self.assertIn(f"#{i} T{i}", text)
        self.assertNotIn(f"#{POST_LIMIT + 1} T{POST_LIMIT + 1}", text)
        self.assertEqual(POST_LIMIT, 8)
        self.assertLessEqual(len(text), CONTENT_LIMIT)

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

    def test_content_fits_with_long_blurbs(self):
        rows = [_stock(i, f"T{i}", blurb="X" * 400, talk={"breadth_label": "Broad crowd", "stocktwits": {"status": "ok", "users": [{"username": "AliceVeryLongName", "followers": 1, "posts": 1}]}}) for i in range(1, 9)]
        text = build_board_content("hype_tape", {"updated_at": "2026-11-29T14:15:44-08:00", "tickers": rows})
        self.assertLessEqual(len(text), CONTENT_LIMIT)
        self.assertIn("**The Hype Tape**", text)
        self.assertIn(FOOTER_TEXT, text)
        self.assertIn("#8 T8", text)


if __name__ == "__main__":
    unittest.main()
