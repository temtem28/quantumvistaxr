import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Landmark } from '../types';
import { KL_CENTER, type CameraTarget, type MapRenderer, type TowerFeature } from './renderer';

// OpenFreeMap: free OSM vector tiles, no key. Buildings are extruded from OSM height / levels tags.
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const UNKNOWN_HEIGHT_PAD_M = 3; // towers with no known height are drawn as a low pad, never as an invented tower

const HOME = { center: [KL_CENTER.lng, KL_CENTER.lat] as [number, number], zoom: 14.1, pitch: 58, bearing: -24 };

const emptyFC = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });

export class MapLibreRenderer implements MapRenderer {
  readonly kind = 'maplibre' as const;
  private map!: MLMap;
  private towers: TowerFeature[] = [];
  private landmarks: Landmark[] = [];
  private selected: string | null = null;
  private markers = new Map<string, maplibregl.Marker>();
  private pickCb: (slug: string | null) => void = () => {};
  private ready = false;

  async mount(el: HTMLElement) {
    this.map = new maplibregl.Map({
      container: el,
      style: STYLE_URL,
      ...HOME,
      maxPitch: 75,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
    });
    this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    await new Promise<void>((resolve) => this.map.once('load', () => resolve()));

    // Tone down the OSM basemap buildings so project towers stand out.
    for (const layer of this.map.getStyle().layers ?? []) {
      if (layer.type === 'fill-extrusion') {
        this.map.setPaintProperty(layer.id, 'fill-extrusion-color', '#cfd6dd');
        this.map.setPaintProperty(layer.id, 'fill-extrusion-opacity', 0.75);
      }
    }
    const firstSymbol = this.map.getStyle().layers?.find((l) => l.type === 'symbol')?.id;

    this.map.addSource('towers', { type: 'geojson', data: emptyFC() });
    this.map.addSource('landmarks', { type: 'geojson', data: emptyFC() });
    this.map.addLayer({
      id: 'landmarks', type: 'fill-extrusion', source: 'landmarks',
      paint: { 'fill-extrusion-color': '#5b6776', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 0.85 },
    });
    // Solid (built) part
    this.map.addLayer({
      id: 'tower-solid', type: 'fill-extrusion', source: 'towers',
      paint: {
        'fill-extrusion-color': ['get', 'color'],
        'fill-extrusion-height': ['get', 'solidTop'],
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0.95,
      },
    });
    // Ghost (not yet built) part
    this.map.addLayer({
      id: 'tower-ghost', type: 'fill-extrusion', source: 'towers',
      paint: {
        'fill-extrusion-color': ['get', 'color'],
        'fill-extrusion-height': ['get', 'fullH'],
        'fill-extrusion-base': ['get', 'solidTop'],
        'fill-extrusion-opacity': 0.28,
      },
    });
    // Dashed footprint for announced / no-date / unknown height
    this.map.addLayer({
      id: 'tower-dash', type: 'line', source: 'towers', filter: ['==', ['get', 'dashed'], true],
      paint: { 'line-color': ['get', 'color'], 'line-width': 2, 'line-dasharray': [2, 1.5] },
    }, firstSymbol);
    this.map.addLayer({
      id: 'tower-selected', type: 'line', source: 'towers', filter: ['==', ['get', 'slug'], ''],
      paint: { 'line-color': '#ffffff', 'line-width': 4 },
    }, firstSymbol);

    this.map.on('click', (e) => {
      const hit = this.map.queryRenderedFeatures(e.point, { layers: ['tower-solid', 'tower-ghost'] })[0];
      this.pickCb((hit?.properties?.slug as string) ?? null);
    });
    for (const id of ['tower-solid', 'tower-ghost']) {
      this.map.on('mouseenter', id, () => (this.map.getCanvas().style.cursor = 'pointer'));
      this.map.on('mouseleave', id, () => (this.map.getCanvas().style.cursor = ''));
    }
    this.ready = true;
    this.render();
  }

  setTowers(towers: TowerFeature[]) {
    this.towers = towers;
    this.render();
  }

  setLandmarks(landmarks: Landmark[]) {
    this.landmarks = landmarks;
    this.render();
  }

  setSelected(slug: string | null) {
    this.selected = slug;
    if (!this.ready) return;
    this.map.setFilter('tower-selected', ['==', ['get', 'slug'], slug ?? '']);
    for (const [s, m] of this.markers) m.getElement().classList.toggle('is-selected', s === slug);
  }

  flyTo(t: CameraTarget) {
    this.map?.flyTo({ center: [t.lng, t.lat], zoom: Math.max(this.map.getZoom(), 15.6), pitch: 60, essential: true });
  }

  resetView() {
    this.map?.flyTo({ ...HOME, essential: true });
  }

  onPick(cb: (slug: string | null) => void) {
    this.pickCb = cb;
  }

  destroy() {
    this.markers.forEach((m) => m.remove());
    this.map?.remove();
  }

  private render() {
    if (!this.ready) return;
    const features: GeoJSON.Feature[] = this.towers.map((t) => {
      const fullH = t.height ?? UNKNOWN_HEIGHT_PAD_M;
      return {
        type: 'Feature',
        geometry: t.footprint as GeoJSON.Geometry,
        properties: {
          slug: t.slug, color: t.color, fullH,
          solidTop: t.height == null ? 0 : fullH * t.progress,
          dashed: t.height == null || t.progress === 0,
        },
      };
    });
    (this.map.getSource('towers') as GeoJSONSource).setData({ type: 'FeatureCollection', features });
    (this.map.getSource('landmarks') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: this.landmarks.filter((l) => l.footprint).map((l) => ({
        type: 'Feature', geometry: l.footprint as GeoJSON.Geometry,
        properties: { h: l.height_m ?? (l.floors ?? 0) * 3.5 },
      })),
    });
    this.syncMarkers();
  }

  /** HTML pills: status text (colour is never the only signal) + red "!" when delayed. */
  private syncMarkers() {
    const seen = new Set<string>();
    for (const t of this.towers) {
      seen.add(t.slug);
      let m = this.markers.get(t.slug);
      if (!m) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'map-pill';
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          this.pickCb(t.slug);
        });
        m = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -6] }).setLngLat([t.lng, t.lat]).addTo(this.map);
        this.markers.set(t.slug, m);
      }
      const el = m.getElement();
      el.style.setProperty('--c', t.color);
      el.setAttribute('aria-label', `${t.name}: ${t.label}${t.flagged ? ', delayed' : ''}`);
      el.innerHTML = `<span>${t.label}</span>${t.flagged ? '<b class="flag" aria-hidden="true">!</b>' : ''}`;
      el.classList.toggle('is-selected', t.slug === this.selected);
    }
    for (const [slug, m] of this.markers) {
      if (!seen.has(slug)) {
        m.remove();
        this.markers.delete(slug);
      }
    }
  }
}
