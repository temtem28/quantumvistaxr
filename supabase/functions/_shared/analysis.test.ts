import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boundingBox, dedupe, fieldMask, haversineM, parsePlaces, queriesFor, sanitizeQuery, searchBody, summarize, validateRequest } from './analysis.ts';

const KLCC = { lat: 3.1579, lng: 101.7116 };
const ok = (o: object = {}) => validateRequest({ activity: 'gym', ...KLCC, radius_m: 1000, ...o });

test('validation accepts a good request and rounds the radius', () => {
  const v = ok({ radius_m: 1000.4 });
  assert.ok(v.ok && v.value.radius_m === 1000 && v.value.include_ratings === false);
});

test('validation rejects bad activity, points outside KL, bad radius, non-numbers', () => {
  assert.equal(ok({ activity: 'casino' }).ok, false);
  assert.equal(ok({ lat: 1.35, lng: 103.82 }).ok, false);        // Singapore
  assert.equal(ok({ radius_m: 100 }).ok, false);
  assert.equal(ok({ radius_m: 5000 }).ok, false);
  assert.equal(ok({ lat: '3.15' }).ok, false);
  assert.equal(ok({ lat: NaN }).ok, false);
  assert.equal(ok({ include_ratings: 'yes' }).ok, false);
  assert.equal(validateRequest(null).ok, false);
});

test('custom query is required, sanitised and capped for "other"', () => {
  assert.equal(ok({ activity: 'other' }).ok, false);
  assert.equal(ok({ activity: 'other', custom_query: ' a ' }).ok, false);
  const v = ok({ activity: 'other', custom_query: '  bubble\ttea <script>alert(1)</script> ' + 'x'.repeat(100) });
  assert.ok(v.ok);
  if (v.ok) {
    assert.ok(!/[<>()]/.test(v.value.custom_query!));
    assert.ok(v.value.custom_query!.length <= 60);
  }
  assert.equal(sanitizeQuery('Pet café & spa'), 'Pet café & spa');
});

test('queries per activity', () => {
  assert.deepEqual(queriesFor('padel', null), ['padel court', 'padel']);
  assert.deepEqual(queriesFor('other', 'yoga'), ['yoga']);
});

test('haversine is about right (KLCC to Bukit Bintang ~1.6 km)', () => {
  const d = haversineM(KLCC, { lat: 3.1466, lng: 101.7116 });
  assert.ok(d > 1200 && d < 1300, String(d));
});

test('bounding box contains the whole circle', () => {
  const b = boundingBox(KLCC.lat, KLCC.lng, 1000);
  for (const bearing of [0, 90, 180, 270]) {
    const rad = (bearing * Math.PI) / 180;
    const lat = KLCC.lat + (1000 * Math.cos(rad)) / 111320;
    const lng = KLCC.lng + (1000 * Math.sin(rad)) / (111320 * Math.cos((KLCC.lat * Math.PI) / 180));
    assert.ok(lat >= b.low.latitude - 1e-9 && lat <= b.high.latitude + 1e-9 && lng >= b.low.longitude - 1e-9 && lng <= b.high.longitude + 1e-9);
  }
});

test('field mask is minimal; ratings only on request', () => {
  assert.equal(fieldMask(false), 'places.id,places.displayName,places.location,nextPageToken');
  assert.equal(fieldMask(true), 'places.id,places.displayName,places.location,places.rating,places.userRatingCount,nextPageToken');
});

test('search body: rectangle restriction, page size, token only when given', () => {
  const b = boundingBox(KLCC.lat, KLCC.lng, 500);
  const first = searchBody('gym', b) as Record<string, unknown>;
  assert.equal(first.pageSize, 20);
  assert.ok(!('pageToken' in first) && 'locationRestriction' in first);
  assert.equal((searchBody('gym', b, 'abc') as Record<string, unknown>).pageToken, 'abc');
});

test('parsePlaces keeps only places inside the circle and skips malformed ones', () => {
  const json = {
    places: [
      { id: 'A', displayName: { text: 'Near' }, location: { latitude: 3.158, longitude: 101.7117 } },
      { id: 'B', displayName: { text: 'Far' }, location: { latitude: 3.19, longitude: 101.7116 } },
      { displayName: { text: 'No id' }, location: { latitude: 3.158, longitude: 101.7117 } },
      { id: 'C', location: { latitude: 'x', longitude: 1 } },
    ],
  };
  const out = parsePlaces(json, KLCC, 500, false);
  assert.deepEqual(out.map((p) => p.place_id), ['A']);
  assert.ok(!('rating' in out[0]));
  assert.deepEqual(parsePlaces({}, KLCC, 500, false), []);
});

test('parsePlaces returns rating fields (null when absent) when asked', () => {
  const out = parsePlaces({ places: [{ id: 'A', displayName: { text: 'n' }, location: { latitude: 3.1579, longitude: 101.7116 }, rating: 4.4 }] }, KLCC, 500, true);
  assert.equal(out[0].rating, 4.4);
  assert.equal(out[0].user_rating_count, null);
});

test('dedupe + summary', () => {
  const mk = (id: string, d: number) => ({ place_id: id, name: id, lat: 0, lng: 0, distance_m: d });
  const list = dedupe([mk('B', 300), mk('A', 100), mk('B', 300)]);
  assert.deepEqual(list.map((p) => p.place_id), ['A', 'B']);
  const s = summarize(list, 1000, true);
  assert.equal(s.competitor_count, 2);
  assert.equal(s.nearest_m, 100);
  assert.equal(s.avg_distance_m, 200);
  assert.equal(s.density_per_km2, 0.6);   // 2 / (pi * 1 km2)
  assert.equal(s.truncated, true);
  assert.equal(summarize([], 1000, false).nearest_m, null);
});
