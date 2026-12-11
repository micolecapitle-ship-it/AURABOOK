// Aura Book admin. Everything here only works for accounts listed in the Supabase "admins" table;
// the real protection is in the database rules (see supabase/step3-admin.sql and step4-controls.sql), not in this page.

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const peso = n => '₱' + Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmtD = s => s ? pd(s).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const fmtT = ts => ts ? new Date(ts).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const localDay = ts => iso(new Date(ts));
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });   // YYYY-MM-DD in Philippine time, the same clock the database uses
const nights = b => Math.max(1, Math.round((pd(b.check_out) - pd(b.check_in)) / 864e5));

const STATUS = { received: 'Pending', confirmed: 'Confirmed', checked_in: 'Checked in', checked_out: 'Checked out', cancelled: 'Cancelled', closed: 'Closed' };
const ACTIVE = ['received', 'confirmed', 'checked_in'];   // bookings that hold a room
const NEXT = {
  received: [['confirmed', 'Confirm booking', 'primary'], ['cancelled', 'Cancel booking', 'danger']],
  confirmed: [['checked_in', 'Check in guest', 'gold'], ['cancelled', 'Cancel booking', 'danger']],
  checked_in: [['checked_out', 'Check out guest', 'primary']]
};
const badge = s => `<span class="badge b-${esc(s)}">${esc(STATUS[s] || s)}</span>`;
const PAYST = { unpaid: 'Unpaid', paid: 'Paid', refund_due: 'Refund due', refunded: 'Refunded' };
const PAYM = { card: 'Card', gcash: 'GCash' };
const CHARGE = { once: 'Once per booking', g: 'Per guest (one time)', n: 'Per night', gn: 'Per guest, per night', q: 'Custom quantity (guest picks how many)' };   // how an add-on is charged (needs step14-addon-charging.sql)
const payBadge = s => s ? `<span class="badge p-${esc(s)}">${esc(PAYST[s] || s)}</span>` : '';
const hasPay = () => S.bookings.length > 0 && 'pay_status' in S.bookings[0];   // false until step6-payment-status.sql is run
const FILTER0 = () => ({ q: '', status: '', pay: '', loc: '', from: '', to: '', out: '', sort: 'new', page: 1 });

const S = { user: null, bookings: [], rooms: [], guests: [], gmap: {}, addons: [], locs: [], settings: null, blackouts: [], log: [], logF: '',
  view: 'dashboard', loaded: null, needsStep4: false, f: FILTER0(), gq: '', cal: { loc: '', start: '' } };
const roomName = id => (S.rooms.find(r => r.id === id) || {}).name || id;
const addonName = id => (S.addons.find(a => a.id === id) || {}).name || id;
const addonLine = b => (b.addons || []).map(id => { const n = Number((b.addon_qty || {})[id]); return addonName(id) + (n > 1 ? ' × ' + n : ''); });   // "Spa session × 2"
const guestOf = b => S.gmap[b.user_id] || {};
const locNames = () => S.locs.length ? S.locs.map(l => l.name) : ['Manila', 'Cebu', 'Tagaytay'];
const allLocs = () => [...new Set([...locNames(), ...S.bookings.map(b => b.loc)])];
const activeLocs = () => S.locs.length ? S.locs.filter(l => l.active).map(l => l.name) : locNames();

function toast(m, bad) { const t = $('#toast'); t.textContent = m; t.className = bad ? 'err' : ''; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = 'none', bad ? 7000 : 3500); }
const field = (label, id, val, attrs = '') => `<div><label for="${id}">${label}</label><input id="${id}" value="${esc(val)}" ${attrs}></div>`;
const check = (label, id, on) => `<label class="sw"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span>${label}</span></label>`;

// ---------------- sign in / out ----------------
function showLogin(msg) {
  $('#shell').hidden = true; $('#login').hidden = false; closeModal();
  $('#l-err').textContent = msg || ''; $('#l-btn').disabled = false; $('#l-btn').textContent = 'Sign in';
  S.user = null; clearTimeout(idle.h);
  setTimeout(() => $('#l-email').focus(), 0);
}
$('#loginform').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#l-email').value.trim().toLowerCase(), pw = $('#l-pw').value, err = $('#l-err');
  err.textContent = '';
  if (!email || !pw) { err.textContent = 'Enter your email and password.'; return; }
  const b = $('#l-btn'); b.disabled = true; b.textContent = 'Signing in...';
  const { error } = await SB.auth.signInWithPassword({ email, password: pw });
  if (error) { b.disabled = false; b.textContent = 'Sign in'; err.textContent = /not confirmed/i.test(error.message) ? 'This email is not verified yet.' : /rate|too many/i.test(error.message) ? 'Too many attempts. Please wait a minute.' : 'Wrong email or password.'; return; }
  $('#l-pw').value = '';
  await enter();
});
async function enter(msg) {
  const { data } = await SB.auth.getSession(), s = data && data.session;
  if (!s) return showLogin(msg);
  const r = await SB.rpc('is_admin');
  if (r.error) { await SB.auth.signOut({ scope: 'local' }); return showLogin('Could not check admin access: ' + r.error.message + '. Has the admin SQL been run in Supabase?'); }
  if (r.data !== true) { await SB.auth.signOut({ scope: 'local' }); return showLogin('This account does not have admin access.'); }
  S.user = s.user;
  $('#login').hidden = true; $('#shell').hidden = false;
  $('#who').textContent = s.user.email;
  idle(); await loadAll(); route();
}
async function logout(msg) { try { await SB.auth.signOut({ scope: 'local' }); } catch (e) {} try { Object.keys(localStorage).filter(k => /^(sb-|aura-admin-auth)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {} showLogin(msg); }
$('#logout').addEventListener('click', () => logout());
SB.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && S.user) showLogin('You were signed out.'); });

// sign out after 30 minutes with no activity
function idle() {
  clearTimeout(idle.h);
  if (!S.user) return;
  idle.h = setTimeout(() => logout('You were signed out after 30 minutes of inactivity.'), 30 * 60 * 1000);
}
['click', 'keydown', 'mousemove', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { if (S.user) idle(); }, { passive: true }));

// ---------------- loading ----------------
// Reads every page of a table (the server returns at most 1000 rows per request).
async function fetchAll(make) {
  let out = [], from = 0;
  for (;;) {
    const { data, error } = await make().range(from, from + 999);
    if (error) return { error };
    out = out.concat(data || []);
    if (!data || data.length < 1000 || out.length >= 50000) return { data: out };
    from += 1000;
  }
}
const missing = e => e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || /does not exist|schema cache/i.test(e.message || ''));
async function loadAll() {
  const [b, r, g, ad, lo, st, bo, lg, pc] = await Promise.all([
    fetchAll(() => SB.from('bookings').select('*').order('created_at', { ascending: false }).order('ref')),
    SB.from('room_types').select('*').order('price'),
    SB.rpc('admin_guests'),
    SB.from('addons').select('*').order('sort').order('id'),
    SB.from('locations').select('*').order('sort').order('name'),
    SB.from('settings').select('*').eq('id', 1).maybeSingle(),
    SB.from('blackouts').select('*').order('from_date'),
    SB.from('legal_pages').select('*'),
    fetchAll(() => SB.from('profiles').select('id,privacy_consent_at').order('id'))
  ]);
  S.legal = lg.error ? null : (lg.data || []);   // null until step7-legal-pages.sql is run
  S.needsStep4 = [ad, lo, st, bo].some(x => missing(x.error));
  if (b.error) toast('Could not load bookings: ' + b.error.message, true); else S.bookings = b.data || [];
  if (r.error) toast('Could not load rooms: ' + r.error.message, true); else S.rooms = r.data || [];
  if (g.error) { if (!missing(g.error)) toast('Could not load guests: ' + g.error.message, true); } else { S.guests = g.data || []; S.gmap = Object.fromEntries(S.guests.map(x => [x.id, x])); }
  S.consentOn = !pc.error;   // false until step12-privacy-consent.sql is run
  if (S.consentOn) { const cm = Object.fromEntries((pc.data || []).map(x => [x.id, x.privacy_consent_at])); S.guests.forEach(x => { x.privacy_consent_at = cm[x.id] || null; }); }
  if (!ad.error) S.addons = ad.data || [];
  if (!lo.error) S.locs = lo.data || [];
  if (!st.error) S.settings = st.data || null;
  if (!bo.error) S.blackouts = bo.data || [];
  S.loaded = new Date();
  $('#updated').textContent = 'Updated ' + S.loaded.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
  const n = S.bookings.filter(x => x.status === 'received').length;
  const p = $('#n-pending'); p.hidden = !n; p.textContent = n;
}
async function refresh() { const b = $('#refresh'); b.disabled = true; await loadAll(); b.disabled = false; route(); }
$('#refresh').addEventListener('click', refresh);
setInterval(() => { if (S.user && S.view !== 'site' && S.view !== 'legal' && !document.hidden && $('#modal').hidden && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) refresh(); }, 90000);
const step4Notice = () => S.needsStep4 ? `<div class="note warn"><strong>One more setup step.</strong> Run <code>supabase/step4-controls.sql</code> in the Supabase SQL Editor to switch on the site controls, add-ons, blocked dates, guest blocking and activity log.</div>` : '';

// ---------------- routing ----------------
const TITLES = { dashboard: 'Dashboard', bookings: 'Bookings', calendar: 'Availability calendar', rooms: 'Rooms, rates & add-ons', guests: 'Guests', site: 'Website controls', legal: 'Terms & privacy', activity: 'Activity log' };
function route() {
  if (!S.user) return;
  const v = (location.hash || '#dashboard').slice(1);
  S.view = TITLES[v] ? v : 'dashboard';
  $('#title').textContent = TITLES[S.view];
  document.title = TITLES[S.view] + ' · Aura Book Admin';
  [...document.querySelectorAll('#nav a')].forEach(a => a.classList.toggle('on', a.dataset.view === S.view));
  $('#side').classList.remove('open');
  ({ dashboard: viewDashboard, bookings: viewBookings, calendar: viewCalendar, rooms: viewRooms, guests: viewGuests, site: viewSite, legal: viewLegal, activity: viewActivity })[S.view]();
}
window.addEventListener('hashchange', () => { closeModal(); route(); });
$('#burger').addEventListener('click', () => $('#side').classList.toggle('open'));
const go = (view, f) => { S.f = Object.assign(FILTER0(), f || {}); if (location.hash === '#' + view) route(); else location.hash = view; };

