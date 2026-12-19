-- Aquakids: Grundschema für Supabase. Im SQL-Editor des Projekts ausführen.

create extension if not exists pgcrypto;

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  phone text,
  is_admin boolean not null default false
);

create table if not exists locations (
  id uuid primary key default gen_random_uuid(),
  name text not null
);

-- Adresse nur für Admin lesbar. Kunden bekommen sie über slot_address(), nur bei Buchung am Standort.
create table if not exists location_addresses (
  location_id uuid primary key references locations(id) on delete cascade,
  address text not null
);

-- Ferien und Feiertage (orange markiert, beim Verschieben übersprungen).
create table if not exists closures (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('feiertag', 'ferien')),
  name text,
  from_date date not null,
  to_date date not null,
  check (to_date >= from_date)
);

-- 10er-Karte eines Kunden. starts_on = Start des 12-Wochen-Fensters.
create table if not exists cards (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  starts_on date not null,
  lessons_total int not null default 10,
  created_at timestamptz not null default now()
);

-- Slots, von dir angelegt.
-- kind 'regulaer': normaler Termin. kind 'gruen': für alle Kunden buchbar (Kennenlern, 30 Min).
-- Jede Absage macht den Slot wieder 'gruen'.
create table if not exists slots (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location_id uuid references locations(id),
  kind text not null default 'regulaer' check (kind in ('regulaer', 'gruen')),
  check (ends_at > starts_at)
);

create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references slots(id) on delete cascade,
  card_id uuid not null references cards(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  sick boolean not null default false,
  late boolean not null default false   -- Absage unter 24h vorher
);
create unique index if not exists one_active_booking_per_slot
  on bookings(slot_id) where cancelled_at is null;

-- Kennenlernstunden (30 Min) innerhalb eines grünen Slots.
create table if not exists trial_bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references slots(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete cascade,
  starts_at timestamptz not null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz
);
create unique index if not exists one_active_trial_per_start
  on trial_bookings(slot_id, starts_at) where cancelled_at is null;

-- Kunden-Wünsche: Benachrichtigung an bestimmten Tagen oder Anfrage für einen Tag.
create table if not exists notify_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('benachrichtigen', 'anfrage')),
  created_at timestamptz not null default now(),
  unique (customer_id, day, kind)
);

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from profiles p where p.id = auth.uid()), false)
$$;

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name, phone)
  values (new.id, new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'phone');
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Row Level Security
alter table profiles enable row level security;
alter table locations enable row level security;
alter table location_addresses enable row level security;
alter table closures enable row level security;
alter table cards enable row level security;
alter table slots enable row level security;
alter table bookings enable row level security;
alter table trial_bookings enable row level security;
alter table notify_requests enable row level security;

create policy "own profile" on profiles for select using (id = auth.uid());
create policy "locations readable" on locations for select to authenticated using (true);
create policy "closures readable" on closures for select to authenticated using (true);
create policy "own cards" on cards for select using (customer_id = auth.uid());
create policy "own bookings" on bookings for select using (customer_id = auth.uid());
create policy "slots readable" on slots for select to authenticated using (true);
create policy "own trials" on trial_bookings for select using (customer_id = auth.uid());
create policy "own notify" on notify_requests for select using (customer_id = auth.uid());
create policy "own notify insert" on notify_requests for insert with check (customer_id = auth.uid());
create policy "own notify delete" on notify_requests for delete using (customer_id = auth.uid());

create policy "admin manages locations" on locations for all using (is_admin()) with check (is_admin());
create policy "admin manages addresses" on location_addresses for all using (is_admin()) with check (is_admin());
create policy "admin manages closures" on closures for all using (is_admin()) with check (is_admin());
create policy "admin manages slots" on slots for all using (is_admin()) with check (is_admin());
create policy "admin manages cards" on cards for all using (is_admin()) with check (is_admin());
create policy "admin reads bookings" on bookings for select using (is_admin());
create policy "admin reads trials" on trial_bookings for select using (is_admin());
create policy "admin reads notify" on notify_requests for select using (is_admin());

