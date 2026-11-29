// Run with: npm test  (node --test with built-in TypeScript type stripping)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { delayOf, parseCompletion, progressOf, statusOf, unfinishedNearby } from './timeline.ts';
import type { Project } from '../types.ts';

const base = (o: Partial<Project>): Project => ({
  slug: 'x', name: 'X', developer: null, district: null, lat: 3.15, lng: 101.71, footprint: null, floors: 50, height_m: null,
  units: null, tenure: null, product_type: null, stage: null, construction_start_year: null, expected_completion: null,
  original_completion: null, price_from_rm: null, psf_min: null, psf_max: null, sponsored: false, tour_url: null,
  verified: false, verified_at: null, notes: null, location_precision: null, footprint_source: null, sources: [], date_history: [], ...o,
});

test('parseCompletion', () => {
  assert.equal(parseCompletion('2027')?.month, 2027 * 12 + 11);
  assert.equal(parseCompletion('2027-Q1')?.month, 2027 * 12 + 2);
  assert.equal(parseCompletion('soon'), null);
});

test('status by year', () => {
  const uc = base({ stage: 'under_construction', construction_start_year: 2024, expected_completion: '2028' });
  assert.equal(statusOf(uc, 2023), 'uc'); // stage says under construction
  assert.equal(statusOf(uc, 2027), 'uc');
  assert.equal(statusOf(uc, 2028), 'built');
  assert.ok(progressOf(uc, 2026) > progressOf(uc, 2025));
  assert.equal(statusOf(base({ expected_completion: '2030' }), 2026), 'ann');
  assert.equal(statusOf(base({}), 2026), 'tba');
  assert.equal(progressOf(base({}), 2026), 0); // never invent progress
});

test('delay vs launch date', () => {
  assert.deepEqual(delayOf(base({ original_completion: '2026', expected_completion: '2027-Q2' })), { kind: 'delayed', months: 6, baseline: '2026' });
  assert.equal(delayOf(base({ original_completion: '2026' })).kind, 'date_dropped');
  assert.equal(delayOf(base({ expected_completion: '2026' })).kind, 'unknown');
  const hist = base({ expected_completion: '2028', date_history: [
    { expected_completion: '2026', recorded_at: '2025-01-01T00:00:00Z' },
    { expected_completion: '2028', recorded_at: '2026-01-01T00:00:00Z' }] });
  assert.deepEqual(delayOf(hist), { kind: 'delayed', months: 24, baseline: '2026' });
});

test('unfinished towers within 330 m', () => {
  const a = base({ slug: 'a' });
  const near = base({ slug: 'b', lat: 3.152, expected_completion: '2029' }); // ~222 m
  const far = base({ slug: 'c', lat: 3.16, expected_completion: '2029' });   // ~1.1 km
  const done = base({ slug: 'd', lat: 3.151, expected_completion: '2020' });
  assert.deepEqual(unfinishedNearby(a, [a, near, far, done], 2027).map((p) => p.slug), ['b']);
});
