-- Employee Date of Joining (applied live). Used for work anniversaries.
alter table public.employees add column if not exists joining_date date;
notify pgrst, 'reload schema';
