-- HomeTeam4u private dashboard: run once in Supabase -> SQL Editor -> New query -> Run.
-- Safe to run again.

-- Key-value table holding the uploaded reports and sign-in attempt counters.
create table if not exists public.ht4u_kv (
  key        text primary key,
  value      text not null,
  expires_at timestamptz
);

-- Row Level Security on with no policies: Supabase's public (anon) key and
-- signed-in Supabase users can't read or write this table. Only the server key
-- used by the Vercel functions can.
alter table public.ht4u_kv enable row level security;
revoke all on table public.ht4u_kv from anon, authenticated;
grant all on table public.ht4u_kv to service_role;

-- Counts sign-in attempts per visitor; the count resets ttl_seconds after the first one.
create or replace function public.ht4u_hit(k text, ttl_seconds int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  delete from public.ht4u_kv where key = k and expires_at < now();
  insert into public.ht4u_kv as t (key, value, expires_at)
  values (k, '1', now() + make_interval(secs => ttl_seconds))
  on conflict (key) do update set value = (t.value::int + 1)::text
  returning value::int into n;
  return n;
end;
$$;

revoke all on function public.ht4u_hit(text, int) from public, anon, authenticated;
grant execute on function public.ht4u_hit(text, int) to service_role;
