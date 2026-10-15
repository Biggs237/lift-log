import { PROGRAM, EXERCISES, RIR_NOTE, MAX_DB_LB, repRangeLabel, sortSessions, lastPerformance, progressionHint, topSet, epley } from '/program.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = { token: 'liftlog.token', draft: 'liftlog.draft', cache: 'liftlog.sessions' };
const todayStr = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fmtDate = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

let token = localStorage.getItem(LS.token) || '';
let sessions = JSON.parse(localStorage.getItem(LS.cache) || '[]');
let draft = JSON.parse(localStorage.getItem(LS.draft) || 'null');
let tab = 'log';
let progressKey = null;
let openHist = null;

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200); }
const saveDraft = () => draft ? localStorage.setItem(LS.draft, JSON.stringify(draft)) : localStorage.removeItem(LS.draft);

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, ...(opts.headers || {}) } });
  if (res.status === 401) { const e = new Error('unauthorized'); e.status = 401; throw e; }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'HTTP ' + res.status);
  return body;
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
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
  render(); window.scrollTo(0, 0);
}));

function render() {
  if (tab === 'log') return draft ? renderWorkout() : renderDayPicker();
  if (tab === 'history') return renderHistory();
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
function renderKeepScroll() { const y = window.scrollY; render(); window.scrollTo(0, y); }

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

// ---------- start ----------
const qp = new URLSearchParams(location.search);
if (qp.get('token')) { token = qp.get('token'); history.replaceState(null, '', location.pathname); }
if (token) boot(); else showGate();
