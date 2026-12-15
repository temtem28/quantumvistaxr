// Runs supabase/schema.sql against an in-memory Postgres (PGlite) with stubbed Supabase
// auth/storage schemas, then checks RPCs, privileges and RLS. Usage: npm run test:sql
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const db = new PGlite();
let failed = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL", m); failed++; } else console.log("ok  ", m); };
const throws = async (sql) => { try { await db.exec(sql); return false; } catch { return true; } };
const one = async (sql) => (await db.query(sql)).rows[0];

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  alter table storage.objects enable row level security;
  grant usage on schema public, auth, storage to anon, authenticated;
  grant execute on all functions in schema auth to anon, authenticated;
  grant all on storage.objects to anon, authenticated;
  -- Supabase default privileges (the schema must revoke what it does not want)
  alter default privileges in schema public grant all on tables to anon, authenticated;
`);
const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
try { await db.exec(schema); } catch (e) { console.error("SQL ERROR:", e.message); process.exit(1); }
await db.exec(schema); // re-runnable
ok(true, "schema.sql runs twice without error");

const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b", ADM = "00000000-0000-0000-0000-0000000000ad";
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@x.io'), ('${B}', 'b@x.io'), ('${ADM}', 'admin@x.io')`);
ok((await one(`select count(*)::int c from profiles`)).c === 3, "profiles created by auth trigger");
await db.exec(`update profiles set role = 'admin' where id = '${ADM}'`);
ok((await one(`select slugify('Appartement Paris 11e – Bastille') s`)).s === "appartement-paris-11e-bastille", "slugify strips accents and punctuation");
ok((await one(`select normalize_source('IG') s`)).s === "instagram" && (await one(`select normalize_source('qr') s`)).s === "qr_code"
  && (await one(`select normalize_source('<script>') s`)).s === "direct", "normalize_source maps aliases and rejects junk");

const as = async (uid, role = "authenticated") => db.exec(`reset role; set request.uid = '${uid ?? ""}'; set role ${role}`);

// --- user A creates a project
await as(A);
const proj = await one(`insert into projects (user_id, title, public_neighborhood, property_address, floorplan_url)
  values ('${A}', 'Appartement Haussmannien', 'Paris 11e', '12 rue Secrète', '${A}/p/plan.pdf') returning id, slug, status`);
ok(/^appartement-haussmannien-paris-11e-[0-9a-f]{4}$/.test(proj.slug), `slug generated (${proj.slug})`);
ok(proj.status === "draft", "new project is a draft");
ok(await throws(`insert into projects (user_id, title, status) values ('${A}', 'x', 'completed')`), "user cannot insert a non-draft project");
ok(await throws(`update projects set status = 'completed' where id = '${proj.id}'`), "user cannot change status");
ok(await throws(`update projects set video_16_9_url = 'x' where id = '${proj.id}'`), "user cannot set output videos");
ok(await throws(`update projects set views_count = 999 where id = '${proj.id}'`), "user cannot touch counters");
ok(await throws(`update profiles set credits_balance = 100 where id = '${A}'`), "user cannot give themselves credits");
ok(await throws(`update profiles set role = 'admin' where id = '${A}'`), "user cannot make themselves admin");
ok(await throws(`insert into projects (user_id, title, destination_mode, external_target_url) values ('${A}', 'x', 'external_url', 'javascript:alert(1)')`),
  "external URL must be http(s)");
ok(await throws(`select add_credits('${A}', 50, 'hack')`), "user cannot call add_credits");

// --- submit without credits, then with
ok(await throws(`select consume_credit_and_queue('${proj.id}')`), "submit refused with 0 credits");
await db.exec(`reset role; select add_credits('${A}', 2, 'stripe_purchase', 'cs_test_1'); select add_credits('${A}', 2, 'stripe_purchase', 'cs_test_1');`);
ok((await one(`select credits_balance b from profiles where id = '${A}'`)).b === 2, "add_credits is idempotent on reference");
await as(B);
ok(await throws(`select consume_credit_and_queue('${proj.id}')`), "another user cannot submit A's project");
await as(A);
const q = await one(`select consume_credit_and_queue('${proj.id}') r`);
ok(q.r.credits_balance === 1, "submit debits one credit");
ok((await one(`select status from projects where id = '${proj.id}'`)).status === "queued", "project queued");
ok(await throws(`select consume_credit_and_queue('${proj.id}')`), "cannot submit twice");

