-- Keeps the hours, rates and totals of a month as they were when it was approved,
-- so later changes to a shift or pay rate cannot alter a paid month.
alter table public.empinvoices
  add column snapshot jsonb check (snapshot is null or jsonb_typeof(snapshot) = 'object');
