#!/usr/bin/env python3
"""Tests for The Meme Pit scoring, parsing, and flags (no network)."""

import unittest
from datetime import datetime, timedelta

from meme_coins import (
    PT,
    annotate_rows,
    append_snapshot,
    as_int,
    compute_score,
    hype_meter,
    hype_vs_reality,
    is_new_today,
    keep_dex_row,
    mention_growth,
    momentum_stage,
    parse_apewisdom_crypto,
    parse_coingecko_markets,
    parse_coingecko_trending,
    parse_dex_boosts,
    parse_dex_pair,
    risk_flags,
    turnover,
    volume_ago_near_24h,
    volume_change,
)


class CoerceTests(unittest.TestCase):
    def test_as_int_and_turnover(self):
        self.assertEqual(as_int("12"), 12)
        self.assertEqual(turnover(2_000_000, 1_000_000), 2.0)
        self.assertIsNone(turnover(100, 0))
        self.assertIsNone(turnover(None, 1000))

    def test_volume_and_mention_growth(self):
        self.assertEqual(volume_change(150, 100), 0.5)
        self.assertIsNone(volume_change(150, None))
        self.assertEqual(mention_growth(10, 5), 1.0)
        self.assertEqual(mention_growth(5, None), 5.0)


class ScoreAndStageTests(unittest.TestCase):
    def test_score_rewards_volume_trend_and_pumps(self):
        quiet = compute_score(1_000_000, 0.05, 1.0, 0.2, None, 0, 0.0, 0, None)
        loud = compute_score(80_000_000, 1.2, 40.0, 8.0, 1, 20, 1.0, 200, 0.8)
        self.assertGreater(loud, quiet)
        self.assertGreater(hype_meter(loud), hype_meter(quiet))
        self.assertEqual(hype_meter(0), 0)
        self.assertLessEqual(hype_meter(80), 100)

    def test_stages(self):
        self.assertEqual(momentum_stage(-25, -4, 0.2, False, 1e9, 0.0), "cooling_off")
        self.assertEqual(momentum_stage(120, 10, 3.0, False, 2e6, 0.0), "peak_frenzy")
        self.assertEqual(momentum_stage(40, 6, 0.3, True, 800_000, 0.0), "early_buzz")
        self.assertEqual(momentum_stage(18, 2, 0.2, False, 2e8, 0.8), "heating_up")
        self.assertEqual(momentum_stage(0.7, 0.1, 0.04, False, 8e9, 0.0), "cooling_off")


class TapeAndRiskTests(unittest.TestCase):
    def test_hype_vs_reality(self):
        self.assertEqual(hype_vs_reality(1, 0.0, 0, 0.8, 0.6, 12.0, 2_000_000), "volume_confirming")
        self.assertEqual(hype_vs_reality(2, 1.0, 0, 0.02, None, 5.0, 2_000_000), "talk_without_volume")
        self.assertEqual(hype_vs_reality(None, 0.0, 0, 1.0, 0.8, 20.0, 2_000_000), "volume_leading")
        self.assertEqual(hype_vs_reality(None, 0.0, 0, 0.2, -0.2, -18.0, 2_000_000), "hype_fading")
        self.assertEqual(hype_vs_reality(None, 0.0, 80, 0.5, None, 80.0, 40_000), "thin_tape")

    def test_risk_flags(self):
        ids = {f["id"] for f in risk_flags(400_000, 20_000, 150)}
        self.assertIn("tiny_cap", ids)
        self.assertIn("thin_liquidity", ids)
        self.assertIn("extreme_pump", ids)
        self.assertEqual(risk_flags(8_000_000_000, None, 0.7), [])
        labels = [f["label"] for f in risk_flags(400_000, 20_000, 150)]
        self.assertTrue(all(label[0].isupper() or "—" in label for label in labels))


