import { json, authorized, unauthorized, readData, updateData, handle } from './_lib.js';
import { applyPostureDay, isIsoDate, normalizePostureEntry } from '../posture.js';

function postureDays(data) {
  const src = data.posture;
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

// GET /api/posture  — checks by date. Does not include sessions.
export const GET = handle(async request => {
  if (!authorized(request)) return unauthorized();
  const { data } = await readData();
  return json({ days: postureDays(data), updatedAt: data.updatedAt || null });
});

// POST /api/posture  { date, daily:[keys], lifting:[keys] } replaces that day.
// Both arrays empty clears the day. Sessions on the same document are left as they are.
export const POST = handle(async request => {
  if (!authorized(request)) return unauthorized();
  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid JSON' }, 400); }
  let entry;
  try { entry = normalizePostureEntry(body); } catch (e) { return json({ error: e.message }, 400); }
  const saved = await updateData(data => applyPostureDay(data, entry));
  return json({ ok: true, day: saved });
});
