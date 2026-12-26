-- =====================================================================
-- GTA Crew Web-App – Datenbank-Schema für Supabase (eigenes Schema "gtac")
-- Im Supabase-Dashboard unter "SQL Editor" einfügen und einmal ausführen.
-- Das Skript ist wiederholbar: bei erneutem Ausführen werden Tabellen
-- und Daten NICHT gelöscht, nur fehlende Teile ergänzt.
-- =====================================================================

create schema if not exists gtac;
create extension if not exists btree_gist with schema extensions;

do $$ begin
  create type gtac.app_role as enum ('pending', 'member', 'admin', 'superadmin');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 1. Benutzerprofile
-- ---------------------------------------------------------------------
create table if not exists gtac.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Neuling' check (char_length(display_name) between 2 and 30),
  platform     text check (platform in ('ps5', 'pc', 'xbox')),
  role         gtac.app_role not null default 'pending',
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. Einstellungen und Module (genau eine Zeile)
-- ---------------------------------------------------------------------
create table if not exists gtac.settings (
  id                int primary key default 1 check (id = 1),
  modules           jsonb not null default '{}'::jsonb check (jsonb_typeof(modules) = 'object'),
  crew_name         text not null default 'Meine Crew' check (char_length(crew_name) between 1 and 60),
  crew_tag          text not null default 'CREW' check (crew_tag ~ '^[A-Z0-9]{1,4}$'),
  crew_color        text not null default '#2ecc71' check (crew_color ~ '^#[0-9a-fA-F]{6}$'),
  ticker_text       text not null default '' check (char_length(ticker_text) <= 300),
  invite_url        text not null default '' check (invite_url = '' or invite_url ~ '^https://'),
  invite_label      text not null default 'Community beitreten' check (char_length(invite_label) <= 30),
  registration_open boolean not null default true,
  weekly            jsonb not null default '{}'::jsonb,
  info              jsonb not null default '{}'::jsonb,
  updated_at        timestamptz not null default now()
);

insert into gtac.settings (id, modules)
values (1, jsonb_build_object(
  'ticker', true, 'members', true, 'leaderboard', true, 'heists', true, 'calc', true,
  'garage', true, 'lending', true, 'wanted', true, 'snapmatic', true, 'weekly', true,
  'help', true, 'watchparty', true, 'apply', true, 'info', true, 'alerts', true))
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 3. Hilfsfunktionen für Rechte und Module
-- ---------------------------------------------------------------------
create or replace function gtac.module_on(k text) returns boolean
language sql stable security definer set search_path = gtac as $$
  select coalesce((select (modules ->> k)::boolean from gtac.settings where id = 1), false)
$$;

create or replace function gtac.is_member() returns boolean
language sql stable security definer set search_path = gtac as $$
  select exists (select 1 from gtac.profiles
                 where id = auth.uid() and role in ('member', 'admin', 'superadmin'))
$$;

create or replace function gtac.is_admin() returns boolean
language sql stable security definer set search_path = gtac as $$
  select exists (select 1 from gtac.profiles
                 where id = auth.uid() and role in ('admin', 'superadmin'))
$$;

create or replace function gtac.is_superadmin() returns boolean
language sql stable security definer set search_path = gtac as $$
  select exists (select 1 from gtac.profiles
                 where id = auth.uid() and role = 'superadmin')
$$;

-- ---------------------------------------------------------------------
-- 4. Profil beim ersten Besuch anlegen, Rollen schützen
-- ---------------------------------------------------------------------
-- Wichtig: Es gibt bewusst KEINEN Trigger auf auth.users. Die Benutzerkonten gehören dem ganzen
-- Supabase-Projekt, ein Trigger würde auch Registrierungen anderer Apps beeinflussen.
-- Stattdessen legt die App das Profil beim ersten Besuch selbst an.
create or replace function gtac.ensure_profile(p_name text default null) returns void
language plpgsql security definer set search_path = gtac as $$
declare
  wanted text := btrim(coalesce(p_name, ''));
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet.';
  end if;
  if exists (select 1 from gtac.profiles where id = auth.uid()) then
    return;
  end if;
  if not coalesce((select registration_open from gtac.settings where id = 1), true)
     and exists (select 1 from gtac.profiles where role = 'superadmin') then
    raise exception 'Die Registrierung ist geschlossen.';
  end if;
  insert into gtac.profiles (id, display_name)
  values (auth.uid(), case when char_length(wanted) between 2 and 30 then wanted else 'Neuling' end);
end $$;

