// Phase 0: screenshots of the Cesium + Google Photorealistic 3D Tiles renderer over KLCC, Bukit Bintang and TRX.
// Needs VITE_GOOGLE_MAPS_API_KEY in .env.local and `npm run dev` running.
// Usage: node scripts/phase0.mjs [url] [outdir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:5173/?renderer=cesium';
const out = process.argv[3] ?? 'docs/phase0';
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
page.on('console', (m) => m.type() === 'error' && console.log('console error:', m.text().slice(0, 200)));
await page.goto(url);
await page.waitForSelector('.cesium-viewer', { timeout: 60000 });
const spots = { klcc: 'Four Seasons Place', 'bukit-bintang': 'Lucentia', trx: 'TRX Residences — Tower A' };
for (const [name, chip] of Object.entries(spots)) {
  await page.locator('#chips button', { hasText: chip }).click();
  await page.locator('.card .x').click().catch(() => {});
  await page.waitForTimeout(15000); // let tiles stream in
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log('saved', `${out}/${name}.png`);
}
await browser.close();
