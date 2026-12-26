/* GTA Crew Web-App – Admin-Bereich (Superadmin steuert alles, Admins pflegen Inhalte) */
'use strict';

const ADMIN_TABS = [
  ['overview', 'Übersicht', 'admin'],
  ['modules', 'Module', 'superadmin'],
  ['settings', 'Einstellungen', 'superadmin'],
  ['users', 'Benutzer', 'superadmin'],
  ['applications', 'Bewerbungen', 'admin'],
  ['content', 'Inhalte', 'admin'],
  ['activity', 'Aktivität', 'admin'],
  ['tools', 'Werkzeuge', 'superadmin'],
];

/** Beschreibung der Inhaltstabellen: ein Formular und eine Liste pro Tabelle, ohne Sonderlogik */
const CONTENT = {
  members: {
    title: 'Mitglieder', module: 'members', order: ['level', false], label: (r) => r.name + ' (' + r.rank + ', Lvl ' + r.level + ')',
    fields: [
      ['name', 'Name', 'text', { required: true, maxlength: 40 }], ['gamertag', 'Gamertag', 'text', { maxlength: 40 }],
      ['platform', 'Plattform', 'select', { options: PLATFORMS }], ['rank', 'Rang', 'select', { options: RANKS }],
      ['level', 'Level', 'number', { min: 1, max: 8000 }], ['kd', 'K/D', 'number', { min: 0, step: 0.01 }],
      ['stars', 'Sterne (1-5)', 'number', { min: 1, max: 5 }], ['motw', 'Mitglied der Woche', 'checkbox'],
      ['badges', 'Abzeichen', 'multi', { options: BADGES }],
    ],
  },
  events: {
    title: 'Heists & Events', module: 'heists', order: ['starts_at', false], label: (r) => r.title + ' · ' + fmtDate(r.starts_at),
    fields: [
      ['title', 'Titel', 'text', { required: true, maxlength: 80 }], ['starts_at', 'Start', 'datetime', { required: true }],
      ['payout', 'Beute (GTA$)', 'number', { min: 0 }], ['status', 'Status', 'select', { options: EVENT_STATUS }],
      ['description', 'Beschreibung', 'textarea', { maxlength: 2000 }],
    ],
  },
  garage: {
    title: 'Fuhrpark', module: 'garage', order: ['created_at', false], label: (r) => r.name + ' (' + (r.owner_name || '–') + ')',
    fields: [
      ['name', 'Fahrzeug', 'text', { required: true, maxlength: 60 }], ['owner_name', 'Besitzer (Anzeige)', 'text', { maxlength: 40 }],
      ['plate', 'Kennzeichen', 'text', { maxlength: 8 }], ['platform', 'Plattform', 'select', { options: PLATFORMS }],
      ['image_url', 'Bild-Link (https)', 'url', {}], ['lendable', 'Verleihbar', 'checkbox'], ['description', 'Beschreibung', 'textarea', { maxlength: 1000 }],
    ],
  },
  wanted: {
    title: 'Most Wanted', module: 'wanted', order: ['bounty', false], label: (r) => r.target + ' · ' + money(r.bounty),
    fields: [
      ['target', 'Ziel', 'text', { required: true, maxlength: 60 }], ['bounty', 'Kopfgeld', 'number', { min: 0 }],
      ['image_url', 'Bild-Link (https)', 'url', {}], ['reason', 'Grund', 'textarea', { maxlength: 1000 }],
    ],
  },
  snapmatic: {
    title: 'Snapmatic', module: 'snapmatic', order: ['created_at', false], label: (r) => r.title,
    fields: [['title', 'Titel', 'text', { required: true, maxlength: 80 }], ['author', 'Fotograf', 'text', { maxlength: 40 }], ['image_url', 'Bild-Link (https)', 'url', { required: true }]],
  },
  timer_tasks: {
    title: 'Timer-Aufgaben', module: 'timer', order: ['sort', true], label: (r) => r.title + ' · ' + r.cooldown_minutes + ' Min · ' + r.category,
    fields: [
      ['title', 'Aufgabe', 'text', { required: true, maxlength: 80 }], ['category', 'Kategorie', 'text', { required: true, maxlength: 30 }],
      ['cooldown_minutes', 'Wartezeit in Minuten (1 bis 10080)', 'number', { required: true, min: 1, max: 10080 }],
      ['sort', 'Reihenfolge (kleiner = weiter oben)', 'number', {}], ['note', 'Hinweis', 'text', { maxlength: 200 }],
    ],
  },
  calendar_entries: {
    title: 'Kalender-Termine', module: 'calendar', order: ['starts_at', false], label: (r) => r.title + ' · ' + fmtDate(r.starts_at),
    fields: [['title', 'Titel', 'text', { required: true, maxlength: 80 }], ['starts_at', 'Beginn', 'datetime', { required: true }], ['note', 'Hinweis', 'text', { maxlength: 300 }]],
  },
  polls: {
    title: 'Umfragen', module: 'polls', order: ['created_at', false], label: (r) => r.question + ' (' + r.options.length + ' Antworten)',
    fields: [['question', 'Frage', 'text', { required: true, maxlength: 200 }], ['options', 'Antworten', 'lines', {}], ['closes_at', 'Endet (leer = offen)', 'datetime', {}]],
  },
  announcements: {
    title: 'Ankündigungen', module: 'alerts', order: ['created_at', false], label: (r) => r.title,
    fields: [['title', 'Titel', 'text', { required: true, maxlength: 100 }], ['body', 'Text', 'textarea', { maxlength: 500 }], ['expires_at', 'Läuft ab (leer = nie)', 'datetime', {}]],
  },
};

