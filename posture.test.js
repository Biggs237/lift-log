import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_ITEMS, LIFTING_ITEMS, addDays, applyPostureDay, completedCount, currentStreak,
  isDailyComplete, normalizePostureEntry, prunePostureDays,
} from './posture.js';

class BlobNotFoundError extends Error {
  constructor() {
    super('not found');
    this.name = 'BlobNotFoundError';
  }
}

const files = new Map();

mock.module('@vercel/blob', {
  namedExports: {
    BlobNotFoundError,
    async head(path) {
      const file = files.get(path);
      if (!file) throw new BlobNotFoundError();
      return { etag: file.etag };
    },
    async get(path) {
      const file = files.get(path);
      if (!file) return null;
      return { statusCode: 200, stream: new Response(file.text).body };
    },
    async put(path, body, opts = {}) {
      const text = typeof body === 'string' ? body : String(body);
      const existing = files.get(path);
      if (opts.ifMatch) {
        if (!existing || existing.etag !== opts.ifMatch) throw new Error('precondition failed');
      } else if (opts.allowOverwrite === false && existing) {
        throw new Error('already exists');
      }
      let hash = 0;
      for (let i = 0; i < text.length; i++) hash = (hash * 33 + text.charCodeAt(i)) >>> 0;
      files.set(path, { text, etag: 'etag-' + hash });
      return { url: 'mem://' + path };
    },
  },
});

process.env.LIFT_TOKEN = 'test-token';

const sessionsApi = await import('./api/sessions.js');
const summaryApi = await import('./api/summary.js');
const postureApi = await import('./api/posture.js');

const allDaily = DAILY_ITEMS.map(item => item.key);

function day(date, daily, lifting = []) {
  return { [date]: { daily, lifting } };
}

async function call(handler, method, path, body, token = 'test-token') {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const init = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await handler(new Request('http://test.local' + path, init));
  return { status: res.status, json: await res.json() };
}

