// Shared program definition + progression logic (used by the browser UI and the API).
export const MAX_DB_LB = 52;

const ex = (key, name, sets, repMin, repMax, opts = {}) => ({ key, name, sets, repMin, repMax, ...opts });

export const PROGRAM = [
  {
    day: 1, name: 'Upper (strength)', exercises: [
      ex('incline_db_press', 'Incline dumbbell press', 4, 6, 8),
      ex('one_arm_db_row', 'One-arm dumbbell row', 4, 6, 8, { per: 'side' }),
      ex('seated_db_shoulder_press', 'Seated dumbbell shoulder press', 3, 8, 10),
      ex('chest_supported_incline_row', 'Chest-supported incline row', 3, 10, 12),
      ex('db_curl', 'Dumbbell curl', 3, 10, 12),
      ex('overhead_triceps_ext', 'Overhead triceps extension', 3, 10, 12),
    ],
  },
  {
    day: 2, name: 'Lower (strength)', exercises: [
      ex('goblet_squat', 'Goblet squat', 4, 8, 10),
      ex('db_rdl', 'Dumbbell Romanian deadlift', 4, 8, 10),
      ex('bulgarian_split_squat', 'Bulgarian split squat', 3, 8, 10, { per: 'leg' }),
      ex('single_leg_calf_raise', 'Single-leg calf raise', 3, 12, 15),
    ],
  },
  {
    day: 3, name: 'Upper (volume)', exercises: [
      ex('flat_db_press', 'Flat dumbbell press', 3, 10, 12),
      ex('db_pullover', 'Dumbbell pullover', 3, 10, 12),
      ex('lateral_raise', 'Lateral raise', 3, 12, 15),
      ex('incline_y_raise_rear_delt', 'Incline Y-raise / rear delt fly', 3, 12, 15),
      ex('incline_curl', 'Incline curl', 3, 12, 12),
      ex('skull_crusher', 'Skull crusher', 3, 12, 12),
    ],
  },
  {
    day: 4, name: 'Lower (volume)', exercises: [
      ex('db_step_up', 'Dumbbell step-up', 3, 10, 10, { per: 'leg' }),
      ex('single_leg_rdl', 'Single-leg Romanian deadlift', 3, 10, 10, { per: 'leg' }),
      ex('db_hip_thrust', 'Dumbbell hip thrust', 3, 12, 12),
      ex('reverse_lunge', 'Reverse lunge', 3, 10, 10, { per: 'leg' }),
      ex('plank_or_dead_bug', 'Plank or dead bug', 3, null, null, { repsLabel: 'sec/reps', noProgression: true }),
    ],
  },
];

export const RIR_NOTE = 'Take every set to 1-2 reps short of failure (RIR 1-2).';

export const EXERCISES = Object.fromEntries(
  PROGRAM.flatMap(d => d.exercises.map(e => [e.key, { ...e, day: d.day, dayName: d.name }]))
);

export function repRangeLabel(e) {
  if (e.repMin == null) return `${e.sets} rounds`;
  const r = e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin}-${e.repMax}`;
  return `${e.sets}x${r}${e.per ? ' per ' + e.per : ''}`;
}

// Sessions sorted newest first.
export function sortSessions(sessions) {
  return [...sessions].sort((a, b) =>
    (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export function lastPerformance(sessions, key) {
  for (const s of sortSessions(sessions)) {
    const e = (s.exercises || []).find(x => x.key === key);
    if (e && e.sets && e.sets.length) return { date: s.date, sessionId: s.id, sets: e.sets };
  }
  return null;
}

// Returns {type:'add_weight'|'slow_reps', label} or null.
export function progressionHint(exDef, last) {
  if (!exDef || exDef.noProgression || exDef.repMax == null || !last) return null;
  const sets = last.sets || [];
  if (sets.length < exDef.sets) return null;
  if (!sets.every(s => Number(s.reps) >= exDef.repMax)) return null;
  const topW = Math.max(...sets.map(s => Number(s.weight) || 0));
  if (topW >= MAX_DB_LB) return { type: 'slow_reps', label: 'Use slower reps or pauses' };
  return { type: 'add_weight', label: 'Add weight' };
}

export function topSet(sets) {
  let best = null;
  for (const s of sets || []) {
    const w = Number(s.weight) || 0, r = Number(s.reps) || 0;
    const rank = w > 0 ? w * r : r; // bodyweight work: rank by reps
    if (!best || rank > best.rank || (rank === best.rank && w > best.weight)) best = { weight: w, reps: r, rank, weightXReps: w * r };
  }
  return best;
}

export const epley = (w, r) => (w > 0 && r > 0 ? Math.round(w * (1 + r / 30) * 10) / 10 : 0);
