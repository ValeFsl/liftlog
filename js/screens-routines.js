// Routines tab: folders, routine list, routine editor.

import { S, saveRoutine, deleteRoutine, saveFolder, deleteFolder, swapOrder, getExercise } from './store.js';
import { createEditor } from './editor.js';
import { estimateRoutine } from './calc.js';
import { startWorkout, topbar } from './workout.js';
import { pickExercises } from './picker.js';
import { go, back, refresh, setGuard } from './nav.js';
import { ICONS, icon, actionSheet, confirmDialog, promptDialog, toast, emptyState, autoGrow } from './ui.js';
import { esc, clone, uid, plural, fmtDuration } from './util.js';

const COLLAPSE_KEY = 'liftlog.collapsedFolders';
const collapsed = new Set((() => { try { return JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '[]'); } catch { return []; } })());
const saveCollapsed = () => { try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...collapsed])); } catch { /* ignore */ } };

const BASIS = {
  routine: 'based on the last times you did it',
  own: 'based on your usual pace',
  default: '5 min per set, adjusts to your pace after 3 workouts',
};

function estimateHtml(r, long = false) {
  const { minutes, basis } = estimateRoutine(r);
  if (!minutes) return '';
  return `<span class="r-time ${minutes > 60 ? 'warn' : ''}">${icon('timer')}<span>About ${esc(fmtDuration(minutes * 60))}${long ? ` <small class="muted">(${BASIS[basis]})</small>` : ''}</span></span>`;
}

