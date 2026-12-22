// Live workout (full-screen layer + minimized bar), finishing, summary,
// past workout details and editing past workouts.

import { S, saveActive, clearActive, saveWorkout, deleteWorkout, saveRoutine, getExercise, getRestFor } from './store.js';
import { createEditor, newSet } from './editor.js';
import { workoutStats, prSummary, prFlags, routineSignature, fmtMetric, fmtSet } from './calc.js';
import { REQUIRED, PR_LABELS, SET_TYPES, REST_OPTIONS } from './constants.js';
import * as timer from './timer.js';
import {
  ICONS, icon, toast, actionSheet, choiceDialog, confirmDialog, alertDialog, promptDialog, openModal, autoGrow,
} from './ui.js';
import { pickExercises } from './picker.js';
import { openExercisePage } from './screens-exercises.js';
import { openIntervalTimer } from './interval.js';
import { go, back, refresh, setGuard } from './nav.js';
import {
  $, esc, uid, clone, fmtClock, fmtDuration, fmtDate, fmtTime, fmtNum, fmtRest, toLocalInput, fromLocalInput, parseNum, plural,
} from './util.js';

let editor = null;
let layerOpen = false;

export function defaultName(ms = Date.now()) {
  const h = new Date(ms).getHours();
  if (h >= 5 && h < 12) return 'Morning Workout';
  if (h >= 12 && h < 17) return 'Afternoon Workout';
  if (h >= 17 && h < 22) return 'Evening Workout';
  return 'Night Workout';
}

/* ---------------- start / resume ---------------- */

export function initActive() {
  timer.onTick(updateLive);
  timer.startTicker();
  renderMiniBar();
  if (S.active) {
    if (S.active.open) openActive();
    timer.keepAwake(true);
  }
}

export async function startWorkout(routine = null) {
  if (S.active) {
    const v = await choiceDialog({
      title: 'Workout in progress',
      message: 'You already have a workout running. What do you want to do?',
      options: [
        { label: 'Resume Current Workout', value: 'resume', style: 'primary' },
        { label: 'Discard It & Start New', value: 'discard', style: 'danger' },
        { label: 'Cancel', value: null },
      ],
    });
    if (v === 'resume') { openActive(); return; }
    if (v !== 'discard') return;
    await clearActive();
  }
  const w = {
    id: uid('w_'), name: routine ? routine.name : defaultName(), notes: '',
    startedAt: Date.now(), endedAt: null, routineId: routine?.id || null,
    exercises: [], rest: null, open: true,
  };
  if (routine) {
    w.exercises = routine.exercises.map((re) => ({
      uid: uid('e_'), exerciseId: re.exerciseId, notes: re.notes || '',
      restSec: re.restSec ?? getRestFor(re.exerciseId), supersetId: re.supersetId || null,
      sets: re.sets.map((rs) => ({
        ...newSet(rs.type),
        target: { weight: rs.weight ?? null, reps: rs.reps ?? null, duration: rs.duration ?? null, distance: rs.distance ?? null },
      })),
    }));
  }
  S.active = w;
  saveActive();
  timer.unlockAudio();
  timer.keepAwake(true);
  openActive();
}

/* ---------------- the live workout layer ---------------- */

