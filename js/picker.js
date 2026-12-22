// Exercise picker (search + filters, multi-select) and the custom exercise form.

import { S, allExercises, getExercise, saveCustomExercise } from './store.js';
import { MUSCLES, MUSCLE_GROUP, EQUIPMENT, TYPES, muscleMatches } from './constants.js';
import { recentExerciseIds, exerciseUsage } from './calc.js';
import { esc } from './util.js';
import { openModal, icon, toast } from './ui.js';
import { avatar } from './art.js';

export function exerciseRow(ex, { selected = false, count = 0, selectable = false } = {}) {
  const sub = [ex.primary, ex.equipment !== 'None' ? ex.equipment : 'Bodyweight'].join(' · ');
  return `
    <button class="ex-row ${selected ? 'selected' : ''}" data-id="${esc(ex.id)}">
      ${avatar(ex)}
      <span class="ex-row-text">
        <span class="ex-row-name">${esc(ex.name)}${ex.custom ? ' <em class="badge">Custom</em>' : ''}</span>
        <span class="ex-row-sub">${esc(sub)}${count ? ` · ${count}×` : ''}</span>
      </span>
      ${selectable ? `<span class="ex-check">${selected ? icon('check') : ''}</span>` : icon('right', 'chev')}
    </button>`;
}

// "Shoulders" is both a group and, for older custom exercises, a muscle of its own.
const isGroup = (m) => Object.values(MUSCLE_GROUP).includes(m);

