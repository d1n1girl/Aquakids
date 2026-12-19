-- Aquakids: Grundschema für Supabase. Im SQL-Editor des Projekts ausführen.

create extension if not exists pgcrypto;

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  is_admin boolean not null default false
);

-- 10er-Karte eines Kunden. starts_on = Start des 12-Wochen-Fensters.
create table if not exists cards (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  starts_on date not null,
  lessons_total int not null default 10,
  created_at timestamptz not null default now()
);

-- Freie Zeitslots, von dir angelegt.
create table if not exists slots (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null unique,
  ends_at timestamptz not null,
  check (ends_at > starts_at)
);

create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references slots(id) on delete cascade,
  card_id uuid not null references cards(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  sick boolean not null default false
);

-- Ein Slot kann nur einmal aktiv belegt sein.
create unique index if not exists one_active_booking_per_slot
  on bookings(slot_id) where cancelled_at is null;

-- Admin-Erkennung
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from profiles p where p.id = auth.uid()), false)
$$;

-- Profil automatisch bei Registrierung anlegen
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id) values (new.id);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Row Level Security
alter table profiles enable row level security;
alter table cards enable row level security;
alter table slots enable row level security;
alter table bookings enable row level security;

create policy "own profile" on profiles for select using (id = auth.uid());
create policy "own cards" on cards for select using (customer_id = auth.uid());
create policy "own bookings" on bookings for select using (customer_id = auth.uid());
create policy "slots readable" on slots for select to authenticated using (true);
create policy "admin manages slots" on slots for all using (is_admin()) with check (is_admin());
create policy "admin manages cards" on cards for all using (is_admin()) with check (is_admin());
create policy "admin reads bookings" on bookings for select using (is_admin());

-- Übersicht für Kunden: nur Zeit und ob belegt, keine Namen anderer Kunden.
create or replace view slot_overview as
select s.id, s.starts_at, s.ends_at,
  exists (select 1 from bookings b where b.slot_id = s.id and b.cancelled_at is null) as is_booked
from slots s;
grant select on slot_overview to authenticated;

-- Buchen: prüft Karte, Vergangenheit und Belegung (unique index).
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

-- Absagen: 24h-Frist, 2 reguläre + 2 Krankheits-Bonus pro Karte.
-- Verschieben der restlichen Stunden ist noch nicht drin.
create or replace function cancel_booking(p_booking uuid, p_sick boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare
  b bookings;
  s slots;
  normal_used int;
  sick_used int;
begin
  select * into b from bookings where id = p_booking;
  if not found or b.customer_id <> auth.uid() then raise exception 'Nicht erlaubt'; end if;
  if b.cancelled_at is not null then raise exception 'Schon abgesagt'; end if;

  select * into s from slots where id = b.slot_id;
  if s.starts_at - now() < interval '24 hours' then
    raise exception 'Weniger als 24 Stunden vorher, nicht kostenlos';
  end if;

  select count(*) filter (where not sick), count(*) filter (where sick)
    into normal_used, sick_used
    from bookings where card_id = b.card_id and cancelled_at is not null;

  if (not p_sick and normal_used >= 2) or (p_sick and sick_used >= 2) then
    raise exception 'Keine Absagen mehr';
  end if;

  update bookings set cancelled_at = now(), sick = p_sick where id = p_booking;
  return 'ok';
end $$;

grant execute on function book_slot(uuid, uuid) to authenticated;
grant execute on function cancel_booking(uuid, boolean) to authenticated;
