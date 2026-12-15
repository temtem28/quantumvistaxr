-- =====================================================================================
-- Video Studio — schéma Supabase complet
-- Tables, index, fonctions RPC (analytics, leads, crédits), RLS, buckets Storage.
-- À exécuter dans l'éditeur SQL de Supabase (idempotent autant que possible).
-- =====================================================================================

-- gen_random_uuid() is built into Postgres 13+ (no extension needed).

-- -------------------------------------------------------------------------------------
-- Helpers
-- -------------------------------------------------------------------------------------

-- Turns "Appartement Paris 11e – Bastille" into "appartement-paris-11e-bastille".
create or replace function public.slugify(t text) returns text
language sql immutable as $$
  select trim(both '-' from regexp_replace(
    lower(translate(coalesce(t, ''),
      'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝ',
      'aaaaaaceeeeiiiinooooouuuuyyAAAAAACEEEEIIIINOOOOOUUUUY')),
    '[^a-z0-9]+', '-', 'g'))
$$;

-- Maps ?src=… values to one of the known acquisition channels.
create or replace function public.normalize_source(s text) returns text
language sql immutable as $$
  select case lower(coalesce(trim(s), ''))
    when 'tiktok' then 'tiktok' when 'tt' then 'tiktok'
    when 'instagram' then 'instagram' when 'ig' then 'instagram' when 'insta' then 'instagram' when 'reels' then 'instagram'
    when 'whatsapp' then 'whatsapp' when 'wa' then 'whatsapp'
    when 'qr' then 'qr_code' when 'qr_code' then 'qr_code' when 'qrcode' then 'qr_code'
    when 'facebook' then 'facebook' when 'fb' then 'facebook'
    when 'email' then 'email'
    else 'direct'
  end
$$;

-- -------------------------------------------------------------------------------------
-- 1. profiles
-- -------------------------------------------------------------------------------------
create table if not exists public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  email              text,
  full_name          text,
  role               text not null default 'client' check (role in ('client', 'admin', 'partner')),
  credits_balance    integer not null default 0 check (credits_balance >= 0),
  stripe_customer_id text,
  created_at         timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- -------------------------------------------------------------------------------------
-- 2. brand_kits
-- -------------------------------------------------------------------------------------
create table if not exists public.brand_kits (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null unique references public.profiles (id) on delete cascade,
  brand_name     text,
  business_type  text check (business_type in ('real_estate_agency', 'airbnb_host', 'retail_commerce', 'developer_vefa')),
  logo_url       text,
  primary_color  text not null default '#0F172A' check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color   text not null default '#2563EB' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  phone_whatsapp text,
  contact_email  text,
  address_city   text,
  website_url    text,
  updated_at     timestamptz not null default now()
);

-- -------------------------------------------------------------------------------------
-- 3. projects
-- -------------------------------------------------------------------------------------
create table if not exists public.projects (
  id                         uuid primary key default gen_random_uuid(),
  user_id                    uuid not null references public.profiles (id) on delete cascade,
  slug                       text unique,
  title                      text not null check (length(trim(title)) > 0),
  property_address           text,
  public_neighborhood        text,
  price_label                text,
  area_sqm                   integer check (area_sqm is null or area_sqm > 0),
  sector                     text not null default 'real_estate' check (sector in ('real_estate', 'airbnb', 'commerce', 'vefa')),
  input_mode                 text not null default 'photos_only' check (input_mode in ('photos_only', 'floorplan_2d', 'hybrid')),
  enable_home_staging        boolean not null default true,
  staging_style              text,
  voiceover_lang             text not null default 'fr',
  voiceover_script           text,
  key_highlights             text[] not null default '{}',
  input_photos               jsonb not null default '[]',
  floorplan_url              text,
  status                     text not null default 'draft'
                             check (status in ('draft', 'queued', 'processing', 'in_review', 'completed', 'failed')),
  video_16_9_url             text,
  video_9_16_url             text,
  dollhouse_3d_url           text,
  before_after_pairs         jsonb not null default '[]',
  social_caption             text,
  -- Lead acquisition
  destination_mode           text not null default 'auto_landing' check (destination_mode in ('auto_landing', 'external_url')),
  external_target_url        text check (external_target_url is null or external_target_url ~* '^https?://'),
  gate_floorplan_and_address boolean not null default true,
  cta_button_text            text not null default 'Recevoir le dossier complet & plan 2D',
  -- Denormalised counters, incremented by track_event / submit_lead
  views_count                integer not null default 0,
  clicks_count               integer not null default 0,
  leads_count                integer not null default 0,
  created_at                 timestamptz not null default now(),
  delivered_at               timestamptz,
  constraint external_url_required check (destination_mode <> 'external_url' or external_target_url is not null)
);

