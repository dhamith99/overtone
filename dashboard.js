// OVERTONE owner dashboard (web). This page holds no data and no keys: every number comes from the
// backend, which only answers the owner. Sign-in uses a one-time code with PKCE; the login token is kept
// in this tab only (sessionStorage) and ends after 12 hours, 30 idle minutes, or "Sign out".
'use strict';
const API = 'https://tubetunes.hndds252f-neo.workers.dev';
const IDLE_MS = 30 * 60 * 1000;
const $ = (s) => document.querySelector(s);
const store = {
  get: (k) => { try { return sessionStorage.getItem(`ovd.${k}`); } catch { return null; } },
  set: (k, v) => { try { if (v == null) sessionStorage.removeItem(`ovd.${k}`); else sessionStorage.setItem(`ovd.${k}`, v); } catch { /* blocked */ } },
};
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));

/** Builds elements without ever putting data into HTML (no innerHTML), so names and song titles can't run code. */
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'text') e.textContent = v;
    else if (k === 'class') e.className = v;
    else if (k === 'style') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
}

async function api(path, { method = 'GET', body } = {}) {
  const token = store.get('token');
  const r = await fetch(API + path, {
    method, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) { signedOut(data.error || 'Please sign in again.'); throw new Error('signed out'); }
  if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
  return data;
}

/* ---------------------------------------------------------------- sign-in */
async function signIn() {
  const verifier = random(32);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = `web.${random(24)}`;
  store.set('verifier', verifier); store.set('state', state);
  location.href = `${API}/auth/login?${new URLSearchParams({ challenge, state })}`;
}
/** Back from Google: the one-time code is in the # part of the address (never sent to any server). */
async function finishSignIn() {
  if (!location.hash.includes('state=')) return false;
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname);           // take the code out of the address bar and history
  const state = store.get('state'), verifier = store.get('verifier');
  store.set('state', null); store.set('verifier', null);
  if (!state || p.get('state') !== state) { gate('That sign-in did not start here. Please try again.'); return true; }
  if (p.get('error')) {
    gate(p.get('error') === 'owner_only' ? 'Only the OVERTONE owner can open the dashboard.' : 'Sign-in did not finish. Please try again.');
    return true;
  }
  try {
    const r = await fetch(`${API}/auth/app/exchange`, { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: p.get('code'), verifier }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.token) throw new Error(d.error || 'Sign-in failed');
    store.set('token', d.token);
  } catch (err) { gate(err.message); return true; }
  return false;
}
async function signOut() {
  try { await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'omit', headers: { authorization: `Bearer ${store.get('token')}` } }); } catch { /* signed out here anyway */ }
  signedOut('You are signed out.');
}
function signedOut(msg) {
  store.set('token', null);
  gate(msg);
}
function gate(msg) {
  $('#dash').hidden = true; $('#dash').replaceChildren();
  $('#gate').hidden = false; $('#signOut').hidden = true; $('#who').textContent = '';
  $('#gateMsg').textContent = msg || '';
}

// Signs out after 30 minutes without moving the mouse, tapping or typing.
let idleTimer = 0;
function resetIdle() {
  clearTimeout(idleTimer);
  if (store.get('token')) idleTimer = setTimeout(() => signOut().then(() => gate('Signed out after 30 minutes without use.')), IDLE_MS);
}
for (const ev of ['pointerdown', 'keydown', 'scroll']) addEventListener(ev, resetIdle, { passive: true });

/* ---------------------------------------------------------------- dashboard */
let days = 7;
const COLORS = ['#3ccf7a', '#d9b8ff', '#4cc9f0', '#ffd166', '#ff8fa3', '#a0a0b2'];
const INTENTS = { select: 'Picked by people', list: 'Next in a playlist', queue: 'Queued by hand', autoplay: 'Autoplay (similar songs)', discover: 'New to you', unknown: 'Older app' };
const ago = (t) => { if (!t) return ''; const s = Date.now() / 1000 - t; return s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; };

