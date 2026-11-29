import type { Landmark, Polygon, Status } from '../types';

/** One project tower as the map should draw it for the selected year. */
export interface TowerFeature {
  slug: string;
  name: string;
  footprint: Polygon;
  lat: number;
  lng: number;
  status: Status;
  color: string;
  /** full height in metres, or null when neither height nor floors is known */
  height: number | null;
  /** 0..1 share drawn solid */
  progress: number;
  /** short text on the map pill: "Done", "2027", "TBA", "Announced" */
  label: string;
  flagged: boolean;
  sponsored: boolean;
}

export interface CameraTarget {
  lng: number;
  lat: number;
}

/**
 * Rendering backend contract. MapLibre (OSM buildings) and Cesium (Google Photorealistic 3D Tiles)
 * both implement it, so the app can switch with VITE_MAP_RENDERER or ?renderer=.
 */
export interface MapRenderer {
  readonly kind: 'maplibre' | 'cesium';
  mount(el: HTMLElement): Promise<void>;
  setTowers(towers: TowerFeature[]): void;
  setLandmarks(landmarks: Landmark[]): void;
  setSelected(slug: string | null): void;
  flyTo(target: CameraTarget): void;
  resetView(): void;
  onPick(cb: (slug: string | null) => void): void;
  destroy(): void;
}

export const KL_CENTER: CameraTarget = { lng: 101.7123, lat: 3.1505 };

export type RendererKind = 'maplibre' | 'cesium';

export function chooseRenderer(): RendererKind {
  const param = new URLSearchParams(location.search).get('renderer');
  const pref = (param || import.meta.env.VITE_MAP_RENDERER || 'auto') as string;
  const hasKey = !!import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (pref === 'cesium' && hasKey) return 'cesium';
  if (pref === 'maplibre') return 'maplibre';
  return hasKey && pref === 'auto' ? 'cesium' : 'maplibre';
}

export async function createRenderer(kind: RendererKind): Promise<MapRenderer> {
  if (kind === 'cesium') {
    const { CesiumRenderer } = await import('./cesium');
    return new CesiumRenderer(import.meta.env.VITE_GOOGLE_MAPS_API_KEY!);
  }
  const { MapLibreRenderer } = await import('./maplibre');
  return new MapLibreRenderer();
}