/** Liest ein Formularfeld als Datenbankwert */
function readField(spec, input) {
  const [key, , type] = spec;
  if (type === 'checkbox') return input.checked;
  if (type === 'multi') return [...input.querySelectorAll('input:checked')].map((i) => i.value);
  if (type === 'lines') return input.value.split('\n').map((l) => l.trim()).filter(Boolean);
  if (type === 'number') return input.value === '' ? null : Number(input.value);
  if (type === 'datetime') return fromLocalInput(input.value);
  return input.value.trim();
}
function buildField(spec, row) {
  const [key, label, type, opt = {}] = spec;
  const val = row ? row[key] : undefined;
  let input;
  if (type === 'select') input = select(key, opt.options, val);
  else if (type === 'textarea') input = h('textarea', { rows: 3, maxlength: opt.maxlength, value: val || '' });
  else if (type === 'lines') input = h('textarea', { rows: 5, value: (val || []).join('\n'), placeholder: 'Eine Antwort pro Zeile (2 bis 8)' });
  else if (type === 'checkbox') {
    input = h('input', { type: 'checkbox', checked: !!val });
    return { input, node: h('label', { class: 'check' }, input, h('span', null, label)) };
  } else if (type === 'multi') {
    input = h('div', { class: 'row' }, Object.entries(opt.options).map(([k, l]) =>
      h('label', { class: 'check' }, h('input', { type: 'checkbox', value: k, checked: (val || []).includes(k) }), h('span', null, l))));
    return { input, node: h('fieldset', { class: 'card' }, h('legend', null, label), input) };
  } else if (type === 'datetime') input = h('input', { type: 'datetime-local', required: opt.required, value: val ? toLocalInput(val) : '' });
  else input = h('input', { type, required: opt.required, maxlength: opt.maxlength, min: opt.min, max: opt.max, step: opt.step, value: val === undefined || val === null ? '' : val, placeholder: type === 'url' ? 'https://…' : null });
  return { input, node: field(label, input) };
}

