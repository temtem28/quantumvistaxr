import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { APIProvider, AdvancedMarker, Circle, Map as GoogleMap, Pin, useMap } from '@vis.gl/react-google-maps';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  AnalysisError, POI_CATEGORIES, deleteRun, listRuns, runAnalysis,
  type Activity, type AnalysisResponse, type PlaceResult, type PoiCategory, type RunRow,
} from '../lib/location';

const KLCC = { lat: 3.1579, lng: 101.7116 };
const KL_BOUNDS = { south: 2.95, north: 3.35, west: 101.45, east: 101.85 };
const JS_KEY = import.meta.env.VITE_GOOGLE_MAPS_JS_KEY as string | undefined;
// Advanced markers need a Map ID. DEMO_MAP_ID works for development; create your own in Google Cloud for production.
const MAP_ID = (import.meta.env.VITE_GOOGLE_MAP_ID as string | undefined) || 'DEMO_MAP_ID';

const ACTIVITY_LABEL: Record<Activity, string> = { laundromat: 'Laundromat', padel: 'Padel', gym: 'Gym', other: 'Other' };
// Glyph letters so categories never rely on colour alone.
const POI_META: Record<PoiCategory, { label: string; glyph: string; color: string }> = {
  school: { label: 'Schools', glyph: 'S', color: '#8b5cf6' },
  mall: { label: 'Malls', glyph: 'M', color: '#f2a31b' },
  station: { label: 'Stations', glyph: 'T', color: '#13a6bc' },
  condo: { label: 'Condos', glyph: 'C', color: '#22b573' },
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const fmtDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m} m`);

export function Location() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    if (!supabase) return setSession(null);
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <div className="loc">
      <header className="loc-head">
        <div>
          <h1>Location analysis</h1>
          <span className="tag">Count competitors and see what is around a point in Kuala Lumpur</span>
        </div>
        <nav className="row">
          <Link to="/">Tower map</Link>
          {session && <button className="ghost" onClick={() => supabase!.auth.signOut()}>Sign out</button>}
        </nav>
      </header>
      {!supabase ? (
        <p className="notice">Supabase is not configured, so analyses are unavailable (see README).</p>
      ) : !JS_KEY ? (
        <p className="notice">Set <code>VITE_GOOGLE_MAPS_JS_KEY</code> in <code>.env.local</code> to show the map (see README).</p>
      ) : session === undefined ? (
        <p className="notice">Loading…</p>
      ) : !session ? (
        <SignIn />
      ) : (
        <Analyzer />
      )}
    </div>
  );
}

function SignIn() {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState('sending');
    const email = String(new FormData(e.currentTarget).get('email')).trim();
    const { error } = await supabase!.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/location` } });
    if (error) { setState('error'); setMsg(error.message); } else setState('sent');
  }
  return (
    <section className="panel" aria-labelledby="signin">
      <h2 id="signin">Sign in to run an analysis</h2>
      <p className="muted">Each analysis uses a paid Google service, so we ask you to sign in. We email you a one-time link: no password.</p>
      {state === 'sent' ? (
        <p className="ok" role="status">Check your inbox for the sign-in link.</p>
      ) : (
        <form onSubmit={onSubmit} className="stack">
          <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          <button className="cta" type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Email me a link'}</button>
          {state === 'error' && <p className="err" role="alert">{msg}</p>}
        </form>
      )}
    </section>
  );
}

