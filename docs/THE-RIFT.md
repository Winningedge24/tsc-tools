# The Rift — Founders collection

This feature is desktop-only. The existing TradePortals homepage, account auth,
credit ledger, chart widgets, native trading workspace and profile remain the
sources of truth. The seven design previews are **Cosmic Huss**, **67: Glitch in
the Universe**, **Black Diamond**, **Liquidated**, **Sakura**, **Waifu**
and **Dink Dynasty** (revised smiling champion).

## Deployment gate (do not merge a live drop without these checks)

1. Apply `supabase/migrations/0011_the_rift.sql` in a disposable Supabase test
   project with the existing credit schema. Run `supabase/tests/rift.sql` there.
   It exercises claims, duplicate retries, sold-out and insufficient credit
   behavior, cross-account isolation, equip and restore. It rolls back. Also
   exercise two concurrent authenticated sessions against one remaining item.
2. Run `cd desktop && npm test` and `npm run check`. From the repository root,
   with Playwright and Chromium available, run `node scripts/test-rift-browser.cjs`
   (optionally set CHROMIUM_PATH). This is a fixture-based renderer test, not a
   production Supabase or Electron integration test.
3. On a staging project or developer desktop, smoke-test the packaged Electron
   app in windowed/maximized sizes, including switching accounts, profile popover,
   multiple third-party trading panes, reconnect, insufficient credits, a dropped
   network response, reduced motion and the exhausted collection.
4. Apply the migration to the current Supabase project only when ready. The
   migration initializes a **closed** drop costing 100 earned credits (lowered to 30 by `0016_rift_cost_30.sql`). It does
   not modify existing credits or issue ownership.
5. Check the art files using `node scripts/publish-rift-art.mjs`. The default
   command is a dry run. From a trusted developer shell supply the existing
   Supabase service-role key via environment (never chat, source code or
   renderer) and run `node scripts/publish-rift-art.mjs --publish`. It uploads
   immutable versioned WebP assets, verifies downloaded bytes and marks each
   catalog entry published. This does **not** open the drop.
6. Once the desktop release and cloud checks are approved, repeat the publisher
   with `--publish --open` to activate retrieval. The server only draws eligible
   published cosmetics. To pause draws without altering ownership, update
   `rift_drop.enabled=false` for row `founders` using the SQL editor.

Artwork is publicly cacheable by design (the preview can be seen by everyone);
**the right to equip** is server-enforced. Assets are staged under `rift-art/`
but are not in the Electron extraResources allowlist or protocol adapter.
All catalog previews and equipped layers use the versioned Supabase bucket.
A typical full initial collection + portal is under 1 MB compressed; equipped
assets only load when assigned, preview images lazy-load, and Chromium can
cache immutable art. No app-level ownership or inventory local cache is used.
An account-scoped sessionStorage UUID is only a transport retry token; no
ownership information is stored there.

## Credit and ownership rules

- All seven are exclusive (one owner globally). The DB has a partial unique
  index on exclusive cosmetic IDs, an account/cosmetic unique constraint and
  an account/request unique constraint.
- A draw uses the existing rush_player balance and returns spent credits
  to the existing rush_supply pool, the same accounting principle as game
  penalties. No real money or buyable credits are introduced here.
- The server serializes random draws under the drop row lock, debits within the
  same transaction as ownership, and returns the original receipt on a retry.
  Each eligible, published, unowned item is equally likely. There are no
  duplicate or empty paid draws.
- Equip uses a composite foreign key to owned inventory; no API can equip an
  unowned item. Cloud reads occur on app open/auth, focus, relevant visibility
  changes and every 30s while visible. Same-device windows use BroadcastChannel.
- All draw/reveal animations are finite, CSS transform/opacity effects inside
  the shop; no animation loop on the dashboard. Skip and reduced motion are
  supported, and leaving the page stops its animations. Reveals are visual
  only: the reward is already registered before animation.
- Frames are responsive nine-slice layers, not flattened dashboard images.
  The separately cropped character artwork appears in the dashboard greeting
  safe area, avatar rings have transparent centers, widget borders are static
  accent treatments. The reference mockup's exact decoration may differ at
  smaller window sizes; live pixel/contrast review remains necessary.

## Scaling the catalog

Use an explicitly approved source artwork set. The compositor
`scripts/build-rift-art.mjs <source-directory> [spec.json]` accepts a list of
up to 10,000 rows: cosmetic ID, source PNG filename, approved ornament crop
geometry, approved avatar crop geometry. It creates versioned nine-slice
frame, ornament, transparent avatar ring and preview assets with SHA-256
digests. Keep originals in the artwork workspace, not the installer. The
founders presets are the initial seven approved art samples.

Add a new catalog row (with a distinct stable ID, edition, accent and
exclusive flag as appropriate), leave published false until upload, verify
every asset, then publish. A unique artwork digest prevents exact art reuse
under a second cosmetic ID. Standard cosmetics can set exclusive=false;
each account still receives at most one copy of that design. Catalog and
inventory RPCs use keyset pagination, 50 entries at a time; no library of
10,000 images is downloaded upfront. Future theme creation is intentional
art direction, not automatically recoloring the exclusive artworks.

## Founders premium upgrade
All seven founders share the native full-page skin renderer. The new migration
`0014_rift_founders_skins.sql` extends the existing per-owner, per-cosmetic
preference table and renames the display label to Waifu, preserving the stable
`starlight-muse` ID, ownership, inventory, price, and supply. New artwork is
only additive under each existing v1 cloud path; existing published assets
remain unchanged. The art-only wallpaper and transparent widget cutouts are
compiled with `scripts/build-rift-skins.mjs`. The total cloud manifest is
under 5 MiB and only equipped art is loaded on native pages; no wallpaper
video or per-frame JavaScript is used. Three bounded compositor animations
pause on hidden pages and honor reduced motion. Disable premium borders or
motion independently from the inventory.
Before releasing: apply migration 0014, publish and verify the new files with
`node scripts/publish-rift-art.mjs --publish --skins-only`, and run the
Rift renderer and packaged desktop CI. This upload mode does not modify
catalog publication, prices, ownership, digests, or drop availability.
