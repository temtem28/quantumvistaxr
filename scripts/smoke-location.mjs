// UI smoke test for /location with mocked Supabase + mocked Edge Function (no Google calls, no real keys).
// Usage: VITE_SUPABASE_URL=https://test.supabase.co VITE_SUPABASE_ANON_KEY=x VITE_GOOGLE_MAPS_JS_KEY=x npm run dev  (then)  node scripts/smoke-location.mjs [url] [outdir]
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:5174/location';
const out = process.argv[3] ?? '.';
const SUPA = 'https://test.supabase.co';
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
const ctx = await browser.newContext({ ...devices['Pixel 7'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const check = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };

let mode = 'ok'; let invokeBody = null; const invokeHeaders = {};
await page.route('https://maps.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
await page.route(`${SUPA}/rest/v1/analysis_runs*`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
await page.route(`${SUPA}/functions/v1/location-analysis`, async (r) => {
  if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
  invokeBody = r.request().postDataJSON(); Object.assign(invokeHeaders, r.request().headers());
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json', 'cache-control': 'no-store' };
  if (mode === 'quota') return r.fulfill({ status: 429, headers: cors, body: JSON.stringify({ error: 'You have used your 10 analyses for today.', code: 'quota_user', quota: { used: 10, limit: 10 } }) });
  const c = (id, name, d) => ({ place_id: id, name, lat: 3.158 + d / 1e4, lng: 101.7116, distance_m: d * 11, rating: 4.3, user_rating_count: 120 });
  r.fulfill({ status: 200, headers: cors, body: JSON.stringify({
    run_id: 'r1',
    competitors: [c('A', 'Wash & Go Laundromat', 3), c('B', 'Dobi Layan Diri KLCC', 9), c('C', 'Clean Hub', 20)],
    pois: { school: [c('S', 'SK Example', 5)], mall: [c('M', 'Suria KLCC', 2)], station: [], condo: [c('D', 'Vipod Residences', 7), c('E', 'The Binjai', 8)] },
    summary: { competitor_count: 3, truncated: true, nearest_m: 33, avg_distance_m: 130, density_per_km2: 1 },
    quota: { used: 4, limit: 10 } }) });
});

// 1) signed out → sign-in form
await page.goto(url);
await page.waitForSelector('text=Sign in to run an analysis');
check(true, 'signed out: sign-in screen is shown, no map/analysis UI');
check((await page.locator('select').count()) === 0, 'signed out: analysis form is not rendered');

// 2) signed in (fake local session)
await page.evaluate(() => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  localStorage.setItem('sb-test-auth-token', JSON.stringify({ access_token: 'fake.jwt.token', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp,
    user: { id: '00000000-0000-0000-0000-000000000001', email: 'a@b.co', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }));
});
await page.reload();
await page.waitForSelector('text=Run analysis');
check(true, 'signed in: analysis form is shown');
await page.selectOption('select', 'other');
await page.click('text=Run analysis');
check(await page.locator('.err').isVisible(), 'activity "other" without text is blocked client-side');
await page.fill('input[placeholder^="e.g."]', 'bubble tea');
await page.check('input[type=checkbox]');
await page.click('text=Run analysis');
await page.waitForSelector('text=2. Results');
check(invokeBody?.activity === 'other' && invokeBody.custom_query === 'bubble tea' && invokeBody.include_ratings === true && invokeBody.radius_m === 1000, `request body is correct (${JSON.stringify(invokeBody)})`);
check(/Bearer fake\.jwt\.token/.test(invokeHeaders.authorization ?? ''), 'request carries the user JWT');
const txt = await page.locator('.loc-panel').innerText();
check(txt.includes('Wash & Go Laundromat') && txt.includes('★ 4.3 (120)'), 'competitor list with ratings');
const flat = txt.replace(/\s+/g, ' '); check(flat.includes('Schools: 1') && flat.includes('Condos: 2') && flat.includes('Stations: 0'), 'POI counts per category: ' + flat.slice(flat.indexOf('Around'), flat.indexOf('Around') + 90));
check(txt.includes('at most 60 results'), 'truncation warning shown');
check(txt.includes('6 of 10 analyses left today'), 'remaining quota shown');
check(txt.includes('not stored or cached') && txt.includes('© Google'), 'Google attribution + no-storage notice');
const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
check(!/Wash & Go|Suria|Vipod/.test(stored), 'no Google place content in localStorage/sessionStorage');
await page.screenshot({ path: `${out}/loc-results.png`, fullPage: false });

// 3) moving the radius clears stale results; quota error message
await page.locator('input[type=range]').fill('2000');
check(!(await page.locator('text=2. Results').isVisible()), 'changing the radius clears results of the previous point');
mode = 'quota';
await page.click('text=Run analysis');
await page.waitForSelector('text=used your 10 analyses');
check(true, 'quota error is shown to the user');
check(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ''}`);
await browser.close();
