"""Browser-Test mit Attrappe: prüft Anzeige, Modul-Schalter, Anmeldung, Admin-Bereich."""
import sys, threading, http.server, functools, os
from playwright.sync_api import sync_playwright

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cfg = open(os.path.join(root, 'js/config.js')).read()
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=root)
handler.log_message = lambda *a, **k: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
mock = open(os.path.join(root, 'test/mock-supabase.js')).read()
fails = []
def check(name, cond):
    print(('OK   ' if cond else 'FAIL ') + name)
    if not cond: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (1280, 390):
        pg = b.new_page(viewport={'width': width, 'height': 900})
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        pg.route('**/supabase.min.js', lambda r: r.fulfill(body=mock, content_type='application/javascript'))
        pg.route('**/js/config.js', lambda r: r.fulfill(body="window.GTAC_CONFIG={url:'https://x.supabase.co',anonKey:'k'};", content_type='application/javascript'))
        pg.goto('http://127.0.0.1:8765/index.html')
        pg.wait_for_selector('.hero')
        tag = f'[{width}] '
        check(tag + 'Startseite mit Crew-Name', 'test crew' in pg.inner_text('.hero').lower())
        check(tag + 'Ticker sichtbar', 'Testmeldung' in pg.inner_text('#ticker'))
        for r in ['crew', 'heists', 'garage', 'wanted', 'snapmatic', 'timer', 'calendar', 'polls', 'report', 'community', 'apply', 'info', 'login']:
            pg.goto(f'http://127.0.0.1:8765/index.html#/{r}'); pg.wait_for_timeout(250)
            if r == 'community': guest = pg.inner_text('main')
        check(tag + 'Gast sieht Community-Sperre', 'melde dich an' in guest.lower())
        ov = pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        check(tag + 'kein horizontales Scrollen', ov <= 1)
        if width == 390: 
            check(tag + 'keine JS-Fehler (mobil)', not errors); pg.close(); continue

        pg.goto('http://127.0.0.1:8765/index.html#/timer'); pg.wait_for_selector('.card')
        check('Timer: Gast sieht 2 Aufgaben bereit', pg.locator('.tag--ok').count() == 2)
        pg.locator('.card', has_text='Cayo Finale').locator('button:has-text("Erledigt")').click(); pg.wait_for_timeout(300)
        check('Timer: Aufgabe läuft (Gast, lokal gespeichert)', pg.locator('.countdown').count() == 1 and pg.locator('.tag--ok').count() == 1)
        pg.reload(); pg.wait_for_selector('.card')
        check('Timer: Stand bleibt nach Neuladen', pg.locator('.countdown').count() == 1)

        # Anmeldung als Superadmin
        pg.goto('http://127.0.0.1:8765/index.html#/login'); pg.wait_for_selector('form')
        check('Google- und Microsoft-Knopf', pg.locator('button:has-text("Google anmelden")').count() == 1 and pg.locator('button:has-text("Microsoft anmelden")').count() == 1)
        pg.click('button:has-text("Microsoft anmelden")'); pg.wait_for_timeout(200)
        check('Microsoft ruft Anbieter azure auf', pg.evaluate('window.__oauth') == 'azure')
        pg.fill('input[type=email]', 'bad@example.com'); pg.fill('input[type=password]', 'falsch123'); pg.click('form button.btn')
        pg.wait_for_selector('#toast'); check('falsches Passwort wird abgewiesen', 'stimmt nicht' in pg.inner_text('#toast'))
        pg.fill('input[type=email]', 'boss@example.com'); pg.fill('input[type=password]', 'geheim123'); pg.click('form button.btn')
        pg.wait_for_url('**#/profile'); pg.wait_for_timeout(300)
        check('Admin-Link im Menü nach Login', pg.locator('#nav-list a', has_text='Admin').count() == 1)
        check('Admin-Link im Footer', pg.locator('#footer-links a').count() == 1)

        # Module
        nav_before = pg.locator('#nav-list a').count()
        pg.goto('http://127.0.0.1:8765/index.html#/admin/modules'); pg.wait_for_selector('.switch-list')
        check('21 Modul-Schalter', pg.locator('.switch-list input').count() == 21)
        pg.locator('.switch-list label', has_text='Most Wanted').locator('input').uncheck(); pg.wait_for_timeout(200)
        check('Wanted-Modul aus: Menü schrumpft', pg.locator('#nav-list a').count() == nav_before - 1)
        pg.locator('.switch-list label', has_text='Crew-Fuhrpark').locator('input').uncheck(); pg.wait_for_timeout(200)
        check('Datenbankwert geändert', pg.evaluate('__db.settings[0].modules.wanted === false && __db.settings[0].modules.garage === false'))
        pg.goto('http://127.0.0.1:8765/index.html#/wanted'); pg.wait_for_timeout(300)
        check('Admin sieht ausgeschaltetes Modul mit Hinweis', 'ausgeschaltet' in pg.inner_text('main'))

        # Einstellungen
        pg.goto('http://127.0.0.1:8765/index.html#/admin/settings'); pg.wait_for_selector('form')
        pg.locator('label:has-text("Crew-Name") input').fill('Neue Crew'); pg.click('button:has-text("Alles speichern")'); pg.wait_for_timeout(300)
        check('Crew-Name übernommen', pg.inner_text('#logo-name').lower() == 'neue crew')

        # Benutzer und Bewerbungen
        pg.goto('http://127.0.0.1:8765/index.html#/admin/users'); pg.wait_for_selector('table')
        check('Benutzerliste', pg.locator('tbody tr').count() == 3)
        pg.goto('http://127.0.0.1:8765/index.html#/admin/applications'); pg.wait_for_selector('.card')
        pg.click('button:has-text("Annehmen")'); pg.wait_for_timeout(300)
        check('Bewerbung angenommen', pg.evaluate("__db.profiles[1].role === 'member'"))

        # Inhalte anlegen
        pg.goto('http://127.0.0.1:8765/index.html#/admin/content/wanted'); pg.wait_for_selector('form')
        pg.locator('label:has-text("Ziel") input').fill('Testziel'); pg.locator('label:has-text("Kopfgeld") input').fill('5000'); pg.click('button:has-text("Speichern")'); pg.wait_for_timeout(300)
        check('Eintrag angelegt', pg.evaluate("__db.wanted.length === 1 && __db.wanted[0].bounty === 5000"))
        pg.goto('http://127.0.0.1:8765/index.html#/admin/tools'); pg.wait_for_selector('.card')
        pg.click('button:has-text("Demo-Daten")'); pg.wait_for_timeout(300)
        check('Demo-Daten', pg.evaluate('__db.members.length === 4'))
        for t in ['overview', 'activity']:
            pg.goto(f'http://127.0.0.1:8765/index.html#/admin/{t}'); pg.wait_for_timeout(300)
        check('Übersicht/Aktivität ohne Fehlermeldung', 'Fehler' not in pg.inner_text('main'))

        # Watchparty anlegen und Raum
        pg.goto('http://127.0.0.1:8765/index.html#/community'); pg.wait_for_selector('form.row'); pg.wait_for_timeout(200)
        forms = pg.locator('form.row')
        wf = forms.nth(1)
        wf.locator('input[name=title]').fill('Filmabend'); wf.locator('input[name=link]').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ'); wf.locator('button').click()
        pg.wait_for_url('**#/community/*'); pg.wait_for_selector('.room__head')
        check('Raumleiter ist der Eröffner', 'Boss' in pg.inner_text('.room__head'))
        check('Player vorher nicht geladen (Zwei-Klick)', pg.locator('iframe').count() == 0)
        pg.click('button:has-text("laden")'); pg.wait_for_selector('iframe')
        sb = pg.get_attribute('iframe', 'sandbox')
        check('Sandbox ohne Popups und Top-Navigation', 'allow-popups' not in sb and 'allow-top-navigation' not in sb)
        pg.screenshot(path=os.path.join(root, 'test/room.png'))

        pg.goto('http://127.0.0.1:8765/index.html#/calendar'); pg.wait_for_selector('.cal-grid')
        check('Kalender zeigt eigenen Termin', pg.locator('.cal-chip--termin', has_text='Crew-Treffen').count() >= 1)
        pg.click('a[aria-label="Nächster Monat"]'); pg.wait_for_timeout(300)
        check('Kalender blättert (Monat ohne Termin)', 'steht nichts an' in pg.inner_text('main'))

        # Meldestelle, Umfrage
        pg.goto('http://127.0.0.1:8765/index.html#/report'); pg.wait_for_selector('textarea')
        pg.fill('textarea', 'Das ist eine Testmeldung'); pg.locator('input[type=checkbox]').check(); pg.click('form button.btn'); pg.wait_for_timeout(300)
        check('Anonyme Meldung gespeichert (ohne Benutzer)', pg.evaluate("__db.reports.length === 1 && __db.reports[0].user_id === null"))
        pg.goto('http://127.0.0.1:8765/index.html#/polls'); pg.wait_for_selector('.card')
        pg.click('button:has-text("Cayo")'); pg.wait_for_timeout(300)
        check('Stimme gezählt und Ergebnis sichtbar', pg.evaluate("__db.poll_votes.length === 1") and '100 %' in pg.inner_text('main'))
        pg.goto('http://127.0.0.1:8765/index.html#/admin/activity'); pg.wait_for_timeout(300)
        check('Admin sieht die Meldung', 'Testmeldung' in pg.inner_text('main'))

        # Abmelden
        pg.goto('http://127.0.0.1:8765/index.html#/profile'); pg.wait_for_selector('button:has-text("Abmelden")'); pg.click('button:has-text("Abmelden")'); pg.wait_for_timeout(300)
        check('Nach Abmeldung kein Admin-Link', pg.locator('#nav-list a', has_text='Admin').count() == 0)
        pg.goto('http://127.0.0.1:8765/index.html#/admin'); pg.wait_for_timeout(300)
        check('Admin-Seite ohne Login gesperrt', 'Admin-Bereich' not in pg.inner_text('#nav-list') and 'melde dich an' in pg.inner_text('main').lower())
        check('keine JS-Fehler (Desktop)', not errors)
        if errors: print(errors)
        pg.close()
    b.close()
print('\nFEHLER:' if fails else '\nALLE OK', fails)
sys.exit(1 if fails else 0)
