import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, PLACES_URL, type Deps, type SavedRun } from './handler.ts';

const ORIGIN = 'https://app.example.com';
const SECRET = 'SERVER-KEY-DO-NOT-LEAK';
const KLCC = { lat: 3.1579, lng: 101.7116 };

function place(id: string, name: string, dLat = 0.001) {
  return { id, displayName: { text: name }, location: { latitude: KLCC.lat + dLat, longitude: KLCC.lng }, rating: 4.2, userRatingCount: 80 };
}

function setup(over: Partial<Deps> = {}, fakeFetch?: (body: Record<string, unknown>, headers: Record<string, string>) => unknown | Response) {
  const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  const saved: SavedRun[] = [];
  const state = { refunds: 0, consumed: 0 };
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    const headers = init.headers as Record<string, string>;
    calls.push({ url, headers, body });
    const out = fakeFetch ? fakeFetch(body, headers) : defaultFetch(body);
    return out instanceof Response ? out : new Response(JSON.stringify(out), { status: 200 });
  }) as unknown as typeof fetch;

  // page 1 of "gym" has a token, page 2 does not; "fitness centre" overlaps on id G1
  function defaultFetch(body: Record<string, unknown>) {
    const q = body.textQuery;
    if (q === 'gym' && !body.pageToken) return { places: [place('G1', 'Alpha Gym'), place('G2', 'Beta Gym', 0.004)], nextPageToken: 'T2' };
    if (q === 'gym' && body.pageToken === 'T2') return { places: [place('G3', 'Gamma Gym', 0.006)] };
    if (q === 'fitness centre') return { places: [place('G1', 'Alpha Gym')] };
    if (q === 'school') return { places: [place('S1', 'SK Example', 0.002)] };
    if (q === 'shopping mall') return { places: [place('M1', 'Suria KLCC', 0.001)] };
    return {};
  }

  const deps: Deps = {
    googleKey: SECRET, allowedOrigins: [ORIGIN], globalDailyLimit: 100, fetchImpl,
    getUserId: async (jwt) => (jwt === 'user-jwt' ? 'user-1' : null),
    consumeQuota: async () => { state.consumed++; return { allowed: true, reason: null, used: 3, limit: 10 }; },
    refundQuota: async () => { state.refunds++; },
    saveRun: async (run) => { saved.push(run); return 'run-1'; },
    log: () => {},
    ...over,
  };
  const handle = createHandler(deps);
  const call = (body: unknown, h: Record<string, string> = {}, method = 'POST') =>
    handle(new Request('https://f.example/location-analysis', {
      method, headers: { Origin: ORIGIN, Authorization: 'Bearer user-jwt', 'Content-Type': 'application/json', ...h },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    }));
  return { call, calls, saved, state };
}
const good = { activity: 'gym', ...KLCC, radius_m: 1000 };

test('auth: no token, anon-key token and foreign origin are refused before any Google call', async () => {
  const t = setup();
  assert.equal((await t.call(good, { Authorization: '' })).status, 401);
  assert.equal((await t.call(good, { Authorization: 'Bearer anon-key' })).status, 401);
  assert.equal((await t.call(good, { Origin: 'https://evil.example' })).status, 403);
  assert.equal(t.calls.length, 0);
  assert.equal(t.state.consumed, 0);
});

test('CORS preflight and method check', async () => {
  const t = setup();
  const pre = await t.call(null, {}, 'OPTIONS');
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal((await t.call(null, {}, 'GET')).status, 405);
});

test('invalid input is rejected without consuming quota', async () => {
  const t = setup();
  assert.equal((await t.call({ ...good, lat: 1.3, lng: 103.8 })).status, 400);
  assert.equal((await t.call({ ...good, radius_m: 99999 })).status, 400);
  const bad = await t.call('{not json');
  assert.equal(bad.status, 400);
  const big = await t.call({ ...good, custom_query: 'x'.repeat(5000) });
  assert.equal(big.status, 413);
  assert.equal(t.state.consumed, 0);
  assert.equal(t.calls.length, 0);
});

test('quota exhausted → 429 and no Google call', async () => {
  const t = setup({ consumeQuota: async () => ({ allowed: false, reason: 'user', used: 10, limit: 10 }) });
  const res = await t.call(good);
  assert.equal(res.status, 429);
  const body = await res.json();
  assert.equal(body.code, 'quota_user');
  assert.deepEqual(body.quota, { used: 10, limit: 10 });
  assert.equal(t.calls.length, 0);
  const g = setup({ consumeQuota: async () => ({ allowed: false, reason: 'global', used: 0, limit: 10 }) });
  assert.equal((await (await g.call(good)).json()).code, 'quota_global');
});