create or replace function gtac.profiles_guard() returns trigger
language plpgsql security definer set search_path = gtac as $$
begin
  -- Direkter Datenbankzugriff (SQL-Editor, Service-Key) hat keine Benutzerkennung und ist vertrauenswürdig.
  if auth.uid() is null then
    return new;
  end if;
  if new.role is distinct from old.role then
    if not gtac.is_superadmin() then
      raise exception 'Nur der Superadmin darf Rollen ändern.';
    end if;
    if old.role = 'superadmin'
       and (select count(*) from gtac.profiles where role = 'superadmin') <= 1 then
      raise exception 'Der letzte Superadmin kann nicht herabgestuft werden.';
    end if;
  end if;
  if new.id is distinct from old.id then
    raise exception 'Nicht erlaubt.';
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on gtac.profiles;
create trigger profiles_guard before update on gtac.profiles
  for each row execute function gtac.profiles_guard();

-- ---------------------------------------------------------------------
-- 5. Inhalte
-- ---------------------------------------------------------------------
create table if not exists gtac.members (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references gtac.profiles (id) on delete set null,
  name       text not null check (char_length(name) between 1 and 40),
  gamertag   text not null default '' check (char_length(gamertag) <= 40),
  platform   text not null default 'ps5' check (platform in ('ps5', 'pc', 'xbox')),
  rank       text not null default 'Rekrut' check (char_length(rank) <= 30),
  level      int not null default 1 check (level between 1 and 8000),
  kd         numeric(5, 2) not null default 0 check (kd >= 0),
  stars      int not null default 3 check (stars between 1 and 5),
  motw       boolean not null default false,
  badges     text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists gtac.events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  starts_at   timestamptz not null,
  payout      bigint not null default 0 check (payout >= 0),
  status      text not null default 'geplant' check (status in ('geplant', 'laeuft', 'abgeschlossen', 'abgesagt')),
  created_at  timestamptz not null default now()
);

create table if not exists gtac.event_signups (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references gtac.events (id) on delete cascade,
  user_id    uuid not null references gtac.profiles (id) on delete cascade,
  role       text not null check (role in ('Allrounder', 'Fahrer', 'Hacker', 'Schütze', 'Pilot', 'Absage')),
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create table if not exists gtac.garage (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid references gtac.profiles (id) on delete cascade,
  owner_name  text not null default '' check (char_length(owner_name) <= 40),
  name        text not null check (char_length(name) between 1 and 60),
  plate       text not null default '' check (char_length(plate) <= 8),
  platform    text not null default 'ps5' check (platform in ('ps5', 'pc', 'xbox')),
  description text not null default '' check (char_length(description) <= 1000),
  image_url   text not null default '' check (image_url = '' or image_url ~ '^https://'),
  lendable    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists gtac.loans (
  id          uuid primary key default gen_random_uuid(),
  car_id      uuid not null references gtac.garage (id) on delete cascade,
  borrower_id uuid not null references gtac.profiles (id) on delete cascade,
  starts_at   timestamptz not null,
  hours       int not null check (hours in (1, 2, 3)),
  ends_at     timestamptz not null,
  status      text not null default 'angefragt' check (status in ('angefragt', 'bestaetigt')),
  created_at  timestamptz not null default now(),
  -- Doppelbuchungen sind technisch ausgeschlossen
  constraint loans_no_overlap exclude using gist (car_id with =, tstzrange(starts_at, ends_at) with &&)
);

create or replace function gtac.loans_set_end() returns trigger
language plpgsql set search_path = gtac as $$
begin
  new.ends_at := new.starts_at + make_interval(hours => new.hours);
  return new;
end $$;

drop trigger if exists loans_set_end on gtac.loans;
create trigger loans_set_end before insert on gtac.loans
  for each row execute function gtac.loans_set_end();

create table if not exists gtac.wanted (
  id         uuid primary key default gen_random_uuid(),
  target     text not null check (char_length(target) between 1 and 60),
  bounty     bigint not null default 0 check (bounty >= 0),
  reason     text not null default '' check (char_length(reason) <= 1000),
  image_url  text not null default '' check (image_url = '' or image_url ~ '^https://'),
  created_at timestamptz not null default now()
);

create table if not exists gtac.snapmatic (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 80),
  author     text not null default '' check (char_length(author) <= 40),
  image_url  text not null check (image_url ~ '^https://'),
  created_at timestamptz not null default now()
);

create table if not exists gtac.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 100),
  body       text not null default '' check (char_length(body) <= 500),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- Neuer Heist => automatische Ankündigung
create or replace function gtac.events_announce() returns trigger
language plpgsql security definer set search_path = gtac as $$
begin
  if new.status = 'geplant' then
    insert into gtac.announcements (title, body, expires_at)
    values ('Neuer Heist: ' || new.title, to_char(new.starts_at at time zone 'Europe/Berlin', 'DD.MM.YYYY HH24:MI') || ' Uhr', new.starts_at);
  end if;
  return new;
end $$;

drop trigger if exists events_announce on gtac.events;
create trigger events_announce after insert on gtac.events
  for each row execute function gtac.events_announce();

