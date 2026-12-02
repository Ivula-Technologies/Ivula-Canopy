-- 016_open_spots.sql
-- Open spots: when a volunteer drops a shift, Canopy emails people who have
-- served before so one of them can take it with one tap.
--
-- 1. shifts.cover_requested_at remembers when a shift last asked for cover,
--    so two drops in a row (or a double-click) never email the same people
--    twice within a few hours.
-- 2. open_spot_optouts lists volunteers who asked to stop these emails for
--    one church. Only the server (service role) reads or writes it.
-- 3. canopy_schema_check() learns about this file, so /api/health can say
--    when it hasn't been run.
--
-- Run after 015_reliability.sql. Safe to run more than once.

alter table public.shifts add column if not exists cover_requested_at timestamptz;

create table if not exists public.open_spot_optouts (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, email)
);

alter table public.open_spot_optouts enable row level security;
revoke all on table public.open_spot_optouts from anon, authenticated;

-- Finding past volunteers for an organization, newest first.
create index if not exists shift_signups_org_signed_up_idx
  on public.shift_signups(organization_id, signed_up_at desc);

create or replace function public.canopy_schema_check()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select array_remove(array[
    case when not exists (select 1 from pg_trigger where tgname = 'organizations_guard_billing')
          or not exists (select 1 from pg_trigger where tgname = 'profiles_guard_privileges')
         then '010_lock_roles_and_billing.sql' end,
    case when not exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'organizations' and column_name = 'timezone')
         then '011_org_timezone.sql' end,
    case when not exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'shift_signups' and column_name = 'reminder_sent_at')
         then '012_shift_reminder_sent.sql' end,
    case when not exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'organizations' and column_name = 'volunteer_token')
         then '013_volunteer_link.sql' end,
    case when to_regclass('public.child_checkins') is null
         then '014_kids_checkin.sql' end,
    case when to_regclass('public.open_spot_optouts') is null
          or not exists (select 1 from information_schema.columns
                         where table_schema = 'public' and table_name = 'shifts' and column_name = 'cover_requested_at')
         then '016_open_spots.sql' end
  ], null);
$$;

revoke all on function public.canopy_schema_check() from public, anon, authenticated;
grant execute on function public.canopy_schema_check() to service_role;
