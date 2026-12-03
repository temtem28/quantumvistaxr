# KL Skyline Timeline

An independent 3D map of premium residential towers in Kuala Lumpur (RM 1M+, the foreign-buyer segment) with a
2024–2030 timeline: what is delivered, under construction, announced, or has no confirmed date — and whether each
handover has slipped against its launch date.

Stack: Vite + React + TypeScript · Supabase (Postgres, Auth, RLS) · Vercel · MapLibre GL (OpenStreetMap buildings)
or CesiumJS + Google Photorealistic 3D Tiles behind one renderer interface.

## Product rules enforced in code

| Rule | Where |
|---|---|
| Sponsors buy visibility only | Only `admins` can write (RLS). Sponsored items show a "Sponsored" label on chip and card. |
| Delays always show | DB trigger appends `project_date_history` on every `expected_completion` change; card shows "+N months vs. launch date"; map pill gets a red "!". Baseline = `original_completion`, else the first recorded date. |
| Every fact has a source | `project_sources`, listed on each card with "Last verified". Unverified rows carry an "Unverified" badge. |
| Never invent data | `null` → "Not confirmed". No height or floors → a flat dashed pad, not a guessed tower. No location → not drawn. |
| PDPA consent | Lead form requires the checkbox; the DB rejects `consent = false`. |

## Run locally

```bash
npm install
cp .env.example .env.local   # optional — without it the app uses bundled demo data
npm run dev                  # http://localhost:5173 ; admin at /admin
```

Scripts: `npm test` (timeline logic) · `npm run test:sql` (schema, triggers and RLS on in-memory Postgres) ·
`npm run build` · `npm run smoke` (phone-size Playwright check against the dev server).

## Environment variables

| Name | Needed for |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Live data, leads, admin. Anon key is public by design; RLS protects data. |
| `VITE_GOOGLE_MAPS_API_KEY` | Cesium + Google 3D Tiles. Restrict by referrer. Paid beyond the free tier. |
| `VITE_MAP_RENDERER` | `auto` / `cesium` / `maplibre`. URL `?renderer=` overrides. |

Never put the Supabase **service role** key in a `VITE_` variable.

## Supabase setup

1. Create a project (free tier is enough to start).
2. SQL editor → run `supabase/migrations/0001_init.sql`, `supabase/migrations/0002_location_analysis.sql`, then `supabase/seed.sql` (24 unverified rows + sources).
3. Authentication → Users → *Add user* with your email and a password. Then in SQL:
   `insert into admins (user_id) select id from auth.users where email = 'you@example.com';`
4. Authentication → Providers → Email: keep sign-ups **on** (the location analysis tool needs visitors to create an account with a magic link). Admin access does not depend on this: it requires a row in `admins`, which only you can add. For production, set up a custom SMTP sender (Supabase's built-in email is rate-limited), and add your site URL and `https://YOUR-DOMAIN/location` to Authentication → URL configuration → Redirect URLs.
5. Put the URL and anon key in `.env.local` (and in Vercel).

`app_settings.show_unverified` (toggle in admin) decides whether the public sees unverified rows (labelled) or only
verified ones. It is `true` for the preview; switch it off before a public launch if you want only verified data.

Schema additions to the brief (all nullable/defaulted): `projects.location_precision`, `projects.footprint_source`,
`projects.updated_at`, plus `admins` and `app_settings` tables, and a format check on completion dates.

## Location analysis (`/location`)

Pick an activity (laundromat, padel, gym, other), a point and a radius (200 m–3 km) in Greater KL. The app counts
competitors from Google Places and shows schools, malls, stations and condos around the point, on a Google map.

How it works: the browser calls the Supabase Edge Function `location-analysis` with the user's session; the function
checks the JWT, applies the quota, calls Places API (New) *Text Search* with a minimal field mask
(`places.id, places.displayName, places.location`, plus `places.rating, places.userRatingCount` only when the user
ticks "Include ratings"), follows `nextPageToken` (up to 3 pages = 60 results per search term) and returns the
results with `Cache-Control: no-store`. The Google server key exists only as a Supabase secret.

| Rule | How |
|---|---|
| Access | Sign-in required (email magic link). Anon key and expired tokens are refused. |
| Cost control | Per-user daily limit (`user_quotas.daily_limit`, default 10) + global daily circuit breaker (`GLOBAL_DAILY_LIMIT`, default 300). Failed Google calls are refunded. At most 10 Google requests per analysis (7 for "other"). |
| Paid accounts later | Raise `daily_limit` / set `plan` in `user_quotas` for a user (SQL or a future billing hook). No code change needed. |
| Google content | Names, locations and ratings are returned for display only: never written to the DB, localStorage or any cache. Only `place_id` is stored, in `analysis_runs` (a DB constraint rejects anything that does not look like a place ID). |
| History | `analysis_runs`: settings + place IDs per run, visible and deletable by their owner only. Place IDs can go stale: refresh them with Place Details (ID refresh) if you match them more than ~12 months later. |
| Input limits | Point must be in Greater KL, radius 200–3000 m, custom term 2–60 characters (sanitised), request body ≤ 2 KB, CORS limited to `ALLOWED_ORIGINS`. |

Setup:
1. Google Cloud: enable **Places API (New)** and **Maps JavaScript API**. Create two keys: a *server* key (restrict to Places API (New); add IP restrictions if your plan allows) and a *browser* key (restrict to Maps JavaScript API and your HTTP referrers). Add a billing budget alert.
2. Secrets: `supabase secrets set GOOGLE_PLACES_SERVER_KEY=... ALLOWED_ORIGINS=https://your-app.vercel.app,http://localhost:5173`
3. Deploy: `supabase functions deploy location-analysis` (keep JWT verification on).
4. `.env.local` / Vercel: `VITE_GOOGLE_MAPS_JS_KEY` (and optionally `VITE_GOOGLE_MAP_ID`).

Check the current Places pricing before you open it up: ratings fields are billed at a higher tier than id/name/location.
Tests: `npm test` (function logic with a fake Google, no network) and `npm run test:sql` (quota and access rules).
`node scripts/smoke-location.mjs` checks the page with mocked backend responses (see the header of that file).
The real Google calls could not be run from the build environment: the first live test needs your keys.

## Seed data

- Source of truth: `data/seed/projects.json` (from the 29 Nov 2026 web search, unverified).
- `npm run seed:geocode` → `data/seed/geocode.json` (OSM Nominatim, 1 request/s).
- `npm run seed:build` → `supabase/seed.sql`, `data/seed/projects.csv`, `src/data/seed.generated.json` (demo data).
- Admin → *Import CSV* accepts the same columns as `data/seed/projects.csv` (sources as `field|url|title ;; ...`);
  it upserts by `slug` and never sets `verified`.
- Gaps and conflicts: `docs/gaps-report.md`.

## Admin

`/admin`: sign in → edit any field, add/remove sources, mark verified (with a confirmation), toggle public visibility of
unverified rows, import CSV, read the latest leads. Changing *Expected completion* records a history row (DB trigger)
and optionally attaches a source URL to that change; the delay flag updates from the history.

## Deploy to Vercel

Import the repo in Vercel (framework: Vite). Add the env vars for Preview and Production. `vercel.json` rewrites routes
to the SPA. Add the Vercel domains to the Google key's referrer list.

## Map attribution and terms

MapLibre mode shows "OpenFreeMap © OpenMapTiles Data from OpenStreetMap". Cesium mode shows Google's credits in the
Cesium credit bar; tiles are streamed, not cached or scraped. Phase 0 status: `docs/phase0-report.md`.
