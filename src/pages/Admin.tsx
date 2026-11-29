import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { parseCSV, toProjectRow } from '../lib/csv';
import { delayOf, formatCompletion } from '../lib/timeline';
import type { Project, ProjectSource } from '../types';

type Row = Project & { id: string };

const FIELDS: { key: keyof Project; label: string; type?: 'number' | 'select' | 'textarea'; options?: string[] }[] = [
  { key: 'name', label: 'Name' },
  { key: 'slug', label: 'Slug' },
  { key: 'developer', label: 'Developer' },
  { key: 'district', label: 'District' },
  { key: 'stage', label: 'Stage', type: 'select', options: ['', 'announced', 'under_construction', 'completed', 'on_hold'] },
  { key: 'expected_completion', label: 'Expected completion (YYYY or YYYY-Qn, blank = TBA)' },
  { key: 'original_completion', label: 'Original completion (launch material)' },
  { key: 'construction_start_year', label: 'Construction start year', type: 'number' },
  { key: 'floors', label: 'Floors', type: 'number' },
  { key: 'height_m', label: 'Height (m)', type: 'number' },
  { key: 'units', label: 'Units', type: 'number' },
  { key: 'tenure', label: 'Tenure', type: 'select', options: ['', 'freehold', 'leasehold'] },
  { key: 'product_type', label: 'Product type' },
  { key: 'price_from_rm', label: 'Price from (RM)', type: 'number' },
  { key: 'psf_min', label: 'RM psf min', type: 'number' },
  { key: 'psf_max', label: 'RM psf max', type: 'number' },
  { key: 'lat', label: 'Latitude', type: 'number' },
  { key: 'lng', label: 'Longitude', type: 'number' },
  { key: 'location_precision', label: 'Location precision', type: 'select', options: ['', 'building', 'site', 'area'] },
  { key: 'tour_url', label: 'Showroom tour URL (https)' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

const COMPLETION_RE = /^\d{4}(-Q[1-4])?$/;

export function Admin() {
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session) return setIsAdmin(null);
    supabase.from('admins').select('user_id').eq('user_id', session.user.id).maybeSingle()
      .then(({ data }) => setIsAdmin(!!data));
  }, [session]);

  if (!supabase) {
    return (
      <div className="admin">
        <h1>Admin</h1>
        <p>Supabase is not configured. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in <code>.env.local</code> (see README).</p>
        <p><Link to="/">← Back to map</Link></p>
      </div>
    );
  }
  if (!session) return <Login />;
  if (isAdmin === null) return <div className="admin"><p>Checking access…</p></div>;
  if (!isAdmin) {
    return (
      <div className="admin">
        <h1>Admin</h1>
        <p>Signed in as {session.user.email}, but this account is not an admin. Add its user id to the <code>admins</code> table (see README).</p>
        <button className="ghost" onClick={() => supabase!.auth.signOut()}>Sign out</button>
      </div>
    );
  }
  return <Dashboard email={session.user.email ?? ''} />;
}

function Login() {
  const [msg, setMsg] = useState('');
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const { error } = await supabase!.auth.signInWithPassword({ email: String(f.get('email')), password: String(f.get('password')) });
    setMsg(error ? error.message : '');
  }
  return (
    <div className="admin">
      <h1>Admin sign in</h1>
      <form onSubmit={onSubmit} className="grid" style={{ maxWidth: 420 }}>
        <label>Email<input name="email" type="email" required autoComplete="username" /></label>
        <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
        <button className="cta" type="submit">Sign in</button>
      </form>
      {msg && <p className="msg err">{msg}</p>}
      <p className="muted"><Link to="/">← Back to map</Link></p>
    </div>
  );
}

