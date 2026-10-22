// Forward-head posture plan and per-day streak helpers. Shared by the UI and /api/posture.
export const DAILY_MINUTES = 10;
export const MAX_POSTURE_DAYS = 800;

export const DAILY_ITEMS = [
  {
    key: 'chin_tucks',
    name: 'Chin tucks',
    dose: '2x10, 3-second hold',
    how: 'Glide head straight back, eyes level.',
  },
  {
    key: 'doorway_pec',
    name: 'Doorway pec stretch',
    dose: '2 x 30 s per side',
    how: 'Forearm on the door frame, gently step through until the chest stretches. Switch sides.',
  },
  {
    key: 'thoracic_extension',
    name: 'Thoracic extension over bench',
    dose: '10 slow reps',
    how: 'Upper back on the bench edge, hands behind head.',
  },
  {
    key: 'wall_angels',
    name: 'Wall angels',
    dose: '2x10',
    how: 'Head, back, and arms on the wall. Slide your arms up and down.',
  },
  {
    key: 'upper_trap_stretch',
    name: 'Upper trap / neck side stretch',
    dose: '30 s per side',
    how: 'Tilt one ear toward that shoulder, keep the other shoulder down, then switch sides.',
  },
];

export const LIFTING_ITEMS = [
  {
    key: 'incline_db_row',
    name: 'Chest-supported incline dumbbell row',
    dose: '3x10-12',
    how: 'Chest on an incline bench. Row toward your hips without shrugging.',
  },
  {
    key: 'prone_y_t',
    name: 'Prone Y and T raises on incline bench',
    dose: '2x12 each, 5-10 lb',
    how: 'Face down on an incline bench. Raise light dumbbells into a Y, then out to a T.',
  },
  {
    key: 'db_shrugs',
    name: 'Dumbbell shrugs with slow squeeze',
    dose: '2x12, chin tucked',
    how: 'Shrug straight up and squeeze at the top. Keep your chin tucked.',
  },
  {
    key: 'pull_press_balance',
    name: 'Keep weekly pulling sets at least equal to pressing sets',
    dose: '',
    how: 'Count rows and pullovers as pulling. Count bench, incline press, and shoulder press as pressing.',
  },
];

export const WORKDAY_HABITS = [
  '~5 chin tucks each hour, paired with a habit like a water sip.',
  'Top of the screen at eye level.',
  'Bring the phone up to eye level.',
];

export const OUTLOOK = 'Expect to feel better in 2-3 weeks, visible change in 6-8 weeks.';
export const CAUTION = 'If numbness, tingling down the arms, or sharp neck pain, get checked.';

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
    if (typeof key !== 'string' || !allowed.has(key)) throw new Error(`unknown posture item: ${key}`);
    want.add(key);
  }
  return items.map(item => item.key).filter(key => want.has(key));
}

export function normalizePostureEntry(body) {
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
  for (let date = start, i = 0; i < MAX_POSTURE_DAYS && isDailyComplete(days[date]); i++) {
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

export function prunePostureDays(posture, max = MAX_POSTURE_DAYS) {
  const keys = Object.keys(posture).filter(isIsoDate).sort();
  for (let i = 0; i < keys.length - max; i++) delete posture[keys[i]];
}

// Writes one day onto the blob document. Does not read or write `sessions`.
export function applyPostureDay(data, entry) {
  const clean = normalizePostureEntry(entry);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('data must be an object');
  if (!data.posture || typeof data.posture !== 'object' || Array.isArray(data.posture)) data.posture = {};
  if (!clean.daily.length && !clean.lifting.length) delete data.posture[clean.date];
  else data.posture[clean.date] = { daily: clean.daily, lifting: clean.lifting };
  prunePostureDays(data.posture);
  return { date: clean.date, daily: clean.daily, lifting: clean.lifting };
}
