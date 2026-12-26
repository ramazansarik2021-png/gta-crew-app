-- =====================================================================
-- GTA Crew Web-App – Datenbank-Schema für Supabase
-- Im Supabase-Dashboard unter "SQL Editor" einfügen und einmal ausführen.
-- Das Skript ist wiederholbar: bei erneutem Ausführen werden Tabellen
-- und Daten NICHT gelöscht, nur fehlende Teile ergänzt.
-- =====================================================================

create extension if not exists btree_gist;

do $$ begin
  create type public.app_role as enum ('pending', 'member', 'admin', 'superadmin');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 1. Benutzerprofile
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Neuling' check (char_length(display_name) between 2 and 30),
  platform     text check (platform in ('ps5', 'pc', 'xbox')),
  role         public.app_role not null default 'pending',
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. Einstellungen und Module (genau eine Zeile)
-- ---------------------------------------------------------------------
create table if not exists public.settings (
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

insert into public.settings (id, modules)
values (1, jsonb_build_object(
  'ticker', true, 'members', true, 'leaderboard', true, 'heists', true, 'calc', true,
  'garage', true, 'lending', true, 'wanted', true, 'snapmatic', true, 'weekly', true,
  'help', true, 'watchparty', true, 'apply', true, 'info', true, 'alerts', true))
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 3. Hilfsfunktionen für Rechte und Module
-- ---------------------------------------------------------------------
create or replace function public.module_on(k text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (modules ->> k)::boolean from public.settings where id = 1), false)
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('member', 'admin', 'superadmin'))
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('admin', 'superadmin'))
$$;

create or replace function public.is_superadmin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role = 'superadmin')
$$;

-- ---------------------------------------------------------------------
-- 4. Profil bei Registrierung anlegen, Rollen schützen
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  wanted text := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
begin
  -- Ist die Registrierung geschlossen, bleibt sie es auch für neue Konten
  -- (solange es schon einen Superadmin gibt).
  if not coalesce((select registration_open from public.settings where id = 1), true)
     and exists (select 1 from public.profiles where role = 'superadmin') then
    raise exception 'Die Registrierung ist geschlossen.';
  end if;
  insert into public.profiles (id, display_name)
  values (new.id, case when char_length(wanted) between 2 and 30 then wanted else 'Neuling' end);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.profiles_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Direkter Datenbankzugriff (SQL-Editor, Service-Key) hat keine Benutzerkennung und ist vertrauenswürdig.
  if auth.uid() is null then
    return new;
  end if;
  if new.role is distinct from old.role then
    if not public.is_superadmin() then
      raise exception 'Nur der Superadmin darf Rollen ändern.';
    end if;
    if old.role = 'superadmin'
       and (select count(*) from public.profiles where role = 'superadmin') <= 1 then
      raise exception 'Der letzte Superadmin kann nicht herabgestuft werden.';
    end if;
  end if;
  if new.id is distinct from old.id then
    raise exception 'Nicht erlaubt.';
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- ---------------------------------------------------------------------
-- 5. Inhalte
-- ---------------------------------------------------------------------
create table if not exists public.members (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete set null,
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

create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  starts_at   timestamptz not null,
  payout      bigint not null default 0 check (payout >= 0),
  status      text not null default 'geplant' check (status in ('geplant', 'laeuft', 'abgeschlossen', 'abgesagt')),
  created_at  timestamptz not null default now()
);