class ParseTests(unittest.TestCase):
    def test_parse_coingecko_markets(self):
        payload = [{
            "id": "pepe",
            "symbol": "pepe",
            "name": "Pepe",
            "current_price": 3.41e-6,
            "market_cap": 1_433_082_004,
            "total_volume": 268_842_337,
            "price_change_percentage_1h_in_currency": -0.8,
            "price_change_percentage_24h_in_currency": 1.8,
            "price_change_percentage_7d_in_currency": 3.0,
        }, {
            "id": "bad",
            "symbol": "bad",
            "name": "Bad",
            "current_price": None,
        }]
        rows = parse_coingecko_markets(payload)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["id"], "cg:pepe")
        self.assertEqual(rows[0]["symbol"], "PEPE")
        self.assertAlmostEqual(rows[0]["turnover"], 268_842_337 / 1_433_082_004, places=4)

    def test_parse_trending_and_apewisdom(self):
        ranks = parse_coingecko_trending({
            "coins": [
                {"item": {"id": "pepe-intelligence", "score": 0}},
                {"item": {"id": "pepe", "score": 5}},
            ]
        })
        self.assertEqual(ranks["pepe-intelligence"], 1)
        self.assertEqual(ranks["pepe"], 6)
        mentions = parse_apewisdom_crypto({
            "results": [
                {"ticker": "DOGE.X", "mentions": "12", "mentions_24h_ago": "6"},
                {"ticker": "BTC.X", "mentions": 138, "mentions_24h_ago": 128},
                {"ticker": "YOU.X", "mentions": 2},
            ]
        })
        self.assertEqual(mentions["DOGE"]["mentions"], 12)
        self.assertEqual(mentions["DOGE"]["mention_growth"], 1.0)
        self.assertIn("BTC", mentions)
        self.assertEqual(mentions["YOU"]["mentions"], 2)

    def test_parse_dex_boosts_and_pair(self):
        boosts = parse_dex_boosts([
            {"chainId": "solana", "tokenAddress": "Abc", "totalAmount": 500, "url": "https://x"},
            {"chainId": "solana", "tokenAddress": "Abc", "totalAmount": 10},
        ])
        self.assertEqual(len(boosts), 1)
        self.assertEqual(boosts[0]["boosts"], 500)
        pair = parse_dex_pair({
            "chainId": "solana",
            "url": "https://dexscreener.com/solana/xyz",
            "baseToken": {"address": "Abc", "name": "Steady", "symbol": "STEADY"},
            "priceUsd": "0.00065",
            "txns": {"h24": {"buys": 80, "sells": 70}},
            "volume": {"h24": 884000},
            "priceChange": {"h1": 4.3, "h24": 196},
            "liquidity": {"usd": 114705},
            "marketCap": 645556,
            "boosts": {"active": 500},
        }, boosts=500)
        self.assertEqual(pair["id"], "dex:solana:Abc")
        self.assertEqual(pair["txns_24h"], 150)
        self.assertEqual(pair["change_24h"], 196)
        self.assertTrue(keep_dex_row(pair))
        self.assertFalse(keep_dex_row({"liquidity_usd": 100, "volume_24h": 100}))
        self.assertFalse(keep_dex_row({"symbol": "BTC", "liquidity_usd": 200_000, "volume_24h": 200_000}))
        self.assertFalse(keep_dex_row({"symbol": "SIS", "liquidity_usd": 2_000, "volume_24h": 2_000_000}))


class HistoryTests(unittest.TestCase):
    def test_new_today_and_volume_lookback(self):
        now = datetime(2026, 11, 29, 13, 0, tzinfo=PT)
        history = [{
            "updated_at": "2026-11-28T12:00:00-08:00",
            "coins": {"cg:pepe": {"price": 3e-6, "volume": 100_000_000}},
        }]
        self.assertTrue(is_new_today("dex:solana:Abc", history, now))
        self.assertFalse(is_new_today("cg:pepe", history, now))
        self.assertFalse(is_new_today("cg:pepe", [], now))
        self.assertEqual(volume_ago_near_24h("cg:pepe", history, now), 100_000_000)
        # Too recent to count as 24h ago
        recent = [{
            "updated_at": (now - timedelta(hours=2)).isoformat(timespec="seconds"),
            "coins": {"cg:pepe": {"price": 3e-6, "volume": 1}},
        }]
        self.assertIsNone(volume_ago_near_24h("cg:pepe", recent, now))

    def test_annotate_extreme_pump_and_history_append(self):
        now = datetime(2026, 11, 29, 13, 0, tzinfo=PT)
        history = [{
            "updated_at": "2026-11-28T12:00:00-08:00",
            "coins": {},
        }]
        rows = [{
            "id": "cg:si",
            "symbol": "SI",
            "name": "Super Iguana",
            "price": 0.04,
            "change_1h": 47.0,
            "change_24h": 1066.0,
            "volume_24h": 208_000_000,
            "market_cap": 45_000_000,
            "turnover": 208_000_000 / 45_000_000,
            "mentions": 0,
            "mention_growth": 0.0,
            "trending_rank": None,
            "boosts": 0,
            "liquidity_usd": None,
        }]
        annotate_rows(rows, history, now)
        self.assertEqual(rows[0]["rank"], 1)
        self.assertEqual(rows[0]["stage"], "peak_frenzy")
        self.assertTrue(rows[0]["is_new"])
        ids = {f["id"] for f in rows[0]["risk_flags"]}
        self.assertIn("extreme_pump", ids)
        self.assertIn("pump", rows[0]["blurb"].lower())
        out = append_snapshot([], now.isoformat(timespec="seconds"), rows)
        self.assertEqual(out[-1]["coins"]["cg:si"]["volume"], 208_000_000)


if __name__ == "__main__":
    unittest.main()
