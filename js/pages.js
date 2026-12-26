/* GTA Crew Web-App – Seiten für Besucher und Mitglieder */
'use strict';

/** Seiten, die im Menü und auf der Startseite erscheinen, sobald eines ihrer Module aktiv ist */
const NAV = [
  { route: 'crew', title: 'Crew', text: 'Wer bei uns fährt, fliegt und hackt.', modules: ['members', 'leaderboard'], color: '#1f6f45' },
  { route: 'heists', title: 'Heists', text: 'Eintragen, Rolle wählen, Beute aufteilen.', modules: ['heists', 'calc'], color: '#8a6d0b' },
  { route: 'timer', title: 'Timer', text: 'Was ist erledigt, was ist wieder bereit?', modules: ['timer'], color: '#a5481a' },
  { route: 'calendar', title: 'Kalender', text: 'Alle Termine der Crew auf einen Blick.', modules: ['calendar'], color: '#1c5a7a' },
  { route: 'polls', title: 'Umfragen', text: 'Die Crew entscheidet mit.', modules: ['polls'], color: '#7a5a12' },
  { route: 'report', title: 'Melden', text: 'Probleme, Regelverstöße oder Ideen vertraulich melden.', modules: ['reports'], color: '#6b2330' },
  { route: 'garage', title: 'Fuhrpark', text: 'Die Garagen unserer Mitglieder.', modules: ['garage'], color: '#1d5b86' },
  { route: 'wanted', title: 'Wanted', text: 'Offene Kopfgelder der Crew.', modules: ['wanted'], color: '#8e2b22' },
  { route: 'snapmatic', title: 'Snapmatic', text: 'Die besten Aufnahmen aus Los Santos.', modules: ['snapmatic'], color: '#5d2f82' },
  { route: 'community', title: 'Community', text: 'Hilfe für Sales und Lobbys, gemeinsame Watchpartys.', modules: ['help', 'watchparty'], color: '#12706b' },
  { route: 'apply', title: 'Bewerben', text: 'Erzähl uns, wer du bist und was du kannst.', modules: ['apply'], color: '#27914f' },
  { route: 'info', title: 'Infos', text: 'Erste Schritte, Regeln und Ansprechpartner.', modules: ['info'], color: '#555' },
];
const navActive = (item) => item.modules.some(moduleOn);

const PAGES = {};

function loginHint(what) {
  return h('p', { class: 'notice' }, what + ' ',
    h('a', { href: '#/login' }, 'Bitte melde dich an'), '.');
}
function pendingHint() {
  return h('p', { class: 'notice' }, 'Dein Konto ist noch nicht freigeschaltet. Bewirb dich unter ',
    h('a', { href: '#/apply' }, 'Bewerben'), ', dann entscheidet die Crew-Leitung.');
}
/** null = darf; sonst ein Hinweis-Element */
function memberGate(what) {
  if (!G.user) return loginHint(what);
  if (!can.member()) return pendingHint();
  return null;
}
const nowIso = () => new Date().toISOString();

/* ---------------------------------------------------------------- Start */
PAGES.start = {
  title: null,
  async run(el) {
    const s = G.settings;
    const next = moduleOn('heists')
      ? (await q(G.sb.from('events').select('*').eq('status', 'geplant').gt('starts_at', nowIso()).order('starts_at').limit(1)))[0]
      : null;
    const alerts = moduleOn('alerts')
      ? (await q(G.sb.from('announcements').select('*').order('created_at', { ascending: false }).limit(20)))
        .filter((a) => !a.expires_at || new Date(a.expires_at) > new Date()).slice(0, 5)
      : [];
    const motw = moduleOn('members')
      ? (await q(G.sb.from('members').select('*').eq('motw', true).limit(1)))[0] : null;

    const weekly = s.weekly || {};
    const bonus = String(weekly.bonus || '').split('\n').map((l) => l.trim()).filter(Boolean);

    el.replaceChildren(
      h('section', { class: 'hero' },
        h('div', { class: 'wrap hero__inner' },
          h('div', null,
            h('p', { class: 'kicker' }, 'GTA Online Crew'),
            h('h1', null, h('span', null, '[' + s.crew_tag + ']'), s.crew_name),
            h('div', { class: 'hero__buttons' },
              moduleOn('apply') ? h('a', { class: 'btn', href: '#/apply' }, 'Jetzt bewerben') : null,
              s.invite_url ? h('a', { class: 'btn btn--ghost', href: s.invite_url, target: '_blank', rel: 'noopener noreferrer' }, s.invite_label) : null)),
          next ? h('aside', { class: 'next-heist' },
            h('p', { class: 'kicker' }, 'Nächster Heist'), h('h2', null, next.title),
            h('p', null, fmtDate(next.starts_at)), h('p', { class: 'money' }, money(next.payout)),
            h('a', { class: 'btn', href: '#/heists' }, 'Eintragen')) : null),
        h('div', { class: 'skyline', 'aria-hidden': 'true' })),

      alerts.length ? h('section', { class: 'section' }, h('div', { class: 'wrap' }, h('h2', null, 'Ankündigungen'),
        h('div', { class: 'grid grid--wide' }, alerts.map((a) => h('div', { class: 'card' }, h('strong', null, a.title), h('p', { class: 'muted' }, a.body)))))) : null,

      h('section', { class: 'section' }, h('div', { class: 'wrap' }, h('h2', null, 'Bereiche'),
        h('nav', { class: 'tiles', 'aria-label': 'Bereiche' }, NAV.filter(navActive).map((n) =>
          h('a', { class: 'tile', href: '#/' + n.route, style: '--tile:' + n.color }, h('strong', null, n.title), h('span', null, n.text)))))),

      moduleOn('weekly') ? h('section', { class: 'section section--band' }, h('div', { class: 'wrap' }, h('h2', null, 'Diese Woche in GTA Online'),
        h('div', { class: 'grid' },
          h('div', { class: 'card' }, h('h3', null, '💰 2x / 3x Boni'),
            bonus.length ? h('ul', { class: 'badges' }, bonus.map((b) => h('li', null, b))) : empty('Noch nicht eingetragen.')),
          h('div', { class: 'card' }, h('h3', null, '🎰 Casino-Podium'), h('p', null, weekly.podium || '–'),
            h('h3', null, '🚐 Gun-Van'), h('p', null, weekly.gunvan || '–')),
          h('div', { class: 'card' }, h('h3', null, '🎨 Crew-Farbe'),
            h('p', null, h('span', { class: 'swatch', style: 'background:' + s.crew_color }), ' ', h('code', null, s.crew_color)))))) : null,

      motw ? h('section', { class: 'section' }, h('div', { class: 'wrap motw' }, h('h3', null, '⭐ Mitglied der Woche'), memberCard(motw))) : null);
  },
};

