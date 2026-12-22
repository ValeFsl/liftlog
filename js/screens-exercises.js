// Exercises tab: library with search/filters, custom exercises, exercise detail (records, charts, history).

import { S, allExercises, getExercise, deleteCustomExercise, getRestFor, setExPref } from './store.js';
import { TYPES, PR_METRICS, PR_LABELS, REST_OPTIONS, SET_TYPES } from './constants.js';
import { exerciseUsage, exerciseRecords, exerciseSeries, exerciseSessions, chartMetrics, fmtMetric, fmtSet } from './calc.js';
import { renderChart, segmented, RANGES, filterRange } from './charts.js';
import { exerciseRow, exerciseRows, filterBar, filterExercises, openExerciseForm } from './picker.js';
import { artHtml, mountArt } from './art.js';
import { topbar, renderWorkoutDetail } from './workout.js';
import { openPage } from './page-layer.js';
import { go, back, refresh } from './nav.js';
import { ICONS, icon, actionSheet, confirmDialog, toast } from './ui.js';
import { esc, fmtDate, fmtClock, fmtNum, fmtRest } from './util.js';

const state = { q: '', muscle: '', equipment: '', onlyCustom: false };

export function renderExercises(view) {
  view.innerHTML = `
    <header class="largebar"><h1>Exercises</h1><button class="text-btn strong add-custom">${icon('plus')} Custom</button></header>
    <div class="page">
      ${filterBar(state)}
      <div class="chips one-line">
        <button class="chip ${state.onlyCustom ? '' : 'on'}" data-custom="0">All</button>
        <button class="chip ${state.onlyCustom ? 'on' : ''}" data-custom="1">My custom exercises</button>
      </div>
      <div class="ex-list"></div>
    </div>`;
  const listEl = view.querySelector('.ex-list');
  const usage = exerciseUsage();
  const draw = () => {
    let list = filterExercises(allExercises(), state);
    if (state.onlyCustom) list = list.filter((e) => e.custom);
    listEl.innerHTML = list.length
      ? `<div class="list-head">${list.length} exercises</div>` + exerciseRows(list, state.muscle, (e) => exerciseRow(e, { count: usage.get(e.id) }))
      : `<div class="empty small"><p>${state.onlyCustom ? 'No custom exercises yet. Tap “+ Custom” to create one – as many as you like.' : 'No exercise found.'}</p></div>`;
  };
  view.querySelector('.search-input').addEventListener('input', (e) => { state.q = e.target.value; draw(); });
  view.querySelector('.filter-muscle').addEventListener('change', (e) => { state.muscle = e.target.value; draw(); });
  view.querySelector('.filter-equipment').addEventListener('change', (e) => { state.equipment = e.target.value; draw(); });
  view.querySelectorAll('[data-custom]').forEach((c) => c.addEventListener('click', () => {
    state.onlyCustom = c.dataset.custom === '1';
    view.querySelectorAll('[data-custom]').forEach((x) => x.classList.toggle('on', x === c));
    draw();
  }));
  view.querySelector('.add-custom').addEventListener('click', async () => {
    const ex = await openExerciseForm({ name: state.q });
    if (ex) { toast('Exercise created', { type: 'success' }); go(`/exercise/${encodeURIComponent(ex.id)}`); }
  });
  listEl.addEventListener('click', (e) => {
    const row = e.target.closest('.ex-row');
    if (row) go(`/exercise/${encodeURIComponent(row.dataset.id)}`);
  });
  draw();
}

const detailState = { tab: 'summary', metric: null, range: '3m' };

// Opens the same page on top of a workout or routine. Whatever is underneath stays as it is.
export function openExercisePage(id, onClose) {
  openPage((view, layer) => renderExerciseDetail(view, { parts: ['exercise', encodeURIComponent(id)] }, layer), onClose);
}

