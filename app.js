import { PROGRAM, EXERCISES, RIR_NOTE, MAX_DB_LB, repRangeLabel, sortSessions, lastPerformance, progressionHint, topSet, epley } from '/program.js';
import { DAILY_ITEMS, LIFTING_ITEMS, WORKDAY_HABITS, OUTLOOK, CAUTION, DAILY_MINUTES, currentStreak, completedCount, dayStatus, recentDates } from '/posture.js';
import {
  DAILY_ITEMS as HIPS_DAILY_ITEMS, LIFTING_ITEMS as HIPS_LIFTING_ITEMS, STRETCH_NOTES,
  OUTLOOK as HIPS_OUTLOOK, CAUTION as HIPS_CAUTION, DAILY_MINUTES as HIPS_DAILY_MINUTES,
  currentStreak as hipsStreak, completedCount as hipsCompletedCount, dayStatus as hipsDayStatus, recentDates as hipsRecentDates,
} from '/hips.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = { token: 'liftlog.token', draft: 'liftlog.draft', cache: 'liftlog.sessions', posture: 'liftlog.posture', hips: 'liftlog.hips' };
const todayStr = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fmtDate = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

let token = localStorage.getItem(LS.token) || '';
let sessions = JSON.parse(localStorage.getItem(LS.cache) || '[]');
let draft = JSON.parse(localStorage.getItem(LS.draft) || 'null');
let tab = 'log';
let progressKey = null;
let openHist = null;
let postureDays = readPostureCache();
let postureDate = null;
let postureSave = Promise.resolve();
const postureLatest = new Map();
let hipsDays = readHipsCache();
let hipsDate = null;
let hipsSave = Promise.resolve();
const hipsLatest = new Map();

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200); }
const saveDraft = () => draft ? localStorage.setItem(LS.draft, JSON.stringify(draft)) : localStorage.removeItem(LS.draft);

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, ...(opts.headers || {}) } });
  if (res.status === 401) { const e = new Error('unauthorized'); e.status = 401; throw e; }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'HTTP ' + res.status);
  return body;
}

