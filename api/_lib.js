import { get, head, put, BlobNotFoundError } from '@vercel/blob';
import { timingSafeEqual, randomUUID } from 'node:crypto';
import { EXERCISES, MAX_DB_LB } from '../program.js';

const DATA_PATH = 'lift-log/data.json';

export function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export function authorized(request) {
  const expected = process.env.LIFT_TOKEN || '';
  if (!expected) return false;
  const url = new URL(request.url);
  const auth = request.headers.get('authorization') || '';
  const provided = (auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '')
    || request.headers.get('x-lift-token') || url.searchParams.get('token') || '';
  const a = Buffer.from(provided), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const unauthorized = () => json({ error: 'unauthorized', hint: 'Send Authorization: Bearer <token> or ?token=<token>' }, 401);

// For writes, the authoritative ETag comes from head() (taken BEFORE reading content, so a
// concurrent write can only cause a safe precondition failure + retry). The ETag header on a
// GET response can be a CDN/compression variant that doesn't match for conditional puts.
export async function readData({ forWrite = false } = {}) {
  let etag = null;
  if (forWrite) {
    try { etag = (await head(DATA_PATH)).etag; }
    catch (e) { if (!(e instanceof BlobNotFoundError)) throw e; }
  }
  const res = await get(DATA_PATH, { access: 'private', useCache: false, headers: { 'accept-encoding': 'identity' } });
  if (!res || res.statusCode !== 200) return { data: { version: 1, sessions: [] }, etag };
  const text = await new Response(res.stream).text();
  let data;
  try { data = JSON.parse(text); } catch { data = { version: 1, sessions: [] }; }
  if (!Array.isArray(data.sessions)) data.sessions = [];
  return { data, etag };
}

// Wrap a route handler so unexpected errors come back as JSON.
export const handle = fn => async request => {
  try { return await fn(request); }
  catch (e) { console.error(e); return json({ error: 'server error', detail: String((e && e.message) || e) }, 500); }
};

// Read-modify-write with optimistic concurrency (ETag), retried on conflict.
export async function updateData(mutator) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, etag } = await readData({ forWrite: true });
    const result = await mutator(data);
    data.updatedAt = new Date().toISOString();
    try {
      await put(DATA_PATH, JSON.stringify(data), {
        access: 'private',
        contentType: 'application/json',
        addRandomSuffix: false,
        cacheControlMaxAge: 60,
        ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
      });
      return result;
    } catch (err) {
      lastErr = err;
      await new Promise(r => setTimeout(r, 150 * (attempt + 1)));
    }
  }
  throw lastErr;
}

const num = (v, lo, hi) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(hi, Math.max(lo, Math.round(n * 2) / 2));
};

// Validate + normalize an incoming session. Throws Error with a message on bad input.
export function normalizeSession(body) {
  if (!body || typeof body !== 'object') throw new Error('body must be a JSON object');
  const date = String(body.date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date must be YYYY-MM-DD');
  const day = Number(body.day);
  if (![1, 2, 3, 4].includes(day)) throw new Error('day must be 1-4');
  if (!Array.isArray(body.exercises)) throw new Error('exercises must be an array');
  const exercises = [];
  for (const e of body.exercises) {
    const def = EXERCISES[e && e.key];
    if (!def) throw new Error(`unknown exercise key: ${e && e.key}`);
    const sets = [];
    for (const s of Array.isArray(e.sets) ? e.sets : []) {
      const weight = num(s.weight ?? 0, 0, MAX_DB_LB);
      const reps = num(s.reps, 0, 300);
      if (weight === null || reps === null) throw new Error(`bad set for ${def.name}`);
      if (Number(s.weight) > MAX_DB_LB) throw new Error(`weight above ${MAX_DB_LB} lb for ${def.name}`);
      if (reps > 0) sets.push({ weight, reps });
    }
    if (sets.length) exercises.push({ key: def.key, name: def.name, sets });
  }
  if (!exercises.length) throw new Error('session has no completed sets');
  let rpe = body.rpe === '' || body.rpe == null ? null : Number(body.rpe);
  if (rpe !== null && !(rpe >= 1 && rpe <= 10)) throw new Error('rpe must be 1-10');
  const now = new Date().toISOString();
  return {
    id: typeof body.id === 'string' && /^[\w-]{6,64}$/.test(body.id) ? body.id : randomUUID(),
    date,
    day,
    dayName: { 1: 'Upper (strength)', 2: 'Lower (strength)', 3: 'Upper (volume)', 4: 'Lower (volume)' }[day],
    exercises,
    rpe,
    note: String(body.note || '').slice(0, 2000),
    ...(body.test ? { test: true } : {}),
    createdAt: typeof body.createdAt === 'string' ? body.createdAt : now,
    updatedAt: now,
  };
}