-- ---------------------------------------------------------------------
-- 6. Community: Hilfe-Börse, Watchparty, Bewerbungen
-- ---------------------------------------------------------------------
create table if not exists gtac.help_posts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references gtac.profiles (id) on delete cascade,
  kind       text not null check (kind in ('bunker', 'mc', 'nightclub', 'lobby')),
  platform   text not null check (platform in ('ps5', 'pc', 'xbox')),
  note       text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);

create table if not exists gtac.help_helpers (
  id      uuid primary key default gen_random_uuid(),
  post_id uuid not null references gtac.help_posts (id) on delete cascade,
  user_id uuid not null references gtac.profiles (id) on delete cascade,
  unique (post_id, user_id)
);

create table if not exists gtac.watchparties (
  id         uuid primary key default gen_random_uuid(),
  host_id    uuid not null references gtac.profiles (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 80),
  link       text not null check (link ~ '^https?://' and char_length(link) <= 500),
  starts_at  timestamptz not null default now(),
  expires_at timestamptz not null,
  chat       boolean not null default true,
  created_at timestamptz not null default now()
);

-- Exakt 24 Stunden ab Start; Start höchstens 14 Tage im Voraus
create or replace function gtac.watchparties_times() returns trigger
language plpgsql set search_path = gtac as $$
begin
  if tg_op = 'INSERT' then
    new.starts_at := greatest(coalesce(new.starts_at, now()), now());
  end if;
  if new.starts_at > now() + interval '14 days' then
    raise exception 'Der Start darf höchstens 14 Tage in der Zukunft liegen.';
  end if;
  new.expires_at := new.starts_at + interval '24 hours';
  return new;
end $$;

drop trigger if exists watchparties_times on gtac.watchparties;
create trigger watchparties_times before insert or update of starts_at on gtac.watchparties
  for each row execute function gtac.watchparties_times();

-- Die Leitung darf nur über die Funktion handover_watchparty wechseln
create or replace function gtac.watchparties_guard() returns trigger
language plpgsql set search_path = gtac as $$
begin
  if new.host_id is distinct from old.host_id
     and auth.uid() is not null
     and not gtac.is_admin()
     and coalesce(current_setting('app.handover', true), '') <> 'on' then
    raise exception 'Die Leitung kann nur per Übergabe wechseln.';
  end if;
  return new;
end $$;

drop trigger if exists watchparties_guard on gtac.watchparties;
create trigger watchparties_guard before update on gtac.watchparties
  for each row execute function gtac.watchparties_guard();

create table if not exists gtac.watch_viewers (
  id       uuid primary key default gen_random_uuid(),
  party_id uuid not null references gtac.watchparties (id) on delete cascade,
  user_id  uuid not null references gtac.profiles (id) on delete cascade,
  banned   boolean not null default false,
  unique (party_id, user_id)
);

create table if not exists gtac.applications (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references gtac.profiles (id) on delete cascade,
  gamertag       text not null check (char_length(gamertag) between 1 and 40),
  discord        text not null check (char_length(discord) between 1 and 60),
  level          int not null check (level between 1 and 8000),
  platform       text not null check (platform in ('ps5', 'pc', 'xbox')),
  strengths      text not null check (char_length(strengths) between 1 and 1000),
  rules_accepted boolean not null check (rules_accepted),
  status         text not null default 'offen' check (status in ('offen', 'angenommen', 'abgelehnt')),
  created_at     timestamptz not null default now()
);

create unique index if not exists applications_one_open
  on gtac.applications (user_id) where status = 'offen';

-- ---------------------------------------------------------------------
-- 7. Funktionen für Aktionen mit mehreren Schritten
-- ---------------------------------------------------------------------
create or replace function gtac.request_loan(p_car uuid, p_start timestamptz, p_hours int)
returns uuid language plpgsql security definer set search_path = gtac as $$
declare
  c gtac.garage%rowtype;
  me gtac.profiles%rowtype;
  new_id uuid;
begin
  if not (gtac.module_on('lending') and gtac.module_on('garage')) then
    raise exception 'Der Verleih ist deaktiviert.';
  end if;
  if not gtac.is_member() then
    raise exception 'Nur für Mitglieder.';
  end if;
  select * into c from gtac.garage where id = p_car;
  if not found or not c.lendable then
    raise exception 'Dieses Fahrzeug ist nicht verleihbar.';
  end if;
  select * into me from gtac.profiles where id = auth.uid();
  if c.owner_id = me.id then
    raise exception 'Das ist dein eigenes Fahrzeug.';
  end if;
  if me.platform is distinct from c.platform then
    raise exception 'Deine Plattform passt nicht zum Fahrzeug. Stelle sie im Profil ein.';
  end if;
  if p_hours not in (1, 2, 3) then
    raise exception 'Die Dauer muss 1, 2 oder 3 Stunden betragen.';
  end if;
  if p_start < now() - interval '10 minutes' or p_start > now() + interval '14 days' then
    raise exception 'Der Start muss zwischen jetzt und 14 Tagen liegen.';
  end if;
  if exists (select 1 from gtac.loans where borrower_id = me.id and ends_at > now()) then
    raise exception 'Du hast bereits eine laufende Buchung oder Anfrage.';
  end if;
  insert into gtac.loans (car_id, borrower_id, starts_at, hours, status)
  values (p_car, me.id, greatest(p_start, now()), p_hours, 'angefragt')
  returning id into new_id;
  return new_id;