create table if not exists public.event_signups (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       text not null check (role in ('Allrounder', 'Fahrer', 'Hacker', 'Schütze', 'Pilot', 'Absage')),
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create table if not exists public.garage (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid references public.profiles (id) on delete cascade,
  owner_name  text not null default '' check (char_length(owner_name) <= 40),
  name        text not null check (char_length(name) between 1 and 60),
  plate       text not null default '' check (char_length(plate) <= 8),
  platform    text not null default 'ps5' check (platform in ('ps5', 'pc', 'xbox')),
  description text not null default '' check (char_length(description) <= 1000),
  image_url   text not null default '' check (image_url = '' or image_url ~ '^https://'),
  lendable    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.loans (
  id          uuid primary key default gen_random_uuid(),
  car_id      uuid not null references public.garage (id) on delete cascade,
  borrower_id uuid not null references public.profiles (id) on delete cascade,
  starts_at   timestamptz not null,
  hours       int not null check (hours in (1, 2, 3)),
  ends_at     timestamptz not null,
  status      text not null default 'angefragt' check (status in ('angefragt', 'bestaetigt')),
  created_at  timestamptz not null default now(),
  -- Doppelbuchungen sind technisch ausgeschlossen
  constraint loans_no_overlap exclude using gist (car_id with =, tstzrange(starts_at, ends_at) with &&)
);

create or replace function public.loans_set_end() returns trigger
language plpgsql as $$
begin
  new.ends_at := new.starts_at + make_interval(hours => new.hours);
  return new;
end $$;

drop trigger if exists loans_set_end on public.loans;
create trigger loans_set_end before insert on public.loans
  for each row execute function public.loans_set_end();

create table if not exists public.wanted (
  id         uuid primary key default gen_random_uuid(),
  target     text not null check (char_length(target) between 1 and 60),
  bounty     bigint not null default 0 check (bounty >= 0),
  reason     text not null default '' check (char_length(reason) <= 1000),
  image_url  text not null default '' check (image_url = '' or image_url ~ '^https://'),
  created_at timestamptz not null default now()
);

create table if not exists public.snapmatic (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 80),
  author     text not null default '' check (char_length(author) <= 40),
  image_url  text not null check (image_url ~ '^https://'),
  created_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 100),
  body       text not null default '' check (char_length(body) <= 500),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- Neuer Heist => automatische Ankündigung
create or replace function public.events_announce() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'geplant' then
    insert into public.announcements (title, body, expires_at)
    values ('Neuer Heist: ' || new.title, to_char(new.starts_at at time zone 'Europe/Berlin', 'DD.MM.YYYY HH24:MI') || ' Uhr', new.starts_at);
  end if;
  return new;
end $$;

drop trigger if exists events_announce on public.events;
create trigger events_announce after insert on public.events
  for each row execute function public.events_announce();

-- ---------------------------------------------------------------------
-- 6. Community: Hilfe-Börse, Watchparty, Bewerbungen
-- ---------------------------------------------------------------------
create table if not exists public.help_posts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('bunker', 'mc', 'nightclub', 'lobby')),
  platform   text not null check (platform in ('ps5', 'pc', 'xbox')),
  note       text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);

create table if not exists public.help_helpers (
  id      uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.help_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  unique (post_id, user_id)
);

create table if not exists public.watchparties (
  id         uuid primary key default gen_random_uuid(),
  host_id    uuid not null references public.profiles (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 80),
  link       text not null check (link ~ '^https?://' and char_length(link) <= 500),
  starts_at  timestamptz not null default now(),
  expires_at timestamptz not null,
  chat       boolean not null default true,
  created_at timestamptz not null default now()
);

-- Exakt 24 Stunden ab Start; Start höchstens 14 Tage im Voraus
create or replace function public.watchparties_times() returns trigger
language plpgsql as $$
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

drop trigger if exists watchparties_times on public.watchparties;
create trigger watchparties_times before insert or update of starts_at on public.watchparties
  for each row execute function public.watchparties_times();

-- Die Leitung darf nur über die Funktion handover_watchparty wechseln
create or replace function public.watchparties_guard() returns trigger
language plpgsql as $$
begin
  if new.host_id is distinct from old.host_id
     and auth.uid() is not null
     and not public.is_admin()
     and coalesce(current_setting('app.handover', true), '') <> 'on' then
    raise exception 'Die Leitung kann nur per Übergabe wechseln.';
  end if;
  return new;
end $$;

drop trigger if exists watchparties_guard on public.watchparties;
create trigger watchparties_guard before update on public.watchparties
  for each row execute function public.watchparties_guard();

create table if not exists public.watch_viewers (
  id       uuid primary key default gen_random_uuid(),
  party_id uuid not null references public.watchparties (id) on delete cascade,
  user_id  uuid not null references public.profiles (id) on delete cascade,
  banned   boolean not null default false,
  unique (party_id, user_id)
);