function readPostureCache() {
  try {
    const v = JSON.parse(localStorage.getItem(LS.posture) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

async function loadPosture() {
  try {
    const r = await api('/api/posture');
    postureDays = r.days && typeof r.days === 'object' && !Array.isArray(r.days) ? r.days : {};
    localStorage.setItem(LS.posture, JSON.stringify(postureDays));
  } catch (e) {
    if (e.status === 401) throw e;
    postureDays = readPostureCache();
  }
}

function readHipsCache() {
  try {
    const v = JSON.parse(localStorage.getItem(LS.hips) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

async function loadHips() {
  try {
    const r = await api('/api/hips');
    hipsDays = r.days && typeof r.days === 'object' && !Array.isArray(r.days) ? r.days : {};
    localStorage.setItem(LS.hips, JSON.stringify(hipsDays));
  } catch (e) {
    if (e.status === 401) throw e;
    hipsDays = readHipsCache();
  }
}

async function loadSessions() {
  $('#sync').textContent = 'syncing…';
  try {
    const r = await api('/api/sessions');
    sessions = r.sessions;
    localStorage.setItem(LS.cache, JSON.stringify(sessions));
    $('#sync').textContent = `${sessions.length} sessions`;
    return true;
  } catch (e) {
    if (e.status === 401) throw e;
    $('#sync').textContent = 'offline (cached)';
    return false;
  }
}

// ---------- gate ----------
function showGate(msg = '') { $('#app').classList.add('hidden'); $('#gate').classList.remove('hidden'); $('#gate-err').textContent = msg; }
$('#gate-form').addEventListener('submit', async e => {
  e.preventDefault();
  token = $('#gate-input').value.trim();
  try { await boot(); } catch { /* handled */ }
});

async function boot() {
  try {
    await loadSessions();
    await loadPosture();
    await loadHips();
  } catch (e) {
    if (e.status === 401) { localStorage.removeItem(LS.token); return showGate(token ? 'Wrong token.' : ''); }
  }
  localStorage.setItem(LS.token, token);
  $('#gate').classList.add('hidden'); $('#app').classList.remove('hidden');
  render();
}

// ---------- tabs ----------
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
  tab = b.dataset.tab;
  if (tab === 'posture') postureDate = todayStr();
  if (tab === 'hips') hipsDate = todayStr();
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
  render();
  if (tab === 'posture' || tab === 'hips') requestAnimationFrame(centerSelectedDay);
  window.scrollTo(0, 0);
}));

function render() {
  if (tab === 'log') return draft ? renderWorkout() : renderDayPicker();
  if (tab === 'history') return renderHistory();
  if (tab === 'posture') return renderPosture();
  if (tab === 'hips') return renderHips();
  return renderProgress();
}

// ---------- log: day picker ----------
function renderDayPicker() {
  $('#title').textContent = 'Lift Log';
  const last = sortSessions(sessions)[0];
  const next = last ? (last.day % PROGRAM.length) + 1 : 1;
  $('#view').innerHTML = `
    <div class="rir">🎯 ${esc(RIR_NOTE)}</div>
    <h2>Start a workout</h2>
    <p class="muted small">${last ? `Last: Day ${last.day} · ${esc(last.dayName)} on ${fmtDate(last.date)}` : 'No sessions yet.'}</p>
    <div class="days">
      ${PROGRAM.map(d => `<button class="btn day-btn ${d.day === next ? 'suggest' : ''}" data-day="${d.day}">
        <span class="d">Day ${d.day}${d.day === next ? ' · up next' : ''}</span>
        <span class="n">${esc(d.name)}</span>
        <span class="l">${d.exercises.length} exercises</span></button>`).join('')}
    </div>`;
  $('#view').querySelectorAll('[data-day]').forEach(b => b.addEventListener('click', () => startWorkout(Number(b.dataset.day))));
}

function startWorkout(day) {
  const d = PROGRAM.find(x => x.day === day);
  draft = {
    id: uid(), day, date: todayStr(), startedAt: new Date().toISOString(), rpe: null, note: '',
    exercises: d.exercises.map(e => {
      const last = lastPerformance(sessions, e.key);
      return {
        key: e.key,
        sets: Array.from({ length: e.sets }, (_, i) => {
          const p = last ? (last.sets[i] || last.sets[last.sets.length - 1]) : null;
          return { weight: p ? p.weight : '', reps: p ? p.reps : '', done: false };
        }),
      };
    }),
  };
  saveDraft(); render(); window.scrollTo(0, 0);
}

// ---------- log: workout ----------
function renderWorkout() {
  const d = PROGRAM.find(x => x.day === draft.day);
  $('#title').textContent = `Day ${d.day} · ${d.name}`;
  const cards = draft.exercises.map((de, ei) => {
    const def = EXERCISES[de.key];
    const last = lastPerformance(sessions, de.key);
    const hint = progressionHint(def, last);
    const badge = hint ? `<span class="badge ${hint.type === 'add_weight' ? 'add' : 'slow'}">${hint.type === 'add_weight' ? '⬆ ' : '⏱ '}${esc(hint.label)}</span>` : '';
    const lastTxt = last ? `Last (${fmtDate(last.date)}): ${last.sets.map(s => `${s.weight || 'BW'}×${s.reps}`).join(', ')}` : 'No history yet';
    const repsLabel = def.repsLabel || 'reps';
    return `<div class="card" data-ex="${ei}">
      <div class="ex-head"><div><h3>${esc(def.name)}</h3><div class="muted small">${esc(repRangeLabel(def))}</div></div>${badge}</div>
      <div class="last">${esc(lastTxt)}</div>
      ${de.sets.map((s, si) => `<div class="set ${s.done ? 'is-done' : ''}" data-set="${si}">
        <div class="num">${si + 1}</div>
        <div class="field"><label>lb</label><input inputmode="decimal" type="number" min="0" max="${MAX_DB_LB}" step="0.5" data-f="weight" value="${esc(s.weight)}"></div>
        <div class="field"><label>${esc(repsLabel)}</label><input inputmode="numeric" type="number" min="0" max="300" step="1" data-f="reps" value="${esc(s.reps)}"></div>
        <button class="done ${s.done ? 'on' : ''}" data-done aria-label="Mark set done">✓</button>
      </div>`).join('')}
      <div class="row"><button class="btn small" data-addset>+ Set</button><button class="btn small" data-rmset ${de.sets.length <= 1 ? 'disabled' : ''}>− Set</button></div>
    </div>`;
  }).join('');

  $('#view').innerHTML = `
    <div class="rir">🎯 ${esc(RIR_NOTE)} Tap ✓ after each set.</div>
    <div class="card"><label class="muted small">Date</label><input type="date" id="w-date" value="${esc(draft.date)}"></div>
    ${cards}
    <div class="card">
      <h3>Session RPE <span class="muted small">(optional)</span></h3>
      <div class="rpe" style="margin-top:8px">${[1,2,3,4,5,6,7,8,9,10].map(n => `<button data-rpe="${n}" class="${draft.rpe === n ? 'on' : ''}">${n}</button>`).join('')}</div>
      <h3 style="margin-top:14px">Note <span class="muted small">(optional)</span></h3>
      <textarea id="w-note" placeholder="How did it feel? Anything to remember?" style="margin-top:8px">${esc(draft.note)}</textarea>
    </div>
    <div class="sticky-save"><button class="btn primary big" id="w-save">Save workout</button></div>
    <button class="btn danger big" id="w-discard" style="margin-top:10px">Discard workout</button>`;

  $('#w-date').addEventListener('change', e => { draft.date = e.target.value; saveDraft(); });
  $('#w-note').addEventListener('input', e => { draft.note = e.target.value; saveDraft(); });
  $('#view').querySelectorAll('[data-rpe]').forEach(b => b.addEventListener('click', () => {
    const n = Number(b.dataset.rpe); draft.rpe = draft.rpe === n ? null : n; saveDraft();
    $('#view').querySelectorAll('[data-rpe]').forEach(x => x.classList.toggle('on', Number(x.dataset.rpe) === draft.rpe));
  }));
  $('#view').querySelectorAll('[data-ex]').forEach(card => {
    const de = draft.exercises[Number(card.dataset.ex)];
    card.querySelectorAll('[data-set]').forEach(row => {
      const s = de.sets[Number(row.dataset.set)];
      row.querySelectorAll('input').forEach(inp => {
        inp.addEventListener('input', () => { s[inp.dataset.f] = inp.value === '' ? '' : Number(inp.value); saveDraft(); });
        inp.addEventListener('focus', () => inp.select());
        inp.addEventListener('blur', () => {
          if (inp.dataset.f === 'weight' && Number(inp.value) > MAX_DB_LB) { inp.value = MAX_DB_LB; s.weight = MAX_DB_LB; saveDraft(); toast(`Max is ${MAX_DB_LB} lb`); }
        });
      });
      row.querySelector('[data-done]').addEventListener('click', () => {
        s.done = !s.done; saveDraft();
        row.classList.toggle('is-done', s.done); row.querySelector('[data-done]').classList.toggle('on', s.done);
        if (s.done && navigator.vibrate) navigator.vibrate(15);
      });
    });
    card.querySelector('[data-addset]').addEventListener('click', () => { const l = de.sets[de.sets.length - 1]; de.sets.push({ weight: l ? l.weight : '', reps: l ? l.reps : '', done: false }); saveDraft(); renderKeepScroll(); });
    card.querySelector('[data-rmset]').addEventListener('click', () => { if (de.sets.length > 1) { de.sets.pop(); saveDraft(); renderKeepScroll(); } });
  });
  $('#w-save').addEventListener('click', saveWorkout);
  $('#w-discard').addEventListener('click', () => { if (confirm('Discard this workout? Nothing will be saved.')) { draft = null; saveDraft(); render(); } });
}
function renderKeepScroll() {
  const y = window.scrollY;
  const strip = document.querySelector('#view .daystrip');
  const sx = strip ? strip.scrollLeft : 0;
  const active = document.activeElement;
  const focusKey = active && active.dataset ? active.dataset.key : '';
  const focusGroup = active && active.dataset ? active.dataset.group : '';
  render();
  window.scrollTo(0, y);
  const next = document.querySelector('#view .daystrip');
  if (next) next.scrollLeft = sx;
  if (focusKey) {
    const again = document.querySelector('#view .check[data-group="' + CSS.escape(focusGroup) + '"][data-key="' + CSS.escape(focusKey) + '"]');
    if (again) again.focus({ preventScroll: true });
  }
}

async function saveWorkout() {
  const all = draft.exercises.flatMap(e => e.sets);
  const done = all.filter(s => s.done && Number(s.reps) > 0);
  const filled = all.filter(s => Number(s.reps) > 0);
  let useAll = false;
  if (!done.length) {
    if (!filled.length) return toast('Log at least one set');
    if (!confirm(`No sets are marked ✓. Save all ${filled.length} filled-in sets?`)) return;
    useAll = true;
  } else if (done.length < filled.length) {
    if (!confirm(`Save ${done.length} completed set(s)? ${filled.length - done.length} unchecked set(s) will be skipped.`)) return;
  }
  const body = {
    id: draft.id, date: draft.date, day: draft.day, rpe: draft.rpe, note: draft.note.trim(),
    exercises: draft.exercises.map(e => ({ key: e.key, sets: e.sets.filter(s => (useAll || s.done) && Number(s.reps) > 0).map(s => ({ weight: Number(s.weight) || 0, reps: Number(s.reps) })) })).filter(e => e.sets.length),
  };
  const btn = $('#w-save'); btn.disabled = true; btn.textContent = 'Saving…';
  try {
    await api('/api/sessions', { method: 'POST', body: JSON.stringify(body) });
    draft = null; saveDraft();
    await loadSessions();
    toast('Workout saved 💪');
    tab = 'history'; document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === 'history'));
    render(); window.scrollTo(0, 0);
  } catch (e) {
    if (e.status === 401) return showGate('Token rejected.');
    toast('Save failed: ' + e.message + ' (draft kept)');
    btn.disabled = false; btn.textContent = 'Save workout';
  }
}

// ---------- history ----------
function renderHistory() {
  $('#title').textContent = 'History';
  const list = sortSessions(sessions);
  if (!list.length) { $('#view').innerHTML = '<div class="card muted">No sessions logged yet.</div>'; return; }
  $('#view').innerHTML = list.map(s => {
    const sets = s.exercises.reduce((n, e) => n + e.sets.length, 0);
    const vol = s.exercises.reduce((n, e) => n + e.sets.reduce((m, x) => m + x.weight * x.reps, 0), 0);
    const open = openHist === s.id;
    return `<div class="card hist-item" data-id="${esc(s.id)}">
      <div class="hist-top"><div><h3>${fmtDate(s.date)}</h3><div class="muted small">Day ${s.day} · ${esc(s.dayName)}</div></div>
      <div class="muted small" style="text-align:right">${sets} sets<br>${vol.toLocaleString()} lb${s.rpe ? ` · RPE ${s.rpe}` : ''}</div></div>
      ${open ? `<div class="hist-body">
        ${s.exercises.map(e => `<div class="exl"><span>${esc(e.name)}</span><span class="muted">${e.sets.map(x => `${x.weight || 'BW'}×${x.reps}`).join(', ')}</span></div>`).join('')}
        ${s.note ? `<p>📝 ${esc(s.note)}</p>` : ''}
        <button class="btn danger" data-del="${esc(s.id)}" style="margin-top:8px;width:100%">Delete session</button>
      </div>` : ''}
    </div>`;
  }).join('');
  $('#view').querySelectorAll('.hist-item').forEach(c => c.addEventListener('click', e => {
    if (e.target.closest('[data-del]')) return;
    openHist = openHist === c.dataset.id ? null : c.dataset.id; renderKeepScroll();
  }));
  $('#view').querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Delete this session permanently?')) return;
    try { await api('/api/sessions?id=' + encodeURIComponent(b.dataset.del), { method: 'DELETE' }); await loadSessions(); toast('Deleted'); render(); }
    catch (e) { toast('Delete failed: ' + e.message); }
  }));
}