// --- anonymous visitor
await as(null, "anon");
ok((await one(`select get_public_project('${proj.slug}') r`)).r === null, "landing hidden from public until completed");
await as(A);
const preview = (await one(`select get_public_project('${proj.slug}') r`)).r;
ok(preview && preview.is_preview && preview.property_address === null && preview.floorplan_path === null, "owner preview, gated fields hidden");
await db.exec(`reset role; update projects set status = 'completed', delivered_at = now() where id = '${proj.id}'`);
await as(null, "anon");
const pub = (await one(`select get_public_project('${proj.slug}') r`)).r;
ok(pub && pub.property_address === null && pub.has_floorplan === true, "public landing visible, address gated");
ok((await one(`select track_event('${proj.slug}', 'page_view', 'tiktok', 'mobile') r`)).r === true, "anon can track page_view");
await db.exec(`select track_event('${proj.slug}', 'qr_scan', 'qr', 'mobile'); select track_event('${proj.slug}', 'whatsapp_click', 'ig', 'desktop');`);
ok((await one(`select track_event('${proj.slug}', 'lead_submitted', 'tiktok') r`)).r === false, "anon cannot forge lead_submitted via track_event");
ok((await one(`select track_event('nope', 'page_view') r`)).r === false, "unknown slug ignored");
ok(await throws(`insert into project_analytics_events (project_id, user_id, event_type) values ('${proj.id}', '${A}', 'page_view')`), "anon cannot insert events directly");
ok(await throws(`select * from leads`), "anon cannot read leads");
const lead = (await one(`select submit_lead('${proj.slug}', 'Marie Curie', '+33 6 12 34 56 78', 'marie@x.io', 'visit_buy', 'tiktok', 'mobile') r`)).r;
ok(lead.property_address === "12 rue Secrète" && lead.floorplan_path, "submit_lead unlocks address and floor plan");
ok(await throws(`select submit_lead('${proj.slug}', 'X', 'not-a-phone')`), "invalid lead rejected");

// --- owner analytics
await as(A);
const counters = await one(`select views_count, clicks_count, leads_count from projects where id = '${proj.id}'`);
ok(counters.views_count === 2 && counters.clicks_count === 1 && counters.leads_count === 1, "counters incremented");
const tot = await one(`select * from analytics_totals(now() - interval '7 days', now() + interval '1 minute')`);
ok(tot.views === 2 && tot.clicks === 1 && tot.leads === 1, "analytics_totals");
const daily = (await db.query(`select * from analytics_daily(now() - interval '6 days', now() + interval '1 minute')`)).rows;
ok(daily.length >= 7 && daily.reduce((s, d) => s + d.views, 0) === 2, `analytics_daily fills empty days (${daily.length} rows)`);
const ch = (await db.query(`select * from analytics_channels(now() - interval '7 days', now() + interval '1 minute')`)).rows;
ok(ch.find((c) => c.source === "tiktok")?.leads === 1 && ch.find((c) => c.source === "qr_code")?.visits === 1, "analytics_channels");
ok((await one(`select count(*)::int c from leads`)).c === 1, "owner sees their lead");
await db.exec(`update leads set status = 'contacted'`);
ok(await throws(`update leads set phone_whatsapp = '+1 555 0000' `), "owner can only update lead status");
await as(B);
ok((await one(`select count(*)::int c from leads`)).c === 0, "other user sees no leads");
ok((await one(`select count(*)::int c from projects`)).c === 0, "other user sees no projects");
ok((await one(`select views from analytics_totals(now() - interval '7 days', now() + interval '1 minute')`)).views === 0, "other user's analytics are empty");
await as(ADM);
ok((await one(`select count(*)::int c from projects`)).c === 1, "admin sees all projects");

// --- storage
await as(A);
ok(!(await throws(`insert into storage.objects (bucket_id, name) values ('project-inputs', '${A}/p1/photo.jpg')`)), "owner uploads to own input folder");
ok(await throws(`insert into storage.objects (bucket_id, name) values ('project-inputs', '${B}/p1/photo.jpg')`), "cannot upload to someone else's folder");
ok(await throws(`insert into storage.objects (bucket_id, name) values ('project-outputs', '${A}/p1/video.mp4')`), "client cannot write outputs");
await as(ADM);
ok(!(await throws(`insert into storage.objects (bucket_id, name) values ('project-outputs', '${A}/p1/video.mp4')`)), "admin writes outputs");
await as(B);
ok((await one(`select count(*)::int c from storage.objects where bucket_id in ('project-inputs','project-outputs')`)).c === 0, "other user cannot list A's files");

console.log(failed ? `\n${failed} failure(s)` : "\nall SQL checks passed");
process.exit(failed ? 1 : 0);