create table if not exists public.applications (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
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
  on public.applications (user_id) where status = 'offen';

-- ---------------------------------------------------------------------
-- 7. Funktionen für Aktionen mit mehreren Schritten
-- ---------------------------------------------------------------------
create or replace function public.request_loan(p_car uuid, p_start timestamptz, p_hours int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c public.garage%rowtype;
  me public.profiles%rowtype;
  new_id uuid;
begin
  if not (public.module_on('lending') and public.module_on('garage')) then
    raise exception 'Der Verleih ist deaktiviert.';
  end if;
  if not public.is_member() then
    raise exception 'Nur für Mitglieder.';
  end if;
  select * into c from public.garage where id = p_car;
  if not found or not c.lendable then
    raise exception 'Dieses Fahrzeug ist nicht verleihbar.';
  end if;
  select * into me from public.profiles where id = auth.uid();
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
  if exists (select 1 from public.loans where borrower_id = me.id and ends_at > now()) then
    raise exception 'Du hast bereits eine laufende Buchung oder Anfrage.';
  end if;
  insert into public.loans (car_id, borrower_id, starts_at, hours, status)
  values (p_car, me.id, greatest(p_start, now()), p_hours, 'angefragt')
  returning id into new_id;
  return new_id;
exception when exclusion_violation then
  raise exception 'In diesem Zeitraum ist das Fahrzeug schon belegt.';
end $$;

create or replace function public.loan_action(p_loan uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare
  l public.loans%rowtype;
  c public.garage%rowtype;
  is_owner boolean;
begin
  select * into l from public.loans where id = p_loan;
  if not found then
    raise exception 'Buchung nicht gefunden.';
  end if;
  select * into c from public.garage where id = l.car_id;
  is_owner := (c.owner_id is not null and c.owner_id = auth.uid()) or public.is_admin();

  if p_action = 'confirm' then
    if not is_owner then raise exception 'Nur der Besitzer darf bestätigen.'; end if;
    if l.status <> 'angefragt' or l.ends_at <= now() then raise exception 'Nicht mehr möglich.'; end if;
    update public.loans set status = 'bestaetigt' where id = p_loan;
  elsif p_action = 'reject' then
    if not is_owner then raise exception 'Nur der Besitzer darf ablehnen.'; end if;
    delete from public.loans where id = p_loan;
  elsif p_action = 'end' then
    if not (is_owner or l.borrower_id = auth.uid()) then raise exception 'Nicht erlaubt.'; end if;
    delete from public.loans where id = p_loan;
  else
    raise exception 'Unbekannte Aktion.';
  end if;
end $$;

create or replace function public.handover_watchparty(p_party uuid, p_new_host uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  w public.watchparties%rowtype;
begin
  select * into w from public.watchparties where id = p_party;
  if not found then raise exception 'Watchparty nicht gefunden.'; end if;
  if not (w.host_id = auth.uid() or public.is_admin()) then
    raise exception 'Nur der Raumleiter darf die Leitung übergeben.';
  end if;
  if not exists (select 1 from public.watch_viewers
                 where party_id = p_party and user_id = p_new_host and not banned) then
    raise exception 'Die Person muss in der Teilnehmerliste stehen.';
  end if;
  perform set_config('app.handover', 'on', true);
  update public.watchparties set host_id = p_new_host where id = p_party;
end $$;

create or replace function public.accept_application(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  a public.applications%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Nur für die Crew-Leitung.';
  end if;
  select * into a from public.applications where id = p_id for update;
  if not found or a.status <> 'offen' then
    raise exception 'Bewerbung nicht mehr offen.';
  end if;
  update public.profiles
     set role = 'member', platform = coalesce(platform, a.platform)
   where id = a.user_id and role = 'pending';
  insert into public.members (user_id, name, gamertag, platform, level, rank)
  values (a.user_id, a.gamertag, a.gamertag, a.platform, a.level, 'Rekrut');
  update public.applications set status = 'angenommen' where id = p_id;
end $$;

create or replace function public.admin_list_users()
returns table (id uuid, email text, display_name text, role public.app_role, created_at timestamptz)
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_superadmin() then
    raise exception 'Nur für den Superadmin.';
  end if;
  return query
    select p.id, u.email::text, p.display_name, p.role, p.created_at
    from public.profiles p join auth.users u on u.id = p.id
    order by p.created_at;
end $$;

create or replace function public.purge_expired() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.watchparties where expires_at <= now();
  delete from public.loans where ends_at < now() - interval '1 day';
  delete from public.help_posts where created_at < now() - interval '7 days';
  delete from public.announcements where expires_at is not null and expires_at < now() - interval '1 day';
end $$;

revoke execute on function public.purge_expired() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.admin_list_users() from public, anon;
revoke execute on function public.request_loan(uuid, timestamptz, int) from public, anon;
revoke execute on function public.loan_action(uuid, text) from public, anon;
revoke execute on function public.handover_watchparty(uuid, uuid) from public, anon;
revoke execute on function public.accept_application(uuid) from public, anon;

-- Automatisches Aufräumen alle 10 Minuten (falls pg_cron verfügbar ist)
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('gtac-purge', '*/10 * * * *', 'select public.purge_expired()');
exception when others then
  raise notice 'pg_cron ist nicht verfügbar (%). Abgelaufene Einträge werden trotzdem ausgeblendet.', sqlerrm;
end $$;

-- ---------------------------------------------------------------------
-- 8. Zeilen-Sicherheit (Row Level Security)
-- Jede Tabelle ist gesperrt, bis eine Regel sie freigibt.
-- Regeln für Module prüfen module_on(): Ist ein Modul aus, sieht
-- nur die Crew-Leitung die Inhalte – für alle anderen ist es leer.
-- ---------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.settings       enable row level security;
alter table public.members        enable row level security;
alter table public.events         enable row level security;
alter table public.event_signups  enable row level security;
alter table public.garage         enable row level security;
alter table public.loans          enable row level security;
alter table public.wanted         enable row level security;
alter table public.snapmatic      enable row level security;
alter table public.announcements  enable row level security;
alter table public.help_posts     enable row level security;
alter table public.help_helpers   enable row level security;
alter table public.watchparties   enable row level security;
alter table public.watch_viewers  enable row level security;
alter table public.applications   enable row level security;

-- Profile: Mitglieder sehen Namen anderer Mitglieder, jeder ändert nur sich selbst
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select
  using (id = auth.uid() or public.is_member() or public.is_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (id = auth.uid() or public.is_superadmin())
  with check (id = auth.uid() or public.is_superadmin());

-- Einstellungen: öffentlich lesbar, nur der Superadmin ändert
drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select using (true);
drop policy if exists settings_update on public.settings;
create policy settings_update on public.settings for update
  using (public.is_superadmin()) with check (public.is_superadmin());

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
    execute format('drop policy if exists content_read on public.%I', t.tbl);
    execute format('create policy content_read on public.%I for select using (public.module_on(%L) or public.is_admin())', t.tbl, t.module);
    execute format('drop policy if exists content_admin on public.%I', t.tbl);
    execute format('create policy content_admin on public.%I for all using (public.is_admin()) with check (public.is_admin())', t.tbl);
  end loop;
end $$;

-- Crew-Mitglieder und Bestenliste
drop policy if exists members_read on public.members;
create policy members_read on public.members for select
  using (public.module_on('members') or public.module_on('leaderboard') or public.is_admin());
drop policy if exists members_admin on public.members;
create policy members_admin on public.members for all
  using (public.is_admin()) with check (public.is_admin());

-- Fuhrpark: öffentlich sichtbar, Mitglieder verwalten ihre eigenen Fahrzeuge
drop policy if exists garage_read on public.garage;
create policy garage_read on public.garage for select
  using (public.module_on('garage') or public.is_admin());
drop policy if exists garage_admin on public.garage;
create policy garage_admin on public.garage for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists garage_owner_insert on public.garage;
create policy garage_owner_insert on public.garage for insert
  with check (owner_id = auth.uid() and public.is_member() and public.module_on('garage'));
drop policy if exists garage_owner_update on public.garage;
create policy garage_owner_update on public.garage for update
  using (owner_id = auth.uid() and public.is_member())
  with check (owner_id = auth.uid() and public.is_member());
drop policy if exists garage_owner_delete on public.garage;
create policy garage_owner_delete on public.garage for delete
  using (owner_id = auth.uid() and public.is_member());

-- Verleih: Buchungen sehen nur Mitglieder, geändert wird nur per Funktion
drop policy if exists loans_read on public.loans;
create policy loans_read on public.loans for select
  using ((public.is_member() and public.module_on('lending')) or public.is_admin());

-- Heist-Anmeldungen
drop policy if exists signups_read on public.event_signups;
create policy signups_read on public.event_signups for select
  using ((public.is_member() and public.module_on('heists')) or public.is_admin());
drop policy if exists signups_insert on public.event_signups;
create policy signups_insert on public.event_signups for insert
  with check (user_id = auth.uid() and public.is_member() and public.module_on('heists')
              and exists (select 1 from public.events e
                          where e.id = event_id and e.status in ('geplant', 'laeuft')));
drop policy if exists signups_update on public.event_signups;
create policy signups_update on public.event_signups for update
  using (user_id = auth.uid() and public.is_member() and public.module_on('heists'))
  with check (user_id = auth.uid());
drop policy if exists signups_delete on public.event_signups;
create policy signups_delete on public.event_signups for delete
  using (user_id = auth.uid() or public.is_admin());

-- Hilfe-Börse
drop policy if exists help_read on public.help_posts;
create policy help_read on public.help_posts for select
  using ((public.is_member() and public.module_on('help') and created_at > now() - interval '7 days') or public.is_admin());
drop policy if exists help_insert on public.help_posts;
create policy help_insert on public.help_posts for insert
  with check (user_id = auth.uid() and public.is_member() and public.module_on('help'));
drop policy if exists help_delete on public.help_posts;
create policy help_delete on public.help_posts for delete
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists helpers_read on public.help_helpers;
create policy helpers_read on public.help_helpers for select
  using ((public.is_member() and public.module_on('help')) or public.is_admin());
drop policy if exists helpers_insert on public.help_helpers;
create policy helpers_insert on public.help_helpers for insert
  with check (user_id = auth.uid() and public.is_member() and public.module_on('help'));
drop policy if exists helpers_delete on public.help_helpers;
create policy helpers_delete on public.help_helpers for delete
  using (user_id = auth.uid() or public.is_admin());

-- Watchparty: Räume
drop policy if exists wp_read on public.watchparties;
create policy wp_read on public.watchparties for select
  using ((public.is_member() and public.module_on('watchparty') and expires_at > now())
         or host_id = auth.uid() or public.is_admin());
drop policy if exists wp_insert on public.watchparties;
create policy wp_insert on public.watchparties for insert
  with check (host_id = auth.uid() and public.is_member() and public.module_on('watchparty'));
drop policy if exists wp_update on public.watchparties;
create policy wp_update on public.watchparties for update
  using (host_id = auth.uid() or public.is_admin())
  with check (host_id = auth.uid() or public.is_admin());
drop policy if exists wp_delete on public.watchparties;
create policy wp_delete on public.watchparties for delete
  using (host_id = auth.uid() or public.is_admin());

-- Watchparty: Teilnehmer (Raumleiter dürfen sperren und entfernen)
drop policy if exists viewers_read on public.watch_viewers;
create policy viewers_read on public.watch_viewers for select
  using ((public.is_member() and public.module_on('watchparty')) or public.is_admin());
drop policy if exists viewers_insert on public.watch_viewers;
create policy viewers_insert on public.watch_viewers for insert
  with check (user_id = auth.uid() and not banned and public.is_member() and public.module_on('watchparty')
              and exists (select 1 from public.watchparties w where w.id = party_id and w.expires_at > now()));
drop policy if exists viewers_update on public.watch_viewers;
create policy viewers_update on public.watch_viewers for update
  using (exists (select 1 from public.watchparties w where w.id = party_id and (w.host_id = auth.uid() or public.is_admin())))
  with check (exists (select 1 from public.watchparties w where w.id = party_id and (w.host_id = auth.uid() or public.is_admin())));
drop policy if exists viewers_delete on public.watch_viewers;
create policy viewers_delete on public.watch_viewers for delete
  using ((user_id = auth.uid() and not banned)
         or exists (select 1 from public.watchparties w where w.id = party_id and (w.host_id = auth.uid() or public.is_admin())));

-- Bewerbungen: jeder angemeldete Benutzer bewirbt sich selbst, die Leitung entscheidet
drop policy if exists apps_read on public.applications;
create policy apps_read on public.applications for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists apps_insert on public.applications;
create policy apps_insert on public.applications for insert
  with check (user_id = auth.uid() and status = 'offen' and public.module_on('apply'));
drop policy if exists apps_admin on public.applications;
create policy apps_admin on public.applications for update
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists apps_delete on public.applications;
create policy apps_delete on public.applications for delete
  using (public.is_admin());

-- Live-Aktualisierung für Watchparty-Räume
do $$ begin
  alter publication supabase_realtime add table public.watchparties;
  alter publication supabase_realtime add table public.watch_viewers;
exception when others then
  raise notice 'Realtime konnte nicht eingerichtet werden (%).', sqlerrm;
end $$;

-- ---------------------------------------------------------------------
-- 9. Ersten Superadmin festlegen (DEINE E-Mail-Adresse eintragen!)
-- Erst registrieren, dann diese Zeile ausführen:
--
--   update public.profiles set role = 'superadmin'
--   where id = (select id from auth.users where email = 'deine@mail.de');
-- ---------------------------------------------------------------------