// ---------- progress ----------
function renderProgress() {
  $('#title').textContent = 'Progress';
  const performed = new Set(sessions.flatMap(s => s.exercises.map(e => e.key)));
  if (!progressKey) progressKey = [...performed][0] || PROGRAM[0].exercises[0].key;
  const def = EXERCISES[progressKey];
  const points = sortSessions(sessions).reverse().map(s => {
    const e = s.exercises.find(x => x.key === progressKey);
    if (!e) return null;
    const t = topSet(e.sets);
    return { date: s.date, w: t.weight, r: t.reps, y: t.weight > 0 ? t.weight * t.reps : t.reps, e1: Math.max(...e.sets.map(x => epley(x.weight, x.reps))) };
  }).filter(Boolean);
  const bw = points.length && points.every(p => !p.w);
  const maxW = points.length ? Math.max(...points.map(p => p.w)) : 0;
  const best = points.reduce((b, p) => (!b || p.y > b.y ? p : b), null);
  const bestE1 = points.reduce((m, p) => Math.max(m, p.e1), 0);
  const hint = progressionHint(def, lastPerformance(sessions, progressKey));

  $('#view').innerHTML = `
    <div class="card">
      <select id="p-ex">${PROGRAM.map(d => `<optgroup label="Day ${d.day} · ${esc(d.name)}">${d.exercises.map(e => `<option value="${e.key}" ${e.key === progressKey ? 'selected' : ''}>${esc(e.name)}${performed.has(e.key) ? '' : ' (no data)'}</option>`).join('')}</optgroup>`).join('')}</select>
    </div>
    <div class="card">
      <div class="ex-head"><div><h3>${esc(def.name)}</h3><div class="muted small">Top set ${bw ? 'reps' : 'weight × reps'} per session · ${esc(repRangeLabel(def))}</div></div>${hint ? `<span class="badge ${hint.type === 'add_weight' ? 'add' : 'slow'}">${esc(hint.label)}</span>` : ''}</div>
      ${points.length ? chart(points, bw) : '<p class="muted">No data for this exercise yet.</p>'}
      ${points.length ? `<div class="stats">
        <div class="stat"><span class="muted small">Best set</span><b>${best.w || 'BW'} × ${best.r}</b></div>
        <div class="stat"><span class="muted small">Heaviest</span><b>${maxW ? maxW + ' lb' : 'BW'}</b></div>
        <div class="stat"><span class="muted small">Est. 1RM</span><b>${bestE1 ? bestE1 + ' lb' : '–'}</b></div>
        <div class="stat"><span class="muted small">Sessions</span><b>${points.length}</b></div>
      </div>
      <div class="hist-body">${points.slice().reverse().slice(0, 10).map(p => `<div class="exl"><span>${fmtDate(p.date)}</span><span class="muted">${p.w || 'BW'} × ${p.r}${p.w ? ` = ${p.y}` : ''}</span></div>`).join('')}</div>` : ''}
    </div>`;
  $('#p-ex').addEventListener('change', e => { progressKey = e.target.value; render(); });
}