/* ----------------------------------------------------------------- Crew */
function memberCard(m) {
  const stars = Math.max(1, Math.min(5, m.stars || 3));
  return h('article', { class: 'card member', 'data-platform': m.platform },
    h('span', { class: 'avatar', 'aria-hidden': 'true' }, (m.name || '?').slice(0, 1).toUpperCase()),
    h('span', { class: 'tag' }, m.rank),
    h('h3', null, m.name),
    h('p', { class: 'muted' }, [m.gamertag, PLATFORMS[m.platform]].filter(Boolean).join(' · ')),
    h('p', null, 'Level ', h('strong', null, m.level), ' · K/D ', h('strong', null, Number(m.kd).toFixed(2))),
    h('p', { class: 'stars', 'aria-label': stars + ' von 5 Sternen' }, '★'.repeat(stars) + '☆'.repeat(5 - stars)),
    (m.badges || []).length ? h('ul', { class: 'badges' }, m.badges.filter((b) => BADGES[b]).map((b) => h('li', null, '🏅 ' + BADGES[b]))) : null);
}

PAGES.crew = {
  title: 'Unsere Crew', text: NAV[0].text,
  async run(el) {
    const members = await q(G.sb.from('members').select('*').order('level', { ascending: false }));
    const parts = [];
    if (moduleOn('members')) {
      const motw = members.find((m) => m.motw);
      if (motw) parts.push(h('div', { class: 'motw' }, h('h3', null, '⭐ Mitglied der Woche'), memberCard(motw)));
      const grid = h('div', { class: 'grid' }, members.map(memberCard));
      const filter = h('div', { class: 'filter', role: 'group', 'aria-label': 'Plattform-Filter' },
        [['all', 'Alle'], ['ps5', 'PS5'], ['pc', 'PC'], ['xbox', 'Xbox']].map(([k, l], i) => h('button', {
          type: 'button', class: 'btn' + (i === 0 ? ' is-active' : ''),
          onclick: (e) => {
            filter.querySelectorAll('.btn').forEach((b) => b.classList.toggle('is-active', b === e.currentTarget));
            grid.querySelectorAll('.member').forEach((c) => { c.hidden = k !== 'all' && c.dataset.platform !== k; });
          },
        }, l)));
      parts.push(h('h2', null, 'Mitglieder'), members.length ? [filter, grid] : empty('Noch keine Mitglieder angelegt.'));
    }
    if (moduleOn('leaderboard')) {
      parts.push(h('h2', { style: 'margin-top:40px' }, 'Top 10'), members.length ? h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ['#', 'Name', 'Plattform', 'Level', 'K/D'].map((t) => h('th', null, t)))),
        h('tbody', null, members.slice(0, 10).map((m, i) => h('tr', null,
          h('td', null, i + 1), h('td', null, m.name), h('td', null, PLATFORMS[m.platform] || '–'), h('td', null, m.level), h('td', null, Number(m.kd).toFixed(2))))))) : empty('Noch keine Mitglieder.'));
    }
    el.replaceChildren(...parts);
  },
};

/* --------------------------------------------------------------- Heists */
function calculator() {
  const total = h('input', { type: 'number', min: 0, step: 1000, value: 2000000, 'aria-label': 'Gesamtbeute' });
  const shares = [40, 20, 20, 20].map((v) => h('input', { type: 'number', min: 0, max: 100, value: v }));
  const outs = shares.map(() => h('output', { class: 'money' }, '–'));
  const sum = h('p', { role: 'status' });
  const update = () => {
    const loot = Math.max(0, parseFloat(total.value) || 0);
    let all = 0;
    shares.forEach((input, i) => {
      const share = Math.max(0, parseFloat(input.value) || 0);
      all += share;
      outs[i].textContent = money(Math.round(loot * share / 100));
    });
    const bad = Math.abs(all - 100) > 0.001;
    sum.textContent = bad ? '⚠ Achtung: Die Anteile ergeben ' + all.toLocaleString('de-DE') + ' % statt 100 %.' : '✔ Aufteilung: 100 %';
    sum.style.color = bad ? 'var(--red)' : 'var(--green)';
  };
  const box = h('div', { class: 'card', style: 'max-width:620px', oninput: update },
    h('h3', null, '🏦 Maze-Bank Beute-Rechner'), field('Gesamtbeute (GTA$)', total),
    shares.map((input, i) => h('div', { class: 'grid', style: 'grid-template-columns:1fr 1fr;align-items:end;margin-top:8px' }, field('Spieler ' + (i + 1) + ' (%)', input), outs[i])), sum);
  update();
  return box;
}

PAGES.heists = {
  title: 'Heists & Events', text: NAV[1].text,
  async run(el, arg, redraw) {
    const parts = [];
    if (moduleOn('heists')) {
      const events = await q(G.sb.from('events').select('*').order('starts_at', { ascending: false }));
      const ids = events.map((e) => e.id);
      const signups = can.member() && ids.length
        ? await q(G.sb.from('event_signups').select('*, profiles(display_name)').in('event_id', ids)) : [];
      parts.push(h('h2', null, 'Termine'));
      if (!events.length) parts.push(empty('Aktuell sind keine Heists geplant.'));
      parts.push(h('div', { class: 'grid grid--wide' }, events.map((e) => {
        const rows = signups.filter((s) => s.event_id === e.id);
        const mine = rows.find((s) => G.user && s.user_id === G.user.id);
        const open = ['geplant', 'laeuft'].includes(e.status);
        const role = select('role', ROLES, mine ? mine.role : 'Allrounder');
        return h('article', { class: 'card' },
          h('span', { class: 'tag tag--' + e.status }, EVENT_STATUS[e.status]), h('h3', null, e.title),
          h('p', null, '🗓 ' + fmtDate(e.starts_at)), h('p', { class: 'money' }, money(e.payout)), paragraphs(e.description),
          h('h4', null, 'Teilnehmer'),
          rows.length ? h('ul', { class: 'list' }, rows.map((s) => h('li', null, h('span', null, s.profiles ? s.profiles.display_name : '?'), h('em', null, s.role))))
            : empty(can.member() ? 'Noch niemand angemeldet.' : 'Die Teilnehmerliste sehen nur Mitglieder.'),
          open ? (can.member() ? h('div', { class: 'actions' }, role,
            h('button', { class: 'btn', type: 'button', onclick: () => act(() => q(G.sb.from('event_signups').upsert({ event_id: e.id, user_id: G.user.id, role: role.value }, { onConflict: 'event_id,user_id' })), 'Eingetragen!', redraw) }, mine ? 'Rolle ändern' : 'Eintragen'),
            mine ? h('button', { class: 'btn btn--red', type: 'button', onclick: () => act(() => q(G.sb.from('event_signups').delete().eq('id', mine.id)), 'Abgemeldet.', redraw) }, 'Abmelden') : null)
            : memberGate('Zum Eintragen')) : null);
      })));
    }
    if (moduleOn('calc')) parts.push(h('h2', { style: 'margin-top:40px' }, 'Beute-Rechner'), calculator());
    el.replaceChildren(...parts);
  },
};

