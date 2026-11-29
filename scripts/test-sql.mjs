// Runs the migration + seed against an in-memory Postgres (PGlite) with stubbed Supabase auth,
// then checks triggers and RLS. Usage: node scripts/test-sql.mjs
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
process.on("unhandledRejection", (e) => { console.error("ERROR", e.message); process.exit(1); });
const db = new PGlite();
const file = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
await db.exec(`
  create schema auth; create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create role anon; create role authenticated;`);
await db.exec(file('supabase/migrations/0001_init.sql'));
await db.exec(file('supabase/seed.sql'));
await db.exec(file('supabase/seed.sql')); // idempotent
const n = (await db.query('select count(*)::int c from projects')).rows[0].c;
ok(n === 24, `24 projects loaded (${n})`);
ok((await db.query('select count(*)::int c from projects where verified')).rows[0].c === 0, 'all rows unverified');
ok((await db.query('select count(*)::int c from project_date_history')).rows[0].c === 24, 'one initial history row per project');
await db.exec(`update projects set expected_completion = '2029' where slug = '8-conlay-tower-a'`);
await db.exec(`update projects set notes = 'x' where slug = '8-conlay-tower-a'`);
const h = (await db.query(`select h.expected_completion from project_date_history h join projects p on p.id = h.project_id where slug = '8-conlay-tower-a' order by recorded_at, h.id`)).rows;
ok(h.length === 2, 'date change appends exactly one history row');
let threw = false; try { await db.exec(`insert into leads (name, consent) values ('x', false)`); } catch { threw = true; }
ok(threw, 'lead without consent is rejected');
// RLS as anon
await db.exec(`grant usage on schema public, auth to anon, authenticated; grant select, insert on all tables in schema public to anon, authenticated; grant execute on all functions in schema auth to anon;`);
await db.exec(`set role anon`);
ok((await db.query('select count(*)::int c from projects')).rows[0].c === 24, 'anon sees unverified rows while show_unverified = true');
await db.exec(`insert into leads (name, email, consent) values ('Test', 't@example.com', true)`);
ok((await db.query('select count(*)::int c from leads')).rows[0].c === 0, 'anon can insert a lead but not read leads');
threw = false; try { const r = await db.query(`update projects set floors = 1 returning id`); threw = r.rows.length === 0; } catch { threw = true; }
ok(threw, 'anon cannot update projects');
await db.exec(`reset role; update app_settings set show_unverified = false; set role anon`);
ok((await db.query('select count(*)::int c from projects')).rows[0].c === 0, 'anon sees only verified rows when show_unverified = false');
await db.exec(`reset role; insert into auth.users values ('00000000-0000-0000-0000-000000000001'); insert into admins values ('00000000-0000-0000-0000-000000000001');
  grant update, delete on all tables in schema public to authenticated; set request.uid = '00000000-0000-0000-0000-000000000001'; set role authenticated`);
const up = await db.query(`update projects set expected_completion = '2030' where slug = 'astoria-ceylon' returning id`);
ok(up.rows.length === 1, 'admin can update a project');
ok((await db.query(`select count(*)::int c from project_date_history h join projects p on p.id = h.project_id where p.slug = 'astoria-ceylon'`)).rows[0].c === 1, 'unchanged completion value does not add history');
ok((await db.query('select count(*)::int c from leads')).rows[0].c === 1, 'admin can read leads');