function chart(points, bw) {
  const W = 340, H = 200, pl = 40, pr = 12, pt = 14, pb = 28;
  const ys = points.map(p => p.y);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (lo === hi) { lo = Math.max(0, lo - 10); hi = hi + 10; }
  const pad = (hi - lo) * 0.1; lo = Math.max(0, lo - pad); hi += pad;
  const x = i => points.length === 1 ? (pl + W - pr) / 2 : pl + i * (W - pl - pr) / (points.length - 1);
  const y = v => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const grid = [0, 0.5, 1].map(f => { const v = lo + f * (hi - lo); return `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="#2b303b"/><text x="${pl - 6}" y="${y(v) + 4}" fill="#8b93a7" font-size="10" text-anchor="end">${Math.round(v)}</text>`; }).join('');
  const short = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const last = points[points.length - 1];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Top set progress chart">
    ${grid}
    <path d="${path}" fill="none" stroke="#4f8cff" stroke-width="2.5" stroke-linejoin="round"/>
    ${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.y)}" r="4" fill="#4f8cff"><title>${p.date}: ${p.w || 'BW'}×${p.r}</title></circle>`).join('')}
    <text x="${pl}" y="${H - 8}" fill="#8b93a7" font-size="10">${short(points[0].date)}</text>
    <text x="${W - pr}" y="${H - 8}" fill="#8b93a7" font-size="10" text-anchor="end">${short(last.date)}</text>
    <text x="${Math.min(x(points.length - 1), W - pr - 4)}" y="${Math.max(y(last.y) - 9, 10)}" fill="#e8eaf0" font-size="11" font-weight="700" text-anchor="end">${last.w ? `${last.w}×${last.r}` : `${last.r}`}</text>
  </svg>`;
}

// ---------- posture ----------
function entryFor(date) {
  const e = postureDays[date];
  if (!e || typeof e !== 'object') return { daily: [], lifting: [] };
  return {
    daily: Array.isArray(e.daily) ? e.daily : [],
    lifting: Array.isArray(e.lifting) ? e.lifting : [],
  };
}

function checkList(items, selected, group) {
  const have = new Set(selected);
  return items.map(item => {
    const on = have.has(item.key);
    return `<button type="button" class="check" data-group="${esc(group)}" data-key="${esc(item.key)}" aria-pressed="${on ? 'true' : 'false'}">
      <span class="tick" aria-hidden="true">✓</span>
      <span class="check-copy">
        <span class="check-name">${esc(item.name)}</span>
        ${item.dose ? `<span class="check-dose">${esc(item.dose)}</span>` : ''}
        <span class="check-how">${esc(item.how)}</span>
      </span>
    </button>`;
  }).join('');
}

function centerSelectedDay() {
  const strip = document.querySelector('#view .daystrip');
  const on = strip && strip.querySelector('.daypill.on');
  if (!strip || !on) return;
  strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
}

function streakHint(today) {
  const streak = currentStreak(postureDays, today);
  if (dayStatus(postureDays, today) === 'complete') return 'Today is done.';
  if (streak > 0) return 'Finish today to keep the streak going.';
  return `Complete all ${DAILY_ITEMS.length} daily items to start a streak.`;
}

function renderPosture() {
  const today = todayStr();
  if (!postureDate) postureDate = today;
  $('#title').textContent = 'Posture';
  const entry = entryFor(postureDate);
  const trained = sessions.some(s => s.date === postureDate);
  const dailyDone = dayStatus(postureDays, postureDate) === 'complete';
  const streak = currentStreak(postureDays, today);
  const done7 = completedCount(postureDays, today, 7);
  const pills = recentDates(today, 14).map(date => {
    const status = dayStatus(postureDays, date);
    const dt = new Date(date + 'T12:00:00');
    const wd = date === today ? 'Today' : dt.toLocaleDateString(undefined, { weekday: 'short' });
    const label = `${fmtDate(date)}, ${status === 'complete' ? 'complete' : status === 'partial' ? 'partial' : 'not done'}`;
    return `<button type="button" class="daypill ${status} ${date === postureDate ? 'on' : ''}" data-date="${esc(date)}" aria-pressed="${date === postureDate ? 'true' : 'false'}" aria-label="${esc(label)}">
      <span class="wd">${esc(wd)}</span><span class="dn">${dt.getDate()}</span>
    </button>`;
  }).join('');

  $('#view').innerHTML = `
    <div class="card">
      <h2>Forward head posture</h2>
      <p class="muted small">Daily work is about ${DAILY_MINUTES} min. The streak counts only the daily list.</p>
      <div class="stats">
        <div class="stat"><span class="muted small">Daily streak</span><b>${streak} ${streak === 1 ? 'day' : 'days'}</b></div>
        <div class="stat"><span class="muted small">Last 7 days</span><b>${done7} / 7</b></div>
      </div>
      <p class="muted small" style="margin:10px 0 8px">${esc(streakHint(today))}</p>
      <div class="daystrip">${pills}</div>
    </div>
    <div class="card ${dailyDone ? 'done-card' : ''}">
      <div class="ex-head">
        <div><h3>${postureDate === today ? 'Today' : fmtDate(postureDate)}</h3><div class="muted small">About ${DAILY_MINUTES} min</div></div>
        <span class="badge ${dailyDone ? 'add' : 'todo'}">${entry.daily.length}/${DAILY_ITEMS.length}</span>
      </div>
      ${checkList(DAILY_ITEMS, entry.daily, 'daily')}
    </div>
    <div class="card ${trained ? 'train-card' : ''}">
      <div class="ex-head">
        <div>
          <h3>Lifting-day add-ons</h3>
          <div class="muted small">${trained ? 'Workout logged this day. ' : ''}Check these on days you lift. Not part of the streak.</div>
        </div>
        <span class="badge todo">${entry.lifting.length}/${LIFTING_ITEMS.length}</span>
      </div>
      ${checkList(LIFTING_ITEMS, entry.lifting, 'lifting')}
    </div>
    <div class="card">
      <h3>Workday habits</h3>
      <ul class="plain">${WORKDAY_HABITS.map(h => `<li>${esc(h)}</li>`).join('')}</ul>
    </div>
    <div class="card note">
      <h3>What to expect</h3>
      <p style="margin-top:8px">${esc(OUTLOOK)}</p>
      <p class="caution">${esc(CAUTION)}</p>
    </div>`;

  $('#view').querySelectorAll('.daypill').forEach(b => b.addEventListener('click', () => {
    postureDate = b.dataset.date;
    renderKeepScroll();
    requestAnimationFrame(centerSelectedDay);
  }));
  $('#view').querySelectorAll('.check').forEach(b => b.addEventListener('click', () => togglePosture(b.dataset.group, b.dataset.key)));
}

function togglePosture(group, key) {
  if (group !== 'daily' && group !== 'lifting') return;
  const items = group === 'daily' ? DAILY_ITEMS : LIFTING_ITEMS;
  if (!items.some(i => i.key === key)) return;
  const prev = entryFor(postureDate);
  const daily = new Set(prev.daily);
  const lifting = new Set(prev.lifting);
  const set = group === 'daily' ? daily : lifting;
  if (set.has(key)) set.delete(key); else set.add(key);
  const next = {
    daily: DAILY_ITEMS.map(i => i.key).filter(k => daily.has(k)),
    lifting: LIFTING_ITEMS.map(i => i.key).filter(k => lifting.has(k)),
  };
  if (!next.daily.length && !next.lifting.length) delete postureDays[postureDate];
  else postureDays[postureDate] = next;
  localStorage.setItem(LS.posture, JSON.stringify(postureDays));
  if (navigator.vibrate) navigator.vibrate(15);
  renderKeepScroll();
  queuePostureSave(postureDate);
}

function queuePostureSave(date) {
  const entry = entryFor(date);
  const stored = postureDays[date];
  const body = { date, daily: stored ? entry.daily : [], lifting: stored ? entry.lifting : [] };
  postureLatest.set(date, body);
  $('#sync').textContent = 'saving…';
  postureSave = postureSave.then(() => flushPosture(body)).catch(err => console.error(err));
}

async function flushPosture(body) {
  if (postureLatest.get(body.date) !== body) return;
  try {
    await api('/api/posture', { method: 'POST', body: JSON.stringify(body), keepalive: true });
    if (postureLatest.get(body.date) !== body) return;
    if (tab === 'posture') {
      $('#sync').textContent = 'saved';
      clearTimeout(flushPosture._t);
      flushPosture._t = setTimeout(() => {
        if ($('#sync').textContent === 'saved') $('#sync').textContent = `${sessions.length} sessions`;
      }, 1200);
    }
  } catch (e) {
    if (postureLatest.get(body.date) !== body) return;
    if (e.status === 401) return showGate('Token rejected.');
    toast('Could not save posture: ' + e.message);
    await loadPosture();
    if (tab === 'posture') renderKeepScroll();
  }
}

// ---------- hips ----------
function hipsEntryFor(date) {
  const e = hipsDays[date];
  if (!e || typeof e !== 'object') return { daily: [], lifting: [] };
  return {
    daily: Array.isArray(e.daily) ? e.daily : [],
    lifting: Array.isArray(e.lifting) ? e.lifting : [],
  };
}

function hipsStreakHint(today) {
  const streak = hipsStreak(hipsDays, today);
  if (hipsDayStatus(hipsDays, today) === 'complete') return 'Today is done.';
  if (streak > 0) return 'Finish today to keep the streak going.';
  return `Complete all ${HIPS_DAILY_ITEMS.length} daily items to start a streak.`;
}

function renderHips() {
  const today = todayStr();
  if (!hipsDate) hipsDate = today;
  $('#title').textContent = 'Hips';
  const entry = hipsEntryFor(hipsDate);
  const trained = sessions.some(s => s.date === hipsDate);
  const dailyDone = hipsDayStatus(hipsDays, hipsDate) === 'complete';
  const streak = hipsStreak(hipsDays, today);
  const done7 = hipsCompletedCount(hipsDays, today, 7);
  const pills = hipsRecentDates(today, 14).map(date => {
    const status = hipsDayStatus(hipsDays, date);
    const dt = new Date(date + 'T12:00:00');
    const wd = date === today ? 'Today' : dt.toLocaleDateString(undefined, { weekday: 'short' });
    const label = `${fmtDate(date)}, ${status === 'complete' ? 'complete' : status === 'partial' ? 'partial' : 'not done'}`;
    return `<button type="button" class="daypill ${status} ${date === hipsDate ? 'on' : ''}" data-date="${esc(date)}" aria-pressed="${date === hipsDate ? 'true' : 'false'}" aria-label="${esc(label)}">
      <span class="wd">${esc(wd)}</span><span class="dn">${dt.getDate()}</span>
    </button>`;
  }).join('');

  $('#view').innerHTML = `
    <div class="card">
      <h2>Tight hamstrings and weak glutes</h2>
      <p class="muted small">Daily work is about ${HIPS_DAILY_MINUTES} min. The streak counts only the daily list.</p>
      <div class="stats">
        <div class="stat"><span class="muted small">Daily streak</span><b>${streak} ${streak === 1 ? 'day' : 'days'}</b></div>
        <div class="stat"><span class="muted small">Last 7 days</span><b>${done7} / 7</b></div>
      </div>
      <p class="muted small" style="margin:10px 0 8px">${esc(hipsStreakHint(today))}</p>
      <div class="daystrip">${pills}</div>
    </div>
    <div class="card ${dailyDone ? 'done-card' : ''}">
      <div class="ex-head">
        <div><h3>${hipsDate === today ? 'Today' : fmtDate(hipsDate)}</h3><div class="muted small">About ${HIPS_DAILY_MINUTES} min</div></div>
        <span class="badge ${dailyDone ? 'add' : 'todo'}">${entry.daily.length}/${HIPS_DAILY_ITEMS.length}</span>
      </div>
      ${checkList(HIPS_DAILY_ITEMS, entry.daily, 'daily')}
    </div>
    <div class="card ${trained ? 'train-card' : ''}">
      <div class="ex-head">
        <div>
          <h3>Lifting-day add-ons</h3>
          <div class="muted small">${trained ? 'Workout logged this day. ' : ''}Full Body A/B/C. Check these on days you lift. Not part of the streak.</div>
        </div>
        <span class="badge todo">${entry.lifting.length}/${HIPS_LIFTING_ITEMS.length}</span>
      </div>
      ${checkList(HIPS_LIFTING_ITEMS, entry.lifting, 'lifting')}
    </div>
    <div class="card">
      <h3>Notes</h3>
      <ul class="plain">${STRETCH_NOTES.map(h => `<li>${esc(h)}</li>`).join('')}</ul>
    </div>
    <div class="card note">
      <h3>What to expect</h3>
      <p style="margin-top:8px">${esc(HIPS_OUTLOOK)}</p>
      <p class="caution">${esc(HIPS_CAUTION)}</p>
    </div>`;

  $('#view').querySelectorAll('.daypill').forEach(b => b.addEventListener('click', () => {
    hipsDate = b.dataset.date;
    renderKeepScroll();
    requestAnimationFrame(centerSelectedDay);
  }));
  $('#view').querySelectorAll('.check').forEach(b => b.addEventListener('click', () => toggleHips(b.dataset.group, b.dataset.key)));
}

function toggleHips(group, key) {
  if (group !== 'daily' && group !== 'lifting') return;
  const items = group === 'daily' ? HIPS_DAILY_ITEMS : HIPS_LIFTING_ITEMS;
  if (!items.some(i => i.key === key)) return;
  const prev = hipsEntryFor(hipsDate);
  const daily = new Set(prev.daily);
  const lifting = new Set(prev.lifting);
  const set = group === 'daily' ? daily : lifting;
  if (set.has(key)) set.delete(key); else set.add(key);
  const next = {
    daily: HIPS_DAILY_ITEMS.map(i => i.key).filter(k => daily.has(k)),
    lifting: HIPS_LIFTING_ITEMS.map(i => i.key).filter(k => lifting.has(k)),
  };
  if (!next.daily.length && !next.lifting.length) delete hipsDays[hipsDate];
  else hipsDays[hipsDate] = next;
  localStorage.setItem(LS.hips, JSON.stringify(hipsDays));
  if (navigator.vibrate) navigator.vibrate(15);
  renderKeepScroll();
  queueHipsSave(hipsDate);
}

function queueHipsSave(date) {
  const entry = hipsEntryFor(date);
  const stored = hipsDays[date];
  const body = { date, daily: stored ? entry.daily : [], lifting: stored ? entry.lifting : [] };
  hipsLatest.set(date, body);
  $('#sync').textContent = 'saving…';
  hipsSave = hipsSave.then(() => flushHips(body)).catch(err => console.error(err));
}

async function flushHips(body) {
  if (hipsLatest.get(body.date) !== body) return;
  try {
    await api('/api/hips', { method: 'POST', body: JSON.stringify(body), keepalive: true });
    if (hipsLatest.get(body.date) !== body) return;
    if (tab === 'hips') {
      $('#sync').textContent = 'saved';
      clearTimeout(flushHips._t);
      flushHips._t = setTimeout(() => {
        if ($('#sync').textContent === 'saved') $('#sync').textContent = `${sessions.length} sessions`;
      }, 1200);
    }
  } catch (e) {
    if (hipsLatest.get(body.date) !== body) return;
    if (e.status === 401) return showGate('Token rejected.');
    toast('Could not save hips: ' + e.message);
    await loadHips();
    if (tab === 'hips') renderKeepScroll();
  }
}

// ---------- start ----------
const qp = new URLSearchParams(location.search);
if (qp.get('token')) { token = qp.get('token'); history.replaceState(null, '', location.pathname); }
if (token) boot(); else showGate();
