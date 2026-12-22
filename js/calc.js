// Calculations: volume, estimated 1RM, personal records, previous values, weekly stats.

import { S, getExercise, getRestFor } from './store.js';
import { VOLUME_TYPES, PR_METRICS } from './constants.js';
import { weekStart, addDays, dayKey, fmtNum as _n, fmtClock as _c } from './util.js';

// Epley formula. For a single rep the lifted weight itself is the 1RM.
export function e1rm(weight, reps) {
  if (!weight || !reps || weight <= 0 || reps <= 0) return 0;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

export const isWorking = (set) => set.type !== 'warmup';

export function setVolume(set, type) {
  if (!VOLUME_TYPES.has(type) || !isWorking(set)) return 0;
  return (set.weight || 0) * (set.reps || 0);
}

export function metricValue(set, metric) {
  switch (metric) {
    case 'weight': return set.weight || 0;
    case 'e1rm': return e1rm(set.weight || 0, set.reps || 0);
    case 'volume': return (set.weight || 0) * (set.reps || 0);
    case 'reps': return set.reps || 0;
    case 'duration': return set.duration || 0;
    case 'distance': return set.distance || 0;
    default: return 0;
  }
}

// Volume & completed sets of a workout (only checked sets count).
export function workoutStats(w) {
  let volume = 0;
  let sets = 0;
  for (const ex of w.exercises) {
    const type = getExercise(ex.exerciseId).type;
    for (const s of ex.sets) {
      if (!s.done) continue;
      sets++;
      volume += setVolume(s, type);
    }
  }
  return { volume, sets, duration: w.endedAt ? (w.endedAt - w.startedAt) / 1000 : (Date.now() - w.startedAt) / 1000 };
}

// All sessions of an exercise, newest first.
// before: only workouts that started before this time. excludeId: skip this workout.
export function exerciseSessions(exerciseId, { before = Infinity, excludeId = null } = {}) {
  const out = [];
  for (const w of S.workouts) {
    if (w.id === excludeId || w.startedAt >= before) continue;
    for (const ex of w.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      const sets = ex.sets.filter((s) => s.done);
      if (sets.length) out.push({ workout: w, ex, sets });
    }
  }
  return out;
}

// Sets from the last time this exercise was done (for the "Previous" column).
export function previousSets(exerciseId, opts) {
  const sessions = exerciseSessions(exerciseId, opts);
  return sessions.length ? sessions[0].sets : [];
}

// The note written for this exercise the last time it was done ('' if there was none).
export function lastNote(exerciseId, opts) {
  const sessions = exerciseSessions(exerciseId, opts);
  return sessions.filter((s) => s.workout === sessions[0].workout).map((s) => (s.ex.notes || '').trim()).find(Boolean) || '';
}

// Best values per metric from history (working sets only).
export function bestsFor(exerciseId, opts) {
  const type = getExercise(exerciseId).type;
  const metrics = PR_METRICS[type] || [];
  const best = {};
  let count = 0;
  for (const sess of exerciseSessions(exerciseId, opts)) {
    for (const s of sess.sets) {
      if (!isWorking(s)) continue;
      count++;
      for (const m of metrics) {
        const v = metricValue(s, m);
        if (v > (best[m] || 0)) best[m] = v;
      }
    }
  }
  return { best, count, metrics };
}

// Which sets of a workout set new records? Returns Map(setUid -> [metric, …]).
// Records are only marked if there is earlier history for the exercise
// (otherwise every first workout would be full of trophies).
export function prFlags(exercises, { before = Infinity, excludeId = null, cache = null } = {}) {
  const flags = new Map();
  const running = new Map();
  for (const ex of exercises) {
    let r = running.get(ex.exerciseId);
    if (!r) {
      let b = cache && cache.get(ex.exerciseId);
      if (!b) {
        b = bestsFor(ex.exerciseId, { before, excludeId });
        if (cache) cache.set(ex.exerciseId, b);
      }
      r = { best: { ...b.best }, count: b.count, metrics: b.metrics };
      running.set(ex.exerciseId, r);
    }
    for (const s of ex.sets) {
      if (!s.done || !isWorking(s)) continue;
      const hits = [];
      for (const m of r.metrics) {
        const v = metricValue(s, m);
        if (v > 0 && v > (r.best[m] || 0)) {
          if (r.count > 0) hits.push(m);
          r.best[m] = v;
        }
      }
      if (hits.length) flags.set(s.uid, hits);
    }
  }
  return flags;
}

// List of records set in a workout: [{ exerciseId, metric, value }]
export function prSummary(workout, opts = {}) {
  const flags = prFlags(workout.exercises, { before: workout.startedAt, excludeId: workout.id, ...opts });
  const best = new Map();
  for (const ex of workout.exercises) {
    for (const s of ex.sets) {
      for (const m of flags.get(s.uid) || []) {
        const key = ex.exerciseId + '|' + m;
        const v = metricValue(s, m);
        if (!best.has(key) || best.get(key).value < v) best.set(key, { exerciseId: ex.exerciseId, metric: m, value: v, set: s });
      }
    }
  }
  return [...best.values()];
}

// All-time records of an exercise with date: { metric: { value, date, set } }
export function exerciseRecords(exerciseId) {
  const type = getExercise(exerciseId).type;
  const metrics = PR_METRICS[type] || [];
  const rec = {};
  for (const sess of exerciseSessions(exerciseId)) {
    for (const s of sess.sets) {
      if (!isWorking(s)) continue;
      for (const m of metrics) {
        const v = metricValue(s, m);
        if (v > 0 && (!rec[m] || v > rec[m].value || (v === rec[m].value && sess.workout.startedAt < rec[m].date))) {
          rec[m] = { value: v, date: sess.workout.startedAt, set: s };
        }
      }
    }
  }
  return rec;
}

// One value per workout for charts, oldest first: [{ x: time, y }]
export function exerciseSeries(exerciseId, metric) {
  const type = getExercise(exerciseId).type;
  const byWorkout = new Map();
  for (const sess of exerciseSessions(exerciseId)) {
    const key = sess.workout.id;
    const acc = byWorkout.get(key) || { x: sess.workout.startedAt, y: 0 };
    for (const s of sess.sets) {
      if (!isWorking(s)) continue;
      switch (metric) {
        case 'e1rm': acc.y = Math.max(acc.y, e1rm(s.weight, s.reps)); break;
        case 'weight': acc.y = Math.max(acc.y, s.weight || 0); break;
        case 'volume': acc.y += setVolume(s, type); break;
        case 'reps': acc.y = Math.max(acc.y, s.reps || 0); break;
        case 'totalReps': acc.y += s.reps || 0; break;
        case 'duration': acc.y = Math.max(acc.y, s.duration || 0); break;
        case 'totalDuration': acc.y += s.duration || 0; break;
        case 'distance': acc.y = Math.max(acc.y, s.distance || 0); break;
        default: break;
      }
    }
    byWorkout.set(key, acc);
  }
  return [...byWorkout.values()].filter((p) => p.y > 0).sort((a, b) => a.x - b.x);
}

// Chart metrics offered per exercise type.
export function chartMetrics(type) {
  switch (type) {
    case 'weight_reps':
    case 'weighted_bodyweight':
      return [['e1rm', 'Est. 1RM', 'kg'], ['weight', 'Heaviest weight', 'kg'], ['volume', 'Session volume', 'kg'], ['reps', 'Most reps', 'reps']];
    case 'reps_only':
    case 'assisted_bodyweight':
      return [['reps', 'Most reps', 'reps'], ['totalReps', 'Total reps', 'reps']];
    case 'duration':
      return [['duration', 'Longest set', 'time'], ['totalDuration', 'Total time', 'time']];
    case 'distance_duration':
      return [['distance', 'Distance', 'km'], ['duration', 'Duration', 'time']];
    default:
      return [['reps', 'Most reps', 'reps']];
  }
}

// How often each exercise was done (number of workouts).
export function exerciseUsage() {
  const m = new Map();
  for (const w of S.workouts) {
    const seen = new Set(w.exercises.map((e) => e.exerciseId));
    for (const id of seen) m.set(id, (m.get(id) || 0) + 1);
  }
  return m;
}

export function recentExerciseIds(limit = 10) {
  const out = [];
  for (const w of S.workouts) {
    for (const ex of w.exercises) {
      if (!out.includes(ex.exerciseId)) out.push(ex.exerciseId);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/* ---------------- time estimate ---------------- */

// Until there are enough workouts to go by: 3 sets take about 15 minutes, rests and set-up included.
const DEFAULT_MIN_PER_SET = 5;

// Minutes per set of finished workouts. Skips tests and workouts that were left running.
function minutesPerSet(workouts, limit) {
  const out = [];
  for (const w of workouts) {
    const st = workoutStats(w);
    const min = st.duration / 60;
    if (st.sets >= 3 && min >= 10 && min <= 180) out.push(min / st.sets);
    if (out.length >= limit) break;
  }
  return out;
}

const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

// How long will this routine take? basis: 'routine' (last times), 'own' (own pace) or 'default'.
export function estimateRoutine(routine) {
  let paces = routine.id ? minutesPerSet(S.workouts.filter((w) => w.routineId === routine.id), 5) : [];
  let basis = 'routine';
  if (paces.length < 2) { paces = minutesPerSet(S.workouts, 10); basis = 'own'; }
  if (paces.length < 3 && basis === 'own') { paces = [DEFAULT_MIN_PER_SET]; basis = 'default'; }
  const pace = median(paces);
  let min = 0;
  for (const ex of routine.exercises) {
    // Long timed sets (a 20 minute run) take at least their own time.
    for (const s of ex.sets) min += Math.max(pace, (s.duration || 0) / 60);
  }
  return { minutes: min ? Math.max(5, Math.round(min / 5) * 5) : 0, basis };
}

/* ---------------- weeks, streak, calendar ---------------- */

export function workoutsPerWeek() {
  const m = new Map();
  for (const w of S.workouts) {
    const k = weekStart(w.startedAt);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

export function thisWeekCount() {
  return workoutsPerWeek().get(weekStart(Date.now())) || 0;
}

// Consecutive weeks in which the weekly goal was reached.
// The current week only adds to the streak once the goal is reached; it never breaks it.
export function streakWeeks(goal) {
  const counts = workoutsPerWeek();
  let ws = weekStart(Date.now());
  let n = (counts.get(ws) || 0) >= goal ? 1 : 0;
  ws = weekStart(addDays(ws, -3)); // previous Monday (robust against DST)
  while ((counts.get(ws) || 0) >= goal) {
    n++;
    ws = weekStart(addDays(ws, -3));
  }
  return n;
}

export function trainingDays() {
  const m = new Map();
  for (const w of S.workouts) {
    const k = dayKey(w.startedAt);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

// Working sets and volume per primary muscle group in the week starting at `ws`.
export function muscleStats(ws) {
  const we = weekStart(addDays(ws, 10));
  const m = new Map();
  for (const w of S.workouts) {
    if (w.startedAt < ws || w.startedAt >= we) continue;
    for (const ex of w.exercises) {
      const info = getExercise(ex.exerciseId);
      for (const s of ex.sets) {
        if (!s.done || !isWorking(s)) continue;
        const acc = m.get(info.primary) || { muscle: info.primary, sets: 0, volume: 0 };
        acc.sets++;
        acc.volume += setVolume(s, info.type);
        m.set(info.primary, acc);
      }
    }
  }
  return [...m.values()].sort((a, b) => b.sets - a.sets || b.volume - a.volume);
}

// Weekly series for the last n weeks (oldest first).
export function weeklySeries(nWeeks, valueOf) {
  const out = [];
  let ws = weekStart(Date.now());
  const starts = [];
  for (let i = 0; i < nWeeks; i++) { starts.unshift(ws); ws = weekStart(addDays(ws, -3)); }
  for (const s of starts) {
    const e = weekStart(addDays(s, 10));
    const ws2 = S.workouts.filter((w) => w.startedAt >= s && w.startedAt < e);
    out.push({ x: s, y: valueOf(ws2) });
  }
  return out;
}

// Does a finished workout differ from the routine it was started from?
export function routineSignature(exercises) {
  return JSON.stringify(exercises.map((e) => [
    e.exerciseId, e.supersetId ? 1 : 0, e.restSec ?? getRestFor(e.exerciseId),
    e.sets.map((s) => [s.type, s.weight ?? null, s.reps ?? null, s.duration ?? null, s.distance ?? null]),
  ]));
}

/* ---------------- display helpers ---------------- */


export function fmtMetric(metric, value) {
  switch (metric) {
    case 'weight': case 'e1rm': case 'volume': return `${_n(value, metric === 'weight' ? 2 : 1)} kg`;
    case 'reps': case 'totalReps': return `${_n(value, 0)} reps`;
    case 'duration': case 'totalDuration': return _c(value);
    case 'distance': return `${_n(value)} km`;
    default: return _n(value);
  }
}

// "80 kg × 8", "+10 kg × 6", "12 reps", "1:30", "5 km · 25:00"
export function fmtSet(s, type) {
  switch (type) {
    case 'weight_reps': return `${_n(s.weight || 0)} kg × ${s.reps ?? 0}`;
    case 'weighted_bodyweight': return s.weight ? `+${_n(s.weight)} kg × ${s.reps ?? 0}` : `${s.reps ?? 0} reps`;
    case 'assisted_bodyweight': return s.weight ? `−${_n(s.weight)} kg × ${s.reps ?? 0}` : `${s.reps ?? 0} reps`;
    case 'reps_only': return `${s.reps ?? 0} reps`;
    case 'duration': return _c(s.duration || 0);
    case 'distance_duration': return `${_n(s.distance || 0)} km · ${_c(s.duration || 0)}`;
    default: return '';
  }
}
