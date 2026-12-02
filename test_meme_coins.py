#!/usr/bin/env python3
"""Tests for The Meme Pit scoring, parsing, and flags (no network)."""

import unittest
from datetime import datetime, timedelta

from meme_coins import (
    PT,
    annotate_rows,
    append_snapshot,
    as_int,
    attach_platform_contracts,
    choose_primary_contract,
    compute_score,
    extract_cmc_url,
    hype_meter,
    hype_vs_reality,
    is_new_today,
    keep_dex_row,
    looks_like_address,
    mention_growth,
    merge_rows,
    momentum_stage,
    parse_apewisdom_crypto,
    parse_coingecko_markets,
    parse_coingecko_platform_list,
    parse_coingecko_trending,
    parse_dex_boosts,
    parse_dex_pair,
    risk_flags,
    turnover,
    volume_ago_near_24h,
    volume_change,
)

PEPE_ETH = "0x6982508145454ce325ddbe47a25d4ec3d2311933"
PEPE_BSC = "0x25d887ce7a35172c62febfd67a1856f20faebb00"
BONK_SOL = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"
WIF_SOL = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"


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
        self.assertEqual(pair["chain"], "Solana")
        self.assertIsNone(pair["contract_address"])
        self.assertEqual(pair["txns_24h"], 150)
        self.assertEqual(pair["change_24h"], 196)
        self.assertTrue(keep_dex_row(pair))
        real = parse_dex_pair({
            "chainId": "solana",
            "url": "https://dexscreener.com/solana/xyz",
            "baseToken": {"address": BONK_SOL, "name": "Bonk", "symbol": "BONK"},
            "priceUsd": "0.00002",
            "volume": {"h24": 2_000_000},
            "priceChange": {"h24": 4},
            "liquidity": {"usd": 500_000},
            "marketCap": 1_000_000,
            "info": {"websites": [{"url": "https://coinmarketcap.com/currencies/bonk/"}]},
        })
        self.assertEqual(real["contract_address"], BONK_SOL)
        self.assertEqual(real["chain"], "Solana")
        self.assertEqual(real["cmc_url"], "https://coinmarketcap.com/currencies/bonk/")
        bsc = parse_dex_pair({
            "chainId": "bsc",
            "baseToken": {"address": PEPE_BSC, "name": "Pepe", "symbol": "PEPE"},
            "priceUsd": "0.00001",
            "volume": {"h24": 50_000},
            "liquidity": {"usd": 40_000},
            "marketCap": 2_000_000,
        })
        self.assertEqual(bsc["chain"], "BNB")
        self.assertEqual(bsc["contract_address"], PEPE_BSC)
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