create index if not exists projects_user_idx   on public.projects (user_id, created_at desc);
create index if not exists projects_status_idx on public.projects (status, created_at);
create unique index if not exists projects_slug_idx on public.projects (slug);

create or replace function public.set_project_slug() returns trigger
language plpgsql as $$
declare
  base text;
  candidate text;
begin
  if new.slug is not null and new.slug <> '' then
    return new;
  end if;
  base := left(public.slugify(new.title || ' ' || coalesce(new.public_neighborhood, '')), 60);
  if base = '' then base := 'projet'; end if;
  loop
    candidate := trim(both '-' from base) || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 4);
    exit when not exists (select 1 from public.projects where slug = candidate);
  end loop;
  new.slug := candidate;
  return new;
end $$;

drop trigger if exists projects_set_slug on public.projects;
create trigger projects_set_slug before insert on public.projects
  for each row execute function public.set_project_slug();

-- -------------------------------------------------------------------------------------
-- 4. project_analytics_events
-- -------------------------------------------------------------------------------------
create table if not exists public.project_analytics_events (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  event_type  text not null check (event_type in
                ('page_view', 'qr_scan', 'video_play', 'whatsapp_click', 'external_redirect', 'lead_submitted')),
  utm_source  text not null default 'direct',
  device_type text check (device_type in ('mobile', 'desktop')),
  created_at  timestamptz not null default now()
);

create index if not exists events_project_idx on public.project_analytics_events (project_id);
create index if not exists events_user_idx    on public.project_analytics_events (user_id);
create index if not exists events_created_idx on public.project_analytics_events (created_at);
create index if not exists events_user_created_idx on public.project_analytics_events (user_id, created_at);

-- -------------------------------------------------------------------------------------
-- 5. leads
-- -------------------------------------------------------------------------------------
create table if not exists public.leads (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  full_name      text not null check (length(trim(full_name)) between 2 and 120),
  phone_whatsapp text not null check (phone_whatsapp ~ '^\+?[0-9 ().-]{6,25}$'),
  email          text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  buyer_intent   text check (buyer_intent in ('visit_buy', 'rent_airbnb', 'commercial_lease', 'get_brochure', 'check_availability')),
  source_channel text not null default 'direct',
  status         text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'closed')),
  created_at     timestamptz not null default now()
);

create index if not exists leads_project_idx on public.leads (project_id);
create index if not exists leads_user_idx    on public.leads (user_id, created_at desc);

-- -------------------------------------------------------------------------------------
-- 6. Credits ledger and Stripe idempotency (support tables)
-- -------------------------------------------------------------------------------------
create table if not exists public.credit_transactions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  amount     integer not null,               -- +N purchase, -1 per video
  reason     text not null,                  -- 'stripe_purchase' | 'project_submit' | 'refund' | 'admin_grant'
  project_id uuid references public.projects (id) on delete set null,
  reference  text,                           -- Stripe checkout session id, etc.
  created_at timestamptz not null default now()
);
create index if not exists credit_tx_user_idx on public.credit_transactions (user_id, created_at desc);
create unique index if not exists credit_tx_reference_idx on public.credit_transactions (reference) where reference is not null;

create table if not exists public.stripe_events (
  id          text primary key,             -- Stripe event id (evt_…)
  type        text not null,
  received_at timestamptz not null default now()
);

-- =====================================================================================
-- RPC functions
-- =====================================================================================

