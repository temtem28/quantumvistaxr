import type { AnalysisResponse, ErrorResponse, PlaceResult, PoiCategory } from './types.ts';
import { POI_CATEGORIES } from './types.ts';
import {
  MAX_PAGES, POI_QUERIES, boundingBox, dedupe, fieldMask, parsePlaces, queriesFor, searchBody, summarize, validateRequest,
} from './analysis.ts';

export const PLACES_URL = 'https://places.googleapis.com/v1/places:searchText';
const MAX_BODY_BYTES = 2048;
const UPSTREAM_TIMEOUT_MS = 8000;

export interface SavedRun {
  user_id: string;
  activity: string;
  custom_query: string | null;
  center_lat: number;
  center_lng: number;
  radius_m: number;
  include_ratings: boolean;
  /** place_id ONLY. No names, addresses, ratings or coordinates of places. */
  competitor_place_ids: string[];
  poi_place_ids: Record<string, string[]>;
}

export interface Deps {
  googleKey: string;
  allowedOrigins: string[];
  globalDailyLimit: number;
  fetchImpl: typeof fetch;
  /** Returns the user id for a real signed-in user's JWT; null for anon key, expired or invalid tokens. */
  getUserId(jwt: string): Promise<string | null>;
  consumeQuota(userId: string, globalLimit: number): Promise<{ allowed: boolean; reason: 'user' | 'global' | null; used: number; limit: number }>;
  refundQuota(userId: string): Promise<void>;
  saveRun(run: SavedRun): Promise<string | null>;
  log?(event: Record<string, unknown>): void;
}

class UpstreamError extends Error {}

export function createHandler(deps: Deps) {
  const log = deps.log ?? ((e) => console.log(JSON.stringify(e)));

  function headers(origin: string | null): Headers {
    const h = new Headers({
      'Content-Type': 'application/json',
      // Google content must not be cached anywhere (browser, CDN, proxy).
      'Cache-Control': 'no-store, no-cache, max-age=0',
      Pragma: 'no-cache',
      Vary: 'Origin',
      'X-Content-Type-Options': 'nosniff',
    });
    if (origin && deps.allowedOrigins.includes(origin)) {
      h.set('Access-Control-Allow-Origin', origin);
      h.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info');
      h.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      h.set('Access-Control-Max-Age', '600');
    }
    return h;
  }
  const json = (status: number, body: AnalysisResponse | ErrorResponse, origin: string | null) =>
    new Response(JSON.stringify(body), { status, headers: headers(origin) });
  const err = (status: number, code: ErrorResponse['code'], error: string, origin: string | null, quota?: ErrorResponse['quota']) =>
    json(status, { error, code, ...(quota ? { quota } : {}) }, origin);

  /** One Text Search, following nextPageToken up to MAX_PAGES. Counts calls. */
  async function searchAll(query: string, bbox: ReturnType<typeof boundingBox>, center: { lat: number; lng: number }, radius: number, ratings: boolean, maxPages: number, counter: { calls: number }) {
    const all: PlaceResult[] = [];
    let token: string | undefined;
    let truncated = false;
    for (let page = 1; page <= maxPages; page++) {
      counter.calls++;
      let res: Response;
      try {
        res = await deps.fetchImpl(PLACES_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': deps.googleKey, 'X-Goog-FieldMask': fieldMask(ratings) },
          body: JSON.stringify(searchBody(query, bbox, token)),
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          cache: 'no-store',
        });
      } catch {
        throw new UpstreamError('timeout_or_network');
      }
      if (!res.ok) throw new UpstreamError(`status_${res.status}`);
      const data = await res.json();
      all.push(...parsePlaces(data, center, radius, ratings));
      token = typeof data?.nextPageToken === 'string' && data.nextPageToken ? data.nextPageToken : undefined;
      if (!token) break;
      if (page === maxPages) truncated = true;
    }
    return { places: all, truncated };
  }

  return async function handle(req: Request): Promise<Response> {
    const origin = req.headers.get('Origin');
    if (origin && !deps.allowedOrigins.includes(origin)) return err(403, 'forbidden_origin', 'Origin not allowed.', null);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(origin) });
    if (req.method !== 'POST') return err(405, 'method', 'Use POST.', origin);

    const jwt = /^Bearer\s+(.+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1];
    const userId = jwt ? await deps.getUserId(jwt).catch(() => null) : null;
    if (!userId) return err(401, 'unauthorized', 'Sign in to run a location analysis.', origin);

    if (!deps.googleKey) return err(503, 'upstream', 'The places service is not configured.', origin);

    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return err(413, 'too_large', 'Request too large.', origin);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return err(400, 'bad_request', 'Invalid JSON.', origin); }
    const v = validateRequest(body);
    if (!v.ok) return err(400, 'bad_request', v.error, origin);
    const r = v.value;

    const q = await deps.consumeQuota(userId, deps.globalDailyLimit);
    if (!q.allowed) {
      return q.reason === 'global'
        ? err(429, 'quota_global', 'The service has reached its daily limit. Please try again tomorrow.', origin)
        : err(429, 'quota_user', `You have used your ${q.limit} analyses for today.`, origin, { used: q.used, limit: q.limit });
    }

    const center = { lat: r.lat, lng: r.lng };
    const bbox = boundingBox(r.lat, r.lng, r.radius_m);
    const counter = { calls: 0 };
    try {
      const competitorQueries = queriesFor(r.activity, r.custom_query);
      const [comp, ...poiRes] = await Promise.all([
        Promise.all(competitorQueries.map((qq) => searchAll(qq, bbox, center, r.radius_m, r.include_ratings, MAX_PAGES, counter))),
        // POIs: first page only, no ratings, to keep cost bounded
        ...POI_CATEGORIES.map((c) => searchAll(POI_QUERIES[c], bbox, center, r.radius_m, false, 1, counter)),
      ]);
      const competitors = dedupe(comp.flatMap((c) => c.places));
      const truncated = comp.some((c) => c.truncated);
      const pois = {} as Record<PoiCategory, PlaceResult[]>;
      POI_CATEGORIES.forEach((c, i) => { pois[c] = dedupe(poiRes[i].places); });

      let runId: string | null = null;
      try {
        runId = await deps.saveRun({
          user_id: userId,
          activity: r.activity,
          custom_query: r.custom_query,
          center_lat: r.lat, center_lng: r.lng, radius_m: r.radius_m, include_ratings: r.include_ratings,
          competitor_place_ids: competitors.map((p) => p.place_id),
          poi_place_ids: Object.fromEntries(POI_CATEGORIES.map((c) => [c, pois[c].map((p) => p.place_id)])),
        });
      } catch {
        log({ event: 'save_run_failed', user_id: userId });
      }
      log({ event: 'analysis_ok', user_id: userId, activity: r.activity, radius_m: r.radius_m, google_calls: counter.calls, competitors: competitors.length });
      return json(200, { run_id: runId, competitors, pois, summary: summarize(competitors, r.radius_m, truncated), quota: { used: q.used, limit: q.limit } }, origin);
    } catch (e) {
      await deps.refundQuota(userId).catch(() => {});
      log({ event: 'upstream_error', user_id: userId, reason: e instanceof UpstreamError ? e.message : 'unknown', google_calls: counter.calls });
      return err(502, 'upstream', 'The places service is unavailable right now. Your analysis was not counted. Please try again.', origin);
    }
  };
}
