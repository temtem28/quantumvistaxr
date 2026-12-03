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
  create role anon; create role authenticated; create role service_role;`);
await db.exec(file('supabase/migrations/0001_init.sql'));
await db.exec(file('supabase/migrations/0002_location_analysis.sql'));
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

// ---- 0002: location analysis ----
await db.exec(`reset role; reset request.uid; insert into auth.users values ('00000000-0000-0000-0000-000000000002'), ('00000000-0000-0000-0000-000000000003');`);
const U2 = '00000000-0000-0000-0000-000000000002', U3 = '00000000-0000-0000-0000-000000000003';
const consume = async (u, g = 100) => (await db.query(`select * from consume_analysis_quota('${u}', ${g})`)).rows[0];
await db.exec(`insert into user_quotas (user_id, daily_limit) values ('${U2}', 2)`);
let r = await consume(U2); ok(r.out_allowed && r.out_used === 1 && r.out_limit === 2, 'quota: first analysis allowed (1/2)');
r = await consume(U2); ok(r.out_allowed && r.out_used === 2, 'quota: second allowed (2/2)');
r = await consume(U2); ok(!r.out_allowed && r.out_reason === 'user' && r.out_used === 2, 'quota: third refused (user limit)');
ok((await db.query(`select used from analysis_usage_global`)).rows[0].used === 2, 'quota: a refused call does not leak a global slot');
r = await consume(U3, 2); ok(!r.out_allowed && r.out_reason === 'global', 'quota: global circuit breaker trips at the global limit');
await db.exec(`select refund_analysis_quota('${U2}')`);
r = await consume(U2); ok(r.out_allowed && r.out_used === 2, 'quota: refund gives the slot back');
r = await consume(U3); ok(r.out_allowed && r.out_limit === 10, 'quota: new user gets the default free limit of 10');
let t2 = false; try { await db.exec(`insert into analysis_runs (user_id, activity, center_lat, center_lng, radius_m, competitor_place_ids) values ('${U2}', 'gym', 3.15, 101.7, 1000, array['Alpha Gym'])`); } catch { t2 = true; }
ok(t2, 'runs: a name (not a place_id) in competitor_place_ids is rejected by the DB');
t2 = false; try { await db.exec(`insert into analysis_runs (user_id, activity, center_lat, center_lng, radius_m) values ('${U2}', 'gym', 3.15, 101.7, 99999)`); } catch { t2 = true; }
ok(t2, 'runs: radius outside 200–3000 is rejected');
await db.exec(`insert into analysis_runs (user_id, activity, center_lat, center_lng, radius_m, competitor_place_ids, poi_place_ids) values ('${U2}', 'gym', 3.15, 101.7, 1000, array['ChIJabc-_123','ChIJdef'], '{"school":["ChIJxyz"]}')`);
await db.exec(`insert into analysis_runs (user_id, activity, center_lat, center_lng, radius_m) values ('${U3}', 'padel', 3.15, 101.7, 500)`);
await db.exec(`grant select, delete on all tables in schema public to authenticated; grant select on all tables in schema public to anon; grant execute on all functions in schema public to anon, authenticated;`);
await db.exec(`revoke execute on function consume_analysis_quota(uuid, int), refund_analysis_quota(uuid) from public, anon, authenticated`);
await db.exec(`set request.uid = '${U2}'; set role authenticated`);
ok((await db.query('select count(*)::int c from analysis_runs')).rows[0].c === 1, 'rls: a user sees only their own runs');
ok((await db.query('select count(*)::int c from analysis_usage')).rows[0].c === 1, 'rls: a user sees only their own usage');
t2 = false; try { await db.exec(`insert into analysis_runs (user_id, activity, center_lat, center_lng, radius_m) values ('${U2}', 'gym', 3.15, 101.7, 500)`); } catch { t2 = true; }
ok(t2, 'rls: a user cannot insert runs (only the Edge Function can)');
t2 = false; try { await db.exec(`update user_quotas set daily_limit = 9999 where user_id = '${U2}'`); } catch { t2 = true; }
ok(t2 || (await db.query(`select daily_limit from user_quotas where user_id = '${U2}'`)).rows[0].daily_limit === 2, 'rls: a user cannot raise their own quota');
t2 = false; try { await db.query(`select * from consume_analysis_quota('${U2}', 100)`); } catch { t2 = true; }
ok(t2, 'rls: a signed-in user cannot call the quota function directly');
t2 = false; try { t2 = (await db.query(`select * from analysis_usage_global`)).rows.length === 0; } catch { t2 = true; }
ok(t2, 'rls: nobody but the service role can read the global counter');
await db.exec(`delete from analysis_runs`);
ok((await db.query(`select count(*)::int c from analysis_runs`)).rows[0].c === 0, 'rls: a user can delete their own history');
await db.exec(`reset role; set role anon`);
ok((await db.query('select count(*)::int c from analysis_runs')).rows[0].c === 0, 'rls: anon sees no runs');