exception when exclusion_violation then
  raise exception 'In diesem Zeitraum ist das Fahrzeug schon belegt.';
end $$;

create or replace function gtac.loan_action(p_loan uuid, p_action text)
returns void language plpgsql security definer set search_path = gtac as $$
declare
  l gtac.loans%rowtype;
  c gtac.garage%rowtype;
  is_owner boolean;
begin
  select * into l from gtac.loans where id = p_loan;
  if not found then
    raise exception 'Buchung nicht gefunden.';
  end if;
  select * into c from gtac.garage where id = l.car_id;
  is_owner := (c.owner_id is not null and c.owner_id = auth.uid()) or gtac.is_admin();

  if p_action = 'confirm' then
    if not is_owner then raise exception 'Nur der Besitzer darf bestätigen.'; end if;
    if l.status <> 'angefragt' or l.ends_at <= now() then raise exception 'Nicht mehr möglich.'; end if;
    update gtac.loans set status = 'bestaetigt' where id = p_loan;
  elsif p_action = 'reject' then
    if not is_owner then raise exception 'Nur der Besitzer darf ablehnen.'; end if;
    delete from gtac.loans where id = p_loan;
  elsif p_action = 'end' then
    if not (is_owner or l.borrower_id = auth.uid()) then raise exception 'Nicht erlaubt.'; end if;
    delete from gtac.loans where id = p_loan;
  else
    raise exception 'Unbekannte Aktion.';
  end if;
end $$;

create or replace function gtac.handover_watchparty(p_party uuid, p_new_host uuid)
returns void language plpgsql security definer set search_path = gtac as $$
declare
  w gtac.watchparties%rowtype;
begin
  select * into w from gtac.watchparties where id = p_party;
  if not found then raise exception 'Watchparty nicht gefunden.'; end if;
  if not (w.host_id = auth.uid() or gtac.is_admin()) then
    raise exception 'Nur der Raumleiter darf die Leitung übergeben.';
  end if;
  if not exists (select 1 from gtac.watch_viewers
                 where party_id = p_party and user_id = p_new_host and not banned) then
    raise exception 'Die Person muss in der Teilnehmerliste stehen.';
  end if;
  perform set_config('app.handover', 'on', true);
  update gtac.watchparties set host_id = p_new_host where id = p_party;
end $$;

create or replace function gtac.accept_application(p_id uuid)
returns void language plpgsql security definer set search_path = gtac as $$
declare
  a gtac.applications%rowtype;
begin
  if not gtac.is_admin() then
    raise exception 'Nur für die Crew-Leitung.';
  end if;
  select * into a from gtac.applications where id = p_id for update;
  if not found or a.status <> 'offen' then
    raise exception 'Bewerbung nicht mehr offen.';
  end if;
  update gtac.profiles
     set role = 'member', platform = coalesce(platform, a.platform)
   where id = a.user_id and role = 'pending';
  insert into gtac.members (user_id, name, gamertag, platform, level, rank)
  values (a.user_id, a.gamertag, a.gamertag, a.platform, a.level, 'Rekrut');
  update gtac.applications set status = 'angenommen' where id = p_id;
end $$;

create or replace function gtac.admin_list_users()
returns table (id uuid, email text, display_name text, role gtac.app_role, created_at timestamptz)
language plpgsql security definer set search_path = gtac, auth as $$
begin
  if not gtac.is_superadmin() then
    raise exception 'Nur für den Superadmin.';
  end if;
  return query
    select p.id, u.email::text, p.display_name, p.role, p.created_at
    from gtac.profiles p join auth.users u on u.id = p.id
    order by p.created_at;
end $$;

create or replace function gtac.purge_expired() returns void
language plpgsql security definer set search_path = gtac as $$
begin
  delete from gtac.watchparties where expires_at <= now();
  delete from gtac.loans where ends_at < now() - interval '1 day';
  delete from gtac.help_posts where created_at < now() - interval '7 days';
  delete from gtac.announcements where expires_at is not null and expires_at < now() - interval '1 day';
end $$;

revoke execute on function gtac.purge_expired() from public, anon, authenticated;
revoke execute on function gtac.ensure_profile(text) from public, anon;
revoke execute on function gtac.admin_list_users() from public, anon;
revoke execute on function gtac.request_loan(uuid, timestamptz, int) from public, anon;
revoke execute on function gtac.loan_action(uuid, text) from public, anon;
revoke execute on function gtac.handover_watchparty(uuid, uuid) from public, anon;
revoke execute on function gtac.accept_application(uuid) from public, anon;