-- Public: records an anonymous analytics event for a project slug. Increments counters.
create or replace function public.track_event(
  p_slug text, p_event_type text, p_source text default 'direct', p_device text default null
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  p record;
begin
  if p_event_type not in ('page_view', 'qr_scan', 'video_play', 'whatsapp_click', 'external_redirect') then
    return false;  -- lead_submitted is only written by submit_lead
  end if;
  select id, user_id into p from projects where slug = p_slug and status <> 'draft';
  if not found then
    return false;
  end if;
  insert into project_analytics_events (project_id, user_id, event_type, utm_source, device_type)
  values (p.id, p.user_id, p_event_type, normalize_source(p_source),
          case when p_device in ('mobile', 'desktop') then p_device end);
  update projects set
    views_count  = views_count  + case when p_event_type in ('page_view', 'qr_scan') then 1 else 0 end,
    clicks_count = clicks_count + case when p_event_type in ('whatsapp_click', 'external_redirect') then 1 else 0 end
  where id = p.id;
  return true;
end $$;

-- Public: data needed to render /p/[slug]. Never returns the exact address or the floor plan
-- when they are gated. Visible to everyone once the project is completed; before that only to
-- its owner (preview) and admins.
create or replace function public.get_public_project(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p projects;
  b brand_kits;
begin
  select * into p from projects where slug = p_slug;
  if not found then return null; end if;
  if p.status <> 'completed' and p.user_id is distinct from auth.uid() and not is_admin() then
    return null;
  end if;
  select * into b from brand_kits where user_id = p.user_id;
  return jsonb_build_object(
    'id', p.id, 'slug', p.slug, 'title', p.title, 'status', p.status,
    'public_neighborhood', p.public_neighborhood, 'price_label', p.price_label, 'area_sqm', p.area_sqm,
    'sector', p.sector, 'key_highlights', to_jsonb(p.key_highlights), 'staging_style', p.staging_style,
    'video_16_9_url', p.video_16_9_url, 'video_9_16_url', p.video_9_16_url, 'dollhouse_3d_url', p.dollhouse_3d_url,
    'before_after_pairs', p.before_after_pairs, 'destination_mode', p.destination_mode,
    'external_target_url', p.external_target_url,
    'gate_floorplan_and_address', p.gate_floorplan_and_address, 'cta_button_text', p.cta_button_text,
    'has_floorplan', p.floorplan_url is not null,
    'property_address', case when p.gate_floorplan_and_address then null else p.property_address end,
    'floorplan_path', case when p.gate_floorplan_and_address then null else p.floorplan_url end,
    'is_preview', p.status <> 'completed',
    'brand', case when b.id is null then null else jsonb_build_object(
      'brand_name', b.brand_name, 'business_type', b.business_type, 'logo_url', b.logo_url,
      'primary_color', b.primary_color, 'accent_color', b.accent_color, 'phone_whatsapp', b.phone_whatsapp,
      'contact_email', b.contact_email, 'address_city', b.address_city, 'website_url', b.website_url) end
  );
end $$;

-- Public: stores a lead from /p/[slug], logs lead_submitted and returns the unlocked content.
create or replace function public.submit_lead(
  p_slug text, p_full_name text, p_phone text, p_email text default null,
  p_intent text default null, p_source text default 'direct', p_device text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p projects;
  b brand_kits;
  v_lead_id uuid;
  v_source text := normalize_source(p_source);
begin
  select * into p from projects where slug = p_slug and status <> 'draft';
  if not found then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  insert into leads (project_id, user_id, full_name, phone_whatsapp, email, buyer_intent, source_channel)
  values (p.id, p.user_id, trim(p_full_name), trim(p_phone), nullif(trim(coalesce(p_email, '')), ''),
          nullif(p_intent, ''), v_source)
  returning id into v_lead_id;
  insert into project_analytics_events (project_id, user_id, event_type, utm_source, device_type)
  values (p.id, p.user_id, 'lead_submitted', v_source, case when p_device in ('mobile', 'desktop') then p_device end);
  update projects set leads_count = leads_count + 1 where id = p.id;
  select * into b from brand_kits where user_id = p.user_id;
  return jsonb_build_object(
    'lead_id', v_lead_id, 'project_id', p.id, 'owner_id', p.user_id, 'project_title', p.title,
    'property_address', p.property_address, 'floorplan_path', p.floorplan_url,
    'phone_whatsapp', b.phone_whatsapp, 'contact_email', b.contact_email);
end $$;

-- Owner: spends one credit and queues a draft project, atomically.
create or replace function public.consume_credit_and_queue(p_project_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  p projects;
  v_balance integer;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into p from projects where id = p_project_id and user_id = v_uid for update;
  if not found then raise exception 'project_not_found' using errcode = 'P0002'; end if;
  if p.status <> 'draft' then raise exception 'project_not_draft' using errcode = 'P0001'; end if;
  update profiles set credits_balance = credits_balance - 1
   where id = v_uid and credits_balance >= 1
   returning credits_balance into v_balance;
  if not found then raise exception 'insufficient_credits' using errcode = 'P0001'; end if;
  insert into credit_transactions (user_id, amount, reason, project_id) values (v_uid, -1, 'project_submit', p.id);
  update projects set status = 'queued' where id = p.id;
  return jsonb_build_object('project_id', p.id, 'slug', p.slug, 'credits_balance', v_balance);
end $$;

-- Service role only: credits an account (Stripe webhook, admin grant). Idempotent on p_reference.
create or replace function public.add_credits(p_user_id uuid, p_amount integer, p_reason text, p_reference text default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_balance integer;
begin
  if p_reference is not null and exists (select 1 from credit_transactions where reference = p_reference) then
    select credits_balance into v_balance from profiles where id = p_user_id;
    return v_balance;
  end if;
  insert into credit_transactions (user_id, amount, reason, reference) values (p_user_id, p_amount, p_reason, p_reference);
  update profiles set credits_balance = credits_balance + p_amount where id = p_user_id returning credits_balance into v_balance;
  return v_balance;
end $$;

-- Dashboard: daily views / clicks / leads for the signed-in user (RLS applies: security invoker).
create or replace function public.analytics_daily(p_from timestamptz, p_to timestamptz, p_project_id uuid default null)
returns table (day date, views integer, clicks integer, leads integer)
language sql stable security invoker set search_path = public as $$
  with days as (
    select generate_series(p_from::date, p_to::date, interval '1 day')::date as day
  ), ev as (
    select created_at::date as day,
           count(*) filter (where event_type in ('page_view', 'qr_scan'))::int as views,
           count(*) filter (where event_type in ('whatsapp_click', 'external_redirect'))::int as clicks,
           count(*) filter (where event_type = 'lead_submitted')::int as leads
      from project_analytics_events
     where user_id = auth.uid() and created_at >= p_from and created_at < p_to
       and (p_project_id is null or project_id = p_project_id)
     group by 1
  )
  select d.day, coalesce(ev.views, 0), coalesce(ev.clicks, 0), coalesce(ev.leads, 0)
    from days d left join ev on ev.day = d.day
   order by d.day
$$;

-- Dashboard: totals for one period.
create or replace function public.analytics_totals(p_from timestamptz, p_to timestamptz, p_project_id uuid default null)
returns table (views integer, clicks integer, leads integer, video_plays integer)
language sql stable security invoker set search_path = public as $$
  select count(*) filter (where event_type in ('page_view', 'qr_scan'))::int,
         count(*) filter (where event_type in ('whatsapp_click', 'external_redirect'))::int,
         count(*) filter (where event_type = 'lead_submitted')::int,
         count(*) filter (where event_type = 'video_play')::int
    from project_analytics_events
   where user_id = auth.uid() and created_at >= p_from and created_at < p_to
     and (p_project_id is null or project_id = p_project_id)
$$;

-- Dashboard: visits (page views + QR scans + external redirects) per acquisition channel.
create or replace function public.analytics_channels(p_from timestamptz, p_to timestamptz, p_project_id uuid default null)
returns table (source text, visits integer, leads integer)
language sql stable security invoker set search_path = public as $$
  select utm_source,
         count(*) filter (where event_type in ('page_view', 'qr_scan', 'external_redirect'))::int,
         count(*) filter (where event_type = 'lead_submitted')::int
    from project_analytics_events
   where user_id = auth.uid() and created_at >= p_from and created_at < p_to
     and (p_project_id is null or project_id = p_project_id)
   group by utm_source
   order by 2 desc
$$;

-- =====================================================================================
-- Row Level Security & privileges
-- =====================================================================================
alter table public.profiles                 enable row level security;
alter table public.brand_kits               enable row level security;
alter table public.projects                 enable row level security;
alter table public.project_analytics_events enable row level security;
alter table public.leads                    enable row level security;
alter table public.credit_transactions      enable row level security;
alter table public.stripe_events            enable row level security;

-- Supabase grants everything to anon/authenticated by default: narrow it down per column.
revoke all on public.profiles, public.brand_kits, public.projects, public.project_analytics_events,
              public.leads, public.credit_transactions, public.stripe_events from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

grant select, insert, update, delete on public.brand_kits to authenticated;

grant select, delete on public.projects to authenticated;
grant insert (user_id, title, property_address, public_neighborhood, price_label, area_sqm, sector, input_mode,
              enable_home_staging, staging_style, voiceover_lang, voiceover_script, key_highlights, input_photos,
              floorplan_url, destination_mode, external_target_url, gate_floorplan_and_address, cta_button_text)
  on public.projects to authenticated;
grant update (title, property_address, public_neighborhood, price_label, area_sqm, sector, input_mode,
              enable_home_staging, staging_style, voiceover_lang, voiceover_script, key_highlights, input_photos,
              floorplan_url, destination_mode, external_target_url, gate_floorplan_and_address, cta_button_text)
  on public.projects to authenticated;

grant select on public.project_analytics_events to authenticated;
grant select, delete on public.leads to authenticated;
grant update (status) on public.leads to authenticated;
grant select on public.credit_transactions to authenticated;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- brand_kits
drop policy if exists brand_kits_owner on public.brand_kits;
create policy brand_kits_owner on public.brand_kits for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists brand_kits_admin_read on public.brand_kits;
create policy brand_kits_admin_read on public.brand_kits for select to authenticated using (public.is_admin());

-- projects
drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects for insert to authenticated
  with check (user_id = auth.uid() and status = 'draft');
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects for delete to authenticated
  using (user_id = auth.uid() and status = 'draft');

-- analytics events (written only by track_event / submit_lead)
drop policy if exists events_select on public.project_analytics_events;
create policy events_select on public.project_analytics_events for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- leads (written only by submit_lead)
drop policy if exists leads_select on public.leads;
create policy leads_select on public.leads for select to authenticated using (user_id = auth.uid());
drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists leads_delete on public.leads;
create policy leads_delete on public.leads for delete to authenticated using (user_id = auth.uid());

-- credit ledger
drop policy if exists credit_tx_select on public.credit_transactions;
create policy credit_tx_select on public.credit_transactions for select to authenticated using (user_id = auth.uid());

-- stripe_events: no policy, service role only.

-- Function privileges
revoke execute on function public.track_event(text, text, text, text) from public;
revoke execute on function public.get_public_project(text) from public;
revoke execute on function public.submit_lead(text, text, text, text, text, text, text) from public;
revoke execute on function public.consume_credit_and_queue(uuid) from public;
revoke execute on function public.add_credits(uuid, integer, text, text) from public, anon, authenticated;
revoke execute on function public.analytics_daily(timestamptz, timestamptz, uuid) from public;
revoke execute on function public.analytics_totals(timestamptz, timestamptz, uuid) from public;
revoke execute on function public.analytics_channels(timestamptz, timestamptz, uuid) from public;

grant execute on function public.track_event(text, text, text, text) to anon, authenticated;
grant execute on function public.get_public_project(text) to anon, authenticated;
grant execute on function public.submit_lead(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.consume_credit_and_queue(uuid) to authenticated;
grant execute on function public.analytics_daily(timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.analytics_totals(timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.analytics_channels(timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- =====================================================================================
-- Storage buckets & policies
-- Paths:  brand-assets/{user_id}/logo.png
--         project-inputs/{user_id}/{project_id}/photo-1.jpg | floorplan.pdf
--         project-outputs/{user_id}/{project_id}/video-9x16.mp4 (written by admins / n8n)
-- =====================================================================================
insert into storage.buckets (id, name, public) values
  ('brand-assets', 'brand-assets', true),
  ('project-inputs', 'project-inputs', false),
  ('project-outputs', 'project-outputs', false)
on conflict (id) do nothing;

-- brand-assets: public read, owner writes in their own folder
drop policy if exists "brand assets public read" on storage.objects;
create policy "brand assets public read" on storage.objects for select
  using (bucket_id = 'brand-assets');
drop policy if exists "brand assets owner insert" on storage.objects;
create policy "brand assets owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'brand-assets' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "brand assets owner update" on storage.objects;
create policy "brand assets owner update" on storage.objects for update to authenticated
  using (bucket_id = 'brand-assets' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "brand assets owner delete" on storage.objects;
create policy "brand assets owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'brand-assets' and (storage.foldername(name))[1] = auth.uid()::text);

-- project-inputs: private, owner + admins
drop policy if exists "inputs owner read" on storage.objects;
create policy "inputs owner read" on storage.objects for select to authenticated
  using (bucket_id = 'project-inputs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "inputs owner insert" on storage.objects;
create policy "inputs owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-inputs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "inputs owner delete" on storage.objects;
create policy "inputs owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-inputs' and (storage.foldername(name))[1] = auth.uid()::text);

-- project-outputs: private; owner reads, admins write. The public landing page gets
-- short-lived signed URLs generated server-side with the service role.
drop policy if exists "outputs owner read" on storage.objects;
create policy "outputs owner read" on storage.objects for select to authenticated
  using (bucket_id = 'project-outputs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "outputs admin insert" on storage.objects;
create policy "outputs admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-outputs' and public.is_admin());
drop policy if exists "outputs admin update" on storage.objects;
create policy "outputs admin update" on storage.objects for update to authenticated
  using (bucket_id = 'project-outputs' and public.is_admin());
drop policy if exists "outputs admin delete" on storage.objects;
create policy "outputs admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-outputs' and public.is_admin());

-- Make yourself admin after signing up:
--   update public.profiles set role = 'admin' where email = 'you@example.com';
