-- CleanCrop initial database setup.
-- Run once on a NEW, EMPTY Supabase project. Use the same file for staging and production.
--
-- Column names match the app's field names (for example "clientId"), so they need double quotes.
-- Money, contact and identity details sit in separate *_private / employee_pay tables, because
-- Postgres security rules work on whole rows and cannot hide single columns from some users.
--
-- Who can do what:
--   manager     everything
--   supervisor  sites they supervise: see shifts, reassign workers, manage jobs. No prices.
--   field       own shifts and own jobs only, own pay rate, own sick status
--   Only managers can change jobs older than yesterday, because hours feed payroll.
--   anyone else (not signed in, no profile, or switched off): nothing

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create type public.app_role as enum ('manager', 'supervisor', 'field');

-- ───────────────────────── Tables ─────────────────────────

create table public.employees (
  id          text primary key default gen_random_uuid()::text check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  name        text not null check (btrim(name) <> ''),
  preferred   text not null default '',
  phone       text not null default '',
  position    text not null default '',
  skills      text not null default '',
  "empType"   text not null default 'Casual' check ("empType" in ('Full time','Part time','Casual','Contractor')),
  status      text not null default 'active' check (status in ('active','sick','inactive')),
  color       text not null default '#0d9488' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

-- Readable by the worker concerned as well as managers.
create table public.employee_pay (
  id              text primary key references public.employees(id) on delete cascade,
  "payRate"       numeric(10,2) not null default 0 check ("payRate" >= 0),
  "payRateType"   text not null default 'hourly' check ("payRateType" in ('hourly','job')),
  "superEligible" boolean not null default true,
  "updatedAt"     timestamptz not null default now()
);

create table public.employee_private (
  id                     text primary key references public.employees(id) on delete cascade,
  email                  text not null default '',
  address                text not null default '',
  entity                 text not null default 'Sole trader' check (entity in ('Sole trader','Company','Partnership')),
  abn                    text not null default '',
  "abnVerified"          boolean not null default false,
  since                  text not null default '' check (since ~ '^(\d{4}-(0[1-9]|1[0-2]))?$'),
  passport               text not null default '',
  "passportFile"         text not null default '',
  "passportPath"         text not null default '',
  "ecName"               text not null default '',
  "ecRel"                text not null default '',
  "ecPhone"              text not null default '',
  pli                    boolean not null default false,
  "pliRef"               text not null default '',
  "policeCheck"          boolean not null default false,
  "policeRef"            text not null default '',
  "whiteCard"            boolean not null default false,
  "whiteCardRef"         text not null default '',
  "wwcCheck"             boolean not null default false,
  "wwcRef"               text not null default '',
  "workCover"            boolean not null default false,
  "workCoverRef"         text not null default '',
  "labourHireLicence"    boolean not null default false,
  "labourHireLicenceRef" text not null default '',
  "forkliftLicence"      boolean not null default false,
  "forkliftLicenceRef"   text not null default '',
  "bankName"             text not null default '',
  "bankAcctName"         text not null default '',
  bsb                    text not null default '',
  "acctNo"               text not null default '',
  notes                  text not null default '',
  docs                   jsonb not null default '[]' check (jsonb_typeof(docs) = 'array'),
  attachments            jsonb not null default '[]' check (jsonb_typeof(attachments) = 'array'),
  "updatedAt"            timestamptz not null default now()
);

create table public.clients (
  id          text primary key default gen_random_uuid()::text check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  name        text not null check (btrim(name) <> ''),
  status      text not null default 'active' check (status in ('active','inactive')),
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table public.client_private (
  id          text primary key references public.clients(id) on delete cascade,
  legal       text not null default '',
  address     text not null default '',
  contact     text not null default '',
  phone       text not null default '',
  email       text not null default '',
  c1name      text not null default '',
  c1phone     text not null default '',
  c1email     text not null default '',
  c2name      text not null default '',
  c2phone     text not null default '',
  c2email     text not null default '',
  since       text not null default '' check (since ~ '^(\d{4}-(0[1-9]|1[0-2]))?$'),
  "updatedAt" timestamptz not null default now()
);

create table public.sites (
  id                   text primary key default gen_random_uuid()::text check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  "clientId"           text not null references public.clients(id),
  name                 text not null check (btrim(name) <> ''),
  address              text not null check (btrim(address) <> ''),
  supervisor           text references public.employees(id),
  "daysPerWeek"        smallint check ("daysPerWeek" between 1 and 7),
  "workPublicHolidays" boolean not null default false,
  status               text not null default 'active' check (status in ('active','inactive')),
  hue                  smallint not null default 0 check (hue between 0 and 360),
  "createdAt"          timestamptz not null default now(),
  "updatedAt"          timestamptz not null default now()
);

create table public.site_private (
  id              text primary key references public.sites(id) on delete cascade,
  billing         text not null default 'Fixed monthly' check (billing in ('Fixed monthly','Hourly','Daily')),
  budget          numeric(12,2) not null default 0 check (budget >= 0),
  "chargeRate"    numeric(12,2) not null default 0 check ("chargeRate" >= 0),
  "payRate"       numeric(12,2) not null default 0 check ("payRate" >= 0),
  "contractStart" date,
  "updatedAt"     timestamptz not null default now()
);

create table public.shifts (
  id              text primary key default gen_random_uuid()::text check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  "siteId"        text not null references public.sites(id),
  name            text not null check (btrim(name) <> ''),
  type            text not null default 'recurring' check (type in ('recurring','oneoff')),
  days            smallint[] not null default '{}' check (days <@ array[0,1,2,3,4,5,6]::smallint[]), -- 0 = Sunday
  date            date,
  "startTime"     time not null,
  "endTime"       time not null,
  "staffCount"    smallint check ("staffCount" >= 1),
  "staffCategory" text check ("staffCategory" in ('Internal','Subcontractor')),
  "assignedTo"    text references public.employees(id),
  status          text not null default 'active' check (status in ('active','inactive')),
  scope           jsonb not null default '[]' check (jsonb_typeof(scope) = 'array'),
  "createdAt"     timestamptz not null default now(),
  "updatedAt"     timestamptz not null default now(),
  constraint shifts_schedule_is_complete check (
    (type = 'recurring' and cardinality(days) > 0 and date is null) or
    (type = 'oneoff'    and cardinality(days) = 0 and date is not null)),
  constraint shifts_have_length check ("startTime" <> "endTime")
);

create table public.shift_private (
  id               text primary key references public.shifts(id) on delete cascade,
  "chargeRate"     numeric(12,2) not null default 0 check ("chargeRate" >= 0),
  "chargeRateType" text not null default 'hourly' check ("chargeRateType" in ('hourly','daily','fixed','weekly','monthly')),
  "payRate"        numeric(12,2) not null default 0 check ("payRate" >= 0),
  "payRateType"    text not null default 'hourly' check ("payRateType" in ('hourly','daily','fixed','weekly','monthly')),
  "updatedAt"      timestamptz not null default now()
);

create table public.jobs (
  id              text primary key default gen_random_uuid()::text check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  "shiftId"       text not null references public.shifts(id),
  "siteId"        text not null references public.sites(id),
  date            date not null,
  "assignedTo"    text references public.employees(id),
  status          text not null default 'scheduled' check (status in ('scheduled','in_progress','completed')),
  "leaveType"     text not null default '' check ("leaveType" in ('','rdo','public_holiday')),
  "startedAt"     timestamptz,
  "completedAt"   timestamptz,
  scope           jsonb not null default '[]' check (jsonb_typeof(scope) = 'array'),
  photos          jsonb not null default '[]' check (jsonb_typeof(photos) = 'array'),
  receipts        jsonb not null default '[]' check (jsonb_typeof(receipts) = 'array'),
  feedback        jsonb,
  cover           jsonb,
  notes           text not null default '',
  "numPeople"     smallint check ("numPeople" >= 1),
  "inductionDone" boolean not null default false,
  "clockIn"       time,
  "breakStart"    time,
  "breakEnd"      time,
  "clockOut"      time,
  "createdAt"     timestamptz not null default now(),
  "updatedAt"     timestamptz not null default now(),
  constraint jobs_one_per_shift_per_day unique ("shiftId", date)
);

create table public.empinvoices (
  id                text primary key default gen_random_uuid()::text check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  "empId"           text not null references public.employees(id),
  month             text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  "invoiceFile"     text not null default '',
  "invoicePath"     text not null default '',
  "invoiceAmount"   numeric(12,2) check ("invoiceAmount" >= 0),
  "cashAdvance"     numeric(12,2) check ("cashAdvance" >= 0),
  "cashAdvanceDate" date,
  "payDate"         date,
  status            text not null default 'pending' check (status in ('pending','submitted','approved','paid')),
  "uploadedAt"      timestamptz,
  "createdAt"       timestamptz not null default now(),
  "updatedAt"       timestamptz not null default now(),
  constraint empinvoices_one_per_month unique ("empId", month)
);

-- Links a sign-in account to a role. A signed-in user without an active row here can see nothing.
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  role         public.app_role not null,
  "employeeId" text unique references public.employees(id),
  active       boolean not null default true,
  "createdAt"  timestamptz not null default now(),
  "updatedAt"  timestamptz not null default now(),
  constraint profiles_staff_need_an_employee check (role = 'manager' or "employeeId" is not null)
);

-- Who changed which fields and when. Values are left out so bank and passport details are not copied here.
create table public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor       uuid,
  "tableName" text not null,
  "rowId"     text not null,
  action      text not null,
  changed     text[] not null default '{}'
);