-- Automatisches Aufräumen alle 10 Minuten (falls pg_cron verfügbar ist)
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('gtac-purge', '*/10 * * * *', 'select gtac.purge_expired()');
exception when others then
  raise notice 'pg_cron ist nicht verfügbar (%). Abgelaufene Einträge werden trotzdem ausgeblendet.', sqlerrm;
end $$;

-- ---------------------------------------------------------------------
-- 8. Zeilen-Sicherheit (Row Level Security)
-- Jede Tabelle ist gesperrt, bis eine Regel sie freigibt.
-- Regeln für Module prüfen module_on(): Ist ein Modul aus, sieht
-- nur die Crew-Leitung die Inhalte – für alle anderen ist es leer.
-- ---------------------------------------------------------------------
alter table gtac.profiles       enable row level security;
alter table gtac.settings       enable row level security;
alter table gtac.members        enable row level security;
alter table gtac.events         enable row level security;
alter table gtac.event_signups  enable row level security;
alter table gtac.garage         enable row level security;
alter table gtac.loans          enable row level security;
alter table gtac.wanted         enable row level security;
alter table gtac.snapmatic      enable row level security;
alter table gtac.announcements  enable row level security;
alter table gtac.help_posts     enable row level security;
alter table gtac.help_helpers   enable row level security;
alter table gtac.watchparties   enable row level security;
alter table gtac.watch_viewers  enable row level security;
alter table gtac.applications   enable row level security;

-- Profile: Mitglieder sehen Namen anderer Mitglieder, jeder ändert nur sich selbst
drop policy if exists profiles_read on gtac.profiles;
create policy profiles_read on gtac.profiles for select
  using (id = auth.uid() or gtac.is_member() or gtac.is_admin());
drop policy if exists profiles_update on gtac.profiles;
create policy profiles_update on gtac.profiles for update
  using (id = auth.uid() or gtac.is_superadmin())
  with check (id = auth.uid() or gtac.is_superadmin());

-- Einstellungen: öffentlich lesbar, nur der Superadmin ändert
drop policy if exists settings_read on gtac.settings;
create policy settings_read on gtac.settings for select using (true);
drop policy if exists settings_update on gtac.settings;
create policy settings_update on gtac.settings for update
  using (gtac.is_superadmin()) with check (gtac.is_superadmin());

-- Öffentliche Inhalte: lesen nur bei aktivem Modul, schreiben nur die Leitung
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('events', 'heists'), ('wanted', 'wanted'), ('snapmatic', 'snapmatic'), ('announcements', 'alerts')
    ) as v (tbl, module)
  loop
    execute format('drop policy if exists content_read on gtac.%I', t.tbl);
    execute format('create policy content_read on gtac.%I for select using (gtac.module_on(%L) or gtac.is_admin())', t.tbl, t.module);
    execute format('drop policy if exists content_admin on gtac.%I', t.tbl);
    execute format('create policy content_admin on gtac.%I for all using (gtac.is_admin()) with check (gtac.is_admin())', t.tbl);
  end loop;
end $$;

-- Crew-Mitglieder und Bestenliste
drop policy if exists members_read on gtac.members;
create policy members_read on gtac.members for select
  using (gtac.module_on('members') or gtac.module_on('leaderboard') or gtac.is_admin());
drop policy if exists members_admin on gtac.members;
create policy members_admin on gtac.members for all
  using (gtac.is_admin()) with check (gtac.is_admin());

-- Fuhrpark: öffentlich sichtbar, Mitglieder verwalten ihre eigenen Fahrzeuge
drop policy if exists garage_read on gtac.garage;
create policy garage_read on gtac.garage for select
  using (gtac.module_on('garage') or gtac.is_admin());
drop policy if exists garage_admin on gtac.garage;
create policy garage_admin on gtac.garage for all
  using (gtac.is_admin()) with check (gtac.is_admin());
drop policy if exists garage_owner_insert on gtac.garage;
create policy garage_owner_insert on gtac.garage for insert
  with check (owner_id = auth.uid() and gtac.is_member() and gtac.module_on('garage'));
drop policy if exists garage_owner_update on gtac.garage;
create policy garage_owner_update on gtac.garage for update
  using (owner_id = auth.uid() and gtac.is_member())
  with check (owner_id = auth.uid() and gtac.is_member());
drop policy if exists garage_owner_delete on gtac.garage;
create policy garage_owner_delete on gtac.garage for delete
  using (owner_id = auth.uid() and gtac.is_member());

-- Verleih: Buchungen sehen nur Mitglieder, geändert wird nur per Funktion
drop policy if exists loans_read on gtac.loans;
create policy loans_read on gtac.loans for select
  using ((gtac.is_member() and gtac.module_on('lending')) or gtac.is_admin());

-- Heist-Anmeldungen
drop policy if exists signups_read on gtac.event_signups;
create policy signups_read on gtac.event_signups for select
  using ((gtac.is_member() and gtac.module_on('heists')) or gtac.is_admin());
