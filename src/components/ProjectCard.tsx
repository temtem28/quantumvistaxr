import { useState } from 'react';
import type { Project } from '../types';
import {
  COLORS, FOREIGN_MIN_RM_KL, NEARBY_RADIUS_M, STATUS_LABEL, delayOf, fmtRM, formatCompletion, parseCompletion,
  statusOf, unfinishedNearby,
} from '../lib/timeline';
import { LeadForm } from './LeadForm';

const NC = <span className="nc">Not confirmed</span>;
const num = (n: number | null) => (n == null ? NC : n.toLocaleString('en-MY'));

function safeTourUrl(u: string | null): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function hostOf(u: string | null) {
  try {
    return u ? new URL(u).hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

export function ProjectCard({ project: p, all, year, onClose }: { project: Project; all: Project[]; year: number; onClose: () => void }) {
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadPreset, setLeadPreset] = useState('');
  const st = statusOf(p, year);
  const delay = delayOf(p);
  const near = unfinishedNearby(p, all, year);
  const tallest = near.reduce<number | null>((m, o) => (o.floors != null && (m == null || o.floors > m) ? o.floors : m), null);
  const tour = safeTourUrl(p.tour_url);
  const completion = parseCompletion(p.expected_completion);

  const pill = {
    built: `Delivered${completion ? ' · ' + formatCompletion(p.expected_completion) : ''}`,
    uc: `Under construction · due ${formatCompletion(p.expected_completion)}`,
    tba: 'No confirmed completion date',
    ann: completion ? `Announced · due ${formatCompletion(p.expected_completion)}` : STATUS_LABEL.ann,
  }[st];

  const psf =
    p.psf_min != null && p.psf_max != null && p.psf_min !== p.psf_max
      ? `${p.psf_min.toLocaleString('en-MY')}–${p.psf_max.toLocaleString('en-MY')}`
      : p.psf_min ?? p.psf_max;

  const foreign =
    p.price_from_rm == null
      ? `Not confirmed. In KL, foreign buyers generally need a unit priced at ${fmtRM(FOREIGN_MIN_RM_KL)} or more.`
      : p.price_from_rm >= FOREIGN_MIN_RM_KL
        ? `Eligible: units from ${fmtRM(p.price_from_rm)}, above the ${fmtRM(FOREIGN_MIN_RM_KL)} KL minimum.`
        : `Units from ${fmtRM(p.price_from_rm)}; only units at ${fmtRM(FOREIGN_MIN_RM_KL)} or more qualify.`;

  const requestScan = () => {
    setLeadPreset(`Please arrange a showroom scan / virtual tour for ${p.name}.`);
    setLeadOpen(true);
  };

  return (
    <aside className="card glass" aria-label={`${p.name} project card`}>
      <button className="x" aria-label="Close project card" onClick={onClose}>×</button>
      <div className="pills">
        <span className="pill" style={{ background: COLORS[st] }}>{pill}</span>
        {p.sponsored && <span className="pill sponsored">Sponsored</span>}
        {!p.verified && <span className="pill unverified" title="Facts not yet checked by our team">Unverified</span>}
      </div>
      <h2>{p.name}</h2>
      <p className="sub">
        {p.developer ?? 'Developer not confirmed'} · {p.district ?? 'Area not confirmed'}
        {p.product_type ? ` · ${p.product_type}` : ''}
      </p>

      <dl className="stats">
        <div><dt>Floors</dt><dd>{num(p.floors)}</dd></div>
        <div><dt>Units</dt><dd>{num(p.units)}</dd></div>
        <div><dt>Tenure</dt><dd>{p.tenure ? p.tenure[0].toUpperCase() + p.tenure.slice(1) : NC}</dd></div>
        <div><dt>RM / sq ft</dt><dd>{psf == null ? NC : psf.toLocaleString('en-MY')}</dd></div>
        <div><dt>Price from</dt><dd>{p.price_from_rm == null ? NC : fmtRM(p.price_from_rm)}</dd></div>
        <div><dt>Height</dt><dd>{p.height_m != null ? `${p.height_m} m` : p.floors != null ? <span title="Estimated at 3.5 m per floor">≈{Math.round(p.floors * 3.5)} m</span> : NC}</dd></div>
        <div className="wide"><dt>Handover (expected)</dt><dd>{formatCompletion(p.expected_completion)}</dd></div>
        <div className="wide"><dt>Launch date (original)</dt><dd>{p.original_completion ? formatCompletion(p.original_completion) : NC}</dd></div>
        <div className="full"><dt>Foreign buyers (KL)</dt><dd className="small">{foreign}</dd></div>
      </dl>

      {delay.kind === 'delayed' && (
        <div className="note warn"><b aria-hidden="true">!</b><span>Delayed: <strong>+{delay.months} months</strong> vs. launch date ({formatCompletion(delay.baseline)}).</span></div>
      )}
      {delay.kind === 'date_dropped' && (
        <div className="note warn"><b aria-hidden="true">!</b><span>Launch material said {formatCompletion(delay.baseline)}. No confirmed date now.</span></div>
      )}
      {delay.kind === 'on_time' && (
        <div className="note ok"><b aria-hidden="true">✓</b><span>On the original schedule ({formatCompletion(delay.baseline)}). No change recorded yet.</span></div>
      )}
      {delay.kind === 'early' && (
        <div className="note ok"><b aria-hidden="true">✓</b><span>{delay.months} months earlier than the launch date ({formatCompletion(delay.baseline)}).</span></div>
      )}
      {delay.kind === 'unknown' && (
        <div className="note"><b aria-hidden="true">?</b><span>Launch date not confirmed, so delay cannot be measured yet.</span></div>
      )}

      {tour ? (
        <div className="tour-embed">
          <iframe src={tour} title={`${p.name} virtual showroom`} loading="lazy" allow="fullscreen; xr-spatial-tracking" allowFullScreen />
        </div>
      ) : (
        <button className="tour" type="button" onClick={requestScan}>
          <span className="play" aria-hidden="true">+</span>
          <span>No showroom scanned yet — request a scan</span>
        </button>
      )}

      <p className="near">
        {p.lat == null
          ? 'Location not confirmed, so nearby construction cannot be computed.'
          : near.length
            ? `Within ${NEARBY_RADIUS_M} m in ${year}: ${near.length} unfinished tower${near.length > 1 ? 's' : ''}${tallest ? ` (tallest ${tallest} floors)` : ''} — ${near.map((o) => o.name).join(', ')}.`
            : `No unfinished tower within ${NEARBY_RADIUS_M} m in ${year} (among projects we track).`}
        {p.location_precision === 'area' && ' Location is approximate (area level).'}
        {p.location_precision === 'site' && p.footprint_source === 'square' && ' Tower position on the site is approximate.'}
      </p>

      {p.notes && <p className="notes"><strong>Notes:</strong> {p.notes}</p>}

      <details className="sources">
        <summary>Sources ({p.sources.length}) · Last verified: {p.verified_at ? new Date(p.verified_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'never'}</summary>
        <ul>
          {p.sources.map((s, i) => (
            <li key={s.id ?? i}>
              {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title || hostOf(s.url)}</a> : s.title}
              {s.field && <span className="field"> — {s.field}</span>}
            </li>
          ))}
        </ul>
        {p.date_history.length > 0 && (
          <>
            <h3>Completion date history</h3>
            <ul>
              {[...p.date_history].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at)).map((h, i) => (
                <li key={h.id ?? i}>{new Date(h.recorded_at).toLocaleDateString('en-GB')}: {formatCompletion(h.expected_completion)}</li>
              ))}
            </ul>
          </>
        )}
      </details>

      {leadOpen ? (
        <LeadForm project={p} preset={leadPreset} onCancel={() => setLeadOpen(false)} />
      ) : (
        <button className="cta" type="button" onClick={() => { setLeadPreset(''); setLeadOpen(true); }}>Enquire about this project</button>
      )}
    </aside>
  );
}
