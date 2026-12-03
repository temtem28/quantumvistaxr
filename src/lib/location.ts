import { FunctionsHttpError } from '@supabase/supabase-js';
import type { AnalysisRequest, AnalysisResponse, ErrorResponse } from '../../supabase/functions/_shared/types.ts';
import { supabase } from './supabase';

export type { Activity, AnalysisRequest, AnalysisResponse, PlaceResult, PoiCategory } from '../../supabase/functions/_shared/types.ts';
export { POI_CATEGORIES } from '../../supabase/functions/_shared/types.ts';

export class AnalysisError extends Error {
  code: ErrorResponse['code'] | 'network';
  quota?: { used: number; limit: number };
  constructor(message: string, code: AnalysisError['code'], quota?: AnalysisError['quota']) {
    super(message);
    this.code = code;
    this.quota = quota;
  }
}

/**
 * Calls the Edge Function with the signed-in user's JWT (added by supabase-js).
 * Google content in the response lives in React state only: never written to localStorage, IndexedDB or any cache.
 */
export async function runAnalysis(req: AnalysisRequest): Promise<AnalysisResponse> {
  if (!supabase) throw new AnalysisError('Backend not connected.', 'network');
  const { data, error } = await supabase.functions.invoke<AnalysisResponse>('location-analysis', { body: req });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = (await error.context.json().catch(() => null)) as ErrorResponse | null;
      if (body?.error) throw new AnalysisError(body.error, body.code, body.quota);
    }
    throw new AnalysisError('Could not reach the analysis service. Please try again.', 'network');
  }
  return data!;
}

/** Past runs: metadata and place_ids only (RLS: own rows). */
export interface RunRow {
  id: string;
  activity: AnalysisRequest['activity'];
  custom_query: string | null;
  center_lat: number;
  center_lng: number;
  radius_m: number;
  include_ratings: boolean;
  competitor_place_ids: string[];
  poi_place_ids: Record<string, string[]>;
  created_at: string;
}

export async function listRuns(limit = 10): Promise<RunRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('analysis_runs').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []) as RunRow[];
}

export async function deleteRun(id: string): Promise<void> {
  const { error } = await supabase!.from('analysis_runs').delete().eq('id', id);
  if (error) throw error;
}
