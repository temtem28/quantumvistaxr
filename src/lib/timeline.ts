import type { Project, Status } from '../types';

export const YEAR_MIN = 2024;
export const YEAR_MAX = 2030;
export const METRES_PER_FLOOR = 3.5;
export const NEARBY_RADIUS_M = 330;
export const FOREIGN_MIN_RM_KL = 1_000_000;

export const COLORS: Record<Status | 'flag', string> = {
  built: '#22b573',
  uc: '#13a6bc',
  tba: '#f2a31b',
  ann: '#8b97a8',
  flag: '#ef5461',
};
export const STATUS_LABEL: Record<Status, string> = {
  built: 'Delivered',
  uc: 'Under construction',
  tba: 'No confirmed date',
  ann: 'Announced',
};

/** 'YYYY' or 'YYYY-Qn' → comparable month index (YYYY = December, Qn = last month of the quarter). */
export function parseCompletion(s: string | null | undefined): { year: number; quarter: number | null; month: number } | null {
  if (!s) return null;
  const m = /^(\d{4})(?:-Q([1-4]))?$/.exec(s.trim());
  if (!m) return null;
  const year = +m[1];
  const quarter = m[2] ? +m[2] : null;
  return { year, quarter, month: year * 12 + (quarter ? quarter * 3 - 1 : 11) };
}

export function formatCompletion(s: string | null | undefined): string {
  const c = parseCompletion(s);
  if (!c) return 'Not confirmed';
  return c.quarter ? `Q${c.quarter} ${c.year}` : String(c.year);
}

export function statusOf(p: Project, year: number): Status {
  const c = parseCompletion(p.expected_completion);
  const start = p.construction_start_year;
  if (c && c.year <= year) return 'built';
  if (!c || p.stage === 'on_hold') {
    if (start && year < start) return 'ann';
    return 'tba';
  }
  if (p.stage === 'under_construction' || p.stage === 'completed' || (start != null && year >= start)) return 'uc';
  return 'ann';
}

/** Share of the tower drawn as built (0..1) in the given year. Never claims progress we do not know. */
export function progressOf(p: Project, year: number): number {
  const st = statusOf(p, year);
  if (st === 'built') return 1;
  if (st === 'ann') return 0;
  const c = parseCompletion(p.expected_completion);
  const start = p.construction_start_year;
  if (st === 'uc') {
    if (c && start != null && c.year > start) return Math.min(0.92, 0.12 + (0.8 * (year - start)) / (c.year - start));
    return 0.5;
  }
  // tba: show partial structure only if construction is confirmed
  return p.stage === 'under_construction' ? 0.55 : 0;
}

export function heightOf(p: { height_m: number | null; floors: number | null }): number | null {
  if (p.height_m != null) return Number(p.height_m);
  if (p.floors != null) return p.floors * METRES_PER_FLOOR;
  return null;
}

/** Baseline completion: the launch-material date, else the earliest recorded value. */
export function baselineCompletion(p: Project): string | null {
  if (p.original_completion) return p.original_completion;
  const first = [...p.date_history]
    .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
    .find((h) => h.expected_completion);
  return first?.expected_completion ?? null;
}

export type DelayInfo =
  | { kind: 'delayed'; months: number; baseline: string }
  | { kind: 'on_time'; baseline: string }
  | { kind: 'early'; months: number; baseline: string }
  | { kind: 'date_dropped'; baseline: string }
  | { kind: 'unknown' };

export function delayOf(p: Project): DelayInfo {
  const base = baselineCompletion(p);
  const b = parseCompletion(base);
  const e = parseCompletion(p.expected_completion);
  if (!b || !base) return { kind: 'unknown' };
  if (!e) return { kind: 'date_dropped', baseline: base };
  const d = e.month - b.month;
  if (d > 0) return { kind: 'delayed', months: d, baseline: base };
  if (d < 0) return { kind: 'early', months: -d, baseline: base };
  return { kind: 'on_time', baseline: base };
}

export const isFlagged = (p: Project) => {
  const d = delayOf(p);
  return d.kind === 'delayed' || d.kind === 'date_dropped';
};

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function unfinishedNearby(p: Project, all: Project[], year: number): Project[] {
  if (p.lat == null || p.lng == null) return [];
  const here = { lat: p.lat, lng: p.lng };
  return all.filter(
    (o) => o.slug !== p.slug && o.lat != null && o.lng != null &&
      statusOf(o, year) !== 'built' && distanceM(here, { lat: o.lat, lng: o.lng }) <= NEARBY_RADIUS_M,
  );
}

export const fmtRM = (n: number) =>
  n >= 1_000_000 ? `RM ${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M` : `RM ${n.toLocaleString('en-MY')}`;