async function show() {
  const dash = $('#dash');
  $('#gate').hidden = true; dash.hidden = false;
  dash.replaceChildren(h('p', { class: 'msg', text: 'Loading…' }));
  let me, d, people;
  try {
    [me, d, people] = await Promise.all([api('/api/me'), api(`/api/admin/dashboard?days=${days}&tz=${-new Date().getTimezoneOffset()}`), api('/api/admin/users')]);
  } catch (err) { if (err.message !== 'signed out') dash.replaceChildren(h('p', { class: 'msg', text: err.message })); return; }
  $('#who').textContent = me.email; $('#signOut').hidden = false;
  resetIdle();
  const when = { 1: 'today', 7: 'this week', 30: 'this month' }[days];
  const kpi = (label, value, sub, extra, cls) => h('section', { class: `card kpi ${cls || ''}` }, h('h2', { text: label }), h('div', { class: 'big', text: String(value) }), h('p', { class: 'sub', text: sub }), extra);
  const max = Math.max(0.1, ...d.perDay);
  const day = (i) => new Date(d.firstDay + i * 86400000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const total = d.devices.reduce((a, x) => a + x.people, 0) || 1;
  const newest = d.versions.map((x) => x.version).filter((x) => /^\d/.test(x)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
  const table = (cols, rows) => h('table', {}, h('thead', {}, h('tr', {}, cols.map((c) => h('th', { scope: 'col', text: c })))),
    h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: String(cols.length), class: 'sub', text: 'Nothing yet' }))));
  const waiting = people.users.filter((u) => u.status === 'pending');
  dash.replaceChildren(
    h('div', { class: 'head' },
      h('div', {}, h('h1', { text: 'Dashboard' }), h('p', { class: 'sub', text: 'Only you can see this. Approving people stays in the app.' })),
      h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Time period' }, [[1, 'Today'], [7, '7 days'], [30, '30 days']].map(([n, label]) =>
        h('button', { type: 'button', role: 'radio', class: n === days ? 'on' : '', 'aria-checked': String(n === days), text: label, onclick: () => { days = n; show(); } })))),
    h('div', { class: 'kpis' },
      kpi('People', d.people.total, `${d.people.fresh} new this week · ${d.people.waiting} waiting for you`, null, 'hero'),
      kpi(`Active ${when}`, d.active, 'People who played at least one song'),
      kpi(`Listening ${when}`, `${d.hours} h`, `About ${d.minutesPerPersonDay} min per person per day`),
      kpi('Google limit', `${d.youtubeConnected} / 100`, 'People who pressed "Connect YouTube"',
        h('div', { class: 'meter', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.min(100, d.youtubeConnected)}%` } })))),
    h('div', { class: 'row' },
      h('section', { class: 'card wide' }, h('h2', { text: 'Listening hours per day' }),
        h('div', { class: 'bars', role: 'img', 'aria-label': `Listening hours for each of the last 30 days. Today: ${d.perDay[29]} hours.` },
          d.perDay.map((x, i) => h('span', { class: i === 29 ? 'today' : '', title: `${day(i)}: ${x} h`, style: { height: `${Math.max(2, Math.round((x / max) * 100))}%` } }))),
        h('div', { class: 'axis' }, h('span', { text: day(0) }), h('span', { text: day(15) }), h('span', { text: 'Today' }))),
      h('section', { class: 'card' }, h('h2', { text: 'Devices (last 30 days)' }),
        h('div', { class: 'stack', 'aria-hidden': 'true' }, d.devices.map((x, i) => h('span', { style: { width: `${(x.people / total) * 100}%`, background: COLORS[i % COLORS.length] } }))),
        d.devices.map((x, i) => h('div', { class: 'legend' }, h('span', { class: 'dot', style: { background: COLORS[i % COLORS.length] } }), h('span', { text: x.platform }), h('strong', { text: String(x.people) }))))),
    h('div', { class: 'row three' },
      h('section', { class: 'card' }, h('h2', { text: 'App versions in use' }),
        table(['Version', 'Device', 'People'], d.versions.map((x) => h('tr', {},
          h('td', {}, x.version, x.version === newest ? h('span', { class: 'tag ok', text: 'Newest' }) : x.version === 'older' ? h('span', { class: 'tag bad', text: 'Update' }) : null),
          h('td', { text: x.platform }), h('td', { text: String(x.people) }))))),
      h('section', { class: 'card' }, h('h2', { text: `Top songs ${when}` }),
        table(['#', 'Song', 'Plays'], d.top.map((x, i) => h('tr', {}, h('td', { text: String(i + 1) }),
          h('td', {}, h('div', { class: 'ellip', text: x.title }), h('div', { class: 'sub ellip', text: x.channel })), h('td', { text: String(x.plays) }))))),
      h('section', { class: 'card problems' }, h('h2', { text: 'Problems' }), h('div', { class: 'big', text: String(d.problems) }),
        h('p', { class: 'sub', text: `Songs that failed to play ${when}` }),
        d.reasons.map((x) => h('div', { class: 'legend' }, h('span', { class: 'ellip', text: x.reason }), h('strong', { text: String(x.count) }))))),
    h('div', { class: 'row' },
      h('section', { class: 'card' }, h('h2', { text: 'Listening habits' }),
        h('p', {}, `${d.plays} songs played ${when}. `, h('strong', { text: `${d.earlySkipRate}%` }), ' were skipped in the first 30 seconds.'),
        h('div', { class: 'stats3' },
          h('div', {}, h('strong', { text: `${d.minutesPerSession ?? 0} min` }), h('span', { class: 'sub', text: `per listening session (${d.sessions ?? 0})` })),
          h('div', {}, h('strong', { text: String(d.newArtistsPerWeek ?? 0) }), h('span', { class: 'sub', text: 'new artists per person per week' })),
          h('div', {}, h('strong', { text: `${d.repeatRate ?? 0}%` }), h('span', { class: 'sub', text: 'of plays were songs heard before' }))),
        d.intents.map((x) => h('div', { class: 'legend' }, h('span', { text: INTENTS[x.intent] || x.intent }), h('strong', { text: String(x.plays) }))),
        d.fx.length ? h('p', { class: 'sub', text: `Versions played: ${d.fx.map((x) => `${x.fx} ${x.plays}`).join(' · ')}` }) : null),
      h('section', { class: 'card' }, h('h2', { text: `People (${people.users.length})` }),
        waiting.length ? h('p', { class: 'warn', text: `${waiting.length} waiting for you to approve in the app` }) : null,
        h('div', { class: 'people' }, people.users.slice(0, 40).map((u) => h('div', { class: 'person' },
          h('div', { class: 'ellip', text: u.name || u.email }),
          h('div', { class: 'sub ellip', text: [u.role === 'owner' ? 'Owner' : { active: 'Member', pending: 'Waiting', declined: 'Declined', removed: 'Removed' }[u.status],
            u.stats && u.stats.lastSeen ? `active ${ago(u.stats.lastSeen)}` : ''].filter(Boolean).join(' · ') })))))));
}

/* ---------------------------------------------------------------- start */
$('#signIn').addEventListener('click', signIn);
$('#signOut').addEventListener('click', signOut);
(async () => {
  if (await finishSignIn()) return;
  if (store.get('token')) show(); else gate('');
})();
