import { test } from "node:test";
import assert from "node:assert/strict";
import { percentChange, conversionRate, periodRange, channelBreakdown, parsePeriod } from "./analytics.ts";
import { waNumber, waLink } from "./whatsapp.ts";
import { toCsv, csvCell } from "./csv.ts";
import { projectLinks } from "./links.ts";
import { deviceFromUserAgent, isBot } from "./device.ts";
import { templateScript } from "./script-template.ts";

test("percentChange", () => {
  assert.equal(percentChange(150, 100), 50);
  assert.equal(percentChange(50, 100), -50);
  assert.equal(percentChange(0, 0), 0);
  assert.equal(percentChange(5, 0), null);
  assert.equal(percentChange(5, null), null);
});

test("conversionRate", () => {
  assert.equal(conversionRate(3, 200), 1.5);
  assert.equal(conversionRate(3, 0), 0);
});

test("periodRange 7d has a previous window of equal length", () => {
  const now = new Date("2026-12-15T10:00:00Z");
  const r = periodRange("7d", now);
  assert.equal(r.from.toISOString(), "2026-12-09T00:00:00.000Z");
  assert.equal(r.previous!.from.toISOString(), "2026-12-02T00:00:00.000Z");
  assert.equal(r.previous!.to.toISOString(), r.from.toISOString());
  assert.equal(periodRange("all", now).previous, null);
  assert.equal(parsePeriod("bogus"), "7d");
});

test("channelBreakdown always lists the main channels and computes shares", () => {
  const rows = channelBreakdown([{ source: "tiktok", visits: 30, leads: 2 }, { source: "qr_code", visits: 10, leads: 1 }]);
  assert.equal(rows.length, 5);
  assert.equal(rows[0].source, "tiktok");
  assert.equal(rows[0].share, 75);
});

test("waNumber", () => {
  assert.equal(waNumber("+33 6 12 34 56 78"), "33612345678");
  assert.equal(waNumber("06 12 34 56 78"), "33612345678");
  assert.equal(waNumber("+65 9123 4567"), "6591234567");
  assert.equal(waNumber("0065 9123 4567"), "6591234567");
  assert.equal(waNumber(""), null);
  assert.equal(waLink("+6591234567", "Bonjour"), "https://wa.me/6591234567?text=Bonjour");
});

test("csv escapes and blocks formula injection", () => {
  assert.equal(csvCell('a "b"'), '"a ""b"""');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("+33 6 12 34 56 78"), "+33 6 12 34 56 78");
  assert.equal(toCsv(["a", "b"], [[1, null]]), "a,b\r\n1,\r\n");
});

test("projectLinks", () => {
  const l = projectLinks("https://app.example.com", "loft-abcd", "auto_landing");
  assert.equal(l.tiktok, "https://app.example.com/p/loft-abcd?src=tiktok");
  assert.equal(l.qr, "https://app.example.com/p/loft-abcd?src=qr");
  const r = projectLinks("https://app.example.com", "loft-abcd", "external_url");
  assert.equal(r.qr, "https://app.example.com/r/loft-abcd?src=qr");
});

test("device detection", () => {
  assert.equal(deviceFromUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)"), "mobile");
  assert.equal(deviceFromUserAgent("Mozilla/5.0 (Macintosh)"), "desktop");
  assert.equal(isBot("facebookexternalhit/1.1"), true);
  assert.equal(isBot("Mozilla/5.0 (iPhone)"), false);
});

test("template script ends with a CTA", () => {
  const s = templateScript({
    title: "Loft Bastille", sector: "real_estate", lang: "fr", neighborhood: "Paris 11e", price_label: "485 000 €",
    area_sqm: 62, highlights: ["Balcon plein sud"], staging_style: "Parisien Chic", brand_name: "Agence X",
    destination_mode: "auto_landing",
  });
  assert.match(s, /^Stop !/);
  assert.match(s, /QR code/);
  const en = templateScript({ title: "Orchard Condo", sector: "airbnb", lang: "en", highlights: [], destination_mode: "external_url" });
  assert.match(en, /book/);
});
