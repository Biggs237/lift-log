import { json, authorized, unauthorized, readData, handle } from './_lib.js';
import { PROGRAM, EXERCISES, RIR_NOTE, MAX_DB_LB, sortSessions, lastPerformance, progressionHint, topSet, epley, repRangeLabel } from '../program.js';

// GET /api/summary : per-exercise bests, latest sets, and progression hints.
export const GET = handle(async request => {
  if (!authorized(request)) return unauthorized();
  const { data } = await readData();
  const sessions = sortSessions(data.sessions);
  const today = new Date();
  const daysAgo = n => new Date(today.getTime() - n * 864e5).toISOString().slice(0, 10);

  const exercises = Object.values(EXERCISES).map(def => {
    const history = [];
    let maxWeight = 0, bestSet = null, bestE1rm = null;
    for (const s of [...sessions].reverse()) {
      const e = (s.exercises || []).find(x => x.key === def.key);
      if (!e) continue;
      const top = topSet(e.sets);
      history.push({ date: s.date, sessionId: s.id, topSet: top && { weight: top.weight, reps: top.reps, weightXReps: top.weightXReps }, sets: e.sets });
      for (const st of e.sets) {
        maxWeight = Math.max(maxWeight, st.weight);
        const rank = st.weight > 0 ? st.weight * st.reps : st.reps;
        if (!bestSet || rank > bestSet.rank) bestSet = { weight: st.weight, reps: st.reps, rank, date: s.date };
        const e1 = epley(st.weight, st.reps);
        if (e1 && (!bestE1rm || e1 > bestE1rm.value)) bestE1rm = { value: e1, weight: st.weight, reps: st.reps, date: s.date };
      }
    }
    const last = lastPerformance(sessions, def.key);
    const hint = progressionHint(def, last);
    return {
      key: def.key, name: def.name, day: def.day, dayName: def.dayName,
      prescription: repRangeLabel(def), sets: def.sets, repMin: def.repMin, repMax: def.repMax, per: def.per || null,
      timesPerformed: history.length,
      lastDate: last ? last.date : null,
      lastSets: last ? last.sets : [],
      maxWeight: history.length ? maxWeight : null,
      bestSet: bestSet && { weight: bestSet.weight, reps: bestSet.reps, weightXReps: bestSet.weight * bestSet.reps, date: bestSet.date },
      bestEstimated1RM: bestE1rm,
      progressionHint: hint ? hint.label : null,
      topSetHistory: history.map(h => ({ date: h.date, ...h.topSet })),
    };
  });

  return json({
    units: 'lb',
    maxDumbbellLb: MAX_DB_LB,
    effortTarget: RIR_NOTE,
    totals: {
      sessions: sessions.length,
      firstDate: sessions.length ? sessions[sessions.length - 1].date : null,
      lastDate: sessions.length ? sessions[0].date : null,
      last7Days: sessions.filter(s => s.date >= daysAgo(7)).length,
      last28Days: sessions.filter(s => s.date >= daysAgo(28)).length,
      byDay: Object.fromEntries(PROGRAM.map(d => [d.day, sessions.filter(s => s.day === d.day).length])),
    },
    recentSessions: sessions.slice(0, 5).map(s => ({ id: s.id, date: s.date, day: s.day, dayName: s.dayName, rpe: s.rpe, note: s.note, setCount: s.exercises.reduce((n, e) => n + e.sets.length, 0) })),
    exercises,
    updatedAt: data.updatedAt || null,
  });
});
