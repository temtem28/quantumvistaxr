-- KL Skyline Timeline — initial schema.
-- Tables follow the product brief. Additions (all nullable / defaulted, documented in README):
--   projects.location_precision  'building' | 'site' | 'area' — how exact lat/lng/footprint are
--   projects.footprint_source    'osm' | 'square' — where the footprint came from
--   app_settings                 single row; show_unverified lets the public see unverified rows (labelled) during preview
--   admins                       Supabase Auth user ids allowed to write


create table projects (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  developer text,
  district text,
  lat double precision, lng double precision,
  footprint jsonb,
  floors int, height_m numeric, units int,
  tenure text check (tenure in ('freehold','leasehold')),
  product_type text,
  stage text check (stage in ('announced','under_construction','completed','on_hold')),
  construction_start_year int,
  expected_completion text check (expected_completion ~ '^\d{4}(-Q[1-4])?$'),   -- 'YYYY' or 'YYYY-Qn'; null = TBA
  original_completion text check (original_completion ~ '^\d{4}(-Q[1-4])?$'),   -- date in the launch material
  price_from_rm int, psf_min int, psf_max int,
  sponsored boolean not null default false,
  tour_url text,                 -- Matterport or other embed URL
  verified boolean not null default false,
  verified_at timestamptz,
  notes text,
  location_precision text check (location_precision in ('building','site','area')),
  footprint_source text check (footprint_source in ('osm','square')),
  updated_at timestamptz not null default now()
);

create table project_sources (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects on delete cascade,
  field text, url text, title text,
  retrieved_at timestamptz default now()
);

create table project_date_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects on delete cascade,
  expected_completion text,
  recorded_at timestamptz default now(),
  source_id uuid references project_sources on delete set null
);

create table leads (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects on delete set null,
  name text, email text, whatsapp text, message text,
  consent boolean not null check (consent),
  created_at timestamptz default now()
);

create table admins (user_id uuid primary key references auth.users on delete cascade);

create table app_settings (
  id boolean primary key default true check (id),
  show_unverified boolean not null default true
);
insert into app_settings default values;

create index on project_sources (project_id);
create index on project_date_history (project_id, recorded_at);

-- Every change of expected_completion (including the first value) appends a history row.
create or replace function log_completion_change() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.expected_completion is distinct from old.expected_completion then
    insert into project_date_history (project_id, expected_completion) values (new.id, new.expected_completion);
  end if;
  new.updated_at := now();
  return new;
end $$;
-- AFTER for insert (row must exist for the FK), BEFORE for update (to set updated_at).
create or replace function log_completion_insert() returns trigger language plpgsql as $$
begin
  insert into project_date_history (project_id, expected_completion) values (new.id, new.expected_completion);
  return null;
end $$;
create trigger projects_completion_insert after insert on projects for each row execute function log_completion_insert();
create trigger projects_completion_update before update on projects for each row execute function log_completion_change();

-- Verification stamp: verified_at follows verified.
create or replace function stamp_verified() returns trigger language plpgsql as $$
begin
  if new.verified and (tg_op = 'INSERT' or not old.verified) then new.verified_at := now(); end if;
  if not new.verified then new.verified_at := null; end if;
  return new;
end $$;
create trigger projects_verified before insert or update of verified on projects for each row execute function stamp_verified();

create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

create or replace function project_is_public(p projects) returns boolean language sql stable as $$
  select p.verified or (select show_unverified from app_settings);
$$;

alter table projects enable row level security;
alter table project_sources enable row level security;
alter table project_date_history enable row level security;
alter table leads enable row level security;
alter table admins enable row level security;
alter table app_settings enable row level security;

-- Public read: verified rows (plus unverified rows while app_settings.show_unverified = true; the UI labels them).
create policy projects_read on projects for select using (project_is_public(projects) or is_admin());
create policy sources_read on project_sources for select using (
  is_admin() or exists (select 1 from projects p where p.id = project_id and project_is_public(p)));
create policy history_read on project_date_history for select using (
  is_admin() or exists (select 1 from projects p where p.id = project_id and project_is_public(p)));
create policy settings_read on app_settings for select using (true);

-- Writes: admin only. Sponsors never get write access, so a sponsor cannot change facts.
create policy projects_write on projects for all using (is_admin()) with check (is_admin());
create policy sources_write on project_sources for all using (is_admin()) with check (is_admin());
create policy history_write on project_date_history for all using (is_admin()) with check (is_admin());
create policy settings_write on app_settings for update using (is_admin()) with check (is_admin());
create policy admins_read on admins for select using (user_id = auth.uid());

-- Leads: anyone may submit (consent enforced by the check constraint); only admin can read.
create policy leads_insert on leads for insert to anon, authenticated with check (consent);
create policy leads_read on leads for select using (is_admin());
create policy leads_delete on leads for delete using (is_admin());
