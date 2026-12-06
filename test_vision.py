#!/usr/bin/env python3
"""Curated My Vision banners, goal text, and sync mapping. No network."""

from __future__ import annotations

import json
import re
import struct
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BANNERS = (
    "home-office",
    "beach-villa",
    "penthouse-night",
    "mountain-cabin",
    "dream-home",
    "first-class",
)


def webp_size(path: Path) -> tuple[int, int]:
    data = path.read_bytes()
    if data[12:16] != b"VP8 ":
        raise AssertionError(f"{path.name} is not a lossy VP8 WebP")
    frame = data[20:]
    if frame[3:6] != b"\x9d\x01\x2a":
        raise AssertionError(f"{path.name} is missing the VP8 start code")
    width = struct.unpack_from("<H", frame, 6)[0] & 0x3FFF
    height = struct.unpack_from("<H", frame, 8)[0] & 0x3FFF
    return width, height


def jpeg_size(path: Path) -> tuple[int, int]:
    data = path.read_bytes()
    index = 2
    while index + 9 < len(data):
        if data[index] != 0xFF:
            index += 1
            continue
        marker = data[index + 1]
        if marker in (0xC0, 0xC1, 0xC2):
            height, width = struct.unpack_from(">HH", data, index + 5)
            return width, height
        if marker in (0xD8, 0xD9):
            index += 2
            continue
        length = struct.unpack_from(">H", data, index + 2)[0]
        index += 2 + length
    raise AssertionError(f"{path.name} has no JPEG frame")