export function openActive() {
  if (!S.active) return;
  const layer = $('#active-layer');
  S.active.open = true;
  saveActive();
  editor?.destroy();
  layer.innerHTML = `
    <header class="aw-head">
      <button class="icon-btn aw-min" aria-label="Minimize">${ICONS.down}</button>
      <div class="aw-title">Log Workout</div>
      <button class="icon-btn aw-timer" aria-label="Start rest timer">${ICONS.timer}</button>
      <button class="btn btn-primary btn-sm aw-finish">Finish</button>
    </header>
    <div class="aw-scroll">
      <div class="aw-stats">
        <div><small>Duration</small><b class="live-dur">0:00</b></div>
        <div><small>Volume</small><b class="live-vol">0 kg</b></div>
        <div><small>Sets</small><b class="live-sets">0</b></div>
      </div>
      <input class="aw-name" type="text" value="${esc(S.active.name)}" placeholder="Workout name" autocomplete="off" enterkeyhint="done">
      <textarea class="aw-notes" rows="1" placeholder="Workout notes…">${esc(S.active.notes || '')}</textarea>
      <div class="aw-exercises"></div>
      <div class="aw-actions">
        <button class="btn btn-primary btn-block aw-add">${icon('plus')} Add Exercise</button>
        <button class="btn btn-danger-soft btn-block aw-discard">Discard Workout</button>
      </div>
    </div>
    <div class="rest-bar" hidden>
      <div class="rest-progress"><i></i></div>
      <div class="rest-row">
        <button class="rest-adj" data-d="-15">−15</button>
        <div class="rest-time"><small>Rest</small><b>0:00</b></div>
        <button class="rest-adj" data-d="15">+15</button>
        <button class="btn btn-primary btn-sm rest-skip">Skip</button>
      </div>
    </div>`;
  layer.hidden = false;
  layerOpen = true;
  requestAnimationFrame(() => layer.classList.add('open'));
  document.body.classList.add('aw-open');

  editor = createEditor(layer.querySelector('.aw-exercises'), S.active, {
    mode: 'active',
    onChange: () => { saveActive(); updateLive(); },
    onSetDone: (ex, s, restSec) => { timer.unlockAudio(); if (restSec > 0) timer.startRest(restSec, ex.uid); },
    emptyHtml: `<div class="empty small">${icon('exercises', 'empty-ic')}<div class="empty-title">Get started</div><p>Add an exercise to start your workout.</p></div>`,
  });
  editor.render();

  const nameEl = layer.querySelector('.aw-name');
  const notesEl = layer.querySelector('.aw-notes');
  autoGrow(notesEl);
  nameEl.addEventListener('input', () => { S.active.name = nameEl.value; saveActive(); renderMiniBar(); });
  nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameEl.blur(); });
  notesEl.addEventListener('input', () => { S.active.notes = notesEl.value; autoGrow(notesEl); saveActive(); });
  layer.querySelector('.aw-min').addEventListener('click', minimizeActive);
  layer.querySelector('.aw-finish').addEventListener('click', finishWorkout);
  layer.querySelector('.aw-discard').addEventListener('click', discardWorkout);
  layer.querySelector('.aw-add').addEventListener('click', async () => {
    const ids = await pickExercises();
    if (ids && S.active) editor.addExercises(ids);
  });
  layer.querySelector('.aw-timer').addEventListener('click', async () => {
    const v = await actionSheet('Start Timer', [
      { label: 'Interval Timer', value: 'interval', icon: 'interval', sub: 'Work and rest in rounds, e.g. for kettlebell swings' },
      ...REST_OPTIONS.filter(Boolean).map((s) => ({ label: `Rest ${fmtRest(s)}`, value: String(s) })),
    ]);
    if (v === 'interval') openIntervalTimer();
    else if (v) { timer.unlockAudio(); timer.startRest(Number(v)); }
  });
  layer.querySelectorAll('.rest-adj').forEach((b) => b.addEventListener('click', () => timer.adjustRest(Number(b.dataset.d))));
  layer.querySelector('.rest-skip').addEventListener('click', () => timer.skipRest());
  updateLive();
  renderMiniBar();
}

// After a backup restore or "delete all data": bring the live-workout UI in sync with S.active.
export function resetActiveUI() {
  if (layerOpen) closeLayer();
  renderMiniBar();
  timer.keepAwake(!!S.active);
}

export function minimizeActive() {
  if (S.active) { S.active.open = false; saveActive(); }
  closeLayer();
  renderMiniBar();
}

function closeLayer() {
  const layer = $('#active-layer');
  editor?.destroy();
  editor = null;
  layerOpen = false;
  layer.classList.remove('open');
  document.body.classList.remove('aw-open');
  setTimeout(() => { if (!layerOpen) { layer.hidden = true; layer.innerHTML = ''; } }, 230);
}

