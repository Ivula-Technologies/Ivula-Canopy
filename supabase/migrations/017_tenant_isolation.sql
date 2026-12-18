-- 017_tenant_isolation.sql
-- Every church's data stays inside its own organization, enforced by the
-- database itself, not only by the app.
--
-- 1. Same-church links. A row that points at another record (a task's team,
--    a donation's donor, a shift's event, ...) can only point at a record of
--    the same organization. Before this, a form could send another church's
--    id and pages would then show that church's names. One trigger function
--    checks every link listed in canopy_tenant_links(). To protect a new
--    table, add its links there and run this file again. A member's login
--    (members.profile_id) follows the same rule, and when a login moves to
--    another church or is removed, the old church's member record lets go of
--    it.
-- 2. The old "public check-in" policy let any signed-in login, even a
--    view-only one, file attendance rows under another organization. QR
--    check-in goes through the server, which checks the event's token, so
--    the policy is dropped.
-- 3. Visitors who are not signed in (the "anon" role) get no direct access to
--    any table. Public pages read through the server, so nothing changes for
--    them, and a table added later without row level security isn't open.
-- 4. canopy_tenant_check() lists anything that breaks the rules above (a table
--    with row level security off, rows linked to another church, a missing
--    check). /api/health reports it and fails if the list isn't empty.
-- 5. canopy_schema_check() learns about this file.
--
-- Run after 016_open_spots.sql. Safe to run more than once. The last query
-- shows any existing rows that break the rules; "No rows returned" is good.

-- 1. Same-church links --------------------------------------------------------

-- Each link: a column on a table that holds the id of a row in another table.
-- Both tables have an organization_id, and the two must match.
create or replace function public.canopy_tenant_links()
returns table (tbl text, col text, ref text)
language sql
immutable
set search_path = public
as $$
  values
    ('events',         'team_id',               'teams'),
    ('teams',          'leader_id',             'members'),
    ('teams',          'parent_team_id',        'teams'),
    ('attendance',     'event_id',              'events'),
    ('attendance',     'member_id',             'members'),
    ('announcements',  'team_id',               'teams'),
    ('tasks',          'team_id',               'teams'),
    ('tasks',          'assigned_to_member_id', 'members'),
    ('donors',         'member_id',             'members'),
    ('donations',      'donor_id',              'donors'),
    ('expenses',       'event_id',              'events'),
    ('shifts',         'event_id',              'events'),
    ('shift_signups',  'shift_id',              'shifts'),
    ('shift_signups',  'event_id',              'events'),
    ('shift_signups',  'member_id',             'members'),
    ('children',       'guardian_member_id',    'members'),
    ('child_checkins', 'child_id',              'children'),
    ('child_checkins', 'event_id',              'events'),
    ('profiles',       'role_id',               'roles'),
    ('members',        'profile_id',            'profiles')
$$;
-- Not listed on purpose: created_by, actor_id, checked_in_by and
-- checked_out_by. The server fills them with whoever is signed in, and they
-- record who did something at the time, so they stay correct after that
-- person later joins another church.

-- Trigger arguments come in pairs: column, referenced table. Runs as the
-- table owner so it sees the referenced row whoever is writing.
create or replace function public.canopy_same_org()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  i integer := 0;
  col text;
  ref_table text;
  ref_id uuid;
  ref_org uuid;
  ref_found boolean;
  new_row jsonb := to_jsonb(new);
  old_row jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
begin
  while i + 1 < tg_nargs loop
    col := tg_argv[i];
    ref_table := tg_argv[i + 1];
    i := i + 2;

    ref_id := (new_row ->> col)::uuid;
    continue when ref_id is null;
    -- An edit that leaves the link and the organization alone isn't checked
    -- again, so saving an old row never fails over something it didn't change.
    continue when tg_op = 'UPDATE'
      and (old_row ->> col) is not distinct from (new_row ->> col)
      and (old_row ->> 'organization_id') is not distinct from (new_row ->> 'organization_id');

    ref_found := null;
    execute format('select organization_id, true from public.%I where id = $1', ref_table)
      into ref_org, ref_found
      using ref_id;
    -- A missing row is left to the foreign key, which reports it as usual.
    continue when ref_found is null;

    if ref_org is distinct from (new_row ->> 'organization_id')::uuid then
      raise exception 'cross_org_reference: %.% points at a record from another organization', tg_table_name, col
        using errcode = '23503',
              hint = 'Every linked record must belong to the same organization.';
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function public.canopy_same_org() from public, anon, authenticated;

do $$
declare
  r record;
begin
  for r in
    select l.tbl, string_agg(format('%L, %L', l.col, l.ref), ', ' order by l.col) as args
      from public.canopy_tenant_links() l
     group by l.tbl
  loop
    execute format('drop trigger if exists %I on public.%I', r.tbl || '_same_org', r.tbl);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.canopy_same_org(%s)',
      r.tbl || '_same_org', r.tbl, r.args
    );
  end loop;