function Analyzer() {
  const [activity, setActivity] = useState<Activity>('laundromat');
  const [custom, setCustom] = useState('');
  const [radius, setRadius] = useState(1000);
  const [ratings, setRatings] = useState(false);
  const [center, setCenter] = useState(KLCC);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AnalysisResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [shown, setShown] = useState<Record<PoiCategory, boolean>>({ school: true, mall: true, station: true, condo: true });
  const [history, setHistory] = useState<RunRow[]>([]);

  const refreshHistory = useCallback(() => { listRuns().then(setHistory).catch(() => {}); }, []);
  useEffect(refreshHistory, [refreshHistory]);

  const place = (lat: number, lng: number) => {
    setCenter({ lat: clamp(lat, KL_BOUNDS.south, KL_BOUNDS.north), lng: clamp(lng, KL_BOUNDS.west, KL_BOUNDS.east) });
    setResult(null); // results belong to the previous point
    setSelected(null);
  };

  async function onRun(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (activity === 'other' && custom.trim().length < 2) return setError('Describe the activity (for example “bubble tea”).');
    setBusy(true);
    try {
      const res = await runAnalysis({ activity, custom_query: activity === 'other' ? custom.trim() : undefined, ...center, radius_m: radius, include_ratings: ratings });
      setResult(res);
      setSelected(null);
      refreshHistory();
    } catch (err) {
      setError(err instanceof AnalysisError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const rerun = (r: RunRow) => {
    setActivity(r.activity); setCustom(r.custom_query ?? ''); setRadius(r.radius_m); setRatings(r.include_ratings);
    setCenter({ lat: r.center_lat, lng: r.center_lng }); setResult(null); setSelected(null);
  };

  const used = result?.quota;
  return (
    <div className="loc-body">
      <div className="loc-map">
        <APIProvider apiKey={JS_KEY!} region="MY" language="en">
          <GoogleMap
            mapId={MAP_ID}
            defaultCenter={KLCC}
            defaultZoom={14}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            fullscreenControl={false}
            restriction={{ latLngBounds: { north: 3.5, south: 2.8, west: 101.3, east: 102.0 }, strictBounds: false }}
            onClick={(e) => e.detail.latLng && place(e.detail.latLng.lat, e.detail.latLng.lng)}
            aria-label="Map for choosing the analysis point"
          >
            <Circle center={center} radius={radius} strokeColor="#13a6bc" strokeWeight={2} fillColor="#13a6bc" fillOpacity={0.08} clickable={false} />
            <AdvancedMarker position={center} draggable onDragEnd={(e) => e.latLng && place(e.latLng.lat(), e.latLng.lng())} title="Analysis point (drag to move)">
              <Pin background="#0e1620" borderColor="#fff" glyphColor="#fff" glyph="●" />
            </AdvancedMarker>
            {result && <ResultMarkers result={result} selected={selected} shown={shown} onSelect={setSelected} />}
            <FitToCircle center={center} radius={radius} trigger={result} />
          </GoogleMap>
        </APIProvider>
      </div>

      <div className="loc-panel">
        <form className="panel stack" onSubmit={onRun}>
          <h2>1. What and where</h2>
          <label>Activity
            <select value={activity} onChange={(e) => setActivity(e.target.value as Activity)}>
              {(Object.keys(ACTIVITY_LABEL) as Activity[]).map((a) => <option key={a} value={a}>{ACTIVITY_LABEL[a]}</option>)}
            </select>
          </label>
          {activity === 'other' && (
            <label>Describe it<input value={custom} maxLength={60} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. bubble tea, pet grooming" /></label>
          )}
          <label>Radius: <strong>{fmtDist(radius)}</strong>
            <input type="range" min={200} max={3000} step={100} value={radius} onChange={(e) => { setRadius(+e.target.value); setResult(null); setSelected(null); }} />
          </label>
          <p className="muted small">Tap the map or drag the black pin to set the centre ({center.lat.toFixed(4)}, {center.lng.toFixed(4)}).</p>
          <label className="check">
            <input type="checkbox" checked={ratings} onChange={(e) => setRatings(e.target.checked)} />
            Include ratings and review counts (costs more per analysis)
          </label>
          <button className="cta" type="submit" disabled={busy}>{busy ? 'Analysing…' : 'Run analysis'}</button>
          {error && <p className="err" role="alert">{error}</p>}
          {used && <p className="muted small" role="status">{Math.max(used.limit - used.used, 0)} of {used.limit} analyses left today.</p>}
        </form>

        {result && <Results result={result} radius={radius} selected={selected} onSelect={setSelected} shown={shown} setShown={setShown} ratings={ratings} />}

        <section className="panel">
          <h2>Recent analyses</h2>
          {history.length === 0 ? <p className="muted small">Nothing yet. We keep only the settings and Google place IDs of each run, so you can match them later.</p> : (
            <ul className="hist">
              {history.map((r) => (
                <li key={r.id}>
                  <span>
                    <strong>{r.activity === 'other' ? r.custom_query : ACTIVITY_LABEL[r.activity]}</strong> · {fmtDist(r.radius_m)} · {r.competitor_place_ids.length} places
                    <br /><span className="muted small">{new Date(r.created_at).toLocaleString('en-GB')}</span>
                  </span>
                  <span className="row">
                    <button type="button" className="ghost" onClick={() => rerun(r)}>Load</button>
                    <button type="button" className="ghost" aria-label="Delete this run" onClick={() => deleteRun(r.id).then(refreshHistory)}>×</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="fine">
          Place data © Google, shown on Google Maps. It is fetched live for each analysis and is not stored or cached by us
          (only Google place IDs are kept). Counts can miss closed or unlisted businesses and are capped at 60 results per search term.
        </p>
      </div>
    </div>
  );
}

/** Keeps the whole circle in view when the radius or the results change. */
function FitToCircle({ center, radius, trigger }: { center: { lat: number; lng: number }; radius: number; trigger: unknown }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    const dLat = radius / 111320, dLng = radius / (111320 * Math.cos((center.lat * Math.PI) / 180));
    map.fitBounds({ north: center.lat + dLat, south: center.lat - dLat, east: center.lng + dLng, west: center.lng - dLng }, 24);
  }, [map, center.lat, center.lng, radius, trigger]);
  return null;
}

function ResultMarkers({ result, selected, shown, onSelect }: { result: AnalysisResponse; selected: string | null; shown: Record<PoiCategory, boolean>; onSelect: (id: string | null) => void }) {
  return (
    <>
      {POI_CATEGORIES.filter((c) => shown[c]).flatMap((c) =>
        result.pois[c].map((p) => (
          <AdvancedMarker key={`${c}-${p.place_id}`} position={{ lat: p.lat, lng: p.lng }} title={`${POI_META[c].label.slice(0, -1)}: ${p.name}`} zIndex={1}>
            <Pin background={POI_META[c].color} borderColor="#fff" glyphColor="#fff" glyph={POI_META[c].glyph} scale={0.7} />
          </AdvancedMarker>
        )),
      )}
      {result.competitors.map((p, i) => (
        <AdvancedMarker key={p.place_id} position={{ lat: p.lat, lng: p.lng }} title={p.name} onClick={() => onSelect(p.place_id)} zIndex={p.place_id === selected ? 10 : 5}>
          <Pin background={p.place_id === selected ? '#ef5461' : '#0e1620'} borderColor="#fff" glyphColor="#fff" glyph={String(i + 1)} scale={p.place_id === selected ? 1.2 : 1} />
        </AdvancedMarker>
      ))}
    </>
  );
}

function Results({ result, radius, selected, onSelect, shown, setShown, ratings }: {
  result: AnalysisResponse; radius: number; selected: string | null; onSelect: (id: string | null) => void;
  shown: Record<PoiCategory, boolean>; setShown: (s: Record<PoiCategory, boolean>) => void; ratings: boolean;
}) {
  const s = result.summary;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [result]);
  return (
    <section className="panel" aria-labelledby="res" ref={ref}>
      <h2 id="res">2. Results</h2>
      <div className="kpis">
        <div><strong>{s.competitor_count}</strong><span>competitors</span></div>
        <div><strong>{s.nearest_m == null ? '—' : fmtDist(s.nearest_m)}</strong><span>nearest</span></div>
        <div><strong>{s.density_per_km2}</strong><span>per km²</span></div>
      </div>
      {s.truncated && <p className="note warn">Google returns at most 60 results per search term and this area reached that cap. Reduce the radius for an exact count.</p>}
      {s.competitor_count === 0 && <p className="muted">No competitor found within {fmtDist(radius)}. Check that the term fits the activity, and remember Google may not list every business.</p>}
      <ol className="plist">
        {result.competitors.map((p, i) => <PlaceRow key={p.place_id} p={p} n={i + 1} active={p.place_id === selected} ratings={ratings} onClick={() => onSelect(p.place_id === selected ? null : p.place_id)} />)}
      </ol>

      <h3>Around the point</h3>
      <div className="poi-toggles">
        {POI_CATEGORIES.map((c) => (
          <label key={c} className="check">
            <input type="checkbox" checked={shown[c]} onChange={(e) => setShown({ ...shown, [c]: e.target.checked })} />
            <span className="glyph" style={{ background: POI_META[c].color }} aria-hidden="true">{POI_META[c].glyph}</span>
            {POI_META[c].label}: <strong>{result.pois[c].length}</strong>
          </label>
        ))}
      </div>
      <details className="muted small">
        <summary>Nearest places by category</summary>
        {POI_CATEGORIES.map((c) => result.pois[c].length > 0 && (
          <p key={c}><strong>{POI_META[c].label}:</strong> {result.pois[c].slice(0, 5).map((p) => `${p.name} (${fmtDist(p.distance_m)})`).join(', ')}</p>
        ))}
      </details>
      <p className="muted small">Points of interest show the first page of Google results per category (up to 20), so very dense areas are not exhaustive.</p>
    </section>
  );
}

function PlaceRow({ p, n, active, ratings, onClick }: { p: PlaceResult; n: number; active: boolean; ratings: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" className={active ? 'prow active' : 'prow'} aria-pressed={active} onClick={onClick}>
        <span className="num" aria-hidden="true">{n}</span>
        <span className="pname">{p.name || 'Unnamed place'}</span>
        <span className="muted small">
          {fmtDist(p.distance_m)}
          {ratings && (p.rating != null ? ` · ★ ${p.rating.toFixed(1)}${p.user_rating_count != null ? ` (${p.user_rating_count})` : ''}` : ' · no rating')}
        </span>
      </button>
    </li>
  );
}