drop policy if exists signups_insert on gtac.event_signups;
create policy signups_insert on gtac.event_signups for insert
  with check (user_id = auth.uid() and gtac.is_member() and gtac.module_on('heists')
              and exists (select 1 from gtac.events e
                          where e.id = event_id and e.status in ('geplant', 'laeuft')));
drop policy if exists signups_update on gtac.event_signups;
create policy signups_update on gtac.event_signups for update
  using (user_id = auth.uid() and gtac.is_member() and gtac.module_on('heists'))
  with check (user_id = auth.uid());
drop policy if exists signups_delete on gtac.event_signups;
create policy signups_delete on gtac.event_signups for delete
  using (user_id = auth.uid() or gtac.is_admin());

-- Hilfe-Börse
drop policy if exists help_read on gtac.help_posts;
create policy help_read on gtac.help_posts for select
  using ((gtac.is_member() and gtac.module_on('help') and created_at > now() - interval '7 days') or gtac.is_admin());
drop policy if exists help_insert on gtac.help_posts;
create policy help_insert on gtac.help_posts for insert
  with check (user_id = auth.uid() and gtac.is_member() and gtac.module_on('help'));
drop policy if exists help_delete on gtac.help_posts;
create policy help_delete on gtac.help_posts for delete
  using (user_id = auth.uid() or gtac.is_admin());

drop policy if exists helpers_read on gtac.help_helpers;
create policy helpers_read on gtac.help_helpers for select
  using ((gtac.is_member() and gtac.module_on('help')) or gtac.is_admin());
drop policy if exists helpers_insert on gtac.help_helpers;
create policy helpers_insert on gtac.help_helpers for insert
  with check (user_id = auth.uid() and gtac.is_member() and gtac.module_on('help'));
drop policy if exists helpers_delete on gtac.help_helpers;
create policy helpers_delete on gtac.help_helpers for delete
  using (user_id = auth.uid() or gtac.is_admin());

-- Watchparty: Räume
drop policy if exists wp_read on gtac.watchparties;
create policy wp_read on gtac.watchparties for select
  using ((gtac.is_member() and gtac.module_on('watchparty') and expires_at > now())
         or host_id = auth.uid() or gtac.is_admin());
drop policy if exists wp_insert on gtac.watchparties;
create policy wp_insert on gtac.watchparties for insert
  with check (host_id = auth.uid() and gtac.is_member() and gtac.module_on('watchparty'));
drop policy if exists wp_update on gtac.watchparties;
create policy wp_update on gtac.watchparties for update
  using (host_id = auth.uid() or gtac.is_admin())
  with check (host_id = auth.uid() or gtac.is_admin());
drop policy if exists wp_delete on gtac.watchparties;
create policy wp_delete on gtac.watchparties for delete
  using (host_id = auth.uid() or gtac.is_admin());

-- Watchparty: Teilnehmer (Raumleiter dürfen sperren und entfernen)
drop policy if exists viewers_read on gtac.watch_viewers;
create policy viewers_read on gtac.watch_viewers for select
  using ((gtac.is_member() and gtac.module_on('watchparty')) or gtac.is_admin());
drop policy if exists viewers_insert on gtac.watch_viewers;
create policy viewers_insert on gtac.watch_viewers for insert
  with check (user_id = auth.uid() and not banned and gtac.is_member() and gtac.module_on('watchparty')
              and exists (select 1 from gtac.watchparties w where w.id = party_id and w.expires_at > now()));
drop policy if exists viewers_update on gtac.watch_viewers;
create policy viewers_update on gtac.watch_viewers for update
  using (exists (select 1 from gtac.watchparties w where w.id = party_id and (w.host_id = auth.uid() or gtac.is_admin())))
  with check (exists (select 1 from gtac.watchparties w where w.id = party_id and (w.host_id = auth.uid() or gtac.is_admin())));
drop policy if exists viewers_delete on gtac.watch_viewers;
create policy viewers_delete on gtac.watch_viewers for delete
  using ((user_id = auth.uid() and not banned)
         or exists (select 1 from gtac.watchparties w where w.id = party_id and (w.host_id = auth.uid() or gtac.is_admin())));

-- Bewerbungen: jeder angemeldete Benutzer bewirbt sich selbst, die Leitung entscheidet
drop policy if exists apps_read on gtac.applications;
create policy apps_read on gtac.applications for select
  using (user_id = auth.uid() or gtac.is_admin());
drop policy if exists apps_insert on gtac.applications;
create policy apps_insert on gtac.applications for insert
  with check (user_id = auth.uid() and status = 'offen' and gtac.module_on('apply'));
drop policy if exists apps_admin on gtac.applications;
create policy apps_admin on gtac.applications for update
  using (gtac.is_admin()) with check (gtac.is_admin());
drop policy if exists apps_delete on gtac.applications;
create policy apps_delete on gtac.applications for delete
  using (gtac.is_admin());