function contentEditor(table, redraw) {
  const cfg = CONTENT[table];
  const holder = h('div');
  const form = (row) => {
    const parts = cfg.fields.map((spec) => ({ spec, ...buildField(spec, row) }));
    return h('form', {
      class: 'stack card',
      onsubmit: (e) => {
        e.preventDefault();
        const data = {};
        parts.forEach((p) => { data[p.spec[0]] = readField(p.spec, p.input); });
        if ((table === 'events' || table === 'calendar_entries') && !data.starts_at) { notice('Bitte einen Starttermin angeben.', 'error'); return; }
        act(() => q(row ? G.sb.from(table).update(data).eq('id', row.id) : G.sb.from(table).insert(data)), 'Gespeichert.', redraw);
      },
    }, h('h4', null, row ? 'Bearbeiten' : 'Neu anlegen'), parts.map((p) => p.node),
    h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Speichern'),
      row ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: redraw }, 'Abbrechen') : null));
  };
  const load = async () => {
    const rows = await q(G.sb.from(table).select('*').order(cfg.order[0], { ascending: cfg.order[1] }).limit(200));
    holder.replaceChildren(
      moduleOn(cfg.module) ? null : h('p', { class: 'notice' }, 'Dieses Modul ist ausgeschaltet. Besucher sehen den Bereich nicht, du kannst ihn hier trotzdem pflegen.'),
      h('div', { id: 'edit-slot' }, form(null)),
      h('h4', { style: 'margin-top:24px' }, rows.length + ' Einträge'),
      rows.length ? h('ul', { class: 'list' }, rows.map((r) => h('li', null, h('span', null, cfg.label(r)),
        h('span', { class: 'actions' },
          h('button', { class: 'btn btn--small', type: 'button', onclick: () => { const slot = holder.querySelector('#edit-slot'); slot.replaceChildren(form(r)); slot.scrollIntoView({ behavior: 'smooth' }); } }, 'Bearbeiten'),
          h('button', { class: 'btn btn--small btn--red', type: 'button', onclick: () => { if (confirm('Wirklich löschen?')) act(() => q(G.sb.from(table).delete().eq('id', r.id)), 'Gelöscht.', redraw); } }, 'Löschen'))))) : empty('Noch nichts angelegt.'));
  };
  load().catch((e) => notice(e.message, 'error'));
  return holder;
}

/* ---------------------------------------------------------------- Tabs */
const ADMIN = {};

ADMIN.overview = async () => {
  const count = async (t, f) => {
    let query = G.sb.from(t).select('id', { count: 'exact', head: true });
    if (f) query = f(query);
    const { count: n, error } = await query;
    if (error) throw new Error(error.message);
    return n;
  };
  const [apps, members, events, parties, loans] = await Promise.all([
    count('applications', (x) => x.eq('status', 'offen')), count('members'), count('events', (x) => x.eq('status', 'geplant')),
    count('watchparties', (x) => x.gt('expires_at', nowIso())), count('loans', (x) => x.gt('ends_at', nowIso())),
  ]);
  const on = Object.keys(MODULES).filter(moduleOn).length;
  const tile = (n, text, href) => h('a', { class: 'tile', href, style: '--tile:#222' }, h('strong', null, String(n)), h('span', null, text));
  return h('div', null, h('div', { class: 'tiles' },
    tile(apps, 'offene Bewerbungen', '#/admin/applications'), tile(members, 'Mitglieder in der Liste', '#/admin/content/members'),
    tile(events, 'geplante Heists', '#/admin/content/events'), tile(parties, 'laufende Watchpartys', '#/admin/activity'),
    tile(loans, 'aktive Verleih-Buchungen', '#/admin/activity'), tile(on + ' / ' + Object.keys(MODULES).length, 'Module aktiv', '#/admin/modules')),
  h('p', { class: 'muted', style: 'margin-top:20px' }, 'Angemeldet als ' + G.profile.display_name + ' (' + USER_ROLES[G.profile.role] + ').'));
};

ADMIN.modules = async (redraw) => {
  const state = { ...G.settings.modules };
  const boxes = Object.entries(MODULES).map(([key, label]) => {
    const input = h('input', {
      type: 'checkbox', checked: !!state[key], role: 'switch',
      onchange: async () => {
        const next = { ...G.settings.modules, [key]: input.checked };
        try {
          const row = await q(G.sb.from('settings').update({ modules: next, updated_at: nowIso() }).eq('id', 1).select().single());
          G.settings = row;
          notice(label + (input.checked ? ' eingeschaltet.' : ' ausgeschaltet.'));
          buildNav();
        } catch (e) {
          input.checked = !input.checked;
          notice(e.message, 'error');
        }
      },
    });
    return h('label', { class: 'check check--box' }, input, h('span', null, label));
  });
  return h('div', null,
    h('p', { class: 'muted' }, 'Jeder Schalter wirkt sofort. Ausgeschaltete Module sind für Besucher und Mitglieder nicht mehr lesbar, das erzwingt die Datenbank selbst. Du und die Admins seht und pflegt sie weiter.'),
    h('div', { class: 'switch-list' }, boxes));
};

