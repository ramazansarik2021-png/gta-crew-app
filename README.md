# GTA Crew Web-App (Supabase)

Eigenständige Web-App ohne WordPress. Der Superadmin schaltet jedes Modul jederzeit im Admin-Bereich ein oder aus.
Das Frontend besteht aus reinen Dateien (HTML, CSS, JavaScript) ohne Build-Schritt. Das Backend ist dein Supabase-Projekt. Alle Tabellen liegen im eigenen Schema `gtac`, daher kann die App auch in einem Projekt laufen, das schon andere Tabellen hat. Die Benutzerkonten (Anmeldung) gehören aber immer dem ganzen Projekt.

## Einrichtung in 6 Schritten

1. Auf https://supabase.com ein Projekt anlegen.
2. Im Projekt: **SQL Editor → New query**, den Inhalt von `supabase/schema.sql` einfügen und ausführen.
3. **Project Settings → Data API → Exposed schemas**: `gtac` zur Liste hinzufügen (vorhandene Einträge behalten). Danach **Project Settings → API**: URL und den `anon`/`publishable` Schlüssel in `js/config.js` eintragen. Den `service_role`-Schlüssel niemals eintragen.
4. Die Dateien (Ordner `css`, `js`, `index.html`) bei einem beliebigen Static-Hoster ablegen (Netlify, Cloudflare Pages, GitHub Pages, eigener Webspace). **HTTPS ist nötig**, sonst funktionieren Twitch-Player nicht.
5. Auf der Seite ein Konto registrieren. Danach im SQL Editor ausführen (E-Mail anpassen):
   `update public.profiles set role = 'superadmin' where id = (select id from auth.users where email = 'DEINE@MAIL.DE');`
   Der erste Superadmin wird absichtlich von Hand gesetzt, damit niemand die Seite per Zufalls-Registrierung übernehmen kann.
6. Neu laden: Oben erscheint **Admin**. Dort unter **Module** alles ein- und ausschalten.

In Supabase unter **Authentication → URL Configuration** die Adresse deiner Seite als Site URL eintragen. Falls E-Mail-Bestätigung aktiv ist, müssen sich neue Benutzer erst per Mail-Link bestätigen.

## Rollen
- **Wartet auf Freischaltung**: sieht nur öffentliche Bereiche, kann sich bewerben.
- **Mitglied**: Heists eintragen, Fahrzeuge verleihen, Hilfe-Börse, Watchparty.
- **Admin**: Bewerbungen, Inhalte, Aktivität.
- **Superadmin**: zusätzlich Module, Einstellungen, Benutzer und Rollen.

## Wie die Schalter wirken
Die Datenbank selbst erzwingt sie (Row Level Security mit `module_on()`). Ist ein Modul aus, kann es niemand mehr lesen oder beschreiben, auch nicht mit manipuliertem Browser. Admins sehen und pflegen es weiter.

## Test
`python3 test/run_test.py` startet einen Browser-Test mit einer Datenbank-Attrappe (`test/mock-supabase.js`). Er prüft die Oberfläche, **nicht** die Datenbankregeln.

## Bekannte Grenzen
- `schema.sql` wurde nicht gegen eine echte Datenbank ausgeführt. Bitte zuerst in einem Test-Projekt einspielen. Fehlermeldungen kannst du mir zeigen.
- Keine Discord-Benachrichtigungen (dafür wäre eine Supabase Edge Function nötig).
- Bilder werden per https-Link eingebunden, es gibt keinen Upload.
- Das automatische Aufräumen abgelaufener Einträge braucht `pg_cron`. Ohne läuft alles, abgelaufene Watchpartys werden nur ausgeblendet.
- Der Player-Schutz (Sandbox, Zwei-Klick) ist eine Hürde, kein Kopierschutz.

## Anmeldung mit Google und Microsoft
Die Knöpfe sind in der App. Damit sie funktionieren, richtet der Betreiber den Anbieter in Supabase ein
(**Authentication → Sign In / Providers**, dort **Google** bzw. **Azure (Microsoft)** einschalten und Client-ID und Secret eintragen).
Die Rückleit-Adresse (Callback URL) zeigt Supabase dort an, sie wird beim Anbieter eingetragen.
Unter **Authentication → URL Configuration** muss die Adresse der Seite als Site URL und bei Redirect URLs stehen.