-- Übersicht für Kunden: Zeit, Ort, Art, Belegung. Keine Namen anderer Kunden, keine Adresse.
create or replace view slot_overview as
select s.id, s.starts_at, s.ends_at, s.kind, l.name as location_name,
  exists (select 1 from bookings b where b.slot_id = s.id and b.cancelled_at is null) as is_booked,
  greatest(0, floor(extract(epoch from (s.ends_at - s.starts_at)) / 1800))::int as trial_capacity,
  (select count(*) from trial_bookings t where t.slot_id = s.id and t.cancelled_at is null)::int as trials_taken
from slots s
left join locations l on l.id = s.location_id;
grant select on slot_overview to authenticated;

-- Adresse nur bei aktiver Buchung am selben Standort.
create or replace function slot_address(p_slot uuid) returns text
language sql stable security definer set search_path = public as $$
  select la.address
  from slots s
  join location_addresses la on la.location_id = s.location_id
  where s.id = p_slot
    and exists (
      select 1 from bookings b join slots bs on bs.id = b.slot_id
      where b.customer_id = auth.uid()
        and b.cancelled_at is null
        and bs.location_id = s.location_id
    )
$$;
grant execute on function slot_address(uuid) to authenticated;

-- Regulär buchen (Karteninhaber).
create or replace function book_slot(p_slot uuid, p_card uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s slots;
  new_id uuid;
begin
  if not exists (select 1 from cards where id = p_card and customer_id = auth.uid()) then
    raise exception 'Karte nicht gefunden';
  end if;
  select * into s from slots where id = p_slot;
  if not found then raise exception 'Slot nicht gefunden'; end if;
  if s.starts_at <= now() then raise exception 'Slot liegt in der Vergangenheit'; end if;
  insert into bookings (slot_id, card_id, customer_id)
    values (p_slot, p_card, auth.uid()) returning id into new_id;
  return new_id;
exception when unique_violation then
  raise exception 'Slot ist schon belegt';
end $$;

-- Kennenlernstunde (30 Min) in einem grünen Slot. p_starts muss auf dem 30-Min-Raster des Slots liegen.
create or replace function book_trial(p_slot uuid, p_starts timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s slots;
  new_id uuid;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  select * into s from slots where id = p_slot;
  if not found or s.kind <> 'gruen' then raise exception 'Slot ist nicht für Kennenlernstunden freigeschaltet'; end if;
  if p_starts <= now() then raise exception 'Termin liegt in der Vergangenheit'; end if;
  if p_starts < s.starts_at or p_starts + interval '30 minutes' > s.ends_at then
    raise exception 'Termin liegt außerhalb des Slots';
  end if;
  if mod(extract(epoch from (p_starts - s.starts_at))::bigint, 1800) <> 0 then
    raise exception 'Termin liegt nicht im 30-Minuten-Raster';
  end if;
  insert into trial_bookings (slot_id, customer_id, starts_at)
    values (p_slot, auth.uid(), p_starts) returning id into new_id;
  return new_id;
exception when unique_violation then
  raise exception 'Dieser Termin ist schon belegt';
end $$;

-- Absage: maximal 2 pro Karte. Unter 24h vorher: late = true.
-- Danach wird der Slot grün und für alle Kunden sichtbar.
-- Noch nicht im SQL: Verschieben der Restkarte und das Anhängen ganz hinten.
create or replace function cancel_booking(p_booking uuid, p_sick boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare
  b bookings;
  s slots;
  used int;
  is_late boolean;
begin
  select * into b from bookings where id = p_booking;
  if not found or b.customer_id <> auth.uid() then raise exception 'Nicht erlaubt'; end if;
  if b.cancelled_at is not null then raise exception 'Schon abgesagt'; end if;

  select * into s from slots where id = b.slot_id;
  is_late := s.starts_at - now() < interval '24 hours';

  select count(*) into used
    from bookings where card_id = b.card_id and cancelled_at is not null;
  if used >= 2 then
    raise exception 'Keine Absagen mehr auf dieser Karte';
  end if;

  update bookings set cancelled_at = now(), sick = p_sick, late = is_late where id = p_booking;
  update slots set kind = 'gruen' where id = b.slot_id;
  return case when is_late then 'spaet' else 'frei' end;
end $$;

grant execute on function book_slot(uuid, uuid) to authenticated;
grant execute on function book_trial(uuid, timestamptz) to authenticated;
grant execute on function cancel_booking(uuid, boolean) to authenticated;