/* ------------------------------------------------------------- Fuhrpark */
function carState(loans) {
  const now = Date.now();
  if (loans.some((l) => l.status === 'bestaetigt' && new Date(l.starts_at) <= now)) return 'Verliehen';
  if (loans.some((l) => l.status === 'angefragt')) return 'Angefragt';
  return loans.length ? 'Gebucht' : 'Frei';
}

PAGES.garage = {
  title: 'Crew-Fuhrpark', text: NAV[2].text,
  async run(el, arg, redraw) {
    const cars = await q(G.sb.from('garage').select('*').order('created_at', { ascending: false }));
    const lending = moduleOn('lending') && can.member();
    const loans = lending ? await q(G.sb.from('loans').select('*, profiles(display_name)').gt('ends_at', nowIso()).order('starts_at')) : [];
    const me = G.user ? G.user.id : null;

    const cards = cars.map((car) => {
      const own = me && car.owner_id === me;
      const mgr = own || can.admin();
      const carLoans = loans.filter((l) => l.car_id === car.id);
      const box = [];
      if (moduleOn('lending') && (car.lendable || mgr)) {
        box.push(h('div', { style: 'border-top:1px solid var(--line);margin-top:14px;padding-top:6px' },
          h('p', null, h('span', { class: 'tag tag--' + (car.lendable ? 'ok' : 'abgeschlossen') }, car.lendable ? carState(carLoans) : 'Nicht verleihbar'), ' ', h('span', { class: 'muted' }, PLATFORMS[car.platform])),
          carLoans.map((l) => {
            const mine = me && l.borrower_id === me;
            const pending = l.status === 'angefragt';
            return h('div', { class: 'card', style: 'margin-bottom:8px;padding:8px 12px' },
              h('p', { style: 'margin:4px 0' }, h('strong', null, l.profiles ? l.profiles.display_name : '?'), ' · ' + new Date(l.starts_at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) + '–' + new Date(l.ends_at).toLocaleTimeString('de-DE', { timeStyle: 'short' }) + ' · ' + (pending ? 'wartet' : 'bestätigt')),
              h('div', { class: 'actions' },
                mgr && pending ? h('button', { class: 'btn btn--small', type: 'button', onclick: () => act(() => q(G.sb.rpc('loan_action', { p_loan: l.id, p_action: 'confirm' })), 'Bestätigt.', redraw) }, 'Bestätigen') : null,
                mgr && pending ? h('button', { class: 'btn btn--small btn--red', type: 'button', onclick: () => act(() => q(G.sb.rpc('loan_action', { p_loan: l.id, p_action: 'reject' })), 'Abgelehnt.', redraw) }, 'Ablehnen') : null,
                mgr && !pending ? h('button', { class: 'btn btn--small btn--red', type: 'button', onclick: () => act(() => q(G.sb.rpc('loan_action', { p_loan: l.id, p_action: 'end' })), 'Beendet.', redraw) }, 'Beenden') : null,
                mine ? h('button', { class: 'btn btn--small btn--red', type: 'button', onclick: () => act(() => q(G.sb.rpc('loan_action', { p_loan: l.id, p_action: 'end' })), 'Erledigt.', redraw) }, pending ? 'Anfrage zurückziehen' : 'Zurückgeben') : null));
          }),
          car.lendable && can.member() && !own ? requestForm(car, redraw) : null,
          !can.member() && car.lendable ? h('p', { class: 'muted' }, 'Ausleihen können nur Mitglieder.') : null,
          own ? h('button', { class: 'btn btn--small', type: 'button', onclick: () => act(() => q(G.sb.from('garage').update({ lendable: !car.lendable }).eq('id', car.id)), null, redraw) }, car.lendable ? 'Verleih pausieren' : 'Verleih freigeben') : null));
      }
      return h('article', { class: 'card' }, lightboxImage(car.image_url, car.name), h('h3', null, car.name),
        h('p', { class: 'plate' }, car.plate || 'NO PLATE'), h('p', { class: 'muted' }, 'Besitzer: ' + (car.owner_name || '–')),
        paragraphs(car.description), box,
        own ? h('button', { class: 'btn btn--small btn--red', type: 'button', style: 'margin-top:10px', onclick: () => { if (confirm('Fahrzeug löschen?')) act(() => q(G.sb.from('garage').delete().eq('id', car.id)), 'Gelöscht.', redraw); } }, 'Fahrzeug löschen') : null);
    });

    el.replaceChildren(
      cars.length ? h('div', { class: 'grid' }, cards) : empty('Die Garage ist noch leer.'),
      can.member() ? h('details', { style: 'margin-top:30px' }, h('summary', null, '+ Eigenes Fahrzeug hinzufügen'), addCarForm(redraw)) : null);
  },
};

function requestForm(car, redraw) {
  const start = h('input', { type: 'datetime-local', name: 'start', required: true, value: toLocalInput(new Date(Date.now() + 5 * 60000).toISOString()) });
  const hours = select('hours', { 1: '1 Stunde', 2: '2 Stunden', 3: '3 Stunden' }, 1);
  return h('details', null, h('summary', null, 'Ausleihen'),
    h('form', {
      class: 'stack',
      onsubmit: (e) => {
        e.preventDefault();
        act(() => q(G.sb.rpc('request_loan', { p_car: car.id, p_start: fromLocalInput(start.value), p_hours: Number(hours.value) })), 'Anfrage gesendet. Der Besitzer muss noch bestätigen.', redraw);
      },
    }, field('Startzeit', start), field('Dauer', hours), h('button', { class: 'btn' }, 'Anfragen'),
    h('small', { class: 'muted' }, 'Nur mit gleicher Plattform (' + PLATFORMS[car.platform] + '). Stelle deine Plattform im Profil ein.')));
}

function addCarForm(redraw) {
  const f = {
    name: h('input', { name: 'name', required: true, maxlength: 60 }),
    plate: h('input', { name: 'plate', maxlength: 8 }),
    platform: select('platform', PLATFORMS, (G.profile && G.profile.platform) || 'ps5'),
    description: h('textarea', { name: 'description', rows: 3, maxlength: 1000 }),
    image_url: h('input', { name: 'image_url', type: 'url', placeholder: 'https://…' }),
  };
  return h('form', {
    class: 'stack',
    onsubmit: (e) => {
      e.preventDefault();
      act(() => q(G.sb.from('garage').insert({
        owner_id: G.user.id, owner_name: G.profile.display_name, name: f.name.value.trim(), plate: f.plate.value.trim().toUpperCase(),
        platform: f.platform.value, description: f.description.value.trim(), image_url: f.image_url.value.trim(), lendable: false,
      })), 'Fahrzeug angelegt.', redraw);
    },
  }, field('Name', f.name), field('Kennzeichen (max. 8)', f.plate), field('Plattform', f.platform), field('Beschreibung', f.description),
  field('Bild-Link (https)', f.image_url), h('button', { class: 'btn' }, 'Speichern'));
}