create index on public.sites ("clientId");
create index on public.sites (supervisor);
create index on public.shifts ("siteId");
create index on public.shifts ("assignedTo");
create index on public.jobs (date);
create index on public.jobs ("siteId");
create index on public.jobs ("assignedTo", date);
create index on public.audit_log ("tableName", "rowId", at);

-- ───────────────────────── Access helpers ─────────────────────────
-- These run with the owner's rights so the rules can look things up without calling each other in a loop.
-- They live in the private schema, which the web API does not expose, and only ever answer about the caller.

create function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as
$$ select p.role from public.profiles p where p.id = auth.uid() and p.active $$;

create function private.is_manager() returns boolean
language sql stable security definer set search_path = '' as
$$ select coalesce(private.my_role() = 'manager', false) $$;

create function private.my_employee_id() returns text
language sql stable security definer set search_path = '' as
$$ select p."employeeId" from public.profiles p where p.id = auth.uid() and p.active $$;

create function private.my_supervised_site_ids() returns setof text
language sql stable security definer set search_path = '' as
$$ select s.id from public.sites s
   where private.my_role() = 'supervisor' and s.supervisor = private.my_employee_id() $$;

create function private.my_shift_ids() returns setof text
language sql stable security definer set search_path = '' as
$$ select s.id from public.shifts s where s."assignedTo" = private.my_employee_id()
   union select j."shiftId" from public.jobs j where j."assignedTo" = private.my_employee_id()
   union select s.id from public.shifts s where s."siteId" in (select private.my_supervised_site_ids()) $$;

