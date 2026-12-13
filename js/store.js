// In-memory app state + write-through persistence to IndexedDB.
// All data is loaded once at startup (fast enough for years of training data),
// every change is written to IndexedDB immediately.

import * as db from './db.js';
import { BUILTIN_EXERCISES } from './exercises-data.js';
import { DEFAULT_SETTINGS } from './constants.js';
import { uid, clone } from './util.js';

// Version of the record format. Raise it when the shape of stored data changes
// and add a migration below. Backups store this number, so old backups keep working.
export const DATA_VERSION = 1;

// MIGRATIONS[n] converts a data bundle from version n-1 to version n.
// A bundle looks like: { kv: { settings, meta, exPrefs, active }, exercises, workouts, routines, folders, body }
const MIGRATIONS = {
  // Example for a future update:
  // 2: (bundle) => { bundle.workouts.forEach((w) => { w.newField = w.newField ?? null; }); return bundle; },
};

export function migrateBundle(bundle, fromVersion) {
  let b = bundle;
  for (let v = fromVersion + 1; v <= DATA_VERSION; v++) {
    if (MIGRATIONS[v]) b = MIGRATIONS[v](b);
  }
  return b;
}

const LS_ACTIVE = 'liftlog.active.v1';

export const S = {
  settings: { ...DEFAULT_SETTINGS },
  meta: null,
  exPrefs: {},     // { [exerciseId]: { restSec } }
  custom: [],      // custom exercises (including soft-deleted ones, flag `deleted`)
  workouts: [],    // finished workouts, newest first
  routines: [],
  folders: [],
  body: [],        // body measurements, newest first
  active: null,    // the workout in progress
};

const builtinById = new Map(BUILTIN_EXERCISES.map((e) => [e.id, e]));

/* ---------------- loading ---------------- */

export async function loadAll() {
  const [settings, meta, exPrefs, idbActive, exercises, workouts, routines, folders, body] = await Promise.all([
    db.get('kv', 'settings'), db.get('kv', 'meta'), db.get('kv', 'exPrefs'), db.get('kv', 'active'),
    db.getAll('exercises'), db.getAll('workouts'), db.getAll('routines'), db.getAll('folders'), db.getAll('body'),
  ]);

  let lsActive = null;
  try { lsActive = JSON.parse(localStorage.getItem(LS_ACTIVE) || 'null'); } catch { lsActive = null; }

  let bundle = {
    kv: { settings, meta, exPrefs, active: pickNewest(idbActive, lsActive) },
    exercises, workouts, routines, folders, body,
  };

  let firstRun = false;
  if (!meta) {
    firstRun = true;
    bundle.kv.meta = { dataVersion: DATA_VERSION, createdAt: Date.now(), lastBackupAt: null, welcomeDismissed: false };
    await db.put('kv', bundle.kv.meta, 'meta');
  } else if ((meta.dataVersion || 1) < DATA_VERSION) {
    bundle = migrateBundle(bundle, meta.dataVersion || 1);
    bundle.kv.meta.dataVersion = DATA_VERSION;
    await db.replaceAll(bundle);
  }

  applyBundle(bundle);

  // A finished workout whose "active" copy was not cleared (e.g. app killed in that moment).
  if (S.active && S.workouts.some((w) => w.id === S.active.id)) await clearActive();

  if (firstRun) await seedSample();
  return { firstRun };
}

function pickNewest(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a;
}

function applyBundle(b) {
  S.settings = { ...DEFAULT_SETTINGS, ...(b.kv.settings || {}) };
  S.meta = b.kv.meta;
  S.exPrefs = b.kv.exPrefs || {};
  S.active = b.kv.active || null;
  S.custom = b.exercises || [];
  S.workouts = (b.workouts || []).sort((x, y) => y.startedAt - x.startedAt);
  S.routines = (b.routines || []).sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  S.folders = (b.folders || []).sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  S.body = (b.body || []).sort((x, y) => (y.date > x.date ? 1 : -1));
}