// `layer` is only set when the page was opened with openExercisePage().
export function renderExerciseDetail(view, params, layer = null) {
  const id = decodeURIComponent(params.parts[1] || '');
  const ex = getExercise(id);
  const type = ex.type;
  const metrics = chartMetrics(type);
  if (!metrics.some(([k]) => k === detailState.metric)) detailState.metric = metrics[0][0];
  const sessions = exerciseSessions(id);
  const records = exerciseRecords(id);
  const rest = getRestFor(id);
  const redraw = layer ? layer.refresh : refresh;

  view.innerHTML = `
    ${topbar(ex.custom ? 'Custom Exercise' : 'Exercise', ex.custom && !ex.deleted ? `<button class="icon-btn ed-more" aria-label="More">${ICONS.more}</button>` : '')}
    <div class="page">
      <h1 class="page-title">${esc(ex.name)}</h1>
      <div class="chips static">
        <span class="chip on">${esc(ex.primary)}</span>
        ${(ex.secondary || []).map((m) => `<span class="chip">${esc(m)}</span>`).join('')}
      </div>
      ${artHtml(id)}
      <div class="info-list">
        <div><span>Equipment</span><b>${esc(ex.equipment)}</b></div>
        <div><span>Type</span><b>${esc(TYPES[type]?.label || type)}</b></div>
        <button class="ed-rest"><span>Default rest timer</span><b>${esc(fmtRest(rest))} ${icon('right', 'chev')}</b></button>
      </div>
      ${segmented('tab', [['summary', 'Summary'], ['history', `History (${sessions.length})`]], detailState.tab)}
      <div class="ed-body"></div>
    </div>`;
  view.querySelector('.topbar-left').addEventListener('click', () => (layer ? layer.back() : back('/exercises')));
  const stopArt = mountArt(view);

  const body = view.querySelector('.ed-body');
  const drawSummary = () => {
    const recHtml = (PR_METRICS[type] || []).map((m) => {
      const r = records[m];
      return `<div class="stat rec"><small>${esc(PR_LABELS[m])}</small><b>${r ? esc(fmtMetric(m, r.value)) : '–'}</b>${r ? `<span class="muted small">${esc(fmtDate(r.date, { day: 'numeric', month: 'short', year: 'numeric' }))}${m === 'e1rm' || m === 'volume' ? ` · ${esc(fmtSet(r.set, type))}` : ''}</span>` : ''}</div>`;
    }).join('');
    body.innerHTML = `
      <div class="section-title">${icon('trophy', 'gold')} Personal Records</div>
      <div class="stat-grid">${recHtml}</div>
      <div class="section-title">Progress</div>
      <div class="card chart-card">
        <div class="seg-scroll">${segmented('metric', metrics.map(([k, l]) => [k, l]), detailState.metric)}</div>
        <div class="chart-box"></div>
        ${segmented('range', RANGES, detailState.range)}
      </div>
      ${!sessions.length ? '<p class="hint">Records and charts appear after your first workout with this exercise.</p>' : ''}
      <p class="hint">Warm-up sets are not counted. Est. 1RM uses the Epley formula: kg × (1 + reps / 30).</p>`;
    const unit = metrics.find(([k]) => k === detailState.metric)[2];
    const pts = filterRange(exerciseSeries(id, detailState.metric), detailState.range);
    renderChart(body.querySelector('.chart-box'), pts, {
      format: unit === 'time' ? (v) => fmtClock(v) : unit === 'kg' ? (v) => `${fmtNum(v, 1)}` : (v) => fmtNum(v, 1),
      tipFormat: (v) => fmtMetric(detailState.metric, v),
      tipDate: (x) => fmtDate(x),
      empty: sessions.length ? 'No data in this period. Try a longer range.' : 'No data yet.',
    });
  };
  const drawHistory = () => {
    body.innerHTML = sessions.length ? sessions.map((sess) => {
      let n = 0;
      return `
        <button class="card hist-card" data-w="${esc(sess.workout.id)}">
          <div class="w-card-head"><b>${esc(sess.workout.name)}</b><span class="muted small">${esc(fmtDate(sess.workout.startedAt))}</span></div>
          ${sess.sets.map((s) => `<div class="wd-set t-${s.type}"><span class="wd-num">${s.type === 'normal' ? ++n : SET_TYPES[s.type].short}</span><span>${esc(fmtSet(s, type))}${s.rpe ? ` <small class="muted">@ RPE ${fmtNum(s.rpe, 1)}</small>` : ''}</span></div>`).join('')}
          ${sess.ex.notes ? `<p class="muted small">${esc(sess.ex.notes)}</p>` : ''}
        </button>`;
    }).join('') : '<div class="empty small"><p>You have not done this exercise yet.</p></div>';
  };
  const draw = () => (detailState.tab === 'summary' ? drawSummary() : drawHistory());

  view.querySelector('.page').addEventListener('click', async (e) => {
    const segBtn = e.target.closest('.segmented button');
    if (segBtn) {
      const name = segBtn.parentElement.dataset.seg;
      detailState[name] = segBtn.dataset.v;
      segBtn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === segBtn));
      draw();
      return;
    }
    const hist = e.target.closest('.hist-card');
    if (hist) {
      if (layer) openPage((v, l) => renderWorkoutDetail(v, { parts: ['workout', hist.dataset.w] }, l));
      else go(`/workout/${hist.dataset.w}`);
      return;
    }
    if (e.target.closest('.ed-rest')) {
      const v = await actionSheet('Default Rest Timer', REST_OPTIONS.map((s) => ({ label: fmtRest(s), value: String(s), selected: s === rest })),
        { message: 'Used when you add this exercise to a workout or routine.' });
      if (v == null) return;
      await setExPref(id, { restSec: Number(v) });
      redraw();
    }
  });
  view.querySelector('.ed-more')?.addEventListener('click', async () => {
    const v = await actionSheet(ex.name, [
      { label: 'Edit Exercise', value: 'edit', icon: 'edit' },
      // Not while a workout or routine that uses it is open underneath.
      layer ? null : { label: 'Delete Exercise', value: 'delete', icon: 'trash', danger: true },
    ].filter(Boolean));
    if (v === 'edit') {
      const saved = await openExerciseForm(ex);
      if (saved) redraw();
    } else if (v === 'delete') {
      const inRoutines = S.routines.filter((r) => r.exercises.some((x) => x.exerciseId === id)).length;
      const ok = await confirmDialog({
        title: `Delete “${ex.name}”?`,
        message: `Past workouts keep their sets.${inRoutines ? ` It will be removed from ${inRoutines} routine(s).` : ''}`,
        okLabel: 'Delete', danger: true,
      });
      if (!ok) return;
      await deleteCustomExercise(id);
      toast('Exercise deleted');
      back('/exercises');
    }
  });
  draw();
  return stopArt;
}
