# Journal workspace / optional AI coach

The existing journal data model, import/export and Discord/Supabase synchronization are unchanged.
The standard workspace uses local deterministic stats and is usable offline. Beginner view hides
advanced dashboard widgets; Expert view retains the full legacy analytics. The setup playbook
summarizes tagged setups rather than storing a new account or strategy database.

## Enable AI in production

The initial release explicitly disables AI requests and hides all AI controls. An owner must deploy and test the optional backend before a future code release can change the `AI_COACH_ENABLED` flag in `journal/workspace.js` to true.

1. Apply `supabase/migrations/0017_journal_coach_quota.sql` to the existing project.
2. Set the Supabase Edge Function secrets `OPENAI_API_KEY` (server only) and
   `JOURNAL_COACH_MODEL` (a supported Responses API model chosen and tested by the owner).
3. Optionally configure `JOURNAL_COACH_USER_DAILY_LIMIT` (default 5) and
   `JOURNAL_COACH_GLOBAL_DAILY_LIMIT` (default 100). Failed provider attempts consume a reservation
   to prevent repeated cost/abuse. Quotas reset each UTC day. Set provider budget limits as well.
4. Deploy the `journal-coach` Edge Function with JWT verification enabled. The function independently
   validates the user with Supabase Auth. Its production CORS allowlist currently matches the existing
   web and packaged desktop origin, https://winningedge24.github.io.
5. Sign in as a test user, request a review, and verify usage caps, unauthorized requests and output.
   Keep provider secrets out of GitHub and the frontend bundle. If AI is unavailable, the interface
   reports that without affecting logging, statistics or syncing.

AI is strictly opt-in, no automatic requests; the user previews the exact submitted snapshot.
The function neither stores review content nor sends account identifiers or chart URLs. Users can
choose to include a limited amount of written journal text. AI responses are not persisted or
automatically written into user notes. Update your privacy disclosure before enabling the provider.
