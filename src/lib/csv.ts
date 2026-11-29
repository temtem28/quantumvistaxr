/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, newlines inside quotes). */
export function parseCSV(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v !== '')) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

const INT = new Set(['floors', 'units', 'construction_start_year', 'price_from_rm', 'psf_min', 'psf_max']);
const FLOAT = new Set(['lat', 'lng', 'height_m']);
const BOOL = new Set(['sponsored', 'verified']);
const JSONF = new Set(['footprint']);
export const PROJECT_COLUMNS = [
  'slug', 'name', 'developer', 'district', 'lat', 'lng', 'floors', 'height_m', 'units', 'tenure', 'product_type', 'stage',
  'construction_start_year', 'expected_completion', 'original_completion', 'price_from_rm', 'psf_min', 'psf_max',
  'sponsored', 'tour_url', 'verified', 'notes', 'location_precision', 'footprint_source', 'footprint',
] as const;

export interface CsvProjectRow {
  project: Record<string, unknown>;
  sources: { field: string | null; url: string | null; title: string | null }[];
}

/** Converts a CSV row into typed project columns. Empty cells become null (never guessed). */
export function toProjectRow(r: Record<string, string>): CsvProjectRow {
  const project: Record<string, unknown> = {};
  for (const col of PROJECT_COLUMNS) {
    if (!(col in r)) continue;
    const v = r[col].trim();
    if (v === '') project[col] = BOOL.has(col) ? false : null;
    else if (INT.has(col)) project[col] = parseInt(v.replace(/[, ]/g, ''), 10);
    else if (FLOAT.has(col)) project[col] = parseFloat(v);
    else if (BOOL.has(col)) project[col] = /^(true|1|yes)$/i.test(v);
    else if (JSONF.has(col)) project[col] = JSON.parse(v);
    else project[col] = v;
  }
  if (!project.slug || !project.name) throw new Error('Each row needs slug and name');
  // Import never marks rows verified: that is a human decision in the editor.
  project.verified = false;
  const sources = (r.sources ?? '')
    .split(' ;; ')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [field, url, ...title] = s.split('|');
      return { field: field || null, url: url || null, title: title.join('|') || null };
    });
  return { project, sources };
}
