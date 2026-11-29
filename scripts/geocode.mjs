// Geocodes seed projects with OpenStreetMap Nominatim (max 1 request/second, per usage policy).
// Writes data/seed/geocode.json. Results are UNVERIFIED and must be checked by a human.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const seedPath = new URL('../data/seed/projects.json', import.meta.url);
const outPath = new URL('../data/seed/geocode.json', import.meta.url);
const seed = JSON.parse(readFileSync(seedPath, 'utf8'));
const cache = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Greater KL bounding box (lon/lat): restrict results to the city.
const VIEWBOX = '101.55,3.25,101.78,3.05';

const queries = [...new Set([...seed.projects, ...seed.landmarks].map((p) => p.geocode_query).filter(Boolean))];
for (const q of queries) {
  if (cache[q] && !process.argv.includes('--refresh')) continue;
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&polygon_geojson=1&countrycodes=my&bounded=1&viewbox=${VIEWBOX}&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'kl-skyline-timeline/0.1 (seed geocoder)' } });
  const [hit] = await res.json();
  cache[q] = hit
    ? {
        lat: +hit.lat, lng: +hit.lon, display_name: hit.display_name,
        osm: `${hit.osm_type}/${hit.osm_id}`, category: hit.category, type: hit.type,
        geojson: hit.geojson, retrieved_at: new Date().toISOString(),
      }
    : null;
  console.log(q, '->', hit ? `${hit.category}/${hit.type} ${hit.display_name}` : 'NOT FOUND');
  await sleep(1200);
}
writeFileSync(outPath, JSON.stringify(cache, null, 2) + '\n');