class ContractAddressTests(unittest.TestCase):
    def test_address_shapes(self):
        self.assertTrue(looks_like_address(PEPE_ETH))
        self.assertTrue(looks_like_address(BONK_SOL))
        self.assertTrue(looks_like_address("T" + "1" * 33))
        self.assertFalse(looks_like_address("Abc"))
        self.assertFalse(looks_like_address("0x1234"))
        self.assertFalse(looks_like_address("Native"))
        self.assertFalse(looks_like_address(""))
        self.assertFalse(looks_like_address(None))

    def test_primary_contract_and_native_coin(self):
        pepe = choose_primary_contract(
            platforms={
                "ethereum": PEPE_ETH,
                "binance-smart-chain": PEPE_BSC,
            },
        )
        self.assertEqual(pepe["chain"], "Ethereum")
        self.assertEqual(pepe["contract_address"], PEPE_ETH)
        self.assertFalse(pepe["native"])

        # asset_platform_id wins even when it is not the first key.
        bridged_first = choose_primary_contract(
            platforms={"binance-smart-chain": PEPE_BSC, "ethereum": PEPE_ETH},
            asset_platform_id="ethereum",
        )
        self.assertEqual(bridged_first["contract_address"], PEPE_ETH)
        self.assertEqual(bridged_first["chain"], "Ethereum")

        detail = choose_primary_contract(
            detail_platforms={
                "solana": {"decimal_place": 5, "contract_address": BONK_SOL},
                "ethereum": {"decimal_place": 5, "contract_address": PEPE_ETH},
            },
            asset_platform_id="solana",
        )
        self.assertEqual(detail["chain"], "Solana")
        self.assertEqual(detail["contract_address"], BONK_SOL)

        doge = choose_primary_contract(platforms={})
        self.assertEqual(doge["chain"], "Native")
        self.assertIsNone(doge["contract_address"])
        self.assertTrue(doge["native"])
        blank = choose_primary_contract(platforms={"": ""})
        self.assertTrue(blank["native"])
        self.assertIsNone(blank["contract_address"])
        detail_blank = choose_primary_contract(
            detail_platforms={"": {"decimal_place": None, "contract_address": ""}},
            asset_platform_id=None,
        )
        self.assertTrue(detail_blank["native"])

        # A bad primary address is omitted. A different chain is not filled in.
        self.assertIsNone(choose_primary_contract(
            platforms={"ethereum": "not-an-address", "solana": BONK_SOL},
            asset_platform_id="ethereum",
        ))
        self.assertIsNone(choose_primary_contract(
            platforms={"solana": BONK_SOL},
            asset_platform_id="ethereum",
        ))
        self.assertIsNone(choose_primary_contract(platforms={"ethereum": "Abc"}))
        self.assertIsNone(choose_primary_contract())

    def test_platform_list_and_merge(self):
        index = parse_coingecko_platform_list([
            {"id": "pepe", "symbol": "pepe", "platforms": {"ethereum": PEPE_ETH, "avalanche": "0xa659d083b677d6bffe1cb704e1473b896727be6d"}},
            {"id": "dogecoin", "symbol": "doge", "platforms": {}},
            {
                "id": "mystery",
                "platforms": {"ethereum": PEPE_ETH},
                "links": {"homepage": ["https://coinmarketcap.com/currencies/pepe/"]},
            },
            {"id": "skip-me", "platforms": {"solana": BONK_SOL}},
            {"id": "broken", "platforms": {"ethereum": "nope"}},
        ], only_ids={"pepe", "dogecoin", "mystery", "broken"})
        self.assertNotIn("skip-me", index)
        self.assertNotIn("broken", index)
        self.assertEqual(index["pepe"]["contract_address"], PEPE_ETH)
        self.assertTrue(index["dogecoin"]["native"])
        self.assertEqual(index["mystery"]["cmc_url"], "https://coinmarketcap.com/currencies/pepe/")

        cg = parse_coingecko_markets([
            {"id": "pepe", "symbol": "pepe", "name": "Pepe", "current_price": 1e-5, "total_volume": 10, "market_cap": 100},
            {"id": "dogecoin", "symbol": "doge", "name": "Dogecoin", "current_price": 0.1, "total_volume": 10, "market_cap": 100},
            {"id": "fresh", "symbol": "fresh", "name": "Fresh Coin", "current_price": 0.2, "total_volume": 10, "market_cap": 100},
        ])
        attach_platform_contracts(cg, index)
        dex = [parse_dex_pair({
            "chainId": "solana",
            "baseToken": {"address": WIF_SOL, "name": "Dogecoin", "symbol": "DOGE"},
            "priceUsd": "0.1",
            "volume": {"h24": 80_000},
            "liquidity": {"usd": 40_000},
            "marketCap": 1_000_000,
        }), parse_dex_pair({
            "chainId": "base",
            "baseToken": {"address": "0x1111111111111111111111111111111111111111", "name": "Fresh Coin", "symbol": "FRESH"},
            "priceUsd": "0.2",
            "volume": {"h24": 80_000},
            "liquidity": {"usd": 40_000},
            "marketCap": 1_000_000,
            "info": {"socials": [{"url": "https://www.coinmarketcap.com/currencies/fresh-coin"}]},
        })]
        merged = merge_rows(cg, dex, {}, {})
        by_symbol = {row["symbol"]: row for row in merged}
        self.assertEqual(by_symbol["PEPE"]["contract_address"], PEPE_ETH)
        self.assertEqual(by_symbol["PEPE"]["chain"], "Ethereum")
        self.assertEqual(by_symbol["DOGE"]["chain"], "Native")
        self.assertIsNone(by_symbol["DOGE"]["contract_address"])
        self.assertTrue(by_symbol["DOGE"]["native"])
        self.assertNotEqual(by_symbol["DOGE"].get("contract_address"), WIF_SOL)
        self.assertEqual(by_symbol["FRESH"]["contract_address"], "0x1111111111111111111111111111111111111111")
        self.assertEqual(by_symbol["FRESH"]["chain"], "Base")
        self.assertEqual(by_symbol["FRESH"]["cmc_url"], "https://coinmarketcap.com/currencies/fresh-coin/")
        self.assertEqual(by_symbol["FRESH"]["source"], "both")

    def test_cmc_url_is_not_guessed(self):
        self.assertIsNone(extract_cmc_url("pepe"))
        self.assertIsNone(extract_cmc_url({"id": "dogecoin", "web_slug": "dogecoin"}))
        self.assertIsNone(extract_cmc_url("https://coinmarketcap.com/search/?q=pepe"))
        self.assertIsNone(extract_cmc_url({"homepage": "https://pepe.vip"}))
        self.assertEqual(
            extract_cmc_url({"chat_url": ["see https://coinmarketcap.com/currencies/pepe/?utm=1"]}),
            "https://coinmarketcap.com/currencies/pepe/",
        )


if __name__ == "__main__":
    unittest.main()