/* ------------------------------------------------- Wanted und Snapmatic */
PAGES.wanted = {
  title: 'Most Wanted', text: NAV[3].text,
  async run(el) {
    const rows = await q(G.sb.from('wanted').select('*').order('bounty', { ascending: false }));
    el.replaceChildren(rows.length ? h('div', { class: 'grid' }, rows.map((t) => h('article', { class: 'card wanted' },
      h('p', { class: 'wanted__head' }, 'WANTED'), lightboxImage(t.image_url, t.target), h('h3', null, t.target),
      h('p', { class: 'money' }, money(t.bounty)), paragraphs(t.reason)))) : empty('Keine offenen Kopfgelder.'));
  },
};

PAGES.snapmatic = {
  title: 'Snapmatic Galerie', text: NAV[4].text,
  async run(el) {
    const rows = await q(G.sb.from('snapmatic').select('*').order('created_at', { ascending: false }).limit(60));
    el.replaceChildren(rows.length ? h('div', { class: 'wall' }, rows.map((s) => h('figure', { class: 'shot' },
      lightboxImage(s.image_url, s.title + (s.author ? ' – ' + s.author : '')),
      h('figcaption', null, h('strong', null, s.title), s.author ? h('span', null, '📸 ' + s.author) : null)))) : empty('Noch keine Snapmatics.'));
  },
};

/* ------------------------------------------------------------ Community */
PAGES.community = {
  title: 'Community', text: NAV[5].text,
  async run(el, arg, redraw) {
    if (arg) return watchRoom(el, arg, redraw);
    const gate = memberGate('Die Community ist nur für Mitglieder.');
    if (gate) { el.replaceChildren(gate); return; }
    const parts = [];
    if (moduleOn('help')) parts.push(await helpBoard(redraw));
    if (moduleOn('watchparty')) parts.push(await watchList(redraw));
    el.replaceChildren(...parts);
  },
};

async function helpBoard(redraw) {
  const posts = await q(G.sb.from('help_posts').select('*, profiles(display_name)').order('created_at', { ascending: false }).limit(40));
  const ids = posts.map((p) => p.id);
  const helpers = ids.length ? await q(G.sb.from('help_helpers').select('*, profiles(display_name)').in('post_id', ids)) : [];
  const kind = select('kind', HELP_KINDS, 'bunker');
  const platform = select('platform', PLATFORMS, (G.profile && G.profile.platform) || 'ps5');
  const note = h('input', { name: 'note', maxlength: 200, placeholder: 'Notiz (z. B. Uhrzeit)' });
  return h('section', null, h('h2', null, 'Crew-Hilfe-Börse'),
    h('form', {
      class: 'row',
      onsubmit: (e) => { e.preventDefault(); act(() => q(G.sb.from('help_posts').insert({ user_id: G.user.id, kind: kind.value, platform: platform.value, note: note.value.trim() })), 'Gesuch veröffentlicht.', redraw); },
    }, kind, platform, note, h('button', { class: 'btn' }, 'Hilfe anfragen')),
    posts.length ? h('div', { class: 'grid' }, posts.map((p) => {
      const list = helpers.filter((x) => x.post_id === p.id);
      const joined = list.find((x) => x.user_id === G.user.id);
      return h('article', { class: 'card' }, h('span', { class: 'tag' }, HELP_KINDS[p.kind]), h('h3', null, p.profiles ? p.profiles.display_name : '?'),
        h('p', { class: 'muted' }, PLATFORMS[p.platform]), h('p', null, p.note),
        h('p', null, h('strong', null, 'Helfer: '), list.length ? list.map((x) => x.profiles ? x.profiles.display_name : '?').join(', ') : 'noch keiner'),
        h('div', { class: 'actions' },
          p.user_id !== G.user.id ? h('button', { class: 'btn', type: 'button', onclick: () => act(() => joined ? q(G.sb.from('help_helpers').delete().eq('id', joined.id)) : q(G.sb.from('help_helpers').insert({ post_id: p.id, user_id: G.user.id })), null, redraw) }, joined ? 'Doch nicht' : 'Ich helfe!') : null,
          p.user_id === G.user.id || can.admin() ? h('button', { class: 'btn btn--red', type: 'button', onclick: () => act(() => q(G.sb.from('help_posts').delete().eq('id', p.id)), 'Gelöscht.', redraw) }, 'Löschen') : null));
    })) : empty('Keine offenen Gesuche.'));
}

async function watchList(redraw) {
  const parties = await q(G.sb.from('watchparties').select('*, profiles(display_name)').gt('expires_at', nowIso()).order('starts_at'));
  const title = h('input', { name: 'title', required: true, maxlength: 80, placeholder: 'Titel' });
  const link = h('input', { name: 'link', type: 'url', required: true, placeholder: 'YouTube / Twitch / Watch2Gether' });
  const start = h('input', { name: 'start', type: 'datetime-local', 'aria-label': 'Start (leer = jetzt)' });
  return h('section', { style: 'margin-top:40px' }, h('h2', null, '24h Watchparty'),
    h('p', { class: 'muted' }, 'Wer eine Watchparty eröffnet, leitet den Raum. Sie läuft genau 24 Stunden ab Start.'),
    h('form', {
      class: 'row',
      onsubmit: (e) => {
        e.preventDefault();
        act(async () => {
          const row = await q(G.sb.from('watchparties').insert({ host_id: G.user.id, title: title.value.trim(), link: link.value.trim(), starts_at: fromLocalInput(start.value) || nowIso() }).select().single());
          await q(G.sb.from('watch_viewers').insert({ party_id: row.id, user_id: G.user.id }));
          location.hash = '#/community/' + row.id;
        }, 'Watchparty eröffnet. Du bist Raumleiter.');
      },
    }, title, link, field('Start (leer = jetzt)', start), h('button', { class: 'btn' }, 'Watchparty eröffnen')),
    parties.length ? h('div', { class: 'grid' }, parties.map((p) => {
      const started = new Date(p.starts_at) <= new Date();
      return h('article', { class: 'card' }, h('h3', null, p.title),
        h('p', { class: 'muted' }, '👑 ' + (p.profiles ? p.profiles.display_name : '?')),
        h('p', { class: 'muted' }, started ? 'Läuft, endet in' : 'Beginnt am ' + fmtDate(p.starts_at) + ', in'),
        h('p', null, countdown(started ? p.expires_at : p.starts_at, redraw)),
        h('a', { class: 'btn', href: '#/community/' + p.id }, 'Raum betreten'));
    })) : empty('Gerade läuft keine Watchparty.'));
}

