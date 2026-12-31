# CleanCrop database setup

Use two separate Supabase projects with the same setup file:

| Project | Purpose | Data |
|---|---|---|
| `cleancrop-staging` | Try changes and test | Made-up data only |
| `cleancrop-production` | The live app | Real data |

Finish and test staging first. Never copy real staff or client details into staging.

The app on the `connect-staging-database` branch uses `cleancrop-staging`. The code on `master` does not work with this database. Before going live, change `SUPABASE_URL` and `SUPABASE_KEY` at the top of `app.js` to the production project.

## 1. Create the project

In Supabase, choose **New project**:

- **Compute size:** Micro
- **Database password:** generate one and keep it in a password manager. Use a different one for each project.
- **Region:** Oceania (Sydney)
- **Enable Data API:** on
- **Grant API access to new tables automatically:** off
- **Enable RLS on new tables automatically:** on

## 2. Run the setup file

Open the **SQL Editor**, paste all of [`migrations/20261230000000_initial_setup.sql`](migrations/20261230000000_initial_setup.sql) and run it once. It is only for a new, empty project.

Then run each later file in `migrations/`, in date order.

## 3. Check the security rules

Paste all of [`tests/access_rules.sql`](tests/access_rules.sql) into the SQL Editor and run it. Every row should say `PASS`. If any row says `FAIL`, or the script stops with an error, do not add real data.

The test records are undone automatically. Run it on staging, and on production only before real data goes in.

## 4. Turn off public sign-up

In the **Authentication** settings, turn off **Allow new users to sign up**. Managers create the accounts.

## 5. Create the first manager

Add the person under **Authentication > Users**. Then run this in the SQL Editor with their email address:

```sql
insert into public.profiles (id, role)
select id, 'manager' from auth.users where email = 'manager@example.com';
```

It should report one row added. No rows means the email address did not match.

For a worker or supervisor, add their employee record first, then link their account to it. Use `supervisor` instead of `field` for supervisors:

```sql
insert into public.profiles (id, role, "employeeId")
select u.id, 'field', e.id
from auth.users u, public.employees e
where u.email = 'worker@example.com' and e.id = 'EMPLOYEE_ID';
```

To remove someone's access, set `active` to `false` on their `profiles` row. Do not delete their employee record, because past pay depends on it.

## Who can do what

| | Manager | Supervisor | Worker |
|---|---|---|---|
| Sites, shifts and jobs | All | Sites they supervise | Their own |
| Change the assigned worker | Yes | At their sites | No |
| Record job hours | Today and any past date | Today and yesterday | Today and yesterday |
| Change job notes and photos | Any date | Yesterday onwards | Yesterday onwards |
| Staff names and phone numbers | All | All | Their own |
| Pay rates | All | Their own | Their own |
| Bank, passport and licence details | Yes | No | No |
| Prices, budgets, client contacts and invoices | Yes | No | No |
| Change log | Read only | No | No |

People who are not signed in, or have no active profile, can see nothing.

## Later changes

Do not edit the setup file once it has been used. Add a new, later-dated file in `migrations/`, run it on staging, repeat step 3, then run it on production.

Only the publishable key belongs in the app. Never put a secret or `service_role` key in this repository.

When the database address changes, change it in both `app.js` and the security line at the top of `cleancrop-app.html`.