/* ---------------- exercises ---------------- */

export function allExercises() {
  return [...BUILTIN_EXERCISES, ...S.custom.filter((e) => !e.deleted)]
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getExercise(id) {
  return builtinById.get(id)
    || S.custom.find((e) => e.id === id)
    || { id, name: 'Unknown exercise', equipment: 'Other', primary: 'Other', secondary: [], type: 'weight_reps', custom: true, deleted: true };
}

export async function saveCustomExercise(ex) {
  const rec = { ...ex, custom: true, updatedAt: Date.now() };
  if (!rec.id) { rec.id = uid('c_'); rec.createdAt = Date.now(); }
  const i = S.custom.findIndex((e) => e.id === rec.id);
  if (i >= 0) S.custom[i] = rec; else S.custom.push(rec);
  await db.put('exercises', rec);
  return rec;
}

// Soft delete: past workouts keep showing the name. Removed from routines.
export async function deleteCustomExercise(id) {
  const ex = S.custom.find((e) => e.id === id);
  if (!ex) return;
  ex.deleted = true;
  ex.updatedAt = Date.now();
  await db.put('exercises', ex);
  for (const r of S.routines) {
    if (r.exercises.some((e) => e.exerciseId === id)) {
      r.exercises = r.exercises.filter((e) => e.exerciseId !== id);
      await saveRoutine(r);
    }
  }
}

export function getRestFor(exerciseId) {
  const pref = S.exPrefs[exerciseId];
  return pref && pref.restSec != null ? pref.restSec : S.settings.restDefault;
}

export async function setExPref(exerciseId, patch) {
  S.exPrefs[exerciseId] = { ...(S.exPrefs[exerciseId] || {}), ...patch };
  await db.put('kv', S.exPrefs, 'exPrefs');
}

/* ---------------- settings / meta ---------------- */

export async function saveSettings(patch) {
  S.settings = { ...S.settings, ...patch };
  await db.put('kv', S.settings, 'settings');
}

export async function saveMeta(patch) {
  S.meta = { ...S.meta, ...patch };
  await db.put('kv', S.meta, 'meta');
}

/* ---------------- workouts ---------------- */

export async function saveWorkout(w) {
  w.updatedAt = Date.now();
  const i = S.workouts.findIndex((x) => x.id === w.id);
  if (i >= 0) S.workouts[i] = w; else S.workouts.push(w);
  S.workouts.sort((x, y) => y.startedAt - x.startedAt);
  await db.put('workouts', w);
}

export async function deleteWorkout(id) {
  S.workouts = S.workouts.filter((w) => w.id !== id);
  await db.del('workouts', id);
}

/* ---------------- active workout ---------------- */

// Called on EVERY change during a workout. Writes synchronously to localStorage
// (survives an immediate app kill) and to IndexedDB (the main store).
export function saveActive() {
  if (!S.active) return;
  S.active.updatedAt = Date.now();
  try { localStorage.setItem(LS_ACTIVE, JSON.stringify(S.active)); } catch { /* storage full: IndexedDB still has it */ }
  db.put('kv', S.active, 'active').catch((err) => console.error('Saving active workout failed', err));
}

export async function clearActive() {
  S.active = null;
  try { localStorage.removeItem(LS_ACTIVE); } catch { /* ignore */ }
  await db.del('kv', 'active');
}

/* ---------------- routines & folders ---------------- */

export async function saveRoutine(r) {
  r.updatedAt = Date.now();
  if (!r.id) { r.id = uid('r_'); r.createdAt = Date.now(); }
  if (r.order == null) r.order = Math.max(-1, ...S.routines.map((x) => x.order ?? 0)) + 1;
  const i = S.routines.findIndex((x) => x.id === r.id);
  if (i >= 0) S.routines[i] = r; else S.routines.push(r);
  S.routines.sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  await db.put('routines', r);
  return r;
}

export async function deleteRoutine(id) {
  S.routines = S.routines.filter((r) => r.id !== id);
  await db.del('routines', id);
}

export async function saveFolder(f) {
  if (!f.id) f.id = uid('f_');
  if (f.order == null) f.order = Math.max(-1, ...S.folders.map((x) => x.order ?? 0)) + 1;
  const i = S.folders.findIndex((x) => x.id === f.id);
  if (i >= 0) S.folders[i] = f; else S.folders.push(f);
  S.folders.sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  await db.put('folders', f);
  return f;
}

// Routines inside are moved to "My Routines" (not deleted).
export async function deleteFolder(id) {
  for (const r of S.routines.filter((x) => x.folderId === id)) {
    r.folderId = null;
    await saveRoutine(r);
  }
  S.folders = S.folders.filter((f) => f.id !== id);
  await db.del('folders', id);
}

// Swap order values of two items in a list and persist both.
export async function swapOrder(list, a, b, storeName) {
  const tmp = a.order; a.order = b.order; b.order = tmp;
  if (a.order === b.order) b.order += 1;
  list.sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  await db.bulkPut(storeName, [a, b]);
}

/* ---------------- body measurements ---------------- */

export async function saveBody(entry) {
  if (!entry.id) entry.id = uid('b_');
  const i = S.body.findIndex((x) => x.id === entry.id);
  if (i >= 0) S.body[i] = entry; else S.body.push(entry);
  S.body.sort((x, y) => (y.date > x.date ? 1 : -1));
  await db.put('body', entry);
}

export async function deleteBody(id) {
  S.body = S.body.filter((b) => b.id !== id);
  await db.del('body', id);
}

/* ---------------- backup bundle ---------------- */

export function exportBundle() {
  return clone({
    kv: { settings: S.settings, meta: S.meta, exPrefs: S.exPrefs, active: S.active },
    exercises: S.custom, workouts: S.workouts, routines: S.routines, folders: S.folders, body: S.body,
  });
}

export async function importBundle(bundle) {
  // Keep this device's backup date, it describes this device.
  bundle.kv.meta = { ...(bundle.kv.meta || {}), dataVersion: DATA_VERSION, lastBackupAt: S.meta?.lastBackupAt ?? null, welcomeDismissed: true };
  await db.replaceAll(bundle);
  try { localStorage.removeItem(LS_ACTIVE); } catch { /* ignore */ }
  if (bundle.kv.active) {
    try { localStorage.setItem(LS_ACTIVE, JSON.stringify(bundle.kv.active)); } catch { /* ignore */ }
  }
  applyBundle(bundle);
}

export async function deleteEverything() {
  await db.replaceAll({ kv: { meta: { dataVersion: DATA_VERSION, createdAt: Date.now(), lastBackupAt: null, welcomeDismissed: true } } });
  try { localStorage.removeItem(LS_ACTIVE); } catch { /* ignore */ }
  await loadAll();
}

/* ---------------- first run ---------------- */

export async function seedSample() {
  const folder = S.folders.find((f) => f.name === 'Sample') || await saveFolder({ name: 'Sample' });
  const mk = (exerciseId, n, reps, restSec, extra = {}) => ({
    uid: uid('e_'), exerciseId, notes: '', restSec, supersetId: null,
    sets: Array.from({ length: n }, () => ({ uid: uid('s_'), type: 'normal', weight: null, reps, duration: null, distance: null, ...extra })),
  });
  await saveRoutine({
    name: 'Full Body (Sample)',
    folderId: folder.id,
    notes: 'A sample routine to try the app. Edit it or delete it any time.',
    exercises: [
      mk('squat-barbell', 3, 8, 120),
      mk('bench-press-barbell', 3, 8, 120),
      mk('lat-pulldown-cable', 3, 10, 90),
      mk('seated-cable-row-v-grip-cable', 3, 10, 90),
      mk('plank', 3, null, 60, { reps: null, duration: 45 }),
    ],
  });
}
