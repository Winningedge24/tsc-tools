#!/usr/bin/env python3
"""Tests for meme screener scoring, parsing, and flagging (no network)."""

import unittest

import pandas as pd

from datetime import datetime
from meme_screener import (
    DENYLIST,
    PT,
    annotate_rows,
    append_snapshot,
    as_int,
    compute_flags,
    compute_score,
    hype_meter,
    hype_vs_reality,
    is_new_today,
    mention_growth,
    mention_series,
    momentum_stage,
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



class StageAndTapeTests(unittest.TestCase):
    def test_cooling_off_when_mentions_drop(self):
        self.assertEqual(momentum_stage(40, -0.37, False, 40), "cooling_off")

    def test_early_buzz_for_small_rising_name(self):
        self.assertEqual(momentum_stage(5, 4.0, False, 40), "early_buzz")
        self.assertEqual(momentum_stage(8, 2.0, True, 40), "early_buzz")

    def test_heating_up_for_rising_established_name(self):
        self.assertEqual(momentum_stage(14, 0.75, False, 40), "heating_up")

    def test_peak_frenzy_for_loud_but_flattening_name(self):
        self.assertEqual(momentum_stage(15, 0.07, False, 40), "peak_frenzy")

    def test_hype_vs_reality_labels(self):
        self.assertEqual(hype_vs_reality(1.0, 2.4, 5.0), "volume_confirming")
        self.assertEqual(hype_vs_reality(1.0, 0.4, 1.0), "talk_without_volume")
        self.assertEqual(hype_vs_reality(-0.4, 0.8, -1.0), "hype_fading")
        self.assertEqual(hype_vs_reality(0.0, 2.5, 3.0), "volume_leading")
        self.assertEqual(hype_vs_reality(0.8, 1.5, -4.0), "talk_while_selling")

    def test_hype_meter_is_bounded(self):
        self.assertEqual(hype_meter(0), 0)
        self.assertGreater(hype_meter(10), hype_meter(4))
        self.assertLessEqual(hype_meter(80), 100)

    def test_new_today_needs_a_prior_day(self):
        now = datetime(2026, 11, 27, 10, 0, tzinfo=PT)
        history = [{"updated_at": "2026-11-26T12:30:00-08:00", "mentions": {"NVDA": 40, "GME": 1}}]
        self.assertTrue(is_new_today("BYND", history, now))
        self.assertFalse(is_new_today("NVDA", history, now))
        self.assertFalse(is_new_today("BYND", [], now))

    def test_mention_series_and_history_cap(self):
        history = [
            {"updated_at": "2026-11-25T10:00:00-08:00", "mentions": {"GME": 1}},
            {"updated_at": "2026-11-26T10:00:00-08:00", "mentions": {"GME": 2, "NVDA": 9}},
        ]
        self.assertEqual(mention_series("GME", history, 5), [1, 2, 5])
        self.assertEqual(mention_series("NEW", [], 8, mentions_24h_ago=2), [2, 8])
        out = append_snapshot(history, "2026-11-27T10:00:00-08:00", [{"ticker": "GME", "mentions": 5, "stage": "early_buzz"}])
        self.assertEqual(len(out), 3)
        self.assertEqual(out[-1]["mentions"]["GME"]["mentions"], 5)
        self.assertEqual(out[-1]["mentions"]["GME"]["stage"], "early_buzz")
        dict_history = [{"updated_at": "2026-11-26T10:00:00-08:00", "mentions": {"GME": {"mentions": 3, "stage": "heating_up"}}}]
        self.assertEqual(mention_series("GME", dict_history, 4), [3, 4])

    def test_annotate_adds_blurb_and_badges(self):
        now = datetime(2026, 11, 27, 10, 0, tzinfo=PT)
        history = [{"updated_at": "2026-11-26T12:30:00-08:00", "mentions": {"NVDA": 40}}]
        rows = rank_rows([
            {"ticker": "GME", "mentions": 5, "mention_growth": 4.0, "rel_volume": 0.4, "change_pct": -2.3, "name": "GameStop"},
        ])
        annotate_rows(rows, history, now)
        self.assertTrue(rows[0]["is_new"])
        self.assertEqual(rows[0]["stage"], "early_buzz")
        self.assertEqual(rows[0]["hype_vs_reality"], "talk_without_volume")
        self.assertIn("New to the tape", rows[0]["blurb"])
        self.assertEqual(rows[0]["mention_history"], [5])
        self.assertGreater(rows[0]["hype"], 0)


if __name__ == "__main__":
    unittest.main()