function updateLive() {
  const w = S.active;
  const layer = $('#active-layer');
  if (w && layerOpen) {
    const st = workoutStats(w);
    const set = (sel, txt) => { const el = layer.querySelector(sel); if (el && el.textContent !== txt) el.textContent = txt; };
    set('.live-dur', fmtClock((Date.now() - w.startedAt) / 1000));
    set('.live-vol', `${fmtNum(st.volume, 0)} kg`);
    set('.live-sets', String(st.sets));
    const bar = layer.querySelector('.rest-bar');
    const rem = timer.restRemaining();
    if (bar) {
      if (rem == null) { if (!bar.hidden) { bar.hidden = true; layer.classList.remove('resting'); } }
      else {
        if (bar.hidden) { bar.hidden = false; layer.classList.add('resting'); }
        set('.rest-time b', fmtClock(Math.ceil(rem)));
        const pct = Math.max(0, Math.min(100, (rem / (w.rest?.total || 1)) * 100));
        bar.querySelector('.rest-progress i').style.width = `${pct}%`;
      }
    }
  }
  updateMiniBar();
}

export function renderMiniBar() {
  const mb = $('#minibar');
  if (!S.active || layerOpen) {
    mb.hidden = true;
    document.body.classList.remove('has-minibar');
    return;
  }
  mb.hidden = false;
  document.body.classList.add('has-minibar');
  mb.innerHTML = `
    <button class="mb-main">
      <span class="mb-dot"></span>
      <span class="mb-text"><b>${esc(S.active.name || 'Workout')}</b><span class="mb-sub"></span></span>
      <span class="mb-resume">Resume ${ICONS.up}</span>
    </button>`;
  mb.querySelector('.mb-main').addEventListener('click', openActive);
  updateMiniBar();
}

function updateMiniBar() {
  const mb = $('#minibar');
  if (!S.active || mb.hidden) return;
  const sub = mb.querySelector('.mb-sub');
  if (!sub) return;
  const rem = timer.restRemaining();
  const txt = `${fmtClock((Date.now() - S.active.startedAt) / 1000)}${rem != null ? ` · Rest ${fmtClock(Math.ceil(rem))}` : ''}`;
  if (sub.textContent !== txt) sub.textContent = txt;
}

/* ---------------- finish / discard ---------------- */

async function discardWorkout() {
  const ok = await confirmDialog({
    title: 'Discard workout?', message: 'All sets of this workout will be deleted. This cannot be undone.',
    okLabel: 'Discard Workout', cancelLabel: 'Keep Logging', danger: true,
  });
  if (!ok) return;
  await clearActive();
  timer.keepAwake(false);
  closeLayer();
  renderMiniBar();
  refresh();
}

async function finishWorkout() {
  const w = S.active;
  if (!w) return;
  let done = 0;
  let open = 0;
  for (const ex of w.exercises) for (const s of ex.sets) { if (s.done) done++; else open++; }
  if (!done) {
    await alertDialog({ title: 'No completed sets', message: 'Tap ✓ on at least one set to complete it, or discard the workout.' });
    return;
  }
  if (open) {
    const ok = await confirmDialog({
      title: 'Finish workout?',
      message: `${plural(open, 'set')} ${open === 1 ? 'is' : 'are'} not checked off and will not be saved.`,
      okLabel: 'Finish Workout', cancelLabel: 'Keep Logging',
    });
    if (!ok) return;
  }
  const result = {
    id: w.id,
    name: (w.name || '').trim() || defaultName(w.startedAt),
    notes: w.notes || '',
    startedAt: w.startedAt,
    endedAt: Date.now(),
    routineId: w.routineId || null,
    exercises: w.exercises
      .map((ex) => ({
        uid: ex.uid, exerciseId: ex.exerciseId, notes: ex.notes || '', restSec: ex.restSec ?? null, supersetId: ex.supersetId || null,
        sets: ex.sets.filter((s) => s.done).map(({ target, ...s }) => s),
      }))
      .filter((ex) => ex.sets.length),
  };
  await saveWorkout(result);
  await clearActive();
  timer.keepAwake(false);
  closeLayer();
  renderMiniBar();
  refresh();
  showSummary(result);
}