ADMIN.settings = async (redraw) => {
  const s = G.settings;
  const f = {
    crew_name: h('input', { value: s.crew_name, required: true, maxlength: 60 }),
    crew_tag: h('input', { value: s.crew_tag, required: true, maxlength: 4, pattern: '[A-Z0-9]{1,4}' }),
    crew_color: h('input', { type: 'color', value: s.crew_color }),
    ticker_text: h('input', { value: s.ticker_text, maxlength: 300 }),
    invite_url: h('input', { type: 'url', value: s.invite_url, placeholder: 'https://…' }),
    invite_label: h('input', { value: s.invite_label, maxlength: 30 }),
    registration_open: h('input', { type: 'checkbox', checked: s.registration_open }),
    bonus: h('textarea', { rows: 4, value: (s.weekly || {}).bonus || '' }),
    podium: h('input', { value: (s.weekly || {}).podium || '' }),
    gunvan: h('input', { value: (s.weekly || {}).gunvan || '' }),
    start: h('textarea', { rows: 6, value: (s.info || {}).start || '' }),
    rules: h('textarea', { rows: 8, value: (s.info || {}).rules || '' }),
    contacts: h('textarea', { rows: 5, value: (s.info || {}).contacts || '' }),
  };
  return h('form', {
    class: 'stack',
    onsubmit: (e) => {
      e.preventDefault();
      const patch = {
        crew_name: f.crew_name.value.trim(), crew_tag: f.crew_tag.value.trim().toUpperCase(), crew_color: f.crew_color.value,
        ticker_text: f.ticker_text.value.trim(), invite_url: f.invite_url.value.trim(), invite_label: f.invite_label.value.trim() || 'Community beitreten',
        registration_open: f.registration_open.checked,
        weekly: { bonus: f.bonus.value, podium: f.podium.value.trim(), gunvan: f.gunvan.value.trim() },
        info: { start: f.start.value, rules: f.rules.value, contacts: f.contacts.value },
        updated_at: nowIso(),
      };
      act(async () => { G.settings = await q(G.sb.from('settings').update(patch).eq('id', 1).select().single()); applyBranding(); }, 'Einstellungen gespeichert.', redraw);
    },
  },
  h('h3', null, 'Crew'), field('Crew-Name', f.crew_name), field('Crew-Tag (1–4 Zeichen, Großbuchstaben/Ziffern)', f.crew_tag), field('Crew-Farbe', f.crew_color),
  field('Community-Link (https, leer = ausblenden)', f.invite_url), field('Text des Buttons', f.invite_label),
  h('label', { class: 'check check--box' }, f.registration_open, h('span', null, 'Neue Registrierungen erlauben')),
  h('h3', null, 'Ticker & Wochen-Tracker'), field('Ticker-Text', f.ticker_text), field('2x/3x Boni (eine Zeile pro Bonus)', f.bonus),
  field('Casino-Podium', f.podium), field('Gun-Van', f.gunvan),
  h('h3', null, 'Infoseiten'), field('Erste Schritte', f.start), field('Crew-Regeln', f.rules), field('Ansprechpartner', f.contacts),
  h('p', { class: 'muted' }, 'Leere Felder zeigen den Beispieltext. Zeilenumbrüche werden übernommen.'),
  h('button', { class: 'btn' }, 'Alles speichern'));
};

ADMIN.users = async (redraw) => {
  const users = await q(G.sb.rpc('admin_list_users'));
  return h('div', null, h('p', { class: 'muted' }, 'Nur der Superadmin kann Rollen vergeben. Der letzte Superadmin lässt sich nicht herabstufen.'),
    h('div', { class: 'table-wrap' }, h('table', null,
      h('thead', null, h('tr', null, ['Name', 'E-Mail', 'Registriert', 'Rolle'].map((t) => h('th', null, t)))),
      h('tbody', null, users.map((u) => {
        const sel = select('role', USER_ROLES, u.role);
        sel.addEventListener('change', () => act(() => q(G.sb.from('profiles').update({ role: sel.value }).eq('id', u.id)), 'Rolle geändert.', redraw).then(() => {}));
        return h('tr', null, h('td', null, u.display_name), h('td', null, u.email), h('td', null, fmtDate(u.created_at)), h('td', null, sel));
      })))));
};