// With a muscle filter: exercises that mainly train this muscle come first, then those where it only helps.
export function filterExercises(list, { q = '', muscle = '', equipment = '' }) {
  const query = q.trim().toLowerCase();
  const words = query.split(/\s+/).filter(Boolean);
  const out = list.filter((e) => {
    if (muscle && ![e.primary, ...(e.secondary || [])].some((m) => muscleMatches(m, muscle))) return false;
    if (equipment && e.equipment !== equipment) return false;
    const hay = `${e.name} ${e.primary} ${MUSCLE_GROUP[e.primary] || ''} ${e.equipment}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const mainFirst = (l) => (muscle ? [...l.filter((e) => muscleMatches(e.primary, muscle)), ...l.filter((e) => !muscleMatches(e.primary, muscle))] : l);
  if (!query) return mainFirst(out);
  // Best matches first: exact name, name starts with the query, a word starts with it, rest.
  const score = (e) => {
    const n = e.name.toLowerCase();
    if (n === query) return 0;
    if (n.startsWith(query)) return 1;
    if (n.split(/[\s()\-]+/).some((w) => w.startsWith(words[0]))) return 2;
    return 3;
  };
  return mainFirst(out.map((e) => [score(e), e]).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map((x) => x[1]));
}

// Rows of a filtered list, with headings when a muscle is selected.
export function exerciseRows(list, muscle, rowHtml) {
  if (!muscle) return list.map(rowHtml).join('');
  const main = list.filter((e) => muscleMatches(e.primary, muscle));
  const other = list.slice(main.length);
  return (main.length ? `<div class="list-head">Main muscle: ${esc(muscle)}</div>${main.map(rowHtml).join('')}` : '')
    + (other.length ? `<div class="list-head">${esc(muscle)} also involved</div>${other.map(rowHtml).join('')}` : '');
}

export function filterBar(state) {
  return `
    <div class="search-bar">
      ${icon('search')}
      <input class="search-input" type="search" placeholder="Search exercise" value="${esc(state.q)}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search">
    </div>
    <div class="filter-row">
      <select class="select filter-muscle">
        <option value="">All Muscles</option>
        ${MUSCLES.map((m) => `<option value="${esc(m)}" ${m === state.muscle ? 'selected' : ''}>${esc(m)}${isGroup(m) ? ' (all)' : ''}</option>`).join('')}
      </select>
      <select class="select filter-equipment">
        <option value="">All Equipment</option>
        ${EQUIPMENT.map((m) => `<option ${m === state.equipment ? 'selected' : ''}>${esc(m)}</option>`).join('')}
      </select>
    </div>`;
}

/**
 * Opens the picker. Resolves with an array of exercise ids (or null if cancelled).
 * multi=false: the first tap selects and closes (used for "Replace exercise").
 */
export function pickExercises({ multi = true, title = 'Add Exercises' } = {}) {
  return new Promise((resolve) => {
    const state = { q: '', muscle: '', equipment: '' };
    const selected = [];
    const usage = exerciseUsage();
    const m = openModal({
      title,
      rightLabel: multi ? 'Add' : '',
      onLeft: (close) => { close(); resolve(null); },
      onRight: (close) => { if (selected.length) { close(); resolve(selected.slice()); } },
      className: 'picker',
    });
    m.body.innerHTML = `
      <div class="picker-top">${filterBar(state)}
        <button class="btn btn-secondary btn-block create-btn">${icon('plus')} Create Custom Exercise</button>
      </div>
      <div class="picker-list"></div>
      ${multi ? '<div class="picker-foot"><button class="btn btn-primary btn-block add-btn" disabled>Select exercises</button></div>' : ''}`;
    const listEl = m.body.querySelector('.picker-list');
    const addBtn = m.body.querySelector('.add-btn');

    const updateButton = () => {
      if (!multi) return;
      addBtn.disabled = !selected.length;
      addBtn.textContent = selected.length ? `Add ${selected.length} exercise${selected.length > 1 ? 's' : ''}` : 'Select exercises';
      m.setRight(selected.length ? `Add (${selected.length})` : 'Add', !selected.length);
    };

    const render = () => {
      const all = allExercises();
      const filtered = filterExercises(all, state);
      let html = '';
      if (!state.q && !state.muscle && !state.equipment) {
        const recent = recentExerciseIds(8).map(getExercise).filter((e) => !e.deleted);
        if (recent.length) {
          html += `<div class="list-head">Recent</div>${recent.map((e) => exerciseRow(e, { selectable: true, selected: selected.includes(e.id), count: usage.get(e.id) })).join('')}`;
          html += `<div class="list-head">All Exercises</div>`;
        }
      }
      html += filtered.length
        ? exerciseRows(filtered, state.muscle, (e) => exerciseRow(e, { selectable: true, selected: selected.includes(e.id), count: usage.get(e.id) }))
        : `<div class="empty small"><p>No exercise found. Create it as a custom exercise.</p></div>`;
      listEl.innerHTML = html;
    };

    m.body.querySelector('.search-input').addEventListener('input', (e) => { state.q = e.target.value; render(); });
    m.body.querySelector('.filter-muscle').addEventListener('change', (e) => { state.muscle = e.target.value; render(); });
    m.body.querySelector('.filter-equipment').addEventListener('change', (e) => { state.equipment = e.target.value; render(); });
    m.body.querySelector('.create-btn').addEventListener('click', async () => {
      const ex = await openExerciseForm({ name: state.q });
      if (!ex) return;
      if (!multi) { m.close(); resolve([ex.id]); return; }
      selected.push(ex.id);
      state.q = '';
      m.body.querySelector('.search-input').value = '';
      render();
      updateButton();
    });
    listEl.addEventListener('click', (e) => {
      const row = e.target.closest('.ex-row');
      if (!row) return;
      const id = row.dataset.id;
      if (!multi) { m.close(); resolve([id]); return; }
      const i = selected.indexOf(id);
      if (i >= 0) selected.splice(i, 1); else selected.push(id);
      for (const r of listEl.querySelectorAll(`.ex-row[data-id="${CSS.escape(id)}"]`)) {
        r.classList.toggle('selected', i < 0);
        r.querySelector('.ex-check').innerHTML = i < 0 ? icon('check') : '';
      }
      updateButton();
    });
    addBtn?.addEventListener('click', () => { if (selected.length) { m.close(); resolve(selected.slice()); } });
    render();
    updateButton();
  });
}

/**
 * Create or edit a custom exercise. Resolves with the saved exercise or null.
 * `existing` may be a full exercise (edit) or { name } (prefill for create).
 */
export function openExerciseForm(existing = {}) {
  return new Promise((resolve) => {
    const isEdit = !!existing.id;
    const ex = {
      name: existing.name || '', equipment: existing.equipment || 'None', primary: existing.primary || 'Chest',
      secondary: [...(existing.secondary || [])], type: existing.type || 'weight_reps',
    };
    const m = openModal({
      title: isEdit ? 'Edit Exercise' : 'New Exercise',
      rightLabel: 'Save',
      onLeft: (close) => { close(); resolve(null); },
      onRight: async (close) => {
        const name = ex.name.trim();
        if (!name) { toast('Please enter a name.', { type: 'error' }); return; }
        const dup = allExercises().find((e) => e.name.toLowerCase() === name.toLowerCase() && e.id !== existing.id);
        if (dup) { toast('An exercise with this name already exists.', { type: 'error' }); return; }
        const saved = await saveCustomExercise({ ...(isEdit ? existing : {}), ...ex, name, secondary: ex.secondary.filter((s) => s !== ex.primary) });
        close();
        resolve(saved);
      },
    });
    const usedCount = isEdit ? S.workouts.filter((w) => w.exercises.some((e) => e.exerciseId === existing.id)).length : 0;
    m.body.innerHTML = `
      <div class="form">
        <label class="field"><span>Name</span>
          <input class="input f-name" type="text" value="${esc(ex.name)}" placeholder="e.g. Cable Y Raise" autocomplete="off" autocapitalize="words"></label>
        <label class="field"><span>Equipment</span>
          <select class="select f-equipment">${EQUIPMENT.map((e) => `<option ${e === ex.equipment ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></label>
        <label class="field"><span>Primary muscle group</span>
          <select class="select f-primary">${MUSCLES.map((e) => `<option value="${esc(e)}" ${e === ex.primary ? 'selected' : ''}>${esc(e)}${isGroup(e) ? ' (general)' : ''}</option>`).join('')}</select></label>
        <div class="field"><span>Other muscles (optional)</span>
          <div class="chips f-secondary">${MUSCLES.map((mu) => `<button type="button" class="chip ${ex.secondary.includes(mu) ? 'on' : ''}" data-m="${esc(mu)}">${esc(mu)}</button>`).join('')}</div></div>
        <label class="field"><span>Exercise type</span>
          <select class="select f-type">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === ex.type ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
        <p class="hint f-type-hint"></p>
        ${usedCount ? `<p class="hint warn">This exercise is used in ${usedCount} workout(s). Changing the type changes how those sets are shown.</p>` : ''}
      </div>`;
    const typeHints = {
      weight_reps: 'Log weight (kg) and reps. Example: Bench Press.',
      reps_only: 'Log reps only. Example: Push Up.',
      weighted_bodyweight: 'Log added weight (+kg) and reps. Example: Weighted Pull Up.',
      assisted_bodyweight: 'Log assistance (−kg) and reps. Example: Assisted Dip machine.',
      duration: 'Log time. Example: Plank.',
      distance_duration: 'Log distance (km) and time. Example: Running.',
    };
    const hintEl = m.body.querySelector('.f-type-hint');
    const updHint = () => { hintEl.textContent = typeHints[ex.type]; };
    updHint();
    m.body.querySelector('.f-name').addEventListener('input', (e) => { ex.name = e.target.value; });
    m.body.querySelector('.f-equipment').addEventListener('change', (e) => { ex.equipment = e.target.value; });
    m.body.querySelector('.f-primary').addEventListener('change', (e) => { ex.primary = e.target.value; });
    m.body.querySelector('.f-type').addEventListener('change', (e) => { ex.type = e.target.value; updHint(); });
    m.body.querySelector('.f-secondary').addEventListener('click', (e) => {
      const c = e.target.closest('.chip');
      if (!c) return;
      const mu = c.dataset.m;
      const i = ex.secondary.indexOf(mu);
      if (i >= 0) ex.secondary.splice(i, 1); else ex.secondary.push(mu);
      c.classList.toggle('on', i < 0);
    });
    if (!isEdit && !ex.name) m.body.querySelector('.f-name').focus();
  });
}
