-- Checks the security rules as each kind of user. Safe to run: all test records are undone at the end.
-- Run it in the Supabase SQL Editor (staging) after the setup file. Every row should say PASS.

create or replace function pg_temp.run_access_tests()
returns table (result text, who text, test text, expected text, got text)
language plpgsql as
$fn$
declare
  c record; n bigint; outcome text; out_rows jsonb := '[]'; r jsonb; q text;
  today date := (now() at time zone 'Australia/Melbourne')::date;
  users jsonb := '{"manager":"00000000-0000-4000-8000-000000000001","supervisor":"00000000-0000-4000-8000-000000000002",
    "worker":"00000000-0000-4000-8000-000000000003","other worker":"00000000-0000-4000-8000-000000000004",
    "no profile":"00000000-0000-4000-8000-000000000005","switched off":"00000000-0000-4000-8000-000000000006"}';
begin
  begin
    insert into auth.users (id, email)
      select value::uuid, 'zt-' || replace(key, ' ', '-') || '@example.test' from jsonb_each_text(users);
    insert into public.employees (id, name, status) values ('zt-sup','Test Supervisor','active'),('zt-w1','Test Worker','active'),
      ('zt-w2','Test Other','active'),('zt-off','Test Off','active'),('zt-gone','Test Gone','inactive');
    insert into public.profiles (id, role, "employeeId", active) values
      ((users->>'manager')::uuid,'manager',null,true), ((users->>'supervisor')::uuid,'supervisor','zt-sup',true),
      ((users->>'worker')::uuid,'field','zt-w1',true), ((users->>'other worker')::uuid,'field','zt-w2',true),
      ((users->>'switched off')::uuid,'manager','zt-off',false);
    insert into public.clients (id, name) values ('zt-c1','Test Client A'),('zt-c2','Test Client B');
    insert into public.sites (id, "clientId", name, address, supervisor) values
      ('zt-s1','zt-c1','Test Site A','1 Test St','zt-sup'),('zt-s2','zt-c2','Test Site B','2 Test St',null);
    insert into public.shifts (id, "siteId", name, days, "startTime", "endTime", "assignedTo") values
      ('zt-sh1','zt-s1','A shift','{0,1,2,3,4,5,6}','06:00','09:00','zt-w1'),
      ('zt-sh2','zt-s2','B shift','{0,1,2,3,4,5,6}','22:00','02:00','zt-w2');
    insert into public.jobs (id, "shiftId", "siteId", date, "assignedTo") values
      ('zt-j1','zt-sh1','zt-s1',today,'zt-w1'),('zt-j2','zt-sh2','zt-s2',today,'zt-w2'),
      ('zt-j3','zt-sh1','zt-s1',today + 3,'zt-w1');
    insert into public.jobs (id, "shiftId", "siteId", date, "assignedTo", status) values
      ('zt-j4','zt-sh1','zt-s1',today - 1,'zt-w1','completed'),('zt-j5','zt-sh1','zt-s1',today - 20,'zt-w1','completed');
    insert into public.empinvoices (id, "empId", month, status) values ('zt-i1','zt-w1','2026-01','paid');
    insert into storage.objects (bucket_id, name) values ('uploads','jobs/zt-j1/photos/a.jpg'),
      ('uploads','jobs/zt-j2/photos/b.jpg'),('uploads','employees/zt-w1/passport/p.pdf');

    -- expected: "rows N" = that many rows read or changed; "blocked" = refused by security; "invalid" = refused as bad data
    for c in select * from (values
      -- Not signed in, no profile, or switched off: nothing at all
      ('anon','read employees','select 1 from public.employees','blocked'),
      ('anon','read bank details','select 1 from public.employee_private','blocked'),
      ('anon','add a client','insert into public.clients (name) values (''x'')','blocked'),
      ('anon','read files','select 1 from storage.objects where bucket_id = ''uploads''','rows 0'),
      ('no profile','read employees','select 1 from public.employees','rows 0'),
      ('no profile','read jobs','select 1 from public.jobs','rows 0'),
      ('no profile','make themselves manager','insert into public.profiles (id, role) values (auth.uid(), ''manager'')','blocked'),
      ('switched off','read clients','select 1 from public.clients','rows 0'),
      ('switched off','switch themselves on','update public.profiles set active = true where id = auth.uid()','rows 0'),
      -- Worker: own work only
      ('worker','see only themselves','select 1 from public.employees','rows 1'),
      ('worker','see own pay rate','select 1 from public.employee_pay','rows 1'),
      ('worker','read bank and passport details','select 1 from public.employee_private','rows 0'),
      ('worker','raise own pay','update public.employee_pay set "payRate" = 999','rows 0'),
      ('worker','see only own shift','select 1 from public.shifts where id like ''zt-%''','rows 1'),
      ('worker','see only own jobs','select 1 from public.jobs where id like ''zt-%''','rows 4'),
      ('worker','see only the site they work at','select 1 from public.sites where id like ''zt-%''','rows 1'),
      ('worker','see that site''s client name','select 1 from public.clients where id like ''zt-%''','rows 1'),
      ('worker','read client contacts','select 1 from public.client_private','rows 0'),
      ('worker','read site prices','select 1 from public.site_private','rows 0'),
      ('worker','read shift prices','select 1 from public.shift_private','rows 0'),
      ('worker','read invoices','select 1 from public.empinvoices','rows 0'),
      ('worker','read the change log','select 1 from public.audit_log','rows 0'),
      ('worker','start own job today','update public.jobs set status = ''in_progress'', "clockIn" = ''06:00'' where id = ''zt-j1''','rows 1'),
      ('worker','complete own job today','update public.jobs set status = ''completed'' where id = ''zt-j1''','rows 1'),
      ('worker','complete a future job','update public.jobs set status = ''completed'' where id = ''zt-j3''','invalid'),
      ('worker','clock in to a future job','update public.jobs set "clockIn" = ''06:00'' where id = ''zt-j3''','invalid'),
      ('worker','reopen a completed job','update public.jobs set status = ''scheduled'' where id = ''zt-j4''','blocked'),
      ('worker','change another worker''s job','update public.jobs set notes = ''x'' where id = ''zt-j2''','rows 0'),
      ('worker','correct hours from yesterday','update public.jobs set "clockOut" = ''09:30'' where id = ''zt-j4''','rows 1'),
      ('worker','change hours on an old job','update public.jobs set "clockOut" = ''23:00'' where id = ''zt-j5''','blocked'),
      ('worker','add a completed job in the past','insert into public.jobs ("shiftId","siteId",date,status) values (''zt-sh1'',''zt-s1'',:today - 60,''completed'')','blocked'),
      ('worker','give away own job','update public.jobs set "assignedTo" = ''zt-w2'' where id = ''zt-j1''','blocked'),
      ('worker','change a job date','update public.jobs set date = date - 1 where id = ''zt-j3''','blocked'),
      ('worker','rate their own work','update public.jobs set feedback = ''{"rating":5}'' where id = ''zt-j4''','blocked'),
      ('worker','delete own job','delete from public.jobs where id = ''zt-j1''','rows 0'),
      ('worker','add a job for own shift','insert into public.jobs ("shiftId","siteId",date) values (''zt-sh1'',''zt-s1'',:today + 1)','rows 1'),
      ('worker','add a job for someone else''s shift','insert into public.jobs ("shiftId","siteId",date,"assignedTo") values (''zt-sh2'',''zt-s2'',:today + 1,''zt-w1'')','blocked'),
      ('worker','create a shift','insert into public.shifts ("siteId",name,days,"startTime","endTime") values (''zt-s1'',''x'',''{1}'',''06:00'',''07:00'')','blocked'),
      ('worker','change own shift','update public.shifts set name = ''x'' where id = ''zt-sh1''','rows 0'),
      ('worker','report themselves sick','update public.employees set status = ''sick'' where id = ''zt-w1''','rows 1'),
      ('worker','report someone else sick','update public.employees set status = ''sick'' where id = ''zt-w2''','rows 0'),
      ('worker','change own name','update public.employees set name = ''x'' where id = ''zt-w1''','blocked'),
      ('worker','become a manager','update public.profiles set role = ''manager''','rows 0'),
      ('worker','see only files from own jobs','select 1 from storage.objects where bucket_id = ''uploads'' and name like ''%zt-%''','rows 1'),
      ('worker','add a photo to own job','insert into storage.objects (bucket_id, name) values (''uploads'',''jobs/zt-j1/photos/n.jpg'')','rows 1'),
      ('worker','add a file to another job','insert into storage.objects (bucket_id, name) values (''uploads'',''jobs/zt-j2/photos/n.jpg'')','blocked'),
      ('worker','add a passport file','insert into storage.objects (bucket_id, name) values (''uploads'',''employees/zt-w1/passport/n.pdf'')','blocked'),
      ('worker','overwrite a file','update storage.objects set name = ''jobs/zt-j1/photos/z.jpg'' where name = ''jobs/zt-j1/photos/a.jpg''','rows 0'),
      -- Supervisor: supervised sites, no prices
      ('supervisor','see only supervised sites','select 1 from public.sites where id like ''zt-%''','rows 1'),
      ('supervisor','see only jobs at supervised sites','select 1 from public.jobs where id like ''zt-%''','rows 4'),
      ('supervisor','see the staff list','select 1 from public.employees where id like ''zt-%''','rows 5'),
      ('supervisor','read other people''s pay','select 1 from public.employee_pay where id <> ''zt-sup''','rows 0'),
      ('supervisor','read bank and passport details','select 1 from public.employee_private','rows 0'),
      ('supervisor','read shift prices','select 1 from public.shift_private','rows 0'),
      ('supervisor','read site budgets','select 1 from public.site_private','rows 0'),
      ('supervisor','reassign a shift at own site','update public.shifts set "assignedTo" = ''zt-w2'' where id = ''zt-sh1''','rows 1'),
      ('supervisor','reassign to an inactive worker','update public.shifts set "assignedTo" = ''zt-gone'' where id = ''zt-sh1''','invalid'),
      ('supervisor','change shift times','update public.shifts set "endTime" = ''12:00'' where id = ''zt-sh1''','blocked'),
      ('supervisor','reassign a shift at another site','update public.shifts set "assignedTo" = ''zt-w1'' where id = ''zt-sh2''','rows 0'),
      ('supervisor','delete a shift','delete from public.shifts where id = ''zt-sh1''','rows 0'),
      ('supervisor','report another person sick','update public.employees set status = ''sick'' where id = ''zt-w1''','rows 0'),
      ('supervisor','read passport files','select 1 from storage.objects where name like ''employees/zt-%''','rows 0'),
      ('supervisor','change hours on an old job','update public.jobs set "clockOut" = ''23:00'' where id = ''zt-j5''','blocked'),
      -- Supabase server functions (service role), used later for things like invitations
      ('server','update an employee','update public.employees set phone = ''1'' where id = ''zt-w1''','rows 1'),
      ('server','update a shift','update public.shifts set name = ''y'' where id = ''zt-sh1''','rows 1'),
      -- Manager: everything, within data rules
      ('manager','correct hours on an old job','update public.jobs set "clockOut" = ''10:00'' where id = ''zt-j5''','rows 1'),
      ('manager','see all staff','select 1 from public.employees where id like ''zt-%''','rows 5'),
      ('manager','see bank details','select 1 from public.employee_private where id like ''zt-%''','rows 5'),
      ('manager','change a pay rate','update public.employee_pay set "payRate" = 35.5 where id = ''zt-w1''','rows 1'),
      ('manager','see the change log','select 1 from public.audit_log where "rowId" = ''zt-i1''','rows 1'),
      ('manager','edit the change log','delete from public.audit_log','blocked'),
      ('manager','give someone a role','update public.profiles set role = ''supervisor'' where "employeeId" = ''zt-w1''','rows 1'),
      ('manager','remove own access by accident','update public.profiles set active = false where id = auth.uid()','rows 0'),
      ('manager','read passport files','select 1 from storage.objects where name like ''employees/zt-%''','rows 1'),
      ('manager','delete a client that has sites','delete from public.clients where id = ''zt-c1''','invalid'),
      ('manager','delete an employee with jobs','delete from public.employees where id = ''zt-w1''','invalid'),
      ('manager','delete a shift with completed work','delete from public.shifts where id = ''zt-sh1''','invalid'),
      ('manager','add a second job for the same shift and day','insert into public.jobs ("shiftId","siteId",date) values (''zt-sh1'',''zt-s1'',:today)','invalid'),
      ('manager','add a second invoice for the same month','insert into public.empinvoices ("empId",month) values (''zt-w1'',''2026-01'')','invalid'),
      ('manager','save a negative rate','update public.shift_private set "chargeRate" = -50 where id = ''zt-sh1''','invalid'),
      ('manager','save a shift with no days','update public.shifts set days = ''{}'' where id = ''zt-sh1''','invalid'),
      ('manager','save code in a colour','update public.employees set color = ''red"><img>'' where id = ''zt-w1''','invalid'),
      ('manager','save code in an id','insert into public.clients (id, name) values (''x'''');alert(1)'',''x'')','invalid')
    ) as t(who, test, sql, expected) loop
      begin
        q := replace(c.sql, ':today', quote_literal(today) || '::date');
        perform set_config('request.jwt.claims', case when c.who in ('anon','server') then '' else json_build_object('sub', users->>c.who, 'role', 'authenticated')::text end, true);
        perform set_config('role', case c.who when 'anon' then 'anon' when 'server' then 'service_role' else 'authenticated' end, true);
        execute q;
        get diagnostics n = row_count;
        outcome := 'rows ' || n;
        raise exception 'undo' using errcode = 'ZT001';
      exception
        when sqlstate 'ZT001' then null;
        when insufficient_privilege then outcome := 'blocked';
        when integrity_constraint_violation then outcome := 'invalid';
        when others then outcome := 'error ' || sqlstate || ': ' || sqlerrm;
      end;
      out_rows := out_rows || jsonb_build_object('result', case when outcome = c.expected then 'PASS' else 'FAIL' end,
        'who', c.who, 'test', c.test, 'expected', c.expected, 'got', outcome);
    end loop;

    -- Behaviour across records
    perform set_config('request.jwt.claims', json_build_object('sub', users->>'supervisor')::text, true);
    perform set_config('role', 'authenticated', true);
    update public.shifts set "assignedTo" = 'zt-w2' where id = 'zt-sh1';
    perform set_config('role', 'none', true);
    select string_agg(j.id || '=' || j."assignedTo", ' ' order by j.id) into outcome from public.jobs j where j."shiftId" = 'zt-sh1';
    out_rows := out_rows || jsonb_build_object('result', case when outcome = 'zt-j1=zt-w2 zt-j3=zt-w2 zt-j4=zt-w1 zt-j5=zt-w1' then 'PASS' else 'FAIL' end,
      'who', 'supervisor', 'test', 'reassigning moves unstarted jobs and keeps completed ones', 'expected', 'zt-j1=zt-w2 zt-j3=zt-w2 zt-j4=zt-w1 zt-j5=zt-w1', 'got', outcome);

    -- Whole-database checks
    select count(*) into n from pg_class t where t.relnamespace = 'public'::regnamespace and t.relkind in ('r','p') and not t.relrowsecurity;
    out_rows := out_rows || jsonb_build_object('result', case when n = 0 then 'PASS' else 'FAIL' end, 'who', 'setup',
      'test', 'every table has security rules switched on', 'expected', '0 without', 'got', n || ' without');
    select count(*) into n from pg_class t where t.relnamespace = 'public'::regnamespace and t.relkind in ('r','p','v','m')
      and has_table_privilege('anon', t.oid, 'select,insert,update,delete');
    out_rows := out_rows || jsonb_build_object('result', case when n = 0 then 'PASS' else 'FAIL' end, 'who', 'setup',
      'test', 'no table is open to visitors who are not signed in', 'expected', '0 open', 'got', n || ' open');
    select count(*) into n from storage.buckets where id = 'uploads' and not public and file_size_limit = 10485760;
    out_rows := out_rows || jsonb_build_object('result', case when n = 1 then 'PASS' else 'FAIL' end, 'who', 'setup',
      'test', 'uploads are private with a size limit', 'expected', '1', 'got', n::text);

    raise exception 'undo everything' using errcode = 'ZT002';
  exception when sqlstate 'ZT002' then null;
  end;
  return query select x->>'result', x->>'who', x->>'test', x->>'expected', x->>'got'
    from jsonb_array_elements(out_rows) with ordinality as e(x, o) order by x->>'result', o;
end
$fn$;

select * from pg_temp.run_access_tests();