ADMIN.applications = async (redraw) => {
  const rows = await q(G.sb.from('applications').select('*, profiles(display_name)').order('created_at', { ascending: false }).limit(100));
  const open = rows.filter((r) => r.status === 'offen');
  const card = (a) => h('article', { class: 'card' },
    h('span', { class: 'tag tag--' + (a.status === 'offen' ? 'laeuft' : a.status === 'angenommen' ? 'ok' : 'abgesagt') }, a.status),
    h('h3', null, a.gamertag), h('p', { class: 'muted' }, PLATFORMS[a.platform] + ' · Level ' + a.level + ' · ' + a.discord + ' · ' + fmtDate(a.created_at)),
    paragraphs(a.strengths),
    a.status === 'offen' ? h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => act(() => q(G.sb.rpc('accept_application', { p_id: a.id })), 'Angenommen. Der Benutzer ist jetzt Mitglied.', redraw) }, 'Annehmen'),
      h('button', { class: 'btn btn--red', type: 'button', onclick: () => act(() => q(G.sb.from('applications').update({ status: 'abgelehnt' }).eq('id', a.id)), 'Abgelehnt.', redraw) }, 'Ablehnen')) : null);
  return h('div', null, h('h3', null, open.length + ' offen'), open.length ? h('div', { class: 'grid' }, open.map(card)) : empty('Keine offenen Bewerbungen.'),
    h('h3', { style: 'margin-top:30px' }, 'Bearbeitet'), h('div', { class: 'grid' }, rows.filter((r) => r.status !== 'offen').map(card)));
};

ADMIN.content = async (redraw, arg) => {
  const table = CONTENT[arg] ? arg : 'members';
  return h('div', null, h('nav', { class: 'tabs', 'aria-label': 'Inhalte' }, Object.entries(CONTENT).map(([k, c]) =>
    h('a', { href: '#/admin/content/' + k, 'aria-current': k === table ? 'page' : null }, c.title))),
  h('div', { style: 'margin-top:20px' }, contentEditor(table, redraw)));
};

ADMIN.activity = async (redraw) => {
  const [loans, parties, posts] = await Promise.all([
    q(G.sb.from('loans').select('*, garage(name), profiles(display_name)').gt('ends_at', nowIso()).order('starts_at')),
    q(G.sb.from('watchparties').select('*, profiles(display_name)').gt('expires_at', nowIso()).order('starts_at')),
    q(G.sb.from('help_posts').select('*, profiles(display_name)').order('created_at', { ascending: false }).limit(30)),
  ]);
  const reports = await q(G.sb.from('reports').select('*, profiles(display_name)').order('created_at', { ascending: false }).limit(50));
  const del = (table, id, text) => h('button', { class: 'btn btn--small btn--red', type: 'button', onclick: () => { if (confirm(text)) act(() => q(G.sb.from(table).delete().eq('id', id)), 'Entfernt.', redraw); } }, 'Entfernen');
  return h('div', null,
    h('h3', null, 'Verleih-Buchungen'), loans.length ? h('ul', { class: 'list' }, loans.map((l) => h('li', null,
      h('span', null, (l.garage ? l.garage.name : '?') + ' → ' + (l.profiles ? l.profiles.display_name : '?') + ' · ' + fmtDate(l.starts_at) + ' · ' + l.status), del('loans', l.id, 'Buchung entfernen?')))) : empty('Keine aktiven Buchungen.'),
    h('h3', { style: 'margin-top:24px' }, 'Watchpartys'), parties.length ? h('ul', { class: 'list' }, parties.map((p) => h('li', null,
      h('span', null, p.title + ' · Leiter: ' + (p.profiles ? p.profiles.display_name : '?')), del('watchparties', p.id, 'Watchparty beenden?')))) : empty('Keine laufende Watchparty.'),
    h('h3', { style: 'margin-top:24px' }, 'Meldungen (' + reports.filter((r) => r.status === 'neu').length + ' neu)'),
    reports.length ? h('div', { class: 'grid' }, reports.map((r) => h('article', { class: 'card' },
      h('span', { class: 'tag tag--' + (r.status === 'neu' ? 'laeuft' : 'ok') }, r.status), ' ', h('span', { class: 'tag' }, r.category),
      h('p', { class: 'muted' }, fmtDate(r.created_at) + ' · ' + (r.profiles ? r.profiles.display_name : 'anonym')), paragraphs(r.body),
      h('div', { class: 'actions' },
        r.status === 'neu' ? h('button', { class: 'btn btn--small', type: 'button', onclick: () => act(() => q(G.sb.from('reports').update({ status: 'bearbeitet' }).eq('id', r.id)), 'Erledigt.', redraw) }, 'Als bearbeitet markieren') : null,
        del('reports', r.id, 'Meldung löschen?'))))) : empty('Keine Meldungen.'),
    h('h3', { style: 'margin-top:24px' }, 'Hilfe-Gesuche'), posts.length ? h('ul', { class: 'list' }, posts.map((p) => h('li', null,
      h('span', null, HELP_KINDS[p.kind] + ' · ' + (p.profiles ? p.profiles.display_name : '?') + ' · ' + p.note), del('help_posts', p.id, 'Gesuch löschen?')))) : empty('Keine Gesuche.'));
};