async function watchRoom(el, id, redraw) {
  const draw = async () => {
    const parties = await q(G.sb.from('watchparties').select('*, profiles(display_name)').eq('id', id));
    const party = parties[0];
    if (!party || new Date(party.expires_at) <= new Date()) {
      el.replaceChildren(h('p', { class: 'notice' }, 'Diese Watchparty ist beendet.'), h('a', { class: 'btn', href: '#/community' }, '← Alle Watchpartys'));
      return;
    }
    const viewers = await q(G.sb.from('watch_viewers').select('*, profiles(display_name)').eq('party_id', id));
    const me = G.user.id;
    const host = party.host_id === me || can.admin();
    const mine = viewers.find((v) => v.user_id === me);
    const active = viewers.filter((v) => !v.banned);
    const started = new Date(party.starts_at) <= new Date();
    const media = parseMedia(party.link);
    const protect = true;

    const player = !started ? h('div', { class: 'embed' }, h('p', null, 'Der Stream erscheint hier zum Start.'))
      : media ? [embedBox(media, media.src, media.label + '-Player', protect, 'embed--video'),
        media.chat && party.chat ? h('details', { open: true }, h('summary', null, 'Twitch-Chat ein-/ausblenden'), embedBox(media, media.chat, 'Twitch-Chat', false, 'embed--chat')) : null]
        : [h('div', { class: 'embed' }, h('p', null, 'Dieser Link lässt sich nicht einbetten.')),
          h('a', { class: 'btn', href: party.link, target: '_blank', rel: 'noopener noreferrer nofollow ugc' }, '▶ Im neuen Tab öffnen')];

    const edit = { title: h('input', { value: party.title, required: true, maxlength: 80 }), link: h('input', { type: 'url', value: party.link, required: true }), start: h('input', { type: 'datetime-local', value: toLocalInput(party.starts_at) }) };

    el.replaceChildren(
      h('p', null, h('a', { href: '#/community' }, '← Alle Watchpartys')),
      h('div', { class: 'room__head' }, h('div', null, h('h3', null, party.title), h('p', null, '👑 Raumleiter: ', h('strong', null, party.profiles ? party.profiles.display_name : '?'))),
        h('div', null, h('p', { class: 'muted' }, started ? 'Läuft, endet in' : 'Beginnt in'), h('p', null, countdown(started ? party.expires_at : party.starts_at, draw)))),
      h('div', { class: 'room__grid' }, h('div', null, player),
        h('aside', { class: 'card' }, h('h4', null, 'Dabei (' + active.length + ')'),
          h('ul', { class: 'list' }, active.map((v) => h('li', null, h('span', null, (v.profiles ? v.profiles.display_name : '?') + (v.user_id === party.host_id ? ' 👑' : '')),
            host && v.user_id !== party.host_id ? h('span', { class: 'actions' },
              h('button', { class: 'btn btn--small', type: 'button', title: 'Leitung übergeben', onclick: () => act(() => q(G.sb.rpc('handover_watchparty', { p_party: id, p_new_host: v.user_id })), 'Leitung übergeben.', draw) }, '👑'),
              h('button', { class: 'btn btn--small btn--red', type: 'button', title: 'Entfernen', onclick: () => act(() => q(G.sb.from('watch_viewers').delete().eq('id', v.id)), null, draw) }, '✕'),
              h('button', { class: 'btn btn--small btn--red', type: 'button', title: 'Sperren', onclick: () => act(() => q(G.sb.from('watch_viewers').update({ banned: true }).eq('id', v.id)), 'Gesperrt.', draw) }, '⛔')) : null))),
          mine && mine.banned ? h('p', { class: 'notice' }, 'Der Raumleiter hat dich ausgeschlossen.')
            : mine ? h('button', { class: 'btn btn--small', type: 'button', onclick: () => act(() => q(G.sb.from('watch_viewers').delete().eq('id', mine.id)), 'Du bist raus.', draw) }, 'Austragen')
              : h('button', { class: 'btn', type: 'button', onclick: () => act(() => q(G.sb.from('watch_viewers').insert({ party_id: id, user_id: me })), '+ Dabei', draw) }, '+ Dabei'))),
      host ? h('div', { class: 'card', style: 'margin-top:20px;border-top-color:var(--gold)' }, h('h4', null, '👑 Raumsteuerung'),
        h('form', {
          class: 'row',
          onsubmit: (e) => {
            e.preventDefault();
            const patch = { title: edit.title.value.trim(), link: edit.link.value.trim() };
            if (!started && edit.start.value) patch.starts_at = fromLocalInput(edit.start.value);
            act(() => q(G.sb.from('watchparties').update(patch).eq('id', id)), 'Übernommen.', draw);
          },
        }, field('Titel', edit.title), field('Video- oder Stream-Link', edit.link), !started ? field('Startzeit', edit.start) : null, h('button', { class: 'btn' }, 'Übernehmen')),
        h('div', { class: 'actions' },
          media && media.chat ? h('button', { class: 'btn', type: 'button', onclick: () => act(() => q(G.sb.from('watchparties').update({ chat: !party.chat }).eq('id', id)), null, draw) }, party.chat ? 'Chat für alle ausblenden' : 'Chat für alle einblenden') : null,
          h('button', { class: 'btn btn--red', type: 'button', onclick: () => { if (confirm('Watchparty beenden?')) act(() => q(G.sb.from('watchparties').delete().eq('id', id)), 'Beendet.', () => { location.hash = '#/community'; }); } }, 'Watchparty beenden'))) : null);
  };

  const gate = memberGate('Der Raum ist nur für Mitglieder.');
  if (gate) { el.replaceChildren(gate); return; }
  await draw();
  // Live-Aktualisierung: Änderungen des Raumleiters erscheinen sofort
  const channel = G.sb.channel('room-' + id)
    .on('postgres_changes', { event: '*', schema: 'gtac', table: 'watchparties', filter: 'id=eq.' + id }, () => draw())
    .on('postgres_changes', { event: '*', schema: 'gtac', table: 'watch_viewers', filter: 'party_id=eq.' + id }, () => draw())
    .subscribe();
  onLeave(() => G.sb.removeChannel(channel));
}

/* ------------------------------------------------------------ Bewerbung */
PAGES.apply = {
  title: 'Werde Teil der Crew', text: NAV[6].text,
  async run(el) {
    if (!G.user) { el.replaceChildren(loginHint('Zum Bewerben')); return; }
    const mine = await q(G.sb.from('applications').select('*').eq('user_id', G.user.id).order('created_at', { ascending: false }).limit(1));
    const last = mine[0];
    if (can.member()) { el.replaceChildren(h('p', { class: 'notice' }, 'Du bist bereits Mitglied der Crew. Willkommen!')); return; }
    if (last && last.status === 'offen') { el.replaceChildren(h('p', { class: 'notice' }, 'Deine Bewerbung ist eingegangen. Die Crew-Leitung meldet sich bei dir.')); return; }

    const f = {
      gamertag: h('input', { required: true, maxlength: 40, value: G.profile.display_name }),
      discord: h('input', { required: true, maxlength: 60, placeholder: 'Discord-Name oder anderer Kontakt' }),
      level: h('input', { type: 'number', required: true, min: 1, max: 8000 }),
      platform: select('platform', PLATFORMS, G.profile.platform || 'ps5'),
      strengths: h('textarea', { required: true, rows: 4, maxlength: 1000 }),
      rules: h('input', { type: 'checkbox', required: true }),
    };
    const rulesLabel = moduleOn('info')
      ? h('span', null, 'Ich habe die ', h('a', { href: '#/info', target: '_blank' }, 'Crew-Regeln'), ' gelesen und akzeptiere sie.')
      : h('span', null, 'Ich akzeptiere die Crew-Regeln.');
    el.replaceChildren(
      last && last.status === 'abgelehnt' ? h('p', { class: 'notice' }, 'Deine letzte Bewerbung wurde abgelehnt. Du kannst es erneut versuchen.') : null,
      h('form', {
        class: 'stack card',
        onsubmit: (e) => {
          e.preventDefault();
          act(() => q(G.sb.from('applications').insert({
            user_id: G.user.id, gamertag: f.gamertag.value.trim(), discord: f.discord.value.trim(), level: Number(f.level.value),
            platform: f.platform.value, strengths: f.strengths.value.trim(), rules_accepted: f.rules.checked,
          })), 'Bewerbung abgeschickt!', () => PAGES.apply.run(el));
        },
      }, field('Gamertag', f.gamertag), field('Discord / Kontakt', f.discord), field('GTA Online Level', f.level), field('Plattform', f.platform),
      field('Deine Stärken', f.strengths), h('label', { class: 'check' }, f.rules, rulesLabel),
      h('p', { class: 'muted' }, 'Deine Angaben sehen nur die Crew-Leitung.'), h('button', { class: 'btn' }, 'Bewerbung absenden')));
  },
};

