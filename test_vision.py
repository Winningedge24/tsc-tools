#!/usr/bin/env python3
"""Thin hub vision banner and Discord login. No network."""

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
    "yacht",
    "family-dinner",
    "coastal-drive",
    "city-balcony",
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
        if (data[index] != 0xFF):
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

    def test_banner_stays_in_its_own_files(self) -> None:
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
        self.assertNotIn("vision-banner", css)
        self.assertNotIn("my-vision", css)
        self.assertNotIn("vision", nav)
        self.assertIn("aspect-ratio: 5 / 1", vision_css)
        self.assertIn("max-height: 250px", vision_css)
        self.assertIn("aspect-ratio: 3 / 1", vision_css)
        self.assertIn("object-fit: cover", vision_css)
        self.assertIn("@media (max-width: 768px)", vision_css)
        self.assertIn("opacity 1.2s", vision_css)
        self.assertIn("prefers-reduced-motion", vision_css)
        for banned in (
            "image.pollinations.ai",
            "My goal",
            "Set as my vision",
            "vision-chip",
            "vision-login",
            "Log in with Discord",
            "Regenerate",
            ".from(",
            "upsert",
        ):
            self.assertNotIn(banned, source)
        self.assertEqual(re.findall(r"https?://[^\s)\"']+", source), [])
        self.assertIn("flex-wrap: nowrap", css)
        self.assertIn(".site-auth-login", css)
        self.assertIn("body.has-site-auth #sign-in-discord", css)
        self.assertIn("body.app-phone .site-auth-login", css)
        self.assertIn("Log in with Discord", nav)

    def test_ten_banners_use_the_same_srcset_sizes(self) -> None:
        folder = ROOT / "assets" / "vision"
        for name in BANNERS:
            wide = folder / f"{name}-1600.webp"
            phone = folder / f"{name}-800.webp"
            fallback = folder / f"{name}.jpg"
            self.assertEqual(webp_size(wide), (1600, 900), name)
            self.assertEqual(webp_size(phone), (800, 450), name)
            self.assertEqual(jpeg_size(fallback), (1280, 720), name)
            for path in (wide, phone, fallback):
                size = path.stat().st_size
                self.assertGreater(size, 8_000, path.name)
                self.assertLess(size, 180_000, path.name)
        data = self.js(
            r"""
            const files = v.bannerSources('yacht');
            const view = v.present({ index: 6 });
            process.stdout.write(JSON.stringify({
              ids: v.BANNERS.map(item => item.id),
              srcset: files.srcset,
              jpg: files.jpg,
              focus: v.BANNERS.map(item => item.focus),
              view: view,
              rotate: v.ROTATE_MS,
              swipeNext: v.swipeMove(-70, 8),
              swipePrev: v.swipeMove(70, 4),
              swipeTiny: v.swipeMove(12, 0),
              swipeScroll: v.swipeMove(-80, 100)
            }));
            """
        )
        self.assertEqual(list(data["ids"]), list(BANNERS))
        self.assertEqual(len(data["ids"]), 10)
        self.assertIn("assets/vision/yacht-800.webp 800w", data["srcset"])
        self.assertIn("assets/vision/yacht-1600.webp 1600w", data["srcset"])
        self.assertEqual(data["jpg"], "assets/vision/yacht.jpg")
        self.assertTrue(all(item.startswith("center ") for item in data["focus"]))
        self.assertEqual(data["view"]["tagline"], "Trade for the life you want")
        self.assertEqual(data["view"]["banner"], "yacht")
        self.assertEqual(data["view"]["dotCount"], 10)
        self.assertNotIn("loginLabel", data["view"])
        self.assertEqual(data["rotate"], 6000)
        self.assertEqual(data["swipeNext"], 1)
        self.assertEqual(data["swipePrev"], -1)
        self.assertEqual(data["swipeTiny"], 0)
        self.assertEqual(data["swipeScroll"], 0)

    def test_header_login_uses_the_allowed_redirect(self) -> None:
        script = (
            "const auth = require('./assets/site-nav.js');\n"
            "const v = require('./assets/vision.js');\n"
            "function go(origin, path) {\n"
            "  return auth.loginRedirect({ origin: origin, pathname: path });\n"
            "}\n"
            "const bag = {\n"
            "  raw: JSON.stringify({ text: 'Quit my 9-5', seed: 9, banner: 'yacht', goal: 'Travel' }),\n"
            "  getItem: function () { return bag.raw; },\n"
            "  setItem: function () { throw new Error('should not write'); }\n"
            "};\n"
            "process.stdout.write(JSON.stringify({\n"
            "  hub: go('https://winningedge24.github.io', '/tsc-tools/'),\n"
            "  index: go('https://winningedge24.github.io', '/tsc-tools/index.html'),\n"
            "  journal: go('https://winningedge24.github.io', '/tsc-tools/journal/'),\n"
            "  journalFile: go('https://winningedge24.github.io', '/tsc-tools/journal/index.html'),\n"
            "  localJournal: go('http://127.0.0.1:8000', '/journal/'),\n"
            "  root: go('http://localhost:8000', '/'),\n"
            "  empty: go('', '/'),\n"
            "  allowed: auth.ALLOWED_REDIRECTS,\n"
            "  menu: auth.present({ signedIn: true }).items,\n"
            "  loggedOut: auth.present({}).showLogin,\n"
            "  legacy: v.ignoreLegacy(bag)\n"
            "}));\n"
        )
        completed = subprocess.run(
            ["node", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        if completed.returncode != 0:
            self.fail(completed.stderr or completed.stdout)
        data = json.loads(completed.stdout)
        self.assertEqual(data["hub"], "https://winningedge24.github.io/tsc-tools/journal/")
        self.assertEqual(data["index"], "https://winningedge24.github.io/tsc-tools/journal/")
        self.assertEqual(data["journal"], "https://winningedge24.github.io/tsc-tools/journal/")
        self.assertEqual(data["journalFile"], "https://winningedge24.github.io/tsc-tools/journal/index.html")
        self.assertEqual(data["localJournal"], "http://127.0.0.1:8000/journal/")
        self.assertEqual(data["root"], "http://localhost:8000/journal/")
        self.assertEqual(data["empty"], "")
        self.assertNotIn("https://winningedge24.github.io/tsc-tools/", data["allowed"])
        self.assertIn("https://winningedge24.github.io/tsc-tools/journal/", data["allowed"])
        self.assertEqual(data["menu"], ["Journal", "Sync status", "Sign out"])
        self.assertTrue(data["loggedOut"])
        self.assertIsNone(data["legacy"])


if __name__ == "__main__":
    unittest.main()
