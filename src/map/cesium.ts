import type { Landmark } from '../types';
import { KL_CENTER, type CameraTarget, type MapRenderer, type TowerFeature } from './renderer';

// CesiumJS (Apache-2.0) is loaded from a pinned CDN build only when this renderer is chosen,
// so the default MapLibre bundle stays small. No Cesium ion account is used.
const CESIUM_VERSION = '1.147.0';
const CDN = `https://cdn.jsdelivr.net/npm/cesium@${CESIUM_VERSION}/Build/Cesium`;
const UNKNOWN_HEIGHT_PAD_M = 3;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cesium = any;
declare global {
  interface Window {
    Cesium?: Cesium;
    CESIUM_BASE_URL?: string;
  }
}

function loadCesium(): Promise<Cesium> {
  if (window.Cesium) return Promise.resolve(window.Cesium);
  window.CESIUM_BASE_URL = CDN;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = `${CDN}/Widgets/widgets.css`;
  document.head.appendChild(css);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${CDN}/Cesium.js`;
    s.onload = () => resolve(window.Cesium);
    s.onerror = () => reject(new Error('Could not load CesiumJS'));
    document.head.appendChild(s);
  });
}

function ring(fp: TowerFeature['footprint']): number[] {
  const coords = (fp.type === 'MultiPolygon' ? (fp.coordinates as number[][][][])[0][0] : (fp.coordinates as number[][][])[0]);
  return coords.flatMap(([lng, lat]) => [lng, lat]);
}

export class CesiumRenderer implements MapRenderer {
  readonly kind = 'cesium' as const;
  private C!: Cesium;
  private viewer!: Cesium;
  private towers: TowerFeature[] = [];
  private landmarks: Landmark[] = [];
  private selected: string | null = null;
  private pickCb: (slug: string | null) => void = () => {};
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async mount(el: HTMLElement) {
    const C = (this.C = await loadCesium());
    C.GoogleMaps.defaultApiKey = this.apiKey;
    this.viewer = new C.Viewer(el, {
      baseLayer: false, baseLayerPicker: false, geocoder: false, globe: false,
      timeline: false, animation: false, homeButton: false, sceneModePicker: false,
      navigationHelpButton: false, fullscreenButton: false, infoBox: false, selectionIndicator: false,
      requestRenderMode: true,
    });
    this.viewer.scene.skyAtmosphere.show = true;
    // Google Photorealistic 3D Tiles. Cesium shows the required Google attribution in its credit display.
    const tileset = await C.createGooglePhotorealistic3DTileset({ onlyUsingWithGoogleGeocoder: true });
    this.viewer.scene.primitives.add(tileset);
    this.resetView(true);

    const handler = new C.ScreenSpaceEventHandler(this.viewer.scene.canvas);
    handler.setInputAction((e: { position: unknown }) => {
      const picked = this.viewer.scene.pick(e.position);
      const slug = picked?.id?.properties?.slug?.getValue?.() ?? null;
      this.pickCb(slug);
    }, C.ScreenSpaceEventType.LEFT_CLICK);
    this.render();
  }

  setTowers(t: TowerFeature[]) {
    this.towers = t;
    this.render();
  }
  setLandmarks(l: Landmark[]) {
    this.landmarks = l;
    this.render();
  }
  setSelected(slug: string | null) {
    this.selected = slug;
    this.render();
  }
  onPick(cb: (slug: string | null) => void) {
    this.pickCb = cb;
  }

  flyTo(t: CameraTarget) {
    const C = this.C;
    if (!C) return;
    this.viewer.camera.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(t.lng, t.lat, 120), 450), {
      offset: new C.HeadingPitchRange(C.Math.toRadians(-20), C.Math.toRadians(-30), 900),
    });
  }

  resetView(instant = false) {
    const C = this.C;
    if (!C) return;
    this.viewer.camera.flyTo({
      destination: C.Cartesian3.fromDegrees(KL_CENTER.lng - 0.012, KL_CENTER.lat - 0.026, 1500),
      orientation: { heading: C.Math.toRadians(20), pitch: C.Math.toRadians(-30) },
      duration: instant ? 0 : 1.5,
    });
  }

  destroy() {
    this.viewer?.destroy();
  }

  private render() {
    const C = this.C;
    if (!C || !this.viewer) return;
    const ents = this.viewer.entities;
    ents.suspendEvents();
    ents.removeAll();
    for (const l of this.landmarks) {
      if (!l.footprint) continue;
      ents.add({
        polygon: {
          hierarchy: C.Cartesian3.fromDegreesArray(ring(l.footprint)),
          extrudedHeight: l.height_m ?? 0, height: 0,
          material: C.Color.fromCssColorString('#5b6776').withAlpha(0.35),
        },
      });
    }
    for (const t of this.towers) {
      const color = C.Color.fromCssColorString(t.color);
      const full = t.height ?? UNKNOWN_HEIGHT_PAD_M;
      const solid = t.height == null ? 0 : full * t.progress;
      const hierarchy = C.Cartesian3.fromDegreesArray(ring(t.footprint));
      const properties = { slug: t.slug };
      const sel = t.slug === this.selected;
      if (solid > 0.5) {
        ents.add({ properties, polygon: { hierarchy, height: 0, extrudedHeight: solid, material: color.withAlpha(0.92), outline: sel, outlineColor: C.Color.WHITE } });
      }
      if (solid < full) {
        ents.add({ properties, polygon: { hierarchy, height: solid, extrudedHeight: full, material: color.withAlpha(0.25), outline: true, outlineColor: sel ? C.Color.WHITE : color } });
      }
      ents.add({
        properties,
        position: C.Cartesian3.fromDegrees(t.lng, t.lat, full + 25),
        label: {
          text: t.label + (t.flagged ? '  !' : ''),
          font: '600 13px Figtree, system-ui, sans-serif',
          fillColor: C.Color.fromCssColorString('#06121a'),
          showBackground: true,
          backgroundColor: t.flagged ? C.Color.fromCssColorString('#ef5461') : color,
          backgroundPadding: new C.Cartesian2(8, 4),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          scale: sel ? 1.15 : 1,
        },
      });
    }
    ents.resumeEvents();
    this.viewer.scene.requestRender();
  }
}