/* ----------------------------------------------------------------- Info */
const INFO_DEFAULTS = {
  start: 'Willkommen in der Crew! So bist du in wenigen Minuten startklar.\n1. Tritt unserer Crew auf der Rockstar-Website (Social Club) bei.\n2. Setze sie als deine aktive Crew, damit unser Crew-Tag im Spiel erscheint.\n3. Komm in unseren Treffpunkt (Link in der Kopfzeile der Startseite).\n4. Lies die Crew-Regeln.\n5. Trag dich auf der Heist-Seite für deinen ersten Heist ein.',
  rules: 'Beispielregeln – bitte im Admin-Bereich anpassen.\nRespekt: keine Beleidigungen, Diskriminierung oder Belästigung.\nKein Cheaten, kein Modding, keine Geld-Glitches.\nCrew-Mitglieder werden nicht angegriffen und nicht bei Sales gestört.\nZugesagte Heists einhalten oder rechtzeitig absagen.\nGeliehene Fahrzeuge werden pünktlich zurückgegeben.',
  contacts: 'Leitung: [Gamertag eintragen]\nRekrutierung: [Gamertag eintragen]\nHeists & Events: [Gamertag eintragen]\nProbleme melden: [Kontaktweg eintragen]',
};
const INFO_TABS = { start: 'Erste Schritte', rules: 'Crew-Regeln', contacts: 'Ansprechpartner' };

PAGES.info = {
  title: 'Infos', text: NAV[7].text,
  async run(el, arg) {
    const tab = INFO_TABS[arg] ? arg : 'start';
    const text = (G.settings.info && G.settings.info[tab]) || INFO_DEFAULTS[tab];
    el.replaceChildren(
      h('nav', { class: 'tabs', 'aria-label': 'Infos' }, Object.entries(INFO_TABS).map(([k, l]) => h('a', { href: '#/info/' + k, 'aria-current': k === tab ? 'page' : null }, l))),
      h('div', { class: 'prose', style: 'margin-top:24px' }, h('h2', null, INFO_TABS[tab]), paragraphs(text)));
  },
};

/* ---------------------------------------------------- Anmeldung, Profil */
PAGES.login = {
  title: 'Anmelden', text: 'Mit deinem Crew-Konto.',
  async run(el) {
    if (G.user) { location.hash = '#/profile'; return; }
    const open = G.settings.registration_open;
    let registering = false;
    const draw = () => {
      const email = h('input', { type: 'email', required: true, autocomplete: 'email' });
      const pass = h('input', { type: 'password', required: true, minlength: 8, autocomplete: registering ? 'new-password' : 'current-password' });
      const name = h('input', { required: true, minlength: 2, maxlength: 30, placeholder: 'Gamertag / Anzeigename' });
      const social = (provider, label) => h('button', {
        class: 'btn btn--ghost', type: 'button',
        onclick: () => act(async () => {
          const { error } = await G.sb.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname } });
          if (error) throw new Error(error.message.includes('not enabled') || error.message.includes('Unsupported provider')
            ? label + '-Anmeldung ist noch nicht aktiviert. Der Betreiber muss sie in Supabase einschalten.' : error.message);
        }),
      }, label + ' ' + (registering ? 'registrieren' : 'anmelden'));
      el.replaceChildren(!(moduleOn('login_google') || moduleOn('login_microsoft')) ? null : h('div', { class: 'stack card' },
        h('p', { class: 'muted' }, 'Schnell: mit deinem Google- oder Microsoft-Konto'),
        moduleOn('login_google') ? social('google', 'Google') : null,
        moduleOn('login_microsoft') ? social('azure', 'Microsoft') : null,
        h('p', { class: 'muted' }, 'oder mit E-Mail und Passwort:')), h('form', {
        class: 'stack card',
        onsubmit: (e) => {
          e.preventDefault();
          act(async () => {
            if (registering) {
              const { data, error } = await G.sb.auth.signUp({ email: email.value.trim(), password: pass.value, options: { data: { display_name: name.value.trim() } } });
              if (error) throw error;
              if (!data.session) { notice('Fast geschafft: Bestätige jetzt den Link in deiner E-Mail und melde dich dann an.'); registering = false; draw(); }
            } else {
              const { error } = await G.sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
              if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-Mail oder Passwort stimmt nicht.' : error.message);
            }
          });
        },
      }, registering ? field('Anzeigename', name) : null, field('E-Mail', email), field('Passwort', pass, registering ? 'Mindestens 8 Zeichen.' : null),
      h('button', { class: 'btn' }, registering ? 'Konto erstellen' : 'Anmelden'),
      open || registering ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { registering = !registering; draw(); } }, registering ? 'Ich habe schon ein Konto' : 'Neu hier? Konto erstellen') : h('p', { class: 'muted' }, 'Die Registrierung ist derzeit geschlossen.')));
    };
    draw();
  },
};

PAGES.profile = {
  title: 'Mein Profil', text: null,
  async run(el) {
    if (!G.user) { location.hash = '#/login'; return; }
    const name = h('input', { value: G.profile.display_name, minlength: 2, maxlength: 30, required: true });
    const platform = select('platform', PLATFORMS, G.profile.platform || 'ps5');
    el.replaceChildren(
      !can.member() ? pendingHint() : null,
      h('div', { class: 'card', style: 'max-width:620px' },
        h('p', null, h('span', { class: 'tag' }, USER_ROLES[G.profile.role]), ' ', h('span', { class: 'muted' }, G.user.email)),
        h('form', {
          class: 'stack',
          onsubmit: (e) => {
            e.preventDefault();
            act(() => q(G.sb.from('profiles').update({ display_name: name.value.trim(), platform: platform.value }).eq('id', G.user.id)), 'Gespeichert.', async () => { await loadProfile(); render(); });
          },
        }, field('Anzeigename', name), field('Plattform', platform, 'Wichtig für den Fahrzeug-Verleih: Ausleihen geht nur mit gleicher Plattform.'), h('button', { class: 'btn' }, 'Speichern')),
        h('button', { class: 'btn btn--ghost', type: 'button', style: 'margin-top:14px', onclick: () => G.sb.auth.signOut() }, 'Abmelden')));
  },
};


