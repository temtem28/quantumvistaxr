-- Location analysis: per-user quota + history of runs.
-- Google Places content policy: the ONLY Places data stored here is place_id. Names, addresses, ratings and
-- coordinates of places are never written to the database. (center_lat/lng and radius are the user's own inputs.)
-- Writes happen only through the Edge Function (service role); clients can read their own rows.

create table user_quotas (
  user_id uuid primary key references auth.users on delete cascade,
  plan text not null default 'free',              -- 'free' now; paid plans later just raise daily_limit
  daily_limit int not null default 10 check (daily_limit >= 0)
);

create table analysis_usage (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,                              -- Kuala Lumpur calendar day
  used int not null default 0 check (used >= 0),
  primary key (user_id, day)
);

create table analysis_usage_global (
  day date primary key,
  used int not null default 0 check (used >= 0)
);

create table analysis_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  activity text not null check (activity in ('laundromat', 'padel', 'gym', 'other')),
  custom_query text check (char_length(custom_query) <= 60),
  center_lat double precision not null check (center_lat between -90 and 90),
  center_lng double precision not null check (center_lng between -180 and 180),
  radius_m int not null check (radius_m between 200 and 3000),
  include_ratings boolean not null default false,
  competitor_place_ids text[] not null default '{}',
  poi_place_ids jsonb not null default '{}' check (jsonb_typeof(poi_place_ids) = 'object'),
  created_at timestamptz not null default now(),
  -- guard: arrays may only hold place_id-shaped tokens, so a name or address cannot slip in by mistake
  constraint competitor_ids_shape check (
    cardinality(competitor_place_ids) <= 200 and
    array_to_string(competitor_place_ids, ',') ~ '^([A-Za-z0-9_-]+(,[A-Za-z0-9_-]+)*)?$'
  )
);
create index on analysis_runs (user_id, created_at desc);

alter table user_quotas enable row level security;
alter table analysis_usage enable row level security;
alter table analysis_usage_global enable row level security;
alter table analysis_runs enable row level security;

create policy quotas_read on user_quotas for select using (user_id = auth.uid() or is_admin());
create policy usage_read on analysis_usage for select using (user_id = auth.uid() or is_admin());
create policy runs_read on analysis_runs for select using (user_id = auth.uid() or is_admin());
create policy runs_delete on analysis_runs for delete using (user_id = auth.uid());
-- no insert/update policies: only the service role (Edge Function) writes. analysis_usage_global has no policy at all.

revoke insert, update, truncate on user_quotas, analysis_usage, analysis_runs from anon, authenticated;
revoke all on analysis_usage_global from anon, authenticated;

-- Atomically consume one analysis: per-user daily limit AND a global daily circuit breaker (cost cap).
create or replace function consume_analysis_quota(p_user uuid, p_global_limit int)
returns table (out_allowed boolean, out_reason text, out_used int, out_limit int)
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  lim int; u int; g int;
begin
  insert into user_quotas (user_id) values (p_user) on conflict do nothing;
  select q.daily_limit into lim from user_quotas q where q.user_id = p_user;

  insert into analysis_usage_global (day, used) values (d, 0) on conflict do nothing;
  update analysis_usage_global set used = used + 1 where day = d and used < p_global_limit returning used into g;
  if not found then
    return query select false, 'global'::text, 0, lim;
    return;
  end if;

  insert into analysis_usage (user_id, day, used) values (p_user, d, 0) on conflict do nothing;
  update analysis_usage set used = used + 1 where user_id = p_user and day = d and used < lim returning used into u;
  if not found then
    update analysis_usage_global set used = used - 1 where day = d;   -- give the global slot back
    select a.used into u from analysis_usage a where a.user_id = p_user and a.day = d;
    return query select false, 'user'::text, u, lim;
    return;
  end if;
  return query select true, null::text, u, lim;
end $$;

-- Give the slot back when Google failed, so a user is not charged for an analysis that returned nothing.
create or replace function refund_analysis_quota(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  update analysis_usage set used = greatest(used - 1, 0) where user_id = p_user and day = d;
  update analysis_usage_global set used = greatest(used - 1, 0) where day = d;
end $$;

revoke execute on function consume_analysis_quota(uuid, int), refund_analysis_quota(uuid) from public, anon, authenticated;
grant execute on function consume_analysis_quota(uuid, int), refund_analysis_quota(uuid) to service_role;