ADMIN.tools = async (redraw) => {
  const demo = async () => {
    await q(G.sb.from('members').insert([
      { name: 'Nightfox', gamertag: 'Nightfox_77', platform: 'ps5', rank: 'Commissioner', level: 420, kd: 2.4, stars: 5, motw: true, badges: ['mastermind', 'heist'] },
      { name: 'Raven', gamertag: 'RavenAir', platform: 'pc', rank: 'Lieutenant', level: 310, kd: 1.8, stars: 4, badges: ['pilot'] },
      { name: 'Turbo', gamertag: 'TurboT', platform: 'xbox', rank: 'Muscle', level: 150, kd: 1.1, stars: 3, badges: ['racer'] },
    ]));
    await q(G.sb.from('events').insert({ title: 'Diamond Casino Heist (Demo)', starts_at: new Date(Date.now() + 2 * 86400000).toISOString(), payout: 2100000, description: 'Demo-Eintrag.' }));
    await q(G.sb.from('wanted').insert({ target: 'Demo-Zielperson', bounty: 250000, reason: 'Demo-Eintrag.' }));
  };
  const backup = async () => {
    const out = { exported: nowIso(), settings: G.settings };
    for (const t of ['members', 'events', 'garage', 'wanted', 'snapmatic', 'announcements']) out[t] = await q(G.sb.from(t).select('*'));
    const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    const a = h('a', { href: url, download: 'gta-crew-backup-' + new Date().toISOString().slice(0, 10) + '.json' });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return h('div', { class: 'grid' },
    h('div', { class: 'card' }, h('h3', null, 'Demo-Daten'), h('p', { class: 'muted' }, 'Legt drei Mitglieder, einen Heist und einen Eintrag bei Most Wanted an, damit du die Seiten gefüllt siehst.'),
      h('button', { class: 'btn', type: 'button', onclick: () => act(demo, 'Demo-Daten angelegt.') }, 'Demo-Daten einfügen')),
    h('div', { class: 'card' }, h('h3', null, 'Sicherung (JSON)'), h('p', { class: 'muted' }, 'Lädt Einstellungen und Inhalte als Datei herunter. Benutzerkonten und Passwörter sind nicht enthalten.'),
      h('button', { class: 'btn', type: 'button', onclick: () => act(backup, 'Sicherung erstellt.') }, 'Sicherung herunterladen')));
};

/* ------------------------------------------------------------ Einstieg */
PAGES.admin = {
  title: 'Admin-Bereich', text: 'Alles steuern, alles ein- und ausschalten.',
  async run(el, arg, redraw) {
    if (!G.user) { el.replaceChildren(loginHint('Der Admin-Bereich ist nur für die Leitung.')); return; }
    if (!can.admin()) { el.replaceChildren(h('p', { class: 'notice' }, 'Dafür fehlt dir die Berechtigung.')); return; }
    const [tabKey, sub] = String(arg || 'overview').split('/');
    const allowed = ADMIN_TABS.filter(([, , need]) => need === 'admin' || can.superadmin());
    const tab = allowed.find(([k]) => k === tabKey) || allowed[0];
    const body = h('div', { style: 'margin-top:24px' });
    el.replaceChildren(h('nav', { class: 'tabs', 'aria-label': 'Admin' }, allowed.map(([k, l]) =>
      h('a', { href: '#/admin/' + k, 'aria-current': k === tab[0] ? 'page' : null }, l))), body);
    // Beim Neuzeichnen eines Tabs bleibt die Navigation stehen
    const redrawTab = async () => { body.replaceChildren(await ADMIN[tab[0]](redrawTab, sub)); };
    try { await redrawTab(); } catch (e) { body.replaceChildren(h('p', { class: 'notice' }, 'Fehler: ' + e.message)); }
  },
};