// ---------------- dashboard ----------------
function viewDashboard() {
  const t = today(), B = S.bookings, ym = t.slice(0, 7), st = S.settings;
  const pending = B.filter(b => b.status === 'received').sort((a, b) => String(a.created_at).localeCompare(b.created_at));
  const arrivals = B.filter(b => b.check_in === t && ['received', 'confirmed'].includes(b.status));
  const departures = B.filter(b => b.check_out === t && b.status === 'checked_in');
  const inhouse = B.filter(b => b.status === 'checked_in');
  const live = B.filter(b => !['cancelled', 'closed'].includes(b.status));
  const month = live.filter(b => b.created_at && localDay(b.created_at).slice(0, 7) === ym).reduce((s, b) => s + Number(b.total || 0), 0);
  const stock = S.rooms.reduce((s, r) => s + Number(r.stock || 0), 0);
  const occ = activeLocs().map(loc => {
    const used = B.filter(b => b.loc === loc && ACTIVE.includes(b.status) && b.check_in <= t && t < b.check_out).length;
    const pct = stock ? Math.min(100, Math.round(used / stock * 100)) : 0;
    return `<div class="occ"><div class="t"><span>${esc(loc)}</span><span>${used} of ${stock} rooms · ${pct}%</span></div><div class="bar"><i style="width:${pct}%"></i></div></div>`;
  }).join('');
  // last 6 months of booked value (by the day the booking was made)
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return { key: iso(d).slice(0, 7), label: d.toLocaleDateString('en-PH', { month: 'short' }), v: 0, n: 0 }; });
  live.forEach(b => { const m = months.find(x => b.created_at && localDay(b.created_at).slice(0, 7) === x.key); if (m) { m.v += Number(b.total || 0); m.n++; } });
  const maxV = Math.max(1, ...months.map(m => m.v));
  const chart = `<div class="chart">${months.map(m => `<div class="col" title="${esc(m.label)}: ${peso(m.v)} from ${m.n} booking(s)"><div class="v">${m.v ? '₱' + Math.round(m.v / 1000) + 'k' : ''}</div><div class="b"><i style="height:${Math.round(m.v / maxV * 100)}%"></i></div><div class="x">${esc(m.label)}</div></div>`).join('')}</div>`;
  // insights over the last 90 days
  const since = iso(addD(new Date(), -90)), recent = B.filter(b => b.created_at && localDay(b.created_at) >= since);
  const canc = recent.filter(b => b.status === 'cancelled').length, kept = recent.filter(b => b.status !== 'cancelled' && b.status !== 'closed');
  const avg = kept.length ? kept.reduce((s, b) => s + Number(b.total || 0), 0) / kept.length : 0;
  const avgN = kept.length ? kept.reduce((s, b) => s + nights(b), 0) / kept.length : 0;
  const byType = {}; kept.forEach(b => byType[b.type] = (byType[b.type] || 0) + 1);
  const top = Object.entries(byType).sort((a, b) => b[1] - a[1])[0];
  const byLoc = {}; kept.forEach(b => byLoc[b.loc] = (byLoc[b.loc] || 0) + 1);
  const topLoc = Object.entries(byLoc).sort((a, b) => b[1] - a[1])[0];
  const waitH = pending.length ? Math.round((Date.now() - new Date(pending[0].created_at)) / 36e5) : 0;
  const item = (b, extra) => `<div class="it"><div class="m"><strong>${esc(b.guest)}</strong><span class="mute small">${esc(b.ref)} · ${esc(b.loc)} · ${esc(roomName(b.type))} · ${fmtD(b.check_in)} to ${fmtD(b.check_out)}</span></div>${extra || ''}<button class="btn sm" data-act="open" data-ref="${esc(b.ref)}">View</button></div>`;
  const list = (arr, empty, extra) => arr.length ? `<div class="list">${arr.slice(0, 8).map(b => item(b, extra && extra(b))).join('')}</div>` : `<div class="empty">${empty}</div>`;
  const nowBlocked = S.blackouts.filter(x => x.from_date <= t && t <= x.to_date);
  const flags = [];
  if (st && !st.bookings_open) flags.push(['bad', 'Online booking is <strong>paused</strong>. Guests cannot book.']);
  if (st && st.banner_on) flags.push(['', 'A banner message is showing on the website: “' + esc(st.banner_text) + '”']);
  if (nowBlocked.length) flags.push(['', nowBlocked.length + ' blocked date range(s) active today.']);
  const refunds = hasPay() ? B.filter(b => b.pay_status === 'refund_due') : [];
  if (refunds.length) flags.push(['bad', `${refunds.length} cancelled booking(s) are waiting for a refund (${peso(refunds.reduce((t2, b) => t2 + Number(b.total || 0), 0))}).`, 'refund']);
  if (waitH >= 24) flags.push(['bad', `The oldest pending booking has been waiting ${waitH} hours.`]);
  $('#view').innerHTML = step4Notice() + (flags.length ? `<div class="flags">${flags.map(f => f[2] === 'refund' ? `<a href="#bookings" class="flag ${f[0]}" data-act="gopay" data-pay="refund_due">${f[1]}</a>` : `<a href="#site" class="flag ${f[0]}">${f[1]}</a>`).join('')}</div>` : '') + `
  <div class="stats">
    <button class="stat" data-act="goto" data-status="received"><div class="n">${pending.length}</div><div class="l">Pending bookings</div></button>
    <button class="stat" data-act="goto" data-status="arriving" data-from="${t}" data-until="${t}"><div class="n">${arrivals.length}</div><div class="l">Arrivals today</div></button>
    <button class="stat" data-act="goto" data-status="checked_in" data-out="${t}"><div class="n">${departures.length}</div><div class="l">Departures today</div></button>
    <button class="stat" data-act="goto" data-status="checked_in"><div class="n">${inhouse.length}</div><div class="l">Guests in house</div></button>
    <div class="stat" style="cursor:default"><div class="n">${peso(month)}</div><div class="l">Booked this month</div></div>
    <button class="stat" data-act="goto" data-status=""><div class="n">${B.length}</div><div class="l">Total bookings</div></button>
  </div>
  <div class="grid2">
    <div class="card"><h2>Needs your attention (${pending.length})</h2>${list(pending, 'No pending bookings. All caught up.', b => `<button class="btn sm primary" data-act="status" data-ref="${esc(b.ref)}" data-to="confirmed">Confirm</button>`)}</div>
    <div class="card"><h2>Occupancy today</h2>${occ || '<div class="empty">No data yet.</div>'}<div class="note">Counts pending, confirmed and checked-in bookings that include today. Rooms per location: ${stock}.</div></div>
  </div>
  <div class="grid2">
    <div class="card"><h2>Booked value, last 6 months</h2>${chart}<div class="note">By the day the booking was made. Cancelled bookings are left out.</div></div>
    <div class="card"><h2>Insights, last 90 days</h2><dl class="kv tight">
      <dt>Bookings made</dt><dd>${recent.length}</dd>
      <dt>Cancelled</dt><dd>${canc} (${recent.length ? Math.round(canc / recent.length * 100) : 0}%)</dd>
      <dt>Average booking</dt><dd>${peso(avg)}</dd>
      <dt>Average stay</dt><dd>${avgN ? avgN.toFixed(1) + ' nights' : '-'}</dd>
      <dt>Most booked room</dt><dd>${top ? esc(roomName(top[0])) + ' (' + top[1] + ')' : '-'}</dd>
      <dt>Busiest location</dt><dd>${topLoc ? esc(topLoc[0]) + ' (' + topLoc[1] + ')' : '-'}</dd>
      <dt>Guests signed up</dt><dd>${S.guests.length}</dd></dl></div>
  </div>
  <div class="grid2">
    <div class="card"><h2>Arrivals today (${arrivals.length})</h2>${list(arrivals, 'No arrivals today.')}</div>
    <div class="card"><h2>Departures today (${departures.length})</h2>${list(departures, 'No departures today.')}</div>
  </div>`;
}