-- Rechte: Das Schema gtac ist neu, Supabase vergibt hier nichts automatisch.
-- Die Zeilen-Sicherheit (RLS) oben entscheidet, wer was darf.
grant usage on schema gtac to anon, authenticated;
grant select on all tables in schema gtac to anon, authenticated;
grant insert, update, delete on all tables in schema gtac to authenticated;
grant execute on all functions in schema gtac to authenticated;
grant execute on function gtac.module_on(text), gtac.is_member(), gtac.is_admin(), gtac.is_superadmin() to anon;
revoke execute on function gtac.purge_expired() from public, anon, authenticated;
revoke execute on function gtac.ensure_profile(text) from public, anon;
revoke execute on function gtac.admin_list_users() from public, anon;
revoke execute on function gtac.request_loan(uuid, timestamptz, int) from public, anon;
revoke execute on function gtac.loan_action(uuid, text) from public, anon;
revoke execute on function gtac.handover_watchparty(uuid, uuid) from public, anon;
revoke execute on function gtac.accept_application(uuid) from public, anon;

-- Live-Aktualisierung für Watchparty-Räume
do $$ begin
  alter publication supabase_realtime add table gtac.watchparties;
  alter publication supabase_realtime add table gtac.watch_viewers;
exception when others then
  raise notice 'Realtime konnte nicht eingerichtet werden (%).', sqlerrm;
end $$;

-- ---------------------------------------------------------------------
-- 9. Ersten Superadmin festlegen (DEINE E-Mail-Adresse eintragen!)
-- Erst registrieren, dann diese Zeile ausführen:
--
--   update gtac.profiles set role = 'superadmin'
--   where id = (select id from auth.users where email = 'deine@mail.de');
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 10. API freigeben (einmalig, Dashboard): Project Settings -> Data API -> Exposed schemas
--     "gtac" zur Liste hinzufügen (die vorhandenen Einträge behalten!).
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 11. GTA Online Timer (Aufgaben mit Wartezeit)
-- ---------------------------------------------------------------------
create table if not exists gtac.timer_tasks (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (char_length(title) between 1 and 80),
  category         text not null default 'Allgemein' check (char_length(category) between 1 and 30),
  cooldown_minutes int not null check (cooldown_minutes between 1 and 10080),
  note             text not null default '' check (char_length(note) <= 200),
  sort             int not null default 100,
  created_at       timestamptz not null default now()
);

create table if not exists gtac.timer_done (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references gtac.profiles (id) on delete cascade,
  task_id   uuid not null references gtac.timer_tasks (id) on delete cascade,
  done_at   timestamptz not null default now(),
  unique (user_id, task_id)
);

alter table gtac.timer_tasks enable row level security;
alter table gtac.timer_done  enable row level security;

drop policy if exists content_read on gtac.timer_tasks;
create policy content_read on gtac.timer_tasks for select
  using (gtac.module_on('timer') or gtac.is_admin());
drop policy if exists content_admin on gtac.timer_tasks;
create policy content_admin on gtac.timer_tasks for all
  using (gtac.is_admin()) with check (gtac.is_admin());

drop policy if exists done_own on gtac.timer_done;
create policy done_own on gtac.timer_done for all
  using (user_id = auth.uid() and gtac.module_on('timer'))
  with check (user_id = auth.uid() and gtac.module_on('timer'));

grant select on gtac.timer_tasks to anon, authenticated;
grant insert, update, delete on gtac.timer_tasks to authenticated;
grant select, insert, update, delete on gtac.timer_done to authenticated;

update gtac.settings set modules = modules || '{"timer": true}'::jsonb where id = 1;

insert into gtac.timer_tasks (title, category, cooldown_minutes, note, sort)
select * from (values
  ('Tägliche Aufgaben erledigen', 'Täglich', 1440, 'Beispielwert: Zeit im Admin-Bereich anpassen.', 10),
  ('Cayo-Perico-Finale', 'Heists', 144, 'Beispielwert: Zeit im Admin-Bereich anpassen.', 20),
  ('Nachtclub-Tresor leeren', 'Geschäfte', 48, 'Beispielwert: Zeit im Admin-Bereich anpassen.', 30)
) as v (title, category, cooldown_minutes, note, sort)
where not exists (select 1 from gtac.timer_tasks);

-- 12. Meldestelle (vertraulich) und Umfragen
create table if not exists gtac.reports (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references gtac.profiles (id) on delete set null,
  category   text not null check (category in ('problem', 'regelverstoss', 'idee', 'sonstiges')),
  body       text not null check (char_length(body) between 5 and 2000),
  status     text not null default 'neu' check (status in ('neu', 'bearbeitet')),
  created_at timestamptz not null default now()
);

