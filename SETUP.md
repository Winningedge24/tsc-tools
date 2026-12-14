# Trading journal sync setup

`assets/supabase-config.js` already has the public project URL and publishable key. The journal loads Supabase with those values. Discord sign-in stays off until the Discord provider is enabled in the Supabase dashboard. The button then says "Discord sign-in isn't turned on yet" instead of a raw error. Leave both strings empty only if you want the page to go back to local-only.

You will create these outside the repo. Do not commit them anywhere except the two public fields in `assets/supabase-config.js`.

| What | Where it goes | Commit it? |
| --- | --- | --- |
| Supabase project URL | `SUPABASE_URL` in `assets/supabase-config.js` | Yes. It is public. |
| Supabase anon key, or the publishable key (`sb_publishable_...`) | `SUPABASE_ANON_KEY` in `assets/supabase-config.js` | Yes. It is public. Row Level Security limits it to the signed-in user. |
| Supabase service-role key | Nowhere in this site | Never. |
| Discord client id | Supabase Dashboard → Authentication → Providers → Discord | No. |
| Discord client secret | Supabase Dashboard → Authentication → Providers → Discord | Never. |

## 1. Create the Supabase project

1. Sign in at [supabase.com](https://supabase.com) and create a project on the free plan.
2. Wait until the project is healthy. A paused free-plan project does not delete the journal in the browser. The page keeps working locally and shows a short notice until you restore the project from the dashboard.

## 2. Run the migration

1. Open the project → **SQL Editor** → **New query**.
2. Paste the full contents of `supabase/migrations/0001_journal.sql`.
3. Run it once.

That creates `trades`, `daily_notes`, and `user_settings`. Each row is keyed by `(user_id, id)` and stores a `jsonb` payload, `updated_at`, and `deleted`. Row Level Security is on. `authenticated` can select, insert, update, and delete only where `auth.uid()` is that row's `user_id`. `anon` is revoked.

`supabase/migrations/0003_vision.sql` must be run in Supabase as well, or My Vision stays in the browser only. Paste that file in a new SQL Editor query and run it once, after `0001` and `0002`. It creates `public.visions` (`user_id` primary key, `text`, `seed`, `updated_at`). `text` is the optional goal and `seed` is the chosen banner number, 1 through 6. The check requires `text` to be at least 1 character, so a banner with no goal is not uploaded. Row Level Security matches the journal: `authenticated` can select, insert, update, and delete only where `(select auth.uid())` is that row's `user_id`. The grants match `0002`: every privilege is revoked from `authenticated`, then only those four operations are granted back. `anon` is revoked.

The SQL editor runs as the database owner, so you can still inspect rows there. The public site cannot.

`supabase/migrations/0005_profiles.sql` is optional. The home page keeps the display name and bio in this browser (`tsc-profile-v1`) either way. Run that file once after `0004` if a signed-in Discord account should keep the same name and bio in the cloud. It creates `public.profiles` (`user_id` primary key, `display_name`, `bio`, `updated_at`). `display_name` is at most 32 characters and may be blank. `bio` is plain text, at most 150 characters. Row Level Security matches the journal: `(select auth.uid()) = user_id`. If the table is not there yet, the page keeps the local profile and does not show an error. The editor does not write to `public.visions`.

`supabase/migrations/0004_news.sql` must be run once after `0003`, or the News page has nothing to read. Paste that file in a new SQL Editor query. It creates `public.news_items` (`id` identity, `channel`, `title`, `url`, `source`, `published_at`, `summary`, `image_url`, `posted_at`). `channel` is one of `market`, `crypto`, `world`, `leadership`, `earnings`, `events`, or `outlook`. `summary` is the AI briefing. Leave `url` null when an item has no link. A unique column treats `''` as one shared value, so a second blank link would fail.

Row Level Security is on. `anon` and `authenticated` can select every row (`using (true)`). There is no insert, update, or delete policy, and those roles are not granted write. The Discord news workflow writes with the service-role key, which stays out of this repository. The service role is granted select, insert, update, and delete, plus use of `news_items_id_seq`, because a new public table is not in the Data API until that grant exists. The News page reads with the publishable key already in `assets/supabase-config.js`.

## 3. Create the Discord application

1. Open [discord.com/developers/applications](https://discord.com/developers/applications) and click **New Application**.
2. Open **OAuth2**.
3. Under **Redirects**, add this exact callback. Replace `<project-ref>` with the id in your Supabase URL (`https://<project-ref>.supabase.co`):

   `https://<project-ref>.supabase.co/auth/v1/callback`

4. Save. Copy the **Client ID** and **Client Secret**. The secret stays in the Supabase dashboard. It does not go in this repository.

This redirect is Discord → Supabase. It is not the journal page.

## 4. Turn on the Discord provider

1. In Supabase, open **Authentication** → **Sign In / Providers** (or **Providers**).
2. Open **Discord**, enable it, and paste the Discord client id and client secret.
3. Save.

## 5. Allow the journal URL

1. Open **Authentication** → **URL Configuration**.
2. Set **Site URL** to:

   `https://winningedge24.github.io/tsc-tools/journal/`

3. Add these **Redirect URLs** (the page sends `signInWithOAuth` back to an allow-listed URL):

   - `https://winningedge24.github.io/tsc-tools/`
   - `https://winningedge24.github.io/tsc-tools/index.html`
   - `https://winningedge24.github.io/tsc-tools/journal/`
   - `https://winningedge24.github.io/tsc-tools/journal/index.html`
   - `http://localhost:8000/`
   - `http://localhost:8000/index.html`
   - `http://127.0.0.1:8000/`
   - `http://127.0.0.1:8000/index.html`
   - `http://localhost:8000/journal/`
   - `http://127.0.0.1:8000/journal/`

   Add any other local port you use the same way (`http://localhost:<port>/` and `http://localhost:<port>/journal/`).

   **Sign in with Discord** on the public landing page (`/`) returns to `https://winningedge24.github.io/tsc-tools/`. The journal button still returns to the journal URL. Any other page returns to the public landing URL, which is already allowed.

## 6. Paste the public config

1. In Supabase, open **Project Settings** → **API**.
2. Copy the project URL and the **anon** key (or the publishable key). Do not copy the service-role key.
3. Edit `assets/supabase-config.js`:

```js
return {
  SUPABASE_URL: "https://<project-ref>.supabase.co",
  SUPABASE_ANON_KEY: "<anon-or-publishable-key>"
};
```

4. Commit that file and deploy GitHub Pages. Leave both strings empty if you want the journal to stay local-only.

## What sync does

Signing in uses `signInWithOAuth({ provider: "discord", options: { redirectTo } })`. On the public landing page, `redirectTo` is `https://winningedge24.github.io/tsc-tools/`. On the journal, it is the current journal URL. Either way the return lands on GitHub Pages. The session is stored by supabase-js and restored on the next visit.

This browser stays the cache. The first sign-in merges local and cloud rows by id. The newer `updatedAt` wins. A deletion tombstone wins when it is at least as new as the row. After that, edits push a moment later, and the page pulls again when it loads or when the tab is focused.

The header shows **Synced · just now**, **Offline — will sync**, or **Sync error**. A paused project or a dropped network stays on **Offline — will sync** and the journal keeps saving locally.

**Delete my cloud data** removes that account's cloud rows after a confirmation. The browser copy stays, and unchanged rows are not uploaded again until they are edited. **Sign out** asks whether to keep or clear the browser copy. JSON export and CSV export stay available while signed in.

The pinned client is supabase-js 2.120.0 from `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js` with SRI `sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV`. The page loads it only after the config is filled in.