export function toRoutineExercises(exercises) {
  return exercises.map((ex) => ({
    uid: uid('e_'), exerciseId: ex.exerciseId, notes: ex.notes || '', restSec: ex.restSec ?? null, supersetId: ex.supersetId || null,
    sets: ex.sets.map((s) => ({ uid: uid('s_'), type: s.type, weight: s.weight ?? null, reps: s.reps ?? null, duration: s.duration ?? null, distance: s.distance ?? null })),
  }));
}

function prListHtml(prs) {
  if (!prs.length) return '';
  return `<div class="card pr-card">
    <div class="card-title">${icon('trophy', 'gold')} ${plural(prs.length, 'new record')}</div>
    ${prs.map((p) => `<div class="pr-item"><b>${esc(getExercise(p.exerciseId).name)}</b><span>${esc(PR_LABELS[p.metric])}: ${esc(fmtMetric(p.metric, p.value))}</span></div>`).join('')}
  </div>`;
}

function showSummary(w) {
  const st = workoutStats(w);
  const prs = prSummary(w);
  const routine = w.routineId ? S.routines.find((r) => r.id === w.routineId) : null;
  const newRoutineEx = toRoutineExercises(w.exercises);
  const differs = routine && routineSignature(routine.exercises) !== routineSignature(newRoutineEx);
  const m = openModal({ title: 'Workout Complete', leftLabel: '', rightLabel: 'Done', onRight: (close) => close(), className: 'summary' });
  m.el.querySelector('.modal-left').style.visibility = 'hidden';
  m.body.innerHTML = `
    <div class="summary-hero">
      <div class="summary-badge">${ICONS.check}</div>
      <h2>Great work!</h2>
      <p>${esc(w.name)} · ${esc(fmtDate(w.startedAt))}</p>
    </div>
    <div class="stat-grid">
      <div class="stat"><small>Duration</small><b>${esc(fmtDuration(st.duration))}</b></div>
      <div class="stat"><small>Volume</small><b>${fmtNum(st.volume, 0)} kg</b></div>
      <div class="stat"><small>Sets</small><b>${st.sets}</b></div>
      <div class="stat"><small>Records</small><b>${prs.length}</b></div>
    </div>
    ${prListHtml(prs)}
    ${differs ? `
      <div class="card routine-update">
        <div class="card-title">Update “${esc(routine.name)}”?</div>
        <p class="muted">Use today's exercises, sets, weights and reps as the new targets of this routine.</p>
        <div class="row-buttons">
          <button class="btn btn-primary ru-yes">Update Routine</button>
          <button class="btn btn-secondary ru-no">Keep Original</button>
        </div>
      </div>` : ''}
    ${!routine ? '<button class="btn btn-secondary btn-block sum-save-routine">Save as Routine</button>' : ''}
    <button class="btn btn-primary btn-block sum-done">Done</button>`;
  m.body.querySelector('.sum-done').addEventListener('click', () => m.close());
  m.body.querySelector('.ru-yes')?.addEventListener('click', async () => {
    routine.exercises = newRoutineEx;
    await saveRoutine(routine);
    m.body.querySelector('.routine-update').innerHTML = `<div class="card-title">${icon('check')} Routine updated</div>`;
    toast('Routine updated', { type: 'success' });
  });
  m.body.querySelector('.ru-no')?.addEventListener('click', () => m.body.querySelector('.routine-update').remove());
  m.body.querySelector('.sum-save-routine')?.addEventListener('click', async (e) => {
    if (await saveAsRoutine(w)) e.target.remove();
  });
}

export async function saveAsRoutine(w) {
  const name = await promptDialog({ title: 'Save as Routine', value: w.name, okLabel: 'Save Routine', message: 'The routine gets all exercises and sets of this workout as targets.' });
  if (!name) return false;
  await saveRoutine({ name, notes: '', folderId: null, exercises: toRoutineExercises(w.exercises) });
  toast(`Routine “${name}” saved`, { type: 'success' });
  return true;
}

/* ---------------- past workout: detail ---------------- */