function Dashboard({ email }: { email: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [msg, setMsg] = useState('');
  const [showUnverified, setShowUnverified] = useState<boolean | null>(null);
  const [leads, setLeads] = useState<{ id: string; name: string; email: string; whatsapp: string; message: string; created_at: string; project_id: string | null }[]>([]);

  const load = useCallback(async () => {
    const { data, error } = await supabase!
      .from('projects')
      .select('*, sources:project_sources(*), date_history:project_date_history(*)')
      .order('name');
    if (error) setMsg(error.message);
    else setRows(data as Row[]);
    const s = await supabase!.from('app_settings').select('show_unverified').single();
    setShowUnverified(s.data?.show_unverified ?? null);
    const l = await supabase!.from('leads').select('*').order('created_at', { ascending: false }).limit(50);
    setLeads(l.data ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function toggleShowUnverified(v: boolean) {
    const { error } = await supabase!.from('app_settings').update({ show_unverified: v }).eq('id', true);
    if (error) setMsg(error.message);
    else setShowUnverified(v);
  }

  async function importCSV(file: File) {
    setMsg('Importing…');
    try {
      const parsed = parseCSV(await file.text()).map(toProjectRow);
      let created = 0, updated = 0;
      for (const { project, sources } of parsed) {
        const existing = rows.find((r) => r.slug === project.slug);
        if (existing) {
          const { verified: _v, ...rest } = project; // never un-verify or verify via import
          void _v;
          const { error } = await supabase!.from('projects').update(rest).eq('id', existing.id);
          if (error) throw new Error(`${project.slug}: ${error.message}`);
          updated++;
        } else {
          const { data, error } = await supabase!.from('projects').insert(project).select('id').single();
          if (error) throw new Error(`${project.slug}: ${error.message}`);
          if (sources.length) {
            const r = await supabase!.from('project_sources').insert(sources.map((s) => ({ ...s, project_id: data.id })));
            if (r.error) throw new Error(`${project.slug} sources: ${r.error.message}`);
          }
          created++;
        }
      }
      setMsg(`Imported: ${created} created, ${updated} updated. All imported rows stay unverified.`);
      load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }

  if (editing) {
    return (
      <div className="admin">
        <Editor project={editing === 'new' ? null : editing} onDone={(m) => { setEditing(null); setMsg(m); load(); }} />
      </div>
    );
  }

  return (
    <div className="admin">
      <div className="bar">
        <h1 style={{ margin: 0, flex: 1 }}>Admin</h1>
        <span className="muted">{email}</span>
        <Link to="/">Map</Link>
        <button className="ghost" onClick={() => supabase!.auth.signOut()}>Sign out</button>
      </div>
      {msg && <p className="msg" role="status">{msg}</p>}
      <div className="bar">
        <button className="cta" onClick={() => setEditing('new')}>New project</button>
        <label className="ghost" style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
          Import CSV
          <input type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && importCSV(e.target.files[0])} />
        </label>
        {showUnverified !== null && (
          <label className="check">
            <input type="checkbox" checked={showUnverified} onChange={(e) => toggleShowUnverified(e.target.checked)} />
            Show unverified projects to the public (labelled “Unverified”)
          </label>
        )}
      </div>
      <table>
        <thead><tr><th>Project</th><th>Completion</th><th>Delay</th><th>Verified</th><th /></tr></thead>
        <tbody>
          {rows.map((r) => {
            const d = delayOf(r);
            return (
              <tr key={r.id}>
                <td>{r.name}{r.sponsored && ' · Sponsored'}<div className="muted">{r.sources.length} sources · {r.date_history.length} date records</div></td>
                <td>{formatCompletion(r.expected_completion)}</td>
                <td>{d.kind === 'delayed' ? `+${d.months} mo` : d.kind === 'date_dropped' ? 'date dropped' : d.kind === 'unknown' ? '—' : d.kind.replace('_', ' ')}</td>
                <td>{r.verified ? `Yes (${new Date(r.verified_at!).toLocaleDateString('en-GB')})` : 'No'}</td>
                <td><button className="ghost" onClick={() => setEditing(r)}>Edit</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <h2>Latest leads</h2>
      {leads.length === 0 ? <p className="muted">No leads yet.</p> : (
        <table>
          <thead><tr><th>Date</th><th>Project</th><th>Contact</th><th>Message</th></tr></thead>
          <tbody>
            {leads.map((l) => (
              <tr key={l.id}>
                <td>{new Date(l.created_at).toLocaleString('en-GB')}</td>
                <td>{rows.find((r) => r.id === l.project_id)?.name ?? '—'}</td>
                <td>{l.name}<div className="muted">{l.email} {l.whatsapp}</div></td>
                <td>{l.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Editor({ project, onDone }: { project: Row | null; onDone: (msg: string) => void }) {
  const [form, setForm] = useState<Record<string, string>>(() => {
    const f: Record<string, string> = {};
    for (const { key } of FIELDS) f[key] = project?.[key] == null ? '' : String(project[key]);
    f.footprint = project?.footprint ? JSON.stringify(project.footprint) : '';
    return f;
  });
  const [sponsored, setSponsored] = useState(project?.sponsored ?? false);
  const [verified, setVerified] = useState(project?.verified ?? false);
  const [changeSource, setChangeSource] = useState({ url: '', title: '' });
  const [newSource, setNewSource] = useState({ field: '', url: '', title: '' });
  const [sources, setSources] = useState<ProjectSource[]>(project?.sources ?? []);
  const [err, setErr] = useState('');
  const completionChanged = (project?.expected_completion ?? '') !== form.expected_completion.trim();

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setErr('');
    const payload: Record<string, unknown> = { sponsored, verified };
    for (const { key, type } of FIELDS) {
      const v = form[key].trim();
      payload[key] = v === '' ? null : type === 'number' ? Number(v) : v;
    }
    for (const k of ['expected_completion', 'original_completion'] as const) {
      if (payload[k] != null && !COMPLETION_RE.test(String(payload[k]))) return setErr(`${k} must be YYYY or YYYY-Qn`);
    }
    try {
      payload.footprint = form.footprint.trim() ? JSON.parse(form.footprint) : null;
    } catch {
      return setErr('Footprint must be valid GeoJSON');
    }
    if (verified && !project?.verified && !confirm('Mark as verified? Only do this after checking the developer page and one independent source.')) return;

    let sourceId: string | null = null;
    if (project && completionChanged && changeSource.url) {
      const { data, error } = await supabase!.from('project_sources')
        .insert({ project_id: project.id, field: 'expected_completion', url: changeSource.url, title: changeSource.title || null })
        .select('id').single();
      if (error) return setErr(error.message);
      sourceId = data.id;
    }
    const res = project
      ? await supabase!.from('projects').update(payload).eq('id', project.id).select('id').single()
      : await supabase!.from('projects').insert(payload).select('id').single();
    if (res.error) return setErr(res.error.message);
    // The database trigger appended the history row; attach the source to it.
    if (sourceId) {
      const { data: last } = await supabase!.from('project_date_history').select('id')
        .eq('project_id', res.data.id).order('recorded_at', { ascending: false }).limit(1).single();
      if (last) await supabase!.from('project_date_history').update({ source_id: sourceId }).eq('id', last.id);
    }
    onDone(`Saved ${payload.name}.${project && completionChanged ? ' Completion date change recorded in history.' : ''}`);
  }

  async function addSource() {
    if (!project || !newSource.url) return;
    const { data, error } = await supabase!.from('project_sources')
      .insert({ project_id: project.id, field: newSource.field || null, url: newSource.url, title: newSource.title || null })
      .select('*').single();
    if (error) return setErr(error.message);
    setSources((s) => [...s, data]);
    setNewSource({ field: '', url: '', title: '' });
  }

  async function removeSource(id?: string) {
    if (!id || !confirm('Remove this source?')) return;
    const { error } = await supabase!.from('project_sources').delete().eq('id', id);
    if (error) return setErr(error.message);
    setSources((s) => s.filter((x) => x.id !== id));
  }

  return (
    <form onSubmit={save}>
      <div className="bar">
        <h1 style={{ margin: 0, flex: 1 }}>{project ? `Edit: ${project.name}` : 'New project'}</h1>
        <button type="button" className="ghost" onClick={() => onDone('')}>Cancel</button>
        <button type="submit" className="cta">Save</button>
      </div>
      {err && <p className="msg err" role="alert">{err}</p>}
      <div className="grid">
        {FIELDS.map(({ key, label, type, options }) => (
          <label key={key} style={type === 'textarea' ? { gridColumn: '1 / -1' } : undefined}>
            {label}
            {type === 'select' ? (
              <select value={form[key]} onChange={(e) => set(key, e.target.value)}>
                {options!.map((o) => <option key={o} value={o}>{o || '— not confirmed —'}</option>)}
              </select>
            ) : type === 'textarea' ? (
              <textarea rows={3} value={form[key]} onChange={(e) => set(key, e.target.value)} />
            ) : (
              <input value={form[key]} inputMode={type === 'number' ? 'decimal' : undefined} onChange={(e) => set(key, e.target.value)} />
            )}
          </label>
        ))}
        <label style={{ gridColumn: '1 / -1' }}>
          Footprint (GeoJSON Polygon; leave blank to draw a 36 m square around lat/lng)
          <textarea rows={2} value={form.footprint} onChange={(e) => set('footprint', e.target.value)} />
        </label>
        <label className="check"><input type="checkbox" checked={sponsored} onChange={(e) => setSponsored(e.target.checked)} /> Sponsored (visibility only)</label>
        <label className="check"><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> Verified by a human</label>
      </div>

      {project && completionChanged && (
        <>
          <h2>Source for the new completion date</h2>
          <p className="muted">Changing {formatCompletion(project.expected_completion)} → {formatCompletion(form.expected_completion || null)} adds a row to the date history.</p>
          <div className="grid">
            <label>URL<input value={changeSource.url} onChange={(e) => setChangeSource((s) => ({ ...s, url: e.target.value }))} /></label>
            <label>Title<input value={changeSource.title} onChange={(e) => setChangeSource((s) => ({ ...s, title: e.target.value }))} /></label>
          </div>
        </>
      )}

      {project && (
        <>
          <h2>Sources</h2>
          <table>
            <tbody>
              {sources.map((s) => (
                <tr key={s.id}>
                  <td>{s.field}</td>
                  <td><a href={s.url ?? '#'} target="_blank" rel="noopener noreferrer">{s.title || s.url}</a></td>
                  <td><button type="button" className="ghost" onClick={() => removeSource(s.id)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid" style={{ marginTop: 8 }}>
            <label>Field(s)<input value={newSource.field} placeholder="floors,units" onChange={(e) => setNewSource((s) => ({ ...s, field: e.target.value }))} /></label>
            <label>URL<input value={newSource.url} onChange={(e) => setNewSource((s) => ({ ...s, url: e.target.value }))} /></label>
            <label>Title<input value={newSource.title} onChange={(e) => setNewSource((s) => ({ ...s, title: e.target.value }))} /></label>
          </div>
          <div className="bar"><button type="button" className="ghost" onClick={addSource}>Add source</button></div>

          <h2>Completion date history</h2>
          <ul className="muted" style={{ paddingLeft: 18 }}>
            {[...project.date_history].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at)).map((h) => (
              <li key={h.id}>{new Date(h.recorded_at).toLocaleString('en-GB')}: {formatCompletion(h.expected_completion)}{h.source_id ? ' (sourced)' : ''}</li>
            ))}
          </ul>
        </>
      )}
    </form>
  );
}
