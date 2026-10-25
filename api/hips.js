import { json, authorized, unauthorized, readData, updateData, handle } from './_lib.js';
import { applyHipsDay, isIsoDate, normalizeHipsEntry } from '../hips.js';

function hipsDays(data) {
  const src = data.hips;
  if (!src || typeof src !== 'object' || Array.isArray(src)) return {};
  const days = {};
  for (const [date, entry] of Object.entries(src)) {
    if (!isIsoDate(date) || !entry || typeof entry !== 'object') continue;
    days[date] = {
      daily: Array.isArray(entry.daily) ? entry.daily : [],
      lifting: Array.isArray(entry.lifting) ? entry.lifting : [],
    };
  }
  return days;
}

// GET /api/hips  — checks by date. Does not include sessions or posture.
export const GET = handle(async request => {
  if (!authorized(request)) return unauthorized();
  const { data } = await readData();
  return json({ days: hipsDays(data), updatedAt: data.updatedAt || null });
});

// POST /api/hips  { date, daily:[keys], lifting:[keys] } replaces that day.
// Both arrays empty clears the day. Sessions and posture on the same document are left as they are.
export const POST = handle(async request => {
  if (!authorized(request)) return unauthorized();
  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid JSON' }, 400); }
  let entry;
  try { entry = normalizeHipsEntry(body); } catch (e) { return json({ error: e.message }, 400); }
  const saved = await updateData(data => applyHipsDay(data, entry));
  return json({ ok: true, day: saved });
});
