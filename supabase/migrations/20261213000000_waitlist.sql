-- Waitlist for the landing page (before launch). Anyone may join through
-- join_waitlist(); nobody can read the list through the API: the rows are
-- private and only aggregate counts are public (waitlist_stats).

create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  name text not null check (char_length(name) between 2 and 60),
  contact text not null check (char_length(contact) between 5 and 120),
  city text not null check (city in ('riyadh', 'jeddah', 'makkah', 'madinah', 'dammam', 'khobar', 'other')),
  gender text not null check (gender in ('f', 'm')),
  kind text not null default 'member' check (kind in ('member', 'venue')),
  hobbies text[] not null default '{}' check (cardinality(hobbies) <= 30),
  referred_by uuid references public.waitlist (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index waitlist_contact_key on public.waitlist (lower(contact));

alter table public.waitlist enable row level security;
-- No policies: the API roles cannot select, insert, update or delete rows.
revoke all on public.waitlist from anon, authenticated;

-- Join (or re-join) the waitlist. Returns the person's place in line and their
-- referral code. Re-joining with the same contact changes nothing (so nobody can
-- overwrite someone else's details) and returns the original place.
create function public.join_waitlist(p_name text, p_contact text, p_city text, p_gender text,
  p_hobbies text[], p_ref uuid default null, p_kind text default 'member')
returns table (place bigint, code uuid)
language plpgsql security definer
set search_path = ''
as $$
declare
  rid uuid;
  n bigint;
  c text := lower(trim(p_contact));
begin
  if c !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and regexp_replace(c, '[\s\-+]', '', 'g') !~ '^(00966|966|0)?5[0-9]{8}$' then
    raise exception 'invalid contact';
  end if;
  insert into public.waitlist (name, contact, city, gender, kind, hobbies, referred_by)
  values (trim(p_name), c, p_city, p_gender, coalesce(p_kind, 'member'),
    array(select distinct h from unnest(coalesce(p_hobbies, '{}')) h where char_length(h) between 1 and 40),
    (select w.id from public.waitlist w where w.id = p_ref))
  on conflict (lower(contact)) do update
    set contact = public.waitlist.contact -- keeps the row unchanged; returns it
  returning id, seq into rid, n;
  return query select (select count(*) from public.waitlist w where w.seq <= n), rid;
end;
$$;

-- Public counts for the landing page: total and per hobby. No personal data.
create function public.waitlist_stats()
returns json
language sql security definer stable
set search_path = ''
as $$
  select json_build_object(
    'total', (select count(*) from public.waitlist),
    'hobbies', coalesce((select json_object_agg(h, n) from (
      select h, count(*) n from public.waitlist, unnest(hobbies) h group by h) s), '{}'::json));
$$;

revoke execute on function public.join_waitlist(text, text, text, text, text[], uuid, text) from public;
revoke execute on function public.waitlist_stats() from public;
grant execute on function public.join_waitlist(text, text, text, text, text[], uuid, text) to anon, authenticated;
grant execute on function public.waitlist_stats() to anon, authenticated;
