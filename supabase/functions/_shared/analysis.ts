import type { Activity, AnalysisRequest, AnalysisSummary, PlaceResult, PoiCategory } from './types.ts';
import { ACTIVITIES } from './types.ts';

/** Greater Kuala Lumpur / Klang Valley box. Requests outside are rejected (cost + abuse control). */
export const KL_BOUNDS = { south: 2.95, north: 3.35, west: 101.45, east: 101.85 };
export const RADIUS_MIN_M = 200;
export const RADIUS_MAX_M = 3000;
export const PAGE_SIZE = 20;       // Text Search page size
export const MAX_PAGES = 3;        // Google caps Text Search at 60 results (3 x 20)
export const CUSTOM_QUERY_MAX = 60;

const QUERIES: Record<Exclude<Activity, 'other'>, string[]> = {
  laundromat: ['self-service laundry', 'laundromat'],
  padel: ['padel court', 'padel'],
  gym: ['gym', 'fitness centre'],
};

/** One Text Search per category (first page only, to keep cost bounded). */
export const POI_QUERIES: Record<PoiCategory, string> = {
  school: 'school',
  mall: 'shopping mall',
  station: 'LRT MRT monorail station',
  condo: 'condominium',
};

export type Validation = { ok: true; value: Required<Omit<AnalysisRequest, 'custom_query'>> & { custom_query: string | null } } | { ok: false; error: string };

export function sanitizeQuery(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N} \-&'.,/]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CUSTOM_QUERY_MAX);
}

export function validateRequest(body: unknown): Validation {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'Body must be a JSON object.' };
  const b = body as Record<string, unknown>;
  if (!ACTIVITIES.includes(b.activity as Activity)) return { ok: false, error: 'Unknown activity.' };
  const activity = b.activity as Activity;
  const lat = b.lat, lng = b.lng, radius = b.radius_m;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, error: 'lat and lng must be numbers.' };
  }
  if (lat < KL_BOUNDS.south || lat > KL_BOUNDS.north || lng < KL_BOUNDS.west || lng > KL_BOUNDS.east) {
    return { ok: false, error: 'The point must be inside Greater Kuala Lumpur.' };
  }
  if (typeof radius !== 'number' || !Number.isFinite(radius) || radius < RADIUS_MIN_M || radius > RADIUS_MAX_M) {
    return { ok: false, error: `radius_m must be between ${RADIUS_MIN_M} and ${RADIUS_MAX_M}.` };
  }
  if (b.include_ratings !== undefined && typeof b.include_ratings !== 'boolean') {
    return { ok: false, error: 'include_ratings must be a boolean.' };
  }
  let custom: string | null = null;
  if (activity === 'other') {
    custom = sanitizeQuery(b.custom_query);
    if (custom.length < 2) return { ok: false, error: 'Describe the activity (2 to 60 characters).' };
  }
  return {
    ok: true,
    value: { activity, custom_query: custom, lat, lng, radius_m: Math.round(radius), include_ratings: b.include_ratings === true },
  };
}

export function queriesFor(activity: Activity, custom: string | null): string[] {
  return activity === 'other' ? [custom ?? ''] : QUERIES[activity];
}

export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Rectangle that fully contains the circle. Text Search only supports a rectangle as locationRestriction. */
export function boundingBox(lat: number, lng: number, radiusM: number) {
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
  return {
    low: { latitude: lat - dLat, longitude: lng - dLng },
    high: { latitude: lat + dLat, longitude: lng + dLng },
  };
}

/** Field mask kept minimal: id, name, location (+ ratings only when asked). nextPageToken is required for pagination. */
export function fieldMask(includeRatings: boolean): string {
  const f = ['places.id', 'places.displayName', 'places.location'];
  if (includeRatings) f.push('places.rating', 'places.userRatingCount');
  f.push('nextPageToken');
  return f.join(',');
}

export function searchBody(query: string, bbox: ReturnType<typeof boundingBox>, pageToken?: string) {
  return {
    textQuery: query,
    pageSize: PAGE_SIZE,
    locationRestriction: { rectangle: bbox },
    ...(pageToken ? { pageToken } : {}),
  };
}

interface GooglePlace {
  id?: unknown;
  displayName?: { text?: unknown };
  location?: { latitude?: unknown; longitude?: unknown };
  rating?: unknown;
  userRatingCount?: unknown;
}

/** Parses a Text Search page; keeps only places strictly inside the circle. */
export function parsePlaces(json: unknown, center: { lat: number; lng: number }, radiusM: number, withRatings: boolean): PlaceResult[] {
  const places = (json as { places?: GooglePlace[] } | null)?.places;
  if (!Array.isArray(places)) return [];
  const out: PlaceResult[] = [];
  for (const p of places) {
    const lat = p.location?.latitude, lng = p.location?.longitude;
    if (typeof p.id !== 'string' || typeof lat !== 'number' || typeof lng !== 'number') continue;
    const distance_m = Math.round(haversineM(center, { lat, lng }));
    if (distance_m > radiusM) continue;
    const r: PlaceResult = {
      place_id: p.id,
      name: typeof p.displayName?.text === 'string' ? p.displayName.text : '',
      lat, lng, distance_m,
    };
    if (withRatings) {
      r.rating = typeof p.rating === 'number' ? p.rating : null;
      r.user_rating_count = typeof p.userRatingCount === 'number' ? p.userRatingCount : null;
    }
    out.push(r);
  }
  return out;
}

/** Same place found by several queries → keep once, sorted by distance. */
export function dedupe(places: PlaceResult[]): PlaceResult[] {
  const byId = new Map<string, PlaceResult>();
  for (const p of places) if (!byId.has(p.place_id)) byId.set(p.place_id, p);
  return [...byId.values()].sort((a, b) => a.distance_m - b.distance_m);
}

export function summarize(competitors: PlaceResult[], radiusM: number, truncated: boolean): AnalysisSummary {
  const areaKm2 = (Math.PI * radiusM * radiusM) / 1e6;
  const n = competitors.length;
  return {
    competitor_count: n,
    truncated,
    nearest_m: n ? competitors[0].distance_m : null,
    avg_distance_m: n ? Math.round(competitors.reduce((s, p) => s + p.distance_m, 0) / n) : null,
    density_per_km2: Math.round((n / areaKm2) * 10) / 10,
  };
}