create function private.my_site_ids() returns setof text
language sql stable security definer set search_path = '' as
$$ select s."siteId" from public.shifts s where s.id in (select private.my_shift_ids())
   union select private.my_supervised_site_ids() $$;

create function private.my_client_ids() returns setof text
language sql stable security definer set search_path = '' as
$$ select s."clientId" from public.sites s where s.id in (select private.my_site_ids()) $$;

create function private.my_job_ids() returns setof text
language sql stable security definer set search_path = '' as
$$ select j.id from public.jobs j
   where j."assignedTo" = private.my_employee_id()
      or j."siteId" in (select private.my_supervised_site_ids()) $$;

create function private.today() returns date
language sql stable set search_path = '' as
$$ select (now() at time zone 'Australia/Melbourne')::date $$;

-- ───────────────────────── Automatic behaviour ─────────────────────────

create function private.touch() returns trigger
language plpgsql set search_path = '' as
$$ begin new."updatedAt" := now(); return new; end $$;

-- Each main record always gets its matching detail record(s).
create function private.add_detail_rows() returns trigger
language plpgsql security definer set search_path = '' as
$$
declare t text;
begin
  foreach t in array tg_argv loop
    execute format('insert into public.%I (id) values ($1) on conflict (id) do nothing', t) using new.id;
  end loop;
  return null;
