// Shared by the Edge Function (Deno) and the web app (type-only import). No runtime imports here.

export const ACTIVITIES = ['laundromat', 'padel', 'gym', 'other'] as const;
export type Activity = (typeof ACTIVITIES)[number];

export const POI_CATEGORIES = ['school', 'mall', 'station', 'condo'] as const;
export type PoiCategory = (typeof POI_CATEGORIES)[number];

export interface AnalysisRequest {
  activity: Activity;
  /** only for activity = 'other' */
  custom_query?: string;
  lat: number;
  lng: number;
  radius_m: number;
  /** adds rating + userRatingCount to the Google field mask (higher Google SKU) */
  include_ratings?: boolean;
}

/** Google content: returned to the browser for display only. Never stored (only place_id is). */
export interface PlaceResult {
  place_id: string;
  name: string;
  lat: number;
  lng: number;
  distance_m: number;
  rating?: number | null;
  user_rating_count?: number | null;
}

export interface AnalysisSummary {
  competitor_count: number;
  /** true when Google's 60-result cap was reached on at least one query */
  truncated: boolean;
  nearest_m: number | null;
  avg_distance_m: number | null;
  density_per_km2: number;
}

export interface AnalysisResponse {
  run_id: string | null;
  competitors: PlaceResult[];
  pois: Record<PoiCategory, PlaceResult[]>;
  summary: AnalysisSummary;
  quota: { used: number; limit: number };
}

export interface ErrorResponse {
  error: string;
  code: 'unauthorized' | 'forbidden_origin' | 'bad_request' | 'quota_user' | 'quota_global' | 'upstream' | 'method' | 'too_large';
  quota?: { used: number; limit: number };
}