end;
$$;

-- Team memberships have no organization column of their own: the team and the
-- person must belong to the same organization.
create or replace function public.canopy_team_membership_same_org()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  team_org uuid;
  member_org uuid;
begin
  select organization_id into team_org from public.teams where id = new.team_id;
  select organization_id into member_org from public.members where id = new.member_id;
  if team_org is not null and member_org is not null and team_org <> member_org then
    raise exception 'cross_org_reference: team_memberships links a team and a person from different organizations'
      using errcode = '23503',
            hint = 'Every linked record must belong to the same organization.';
  end if;
  return new;
end;
$$;

revoke all on function public.canopy_team_membership_same_org() from public, anon, authenticated;

drop trigger if exists team_memberships_same_org on public.team_memberships;
create trigger team_memberships_same_org
  before insert or update of team_id, member_id on public.team_memberships
  for each row execute function public.canopy_team_membership_same_org();

-- A login can leave a church (removed from staff) and later join another one.
-- When its organization changes, member records elsewhere let go of it, so a
-- member is only ever linked to a login of their own church. Nothing in the
-- app reads this link to decide access; it only records who has a login.
create or replace function public.canopy_profile_moved()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.members
     set profile_id = null
   where profile_id = new.id
     and organization_id is distinct from new.organization_id;
  return new;
end;
$$;

revoke all on function public.canopy_profile_moved() from public, anon, authenticated;

drop trigger if exists profiles_moved_unlink_members on public.profiles;
create trigger profiles_moved_unlink_members
  after update of organization_id on public.profiles
  for each row
  when (old.organization_id is distinct from new.organization_id)
  execute function public.canopy_profile_moved();

-- The same clean-up for logins that moved before this file ran.
update public.members m
   set profile_id = null
  from public.profiles p
 where p.id = m.profile_id
   and p.organization_id is distinct from m.organization_id;

-- 2. Public check-in goes through the server only -----------------------------

drop policy if exists "attendance_public_checkin" on public.attendance;

-- 3. No direct table access for visitors who aren't signed in -----------------

revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- 4. Isolation check for /api/health -------------------------------------------

create or replace function public.canopy_tenant_check()
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  problems text[] := '{}';
  r record;
  n bigint;
begin
  for r in
    select c.relname
      from pg_class c
      join pg_namespace s on s.oid = c.relnamespace
     where s.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
     order by c.relname
  loop
    problems := problems || format('Row level security is off on %s', r.relname);
  end loop;

  for r in select distinct l.tbl from public.canopy_tenant_links() l order by l.tbl loop
    if not exists (
      select 1 from pg_trigger
       where tgname = r.tbl || '_same_org' and tgrelid = to_regclass('public.' || r.tbl)
    ) then
      problems := problems || format('The same-church check is missing on %s', r.tbl);
    end if;
  end loop;
  if not exists (select 1 from pg_trigger where tgname = 'team_memberships_same_org') then
    problems := problems || 'The same-church check is missing on team_memberships'::text;
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'profiles_moved_unlink_members') then
    problems := problems || 'The login clean-up is missing on profiles'::text;
  end if;

  for r in select * from public.canopy_tenant_links() loop
    execute format(
      'select count(*) from public.%I t join public.%I p on p.id = t.%I where p.organization_id is distinct from t.organization_id',
      r.tbl, r.ref, r.col
    ) into n;
    if n > 0 then
      problems := problems || format('%s %s rows link %s to another organization', n, r.tbl, r.col);
    end if;
  end loop;

  select count(*) into n
    from public.team_memberships tm
    join public.teams t on t.id = tm.team_id
    join public.members m on m.id = tm.member_id
   where t.organization_id <> m.organization_id;
  if n > 0 then
    problems := problems || format('%s team_memberships rows link a team to a person from another organization', n);
  end if;

  return problems;
end;
$$;

revoke all on function public.canopy_tenant_check() from public, anon, authenticated;
grant execute on function public.canopy_tenant_check() to service_role;

-- 5. Schema check for /api/health ---------------------------------------------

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
          or not exists (select 1 from pg_trigger where tgname = 'shift_signups_capacity')
         then '016_open_spots.sql' end,
    case when to_regprocedure('public.canopy_tenant_check()') is null
          or not exists (select 1 from pg_trigger where tgname = 'tasks_same_org')
          or not exists (select 1 from pg_trigger where tgname = 'profiles_moved_unlink_members')
          or exists (select 1 from pg_policies
                     where schemaname = 'public' and tablename = 'attendance' and policyname = 'attendance_public_checkin')
         then '017_tenant_isolation.sql' end
  ], null);
$$;

revoke all on function public.canopy_schema_check() from public, anon, authenticated;
grant execute on function public.canopy_schema_check() to service_role;

-- Anything that breaks the rules today. "No rows returned" means all is well.
select unnest(public.canopy_tenant_check()) as problem;