/* ------------------------------------------------------- GTA Online Timer */
const LOCAL_TIMER_KEY = 'gtac_timer';
function localDone() { try { return JSON.parse(localStorage.getItem(LOCAL_TIMER_KEY) || '{}'); } catch (e) { return {}; } }
function saveLocalDone(map) { try { localStorage.setItem(LOCAL_TIMER_KEY, JSON.stringify(map)); } catch (e) { notice('Der Browser erlaubt kein Speichern.', 'error'); } }

PAGES.timer = {
  title: 'GTA Online Timer', text: NAV.find((n) => n.route === 'timer').text,
  async run(el, arg, redraw) {
    const tasks = await q(G.sb.from('timer_tasks').select('*').order('sort').order('title'));
    const loggedIn = !!G.user && !!G.profile;
    const done = {};
    if (loggedIn) (await q(G.sb.from('timer_done').select('*').eq('user_id', G.user.id))).forEach((d) => { done[d.task_id] = d.done_at; });
    else Object.assign(done, localDone());

    const markDone = async (task) => {
      if (loggedIn) await q(G.sb.from('timer_done').upsert({ user_id: G.user.id, task_id: task.id, done_at: nowIso() }, { onConflict: 'user_id,task_id' }));
      else { const m = localDone(); m[task.id] = nowIso(); saveLocalDone(m); }
    };
    const reset = async (task) => {
      if (loggedIn) await q(G.sb.from('timer_done').delete().eq('user_id', G.user.id).eq('task_id', task.id));
      else { const m = localDone(); delete m[task.id]; saveLocalDone(m); }
    };
    const readyAt = (task) => (done[task.id] ? new Date(done[task.id]).getTime() + task.cooldown_minutes * 60000 : 0);
    const isReady = (task) => readyAt(task) <= Date.now();

    const notifyOn = () => { try { return localStorage.getItem('gtac_timer_notify') === '1' && 'Notification' in window && Notification.permission === 'granted'; } catch (e) { return false; } };
    const onReady = (task) => { if (notifyOn()) { try { new Notification('GTA Timer: ' + task.title + ' ist wieder bereit'); } catch (e) { /* ignorieren */ } } redraw(); };
    const toggleNotify = async () => {
      if (!('Notification' in window)) throw new Error('Dein Browser unterstützt keine Benachrichtigungen.');
      if (notifyOn()) { localStorage.setItem('gtac_timer_notify', '0'); return; }
      const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (perm !== 'granted') throw new Error('Benachrichtigungen sind im Browser nicht erlaubt.');
      localStorage.setItem('gtac_timer_notify', '1');
    };
    const ready = tasks.filter(isReady).length;
    const summary = h('p', { class: 'notice' }, tasks.length
      ? '✅ ' + ready + ' bereit · ⏳ ' + (tasks.length - ready) + ' wartet noch'
      : 'Noch keine Aufgaben angelegt.');

    const categories = [...new Set(tasks.map((t) => t.category))];
    const card = (task) => {
      const ok = isReady(task);
      return h('article', { class: 'card' },
        h('span', { class: 'tag tag--' + (ok ? 'ok' : 'laeuft') }, ok ? 'Bereit' : 'Wartet'),
        h('h3', null, task.title),
        h('p', { class: 'muted' }, 'Wartezeit: ' + (task.cooldown_minutes >= 60 ? Math.floor(task.cooldown_minutes / 60) + ' Std ' + (task.cooldown_minutes % 60 ? task.cooldown_minutes % 60 + ' Min' : '') : task.cooldown_minutes + ' Min')),
        ok ? (done[task.id] ? h('p', null, 'Zuletzt erledigt: ' + fmtDate(done[task.id])) : h('p', { class: 'muted' }, 'Noch nie erledigt.'))
          : h('p', null, 'Wieder bereit in ', countdown(new Date(readyAt(task)).toISOString(), () => onReady(task))),
        task.note ? h('p', { class: 'muted' }, task.note) : null,
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => act(() => markDone(task), 'Als erledigt gemerkt.', redraw) }, ok ? '✔ Erledigt' : '↻ Neu starten'),
          done[task.id] ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => act(() => reset(task), 'Zurückgesetzt.', redraw) }, 'Zurücksetzen') : null));
    };

    el.replaceChildren(summary,
      h('div', { class: 'actions' }, h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => act(toggleNotify, null, redraw) }, notifyOn() ? '🔔 Erinnerungen: an' : '🔕 Erinnerungen: aus'),
        h('small', { class: 'muted' }, 'Meldet sich nur, solange diese Seite in einem Browser-Tab geöffnet ist.')),
      loggedIn ? null : h('p', { class: 'muted' }, 'Ohne Anmeldung speichert dein Browser den Stand nur auf diesem Gerät. Mit Anmeldung ist er überall gleich.'),
      categories.map((c) => [h('h2', { style: 'margin-top:28px' }, c), h('div', { class: 'grid' }, tasks.filter((t) => t.category === c).map(card))]));
  },
};


/* ----------------------------------------------------------- Meldestelle */
PAGES.report = {
  title: 'Meldestelle', text: 'Vertraulich: Nur die Crew-Leitung liest mit.',
  async run(el) {
    const gate = memberGate('Die Meldestelle ist nur für Crew-Mitglieder.');
    if (gate) { el.replaceChildren(gate); return; }
    const category = select('category', { problem: 'Problem', regelverstoss: 'Regelverstoß', idee: 'Idee oder Vorschlag', sonstiges: 'Sonstiges' }, 'problem');
    const body = h('textarea', { required: true, rows: 6, minlength: 5, maxlength: 2000, placeholder: 'Was ist passiert? Wer war beteiligt? Wann?' });
    const anon = h('input', { type: 'checkbox' });
    el.replaceChildren(h('form', {
      class: 'stack card', style: 'max-width:620px',
      onsubmit: (e) => {
        e.preventDefault();
        act(() => q(G.sb.from('reports').insert({ user_id: anon.checked ? null : G.user.id, category: category.value, body: body.value.trim() })),
          'Danke, deine Meldung ist bei der Crew-Leitung angekommen.', () => { body.value = ''; });
      },
    }, field('Art der Meldung', category), field('Deine Meldung', body),
    h('label', { class: 'check' }, anon, h('span', null, 'Anonym senden (die Leitung sieht meinen Namen nicht)')),
    h('p', { class: 'muted' }, 'Nur Admins können Meldungen lesen. Du siehst sie danach nicht mehr selbst, auch nicht wenn du sie nicht anonym sendest. Bei Gefahr oder Straftaten wende dich bitte an die zuständigen Stellen, nicht nur an die Crew.'),
    h('button', { class: 'btn' }, 'Meldung absenden')));
  },
};

