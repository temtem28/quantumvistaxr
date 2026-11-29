// Phone-sized smoke test: loads the app, moves the slider, opens a card, tries the lead form.
// Usage: npm run dev (in another shell), then node scripts/smoke.mjs [url] [outdir]
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright'); // pre-installed globally or as a dev dependency
const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? '.';
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ ...devices['Pixel 7'] });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url);
await page.waitForSelector('.map-pill', { timeout: 30000 });
await page.waitForTimeout(4000);
await page.screenshot({ path: `${out}/phone-2027.png` });
for (const y of [2024, 2030]) {
  await page.locator('input[type=range]').fill(String(y));
  await page.waitForTimeout(2500);
  const summary = await page.locator('#summary').innerText();
  console.log(y, '|', summary.replace(/\n/g, ' '));
  await page.screenshot({ path: `${out}/phone-${y}.png` });
}
await page.locator('input[type=range]').fill('2027');
await page.locator('#chips button', { hasText: 'Core Residence' }).click();
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/phone-card.png` });
console.log('card:', (await page.locator('.card').innerText()).slice(0, 400).replace(/\n/g, ' | '));
// tap a tower pill on the map
await page.locator('.card .x').click();
await page.locator('.map-pill[aria-label^="Core Residence"]').click();
console.log('tap pill opens card:', await page.locator('.card').isVisible());
await page.locator('.card .cta').click();
await page.fill('input[name=name]', 'Test');
await page.fill('input[name=email]', 'test@example.com');
await page.locator('.lead button[type=submit]').click();
console.log('submit without consent blocked:', !(await page.locator('.lead').evaluate((f) => f.checkValidity())));
await page.locator('.lead input[name=consent]').check();
await page.locator('.lead button[type=submit]').click();
await page.waitForTimeout(1500);
console.log('after consent:', (await page.locator('.card').innerText()).split('\n').slice(-6).join(' | '));
await page.screenshot({ path: `${out}/phone-lead.png` });
console.log('page errors:', errors.length ? errors : 'none');
await browser.close();