class VisionTests(unittest.TestCase):
    def js(self, body: str):
        script = "const v = require('./assets/vision.js');\n" + body
        completed = subprocess.run(
            ["node", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        if completed.returncode != 0:
            self.fail(completed.stderr or completed.stdout)
        return json.loads(completed.stdout)

    def test_hub_keeps_vision_in_its_own_files(self) -> None:
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        css = (ROOT / "assets" / "site.css").read_text(encoding="utf-8")
        nav = (ROOT / "assets" / "site-nav.js").read_text(encoding="utf-8")
        vision_css = (ROOT / "assets" / "vision.css").read_text(encoding="utf-8")
        source = (ROOT / "assets" / "vision.js").read_text(encoding="utf-8")
        greeting = html.index('id="hub-greeting"')
        slot = html.index('id="my-vision"')
        subline = html.index('id="hub-subline"')
        self.assertLess(greeting, slot)
        self.assertLess(slot, subline)
        self.assertEqual(html.count('id="my-vision"'), 1)
        self.assertIn('href="assets/vision.css?v=', html)
        self.assertIn('src="assets/vision.js?v=', html)
        self.assertNotIn("vision-card", css)
        self.assertNotIn("my-vision", css)
        self.assertNotIn("vision", nav)
        self.assertIn("aspect-ratio: 16 / 9", vision_css)
        self.assertNotIn("aspect-ratio: 3 / 1", vision_css)
        self.assertIn("@media (max-width: 720px)", vision_css)
        self.assertNotIn("image.pollinations.ai", source)
        self.assertNotIn("Regenerate", source)
        self.assertNotIn("AI-generated", source)
        self.assertNotIn("free AI image service", source)
        self.assertEqual(re.findall(r"https?://[^\s\"'`]+", source), [])

    def test_curated_banners_are_small_srcset_files(self) -> None:
        folder = ROOT / "assets" / "vision"
        for name in BANNERS:
            wide = folder / f"{name}-1600.webp"
            phone = folder / f"{name}-800.webp"
            fallback = folder / f"{name}.jpg"
            self.assertEqual(webp_size(wide), (1600, 900))
            self.assertEqual(webp_size(phone), (800, 450))
            self.assertEqual(jpeg_size(fallback), (1280, 720))
            for path in (wide, phone, fallback):
                size = path.stat().st_size
                self.assertGreater(size, 8_000, path.name)
                self.assertLess(size, 180_000, path.name)
        data = self.js(
            r"""
            const files = v.bannerSources('beach-villa');
            process.stdout.write(JSON.stringify({
              ids: v.BANNERS.map(item => item.id),
              srcset: files.srcset,
              jpg: files.jpg,
              sizes: files.sizes,
              index: v.bannerIndex('first-class'),
              missing: v.bannerSources('nope')
            }));
            """
        )
        self.assertEqual(list(data["ids"]), list(BANNERS))
        self.assertIn("assets/vision/beach-villa-800.webp 800w", data["srcset"])
        self.assertIn("assets/vision/beach-villa-1600.webp 1600w", data["srcset"])
        self.assertEqual(data["jpg"], "assets/vision/beach-villa.jpg")
        self.assertIn("720px", data["sizes"])
        self.assertEqual(data["index"], 6)
        self.assertIsNone(data["missing"])

    def test_goal_is_optional_and_old_text_moves_into_it(self) -> None:
        data = self.js(
            r"""
            const dirty = '  <b>Buy a home</b> https://evil.test/x \u0000';
            const bag = {
              value: null,
              key: '',
              getItem: function () { return bag.value; },
              setItem: function (key, value) { bag.key = key; bag.value = value; }
            };
            const legacy = { text: ('Travel ' + 'word '.repeat(40)).trim(), seed: 8, updatedAt: '2026-12-06T01:00:00.000Z' };
            const migrated = v.normalizeVision(legacy);
            v.writeStored(bag, migrated);
            const view = v.present({
              banner: 'dream-home',
              goal: 'Travel',
              savedBanner: 'dream-home',
              savedGoal: 'Travel'
            });
            const fresh = v.present({ banner: 'dream-home', goal: 'Travel', savedBanner: 'beach-villa', savedGoal: 'Travel' });
            process.stdout.write(JSON.stringify({
              clean: v.sanitizeGoal(dirty),
              length: v.sanitizeGoal('a'.repeat(200)).length,
              travel: v.appendChip('', 'Travel'),
              added: v.appendChip('Quit my 9-5', 'Travel'),
              once: v.appendChip('Travel more', 'Travel'),
              full: v.appendChip('x'.repeat(115), 'Travel'),
              fits: v.appendChip('x'.repeat(110), 'Travel').length,
              banner: migrated.banner,
              goal: migrated.goal,
              goalLength: migrated.goal.length,
              key: bag.key,
              stored: v.readStored(bag),
              setLabel: view.setLabel,
              freshLabel: fresh.setLabel,
              goalLabel: view.goalLabel,
              placeholder: view.placeholder,
              alt: view.alt,
              swipeNext: v.swipeMove(-80, 10),
              swipePrev: v.swipeMove(80, 12),
              swipeTiny: v.swipeMove(-20, 0),
              swipeScroll: v.swipeMove(-80, 120),
              random: v.randomIndex(function () { return 0; })
            }));
            """
        )
        self.assertEqual(data["clean"], "Buy a home")
        self.assertNotIn("http", data["clean"])
        self.assertEqual(data["length"], 120)
        self.assertEqual(data["travel"], "Travel")
        self.assertEqual(data["added"], "Quit my 9-5, Travel")
        self.assertEqual(data["once"], "Travel more")
        self.assertEqual(len(data["full"]), 115)
        self.assertLessEqual(data["fits"], 120)
        self.assertEqual(data["banner"], "beach-villa")
        self.assertLessEqual(data["goalLength"], 120)
        self.assertTrue(data["goal"].startswith("Travel"))
        self.assertEqual(data["key"], "tsc-vision-v1")
        self.assertEqual(data["stored"]["banner"], "beach-villa")
        self.assertNotIn("seed", data["stored"])
        self.assertNotIn("text", data["stored"])
        self.assertEqual(data["setLabel"], "Saved")
        self.assertEqual(data["freshLabel"], "Set as my vision")
        self.assertEqual(data["goalLabel"], "My goal:")
        self.assertEqual(data["placeholder"], "…")
        self.assertIn("house", data["alt"].lower())
        self.assertEqual(data["swipeNext"], 1)
        self.assertEqual(data["swipePrev"], -1)
        self.assertEqual(data["swipeTiny"], 0)
        self.assertEqual(data["swipeScroll"], 0)
        self.assertEqual(data["random"], 0)

    def test_sync_stores_goal_in_text_and_banner_in_seed(self) -> None:
        data = self.js(
            r"""
            const stamp = '2026-12-06T01:00:00.000Z';
            const later = '2026-12-06T02:00:00.000Z';
            const row = v.visionToRemote('user-1', { banner: 'mountain-cabin', goal: '  Take care of family  ', updatedAt: stamp });
            const empty = v.visionToRemote('user-1', { banner: 'home-office', goal: '   ', updatedAt: stamp });
            const remote = v.visionFromRemote({ text: '<b>Travel</b>', seed: 2, updated_at: stamp });
            const old = v.visionFromRemote({ text: 'A quiet morning by the water', seed: 402657803, updated_at: stamp });
            const localWins = v.mergeVision(
              { banner: 'dream-home', goal: 'Travel', updatedAt: later },
              remote
            );
            const remoteWins = v.mergeVision(
              { banner: 'home-office', goal: 'Travel', updatedAt: stamp },
              { text: 'Buy a home', seed: 5, updated_at: later }
            );
            const cleared = v.mergeVision(
              { banner: 'home-office', goal: '', updatedAt: later },
              remote
            );
            const rewrite = v.mergeVision(
              { banner: 'beach-villa', goal: 'Travel', updatedAt: stamp },
              old
            );
            process.stdout.write(JSON.stringify({
              row: row,
              empty: empty,
              remoteBanner: remote.banner,
              remoteGoal: remote.goal,
              legacy: old.legacySeed,
              legacyBanner: old.banner,
              localBanner: localWins.vision.banner,
              localPush: localWins.push,
              remoteBannerWin: remoteWins.vision.banner,
              remoteGoalWin: remoteWins.vision.goal,
              remotePush: remoteWins.push,
              clear: cleared.clearCloud,
              clearPush: cleared.push,
              rewritePush: rewrite.push,
              rewriteBanner: rewrite.vision.banner
            }));
            """
        )
        self.assertEqual(data["row"]["text"], "Take care of family")
        self.assertEqual(data["row"]["seed"], 4)
        self.assertEqual(data["row"]["user_id"], "user-1")
        self.assertIsNone(data["empty"])
        self.assertEqual(data["remoteBanner"], "beach-villa")
        self.assertEqual(data["remoteGoal"], "Travel")
        self.assertTrue(data["legacy"])
        self.assertIn(data["legacyBanner"], BANNERS)
        self.assertEqual(data["localBanner"], "dream-home")
        self.assertTrue(data["localPush"])
        self.assertEqual(data["remoteBannerWin"], "dream-home")
        self.assertEqual(data["remoteGoalWin"], "Buy a home")
        self.assertFalse(data["remotePush"])
        self.assertTrue(data["clear"])
        self.assertFalse(data["clearPush"])
        self.assertTrue(data["rewritePush"])
        self.assertEqual(data["rewriteBanner"], "beach-villa")
        sql = (ROOT / "supabase" / "migrations" / "0003_vision.sql").read_text(encoding="utf-8")
        setup = (ROOT / "SETUP.md").read_text(encoding="utf-8")
        self.assertIn("char_length(text) between 1 and 300", sql)
        self.assertIn("seed between 1 and 2147483647", sql)
        self.assertIn("0003_vision.sql", setup)
        self.assertIn("banner number, 1 through 6", setup)


if __name__ == "__main__":
    unittest.main()