test('happy path: pagination, dedupe, POIs, minimal field mask, key only in header, no-store', async () => {
  const t = setup();
  const res = await t.call(good);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Cache-Control')!, /no-store/);
  const data = await res.json();

  assert.deepEqual(data.competitors.map((p: { place_id: string }) => p.place_id), ['G1', 'G2', 'G3']);  // G1 deduped across 2 queries
  assert.equal(data.summary.competitor_count, 3);
  assert.equal(data.summary.truncated, false);
  assert.deepEqual(data.pois.school.map((p: { place_id: string }) => p.place_id), ['S1']);
  assert.equal(data.pois.station.length, 0);
  assert.deepEqual(data.quota, { used: 3, limit: 10 });
  assert.equal(data.run_id, 'run-1');

  // gym p1 + gym p2 + fitness centre p1 + 4 POI first pages = 7 Google calls
  assert.equal(t.calls.length, 7);
  for (const c of t.calls) {
    assert.equal(c.url, PLACES_URL);
    assert.equal(c.headers['X-Goog-Api-Key'], SECRET);
    assert.equal(c.headers['X-Goog-FieldMask'], 'places.id,places.displayName,places.location,nextPageToken');
    assert.ok(!JSON.stringify(c.body).includes(SECRET));
  }
  assert.ok(!JSON.stringify(data).includes(SECRET));
  assert.ok(!res.headers.get('Set-Cookie'));
});

test('ratings are requested only when include_ratings is true (competitors only, not POIs)', async () => {
  const t = setup();
  const data = await (await t.call({ ...good, include_ratings: true })).json();
  const masks = t.calls.map((c) => ({ q: c.body.textQuery, m: c.headers['X-Goog-FieldMask'] }));
  assert.ok(masks.filter((x) => ['gym', 'fitness centre'].includes(x.q as string)).every((x) => x.m.includes('places.rating')));
  assert.ok(masks.filter((x) => !['gym', 'fitness centre'].includes(x.q as string)).every((x) => !x.m.includes('places.rating')));
  assert.equal(data.competitors[0].rating, 4.2);
  assert.equal(data.pois.school[0].rating, undefined);
});

test('stored run holds place_ids only — no Google names, ratings or place coordinates', async () => {
  const t = setup();
  await t.call({ ...good, include_ratings: true });
  assert.equal(t.saved.length, 1);
  const row = JSON.stringify(t.saved[0]);
  for (const forbidden of ['Alpha Gym', 'Beta Gym', 'SK Example', 'Suria', '"rating"', 'userRatingCount', 'displayName']) assert.ok(!row.includes(forbidden), forbidden);
  assert.deepEqual(t.saved[0].competitor_place_ids, ['G1', 'G2', 'G3']);
  assert.deepEqual(t.saved[0].poi_place_ids.school, ['S1']);
  assert.equal(t.saved[0].user_id, 'user-1');
});

test('truncation flag when the 3rd page still has a token', async () => {
  const t = setup({}, (body) => (body.textQuery === 'gym' ? { places: [place('X' + String(body.pageToken ?? 0))], nextPageToken: 'more' } : {}));
  const data = await (await t.call(good)).json();
  assert.equal(data.summary.truncated, true);
  assert.equal(t.calls.filter((c) => c.body.textQuery === 'gym').length, 3);
});

test('Google failure → 502, quota refunded, nothing saved, no upstream detail leaked', async () => {
  const t = setup({}, () => new Response('{"error":{"message":"API key not valid: SERVER-KEY-DO-NOT-LEAK"}}', { status: 403 }));
  const res = await t.call(good);
  assert.equal(res.status, 502);
  const text = await res.text();
  assert.ok(!text.includes(SECRET) && !text.includes('API key'));
  assert.equal(t.state.refunds, 1);
  assert.equal(t.saved.length, 0);
});

test('save failure does not fail the analysis', async () => {
  const t = setup({ saveRun: async () => { throw new Error('db down'); } });
  const res = await t.call(good);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).run_id, null);
});

test('missing server key → 503 before quota is consumed', async () => {
  const t = setup({ googleKey: '' });
  assert.equal((await t.call(good)).status, 503);
  assert.equal(t.state.consumed, 0);
});