// `layer` is set when the page lies on top of a running workout or a routine: then it is read-only.
export function renderWorkoutDetail(view, params, layer = null) {
  const w = S.workouts.find((x) => x.id === params.parts[1]);
  if (!w) { view.innerHTML = topbar('Workout') + '<div class="empty"><p>This workout no longer exists.</p></div>'; bindBack(view, '/home', layer); return; }
  const st = workoutStats(w);
  const prs = prSummary(w);
  const flags = prFlags(w.exercises, { before: w.startedAt, excludeId: w.id });
  view.innerHTML = `
    ${topbar('Workout', layer ? '' : `<button class="icon-btn wd-more" aria-label="More">${ICONS.more}</button>`)}
    <div class="page">
      <h1 class="page-title">${esc(w.name)}</h1>
      <p class="muted">${esc(fmtDate(w.startedAt))} · ${esc(fmtTime(w.startedAt))}</p>
      <div class="stat-grid">
        <div class="stat"><small>Duration</small><b>${esc(fmtDuration(st.duration))}</b></div>
        <div class="stat"><small>Volume</small><b>${fmtNum(st.volume, 0)} kg</b></div>
        <div class="stat"><small>Sets</small><b>${st.sets}</b></div>
        <div class="stat"><small>Records</small><b>${prs.length}</b></div>
      </div>
      ${w.notes ? `<div class="card note-card">${esc(w.notes)}</div>` : ''}
      ${w.exercises.map((ex) => {
        const info = getExercise(ex.exerciseId);
        let n = 0;
        return `
        <div class="card wd-ex">
          <button class="wd-ex-name" data-ex="${esc(ex.exerciseId)}">${esc(info.name)} ${icon('right', 'chev')}</button>
          ${ex.notes ? `<p class="muted small">${esc(ex.notes)}</p>` : ''}
          ${ex.sets.map((s) => {
            const label = s.type === 'normal' ? String(++n) : SET_TYPES[s.type].short;
            const pr = flags.get(s.uid);
            return `<div class="wd-set t-${s.type}"><span class="wd-num">${label}</span><span>${esc(fmtSet(s, info.type))}${s.rpe ? ` <small class="muted">@ RPE ${fmtNum(s.rpe, 1)}</small>` : ''}</span>${pr ? `<span class="wd-pr" title="${esc(pr.map((p) => PR_LABELS[p]).join(', '))}">${icon('trophy')}</span>` : ''}</div>`;
          }).join('')}
        </div>`;
      }).join('')}
      ${layer ? '' : `<div class="stack">
        <button class="btn btn-secondary btn-block wd-edit">${icon('edit')} Edit Workout</button>
        <button class="btn btn-secondary btn-block wd-routine">${icon('copy')} Save as Routine</button>
        <button class="btn btn-danger-soft btn-block wd-delete">${icon('trash')} Delete Workout</button>
      </div>`}
    </div>`;
  bindBack(view, '/home', layer);
  view.querySelectorAll('.wd-ex-name').forEach((b) => b.addEventListener('click', () => {
    if (layer) openExercisePage(b.dataset.ex);
    else go(`/exercise/${encodeURIComponent(b.dataset.ex)}`);
  }));
  if (layer) return;
  const del = async () => {
    const ok = await confirmDialog({ title: 'Delete workout?', message: 'This workout and its sets will be removed permanently.', okLabel: 'Delete', danger: true });
    if (!ok) return;
    await deleteWorkout(w.id);
    toast('Workout deleted');
    back('/home');
  };
  view.querySelector('.wd-edit').addEventListener('click', () => go(`/workout/${w.id}/edit`));
  view.querySelector('.wd-routine').addEventListener('click', () => saveAsRoutine(w));
  view.querySelector('.wd-delete').addEventListener('click', del);
  view.querySelector('.wd-more').addEventListener('click', async () => {
    const v = await actionSheet(w.name, [
      { label: 'Edit Workout', value: 'edit', icon: 'edit' },
      { label: 'Save as Routine', value: 'routine', icon: 'copy' },
      { label: 'Delete Workout', value: 'delete', icon: 'trash', danger: true },
    ]);
    if (v === 'edit') go(`/workout/${w.id}/edit`);
    if (v === 'routine') saveAsRoutine(w);
    if (v === 'delete') del();
  });
}

