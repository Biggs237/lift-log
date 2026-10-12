import { json, authorized, unauthorized, readData, updateData, normalizeSession, handle } from './_lib.js';
import { sortSessions } from '../program.js';

// GET /api/sessions[?since=YYYY-MM-DD&limit=N&day=1-4]
export const GET = handle(async request => {
  if (!authorized(request)) return unauthorized();
  const url = new URL(request.url);
  const { data } = await readData();
  let sessions = sortSessions(data.sessions);
  const since = url.searchParams.get('since');
  const day = Number(url.searchParams.get('day'));
  const limit = Number(url.searchParams.get('limit'));
  if (since) sessions = sessions.filter(s => s.date >= since);
  if (day) sessions = sessions.filter(s => s.day === day);
  if (limit > 0) sessions = sessions.slice(0, limit);
  return json({ count: sessions.length, units: 'lb', updatedAt: data.updatedAt || null, sessions });
});

// POST /api/sessions  (create, or replace when body.id matches an existing session)
export const POST = handle(async request => {
  if (!authorized(request)) return unauthorized();
  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid JSON' }, 400); }
  let session;
  try { session = normalizeSession(body); } catch (e) { return json({ error: e.message }, 400); }
  const saved = await updateData(data => {
    const i = data.sessions.findIndex(s => s.id === session.id);
    if (i >= 0) { session.createdAt = data.sessions[i].createdAt; data.sessions[i] = session; }
    else data.sessions.push(session);
    return session;
  });
  return json({ ok: true, session: saved }, 201);
});

// DELETE /api/sessions?id=<id>
export const DELETE = handle(async request => {
  if (!authorized(request)) return unauthorized();
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return json({ error: 'id required' }, 400);
  const removed = await updateData(data => {
    const before = data.sessions.length;
    data.sessions = data.sessions.filter(s => s.id !== id);
    return before - data.sessions.length;
  });
  return removed ? json({ ok: true, deleted: id }) : json({ error: 'not found' }, 404);
});