end $$;

create function private.write_audit() returns trigger
language plpgsql security definer set search_path = '' as
$$
declare
  o jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  n jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  cols text[] := '{}';
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}') into cols
    from jsonb_object_keys(n) k where n -> k is distinct from o -> k and k <> 'updatedAt';
    if cols = '{}' then return null; end if;
  end if;
  insert into public.audit_log (actor, "tableName", "rowId", action, changed)
  values (auth.uid(), tg_table_name, coalesce(n ->> 'id', o ->> 'id'), lower(tg_op), cols);
  return null;
end $$;

-- Staff may only switch their own status between active and sick.
create function private.guard_employee() returns trigger
language plpgsql set search_path = '' as
$$
declare ignore text[] := array['status','updatedAt'];
begin
  if auth.uid() is null or private.is_manager() then return new; end if;
  if (to_jsonb(new) - ignore) is distinct from (to_jsonb(old) - ignore)
     or old.status = 'inactive' or new.status = 'inactive' then
    raise exception 'You can only change your own sick status.' using errcode = '42501';
  end if;
  return new;
end $$;

-- Supervisors may only change who is assigned. Nobody can assign an inactive worker.
create function private.guard_shift() returns trigger
language plpgsql set search_path = '' as
$$
declare ignore text[] := array['assignedTo','updatedAt'];
begin
  if new."assignedTo" is not null and (tg_op = 'INSERT' or new."assignedTo" is distinct from old."assignedTo")
     and exists (select 1 from public.employees e where e.id = new."assignedTo" and e.status = 'inactive') then
    raise exception 'This worker is inactive.' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then return new; end if;
  if auth.uid() is null or private.is_manager() then return new; end if;
  if (to_jsonb(new) - ignore) is distinct from (to_jsonb(old) - ignore) then
    raise exception 'Supervisors can only change the assigned worker.' using errcode = '42501';
  end if;
  return new;
end $$;

-- Reassigning a shift moves its unstarted jobs too, so the right person is paid.
create function private.move_unstarted_jobs() returns trigger
language plpgsql security definer set search_path = '' as
$$
begin
  update public.jobs set "assignedTo" = new."assignedTo"
  where "shiftId" = new.id and status = 'scheduled' and date >= private.today()
    and "assignedTo" is distinct from new."assignedTo";
  return null;
end $$;

create function private.guard_job() returns trigger
language plpgsql security definer set search_path = '' as
$$
declare
  sh public.shifts;
  staff boolean := auth.uid() is not null and not private.is_manager();
  allowed text[] := array['status','startedAt','completedAt','scope','photos','receipts','notes','numPeople',
                          'inductionDone','clockIn','breakStart','breakEnd','clockOut','updatedAt'];
