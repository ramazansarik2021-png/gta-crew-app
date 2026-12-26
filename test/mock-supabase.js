/* Test-Attrappe für supabase-js: Daten im Speicher, keine echte Datenbank, KEINE Prüfung der Zeilen-Sicherheit */
(function () {
  const uid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const iso = (h) => new Date(Date.now() + h * 3600000).toISOString();
  const db = {
    settings: [{ id: 1, crew_name: 'Test Crew', crew_tag: 'TST', crew_color: '#2ecc71', ticker_text: 'Testmeldung läuft', invite_url: '', invite_label: 'Community beitreten', registration_open: true, weekly: { bonus: '2x Heists', podium: 'Auto', gunvan: 'Rakete' }, info: {},
      modules: { ticker: true, members: true, leaderboard: true, heists: true, calc: true, garage: true, lending: true, wanted: true, snapmatic: true, weekly: true, help: true, watchparty: true, apply: true, info: true, alerts: true, timer: true, reports: true, polls: true, calendar: true, login_google: true, login_microsoft: true } }],
    profiles: [
      { id: uid(1), display_name: 'Boss', platform: 'ps5', role: 'superadmin', created_at: iso(-100) },
      { id: uid(2), display_name: 'Neuling', platform: 'pc', role: 'pending', created_at: iso(-50) },
      { id: uid(3), display_name: 'Mitglied', platform: 'ps5', role: 'member', created_at: iso(-60) }],
    members: [{ id: 'm1', name: 'Nightfox', gamertag: 'NF', platform: 'ps5', rank: 'Commissioner', level: 400, kd: 2.1, stars: 5, motw: true, badges: ['pilot'] }],
    events: [{ id: 'e1', title: 'Casino Heist', description: '', starts_at: iso(48), payout: 2000000, status: 'geplant' }],
    event_signups: [], garage: [{ id: 'g1', owner_id: uid(3), owner_name: 'Mitglied', name: 'Zentorno', plate: 'TST 1', platform: 'ps5', description: '', image_url: '', lendable: true }],
    loans: [], wanted: [], snapmatic: [], announcements: [], help_posts: [], help_helpers: [], watchparties: [], watch_viewers: [],
    timer_tasks: [{ id: 't1', title: 'Cayo Finale', category: 'Heists', cooldown_minutes: 144, note: '', sort: 10 }, { id: 't2', title: 'Tresor', category: 'Geschäfte', cooldown_minutes: 48, note: '', sort: 20 }],
    timer_done: [], calendar_entries: [{ id: 'c1', title: 'Crew-Treffen', starts_at: new Date(new Date().getFullYear(), new Date().getMonth(), 15, 20, 0).toISOString(), note: '' }], reports: [], polls: [{ id: 'p1', question: 'Welcher Heist?', options: ['Casino', 'Cayo'], closes_at: null, created_at: iso(-3) }], poll_votes: [],
    applications: [{ id: 'a1', user_id: uid(2), gamertag: 'Neuling', discord: 'neu#1', level: 50, platform: 'pc', strengths: 'Fahren', rules_accepted: true, status: 'offen', created_at: iso(-5) }],
  };
  const joins = { profiles: ['user_id', 'host_id', 'borrower_id', 'id'], garage: ['car_id'] };
  const log = (window.__calls = []);
  let session = null;
  const listeners = [];
  const emit = (ev) => listeners.forEach((l) => l(ev, session));
  const key = () => 'mock_user';
  try { const u = sessionStorage.getItem(key()); if (u) session = { user: { id: u, email: u === uid(1) ? 'boss@example.com' : 'x@example.com' } }; } catch (e) {}

  function builder(table) {
    const st = { op: 'select', filters: [], order: null, limit: null, single: false, maybe: false, head: false, count: false, payload: null, ret: false };
    const b = {
      select(cols, o) { if (st.op === 'select') { st.cols = cols; if (o && o.head) st.head = true; if (o && o.count) st.count = true; } else st.ret = true; return b; },
      insert(p) { st.op = 'insert'; st.payload = p; return b; },
      update(p) { st.op = 'update'; st.payload = p; return b; },
      upsert(p) { st.op = 'upsert'; st.payload = p; return b; },
      delete() { st.op = 'delete'; return b; },
      eq(k, v) { st.filters.push((r) => r[k] === v); return b; },
      gte(k, v) { st.filters.push((r) => r[k] >= v); return b; },
      lt(k, v) { st.filters.push((r) => r[k] < v); return b; },
      gt(k, v) { st.filters.push((r) => r[k] > v); return b; },
      in(k, v) { st.filters.push((r) => v.includes(r[k])); return b; },
      order(k, o) { st.order = [k, !(o && o.ascending === false)]; return b; },
      limit(n) { st.limit = n; return b; },
      single() { st.single = true; return b; },
      maybeSingle() { st.maybe = true; return b; },
      then(res, rej) { return run().then(res, rej); },
    };
    function embed(row) {
      const out = { ...row };
      const m = (st.cols || '').match(/(\w+)\(([^)]*)\)/g) || [];
      m.forEach((tok) => {
        const name = tok.split('(')[0];
        const fk = (joins[name] || []).find((k) => k in row && k !== 'id') || (name === 'profiles' ? 'id' : null);
        out[name] = (db[name] || []).find((x) => x.id === row[fk]) || null;
      });
      return out;
    }
    async function run() {
      await new Promise((r) => setTimeout(r, 5));
      log.push({ table, op: st.op, payload: st.payload });
      const rows = db[table];
      let data;
      if (st.op === 'insert' || st.op === 'upsert') {
        const list = Array.isArray(st.payload) ? st.payload : [st.payload];
        data = list.map((p) => { const row = { id: 'n' + Math.random().toString(36).slice(2, 8), created_at: iso(0), ...p }; rows.push(row); return row; });
        if (table === 'watchparties') data.forEach((r) => { r.starts_at = r.starts_at || iso(0); r.expires_at = new Date(new Date(r.starts_at).getTime() + 86400000).toISOString(); r.chat = true; });
        if (table === 'loans') data.forEach((r) => { r.ends_at = new Date(new Date(r.starts_at).getTime() + r.hours * 3600000).toISOString(); r.status = 'angefragt'; });
      } else {
        const hit = rows.filter((r) => st.filters.every((f) => f(r)));
        if (st.op === 'update') { hit.forEach((r) => Object.assign(r, st.payload)); data = hit; }
        else if (st.op === 'delete') { hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); data = hit; }
        else {
          data = hit.slice();
          if (st.order) data.sort((a, b) => (a[st.order[0]] > b[st.order[0]] ? 1 : -1) * (st.order[1] ? 1 : -1));
          if (st.limit) data = data.slice(0, st.limit);
          data = data.map(embed);
        }
      }
      if (st.head) return { data: null, count: data.length, error: null };
      if (st.single || st.maybe) return { data: data[0] || null, error: st.single && !data[0] ? { message: 'Keine Zeile' } : null };
      return { data, error: null };
    }
    return b;
  }

  const rpcs = {
    ensure_profile: () => null,
    poll_counts: ({ p_poll }) => { const c = {}; db.poll_votes.filter((v) => v.poll_id === p_poll).forEach((v) => { c[v.option] = (c[v.option] || 0) + 1; }); return Object.entries(c).map(([option, votes]) => ({ option: Number(option), votes })); },
    admin_list_users: () => db.profiles.map((p) => ({ ...p, email: p.display_name.toLowerCase() + '@example.com' })),
    accept_application: ({ p_id }) => { const a = db.applications.find((x) => x.id === p_id); a.status = 'angenommen'; db.profiles.find((p) => p.id === a.user_id).role = 'member'; return null; },
    loan_action: ({ p_loan, p_action }) => { const l = db.loans.find((x) => x.id === p_loan); if (p_action === 'confirm') l.status = 'bestaetigt'; else db.loans.splice(db.loans.indexOf(l), 1); return null; },
    request_loan: ({ p_car, p_start, p_hours }) => { db.loans.push({ id: 'l' + db.loans.length, car_id: p_car, borrower_id: session.user.id, starts_at: p_start, hours: p_hours, ends_at: new Date(new Date(p_start).getTime() + p_hours * 3600000).toISOString(), status: 'angefragt' }); return null; },
    handover_watchparty: ({ p_party, p_new_host }) => { db.watchparties.find((x) => x.id === p_party).host_id = p_new_host; return null; },
  };

  const client = {
    from: builder,
    rpc: async (name, args) => { log.push({ rpc: name, args }); try { return { data: rpcs[name](args || {}), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } },
    channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
    removeChannel: () => {},
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (cb) => { listeners.push(cb); return { data: { subscription: {} } }; },
      signInWithPassword: async ({ email, password }) => {
        const id = email.startsWith('boss') ? uid(1) : email.startsWith('neu') ? uid(2) : null;
        if (!id || password !== 'geheim123') return { data: null, error: { message: 'Invalid login credentials' } };
        session = { user: { id, email } }; try { sessionStorage.setItem(key(), id); } catch (e) {}
        emit('SIGNED_IN'); return { data: { session }, error: null };
      },
      signInWithOAuth: async ({ provider }) => { window.__oauth = provider; return { data: {}, error: null }; },
      signUp: async () => ({ data: { session: null }, error: null }),
      signOut: async () => { session = null; try { sessionStorage.removeItem(key()); } catch (e) {} emit('SIGNED_OUT'); return { error: null }; },
    },
  };
  window.supabase = { createClient: () => client };
  window.__db = db;
})();
