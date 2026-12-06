#!/usr/bin/env python3
"""My Vision prompt, sanitizer, and banner fallback. No network."""

from __future__ import annotations

import json
import re
import subprocess
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent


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

    def test_hub_marks_the_vision_slot_without_shared_css(self) -> None:
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        css = (ROOT / "assets" / "site.css").read_text(encoding="utf-8")
        nav = (ROOT / "assets" / "site-nav.js").read_text(encoding="utf-8")
        vision_css = (ROOT / "assets" / "vision.css").read_text(encoding="utf-8")
        greeting = html.index('id="hub-greeting"')
        slot = html.index('id="my-vision"')
        subline = html.index('id="hub-subline"')
        self.assertLess(greeting, slot)
        self.assertLess(slot, subline)
        self.assertEqual(html.count('id="my-vision"'), 1)
        self.assertIn('href="assets/vision.css?v=', html)
        self.assertIn('src="assets/vision.js?v=', html)
        self.assertIn('src="assets/supabase-config.js?v=', html)
        self.assertIn('src="journal/sync.js?v=', html)
        self.assertNotIn("vision-card", css)
        self.assertNotIn("my-vision", css)
        self.assertNotIn("vision", nav)
        self.assertIn("aspect-ratio: 3 / 1", vision_css)
        self.assertIn("aspect-ratio: 16 / 9", vision_css)
        self.assertIn("@media (max-width: 720px)", vision_css)

    def test_prompt_is_a_short_sanitized_scene(self) -> None:
        data = self.js(
            r"""
            const dirty = '  <b>Buy a home</b>\n<script>alert(1)</script>  https://evil.test/secret  ';
            const words = new Array(80).fill('sunrise').join(' ');
            const prompt = v.buildImagePrompt(words);
            const scene = v.sceneFromVision(words);
            const url = v.imageRequestUrl(v.buildImagePrompt('A house by the sea'), 42);
            const empty = v.imageRequestUrl(v.buildImagePrompt('   <br> https://x.test  '), 9);
            process.stdout.write(JSON.stringify({
              clean: v.sanitizeVision(dirty),
              controls: v.sanitizeVision('Home\u0000\u0007 by the sea'),
              length: v.sanitizeVision('a'.repeat(500)).length,
              entities: v.sanitizeVision('&lt;script&gt;alert(1)&lt;/script&gt; Travel'),
              sceneLength: scene.length,
              sceneWords: scene.split(' ').every(word => word === 'sunrise'),
              prompt: prompt,
              suffix: prompt.endsWith(v.STYLE_SUFFIX),
              hard: v.sceneFromVision('a'.repeat(300)).length,
              url: url,
              empty: empty,
              alt: v.imageAlt('<b>A house by the sea</b>'),
              chips: v.CHIPS,
              travel: v.appendChip('', 'Travel'),
              added: v.appendChip('Quit my 9-5', 'Travel'),
              sentence: v.appendChip('I want a home.', 'Travel'),
              once: v.appendChip('Travel more', 'Travel'),
              full: v.appendChip('x'.repeat(294), 'Travel'),
              fits: v.appendChip('x'.repeat(290), 'Travel'),
              strippedChip: v.appendChip('Buy a home', '<b>Travel</b>'),
              copy: v.editorCopy()
            }));
            """
        )
        self.assertEqual(data["clean"], "Buy a home alert(1)")
        self.assertNotIn("<", data["clean"])
        self.assertNotIn("http", data["clean"])
        self.assertNotIn("evil.test", data["clean"])
        self.assertEqual(data["controls"], "Home by the sea")
        self.assertEqual(data["length"], 300)
        self.assertNotIn("<", data["entities"])
        self.assertNotIn("script", data["entities"])
        self.assertIn("Travel", data["entities"])
        self.assertLessEqual(data["sceneLength"], 140)
        self.assertGreater(data["sceneLength"], 40)
        self.assertTrue(data["sceneWords"])
        self.assertTrue(data["suffix"])
        self.assertLess(len(data["prompt"]), 300)
        self.assertNotIn("sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise sunrise", data["prompt"])
        self.assertEqual(data["hard"], 140)
        parsed = urlparse(data["url"])
        self.assertEqual(parsed.scheme, "https")
        self.assertEqual(parsed.netloc, "image.pollinations.ai")
        self.assertTrue(parsed.path.startswith("/prompt/"))
        query = parse_qs(parsed.query)
        self.assertEqual(query["width"], ["1600"])
        self.assertEqual(query["height"], ["500"])
        self.assertEqual(query["nologo"], ["true"])
        self.assertEqual(query["seed"], ["42"])
        self.assertIn("cinematic%20wide%20banner", data["url"])
        self.assertNotIn("<", data["url"])
        self.assertNotIn(" ", parsed.path)
        self.assertEqual(data["empty"], "")
        self.assertEqual(data["alt"], "Aspirational vision banner: A house by the sea")
        self.assertEqual(
            data["chips"],
            ["Quit my 9-5", "Travel", "Buy a home", "Take care of family", "Financial freedom"],
        )
        self.assertEqual(data["travel"], "Travel")
        self.assertEqual(data["added"], "Quit my 9-5, Travel")
        self.assertEqual(data["sentence"], "I want a home. Travel")
        self.assertEqual(data["once"], "Travel more")
        self.assertEqual(len(data["full"]), 294)
        self.assertTrue(data["fits"].endswith(", Travel"))
        self.assertLessEqual(len(data["fits"]), 300)
        self.assertEqual(data["strippedChip"], "Buy a home, Travel")
        self.assertEqual(data["copy"]["prompt"], "What does your life look like when trading works?")
        self.assertEqual(data["copy"]["saveLabel"], "Save")
        self.assertEqual(data["copy"]["editLabel"], "Edit")
        self.assertIn("free AI image service", data["copy"]["privacy"])
        self.assertIn("banner", data["copy"]["privacy"])

    def test_fallback_on_error_or_timeout(self) -> None:
        data = self.js(
            r"""
            const failed = v.bannerDecision({ status: 'error', elapsedMs: 10 });
            const waiting = v.bannerDecision({ status: 'loading', elapsedMs: v.IMAGE_TIMEOUT_MS - 1 });
            const timed = v.bannerDecision({ status: 'loading', elapsedMs: v.IMAGE_TIMEOUT_MS });
            const ready = v.bannerDecision({ status: 'loaded', elapsedMs: v.IMAGE_TIMEOUT_MS + 1000 });
            const fallback = v.present({ mode: 'saved', text: '  <i>Buy a home</i>  ', banner: failed });
            const image = v.present({ mode: 'saved', text: 'Buy a home', banner: ready });
            const shimmer = v.present({ mode: 'saved', text: 'Buy a home', banner: waiting });
            const editor = v.present({ mode: 'edit', text: 'Buy a home', banner: 'image' });
            process.stdout.write(JSON.stringify({
              failed, waiting, timed, ready,
              timeout: v.IMAGE_TIMEOUT_MS,
              overlay: fallback.overlayText,
              fallbackCaption: fallback.caption,
              fallbackNote: fallback.fallbackNote,
              fallbackCopy: fallback.copyText,
              showCaption: fallback.showCaption,
              showShimmer: fallback.showShimmer,
              imageCaption: image.caption,
              imageCopy: image.copyText,
              imageOverlay: image.overlayText,
              imageAlt: image.alt,
              shimmer: shimmer.showShimmer,
              editorBanner: editor.showBanner,
              editorSave: editor.showSave,
              editorEdit: editor.showEdit
            }));
            """
        )
        self.assertEqual(data["failed"], "fallback")
        self.assertEqual(data["waiting"], "loading")
        self.assertEqual(data["timed"], "fallback")
        self.assertEqual(data["ready"], "image")
        self.assertEqual(data["timeout"], 25000)
        self.assertEqual(data["overlay"], "Buy a home")
        self.assertEqual(data["fallbackCaption"], "")
        self.assertEqual(data["fallbackNote"], "Couldn't load a picture.")
        self.assertEqual(data["fallbackCopy"], "")
        self.assertFalse(data["showCaption"])
        self.assertFalse(data["showShimmer"])
        self.assertEqual(data["imageCaption"], "AI-generated image")
        self.assertEqual(data["imageCopy"], "Buy a home")
        self.assertEqual(data["imageOverlay"], "")
        self.assertIn("Buy a home", data["imageAlt"])
        self.assertTrue(data["shimmer"])
        self.assertFalse(data["editorBanner"])
        self.assertTrue(data["editorSave"])
        self.assertTrue(data["editorEdit"])

    def test_storage_and_sync_payload_keep_the_text_local(self) -> None:
        source = (ROOT / "assets" / "vision.js").read_text(encoding="utf-8")
        urls = re.findall(r"https?://[^\s\"'`]+", source)
        self.assertEqual(urls, ["https://image.pollinations.ai/prompt/"])
        for banned in ("fetch(", "sendBeacon", "XMLHttpRequest", "console.log", "console.info"):
            self.assertNotIn(banned, source)
        data = self.js(
            r"""
            const bag = {
              value: null,
              key: '',
              getItem: function () { return bag.value; },
              setItem: function (key, value) { bag.key = key; bag.value = value; }
            };
            const stamp = '2026-12-06T01:00:00.000Z';
            const later = '2026-12-06T02:00:00.000Z';
            v.writeStored(bag, { text: '<b>Travel</b>', seed: 7, updatedAt: stamp });
            const local = v.readStored(bag);
            const remoteWins = v.mergeVision(local, { text: 'Buy a home', seed: 3, updated_at: later });
            const localWins = v.mergeVision(
              { text: 'Travel', seed: 9, updatedAt: later },
              { text: 'Buy a home', seed: 3, updatedAt: stamp }
            );
            const row = v.visionToRemote('user-1', { text: '  Travel  ', seed: 9.8, updatedAt: stamp });
            const sameSeed = v.nextSeed(4, function () { return 0; });
            process.stdout.write(JSON.stringify({
              key: bag.key,
              stored: local,
              remoteText: remoteWins.vision.text,
              remotePush: remoteWins.push,
              localText: localWins.vision.text,
              localSeed: localWins.vision.seed,
              localPush: localWins.push,
              row: row,
              sameSeed: sameSeed,
              different: v.nextSeed(1, function () { return 0; })
            }));
            """
        )
        self.assertEqual(data["key"], "tsc-vision-v1")
        self.assertEqual(data["stored"]["text"], "Travel")
        self.assertEqual(data["stored"]["seed"], 7)
        self.assertEqual(data["remoteText"], "Buy a home")
        self.assertFalse(data["remotePush"])
        self.assertEqual(data["localText"], "Travel")
        self.assertEqual(data["localSeed"], 9)
        self.assertTrue(data["localPush"])
        self.assertEqual(data["row"]["user_id"], "user-1")
        self.assertEqual(data["row"]["text"], "Travel")
        self.assertEqual(data["row"]["seed"], 9)
        self.assertEqual(data["row"]["updated_at"], "2026-12-06T01:00:00.000Z")
        self.assertNotEqual(data["sameSeed"], 4)
        self.assertEqual(data["different"], 2)

    def test_migration_matches_journal_hardening(self) -> None:
        sql = (ROOT / "supabase" / "migrations" / "0003_vision.sql").read_text(encoding="utf-8")
        setup = (ROOT / "SETUP.md").read_text(encoding="utf-8")
        self.assertIn("create table public.visions", sql)
        self.assertIn("user_id uuid primary key references auth.users (id) on delete cascade", sql)
        self.assertIn("text text not null", sql)
        self.assertIn("seed integer not null", sql)
        self.assertIn("updated_at timestamptz not null default now()", sql)
        self.assertIn("enable row level security", sql)
        self.assertGreaterEqual(sql.count("(select auth.uid()) = user_id"), 5)
        self.assertIn("with check ((select auth.uid()) = user_id)", sql)
        self.assertIn("revoke all on table public.visions from authenticated", sql)
        self.assertIn("revoke all on table public.visions from anon", sql)
        self.assertIn("grant select, insert, update, delete on table public.visions to authenticated", sql)
        self.assertIsNone(re.search(r"grant\s+[^;]*\sto\s+anon", sql, flags=re.IGNORECASE))
        self.assertIn("0003_vision.sql", setup)
        self.assertIn("must be run", setup.lower())


if __name__ == "__main__":
    unittest.main()
