# Phase 0 — Google Photorealistic 3D Tiles over KL

**Result: NOT TESTED YET — blocked on the API key.** No `GOOGLE_MAPS_API_KEY` was available when this was built
(29 Nov 2026), so I could not check whether Google's 3D Tiles cover KLCC, Bukit Bintang and TRX at good quality. I do not
claim a yes or a no.

What is in place so the check takes minutes once you have a key:

- `src/map/cesium.ts` — a CesiumJS renderer using `createGooglePhotorealistic3DTileset`, with project towers drawn as
  extruded polygons on top. Cesium's credit display shows Google's required attribution. Tiles are streamed only,
  never cached or stored by the app.
- `scripts/phase0.mjs` — takes screenshots over KLCC (Four Seasons Place), Bukit Bintang (Lucentia) and TRX.
- The fallback is already the default: **MapLibre GL + OpenStreetMap buildings (OpenFreeMap tiles, no key)**.
  Screenshots of the fallback on a phone are in `docs/screenshots/`.

## How to run it

1. Google Cloud console → enable **Map Tiles API** → create an API key → restrict it to the Map Tiles API and to your
   HTTP referrers (`http://localhost:5173/*`, your Vercel domains). Map Tiles API is pay-as-you-go beyond the monthly
   free allowance: put a budget alert on the billing account.
2. Add `VITE_GOOGLE_MAPS_API_KEY=...` to `.env.local`, run `npm run dev`.
3. Open `http://localhost:5173/?renderer=cesium` on your phone and desktop, or run
   `node scripts/phase0.mjs` to save `docs/phase0/{klcc,bukit-bintang,trx}.png`.
4. Judge: are towers recognisable (Petronas, Merdeka 118, TRX Exchange 106), no melted geometry at street level,
   textures sharp at ~800 m camera distance? If yes, set `VITE_MAP_RENDERER=cesium` (or leave `auto`, which picks
   Cesium whenever a key is set). If no, set `VITE_MAP_RENDERER=maplibre`.

Note for running it from a Claude cloud session: the session network must allow `tile.googleapis.com` and
`cdn.jsdelivr.net` (CesiumJS is loaded from a pinned CDN build, v1.147.0).

## Fallback (in use now)

![2027 on a phone](screenshots/phone-2027.jpg)
