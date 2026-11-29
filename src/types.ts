export type Stage = 'announced' | 'under_construction' | 'completed' | 'on_hold';

export interface Polygon {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: number[][][] | number[][][][];
}

export interface ProjectSource {
  id?: string;
  field: string | null;
  url: string | null;
  title: string | null;
  retrieved_at?: string | null;
}

export interface DateHistoryEntry {
  id?: string;
  expected_completion: string | null;
  recorded_at: string;
  source_id?: string | null;
}

export interface Project {
  id?: string;
  slug: string;
  name: string;
  developer: string | null;
  district: string | null;
  lat: number | null;
  lng: number | null;
  footprint: Polygon | null;
  floors: number | null;
  height_m: number | null;
  units: number | null;
  tenure: 'freehold' | 'leasehold' | null;
  product_type: string | null;
  stage: Stage | null;
  construction_start_year: number | null;
  expected_completion: string | null;
  original_completion: string | null;
  price_from_rm: number | null;
  psf_min: number | null;
  psf_max: number | null;
  sponsored: boolean;
  tour_url: string | null;
  verified: boolean;
  verified_at: string | null;
  notes: string | null;
  location_precision: 'building' | 'site' | 'area' | null;
  footprint_source: 'osm' | 'square' | null;
  sources: ProjectSource[];
  date_history: DateHistoryEntry[];
}

export interface Landmark {
  slug: string;
  name: string;
  height_m: number | null;
  floors: number | null;
  lat: number | null;
  lng: number | null;
  footprint: Polygon | null;
  note?: string;
}

/** Map state of a project in a given year. */
export type Status = 'built' | 'uc' | 'tba' | 'ann';