/* -------------------------------------------------------------- Umfragen */
PAGES.polls = {
  title: 'Crew-Umfragen', text: NAV.find((n) => n.route === 'polls').text,
  async run(el, arg, redraw) {
    const gate = memberGate('Umfragen sind nur für Mitglieder.');
    if (gate) { el.replaceChildren(gate); return; }
    const polls = await q(G.sb.from('polls').select('*').order('created_at', { ascending: false }).limit(30));
    const mine = polls.length ? await q(G.sb.from('poll_votes').select('*').eq('user_id', G.user.id).in('poll_id', polls.map((p) => p.id))) : [];
    const counts = {};
    for (const p of polls) {
      counts[p.id] = {};
      (await q(G.sb.rpc('poll_counts', { p_poll: p.id }))).forEach((r) => { counts[p.id][r.option] = Number(r.votes); });
    }
    el.replaceChildren(polls.length ? h('div', { class: 'grid grid--wide' }, polls.map((p) => {
      const vote = mine.find((v) => v.poll_id === p.id);
      const open = !p.closes_at || new Date(p.closes_at) > new Date();
      const total = Object.values(counts[p.id]).reduce((a, b) => a + b, 0);
      return h('article', { class: 'card' }, h('span', { class: 'tag tag--' + (open ? 'ok' : 'abgeschlossen') }, open ? 'Offen' : 'Beendet'),
        h('h3', null, p.question), p.closes_at ? h('p', { class: 'muted' }, (open ? 'Endet am ' : 'Beendet am ') + fmtDate(p.closes_at)) : null,
        p.options.map((text, i) => {
          const n = counts[p.id][i] || 0;
          const pct = total ? Math.round(n * 100 / total) : 0;
          const picked = vote && vote.option === i;
          return h('div', { style: 'margin:8px 0' },
            open ? h('button', { class: 'btn ' + (picked ? '' : 'btn--ghost'), type: 'button', style: 'width:100%;text-align:left',
              onclick: () => act(() => q(G.sb.from('poll_votes').upsert({ poll_id: p.id, user_id: G.user.id, option: i }, { onConflict: 'poll_id,user_id' })), 'Stimme gespeichert.', redraw) }, (picked ? '✔ ' : '') + text)
              : h('strong', null, (picked ? '✔ ' : '') + text),
            (vote || !open) ? h('div', { style: 'background:var(--line,#333);border-radius:4px;margin-top:4px' },
              h('div', { style: 'width:' + pct + '%;background:var(--green,#2ecc71);color:#000;padding:2px 6px;border-radius:4px;min-width:2.5em;font-size:.85em' }, pct + ' % (' + n + ')')) : null);
        }),
        !vote && open ? h('p', { class: 'muted' }, 'Ergebnisse siehst du nach deiner Stimme.') : h('p', { class: 'muted' }, total + ' Stimmen'));
    })) : empty('Gerade läuft keine Umfrage.'));
  },
};


/* ----------------------------------------------------------------- Kalender */
PAGES.calendar = {
  title: 'Crew-Kalender', text: NAV.find((n) => n.route === 'calendar').text,
  async run(el, arg) {
    const now = new Date();
    const m = /^(\d{4})-(\d{2})$/.exec(arg || '');
    let year = m ? Number(m[1]) : now.getFullYear();
    let month = m ? Number(m[2]) - 1 : now.getMonth();
    if (month < 0 || month > 11) { year = now.getFullYear(); month = now.getMonth(); }
    const first = new Date(year, month, 1);
    const next = new Date(year, month + 1, 1);
    const key = (y, mo) => y + '-' + String(mo + 1).padStart(2, '0');
    const prevKey = key(...(month === 0 ? [year - 1, 11] : [year, month - 1]));
    const nextKey = key(...(month === 11 ? [year + 1, 0] : [year, month + 1]));
    const range = (query, col) => query.gte(col, first.toISOString()).lt(col, next.toISOString()).order(col);

    const items = [];
    (await q(range(G.sb.from('calendar_entries').select('*'), 'starts_at'))).forEach((r) => items.push({ at: r.starts_at, kind: 'termin', title: r.title, note: r.note, href: null }));
    if (moduleOn('heists')) (await q(range(G.sb.from('events').select('*'), 'starts_at'))).forEach((r) => items.push({ at: r.starts_at, kind: 'heist', title: r.title, note: money(r.payout), href: '#/heists' }));
    if (moduleOn('watchparty') && can.member()) (await q(range(G.sb.from('watchparties').select('*'), 'starts_at'))).forEach((r) => items.push({ at: r.starts_at, kind: 'party', title: r.title, note: '', href: '#/community/' + r.id }));
    items.sort((a, b) => new Date(a.at) - new Date(b.at));

    const LABEL = { termin: 'Termin', heist: 'Heist', party: 'Watchparty' };
    const chip = (it) => {
      const time = new Date(it.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      const inner = [h('b', null, time + ' '), it.title];
      return it.href ? h('a', { class: 'cal-chip cal-chip--' + it.kind, href: it.href, title: LABEL[it.kind] }, inner)
        : h('span', { class: 'cal-chip cal-chip--' + it.kind, title: LABEL[it.kind] }, inner);
    };

    const offset = (first.getDay() + 6) % 7; // Montag zuerst
    const days = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push(h('div', { class: 'cal-cell cal-cell--empty' }));
    for (let d = 1; d <= days; d++) {
      const todays = items.filter((it) => new Date(it.at).getDate() === d);
      const isToday = d === now.getDate() && month === now.getMonth() && year === now.getFullYear();
      cells.push(h('div', { class: 'cal-cell' + (isToday ? ' cal-cell--today' : '') }, h('span', { class: 'cal-day' }, d), todays.map(chip)));
    }

    el.replaceChildren(
      h('div', { class: 'cal-head' },
        h('a', { class: 'btn btn--ghost', href: '#/calendar/' + prevKey, 'aria-label': 'Vorheriger Monat' }, '←'),
        h('h2', null, first.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })),
        h('a', { class: 'btn btn--ghost', href: '#/calendar/' + nextKey, 'aria-label': 'Nächster Monat' }, '→'),
        h('a', { class: 'btn btn--ghost', href: '#/calendar' }, 'Heute')),
      h('div', { class: 'cal-legend' }, Object.entries(LABEL).map(([k, l]) => h('span', { class: 'cal-chip cal-chip--' + k }, l))),
      h('div', { class: 'cal-grid cal-grid--head' }, ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => h('div', null, d))),
      h('div', { class: 'cal-grid' }, cells),
      h('h3', { style: 'margin-top:28px' }, 'Termine in diesem Monat'),
      items.length ? h('ul', { class: 'list' }, items.map((it) => h('li', null,
        h('span', null, fmtDate(it.at) + ' · ', h('strong', null, it.title), it.note ? ' · ' + it.note : ''),
        h('span', { class: 'tag' }, LABEL[it.kind])))) : empty('In diesem Monat steht nichts an.'));
  },
};
