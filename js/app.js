/* GTA Crew Web-App – Start, Anmeldung, Menü und Router */
'use strict';

let renderToken = 0;

function applyBranding() {
  const s = G.settings;
  document.title = s.crew_name;
  document.getElementById('logo-tag').textContent = '[' + s.crew_tag + ']';
  document.getElementById('logo-name').textContent = s.crew_name;
  document.documentElement.style.setProperty('--crew', s.crew_color);
  document.getElementById('footer-text').textContent = '© ' + new Date().getFullYear() + ' ' + s.crew_name + ' · Fan-Projekt, nicht mit Rockstar Games verbunden.';
}

function buildTicker() {
  const box = document.getElementById('ticker');
  const text = G.settings.ticker_text;
  if (!moduleOn('ticker') || !text) { box.replaceChildren(); return; }
  box.replaceChildren(h('div', { class: 'ticker', role: 'marquee' }, h('span', { class: 'ticker__label' }, 'WEAZEL NEWS'),
    h('div', { class: 'ticker__track' }, h('span', { class: 'ticker__text' }, text))));
}

function currentRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  return { route: parts[0] || 'start', arg: parts.slice(1).join('/') };
}

function buildNav() {
  const { route } = currentRoute();
  const items = NAV.filter(navActive).map((n) => ({ route: n.route, title: n.title }));
  if (can.admin()) items.push({ route: 'admin', title: 'Admin' });
  items.push(G.user ? { route: 'profile', title: G.profile ? G.profile.display_name : 'Profil' } : { route: 'login', title: 'Anmelden' });
  document.getElementById('nav-list').replaceChildren(...items.map((i) => h('li', null,
    h('a', { href: '#/' + i.route, 'aria-current': i.route === route ? 'page' : null }, i.title))));
  buildTicker();
  const links = document.getElementById('footer-links');
  links.replaceChildren(can.admin() ? h('a', { href: '#/admin' }, 'Admin-Bereich') : null);
}

async function loadProfile() {
  if (!G.user) { G.profile = null; return; }
  let { data } = await G.sb.from('profiles').select('*').eq('id', G.user.id).maybeSingle();
  if (!data) {
    // Erster Besuch: Profil anlegen (ohne Trigger, damit andere Apps im selben Projekt unberührt bleiben)
    const { error } = await G.sb.rpc('ensure_profile', { p_name: ((G.user.user_metadata || {}).display_name || (G.user.user_metadata || {}).full_name || (G.user.user_metadata || {}).name || '').slice(0, 30) || null });
    if (error) { notice(error.message, 'error'); await G.sb.auth.signOut(); return; }
    ({ data } = await G.sb.from('profiles').select('*').eq('id', G.user.id).maybeSingle());
  }
  G.profile = data;
}

async function render() {
  const token = ++renderToken;
  runCleanup();
  buildNav();
  const { route, arg } = currentRoute();
  const page = PAGES[route];
  const main = document.getElementById('main');
  const head = document.getElementById('head');
  document.getElementById('main-nav').classList.remove('is-open');
  if (!page) { head.replaceChildren(); main.replaceChildren(h('p', { class: 'notice' }, 'Diese Seite gibt es nicht. '), h('a', { class: 'btn', href: '#/' }, 'Zur Startseite')); return; }

  const navItem = NAV.find((n) => n.route === route);
  const off = navItem && !navActive(navItem);
  head.replaceChildren(page.title ? h('div', { class: 'page-head' }, h('div', { class: 'wrap' }, h('h1', null, page.title), page.text ? h('p', null, page.text) : null)) : null);
  if (off && !can.admin()) {
    main.replaceChildren(h('p', { class: 'notice' }, 'Dieser Bereich ist derzeit nicht verfügbar.'), h('a', { class: 'btn', href: '#/' }, 'Zur Startseite'));
    return;
  }
  const body = h('div');
  main.replaceChildren(off ? h('p', { class: 'notice' }, 'Dieses Modul ist ausgeschaltet. Nur die Leitung sieht diese Seite.') : null, body);
  try {
    await page.run(body, arg, render);
    if (token !== renderToken) return; // eine neuere Seite wurde schon angefordert
  } catch (e) {
    if (token !== renderToken) return;
    body.replaceChildren(h('p', { class: 'notice' }, 'Das konnte nicht geladen werden: ' + e.message));
  }
}

function setupScreen(reason) {
  document.getElementById('main').replaceChildren(h('div', { class: 'card setup' },
    h('h2', null, 'Fast fertig: Verbindung einrichten'), h('p', null, reason),
    h('ol', null,
      h('li', null, 'Lege auf supabase.com ein Projekt an.'),
      h('li', null, 'Öffne dort den SQL-Editor und führe die Datei supabase/schema.sql aus.'),
      h('li', null, 'Trage URL und anon-Schlüssel in js/config.js ein.'),
      h('li', null, 'Lade diese Seite neu.')),
    h('p', { class: 'muted' }, 'Die komplette Anleitung steht in der README.md.')));
}

async function boot() {
  const cfg = window.GTAC_CONFIG || {};
  document.getElementById('vice-toggle').addEventListener('click', (e) => {
    const on = document.documentElement.classList.toggle('vice');
    e.currentTarget.setAttribute('aria-pressed', String(on));
    try { localStorage.setItem('gtac_vice', on ? '1' : '0'); } catch (err) { /* ignorieren */ }
  });
  try { if (localStorage.getItem('gtac_vice') === '1') { document.documentElement.classList.add('vice'); document.getElementById('vice-toggle').setAttribute('aria-pressed', 'true'); } } catch (err) { /* ignorieren */ }
  document.getElementById('menu-toggle').addEventListener('click', (e) => {
    const open = document.getElementById('main-nav').classList.toggle('is-open');
    e.currentTarget.setAttribute('aria-expanded', String(open));
  });

  if (!window.supabase) { setupScreen('Die Supabase-Bibliothek konnte nicht geladen werden. Prüfe die Internetverbindung.'); return; }
  if (!cfg.url || /DEIN-/.test(cfg.url) || !cfg.anonKey || /DEIN-/.test(cfg.anonKey)) { setupScreen('In js/config.js fehlen noch URL und Schlüssel deines Supabase-Projekts.'); return; }

  G.sb = window.supabase.createClient(cfg.url, cfg.anonKey, { db: { schema: 'gtac' }, auth: { flowType: 'pkce' } });
  try {
    G.settings = await q(G.sb.from('settings').select('*').eq('id', 1).single());
  } catch (e) {
    setupScreen('Die Einstellungen konnten nicht gelesen werden (' + e.message + '). Wurde schema.sql ausgeführt?');
    return;
  }
  applyBranding();
  const { data } = await G.sb.auth.getSession();
  G.user = data.session ? data.session.user : null;
  await loadProfile();

  G.sb.auth.onAuthStateChange((event, session) => {
    // Nicht direkt in der Rückruffunktion auf die Datenbank warten (Supabase-Hinweis), deshalb setTimeout
    setTimeout(async () => {
      const id = session ? session.user.id : null;
      if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') return;
      if (event === 'SIGNED_IN' && G.user && id === G.user.id) return; // z. B. Tab-Wechsel: nichts neu zeichnen
      G.user = session ? session.user : null;
      await loadProfile();
      if (event === 'SIGNED_IN' && id && currentRoute().route === 'login') location.hash = '#/profile';
      if (event === 'SIGNED_OUT') location.hash = '#/';
      render();
    }, 0);
  });
  window.addEventListener('hashchange', render);
  await render();
}

boot();