begin
  if tg_op = 'INSERT' then
    select * into sh from public.shifts where id = new."shiftId";
    if not found then
      raise exception 'Shift not found.' using errcode = '23503';
    end if;
    new."siteId" := sh."siteId";
    if not ((sh.type = 'oneoff' and new.date = sh.date) or
            (sh.type = 'recurring' and extract(dow from new.date)::smallint = any (sh.days))) then
      raise exception 'This shift does not run on %.', new.date using errcode = '23514';
    end if;
    if staff then
      new."assignedTo" := sh."assignedTo";
      if sh.status <> 'active' or new.feedback is not null or new.cover is not null or new."leaveType" <> '' then
        raise exception 'Only a manager can do this.' using errcode = '42501';
      end if;
    end if;
  elsif staff then
    if old.status = 'scheduled' and old."siteId" in (select private.my_supervised_site_ids()) then
      allowed := allowed || 'assignedTo'::text;
    end if;
    if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
      raise exception 'Only a manager can change these job details.' using errcode = '42501';
    end if;
    if old.status = 'completed' and new.status <> 'completed' then
      raise exception 'Only a manager can reopen a completed job.' using errcode = '42501';
    end if;
  end if;

  -- Hours feed payroll, so older jobs are locked. Yesterday stays open for overnight shifts and late entries.
  if staff and least(new.date, case when tg_op = 'UPDATE' then old.date end) < private.today() - 1 then
    raise exception 'Only a manager can change jobs older than yesterday.' using errcode = '42501';
  end if;

  if new.date > private.today() and (new.status <> 'scheduled' or new."clockIn" is not null or new."clockOut" is not null) then
    raise exception 'A job cannot be started or completed before its date.' using errcode = '23514';
  end if;

  -- Start and finish times come from the server, not the device.
  if tg_op = 'INSERT' then
    new."startedAt"   := case when new.status = 'in_progress' then now() end;
    new."completedAt" := case when new.status = 'completed' then now() end;
  elsif auth.uid() is not null then
    new."startedAt"   := case when new.status = 'in_progress' and old.status <> 'in_progress' then now() else old."startedAt" end;
    new."completedAt" := case when new.status <> 'completed' then null
                              when old.status <> 'completed' then now() else old."completedAt" end;
  end if;
  return new;
end $$;

create trigger guard before update on public.employees for each row execute function private.guard_employee();
create trigger guard before insert or update on public.shifts for each row execute function private.guard_shift();
create trigger guard before insert or update on public.jobs for each row execute function private.guard_job();
create trigger move_jobs after update of "assignedTo" on public.shifts for each row
  when (old."assignedTo" is distinct from new."assignedTo") execute function private.move_unstarted_jobs();
create trigger details after insert on public.employees for each row execute function private.add_detail_rows('employee_pay', 'employee_private');
create trigger details after insert on public.clients for each row execute function private.add_detail_rows('client_private');
create trigger details after insert on public.sites for each row execute function private.add_detail_rows('site_private');
create trigger details after insert on public.shifts for each row execute function private.add_detail_rows('shift_private');

-- ───────────────────────── Security rules ─────────────────────────

do $$
declare
  t text;
  managed text[] := array['employees','employee_pay','employee_private','clients','client_private','sites','site_private',
                          'shifts','shift_private','jobs','empinvoices','profiles'];