create or replace function gtac.reports_limit() returns trigger
language plpgsql security definer set search_path = gtac as $$
begin
  if (select count(*) from gtac.reports where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Gerade sind zu viele Meldungen eingegangen. Bitte später erneut versuchen.';
  end if;
  if new.user_id is not null
     and (select count(*) from gtac.reports where user_id = new.user_id and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Du hast in der letzten Stunde schon mehrere Meldungen gesendet.';
  end if;
  return new;
end $$;

drop trigger if exists reports_limit on gtac.reports;
create trigger reports_limit before insert on gtac.reports
  for each row execute function gtac.reports_limit();

create table if not exists gtac.polls (
  id         uuid primary key default gen_random_uuid(),
  question   text not null check (char_length(question) between 3 and 200),
  options    text[] not null check (cardinality(options) between 2 and 8 and char_length(array_to_string(options, '|')) <= 600),
  closes_at  timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists gtac.poll_votes (
  id       uuid primary key default gen_random_uuid(),
  poll_id  uuid not null references gtac.polls (id) on delete cascade,
  user_id  uuid not null references gtac.profiles (id) on delete cascade,
  option   int not null check (option between 0 and 7),
  unique (poll_id, user_id)
);

create or replace function gtac.poll_counts(p_poll uuid)
returns table (option int, votes bigint)
language plpgsql security definer set search_path = gtac as $$
begin
  if not ((gtac.is_member() and gtac.module_on('polls')) or gtac.is_admin()) then
    raise exception 'Nur für Mitglieder.';
  end if;
  return query select v.option, count(*) from gtac.poll_votes v where v.poll_id = p_poll group by v.option;
end $$;

alter table gtac.reports    enable row level security;
alter table gtac.polls      enable row level security;
alter table gtac.poll_votes enable row level security;

drop policy if exists reports_insert on gtac.reports;
create policy reports_insert on gtac.reports for insert to authenticated
  with check ((user_id = auth.uid() or user_id is null) and status = 'neu'
              and gtac.module_on('reports') and gtac.is_member());
drop policy if exists reports_admin on gtac.reports;
create policy reports_admin on gtac.reports for all
  using (gtac.is_admin()) with check (gtac.is_admin());

drop policy if exists polls_read on gtac.polls;
create policy polls_read on gtac.polls for select
  using ((gtac.is_member() and gtac.module_on('polls')) or gtac.is_admin());
drop policy if exists polls_admin on gtac.polls;
create policy polls_admin on gtac.polls for all
  using (gtac.is_admin()) with check (gtac.is_admin());

drop policy if exists votes_read on gtac.poll_votes;
create policy votes_read on gtac.poll_votes for select
  using (user_id = auth.uid() or gtac.is_admin());
drop policy if exists votes_write on gtac.poll_votes;
create policy votes_write on gtac.poll_votes for insert
  with check (user_id = auth.uid() and gtac.is_member() and gtac.module_on('polls')
              and exists (select 1 from gtac.polls p where p.id = poll_id
                          and (p.closes_at is null or p.closes_at > now())
                          and option < cardinality(p.options)));
drop policy if exists votes_update on gtac.poll_votes;
create policy votes_update on gtac.poll_votes for update
  using (user_id = auth.uid() and gtac.is_member())
  with check (user_id = auth.uid() and gtac.is_member() and gtac.module_on('polls')
              and exists (select 1 from gtac.polls p where p.id = poll_id
                          and (p.closes_at is null or p.closes_at > now())
                          and option < cardinality(p.options)));
drop policy if exists votes_delete on gtac.poll_votes;
create policy votes_delete on gtac.poll_votes for delete
  using (user_id = auth.uid() or gtac.is_admin());

grant insert on gtac.reports to authenticated;
grant select, update, delete on gtac.reports to authenticated;
grant select on gtac.polls to authenticated;
grant insert, update, delete on gtac.polls to authenticated;
grant select, insert, update, delete on gtac.poll_votes to authenticated;
revoke execute on function gtac.poll_counts(uuid) from public, anon;
grant execute on function gtac.poll_counts(uuid) to authenticated;
revoke execute on function gtac.reports_limit() from public, anon, authenticated;

update gtac.settings set modules = modules || '{"reports": true, "polls": true}'::jsonb where id = 1;

-- 13. Crew-Kalender (eigene Termine; Heists und Watchpartys kommen aus ihren Tabellen)
create table if not exists gtac.calendar_entries (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 80),
  starts_at  timestamptz not null,
  note       text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);

alter table gtac.calendar_entries enable row level security;

drop policy if exists content_read on gtac.calendar_entries;
create policy content_read on gtac.calendar_entries for select
  using (gtac.module_on('calendar') or gtac.is_admin());
drop policy if exists content_admin on gtac.calendar_entries;
create policy content_admin on gtac.calendar_entries for all
  using (gtac.is_admin()) with check (gtac.is_admin());

grant select on gtac.calendar_entries to anon, authenticated;
grant insert, update, delete on gtac.calendar_entries to authenticated;

update gtac.settings set modules = modules || '{"calendar": true}'::jsonb where id = 1;
