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
2. SQL editor → run `supabase/migrations/0001_init.sql`, then `supabase/seed.sql` (24 unverified rows + sources).
3. Authentication → Users → *Add user* with your email and a password. Then in SQL:
   `insert into admins (user_id) select id from auth.users where email = 'you@example.com';`
4. Authentication → Providers → Email: turn **off** "Allow new users to sign up" so nobody else can create accounts.
5. Put the URL and anon key in `.env.local` (and in Vercel).

`app_settings.show_unverified` (toggle in admin) decides whether the public sees unverified rows (labelled) or only
verified ones. It is `true` for the preview; switch it off before a public launch if you want only verified data.

Schema additions to the brief (all nullable/defaulted): `projects.location_precision`, `projects.footprint_source`,
`projects.updated_at`, plus `admins` and `app_settings` tables, and a format check on completion dates.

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
