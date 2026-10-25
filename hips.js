// Tight hamstrings and weak glutes plan and per-day streak helpers. Shared by the UI and /api/hips.
export const DAILY_MINUTES = 10;
export const MAX_HIPS_DAYS = 800;

export const DAILY_ITEMS = [
  {
    key: 'glute_bridges',
    name: 'Glute bridges',
    dose: '2x15, 2-second squeeze',
    how: 'Squeeze your glutes for 2 seconds at the top of each rep.',
  },
  {
    key: 'clamshells',
    name: 'Clamshells',
    dose: '2x15 per side',
    how: 'Lie on your side, knees bent, and open the top knee without rolling back. Switch sides.',
  },
  {
    key: 'hamstring_doorway',
    name: 'Hamstring doorway stretch',
    dose: '2 x 30-45 sec per side',
    how: 'Lie on your back with one leg up the doorframe. Switch sides.',
  },
  {
    key: 'hip_90_90',
    name: '90/90 hip stretch',
    dose: '1 min per side',
    how: 'Sit with both knees bent to about 90 degrees, one shin in front and the other out to the side. Switch sides.',
  },
];

export const LIFTING_ITEMS = [
  {
    key: 'db_hip_thrust',
    name: 'Dumbbell hip thrust',
    dose: '3x10-12',
    how: 'Shoulders on a bench.',
  },
  {
    key: 'db_romanian_deadlift',
    name: 'Dumbbell Romanian deadlift',
    dose: '3x8-10',
    how: 'Lower slowly and stop at the stretch.',
  },
  {
    key: 'bulgarian_split_squat',
    name: 'Bulgarian split squat',
    dose: '3x8 per leg',
    how: 'Slight forward lean.',
  },
];

export const STRETCH_NOTES = [
  'Stretch gently, no bouncing.',
];

export const OUTLOOK = 'Most people feel looser in 2-3 weeks.';
export const CAUTION = 'Stop and get checked for sharp pain or tingling or numbness down the leg.';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value) {
  const m = ISO_DATE.exec(String(value || ''));
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function addDays(iso, n) {
  const m = ISO_DATE.exec(iso);
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return dt.toISOString().slice(0, 10);
}

function orderedKeys(items, list, label) {
  if (!Array.isArray(list)) throw new Error(`${label} must be an array`);
  const allowed = new Set(items.map(item => item.key));
  const want = new Set();
  for (const key of list) {
    if (typeof key !== 'string' || !allowed.has(key)) throw new Error(`unknown hips item: ${key}`);
    want.add(key);
  }
  return items.map(item => item.key).filter(key => want.has(key));
}

export function normalizeHipsEntry(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('body must be a JSON object');
  const date = String(body.date || '').slice(0, 10);
  if (!isIsoDate(date)) throw new Error('date must be YYYY-MM-DD');
  return {
    date,
    daily: orderedKeys(DAILY_ITEMS, body.daily ?? [], 'daily'),
    lifting: orderedKeys(LIFTING_ITEMS, body.lifting ?? [], 'lifting'),
  };
}

export function isDailyComplete(entry) {
  if (!entry || !Array.isArray(entry.daily)) return false;
  return DAILY_ITEMS.every(item => entry.daily.includes(item.key));
}

export function dayStatus(days, date) {
  const entry = days && days[date];
  if (isDailyComplete(entry)) return 'complete';
  const daily = entry && Array.isArray(entry.daily) ? entry.daily.length : 0;
  const lifting = entry && Array.isArray(entry.lifting) ? entry.lifting.length : 0;
  return daily + lifting > 0 ? 'partial' : 'empty';
}

export function currentStreak(days, today) {
  if (!isIsoDate(today)) return 0;
  const start = isDailyComplete(days[today]) ? today : addDays(today, -1);
  let n = 0;
  for (let date = start, i = 0; i < MAX_HIPS_DAYS && isDailyComplete(days[date]); i++) {
    n++;
    date = addDays(date, -1);
  }
  return n;
}

export function completedCount(days, today, window) {
  if (!isIsoDate(today)) return 0;
  let n = 0;
  for (let i = 0; i < window; i++) if (isDailyComplete(days[addDays(today, -i)])) n++;
  return n;
}

export function recentDates(today, count = 14) {
  const out = [];
  for (let i = count - 1; i >= 0; i--) out.push(addDays(today, -i));
  return out;
}

export function pruneHipsDays(hips, max = MAX_HIPS_DAYS) {
  const keys = Object.keys(hips).filter(isIsoDate).sort();
  for (let i = 0; i < keys.length - max; i++) delete hips[keys[i]];
}

// Writes one day onto the blob document. Does not read or write `sessions` or `posture`.
export function applyHipsDay(data, entry) {
  const clean = normalizeHipsEntry(entry);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('data must be an object');
  if (!data.hips || typeof data.hips !== 'object' || Array.isArray(data.hips)) data.hips = {};
  if (!clean.daily.length && !clean.lifting.length) delete data.hips[clean.date];
  else data.hips[clean.date] = { daily: clean.daily, lifting: clean.lifting };
  pruneHipsDays(data.hips);
  return { date: clean.date, daily: clean.daily, lifting: clean.lifting };
}
