/* GTA Crew Web-App – Grundbausteine (ohne Build-Schritt, ohne Frameworks) */
'use strict';

const G = {
  sb: null,           // Supabase-Client
  settings: null,     // Zeile aus "settings"
  user: null,         // angemeldeter Auth-Benutzer
  profile: null,      // Zeile aus "profiles"
  cleanup: [],        // Aufräum-Funktionen beim Seitenwechsel (Timer, Live-Kanäle)
};

const PLATFORMS = { ps5: 'PS5', pc: 'PC', xbox: 'Xbox Series X|S' };
const RANKS = ['Commissioner', 'Lieutenant', 'Representative', 'Muscle', 'Rekrut'];
const BADGES = {
  mastermind: 'Criminal Mastermind', pilot: 'Top-Pilot', racer: 'Street-Racer',
  heist: 'Heist-Legende', helper: 'Loyalster Helfer',
};
const EVENT_STATUS = { geplant: 'Geplant', laeuft: 'Läuft', abgeschlossen: 'Abgeschlossen', abgesagt: 'Abgesagt' };
const ROLES = ['Allrounder', 'Fahrer', 'Hacker', 'Schütze', 'Pilot', 'Absage'];
const HELP_KINDS = { bunker: 'Bunker-Sale', mc: 'MC-Sale', nightclub: 'Nachtclub-Sale', lobby: 'Lobby-Hilfe' };
const USER_ROLES = { pending: 'Wartet auf Freischaltung', member: 'Mitglied', admin: 'Admin', superadmin: 'Superadmin' };

/** Alle Module mit Titel – die Reihenfolge ist die Reihenfolge im Superadmin-Bereich */
const MODULES = {
  ticker: 'Weazel News Ticker',
  members: 'Crew-Mitglieder & Mitglied der Woche',
  leaderboard: 'Crew-Bestenliste',
  heists: 'Heists & Events',
  calc: 'Maze-Bank Beute-Rechner',
  garage: 'Crew-Fuhrpark',
  lending: 'Crew-Verleih (benötigt Fuhrpark)',
  wanted: 'Most Wanted',
  snapmatic: 'Snapmatic Galerie',
  weekly: 'GTA Online Wochen-Tracker',
  help: 'Crew-Hilfe-Börse',
  watchparty: '24h Watchparty',
  apply: 'Bewerbungsformular',
  info: 'Infoseiten (Erste Schritte, Regeln, Ansprechpartner)',
  alerts: 'Ankündigungen',
  timer: 'GTA Online Timer (Aufgaben & Wartezeiten)',
  calendar: 'Crew-Kalender',
  reports: 'Meldestelle (vertraulich)',
  polls: 'Umfragen',
  login_google: 'Anmeldung mit Google (Knopf; Anbieter muss in Supabase eingerichtet sein)',
  login_microsoft: 'Anmeldung mit Microsoft (Knopf; Anbieter muss in Supabase eingerichtet sein)',
};

/* ---------- DOM: alles läuft über textContent, nie über innerHTML ---------- */

/** h('div', {class:'x', onclick: fn}, 'Text', [kinder]) */
function h(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val === null || val === undefined || val === false) continue;
    if (key.startsWith('on') && typeof val === 'function') node.addEventListener(key.slice(2), val);
    else if (key === 'class') node.className = val;
    else if (key === 'value') node.value = val;
    else if (key === 'checked') node.checked = !!val;
    else if (key === 'href') node.setAttribute('href', safeHref(val));
    else if (key === 'src') node.setAttribute('src', safeUrl(val));
    else node.setAttribute(key, val === true ? '' : String(val));
  }
  const add = (kid) => {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) kid.forEach(add);
    else if (kid instanceof Node) node.appendChild(kid);
    else node.appendChild(document.createTextNode(String(kid)));
  };
  kids.forEach(add);
  return node;
}

/** Nur https/http-Adressen, sonst leer */
function safeUrl(url) {
  try {
    const u = new URL(String(url), location.href);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch (e) { return ''; }
}
/** Interne Links (#/seite) und https-Adressen */
function safeHref(url) {
  const s = String(url);
  return s.startsWith('#/') || s === '#' ? s : safeUrl(s) || '#';
}

function money(n) { return 'GTA$ ' + Number(n || 0).toLocaleString('de-DE'); }
function fmtDate(iso) {
  if (!iso) return 'Termin folgt';
  return new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) + ' Uhr';
}
function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
function fromLocalInput(value) { return value ? new Date(value).toISOString() : null; }
function paragraphs(text) {
  return String(text || '').split(/\n{2,}|\n/).filter((l) => l.trim()).map((l) => h('p', null, l));
}
function empty(text) { return h('p', { class: 'muted' }, text); }

/* ---------- Rechte ---------- */
const can = {
  member: () => !!G.profile && ['member', 'admin', 'superadmin'].includes(G.profile.role),
  admin: () => !!G.profile && ['admin', 'superadmin'].includes(G.profile.role),
  superadmin: () => !!G.profile && G.profile.role === 'superadmin',
};
function moduleOn(key) { return !!(G.settings && G.settings.modules && G.settings.modules[key]); }

/* ---------- Rückmeldungen ---------- */
function notice(text, kind) {
  const old = document.getElementById('toast');
  if (old) old.remove();
  const box = h('div', { id: 'toast', class: 'toast toast--' + (kind || 'ok'), role: 'status' }, text);
  document.body.appendChild(box);
  setTimeout(() => box.remove(), kind === 'error' ? 7000 : 3500);
}