/* ---------------- past workout: edit ---------------- */

export function renderWorkoutEdit(view, params) {
  const orig = S.workouts.find((x) => x.id === params.parts[1]);
  if (!orig) { go('/home', { replace: true }); return undefined; }
  const draft = clone(orig);
  let dirty = false;
  const durMin = Math.max(1, Math.round((orig.endedAt - orig.startedAt) / 60000));
  view.innerHTML = `
    ${topbar('Edit Workout', '<button class="text-btn strong we-save">Save</button>', 'Cancel')}
    <div class="page">
      <div class="form">
        <label class="field"><span>Name</span><input class="input we-name" type="text" value="${esc(draft.name)}"></label>
        <div class="field-row">
          <label class="field"><span>Start</span><input class="input we-start" type="datetime-local" value="${toLocalInput(draft.startedAt)}"></label>
          <label class="field narrow"><span>Duration (min)</span><input class="input we-dur" type="text" inputmode="numeric" value="${durMin}"></label>
        </div>
        <label class="field"><span>Notes</span><textarea class="input we-notes" rows="2">${esc(draft.notes || '')}</textarea></label>
      </div>
      <div class="we-exercises"></div>
      <button class="btn btn-primary btn-block we-add">${icon('plus')} Add Exercise</button>
    </div>`;
  const ed = createEditor(view.querySelector('.we-exercises'), draft, {
    mode: 'edit', before: orig.startedAt, excludeId: orig.id, onChange: () => { dirty = true; },
  });
  ed.render();
  const markDirty = () => { dirty = true; };
  view.querySelectorAll('.we-name, .we-start, .we-dur, .we-notes').forEach((el) => el.addEventListener('input', markDirty));
  setGuard(async () => !dirty || confirmDialog({ title: 'Discard changes?', message: 'Your changes to this workout will be lost.', okLabel: 'Discard', danger: true }));
  view.querySelector('.topbar-left').addEventListener('click', () => back(`/workout/${orig.id}`));
  view.querySelector('.we-add').addEventListener('click', async () => {
    const ids = await pickExercises();
    if (ids) ed.addExercises(ids);
  });
  view.querySelector('.we-save').addEventListener('click', async () => {
    const start = fromLocalInput(view.querySelector('.we-start').value);
    const dur = parseNum(view.querySelector('.we-dur').value);
    if (!start) { toast('Please enter a valid start time.', { type: 'error' }); return; }
    if (!dur || dur <= 0) { toast('Please enter a duration in minutes.', { type: 'error' }); return; }
    draft.name = view.querySelector('.we-name').value.trim() || defaultName(start);
    draft.notes = view.querySelector('.we-notes').value;
    draft.startedAt = start;
    draft.endedAt = start + Math.round(dur * 60000);
    draft.exercises = draft.exercises.map((ex) => {
      const type = getExercise(ex.exerciseId).type;
      ex.sets = ex.sets.filter((s) => REQUIRED[type].every((f) => s[f] != null)).map((s) => ({ ...s, done: true }));
      return ex;
    }).filter((ex) => ex.sets.length);
    if (!draft.exercises.length) { toast('A workout needs at least one set with values.', { type: 'error' }); return; }
    await saveWorkout(draft);
    dirty = false;
    setGuard(null);
    toast('Workout saved', { type: 'success' });
    back(`/workout/${orig.id}`);
  });
  return () => ed.destroy();
}

/* ---------------- shared topbar ---------------- */

export function topbar(title, rightHtml = '', leftLabel = '') {
  return `
    <header class="topbar">
      <button class="topbar-left ${leftLabel ? 'text-btn' : 'icon-btn'}" aria-label="Back">${leftLabel ? esc(leftLabel) : ICONS.back}</button>
      <div class="topbar-title">${esc(title)}</div>
      <div class="topbar-right">${rightHtml}</div>
    </header>`;
}

export function bindBack(view, fallback = '/home', layer = null) {
  view.querySelector('.topbar-left')?.addEventListener('click', () => (layer ? layer.back() : back(fallback)));
}
