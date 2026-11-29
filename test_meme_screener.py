#!/usr/bin/env python3
"""Tests for meme screener scoring, parsing, and flagging (no network)."""

import unittest

import pandas as pd

from meme_screener import (
    DENYLIST,
    as_int,
    compute_flags,
    compute_score,
    mention_growth,
    parse_apewisdom,
    rank_rows,
    session_stats,
)


class AsIntTests(unittest.TestCase):
    def test_int_and_numeric_string(self):
        self.assertEqual(as_int(12), 12)
        self.assertEqual(as_int("12"), 12)
        self.assertEqual(as_int("12.0"), 12)

    def test_missing_uses_default(self):
        self.assertEqual(as_int(None, 0), 0)
        self.assertIsNone(as_int(None, None))
        self.assertIsNone(as_int("", None))
        self.assertIsNone(as_int("nope", None))


class GrowthAndScoreTests(unittest.TestCase):
    def test_growth_vs_prior(self):
        self.assertEqual(mention_growth(10, 5), 1.0)
        self.assertEqual(mention_growth(5, 10), -0.5)
        self.assertEqual(mention_growth(8, 8), 0.0)

    def test_growth_when_no_prior_uses_current_count(self):
        self.assertEqual(mention_growth(5, None), 5.0)
        self.assertEqual(mention_growth(5, 0), 5.0)
        self.assertEqual(mention_growth(0, None), 0.0)

    def test_higher_mentions_score_higher(self):
        self.assertGreater(compute_score(40, 0.0, 1.0), compute_score(5, 0.0, 1.0))

    def test_growth_and_volume_boost_score(self):
        base = compute_score(10, 0.0, 1.0)
        self.assertGreater(compute_score(10, 1.0, 1.0), base)
        self.assertGreater(compute_score(10, 0.0, 3.0), base)

    def test_missing_volume_does_not_raise(self):
        self.assertIsInstance(compute_score(10, 0.5, None), float)


class FlagTests(unittest.TestCase):
    def test_surging_when_mentions_jump(self):
        self.assertIn("surging", compute_flags(8, 0.5, 1.0))
        self.assertIn("surging", compute_flags(3, 2.0, 1.0))
        self.assertNotIn("surging", compute_flags(8, 0.2, 1.0))
        self.assertNotIn("surging", compute_flags(2, 3.0, 1.0))

    def test_unusual_volume_threshold(self):
        self.assertIn("unusual_volume", compute_flags(10, 0.0, 2.0))
        self.assertNotIn("unusual_volume", compute_flags(10, 0.0, 1.99))
        self.assertNotIn("unusual_volume", compute_flags(10, 0.0, None))


class ParseTests(unittest.TestCase):
    def test_parses_and_filters_denylist(self):
        payload = {
            "results": [
                {"rank": 1, "ticker": "SPY", "name": "S&P 500", "mentions": 62,
                 "upvotes": 690, "rank_24h_ago": 2, "mentions_24h_ago": 48},
                {"rank": 2, "ticker": "gme", "name": "GameStop", "mentions": "5",
                 "upvotes": "256", "rank_24h_ago": "49", "mentions_24h_ago": "1"},
                {"rank": 3, "ticker": "YOU", "name": "CLEAR Secure", "mentions": 3,
                 "upvotes": 8, "rank_24h_ago": 22, "mentions_24h_ago": 5},
                {"rank": 4, "ticker": "DTE", "name": "DTE Energy", "mentions": 12,
                 "upvotes": 47, "rank_24h_ago": 9, "mentions_24h_ago": 12},
                {"rank": 5, "ticker": "NBIS", "name": "Nebius Group", "mentions": 14,
                 "upvotes": 31, "rank_24h_ago": 14, "mentions_24h_ago": 8},
                {"rank": 6, "ticker": "", "name": "blank", "mentions": 9},
                {"rank": 7, "ticker": "NOTATICKER", "name": "too long", "mentions": 9},
            ]
        }
        rows = parse_apewisdom(payload)
        tickers = [r["ticker"] for r in rows]
        self.assertEqual(tickers, ["GME", "NBIS"])
        gme = rows[0]
        self.assertEqual(gme["mentions"], 5)
        self.assertEqual(gme["mentions_24h_ago"], 1)
        self.assertEqual(gme["mention_growth"], 4.0)
        self.assertEqual(gme["upvotes"], 256)
        self.assertEqual(gme["wsb_rank"], 2)
        self.assertIn("SPY", DENYLIST)
        self.assertIn("DTE", DENYLIST)

    def test_duplicate_tickers_kept_once(self):
        payload = {
            "results": [
                {"ticker": "GME", "name": "GameStop", "mentions": 5, "mentions_24h_ago": 1},
                {"ticker": "GME", "name": "GameStop", "mentions": 9, "mentions_24h_ago": 1},
            ]
        }
        rows = parse_apewisdom(payload)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["mentions"], 5)


class RankTests(unittest.TestCase):
    def test_rank_orders_by_score_and_numbers_them(self):
        rows = [
            {"ticker": "AAA", "mentions": 10, "mention_growth": 0.0, "rel_volume": 1.0},
            {"ticker": "BBB", "mentions": 10, "mention_growth": 2.0, "rel_volume": 3.0},
            {"ticker": "CCC", "mentions": 40, "mention_growth": 0.0, "rel_volume": 1.0},
        ]
        ranked = rank_rows(rows)
        self.assertEqual([r["ticker"] for r in ranked], ["BBB", "CCC", "AAA"])
        self.assertEqual([r["rank"] for r in ranked], [1, 2, 3])
        self.assertIn("surging", ranked[0]["flags"])
        self.assertIn("unusual_volume", ranked[0]["flags"])


class SessionStatsTests(unittest.TestCase):
    def test_price_change_and_relative_volume(self):
        idx = pd.bdate_range("2026-10-26", periods=21)
        close = [10.0] * 20 + [11.0]
        volume = [1_000_000] * 20 + [3_000_000]
        frame = pd.DataFrame({"Close": close, "Volume": volume}, index=idx)
        stats = session_stats(frame)
        self.assertEqual(stats["price"], 11.0)
        self.assertEqual(stats["change_pct"], 10.0)
        self.assertEqual(stats["volume"], 3_000_000)
        self.assertEqual(stats["avg_volume_20d"], 1_000_000)
        self.assertEqual(stats["rel_volume"], 3.0)

    def test_empty_frame(self):
        stats = session_stats(pd.DataFrame())
        self.assertIsNone(stats["price"])
        self.assertIsNone(stats["rel_volume"])


if __name__ == "__main__":
    unittest.main()