/** Wartet auf eine Supabase-Antwort, wirft bei Fehlern und zeigt sie an */
async function q(promise) {
  const { data, error } = await promise;
  if (error) throw new Error(error.message || 'Unbekannter Fehler');
  return data;
}

/** Führt eine Aktion aus, meldet Erfolg oder Fehler und lädt danach die Seite neu */
async function act(fn, okText, then) {
  try {
    await fn();
    if (okText) notice(okText);
    if (then) await then();
  } catch (e) {
    notice(e.message, 'error');
  }
}

function onLeave(fn) { G.cleanup.push(fn); }
function runCleanup() {
  G.cleanup.splice(0).forEach((fn) => { try { fn(); } catch (e) { /* egal */ } });
}

/* ---------- Formularfelder ---------- */
function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', null, label), input, hint ? h('small', { class: 'muted' }, hint) : null);
}
function select(name, options, current) {
  const entries = Array.isArray(options) ? options.map((o) => [o, o]) : Object.entries(options);
  return h('select', { name }, entries.map(([v, l]) => h('option', { value: v, selected: String(v) === String(current) }, l)));
}

/* ---------- Watchparty-Links ---------- */
/** Erkennt YouTube und Twitch; alles andere bleibt ein normaler Link */
function parseMedia(link) {
  let u;
  try { u = new URL(link); } catch (e) { return null; }
  const host = u.hostname.replace(/^(www|m)\./, '').toLowerCase();
  const path = u.pathname.replace(/^\/|\/$/g, '');
  if (['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) {
    let id = '';
    if (host === 'youtu.be') id = path;
    else if (path === 'watch') id = u.searchParams.get('v') || '';
    else { const m = path.match(/^(?:embed|live|shorts)\/([^/]+)$/); if (m) id = m[1]; }
    if (!/^[\w-]{11}$/.test(id)) return null;
    return { provider: 'youtube', label: 'YouTube', src: 'https://www.youtube-nocookie.com/embed/' + id + '?rel=0&playsinline=1', chat: '' };
  }
  if (host === 'twitch.tv' && location.protocol === 'https:') {
    const parent = encodeURIComponent(location.hostname);
    const video = path.match(/^videos\/(\d+)$/);
    if (video) return { provider: 'twitch', label: 'Twitch', src: 'https://player.twitch.tv/?video=' + video[1] + '&parent=' + parent, chat: '' };
    if (/^\w{3,25}$/.test(path) && !['directory', 'videos', 'downloads', 'settings'].includes(path.toLowerCase())) {
      return {
        provider: 'twitch', label: 'Twitch',
        src: 'https://player.twitch.tv/?channel=' + path + '&parent=' + parent,
        chat: 'https://www.twitch.tv/embed/' + path + '/chat?darkpopout&parent=' + parent,
      };
    }
  }
  return null;
}

/** Zwei-Klick-Lösung: vorher wird nichts vom Anbieter geladen */
function embedBox(media, src, title, sandboxed, cls) {
  const key = 'gtac_ok_' + media.provider;
  const box = h('div', { class: 'embed ' + (cls || '') });
  const load = () => {
    const frame = h('iframe', { src, title, allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' });
    // Ohne allow-popups und allow-top-navigation kann der Player nicht aus der Seite springen
    if (sandboxed) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
    box.replaceChildren(frame);
  };
  let consent = false;
  try { consent = sessionStorage.getItem(key) === '1'; } catch (e) { /* ignorieren */ }
  if (consent) { load(); return box; }
  box.append(
    h('p', null, 'Beim Laden werden Daten (z. B. deine IP-Adresse) an ' + media.label + ' übertragen.'),
    h('button', { class: 'btn', type: 'button', onclick: () => { try { sessionStorage.setItem(key, '1'); } catch (e) { /* ignorieren */ } load(); } }, title + ' laden'),
  );
  return box;
}

/** Sekundengenauer Countdown; ruft onEnd auf, wenn die Zeit abgelaufen ist */
function countdown(endIso, onEnd) {
  const out = h('span', { class: 'countdown' });
  const end = new Date(endIso).getTime();
  const pad = (n) => String(n).padStart(2, '0');
  let timer = null;
  const tick = () => {
    const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    out.textContent = pad(Math.floor(left / 3600)) + ':' + pad(Math.floor(left % 3600 / 60)) + ':' + pad(left % 60);
    if (left === 0) { clearInterval(timer); if (onEnd) onEnd(); }
  };
  timer = setInterval(tick, 1000);
  onLeave(() => clearInterval(timer));
  tick();
  return out;
}

/** Bild mit Klick auf Vollbild */
function lightboxImage(url, caption) {
  if (!url) return null;
  return h('button', { class: 'lightbox-trigger', type: 'button', onclick: () => openLightbox(url, caption) },
    h('img', { src: url, alt: caption || '', loading: 'lazy' }));
}
function openLightbox(url, caption) {
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const box = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', onclick: close },
    h('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': 'Schließen', onclick: close }, '✕'),
    h('img', { src: url, alt: caption || '' }), h('p', null, caption || ''));
  document.addEventListener('keydown', onKey);
  document.body.appendChild(box);
}

/* replaceChildren würde null/false als Text "null" anzeigen; hier werden leere Werte (auch in Listen) übersprungen */
(function () {
  const original = Element.prototype.replaceChildren;
  Element.prototype.replaceChildren = function (...kids) {
    const flat = kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false);
    return original.apply(this, flat);
  };
})();