// ---------------- bookings ----------------
function filtered() {
  const f = S.f, q = f.q.trim().toLowerCase();
  let a = S.bookings.filter(b => {
    if (f.status === 'arriving') { if (!['received', 'confirmed'].includes(b.status)) return false; }
    else if (f.status && b.status !== f.status) return false;
    if (f.pay && b.pay_status !== f.pay) return false;
    if (f.loc && b.loc !== f.loc) return false;
    if (f.from && b.check_in < f.from) return false;
    if (f.to && b.check_in > f.to) return false;
    if (f.out && b.check_out !== f.out) return false;
    if (q) { const g = guestOf(b); if (![b.ref, b.group_ref, b.guest, b.phone, g.email, b.room_no].some(x => String(x || '').toLowerCase().includes(q))) return false; }
    return true;
  });
  if (f.sort === 'checkin') a = a.slice().sort((x, y) => x.check_in.localeCompare(y.check_in));
  return a;
}
function viewBookings() {
  const f = S.f;
  $('#view').innerHTML = `
  <div class="tools">
    <div class="grow"><label for="f-q">Search</label><input id="f-q" placeholder="Reference, guest, phone, email, room" value="${esc(f.q)}"></div>
    <div><label for="f-status">Status</label><select id="f-status"><option value="">All</option><option value="arriving" ${f.status === 'arriving' ? 'selected' : ''}>Pending or confirmed</option>${Object.keys(STATUS).map(k => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${STATUS[k]}</option>`).join('')}</select></div>
    ${hasPay() ? `<div><label for="f-pay">Payment</label><select id="f-pay"><option value="">All</option>${Object.keys(PAYST).map(k => `<option value="${k}" ${f.pay === k ? 'selected' : ''}>${PAYST[k]}</option>`).join('')}</select></div>` : ''}
    <div><label for="f-loc">Location</label><select id="f-loc"><option value="">All</option>${allLocs().map(l => `<option ${f.loc === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
    <div><label for="f-from">Check-in from</label><input id="f-from" type="date" value="${esc(f.from)}"></div>
    <div><label for="f-to">Check-in to</label><input id="f-to" type="date" value="${esc(f.to)}"></div>
    <div><label for="f-sort">Sort</label><select id="f-sort"><option value="new" ${f.sort === 'new' ? 'selected' : ''}>Newest booked</option><option value="checkin" ${f.sort === 'checkin' ? 'selected' : ''}>Check-in date</option></select></div>
    <div class="fit"><button class="btn" data-act="clear">Clear</button> <button class="btn" data-act="csv">Export CSV</button></div>
  </div>${f.out ? `<div class="note" style="margin:0 0 12px">Showing guests checking out on ${fmtD(f.out)}.</div>` : ''}<div id="bk-res"></div>`;
  [['f-q', 'q'], ['f-status', 'status'], ['f-pay', 'pay'], ['f-loc', 'loc'], ['f-from', 'from'], ['f-to', 'to'], ['f-sort', 'sort']].forEach(([id, k]) =>
    { const el = $('#' + id); if (el) el.addEventListener('input', e => { S.f[k] = e.target.value; S.f.page = 1; drawBookings(); }); });
  drawBookings();
}
const PER = 20;
// Rooms booked together by one guest share a group reference (needs step 16; empty for single-room bookings).
const groupOf = b => b.group_ref ? S.bookings.filter(x => x.group_ref === b.group_ref) : [];
function drawBookings() {
  const all = filtered(), pages = Math.max(1, Math.ceil(all.length / PER));
  S.f.page = Math.min(S.f.page, pages);
  const rows = all.slice((S.f.page - 1) * PER, S.f.page * PER);
  $('#bk-res').innerHTML = all.length ? `<div class="twrap"><table><thead><tr><th>Reference</th><th>Guest</th><th>Location</th><th>Room</th><th>Stay</th><th class="num">Total</th><th>Payment</th><th>Status</th><th>Room no.</th></tr></thead><tbody>${
    rows.map(b => `<tr class="click" data-act="open" data-ref="${esc(b.ref)}"><td><strong>${esc(b.ref)}</strong><span class="sub">${esc(fmtT(b.created_at))}</span>${b.group_ref ? `<span class="sub">Group ${esc(b.group_ref)} · ${groupOf(b).length} rooms</span>` : ''}</td>
    <td>${esc(b.guest)}${b.admin_note ? ' <span title="Has an internal note">📝</span>' : ''}<span class="sub">${esc(b.phone)}</span></td><td>${esc(b.loc)}</td><td>${esc(roomName(b.type))}<span class="sub">${esc(b.guests)} guest(s)</span></td>
    <td>${fmtD(b.check_in)}<span class="sub">to ${fmtD(b.check_out)} · ${nights(b)} night(s)</span></td><td class="num">${peso(b.total)}</td><td>${payBadge(b.pay_status)}<span class="sub">${esc(PAYM[b.pay] || b.pay)}</span></td><td>${badge(b.status)}</td><td>${esc(b.room_no || '-')}</td></tr>`).join('')
  }</tbody></table></div><div class="pager"><span class="mute small">${all.length} booking(s)</span><button class="btn sm" data-act="page" data-d="-1" ${S.f.page <= 1 ? 'disabled' : ''}>Prev</button><span class="small">Page ${S.f.page} of ${pages}</span><button class="btn sm" data-act="page" data-d="1" ${S.f.page >= pages ? 'disabled' : ''}>Next</button></div>`
    : '<div class="card"><div class="empty">No bookings match.</div></div>';
}

// ---------------- booking details ----------------
function modal(html) { const m = $('#modal'); $('#modalbox').innerHTML = html; m.hidden = false; const f = $('#modalbox').querySelector('input,select,button'); if (f) f.focus(); }
function closeModal() { $('#modal').hidden = true; $('#modalbox').innerHTML = ''; }
$('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function openBooking(ref) {
  const b = S.bookings.find(x => x.ref === ref); if (!b) return;
  const g = guestOf(b), acts = NEXT[b.status] || [], done = ['cancelled', 'closed', 'checked_out'].includes(b.status);
  const adds = addonLine(b).join(', ') || 'None';
  modal(`<h2>Booking ${esc(b.ref)} ${badge(b.status)}</h2>
  <dl class="kv">
    <dt>Guest</dt><dd>${esc(b.guest)}${g.blocked ? ' <span class="badge b-cancelled">Blocked guest</span>' : ''}${g.id ? ` <button class="btn sm" data-act="opguest" data-id="${esc(g.id)}">Guest profile</button>` : ''}</dd>
    <dt>Email</dt><dd>${g.email ? `<a href="mailto:${esc(g.email)}">${esc(g.email)}</a>` : '-'}</dd>
    <dt>Phone</dt><dd>${esc(b.phone)}</dd>
    <dt>Location</dt><dd>${esc(b.loc)}</dd>
    ${b.group_ref ? `<dt>Group booking</dt><dd>${esc(b.group_ref)} · ${groupOf(b).length} rooms, ${peso(groupOf(b).reduce((a, x) => a + Number(x.total || 0), 0))} in total<div class="mute small" style="margin-top:4px">Other rooms: ${groupOf(b).filter(x => x.ref !== b.ref).map(x => `<button class="btn sm" data-act="open" data-ref="${esc(x.ref)}">${esc(x.ref)} · ${esc(roomName(x.type))} ${badge(x.status)}</button>`).join(' ') || 'none'}</div></dd>` : ''}
    <dt>Room type</dt><dd>${esc(roomName(b.type))} · ${esc(b.guests)} guest(s)</dd>
    <dt>Stay</dt><dd>${fmtD(b.check_in)} to ${fmtD(b.check_out)} (${nights(b)} night(s)), check-in from ${esc(String(b.check_in_time || '').slice(0, 5))}</dd>
    <dt>Add-ons</dt><dd>${esc(adds)}</dd>
    <dt>Payment</dt><dd>${esc(PAYM[b.pay] || b.pay)} (demo) ${payBadge(b.pay_status)}</dd>
    <dt>Total</dt><dd><strong>${peso(b.total)}</strong> (VAT included, worked out by the database when the booking was made)</dd>
    <dt>Booked on</dt><dd>${esc(fmtT(b.created_at))}</dd>
    ${b.status === 'cancelled' ? `<dt>Cancelled</dt><dd>${esc(fmtT(b.cancelled_at))} by ${esc(b.cancelled_by || 'unknown')}</dd>` : ''}
  </dl>
  <div class="rowf"><div><label for="m-room">Room number</label><input id="m-room" maxlength="10" value="${esc(b.room_no || '')}" placeholder="e.g. 204" ${done ? 'disabled' : ''}></div>
  <button class="btn" data-act="saveroom" data-ref="${esc(b.ref)}" ${done ? 'disabled' : ''}>Save room</button></div>
  ${'pay_status' in b ? `<div class="rowf"><div><label for="m-pay">Payment status</label><select id="m-pay">${Object.keys(PAYST).map(k => `<option value="${k}" ${b.pay_status === k ? 'selected' : ''}>${PAYST[k]}</option>`).join('')}</select></div>
  <button class="btn" data-act="savepay" data-ref="${esc(b.ref)}">Save payment</button></div>
  ${b.pay_status === 'refund_due' ? '<div class="note warn">This booking was cancelled after it was paid. Return the money to the guest, then set the status to <strong>Refunded</strong>.</div>' : ''}` : ''}
  <label for="m-note">Internal note (guests never see this)</label>
  <textarea id="m-note" rows="3" maxlength="1000" placeholder="Special requests, phone calls, anything staff should know">${esc(b.admin_note || '')}</textarea>
  <div style="margin-top:6px"><button class="btn sm" data-act="savenote" data-ref="${esc(b.ref)}">Save note</button></div>
  <div class="fe" id="m-err" role="alert"></div>
  <div class="mfoot"><button class="btn" data-act="close">Close</button>${acts.map(([to, label, cls]) => `<button class="btn ${cls}" data-act="status" data-ref="${esc(b.ref)}" data-to="${to}">${label}</button>`).join('')}</div>`);
}
async function setStatus(ref, to) {
  const b = S.bookings.find(x => x.ref === ref); if (!b) return;
  if (to === 'checked_in' && !b.room_no) { const e = $('#m-err'); if (e) e.textContent = 'Assign a room number first, then check the guest in.'; else { toast('Assign a room number first.', true); openBooking(ref); } return; }
  if (to === 'checked_in' && today() < b.check_in) { const m = 'Too early: this guest arrives on ' + fmtD(b.check_in) + '. Check-in opens on that date.', e = $('#m-err'); if (e) e.textContent = m; else { toast(m, true); openBooking(ref); } return; }
  if (to === 'checked_in' && today() >= b.check_out) { const e = $('#m-err'); if (e) e.textContent = 'This stay already ended. It cannot be checked in now.'; else toast('This stay already ended.', true); return; }
  if (to === 'cancelled' && !confirm('Cancel booking ' + ref + '? The room becomes available again.')) return;
  const { data, error } = await SB.from('bookings').update({ status: to }).eq('ref', ref).select('ref');
  if (error || !data || !data.length) return toast('Could not update: ' + (error ? error.message : 'no permission. Is this account an admin?'), true);
  await loadAll(); toast('Booking ' + ref + ' is now ' + STATUS[to].toLowerCase() + '.');
  if (!$('#modal').hidden) openBooking(ref);
  route();
}
async function saveRoom(ref) {
  const b = S.bookings.find(x => x.ref === ref), v = $('#m-room').value.trim().toUpperCase(), err = $('#m-err');
  err.textContent = '';
  if (v && !/^[A-Z0-9-]{1,10}$/.test(v)) { err.textContent = 'Use letters, numbers or dashes only.'; return; }
  if (!v && b.status === 'checked_in') { err.textContent = 'A checked-in guest needs a room number.'; return; }
  const clash = v && S.bookings.find(o => o.ref !== ref && o.loc === b.loc && o.room_no === v && ACTIVE.includes(o.status) && o.check_in < b.check_out && b.check_in < o.check_out);
  if (clash) { err.textContent = `Room ${v} is already assigned to ${clash.guest} (${clash.ref}) for overlapping dates.`; return; }
  const { data, error } = await SB.from('bookings').update({ room_no: v || null }).eq('ref', ref).select('ref');
  if (error || !data || !data.length) { err.textContent = 'Could not save: ' + (error ? error.message : 'no permission'); return; }
  b.room_no = v || null; toast(v ? 'Room ' + v + ' assigned.' : 'Room number cleared.'); route();
}
async function savePay(ref) {
  const b = S.bookings.find(x => x.ref === ref), v = $('#m-pay').value, err = $('#m-err');
  err.textContent = '';
  if (!b || v === b.pay_status) { err.textContent = 'Pick a different payment status first.'; return; }
  const { data, error } = await SB.from('bookings').update({ pay_status: v }).eq('ref', ref).select('ref');
  if (error || !data || !data.length) { err.textContent = 'Could not save: ' + (error ? error.message : 'no permission. Has step6-payment-status.sql been run?'); return; }
  b.pay_status = v; toast('Payment marked ' + PAYST[v].toLowerCase() + '.'); route(); openBooking(ref);
}
async function saveNote(ref) {
  const b = S.bookings.find(x => x.ref === ref), v = $('#m-note').value.trim(), err = $('#m-err');
  err.textContent = '';
  const { data, error } = await SB.from('bookings').update({ admin_note: v || null }).eq('ref', ref).select('ref');
  if (error || !data || !data.length) { err.textContent = 'Could not save the note: ' + (error ? error.message : 'no permission. Has step4-controls.sql been run?'); return; }
  b.admin_note = v || null; toast('Note saved.'); route();
}

// ---------------- availability calendar ----------------
function viewCalendar() {
  const locs = activeLocs();
  if (!S.cal.loc || !locs.includes(S.cal.loc)) S.cal.loc = locs[0];
  if (!S.cal.start) S.cal.start = today();
  const days = Array.from({ length: 14 }, (_, i) => iso(addD(pd(S.cal.start), i)));
  const used = (type, day) => S.bookings.filter(b => b.loc === S.cal.loc && b.type === type && ACTIVE.includes(b.status) && b.check_in <= day && day < b.check_out).length;
  const blocked = (type, day) => S.blackouts.find(x => (!x.loc || x.loc === S.cal.loc) && (!x.type || x.type === type) && x.from_date <= day && day <= x.to_date);
  const head = days.map(d => { const dt = pd(d); return `<th class="num cal_h ${d === today() ? 'today' : ''}">${dt.toLocaleDateString('en-PH', { weekday: 'short' })}<br>${dt.getDate()}/${dt.getMonth() + 1}</th>`; }).join('');
  const rows = S.rooms.map(r => `<tr><td><strong>${esc(r.name)}</strong><span class="sub">${esc(r.stock)} room(s)</span></td>${days.map(d => {
    const u = used(r.id, d), bl = blocked(r.id, d), full = u >= r.stock && r.stock > 0, pct = r.stock ? u / r.stock : 0;
    const cls = bl ? 'c_block' : full ? 'c_full' : pct >= .5 ? 'c_busy' : u ? 'c_some' : 'c_free';
    return `<td class="cal_c ${cls}" ${bl ? `title="Blocked: ${esc(bl.reason || 'no reason given')}"` : ''}><button data-act="calday" data-day="${d}" data-type="${esc(r.id)}">${bl ? '✕' : u + '/' + r.stock}</button></td>`;
  }).join('')}</tr>`).join('');
  $('#view').innerHTML = `<div class="tools">
    <div><label for="c-loc">Location</label><select id="c-loc">${locs.map(l => `<option ${l === S.cal.loc ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
    <div><label for="c-start">Start date</label><input id="c-start" type="date" value="${esc(S.cal.start)}"></div>
    <div class="fit"><button class="btn" data-act="calnav" data-d="-14">« 2 weeks</button> <button class="btn" data-act="calnav" data-d="0">Today</button> <button class="btn" data-act="calnav" data-d="14">2 weeks »</button></div></div>
  <div class="twrap"><table class="cal"><thead><tr><th>Room type</th>${head}</tr></thead><tbody>${rows || '<tr><td class="empty">No room types.</td></tr>'}</tbody></table></div>
  <div class="note">Each cell is rooms in use / rooms of that type at ${esc(S.cal.loc)} on that night (pending, confirmed and checked-in bookings). <span class="lg c_free">free</span> <span class="lg c_some">some booked</span> <span class="lg c_busy">half or more</span> <span class="lg c_full">full</span> <span class="lg c_block">blocked</span>. Click a cell to see its bookings. Block dates under Website controls.</div>`;
  $('#c-loc').addEventListener('input', e => { S.cal.loc = e.target.value; viewCalendar(); });
  $('#c-start').addEventListener('input', e => { if (e.target.value) { S.cal.start = e.target.value; viewCalendar(); } });
}
function openDay(day, type) {
  const list = S.bookings.filter(b => b.loc === S.cal.loc && b.type === type && ACTIVE.includes(b.status) && b.check_in <= day && day < b.check_out);
  modal(`<h2>${esc(roomName(type))} · ${esc(S.cal.loc)} · ${fmtD(day)}</h2><div class="list" style="margin-top:12px">${list.length ? list.map(b => `<div class="it"><div class="m"><strong>${esc(b.guest)}</strong><span class="mute small">${esc(b.ref)} · ${fmtD(b.check_in)} to ${fmtD(b.check_out)} · room ${esc(b.room_no || 'not assigned')}</span></div>${badge(b.status)}<button class="btn sm" data-act="open" data-ref="${esc(b.ref)}">View</button></div>`).join('') : '<div class="empty">No bookings that night.</div>'}</div><div class="mfoot"><button class="btn" data-act="close">Close</button></div>`);
}

// ---------------- rooms, rates & add-ons ----------------
// ---- room photos: resized in the browser, stored in Supabase Storage (bucket room-images) ----
const hasImg = () => S.rooms.length > 0 && 'image_url' in S.rooms[0];   // false until step8-room-images.sql is run
let RP = { blob: null, url: '', remove: false };                       // the photo being picked in the Edit room window
async function resizeImage(file, max = 1200) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Choose a JPG, PNG or WebP picture.');
  if (file.size > 15 * 1024 * 1024) throw new Error('That picture is too big (15 MB at most).');
  let bmp; try { bmp = await createImageBitmap(file); } catch (e) { throw new Error('That file could not be read as a picture.'); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Could not process that picture.')), 'image/jpeg', 0.82));
}
async function uploadRoomPhoto(id) {
  const path = `${id}-${Date.now()}.jpg`;
  const { error } = await SB.storage.from('room-images').upload(path, RP.blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) return { error };
  return { path, url: SB.storage.from('room-images').getPublicUrl(path).data.publicUrl };
}
async function dropRoomPhoto(path) { if (path) { try { await SB.storage.from('room-images').remove([path]); } catch (e) { /* an old file left behind is harmless */ } } }

function viewRooms() {
  $('#view').innerHTML = step4Notice() + `<div class="tools"><div class="fit"><button class="btn primary" data-act="newroom">Add room type</button></div></div>
  <div class="twrap"><table><thead><tr><th>Room type</th><th>Code</th><th class="num">Max guests</th><th class="num">Price / night</th><th class="num">Rooms per location</th><th></th></tr></thead><tbody>${
    S.rooms.map(r => `<tr><td>${r.image_url ? `<img class="thumb" src="${esc(r.image_url)}" alt="">` : ''}<strong>${esc(r.name)}</strong></td><td>${esc(r.id)}</td><td class="num">${esc(r.max_guests)}</td><td class="num">${peso(r.price)}</td><td class="num">${esc(r.stock)}</td><td class="num"><button class="btn sm" data-act="editroom" data-id="${esc(r.id)}">Edit</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No room types yet.</td></tr>'
  }</tbody></table></div>
  <div class="note">Changes show on the guest website right away. Bookings already made keep the price they were booked at. "Rooms per location" is how many of that type each hotel location has. Set it to 0 to stop selling a room type.</div>
  <div class="tools" style="margin-top:26px"><div class="fit"><h2 style="font-size:16px">Add-ons</h2></div><div class="fit" style="margin-left:auto"><button class="btn primary" data-act="newaddon" ${S.needsStep4 ? 'disabled' : ''}>Add an add-on</button></div></div>
  <div class="twrap"><table><thead><tr><th>Add-on</th><th>Code</th><th class="num">Price</th><th>Charged</th><th>On website</th><th></th></tr></thead><tbody>${
    S.addons.map(a => `<tr><td><strong>${esc(a.name)}</strong></td><td>${esc(a.id)}</td><td class="num">${peso(a.price)}</td><td>${esc(CHARGE[a.per] || 'Once per booking')}${a.per === 'q' && a.max_qty ? ' (up to ' + esc(a.max_qty) + ')' : ''}</td><td>${a.active ? '<span class="badge b-checked_in">Shown</span>' : '<span class="badge b-closed">Hidden</span>'}</td><td class="num"><button class="btn sm" data-act="editaddon" data-id="${esc(a.id)}">Edit</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No add-ons loaded.</td></tr>'
  }</tbody></table></div>`;
}
function roomForm(id) {
  const r = S.rooms.find(x => x.id === id) || {}, isNew = !id;
  if (RP.url) URL.revokeObjectURL(RP.url);
  RP = { blob: null, url: '', remove: false };
  modal(`<h2>${isNew ? 'Add room type' : 'Edit ' + esc(r.name)}</h2>
  <div class="two">${field('Name', 'r-name', r.name || '', 'maxlength="40" placeholder="Deluxe Room"')}${field('Code', 'r-id', r.id || '', `maxlength="12" placeholder="dlx" ${isNew ? '' : 'disabled'}`)}
  ${field('Max guests', 'r-max', r.max_guests == null ? 2 : r.max_guests, 'type="number" min="1" max="20"')}${field('Price per night (₱)', 'r-price', r.price || '', 'type="number" min="1" step="0.01"')}
  ${field('Rooms per location', 'r-stock', r.stock == null ? 1 : r.stock, 'type="number" min="0" max="999"')}</div>
  ${hasImg() ? `<label>Photo shown on the website</label>
  <div class="rimg_row"><div class="rimg" id="r-prev">${r.image_url ? `<img src="${esc(r.image_url)}" alt="">` : '<span>No photo set. The website uses its built-in picture for this room, if it has one.</span>'}</div>
  <div><input type="file" id="r-img" accept="image/jpeg,image/png,image/webp">
  <div class="note" style="margin-top:8px">JPG, PNG or WebP. It is resized automatically. A wide, landscape picture looks best.</div>
  <button class="btn sm" type="button" data-act="rmphoto" style="margin-top:8px">Remove photo</button></div></div>` : '<div class="note warn">To add room photos, run <strong>supabase/step8-room-images.sql</strong> once in the Supabase SQL Editor, then refresh this page.</div>'}
  <div class="fe" id="m-err" role="alert"></div>
  <div class="mfoot">${isNew ? '' : `<button class="btn danger" data-act="delroom" data-id="${esc(r.id)}" style="margin-right:auto">Delete</button>`}<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveroomtype" data-id="${esc(id || '')}">Save</button></div>`);
  const fi = $('#r-img');
  if (fi) fi.addEventListener('change', async () => {
    const e = $('#m-err'); e.textContent = '';
    if (!fi.files[0]) return;
    try {
      const blob = await resizeImage(fi.files[0]);
      if (RP.url) URL.revokeObjectURL(RP.url);
      RP = { blob, url: URL.createObjectURL(blob), remove: false };
      $('#r-prev').innerHTML = `<img src="${RP.url}" alt="">`;
    } catch (ex) { fi.value = ''; e.textContent = ex.message; }
  });
}
async function saveRoomType(id) {
  const isNew = !id, err = $('#m-err'), name = $('#r-name').value.trim(), code = $('#r-id').value.trim().toLowerCase();
  const max = Number($('#r-max').value), price = Number($('#r-price').value), stock = Number($('#r-stock').value);
  const bad = !name ? 'Enter a name.' : isNew && !/^[a-z0-9-]{2,12}$/.test(code) ? 'Code: 2 to 12 letters, numbers or dashes (for example dlx).' : isNew && S.rooms.some(r => r.id === code) ? 'That code is already used.'
    : !Number.isInteger(max) || max < 1 || max > 20 ? 'Max guests must be 1 to 20.' : !(price > 0) ? 'Enter a price above 0.' : !Number.isInteger(stock) || stock < 0 || stock > 999 ? 'Rooms per location must be 0 to 999.' : '';
  if (bad) { err.textContent = bad; return; }
  const row = { name, max_guests: max, price: Math.round(price * 100) / 100, stock };
  const old = S.rooms.find(x => x.id === (id || code)) || {};
  let up = null;
  if (hasImg() && RP.blob) {
    err.textContent = 'Uploading the photo...';
    up = await uploadRoomPhoto(isNew ? code : id);
    if (up.error) { err.textContent = 'Could not upload the photo: ' + up.error.message + ' (Has step8-room-images.sql been run?)'; return; }
    row.image_url = up.url; row.image_path = up.path;
  } else if (hasImg() && RP.remove) { row.image_url = null; row.image_path = null; }
  const res = isNew ? await SB.from('room_types').insert({ id: code, ...row }).select('id') : await SB.from('room_types').update(row).eq('id', id).select('id');
  if (res.error || !res.data || !res.data.length) { if (up) dropRoomPhoto(up.path); err.textContent = 'Could not save: ' + (res.error ? res.error.message : 'no permission'); return; }
  if (up || (hasImg() && RP.remove)) dropRoomPhoto(old.image_path);   // the replaced photo is no longer needed
  closeModal(); await loadAll(); route(); toast('Room type saved.');
}
async function deleteRoomType(id) {
  if (!confirm('Delete this room type? This cannot be undone.')) return;
  const gone = S.rooms.find(r => r.id === id) || {};
  const { data, error } = await SB.from('room_types').delete().eq('id', id).select('id');
  if (error) { $('#m-err').textContent = (error.code === '23503' || /foreign key/i.test(error.message)) ? 'Cannot delete: bookings use this room type. Set its rooms to 0 instead.' : 'Could not delete: ' + error.message; return; }
  if (!data || !data.length) { $('#m-err').textContent = 'Could not delete (no permission).'; return; }
  dropRoomPhoto(gone.image_path);
  closeModal(); await loadAll(); route(); toast('Room type deleted.');
}
const hasQty = () => S.addons.length > 0 && 'max_qty' in S.addons[0];   // false until step15-custom-quantity.sql is run
function addonForm(id) {
  const a = S.addons.find(x => x.id === id) || {}, isNew = !id;
  modal(`<h2>${isNew ? 'Add an add-on' : 'Edit ' + esc(a.name)}</h2>
  <div class="two">${field('Name shown to guests', 'a-name', a.name || '', 'maxlength="60" placeholder="Late checkout"')}${field('Code', 'a-id', a.id || '', `maxlength="12" placeholder="late" ${isNew ? '' : 'disabled'}`)}
  ${field('Price (₱)', 'a-price', a.price == null ? '' : a.price, 'type="number" min="0" step="0.01"')}
  <div><label for="a-per">Charged</label><select id="a-per">${Object.keys(CHARGE).map(k => `<option value="${k}" ${(CHARGE[a.per] ? a.per : 'once') === k ? 'selected' : ''}>${CHARGE[k]}</option>`).join('')}</select><div class="note" style="margin-top:6px">Pick "Per guest" or "Once per booking" if the price should not grow with the number of nights. Run <strong>step14-addon-charging.sql</strong> once to switch on the new choices.</div></div>
  ${hasQty() ? field('Most a guest can choose (Custom quantity only)', 'a-max', a.max_qty == null ? 10 : a.max_qty, 'type="number" min="1" max="50"') : ''}
  ${field('Order on page (1 = first)', 'a-sort', a.sort == null ? S.addons.length + 1 : a.sort, 'type="number" min="0" max="99"')}</div>
  ${check('Show on the website', 'a-on', isNew ? true : a.active)}
  <div class="fe" id="m-err" role="alert"></div>
  <div class="mfoot"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveaddon" data-id="${esc(id || '')}">Save</button></div>`);
}
async function saveAddon(id) {
  const isNew = !id, err = $('#m-err'), name = $('#a-name').value.trim(), code = $('#a-id').value.trim().toLowerCase(), price = Number($('#a-price').value), sort = Number($('#a-sort').value) || 0;
  const bad = name.length < 2 ? 'Enter a name.' : isNew && !/^[a-z0-9-]{2,12}$/.test(code) ? 'Code: 2 to 12 letters, numbers or dashes.' : isNew && S.addons.some(a => a.id === code) ? 'That code is already used.' : !(price >= 0) || $('#a-price').value === '' ? 'Enter a price (0 or more).' : '';
  if (bad) { err.textContent = bad; return; }
  const row = { name, price: Math.round(price * 100) / 100, per: $('#a-per').value, active: $('#a-on').checked, sort };
  if (row.per === 'q' && !hasQty()) { err.textContent = 'To use Custom quantity, run supabase/step15-custom-quantity.sql once in the Supabase SQL Editor, then refresh this page.'; return; }
  if (hasQty()) { const mx = Number($('#a-max').value); if (row.per === 'q' && (!Number.isInteger(mx) || mx < 1 || mx > 50)) { err.textContent = 'Most a guest can choose: a whole number from 1 to 50.'; return; } row.max_qty = Number.isInteger(mx) && mx >= 1 && mx <= 50 ? mx : 10; }
  const res = isNew ? await SB.from('addons').insert({ id: code, ...row }).select('id') : await SB.from('addons').update(row).eq('id', id).select('id');
  if (res.error || !res.data || !res.data.length) { err.textContent = 'Could not save: ' + (res.error ? res.error.message : 'no permission'); return; }
  closeModal(); await loadAll(); route(); toast('Add-on saved. It is live on the website.');
}

// ---------------- guests ----------------
function viewGuests() {
  $('#view').innerHTML = step4Notice() + `<div class="tools"><div class="grow"><label for="g-q">Search</label><input id="g-q" placeholder="Name, email or phone" value="${esc(S.gq)}"></div><div class="fit"><button class="btn" data-act="gcsv">Export CSV</button></div></div><div id="g-res"></div>`;
  $('#g-q').addEventListener('input', e => { S.gq = e.target.value; drawGuests(); });
  drawGuests();
}
const bookingsOf = id => S.bookings.filter(b => b.user_id === id);
function drawGuests() {
  const q = S.gq.trim().toLowerCase();
  const list = S.guests.filter(g => !q || [g.name, g.email, g.phone].some(x => String(x || '').toLowerCase().includes(q)));
  $('#g-res').innerHTML = list.length ? `<div class="twrap"><table><thead><tr><th>Guest</th><th>Email</th><th>Phone</th><th>Joined</th><th>Email status</th><th class="num">Bookings</th><th class="num">Spent</th></tr></thead><tbody>${
    list.map(g => { const bs = bookingsOf(g.id), spent = bs.filter(b => !['cancelled', 'closed'].includes(b.status)).reduce((s, b) => s + Number(b.total || 0), 0);
      return `<tr class="click" data-act="opguest" data-id="${esc(g.id)}"><td>${esc(g.name || '-')}${g.is_admin ? ' <span class="badge b-confirmed">Admin</span>' : ''}${g.blocked ? ' <span class="badge b-cancelled">Blocked</span>' : ''}</td><td>${esc(g.email)}</td><td>${esc(g.phone || '-')}</td><td>${esc(fmtD(localDay(g.created_at)))}</td><td>${g.verified ? '<span class="badge b-checked_in">Verified</span>' : '<span class="badge b-received">Not verified</span>'}</td><td class="num">${bs.length}</td><td class="num">${peso(spent)}</td></tr>`; }).join('')
  }</tbody></table></div><div class="pager"><span class="mute small">${list.length} guest(s)</span></div>` : '<div class="card"><div class="empty">No guests found.</div></div>';
}
function openGuest(id) {
  const g = S.gmap[id]; if (!g) return;
  const bs = bookingsOf(id);
  modal(`<h2>${esc(g.name || g.email)} ${g.blocked ? '<span class="badge b-cancelled">Blocked</span>' : ''}${g.is_admin ? ' <span class="badge b-confirmed">Admin</span>' : ''}</h2>
  <dl class="kv"><dt>Email</dt><dd>${esc(g.email)} ${g.verified ? '(verified)' : '(not verified)'}</dd><dt>Phone</dt><dd>${esc(g.phone || '-')}</dd><dt>Joined</dt><dd>${esc(fmtT(g.created_at))}</dd>${S.consentOn ? `<dt>Agreed to Terms &amp; Privacy</dt><dd>${g.privacy_consent_at ? esc(fmtT(g.privacy_consent_at)) : 'Not recorded (account made before the tick box)'}</dd>` : ''}<dt>Last sign-in</dt><dd>${esc(fmtT(g.last_sign_in) || '-')}</dd>
  ${g.blocked ? `<dt>Block reason</dt><dd>${esc(g.block_reason || '-')}</dd>` : ''}</dl>
  <h2 style="font-size:15px">Bookings (${bs.length})</h2><div class="list" style="max-height:220px;overflow:auto">${bs.length ? bs.map(b => `<div class="it"><div class="m"><strong>${esc(b.ref)}</strong><span class="mute small">${esc(b.loc)} · ${fmtD(b.check_in)} to ${fmtD(b.check_out)} · ${peso(b.total)}</span></div>${badge(b.status)}<button class="btn sm" data-act="open" data-ref="${esc(b.ref)}">View</button></div>`).join('') : '<div class="empty">No bookings.</div>'}</div>
  ${g.is_admin ? '' : g.blocked ? '' : `<label for="g-reason">Block this guest from booking (reason, optional)</label><input id="g-reason" maxlength="200" placeholder="e.g. suspected fake booking">`}
  ${g.is_admin ? '' : `<div style="border-top:1px solid #e6b9b5;margin-top:16px;padding-top:12px"><h2 style="font-size:15px;color:var(--bad)">Delete account</h2><p class="mute small" style="margin:0 0 8px">Removes this guest's login and profile for good. Their past bookings stay in your records. Not possible while they have an active booking.</p><label for="g-del">Type the guest's email (${esc(g.email)}) to confirm</label><input id="g-del" autocomplete="off" placeholder="${esc(g.email)}"><div style="margin-top:8px"><button class="btn danger" data-act="delguest" data-id="${esc(id)}">Delete account</button></div></div>`}
  <div class="fe" id="m-err" role="alert"></div>
  <div class="mfoot"><button class="btn" data-act="close">Close</button>${g.is_admin ? '' : g.blocked ? `<button class="btn primary" data-act="block" data-id="${esc(id)}" data-on="0">Unblock guest</button>` : `<button class="btn danger" data-act="block" data-id="${esc(id)}" data-on="1">Block guest</button>`}</div>
  <div class="note">Blocking stops new bookings from this account. Their existing bookings stay as they are and can be cancelled by you.</div>`);
}
async function blockGuest(id, on) {
  const reason = on ? ($('#g-reason') ? $('#g-reason').value.trim() : '') : '';
  if (on && !confirm('Block this guest from making new bookings?')) return;
  const { error } = await SB.rpc('admin_set_block', { p_user: id, p_blocked: on, p_reason: reason });
  if (error) { $('#m-err').textContent = 'Could not change: ' + error.message; return; }
  await loadAll(); openGuest(id); route(); toast(on ? 'Guest blocked.' : 'Guest unblocked.');
}
async function deleteGuest(id) {
  const g = S.gmap[id]; if (!g || g.is_admin) return;
  const typed = ($('#g-del') ? $('#g-del').value : '').trim().toLowerCase();
  if (typed !== String(g.email || '').trim().toLowerCase()) { $('#m-err').textContent = 'Type the guest\'s email exactly to confirm the deletion.'; return; }
  const active = bookingsOf(id).filter(b => ['received', 'confirmed', 'checked_in'].includes(b.status) && b.check_out >= today());
  if (active.length) { $('#m-err').textContent = 'This guest has ' + active.length + ' active booking(s). Cancel them first, then delete the account.'; return; }
  if (!confirm('Delete the account of ' + (g.name || g.email) + '? This cannot be undone.')) return;
  const { error } = await SB.rpc('admin_delete_guest', { p_user: id });
  if (error) { $('#m-err').textContent = missing(error) ? 'Run supabase/step9-delete-guests.sql in Supabase first.' : 'Could not delete: ' + error.message; return; }
  closeModal(); await loadAll(); route(); toast('Account deleted. Their past bookings are kept in your records.');
}
function exportGuestsCsv() {
  const head = ['Name', 'Email', 'Phone', 'Joined', 'Agreed to terms & privacy', 'Verified', 'Blocked', 'Bookings', 'Spent'];
  const rows = S.guests.map(g => { const bs = bookingsOf(g.id); return [g.name, g.email, g.phone || '', g.created_at, g.privacy_consent_at || '', g.verified ? 'yes' : 'no', g.blocked ? 'yes' : 'no', bs.length, bs.filter(b => !['cancelled', 'closed'].includes(b.status)).reduce((s, b) => s + Number(b.total || 0), 0)]; });
  download('aura-guests-' + today() + '.csv', head, rows);
}

// ---------------- website controls ----------------
function viewSite() {
  const s = S.settings;
  if (!s) { $('#view').innerHTML = step4Notice() || '<div class="card"><div class="empty">Settings could not be loaded.</div></div>'; return; }
  const locRows = S.locs.map(l => `<div class="it"><div class="m"><strong>${esc(l.name)}</strong><span class="mute small">${l.active ? 'Shown on the website' : 'Hidden. Guests cannot pick it.'}</span></div><button class="btn sm" data-act="loctoggle" data-name="${esc(l.name)}">${l.active ? 'Hide' : 'Show'}</button></div>`).join('');
  const boRows = S.blackouts.map(x => `<div class="it"><div class="m"><strong>${fmtD(x.from_date)} to ${fmtD(x.to_date)}</strong><span class="mute small">${esc(x.loc || 'All locations')} · ${esc(x.type ? roomName(x.type) : 'All room types')}${x.reason ? ' · ' + esc(x.reason) : ''}${x.to_date < today() ? ' · past' : ''}</span></div><button class="btn sm danger" data-act="bodel" data-id="${esc(x.id)}">Remove</button></div>`).join('');
  $('#view').innerHTML = `<form id="setform" class="card" novalidate><h2>Booking rules and messages</h2>
    ${check('Accept online bookings', 's-open', s.bookings_open)}
    <label for="s-closed">Message guests see when booking is paused</label><input id="s-closed" maxlength="300" value="${esc(s.closed_message)}">
    <hr>
    ${check('Show a banner message at the top of every page', 's-ban', s.banner_on)}
    <label for="s-bantext">Banner text (for example a holiday notice or promo)</label><input id="s-bantext" maxlength="300" value="${esc(s.banner_text)}" placeholder="Typhoon advisory: we are open and operating normally.">
    <hr>
    ${'rates_note' in s ? `<label for="s-rates">Note on the Rooms &amp; Rates page</label><textarea id="s-rates" maxlength="400" rows="3">${esc(s.rates_note)}</textarea>
    <div class="note">Type {vat} and {locations} to fill in the current VAT % and hotel locations automatically. Leave it blank to hide the note.</div>` : '<div class="note">To edit the Rooms &amp; Rates page note here, run <strong>supabase/step5-rates-note.sql</strong> once in the Supabase SQL Editor, then refresh.</div>'}
    <hr>
    <div class="two3">${field('VAT (%)', 's-vat', Math.round(Number(s.vat) * 10000) / 100, 'type="number" min="0" max="50" step="0.01"')}
    ${field('Free cancel window (hours)', 's-cancel', s.free_cancel_hours, 'type="number" min="0" max="720"')}
    ${field('Longest stay (nights)', 's-nights', s.max_nights, 'type="number" min="1" max="365"')}
    ${field('Active bookings allowed per guest', 's-active', s.max_active_per_guest, 'type="number" min="1" max="50"')}</div>
    ${'checkin_from' in s ? `<div class="two3">${field('Earliest arrival time', 's-cifrom', String(s.checkin_from || '14:00').slice(0, 5), 'type="time"')}${field('Book at least this many hours before arrival', 's-lead', s.min_lead_hours, 'type="number" min="0" max="72"')}</div>
    <div class="note">Guests cannot pick an arrival time earlier than this, or sooner than the hours above from now. Set the time to 12:00 AM to allow arrivals at any hour. Philippine time.</div>` : '<div class="note warn">To control arrival times, run <strong>supabase/step13-arrival-time.sql</strong> once in the Supabase SQL Editor, then refresh.</div>'}
    <div class="note">Changes apply to the website straight away. A new VAT rate only affects bookings made after you save; existing bookings keep their price.</div>
    <div class="fe" id="s-err" role="alert"></div>
    <div style="margin-top:14px"><button class="btn primary" type="submit">Save changes</button></div></form>
  ${sitePicsCard()}
  ${offerCard()}
  <div class="grid2" style="margin-top:16px">
    <div class="card"><h2>Hotel locations</h2><div class="list">${locRows || '<div class="empty">None.</div>'}</div>
      <div class="rowf" style="margin-top:12px"><div><label for="l-new">Add a location</label><input id="l-new" maxlength="40" placeholder="e.g. Davao"></div><button class="btn" data-act="locadd">Add</button></div>
      <div class="note">Every location gets the "rooms per location" stock set under Rooms. Locations are hidden, not deleted, so old bookings keep their place name.</div></div>
    <div class="card"><h2>Blocked dates</h2><div class="list">${boRows || '<div class="empty">No blocked dates. Guests can book any open night.</div>'}</div>
      <div class="two" style="margin-top:8px"><div><label for="b-loc">Location</label><select id="b-loc"><option value="">All locations</option>${locNames().map(l => `<option>${esc(l)}</option>`).join('')}</select></div>
      <div><label for="b-type">Room type</label><select id="b-type"><option value="">All room types</option>${S.rooms.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select></div>
      <div><label for="b-from">First blocked night</label><input id="b-from" type="date" value="${today()}"></div><div><label for="b-to">Last blocked night</label><input id="b-to" type="date" value="${today()}"></div></div>
      <label for="b-reason">Reason (only you see this)</label><input id="b-reason" maxlength="200" placeholder="Renovation, private event...">
      <div style="margin-top:10px"><button class="btn" data-act="boadd">Block these dates</button></div>
      <div class="note">Blocked nights show as sold out on the website. Bookings already made are not touched.</div></div>
  </div>`;
  $('#setform').addEventListener('submit', saveSettings);
  SITEPICS.forEach(([k]) => { const fi = $('#sp-file-' + k); if (fi) fi.addEventListener('change', () => pickSitePic(k, fi)); });
}
// ---- "What We Offer" text (home and Services pages), stored in settings.offer_content ----
const OFFER0 = { heading: 'What We Offer', items: [
  { title: 'Comfortable Rooms', text: 'Standard, Deluxe and Family rooms, cleaned daily.' },
  { title: 'Breakfast', text: 'Add breakfast for every guest, every night.' },
  { title: 'Airport Pickup', text: 'We meet you at arrivals and take you to the hotel.' },
  { title: 'Spa Session', text: 'Relax with a spa session during your stay.' }] };
const hasOffer = () => S.settings && 'offer_content' in S.settings;       // false until step11-offer-text.sql is run
function offerNow() {
  const o = S.settings && S.settings.offer_content, ok = o && typeof o === 'object';
  return { heading: (ok && typeof o.heading === 'string' && o.heading.trim()) || OFFER0.heading,
    items: OFFER0.items.map((d, i) => { const it = (ok && Array.isArray(o.items) && o.items[i]) || {};
      return { title: (typeof it.title === 'string' && it.title.trim()) || d.title, text: typeof it.text === 'string' && it.text.trim() ? it.text.trim() : d.text }; }) };
}
function offerCard() {
  if (!hasOffer()) return '<div class="card" style="margin-top:16px"><h2>"What We Offer" text</h2><div class="note warn">To edit this text here, run <strong>supabase/step11-offer-text.sql</strong> in Supabase once, then refresh this page.</div></div>';
  const o = offerNow(), custom = !!S.settings.offer_content;
  return `<div class="card" style="margin-top:16px"><h2>"What We Offer" text</h2>
    <div class="mute small" style="margin-bottom:8px">Shown on the home page and the Services page. Plain text only.</div>
    <label for="of-heading">Section heading</label><input id="of-heading" maxlength="60" value="${esc(o.heading)}">
    <div class="grid2" style="margin-top:12px">${o.items.map((it, i) => `<div><strong class="small">Card ${i + 1}</strong>
      <label for="of-t${i}">Title</label><input id="of-t${i}" maxlength="40" value="${esc(it.title)}">
      <label for="of-x${i}">Description</label><textarea id="of-x${i}" maxlength="200" rows="3">${esc(it.text)}</textarea></div>`).join('')}</div>
    <div class="fe" id="of-err" role="alert"></div>
    <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="offsave">Save text</button>${custom ? '<button class="btn" data-act="offreset">Go back to the built-in text</button>' : ''}</div>
    <div class="note">The pictures on these cards stay the same. A blank title or description falls back to the built-in wording. Changes show on the website straight away.</div></div>`;
}
async function saveOffer() {
  const err = $('#of-err'); err.textContent = '';
  const heading = $('#of-heading').value.trim(), items = OFFER0.items.map((_, i) => ({ title: $('#of-t' + i).value.trim(), text: $('#of-x' + i).value.trim() }));
  if (!heading) { err.textContent = 'Enter the section heading.'; return; }
  const bad = items.findIndex(it => !it.title);
  if (bad >= 0) { err.textContent = 'Card ' + (bad + 1) + ' needs a title.'; return; }
  const { data, error } = await SB.from('settings').update({ offer_content: { heading, items } }).eq('id', 1).select('id');
  if (error || !data || !data.length) { err.textContent = 'Could not save: ' + (error ? error.message : 'no permission'); return; }
  await loadAll(); route(); toast('Saved. The website now shows this text.');
}
async function resetOffer() {
  if (!confirm('Go back to the built-in "What We Offer" text?')) return;
  const { data, error } = await SB.from('settings').update({ offer_content: null }).eq('id', 1).select('id');
  if (error || !data || !data.length) { $('#of-err').textContent = 'Could not change: ' + (error ? error.message : 'no permission'); return; }
  await loadAll(); route(); toast('The website is using the built-in text again.');
}
// ---- website pictures: the home banner and the About Us picture (Supabase Storage bucket site-images) ----
const SITEPICS = [['hero', 'Home page banner', 'The big picture at the top of the home page.'], ['about', 'About Us picture', 'Shown in the About Us part of the home page and on the About page.']];
const SP = {};                                   // pictures picked but not saved yet: { hero: { blob, url }, about: ... }
let spBusy = false;
const hasSitePics = () => S.settings && 'hero_image_url' in S.settings;   // false until step10-site-images.sql is run
function sitePicsCard() {
  if (!hasSitePics()) return '<div class="card" style="margin-top:16px"><h2>Website pictures</h2><div class="note warn">To change the website pictures here, run <strong>supabase/step10-site-images.sql</strong> in Supabase once, then refresh this page.</div></div>';
  const s = S.settings;
  return `<div class="card" style="margin-top:16px"><h2>Website pictures</h2><div class="grid2">${SITEPICS.map(([k, name, help]) => `<div>
    <label for="sp-file-${k}">${name}</label><div class="mute small" style="margin-bottom:6px">${help}</div>
    <div class="simg" id="sp-prev-${k}">${s[k + '_image_url'] ? `<img src="${esc(s[k + '_image_url'])}" alt="">` : '<span>Using the built-in picture.</span>'}</div>
    <input id="sp-file-${k}" type="file" accept="image/jpeg,image/png,image/webp" style="margin-top:8px">
    <div class="fe" id="sp-err-${k}" role="alert"></div>
    <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary sm" data-act="spsave" data-k="${k}">Use this picture</button>${s[k + '_image_url'] ? `<button class="btn sm" data-act="spreset" data-k="${k}">Go back to the built-in picture</button>` : ''}</div></div>`).join('')}</div>
    <div class="note">Choose a JPG, PNG or WebP picture, then press <strong>Use this picture</strong>. It goes live on the website straight away. The picture is cropped to a slightly tall shape (about 6 wide by 6.5 high), so keep the important part in the middle.</div></div>`;
}
async function pickSitePic(k, fi) {
  const err = $('#sp-err-' + k); err.textContent = '';
  if (!fi.files || !fi.files[0]) return;
  try {
    const blob = await resizeImage(fi.files[0], 1600);
    if (SP[k] && SP[k].url) URL.revokeObjectURL(SP[k].url);
    SP[k] = { blob, url: URL.createObjectURL(blob) };
    $('#sp-prev-' + k).innerHTML = `<img src="${SP[k].url}" alt="">`;
  } catch (e) { fi.value = ''; err.textContent = e.message; }
}
async function dropSitePic(path) { if (path) { try { await SB.storage.from('site-images').remove([path]); } catch (e) { /* an old file left behind is harmless */ } } }
async function saveSitePic(k) {
  const err = $('#sp-err-' + k); err.textContent = '';
  const p = SP[k]; if (!p || !p.blob) { err.textContent = 'Choose a picture first.'; return; }
  if (spBusy) return; spBusy = true;
  try {
    const path = `${k}-${Date.now()}.jpg`;
    const up = await SB.storage.from('site-images').upload(path, p.blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (up.error) { err.textContent = 'Could not upload the picture: ' + up.error.message + ' (Has step10-site-images.sql been run?)'; return; }
    const url = SB.storage.from('site-images').getPublicUrl(path).data.publicUrl, old = S.settings[k + '_image_path'];
    const { data, error } = await SB.from('settings').update({ [k + '_image_url']: url, [k + '_image_path']: path }).eq('id', 1).select('id');
    if (error || !data || !data.length) { dropSitePic(path); err.textContent = 'Could not save: ' + (error ? error.message : 'no permission'); return; }
    dropSitePic(old); if (p.url) URL.revokeObjectURL(p.url); delete SP[k];
    await loadAll(); route(); toast('Picture saved. It is live on the website.');
  } finally { spBusy = false; }
}
async function resetSitePic(k) {
  if (!confirm('Go back to the built-in picture for the website?')) return;
  const old = S.settings[k + '_image_path'];
  const { data, error } = await SB.from('settings').update({ [k + '_image_url']: null, [k + '_image_path']: null }).eq('id', 1).select('id');
  if (error || !data || !data.length) { $('#sp-err-' + k).textContent = 'Could not change: ' + (error ? error.message : 'no permission'); return; }
  dropSitePic(old); delete SP[k];
  await loadAll(); route(); toast('The website is using the built-in picture again.');
}
async function saveSettings(e) {
  e.preventDefault();
  const err = $('#s-err'), vat = Number($('#s-vat').value), cancel = Number($('#s-cancel').value), nn = Number($('#s-nights').value), act = Number($('#s-active').value);
  err.textContent = '';
  const bad = !(vat >= 0 && vat <= 50) ? 'VAT must be between 0 and 50.' : !Number.isInteger(cancel) || cancel < 0 || cancel > 720 ? 'Cancellation hours: 0 to 720.' : !Number.isInteger(nn) || nn < 1 || nn > 365 ? 'Longest stay: 1 to 365 nights.' : !Number.isInteger(act) || act < 1 || act > 50 ? 'Active bookings per guest: 1 to 50.' : $('#s-ban').checked && !$('#s-bantext').value.trim() ? 'Type the banner text, or switch the banner off.' : '';
  if (bad) { err.textContent = bad; return; }
  if (!$('#s-open').checked && S.settings.bookings_open && !confirm('Pause online booking? Guests will not be able to book until you switch it back on.')) return;
  const row = { bookings_open: $('#s-open').checked, closed_message: $('#s-closed').value.trim() || 'Online booking is paused right now. Please check back soon.', banner_on: $('#s-ban').checked, banner_text: $('#s-bantext').value.trim(), vat: Math.round(vat * 100) / 10000, free_cancel_hours: cancel, max_nights: nn, max_active_per_guest: act };
  if ($('#s-rates')) row.rates_note = $('#s-rates').value.trim();
  if ($('#s-cifrom')) { const lead = Number($('#s-lead').value), t = $('#s-cifrom').value;
    if (!/^\d\d:\d\d$/.test(t)) { err.textContent = 'Choose the earliest arrival time.'; return; }
    if (!Number.isInteger(lead) || lead < 0 || lead > 72) { err.textContent = 'Booking lead time: 0 to 72 hours.'; return; }
    row.checkin_from = t; row.min_lead_hours = lead; }
  const { data, error } = await SB.from('settings').update(row).eq('id', 1).select('id');
  if (error || !data || !data.length) { err.textContent = 'Could not save: ' + (error ? error.message : 'no permission'); return; }
  await loadAll(); route(); toast('Saved. The website now uses these settings.');
}
async function addLocation() {
  const name = $('#l-new').value.trim();
  if (name.length < 2) return toast('Enter the location name.', true);
  if (S.locs.some(l => l.name.toLowerCase() === name.toLowerCase())) return toast('That location already exists.', true);
  const { error } = await SB.from('locations').insert({ name, active: true, sort: S.locs.length + 1 });
  if (error) return toast('Could not add: ' + error.message, true);
  await loadAll(); route(); toast(name + ' added. It is live on the website.');
}
async function toggleLocation(name) {
  const l = S.locs.find(x => x.name === name); if (!l) return;
  if (l.active && !confirm('Hide ' + name + '? Guests will no longer be able to book it.')) return;
  const { error } = await SB.from('locations').update({ active: !l.active }).eq('name', name);
  if (error) return toast('Could not change: ' + error.message, true);
  await loadAll(); route();
}
async function addBlackout() {
  const loc = $('#b-loc').value || null, type = $('#b-type').value || null, from = $('#b-from').value, to = $('#b-to').value, reason = $('#b-reason').value.trim();
  if (!from || !to || to < from) return toast('Choose the first and last blocked night (last cannot be before first).', true);
  const hit = S.bookings.filter(b => ACTIVE.includes(b.status) && (!loc || b.loc === loc) && (!type || b.type === type) && b.check_in <= to && b.check_out > from).length;
  if (hit && !confirm(hit + ' active booking(s) already fall in these dates. They stay valid. Block the dates anyway?')) return;
  const { error } = await SB.from('blackouts').insert({ loc, type, from_date: from, to_date: to, reason });
  if (error) return toast('Could not block: ' + error.message, true);
  await loadAll(); route(); toast('Dates blocked.');
}
async function delBlackout(id) {
  if (!confirm('Remove this blocked range? Those nights open for booking again.')) return;
  const { error } = await SB.from('blackouts').delete().eq('id', id);
  if (error) return toast('Could not remove: ' + error.message, true);
  await loadAll(); route();
}

// ---------------- terms & privacy (text guests read on terms.html and privacy.html) ----------------
const LEGAL_NAMES = { terms: 'Terms & Conditions', privacy: 'Privacy Policy' };
function viewLegal() {
  if (!S.legal) { $('#view').innerHTML = '<div class="note warn"><strong>One more setup step.</strong> Run <code>supabase/step7-legal-pages.sql</code> in the Supabase SQL Editor, then refresh this page.</div>'; return; }
  const cards = Object.keys(LEGAL_NAMES).map(id => {
    const r = S.legal.find(x => x.id === id) || {};
    return `<div class="card" style="margin-bottom:16px"><h2>${LEGAL_NAMES[id]}</h2>
    <textarea id="lg-${id}" rows="18" maxlength="20000" spellcheck="true">${esc(r.body || '')}</textarea>
    <div class="note">Last saved: <span id="lg-when-${id}">${esc(fmtT(r.updated_at) || 'never')}</span>. The "Last updated" date on the website changes every time you save.</div>
    <div class="fe" id="lg-err-${id}" role="alert"></div>
    <div style="margin-top:10px"><button class="btn primary" data-act="savelegal" data-id="${id}">Save ${LEGAL_NAMES[id]}</button></div></div>`;
  }).join('');
  $('#view').innerHTML = `<div class="note" style="margin:0 0 16px"><strong>How to write it.</strong> Start a line with <code>## </code> for a heading, <code>- </code> for a bullet, or <code>&gt; </code> for a highlighted notice. Leave a blank line between paragraphs. Use <code>**bold**</code>, <code>*italic*</code> and <code>[link text](https://example.com)</code> (or <code>[email us](mailto:you@example.com)</code>). Type <code>{vat}</code> or <code>{cancel_hours}</code> to fill in your current VAT % and free-cancellation hours automatically. Changes go live straight away. If you clear a box completely, the website shows its built-in text again.</div>` + cards;
}
async function saveLegal(id) {
  const box = $('#lg-' + id), err = $('#lg-err-' + id), body = box.value.trim();
  err.textContent = '';
  const { data, error } = await SB.from('legal_pages').update({ body }).eq('id', id).select('id,updated_at');
  if (error || !data || !data.length) { err.textContent = 'Could not save: ' + (error ? error.message : 'no permission. Has step7-legal-pages.sql been run?'); return; }
  const r = S.legal.find(x => x.id === id); if (r) { r.body = body; r.updated_at = data[0].updated_at; }
  $('#lg-when-' + id).textContent = fmtT(data[0].updated_at);
  toast(LEGAL_NAMES[id] + ' saved. It is live on the website.');
}

// ---------------- activity log ----------------
const TLABEL = { bookings: 'Booking', room_types: 'Room type', settings: 'Settings', locations: 'Location', legal_pages: 'Legal page', addons: 'Add-on', blackouts: 'Blocked dates', guest_blocks: 'Guest block', guests: 'Guest account' };
function logText(l) {
  const d = l.detail || {}, n = d.new || {}, o = d.old || {}, cut = v => { v = v == null ? '-' : String(v); return v.length > 40 ? v.slice(0, 40) + '…' : v; };
  if (l.table_name === 'guests') return `Guest account deleted: ${o.name ? o.name + ' · ' : ''}${o.email || l.row_key} (${o.bookings_kept || 0} booking(s) kept)`;
  if (l.table_name === 'legal_pages') return `${LEGAL_NAMES[l.row_key] || l.row_key} page edited`;
  if (l.table_name === 'bookings') {
    if (l.action === 'INSERT') return `New booking ${l.row_key} from ${n.guest || 'a guest'} (${n.loc || ''}, ${peso(n.total)})`;
    const p = [];
    if (n.status) p.push(`${STATUS[o.status] || o.status} → ${STATUS[n.status] || n.status}`);
    if ('room_no' in n) p.push(`room ${o.room_no || '-'} → ${n.room_no || '-'}`);
    if ('admin_note' in n) p.push('note edited');
    if ('pay_status' in n) p.push(`payment ${PAYST[o.pay_status] || o.pay_status} → ${PAYST[n.pay_status] || n.pay_status}`);
    if ('guest' in n || 'phone' in n) p.push('guest details edited');
    return `Booking ${l.row_key}: ${p.join(', ') || 'updated'}`;
  }
  if (l.action === 'UPDATE') {
    const bits = Object.keys(n).filter(k => k !== 'offer_content' && !/(^|_)image_(url|path)$/.test(k)).map(k => `${k} ${cut(o[k])} → ${cut(n[k])}`);
    if ('offer_content' in n) bits.push('"What We Offer" text ' + (n.offer_content ? 'changed' : 'reset to the built-in one'));
    if ('hero_image_url' in n) bits.push('home banner picture ' + (n.hero_image_url ? 'changed' : 'reset to the built-in one'));
    if ('about_image_url' in n) bits.push('About Us picture ' + (n.about_image_url ? 'changed' : 'reset to the built-in one'));
    if ('image_url' in n) bits.push('photo ' + (n.image_url ? 'changed' : 'removed'));
    return `${TLABEL[l.table_name] || l.table_name} ${l.row_key}: ` + bits.join(', ');
  }
  return `${TLABEL[l.table_name] || l.table_name} ${l.row_key} ${l.action === 'INSERT' ? 'added' : 'removed'}`;
}
async function viewActivity() {
  $('#view').innerHTML = step4Notice() + '<div class="card"><div class="empty">Loading...</div></div>';
  const { data, error } = await SB.from('admin_log').select('*').order('id', { ascending: false }).limit(400);
  if (error) { $('#view').innerHTML = step4Notice() + `<div class="card"><div class="empty">Could not load the log: ${esc(error.message)}</div></div>`; return; }
  S.log = data || []; drawActivity();
}
function drawActivity() {
  const f = S.logF, rows = S.log.filter(l => !f || (f === 'guest' ? l.actor_role === 'guest' : f === 'admin' ? l.actor_role === 'admin' : l.table_name === f));
  $('#view').innerHTML = `<div class="tools"><div><label for="lg-f">Show</label><select id="lg-f"><option value="">Everything</option><option value="admin" ${f === 'admin' ? 'selected' : ''}>Admin actions</option><option value="guest" ${f === 'guest' ? 'selected' : ''}>Guest actions</option>${Object.keys(TLABEL).map(k => `<option value="${k}" ${f === k ? 'selected' : ''}>${TLABEL[k]}</option>`).join('')}</select></div></div>
  <div class="twrap"><table><thead><tr><th>When</th><th>Who</th><th>What happened</th></tr></thead><tbody>${rows.map(l => `<tr><td class="nw">${esc(fmtT(l.at))}</td><td>${esc(l.actor_email || l.actor_role || '-')}<span class="sub">${esc(l.actor_role)}</span></td><td>${esc(logText(l))}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">Nothing yet.</td></tr>'}</tbody></table></div><div class="note">The newest 400 changes. Bookings, prices, rooms, add-ons, locations, blocked dates, guest blocks and settings are all recorded automatically by the database and cannot be edited here.</div>`;
  $('#lg-f').addEventListener('input', e => { S.logF = e.target.value; drawActivity(); });
}

// ---------------- CSV ----------------
function download(name, head, rows) {
  const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const csv = '﻿' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportCsv() {
  const head = ['Reference', 'Guest', 'Email', 'Phone', 'Location', 'Room type', 'Room no', 'Check-in', 'Check-out', 'Nights', 'Guests', 'Add-ons', 'Total', 'Payment', 'Payment status', 'Status', 'Booked on', 'Internal note', 'Group reference'];
  download('aura-bookings-' + today() + '.csv', head, filtered().map(b => [b.ref, b.guest, guestOf(b).email || '', b.phone, b.loc, roomName(b.type), b.room_no || '', b.check_in, b.check_out, nights(b), b.guests, addonLine(b).join('; '), b.total, b.pay, PAYST[b.pay_status] || '', STATUS[b.status] || b.status, b.created_at, b.admin_note || '', b.group_ref || '']));
}

// ---------------- clicks ----------------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const d = el.dataset;
  switch (d.act) {
    case 'open': openBooking(d.ref); break;
    case 'close': closeModal(); break;
    case 'status': setStatus(d.ref, d.to); break;
    case 'saveroom': saveRoom(d.ref); break;
    case 'savenote': saveNote(d.ref); break;
    case 'savepay': savePay(d.ref); break;
    case 'savelegal': saveLegal(d.id); break;
    case 'gopay': e.preventDefault(); go('bookings', { pay: d.pay }); break;
    case 'goto': go('bookings', { status: d.status || '', from: d.from || '', to: d.until || '', out: d.out || '' }); break;
    case 'clear': S.f = FILTER0(); viewBookings(); break;
    case 'page': S.f.page += Number(d.d); drawBookings(); break;
    case 'csv': exportCsv(); break;
    case 'gcsv': exportGuestsCsv(); break;
    case 'newroom': roomForm(''); break;
    case 'editroom': roomForm(d.id); break;
    case 'saveroomtype': saveRoomType(d.id); break;
    case 'rmphoto': RP.blob = null; RP.remove = true; $('#r-prev').innerHTML = '<span>The photo will be removed when you save.</span>'; if ($('#r-img')) $('#r-img').value = ''; break;
    case 'delroom': deleteRoomType(d.id); break;
    case 'newaddon': addonForm(''); break;
    case 'editaddon': addonForm(d.id); break;
    case 'saveaddon': saveAddon(d.id); break;
    case 'opguest': openGuest(d.id); break;
    case 'block': blockGuest(d.id, d.on === '1'); break;
    case 'delguest': deleteGuest(d.id); break;
    case 'offsave': saveOffer(); break;
    case 'offreset': resetOffer(); break;
    case 'spsave': saveSitePic(d.k); break;
    case 'spreset': resetSitePic(d.k); break;
    case 'calday': openDay(d.day, d.type); break;
    case 'calnav': S.cal.start = d.d === '0' ? today() : iso(addD(pd(S.cal.start || today()), Number(d.d))); viewCalendar(); break;
    case 'locadd': addLocation(); break;
    case 'loctoggle': toggleLocation(d.name); break;
    case 'boadd': addBlackout(); break;
    case 'bodel': delBlackout(d.id); break;
  }
});

// ---------------- start ----------------
enter();