begin
  foreach t in array managed loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create trigger touch before update on public.%I for each row execute function private.touch()', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.write_audit()', t);
  end loop;
  -- Managers only.
  foreach t in array array['employee_private','client_private','site_private','shift_private','empinvoices'] loop
    execute format('create policy "managers only" on public.%I for all to authenticated
                    using ((select private.is_manager())) with check ((select private.is_manager()))', t);
  end loop;
  -- Only managers add or delete (jobs have their own insert rule below).
  foreach t in array array['employees','employee_pay','clients','sites','shifts'] loop
    execute format('create policy "managers add" on public.%I for insert to authenticated with check ((select private.is_manager()))', t);
  end loop;
  foreach t in array array['employees','employee_pay','clients','sites','shifts','jobs'] loop
    execute format('create policy "managers delete" on public.%I for delete to authenticated using ((select private.is_manager()))', t);
  end loop;
  foreach t in array array['employee_pay','clients','sites'] loop
    execute format('create policy "managers change" on public.%I for update to authenticated
                    using ((select private.is_manager())) with check ((select private.is_manager()))', t);
  end loop;
end $$;

alter table public.audit_log enable row level security;
revoke all on public.audit_log from public, anon, authenticated;
grant select on public.audit_log to authenticated;
grant select on public.audit_log to service_role;
create policy "managers read" on public.audit_log for select to authenticated using ((select private.is_manager()));

create policy "read" on public.employees for select to authenticated
  using ((select private.is_manager()) or (select private.my_role()) = 'supervisor' or id = (select private.my_employee_id()));
create policy "change" on public.employees for update to authenticated
  using ((select private.is_manager()) or id = (select private.my_employee_id()))
  with check ((select private.is_manager()) or id = (select private.my_employee_id()));

create policy "read" on public.employee_pay for select to authenticated
  using ((select private.is_manager()) or id = (select private.my_employee_id()));

create policy "read" on public.clients for select to authenticated
  using ((select private.is_manager()) or id in (select private.my_client_ids()));

create policy "read" on public.sites for select to authenticated
  using ((select private.is_manager()) or id in (select private.my_site_ids()));

create policy "read" on public.shifts for select to authenticated
  using ((select private.is_manager()) or id in (select private.my_shift_ids()));
create policy "change" on public.shifts for update to authenticated
  using ((select private.is_manager()) or "siteId" in (select private.my_supervised_site_ids()))
  with check ((select private.is_manager()) or "siteId" in (select private.my_supervised_site_ids()));

create policy "read" on public.jobs for select to authenticated
  using ((select private.is_manager()) or "assignedTo" = (select private.my_employee_id())
         or "siteId" in (select private.my_supervised_site_ids()));
create policy "add" on public.jobs for insert to authenticated
  with check ((select private.is_manager()) or "assignedTo" = (select private.my_employee_id())
              or "siteId" in (select private.my_supervised_site_ids()));
create policy "change" on public.jobs for update to authenticated
  using ((select private.is_manager()) or "assignedTo" = (select private.my_employee_id())
         or "siteId" in (select private.my_supervised_site_ids()))
  with check ((select private.is_manager()) or "assignedTo" = (select private.my_employee_id())
              or "siteId" in (select private.my_supervised_site_ids()));

create policy "read" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_manager()));
create policy "managers add" on public.profiles for insert to authenticated with check ((select private.is_manager()));
-- Managers cannot change or remove their own access, so they cannot lock themselves out by accident.
create policy "managers change others" on public.profiles for update to authenticated
  using ((select private.is_manager()) and id <> (select auth.uid()))
  with check ((select private.is_manager()) and id <> (select auth.uid()));
create policy "managers delete others" on public.profiles for delete to authenticated
  using ((select private.is_manager()) and id <> (select auth.uid()));

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_role(), private.is_manager(), private.my_employee_id(), private.my_supervised_site_ids(),
  private.my_shift_ids(), private.my_site_ids(), private.my_client_ids(), private.my_job_ids(), private.today() to authenticated, service_role;

-- ───────────────────────── Files ─────────────────────────
-- Private bucket: files open only through short-lived signed links. 10 MB limit, listed types only.
-- Paths: jobs/<job id>/...   employees/<employee id>/...   invoices/<employee id>/...

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uploads', 'uploads', false, 10485760, array[
  'image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf','application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);

create policy "uploads read" on storage.objects for select to authenticated
  using (bucket_id = 'uploads' and ((select private.is_manager()) or
    ((storage.foldername(name))[1] = 'jobs' and (storage.foldername(name))[2] in (select private.my_job_ids()))));
create policy "uploads add" on storage.objects for insert to authenticated
  with check (bucket_id = 'uploads' and ((select private.is_manager()) or
    ((storage.foldername(name))[1] = 'jobs' and (storage.foldername(name))[2] in (select private.my_job_ids()))));
create policy "uploads delete" on storage.objects for delete to authenticated
  using (bucket_id = 'uploads' and (select private.is_manager()));
-- There is no update rule on purpose: existing files cannot be overwritten.

-- ───────────────────────── Live updates ─────────────────────────
-- Supabase applies the read rules above before sending added or changed rows to each user.

alter publication supabase_realtime add table
  public.employees, public.clients, public.sites, public.shifts, public.jobs, public.empinvoices;