test('date math stays on the calendar', () => {
  assert.equal(addDays('2026-10-31', 1), '2026-11-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
});

test('streak counts finished daily checklists and skips lifting-only days', () => {
  const partialToday = {
    ...day('2026-10-20', allDaily),
    ...day('2026-10-21', allDaily, ['db_shrugs']),
    ...day('2026-10-22', ['chin_tucks']),
  };
  assert.equal(currentStreak(partialToday, '2026-10-22'), 2);
  assert.equal(completedCount(partialToday, '2026-10-22', 7), 2);
  assert.equal(isDailyComplete({ daily: [], lifting: LIFTING_ITEMS.map(item => item.key) }), false);

  const throughToday = { ...partialToday, ...day('2026-10-22', allDaily) };
  assert.equal(currentStreak(throughToday, '2026-10-22'), 3);

  const gap = { ...day('2026-10-18', allDaily), ...day('2026-10-20', allDaily), ...day('2026-10-21', allDaily) };
  assert.equal(currentStreak(gap, '2026-10-21'), 2);
  assert.equal(currentStreak(day('2026-10-19', allDaily), '2026-10-21'), 0);
  assert.equal(currentStreak(day('2026-10-21', [], ['db_shrugs']), '2026-10-21'), 0);
});

test('checks are validated, ordered, and stored without touching sessions', () => {
  const saved = normalizePostureEntry({
    date: '2026-10-22',
    daily: ['wall_angels', 'chin_tucks', 'chin_tucks'],
    lifting: ['db_shrugs'],
  });
  assert.deepEqual(saved.daily, ['chin_tucks', 'wall_angels']);
  assert.throws(() => normalizePostureEntry({ date: '2026-02-31', daily: [], lifting: [] }), /YYYY-MM-DD/);
  assert.throws(() => normalizePostureEntry({ date: '2026-10-22', daily: ['db_shrugs'], lifting: [] }), /unknown posture item/);
  assert.throws(() => normalizePostureEntry({ date: '2026-10-22', daily: 'chin_tucks', lifting: [] }), /array/);

  const sessions = [{ id: 's1', note: 'keep' }];
  const data = { version: 1, sessions, updatedAt: 'keep-me' };
  applyPostureDay(data, { date: '2026-10-22', daily: ['chin_tucks'], lifting: [] });
  assert.equal(data.sessions, sessions);
  assert.equal(data.updatedAt, 'keep-me');
  assert.deepEqual(data.posture['2026-10-22'], { daily: ['chin_tucks'], lifting: [] });

  applyPostureDay(data, { date: '2026-10-22', daily: [], lifting: [] });
  assert.equal(data.posture['2026-10-22'], undefined);
  assert.equal(data.sessions, sessions);
  assert.deepEqual(sessions, [{ id: 's1', note: 'keep' }]);
});

test('old posture days are dropped before sessions are', () => {
  const posture = {};
  for (let i = 1; i <= 4; i++) posture['2026-01-0' + i] = { daily: ['chin_tucks'], lifting: [] };
  const sessions = [{ id: 'still-here' }];
  prunePostureDays(posture, 2);
  assert.deepEqual(Object.keys(posture), ['2026-01-03', '2026-01-04']);
  assert.deepEqual(sessions, [{ id: 'still-here' }]);
});

test('posture writes share the blob document and leave session routes alone', async () => {
  const sessionBody = {
    id: 'session-keep-1',
    date: '2026-10-22',
    day: 1,
    rpe: 7,
    note: 'keep-me',
    exercises: [
      { key: 'goblet_squat', sets: [{ weight: 30, reps: 10 }, { weight: 30, reps: 8 }] },
      { key: 'flat_db_press', sets: [{ weight: 25, reps: 12 }] },
    ],
  };

  const created = await call(sessionsApi.POST, 'POST', '/api/sessions', sessionBody);
  assert.equal(created.status, 201);
  assert.equal(created.json.session.note, 'keep-me');

  const before = await call(sessionsApi.GET, 'GET', '/api/sessions');
  assert.equal(before.status, 200);
  assert.equal(before.json.sessions.length, 1);

  const posted = await call(postureApi.POST, 'POST', '/api/posture', {
    date: '2026-10-21',
    daily: allDaily,
    lifting: ['incline_db_row', 'pull_press_balance'],
  });
  assert.equal(posted.status, 200);
  assert.deepEqual(posted.json.day.daily, allDaily);

  const after = await call(sessionsApi.GET, 'GET', '/api/sessions');
  assert.deepEqual(after.json.sessions, before.json.sessions);
  assert.equal(after.json.count, 1);

  const summary = await call(summaryApi.GET, 'GET', '/api/summary');
  assert.equal(summary.status, 200);
  assert.equal(summary.json.totals.sessions, 1);
  assert.equal(summary.json.totals.lastDate, '2026-10-22');
  assert.equal(summary.json.posture, undefined);
  assert.equal(summary.json.exercises.find(e => e.key === 'goblet_squat').maxWeight, 30);

  const checks = await call(postureApi.GET, 'GET', '/api/posture');
  assert.equal(checks.status, 200);
  assert.deepEqual(checks.json.days['2026-10-21'].lifting, ['incline_db_row', 'pull_press_balance']);
  assert.equal(checks.json.sessions, undefined);
  assert.equal(currentStreak(checks.json.days, '2026-10-22'), 1);

  const replaced = await call(sessionsApi.POST, 'POST', '/api/sessions', { ...sessionBody, note: 'updated-note' });
  assert.equal(replaced.status, 201);
  const stillThere = await call(postureApi.GET, 'GET', '/api/posture');
  assert.deepEqual(stillThere.json.days['2026-10-21'].daily, allDaily);
  const renamed = await call(sessionsApi.GET, 'GET', '/api/sessions');
  assert.equal(renamed.json.sessions[0].note, 'updated-note');
  assert.equal(renamed.json.sessions[0].exercises.length, 2);

  const cleared = await call(postureApi.POST, 'POST', '/api/posture', { date: '2026-10-21', daily: [], lifting: [] });
  assert.equal(cleared.status, 200);
  const empty = await call(postureApi.GET, 'GET', '/api/posture');
  assert.deepEqual(empty.json.days, {});
  const sessionsRemain = await call(sessionsApi.GET, 'GET', '/api/sessions');
  assert.equal(sessionsRemain.json.sessions.length, 1);
  assert.equal(sessionsRemain.json.sessions[0].id, 'session-keep-1');

  const rejected = await call(postureApi.POST, 'POST', '/api/posture', { date: '2026-10-21', daily: ['not-an-item'], lifting: [] });
  assert.equal(rejected.status, 400);
  const untouched = await call(sessionsApi.GET, 'GET', '/api/sessions');
  assert.deepEqual(untouched.json.sessions, sessionsRemain.json.sessions);

  const denied = await call(postureApi.GET, 'GET', '/api/posture', undefined, '');
  assert.equal(denied.status, 401);
  const deniedPost = await call(postureApi.POST, 'POST', '/api/posture', { date: '2026-10-21', daily: allDaily, lifting: [] }, '');
  assert.equal(deniedPost.status, 401);
  const stillLogged = await call(sessionsApi.GET, 'GET', '/api/sessions');
  assert.equal(stillLogged.json.sessions.length, 1);

  const removed = await call(sessionsApi.DELETE, 'DELETE', '/api/sessions?id=session-keep-1');
  assert.equal(removed.status, 200);
  await call(postureApi.POST, 'POST', '/api/posture', { date: '2026-10-20', daily: allDaily, lifting: [] });
  const afterDelete = await call(sessionsApi.GET, 'GET', '/api/sessions');
  assert.deepEqual(afterDelete.json.sessions, []);
  const postureLeft = await call(postureApi.GET, 'GET', '/api/posture');
  assert.deepEqual(postureLeft.json.days['2026-10-20'].daily, allDaily);
  const summaryAfter = await call(summaryApi.GET, 'GET', '/api/summary');
  assert.equal(summaryAfter.json.totals.sessions, 0);
});
