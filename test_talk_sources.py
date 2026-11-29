#!/usr/bin/env python3
"""Tests for Who's talking parsing and crowd-breadth logic (no network)."""

import unittest

from talk_sources import (
    crowd_breadth,
    parse_reddit_search,
    parse_stocktwits,
    stocktwits_matches,
    stocktwits_symbol,
    build_talk,
)


class SymbolTests(unittest.TestCase):
    def test_stocktwits_symbol(self):
        self.assertEqual(stocktwits_symbol("GME", "stock"), "GME")
        self.assertEqual(stocktwits_symbol("doge", "crypto"), "DOGE.X")
        self.assertEqual(stocktwits_symbol("PEPE.X", "crypto"), "PEPE.X")


class RedditParseTests(unittest.TestCase):
    def test_parses_top_posts_and_sub_mix(self):
        payload = {
            "data": {
                "children": [
                    {"data": {
                        "title": "GME to the moon",
                        "author": "alice",
                        "subreddit": "wallstreetbets",
                        "score": 120,
                        "num_comments": 40,
                        "created_utc": 1700000000,
                        "permalink": "/r/wallstreetbets/comments/abc/gme/",
                    }},
                    {"data": {
                        "title": "Another GME thread",
                        "author": "bob",
                        "subreddit": "Superstonk",
                        "score": 80,
                        "num_comments": 12,
                        "created_utc": 1700000100,
                        "permalink": "/r/Superstonk/comments/def/gme/",
                    }},
                    {"data": {
                        "title": "Third",
                        "author": "alice",
                        "subreddit": "wallstreetbets",
                        "score": 10,
                        "num_comments": 1,
                        "created_utc": 1700000200,
                        "permalink": "/r/wallstreetbets/comments/ghi/gme/",
                    }},
                    {"data": {
                        "title": "Fourth should be dropped from the shown list but still counted",
                        "author": "carol",
                        "subreddit": "stocks",
                        "score": 5,
                        "num_comments": 0,
                        "created_utc": 1700000300,
                        "permalink": "/r/stocks/comments/jkl/gme/",
                    }},
                    {"data": {"title": "", "author": "skip"}},
                ]
            }
        }
        parsed = parse_reddit_search(payload)
        self.assertEqual(len(parsed["posts"]), 3)
        self.assertEqual(parsed["posts"][0]["author"], "alice")
        self.assertEqual(parsed["posts"][0]["url"], "https://www.reddit.com/r/wallstreetbets/comments/abc/gme/")
        self.assertEqual(parsed["posts"][0]["score"], 120)
        self.assertEqual(parsed["posts"][0]["comments"], 40)
        mix = {m["name"]: m["posts"] for m in parsed["subreddit_mix"]}
        self.assertEqual(mix["wallstreetbets"], 2)
        self.assertEqual(mix["Superstonk"], 1)
        self.assertEqual(mix["stocks"], 1)
        self.assertEqual(parsed["authors"], ["alice", "bob", "alice", "carol"])


class StockTwitsParseTests(unittest.TestCase):
    def test_parses_sentiment_and_users(self):
        payload = {
            "symbol": {
                "symbol": "GME",
                "title": "GameStop Corp",
                "instrument_class": "Stock",
                "watchlist_count": 308193,
            },
            "messages": [
                {"body": "bull", "entities": {"sentiment": {"basic": "Bullish"}},
                 "user": {"username": "loud", "followers": 50}},
                {"body": "bull2", "entities": {"sentiment": {"basic": "Bullish"}},
                 "user": {"username": "loud", "followers": 50}},
                {"body": "bear", "entities": {"sentiment": {"basic": "Bearish"}},
                 "user": {"username": "quiet", "followers": 2000}},
                {"body": "meh", "entities": {},
                 "user": {"username": "third", "followers": 10}},
            ],
        }
        parsed = parse_stocktwits(payload)
        self.assertEqual(parsed["recent"], 4)
        self.assertEqual(parsed["bull"], 2)
        self.assertEqual(parsed["bear"], 1)
        self.assertEqual(parsed["unlabeled"], 1)
        self.assertEqual(parsed["watchers"], 308193)
        self.assertEqual(parsed["users"][0]["username"], "loud")
        self.assertEqual(parsed["users"][0]["posts"], 2)
        self.assertEqual(parsed["users"][1]["username"], "quiet")
        self.assertEqual(parsed["users"][1]["followers"], 2000)
        self.assertEqual(parsed["url"], "https://stocktwits.com/symbol/GME")
        self.assertEqual(parsed["authors"].count("loud"), 2)

    def test_matches_reject_collisions(self):
        siren = {"instrument_class": "CRYPTO", "symbol": "SI.X", "title": "Siren"}
        self.assertFalse(stocktwits_matches(siren, "SI", "Super Iguana", "crypto"))
        pepe = {"instrument_class": "CRYPTO", "symbol": "PEPE.X", "title": "Pepe"}
        self.assertTrue(stocktwits_matches(pepe, "PEPE", "Pepe", "crypto"))
        gme = {"instrument_class": "Stock", "symbol": "GME", "title": "GameStop Corp"}
        self.assertTrue(stocktwits_matches(gme, "GME", "GameStop", "stock"))
        self.assertFalse(stocktwits_matches(pepe, "PEPE", "Pepe", "stock"))
        pengu = {"instrument_class": "CRYPTO", "symbol": "PENGU.X", "title": "Pudgy Penguins"}
        self.assertTrue(stocktwits_matches(pengu, "PENGU", "Pudgy Penguins", "crypto"))


class BreadthTests(unittest.TestCase):
    def test_too_thin(self):
        self.assertEqual(crowd_breadth(["a", "b", "a"]), ("too_thin", "Too little chatter to tell"))

    def test_one_loud_account(self):
        authors = ["loud"] * 6 + ["b", "c"]
        self.assertEqual(crowd_breadth(authors)[0], "one_loud_account")
        self.assertEqual(crowd_breadth(authors)[1], "One loud account")

    def test_broad_crowd(self):
        authors = [f"u{i}" for i in range(12)]
        self.assertEqual(crowd_breadth(authors), ("broad_crowd", "Broad crowd"))

    def test_handful(self):
        authors = ["a", "a", "b", "b", "c", "d"]
        self.assertEqual(crowd_breadth(authors)[0], "handful")

    def test_build_talk_strips_internal_authors(self):
        reddit = {
            "status": "ok",
            "posts": [{"title": "Hi", "author": "alice", "subreddit": "stocks", "url": "https://x", "score": 1, "comments": 0}],
            "subreddit_mix": [{"name": "stocks", "posts": 1}],
            "authors": ["alice", "bob", "carol", "dave"],
        }
        st = {
            "status": "ok",
            "recent": 4,
            "bull": 3,
            "bear": 0,
            "unlabeled": 1,
            "users": [{"username": "alice", "followers": 10, "posts": 1}],
            "authors": ["alice", "erin", "frank", "gina"],
        }
        talk = build_talk("GME", "GameStop", "stock", reddit, st)
        self.assertEqual(talk["breadth"], "broad_crowd")
        self.assertNotIn("authors", talk["reddit"])
        self.assertNotIn("authors", talk["stocktwits"])
        self.assertEqual(talk["reddit"]["subreddit_mix"][0]["name"], "stocks")


if __name__ == "__main__":
    unittest.main()
