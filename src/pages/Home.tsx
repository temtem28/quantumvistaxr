import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Dataset } from '../lib/data';
import { COLORS, STATUS_LABEL, YEAR_MAX, YEAR_MIN, formatCompletion, heightOf, isFlagged, progressOf, statusOf } from '../lib/timeline';
import { chooseRenderer, createRenderer, type MapRenderer, type TowerFeature } from '../map/renderer';
import { ProjectCard } from '../components/ProjectCard';
import { squareAround } from '../lib/geo';
import type { Project, Status } from '../types';

const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function labelFor(p: Project, st: Status) {
  if (st === 'built') return 'Done';
  if (st === 'tba') return 'TBA';
  if (st === 'ann') return p.expected_completion ? `Ann. ${formatCompletion(p.expected_completion)}` : 'Announced';
  return formatCompletion(p.expected_completion);
}

export function Home({ data }: { data: Dataset }) {
  const [year, setYear] = useState(() => Math.min(YEAR_MAX, Math.max(YEAR_MIN, new Date().getFullYear() + 1)));
  const [showTBA, setShowTBA] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const renderer = useRef<MapRenderer | null>(null);
  const [rendererKind, setRendererKind] = useState<string>('');

  const visible = useMemo(
    () => data.projects.filter((p) => showTBA || statusOf(p, year) !== 'tba'),
    [data.projects, showTBA, year],
  );
  const towers: TowerFeature[] = useMemo(
    () =>
      visible
        .filter((p) => p.lat != null && p.lng != null)
        .map((p) => {
          const st = statusOf(p, year);
          return {
            slug: p.slug, name: p.name, footprint: p.footprint ?? squareAround(p.lat!, p.lng!), lat: p.lat!, lng: p.lng!,
            status: st, color: COLORS[st], height: heightOf(p), progress: progressOf(p, year),
            label: labelFor(p, st), flagged: isFlagged(p) && st !== 'built', sponsored: p.sponsored,
          };
        }),
    [visible, year],
  );
  const counts = useMemo(() => {
    const c: Record<Status, number> = { built: 0, uc: 0, tba: 0, ann: 0 };
    visible.forEach((p) => c[statusOf(p, year)]++);
    return c;
  }, [visible, year]);
  const selectedProject = data.projects.find((p) => p.slug === selected) ?? null;

  // mount renderer once
  useEffect(() => {
    let cancelled = false;
    const kind = chooseRenderer();
    (async () => {
      try {
        const r = await createRenderer(kind);
        if (cancelled || !mapEl.current) return;
        renderer.current = r;
        r.onPick((slug) => setSelected(slug));
        await r.mount(mapEl.current);
        if (cancelled) return;
        setRendererKind(r.kind);
        r.setLandmarks(data.landmarks);
        r.setTowers(towersRef.current);
      } catch (e) {
        setMapError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
      renderer.current?.destroy();
      renderer.current = null;
    };
  }, [data.landmarks]);

  const towersRef = useRef(towers);
  useEffect(() => {
    towersRef.current = towers;
    renderer.current?.setTowers(towers);
  }, [towers]);
  useEffect(() => renderer.current?.setSelected(selected), [selected, rendererKind]);

  // timeline playback
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setYear((y) => {
        if (y >= YEAR_MAX) {
          setPlaying(false);
          return y;
        }
        return y + 1;
      });
    }, REDUCED ? 2000 : 1300);
    return () => clearInterval(t);
  }, [playing]);

  // close the card if its project gets hidden by the TBA toggle
  useEffect(() => {
    if (selected && !visible.some((p) => p.slug === selected)) setSelected(null);
  }, [visible, selected]);

  const pick = (p: Project) => {
    setSelected(p.slug);
    if (p.lat != null && p.lng != null) renderer.current?.flyTo({ lat: p.lat, lng: p.lng });
  };

  return (
    <div id="app">
      <header>
        <h1>KL Skyline Timeline</h1>
        <span className="tag">
          Premium KL residences · when each tower is due
          {data.mode === 'demo' && <span className="demo" title="Supabase is not configured; showing bundled seed data">Demo data</span>}
        </span>
        <Link to="/location" className="navlink">Location analysis →</Link>
      </header>

      <main id="stage">
        <div ref={mapEl} className="map" role="region" aria-label="3D map of Kuala Lumpur residential towers coloured by delivery status" />
        {mapError && <div className="map-error glass" role="alert">Map could not load: {mapError}</div>}
        <div id="summary" className="glass" aria-live="polite">
          <div className="yr">{year}</div>
          <div className="counts">
            <span><i className="dot" style={{ background: COLORS.built }} />{counts.built} delivered</span>
            <span><i className="dot" style={{ background: COLORS.uc }} />{counts.uc} under construction</span>
            {showTBA && <span><i className="dot" style={{ background: COLORS.tba }} />{counts.tba} no date</span>}
            <span><i className="dot" style={{ background: COLORS.ann }} />{counts.ann} announced</span>
          </div>
        </div>
        {selectedProject && <ProjectCard key={selectedProject.slug} project={selectedProject} all={visible} year={year} onClose={() => setSelected(null)} />}
      </main>

      <footer>
        <div className="yrow">
          <button
            id="play"
            onClick={() => {
              if (!playing && year >= YEAR_MAX) setYear(YEAR_MIN);
              setPlaying(!playing);
            }}
            aria-label={playing ? 'Pause the timeline' : 'Play the timeline'}
          >
            {playing ? '❚❚ Pause' : '▶ Play'}
          </button>
          <div className="slide">
            <input
              type="range" min={YEAR_MIN} max={YEAR_MAX} step={1} value={year}
              onChange={(e) => { setPlaying(false); setYear(+e.target.value); }}
              aria-label="Year shown on the map" aria-valuetext={String(year)}
            />
            <div className="ticks" aria-hidden="true">
              {Array.from({ length: YEAR_MAX - YEAR_MIN + 1 }, (_, i) => <span key={i}>{YEAR_MIN + i}</span>)}
            </div>
          </div>
        </div>
        <div className="opts">
          <label><input type="checkbox" checked={showTBA} onChange={(e) => setShowTBA(e.target.checked)} /> Show projects with no confirmed date</label>
          <span className="legend">
            {(['built', 'uc', 'tba', 'ann'] as Status[]).map((s) => (
              <span key={s}><i className="dot" style={{ background: COLORS[s] }} />{STATUS_LABEL[s]}</span>
            ))}
            <span><i className="dot" style={{ background: COLORS.flag }} />Delayed (!)</span>
          </span>
        </div>
        <div id="chips" role="group" aria-label="Projects">
          {visible.map((p) => {
            const st = statusOf(p, year);
            return (
              <button key={p.slug} type="button" aria-pressed={p.slug === selected} onClick={() => pick(p)} title={STATUS_LABEL[st]}>
                <i className="dot" style={{ background: COLORS[st] }} />
                {p.name}
                {p.sponsored && <em className="sp">Sponsored</em>}
                {isFlagged(p) && st !== 'built' && <b className="chipflag" aria-label="delayed">!</b>}
                {p.lat == null && <span className="noloc" title="Location not confirmed — not drawn on the map">· no location</span>}
              </button>
            );
          })}
        </div>
        <details className="fine">
          <summary>About this data</summary>
          Independent listing: sponsors pay for visibility only and cannot change dates, floors, delays or prices.
          Rows marked Unverified are leads from public sources, not yet checked. Heights estimated at 3.5 m per floor where not published.
          {rendererKind && ` Map: ${rendererKind === 'cesium' ? 'Google Photorealistic 3D Tiles' : 'OpenStreetMap buildings'}.`}
        </details>
      </footer>
    </div>
  );
}