function routineCard(r) {
  const names = r.exercises.map((e) => getExercise(e.exerciseId).name);
  const summary = names.length ? names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3} more` : '') : 'No exercises yet';
  return `
    <div class="card r-card" data-id="${esc(r.id)}">
      <div class="r-card-head">
        <button class="r-card-title" data-act="edit"><b>${esc(r.name)}</b><span class="muted small">${esc(summary)}</span>${estimateHtml(r)}</button>
        <button class="icon-btn" data-act="menu" aria-label="Routine options">${ICONS.more}</button>
      </div>
      <button class="btn btn-primary btn-block" data-act="start" ${r.exercises.length ? '' : 'disabled'}>${icon('play')} Start Routine</button>
    </div>`;
}

export function renderRoutines(view) {
  const unfiled = S.routines.filter((r) => !r.folderId || !S.folders.some((f) => f.id === r.folderId));
  const sections = S.folders.map((f) => {
    const rs = S.routines.filter((r) => r.folderId === f.id);
    const isCollapsed = collapsed.has(f.id);
    return `
      <section class="folder" data-folder="${esc(f.id)}">
        <div class="folder-head">
          <button class="folder-toggle" data-act="toggle">${isCollapsed ? ICONS.right : ICONS.down}<span>${esc(f.name)}</span><small class="muted">(${rs.length})</small></button>
          <button class="icon-btn" data-act="folder-menu" aria-label="Folder options">${ICONS.more}</button>
        </div>
        ${isCollapsed ? '' : (rs.length ? rs.map(routineCard).join('') : '<p class="muted small folder-empty">Empty folder. Move routines here via ⋯ → Move to Folder.</p>')}
      </section>`;
  }).join('');

  view.innerHTML = `
    <header class="largebar"><h1>Routines</h1></header>
    <div class="page">
      <div class="row-buttons">
        <button class="btn btn-primary new-routine">${icon('plus')} New Routine</button>
        <button class="btn btn-secondary new-folder">${icon('folder')} New Folder</button>
      </div>
      ${!S.routines.length && !S.folders.length ? emptyState('routines', 'No routines yet', 'A routine is a workout template: exercises, sets and target weights. Create one and start it with one tap.') : ''}
      ${sections}
      ${unfiled.length || !S.folders.length ? `
        <section class="folder" data-folder="">
          <div class="folder-head"><div class="folder-toggle static"><span>My Routines</span><small class="muted">(${unfiled.length})</small></div></div>
          ${unfiled.map(routineCard).join('')}
        </section>` : ''}
    </div>`;

  view.querySelector('.new-routine').addEventListener('click', () => go('/routine/new'));
  view.querySelector('.new-folder').addEventListener('click', async () => {
    const name = await promptDialog({ title: 'New Folder', placeholder: 'e.g. Push Pull Legs', okLabel: 'Create' });
    if (!name) return;
    await saveFolder({ name });
    refresh();
  });

  view.querySelector('.page').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const card = btn.closest('.r-card');
    const folderEl = btn.closest('.folder');
    const routine = card && S.routines.find((r) => r.id === card.dataset.id);
    const folder = folderEl && S.folders.find((f) => f.id === folderEl.dataset.folder);
    switch (btn.dataset.act) {
      case 'start': if (routine) startWorkout(routine); break;
      case 'edit': if (routine) go(`/routine/${routine.id}`); break;
      case 'menu': if (routine) await routineMenu(routine); break;
      case 'toggle':
        if (!folder) return;
        if (collapsed.has(folder.id)) collapsed.delete(folder.id); else collapsed.add(folder.id);
        saveCollapsed();
        refresh();
        break;
      case 'folder-menu': if (folder) await folderMenu(folder); break;
      default: break;
    }
  });
}

function siblings(r) {
  return S.routines.filter((x) => (x.folderId || null) === (r.folderId || null) && (!x.folderId || S.folders.some((f) => f.id === x.folderId)));
}

async function routineMenu(r) {
  const sib = siblings(r);
  const i = sib.indexOf(r);
  const v = await actionSheet(r.name, [
    { label: 'Edit Routine', value: 'edit', icon: 'edit' },
    { label: 'Duplicate', value: 'dup', icon: 'copy' },
    { label: 'Move to Folder', value: 'move', icon: 'folder' },
    i > 0 ? { label: 'Move Up', value: 'up', icon: 'up' } : null,
    i < sib.length - 1 ? { label: 'Move Down', value: 'down', icon: 'down' } : null,
    { label: 'Delete Routine', value: 'delete', icon: 'trash', danger: true },
  ].filter(Boolean));
  if (v === 'edit') go(`/routine/${r.id}`);
  else if (v === 'dup') {
    const copy = clone(r);
    copy.id = null; copy.order = null; copy.name = `${r.name} (Copy)`;
    copy.exercises.forEach((e) => { e.uid = uid('e_'); e.sets.forEach((s) => { s.uid = uid('s_'); }); });
    await saveRoutine(copy);
    toast('Routine duplicated', { type: 'success' });
    refresh();
  } else if (v === 'move') {
    const target = await actionSheet('Move to Folder', [
      { label: 'My Routines (no folder)', value: '__none', selected: !r.folderId },
      ...S.folders.map((f) => ({ label: f.name, value: f.id, icon: 'folder', selected: f.id === r.folderId })),
      { label: 'New Folder…', value: '__new', icon: 'plus' },
    ]);
    if (!target) return;
    let folderId = target === '__none' ? null : target;
    if (target === '__new') {
      const name = await promptDialog({ title: 'New Folder', okLabel: 'Create' });
      if (!name) return;
      folderId = (await saveFolder({ name })).id;
    }
    r.folderId = folderId;
    r.order = Math.max(-1, ...S.routines.map((x) => x.order ?? 0)) + 1;
    await saveRoutine(r);
    refresh();
  } else if (v === 'up' || v === 'down') {
    const other = sib[v === 'up' ? i - 1 : i + 1];
    await swapOrder(S.routines, r, other, 'routines');
    refresh();
  } else if (v === 'delete') {
    const ok = await confirmDialog({ title: `Delete “${r.name}”?`, message: 'Your past workouts are not affected.', okLabel: 'Delete Routine', danger: true });
    if (!ok) return;
    await deleteRoutine(r.id);
    toast('Routine deleted');
    refresh();
  }
}

async function folderMenu(f) {
  const i = S.folders.indexOf(f);
  const v = await actionSheet(f.name, [
    { label: 'New Routine in Folder', value: 'new', icon: 'plus' },
    { label: 'Rename Folder', value: 'rename', icon: 'edit' },
    i > 0 ? { label: 'Move Up', value: 'up', icon: 'up' } : null,
    i < S.folders.length - 1 ? { label: 'Move Down', value: 'down', icon: 'down' } : null,
    { label: 'Delete Folder', value: 'delete', icon: 'trash', danger: true },
  ].filter(Boolean));
  if (v === 'new') go(`/routine/new?folder=${encodeURIComponent(f.id)}`);
  else if (v === 'rename') {
    const name = await promptDialog({ title: 'Rename Folder', value: f.name });
    if (!name) return;
    f.name = name;
    await saveFolder(f);
    refresh();
  } else if (v === 'up' || v === 'down') {
    await swapOrder(S.folders, f, S.folders[v === 'up' ? i - 1 : i + 1], 'folders');
    refresh();
  } else if (v === 'delete') {
    const n = S.routines.filter((r) => r.folderId === f.id).length;
    const ok = await confirmDialog({
      title: `Delete folder “${f.name}”?`,
      message: n ? `The ${plural(n, 'routine')} inside will be moved to “My Routines”.` : 'The folder is empty.',
      okLabel: 'Delete Folder', danger: true,
    });
    if (!ok) return;
    await deleteFolder(f.id);
    refresh();
  }
}

/* ---------------- routine editor ---------------- */

export function renderRoutineEditor(view, params) {
  const id = params.parts[1];
  const isNew = id === 'new';
  const orig = isNew ? null : S.routines.find((r) => r.id === id);
  if (!isNew && !orig) { go('/routines', { replace: true }); return undefined; }
  const draft = orig ? clone(orig) : { name: '', notes: '', folderId: params.query.get('folder') || null, exercises: [] };
  let dirty = false;

  view.innerHTML = `
    ${topbar(isNew ? 'New Routine' : 'Edit Routine', '<button class="text-btn strong re-save">Save</button>', 'Cancel')}
    <div class="page">
      <input class="title-input re-name" type="text" value="${esc(draft.name)}" placeholder="Routine title" autocomplete="off" autocapitalize="words">
      <div class="form">
        <label class="field"><span>Folder</span>
          <select class="select re-folder">
            <option value="">My Routines (no folder)</option>
            ${S.folders.map((f) => `<option value="${esc(f.id)}" ${f.id === draft.folderId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}
          </select></label>
        <label class="field"><span>Notes</span><textarea class="input re-notes" rows="1" placeholder="Optional">${esc(draft.notes || '')}</textarea></label>
      </div>
      <p class="hint">Enter target weights and reps. When you start the routine they appear as grey hints – tap ✓ to use them.</p>
      <p class="hint">Hold an exercise name to move it. Swipe a set to the left to delete it.</p>
      <div class="re-time"></div>
      <div class="re-exercises"></div>
      <button class="btn btn-primary btn-block re-add">${icon('plus')} Add Exercise</button>
    </div>`;

  const drawTime = () => { view.querySelector('.re-time').innerHTML = estimateHtml(draft, true); };
  drawTime();
  const ed = createEditor(view.querySelector('.re-exercises'), draft, {
    mode: 'routine',
    onChange: () => { dirty = true; drawTime(); },
    emptyHtml: `<div class="empty small">${icon('exercises', 'empty-ic')}<p>Add exercises to this routine.</p></div>`,
  });
  ed.render();
  const notes = view.querySelector('.re-notes');
  autoGrow(notes);
  view.querySelector('.re-name').addEventListener('input', (e) => { draft.name = e.target.value; dirty = true; });
  view.querySelector('.re-folder').addEventListener('change', (e) => { draft.folderId = e.target.value || null; dirty = true; });
  notes.addEventListener('input', () => { draft.notes = notes.value; autoGrow(notes); dirty = true; });
  view.querySelector('.re-add').addEventListener('click', async () => {
    const ids = await pickExercises();
    if (ids) ed.addExercises(ids);
  });
  setGuard(async () => !dirty || confirmDialog({ title: 'Discard changes?', message: 'Your changes to this routine will be lost.', okLabel: 'Discard', danger: true }));
  view.querySelector('.topbar-left').addEventListener('click', () => back('/routines'));
  view.querySelector('.re-save').addEventListener('click', async () => {
    draft.name = draft.name.trim();
    if (!draft.name) { toast('Please give the routine a title.', { type: 'error' }); view.querySelector('.re-name').focus(); return; }
    if (orig && draft.folderId !== orig.folderId) draft.order = null;
    // Sets left empty show the values of the set above as grey hints: save them as real targets.
    for (const ex of draft.exercises) {
      for (let i = 1; i < ex.sets.length; i++) {
        for (const f of ['weight', 'reps', 'duration', 'distance']) {
          if (ex.sets[i][f] == null && ex.sets[i - 1][f] != null) ex.sets[i][f] = ex.sets[i - 1][f];
        }
      }
    }
    await saveRoutine(draft);
    dirty = false;
    setGuard(null);
    toast('Routine saved', { type: 'success' });
    back('/routines');
  });
  return () => ed.destroy();
}
