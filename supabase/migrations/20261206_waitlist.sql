-- The owner must review and manually apply this migration in the Supabase SQL Editor.
-- Only the service role or an authorized dashboard user can read the waitlist.
create table if not exists public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  idea text,
  created_at timestamptz not null default now(),
  constraint waitlist_email_check check (
    char_length(email) between 3 and 254 and position('@' in email) > 0
  ),
  constraint waitlist_idea_check check (idea is null or char_length(idea) <= 500)
);

create unique index if not exists waitlist_email_lower_key
  on public.waitlist (lower(email));

alter table public.waitlist enable row level security;
revoke all on table public.waitlist from anon, authenticated;
grant insert on table public.waitlist to anon;

drop policy if exists "anon can join waitlist" on public.waitlist;
create policy "anon can join waitlist"
  on public.waitlist for insert to anon
  with check (true);
