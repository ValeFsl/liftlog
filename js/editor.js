// The exercise/set editor used by
//   - the live workout   (mode 'active':  checkboxes, previous values, RPE, rest timer)
//   - editing a past workout (mode 'edit': no checkboxes, every set counts)
//   - the routine editor (mode 'routine': target weight/reps, no checkboxes/RPE)
// It edits `model.exercises` in place and calls opts.onChange(kind) after every change.

import { avatar, hasArt } from './art.js';
import { getExercise, getRestFor, setExPref } from './store.js';
import { TYPES, REQUIRED, SET_TYPES, SUPERSET_COLORS, REST_OPTIONS, RPE_VALUES, FIELD_LABELS, PR_LABELS } from './constants.js';
import { esc, uid, parseNum, numToInput, fmtClock, fmtRest, fmtNum } from './util.js';
import { previousSets, prFlags, lastNote } from './calc.js';
import { actionSheet, openSheet, confirmDialog, toast, icon, ICONS, autoGrow, shake, showUndo, hideUndo } from './ui.js';
import { pickExercises } from './picker.js';
import { openExercisePage } from './screens-exercises.js';
import { holdToSort, swipeToDelete } from './gestures.js';

export function newSet(type = 'normal') {
  return { uid: uid('s_'), type, weight: null, reps: null, duration: null, distance: null, rpe: null, done: false };
}

export function newWorkoutExercise(exerciseId, mode = 'active', history = {}) {
  const ex = { uid: uid('e_'), exerciseId, notes: '', restSec: getRestFor(exerciseId), supersetId: null, sets: [] };
  if (mode === 'routine') {
    ex.sets = [newSet(), newSet(), newSet()];
  } else if (mode === 'active') {
    const prev = previousSets(exerciseId, history);
    ex.sets = prev.length ? prev.map((p) => newSet(p.type)) : [newSet()];
  } else {
    const s = newSet();
    s.done = true;
    ex.sets = [s];
  }
  return ex;
}

function prevText(p, type) {
  if (!p) return '–';
  switch (type) {
    case 'weight_reps': return `${fmtNum(p.weight)} × ${p.reps ?? 0}`;
    case 'weighted_bodyweight': return `+${fmtNum(p.weight || 0)} × ${p.reps ?? 0}`;
    case 'assisted_bodyweight': return `−${fmtNum(p.weight || 0)} × ${p.reps ?? 0}`;
    case 'reps_only': return `${p.reps ?? 0} reps`;
    case 'duration': return fmtClock(p.duration);
    case 'distance_duration': return `${fmtNum(p.distance)}km ${fmtClock(p.duration)}`;
    default: return '–';
  }
}

function setLabels(sets) {
  let n = 0;
  return sets.map((s) => (s.type === 'normal' ? String(++n) : SET_TYPES[s.type]?.short || '?'));
}

const fmtField = (f, v) => (v == null ? '' : f === 'duration' ? fmtClock(v) : numToInput(v));

export function createEditor(container, model, opts) {
  const mode = opts.mode;
  const showCheck = mode === 'active';
  const showPrev = mode !== 'routine';
  const showRpe = mode !== 'routine';
  const hist = { before: opts.before ?? Infinity, excludeId: opts.excludeId ?? null };
  const prevCache = new Map();
  const bestCache = new Map();
  const changed = (kind) => opts.onChange?.(kind);

  const prevOf = (exerciseId) => {
    if (!showPrev) return [];
    if (!prevCache.has(exerciseId)) prevCache.set(exerciseId, previousSets(exerciseId, hist));
    return prevCache.get(exerciseId);
  };

  function supersets() {
    const map = new Map();
    for (const ex of model.exercises) {
      if (ex.supersetId && !map.has(ex.supersetId)) {
        const i = map.size;
        map.set(ex.supersetId, { letter: String.fromCharCode(65 + (i % 26)), color: SUPERSET_COLORS[i % SUPERSET_COLORS.length] });
      }
    }
    return map;
  }

  function cols(type) {
    const c = ['38px'];
    if (showPrev) c.push('minmax(0,1fr)');
    for (const f of TYPES[type].fields) c.push(showPrev ? (f === 'reps' ? '54px' : '64px') : 'minmax(0,1fr)');
    if (showRpe) c.push('42px');
    if (showCheck) c.push('44px');
    return c.join(' ');
  }

  // Grey hint value inside an empty input: routine target → last time → set above.
  function placeholder(ex, idx, f) {
    const s = ex.sets[idx];
    if (s.target && s.target[f] != null) return s.target[f];
    const prev = prevOf(ex.exerciseId)[idx];
    if (prev && prev[f] != null) return prev[f];
    if (idx > 0) {
      const above = ex.sets[idx - 1];
      return above[f] != null ? above[f] : placeholder(ex, idx - 1, f);
    }
    return null;
  }

  function rowHtml(ex, s, i, label, type, flags) {
    const fields = TYPES[type].fields;
    const prev = prevOf(ex.exerciseId)[i];
    const isDone = showCheck && s.done;
    let h = `<div class="set-row t-${s.type} ${isDone ? 'done' : ''}" data-set="${s.uid}" style="grid-template-columns:${cols(type)}">`;
    h += `<button class="set-num" data-act="set-menu" aria-label="Set type">${esc(label)}</button>`;
    if (showPrev) h += `<button class="set-prev" data-act="prev" ${prev ? '' : 'disabled'}>${esc(prevText(prev, type))}</button>`;
    for (const f of fields) {
      const ph = placeholder(ex, i, f);
      const phText = ph != null ? fmtField(f, ph) : (f === 'duration' ? '0:00' : '–');
      const im = f === 'reps' || f === 'duration' ? 'numeric' : 'decimal';
      h += `<input class="set-in" data-field="${f}" type="text" inputmode="${im}" autocomplete="off" enterkeyhint="next" value="${esc(fmtField(f, s[f]))}" placeholder="${esc(phText)}" aria-label="${f}">`;
    }
    if (showRpe) h += `<button class="set-rpe ${s.rpe ? 'has' : ''}" data-act="rpe">${s.rpe ? fmtNum(s.rpe, 1) : 'RPE'}</button>`;
    if (showCheck) h += `<button class="set-check" data-act="check" aria-label="Complete set">${ICONS.check}</button>`;
    const pr = s.done ? flags.get(s.uid) : null;
    if (pr) h += `<div class="pr-line">${icon('trophy')}<span>${pr.map((m) => PR_LABELS[m]).join(' · ')}</span></div>`;
    return h + '</div>';
  }

  function cardHtml(ex, ssMap, flags) {
    const info = getExercise(ex.exerciseId);
    const type = info.type;
    const fields = TYPES[type].fields;
    const ss = ex.supersetId ? ssMap.get(ex.supersetId) : null;
    const labels = setLabels(ex.sets);
    const last = mode === 'active' ? lastNote(ex.exerciseId, hist) : '';
    let head = `<div class="set-head" style="grid-template-columns:${cols(type)}"><span>SET</span>`;
    if (showPrev) head += '<span class="left">PREVIOUS</span>';
    for (const f of fields) head += `<span>${f === 'weight' ? TYPES[type].weightLabel : FIELD_LABELS[f]}</span>`;
    if (showRpe) head += '<span>RPE</span>';
    if (showCheck) head += `<span>${icon('check', 'tiny')}</span>`;
    head += '</div>';
    const rest = ex.restSec ?? getRestFor(ex.exerciseId);
    return `
      <section class="ex-card ${ss ? 'in-ss' : ''}" data-ex="${ex.uid}" ${ss ? `style="--ss:${ss.color}"` : ''}>
        <div class="ex-head">
          ${hasArt(info.id) ? avatar(info, 'button', 'type="button" data-act="open" aria-label="Open exercise page"') : ''}
          <button type="button" class="ex-title" data-act="open">
            <span class="ex-name ${info.deleted ? 'muted' : ''}">${esc(info.name)}</span>
            ${ss ? `<span class="ss-tag">Superset ${ss.letter}</span>` : ''}
          </button>
          <button class="icon-btn" data-act="ex-menu" aria-label="Exercise options">${ICONS.more}</button>
        </div>
        ${last && last !== (ex.notes || '').trim() ? `<div class="ex-last">${icon('note')}<span>Last time: ${esc(last)}</span></div>` : ''}
        <textarea class="ex-notes" rows="1" placeholder="${mode === 'routine' ? 'Add routine notes here' : 'Add notes here'}…">${esc(ex.notes || '')}</textarea>
        <button class="ex-rest" data-act="rest">${icon('timer')} Rest Timer: ${esc(fmtRest(rest))}</button>
        <div class="set-table">${head}${ex.sets.map((s, i) => rowHtml(ex, s, i, labels[i], type, flags)).join('')}</div>
        <button class="add-set" data-act="add-set">${icon('plus')} Add Set</button>
      </section>`;
  }

  const flagsNow = () => prFlags(model.exercises, { ...hist, cache: bestCache });

  function render() {
    const ssMap = supersets();
    const flags = flagsNow();
    container.innerHTML = model.exercises.length
      ? model.exercises.map((ex) => cardHtml(ex, ssMap, flags)).join('')
      : (opts.emptyHtml || '');
    container.querySelectorAll('.ex-notes').forEach(autoGrow);
  }

  // Re-render all cards of one exercise (PR flags of later cards may change too).
  function renderExercise(exerciseId) {
    const ssMap = supersets();
    const flags = flagsNow();
    for (const ex of model.exercises.filter((e) => e.exerciseId === exerciseId)) {
      const el = container.querySelector(`.ex-card[data-ex="${ex.uid}"]`);
      if (!el) { render(); return; }
      const tmp = document.createElement('div');
      tmp.innerHTML = cardHtml(ex, ssMap, flags);
      const node = tmp.firstElementChild;
      el.replaceWith(node);
      node.querySelectorAll('.ex-notes').forEach(autoGrow);
    }
  }

  function locate(el) {
    const card = el.closest('.ex-card');
    const ex = card && model.exercises.find((e) => e.uid === card.dataset.ex);
    const row = el.closest('.set-row');
    const s = row && ex ? ex.sets.find((x) => x.uid === row.dataset.set) : null;
    return { ex, s, row, card };
  }

  // Delete a set, with a few seconds to take it back.
  function removeSet(ex, s) {
    const i = ex.sets.indexOf(s);
    if (i < 0) return;
    ex.sets.splice(i, 1);
    changed('structure');
    renderExercise(ex.exerciseId);
    showUndo('Set deleted', () => {
      if (!model.exercises.includes(ex)) return;
      ex.sets.splice(Math.min(i, ex.sets.length), 0, s);
      changed('structure');
      renderExercise(ex.exerciseId);
    });
  }

  const stopSwipe = swipeToDelete(container, '.set-row', (row) => {
    const { ex, s } = locate(row);
    if (s) removeSet(ex, s);
  });

  const stopSort = holdToSort(container, {
    item: '.ex-card',
    handle: '.ex-head',
    ignore: '[data-act="ex-menu"]',
    onDrop(cards, card, top) {
      const order = cards.map((c) => c.dataset.ex);
      const moved = model.exercises.some((ex, i) => ex.uid !== order[i]);
      if (moved) {
        model.exercises.sort((a, b) => order.indexOf(a.uid) - order.indexOf(b.uid));
        changed('structure');
      }
      render();
      // Keep the dropped exercise where the finger left it.
      const el = container.querySelector(`.ex-card[data-ex="${card.dataset.ex}"]`);
      const scroller = container.closest('.aw-scroll, #view');
      if (el && scroller) scroller.scrollTop += el.getBoundingClientRect().top - top;
      el?.classList.add('dropped');
    },
  });

  /* ---------- events ---------- */

  async function onClick(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn || !container.contains(btn)) return;
    const { ex, s, row } = locate(btn);
    if (!ex) return;
    const type = getExercise(ex.exerciseId).type;
    const fields = TYPES[type].fields;
    switch (btn.dataset.act) {
      // Redraw afterwards: a custom exercise can be renamed or changed on its page.
      case 'open': openExercisePage(ex.exerciseId, () => { if (container.isConnected) render(); }); return;
      case 'check': {
        if (!s.done) {
          const i = ex.sets.indexOf(s);
          for (const f of fields) if (s[f] == null) { const ph = placeholder(ex, i, f); if (ph != null) s[f] = ph; }
          const missing = REQUIRED[type].filter((f) => s[f] == null || (f !== 'weight' && s[f] <= 0));
          if (missing.length) {
            renderExercise(ex.exerciseId);
            const r = container.querySelector(`.set-row[data-set="${s.uid}"]`);
            if (r) shake(r);
            toast(`Enter ${missing.map((f) => FIELD_LABELS[f].toLowerCase()).join(' and ')} first.`, { type: 'error' });
            return;
          }
          s.done = true;
          const members = ex.supersetId ? model.exercises.filter((x) => x.supersetId === ex.supersetId) : [ex];
          const restSec = members[members.length - 1] === ex ? (ex.restSec ?? getRestFor(ex.exerciseId)) : 0;
          changed('check');
          renderExercise(ex.exerciseId);
          opts.onSetDone?.(ex, s, restSec);
        } else {
          s.done = false;
          changed('check');
          renderExercise(ex.exerciseId);
        }
        break;
      }
      case 'prev': {
        const p = prevOf(ex.exerciseId)[ex.sets.indexOf(s)];
        if (!p) return;
        for (const f of fields) s[f] = p[f] ?? null;
        changed('value');
        renderExercise(ex.exerciseId);
        break;
      }
      case 'set-menu': {
        const items = Object.entries(SET_TYPES).map(([k, t]) => ({
          label: t.label, value: k, selected: s.type === k, sub: k === 'warmup' ? 'Not counted in records or volume' : '',
        }));
        items.push({ label: 'Delete Set', value: '__delete', danger: true, icon: 'trash' });
        const v = await actionSheet('Set Type', items);
        if (!v) return;
        if (v === '__delete') { removeSet(ex, s); return; }
        s.type = v;
        changed('structure');
        renderExercise(ex.exerciseId);
        break;
      }
      case 'rpe': {
        const v = await pickRpe(s.rpe);
        if (v === undefined) return;
        s.rpe = v;
        changed('value');
        renderExercise(ex.exerciseId);
        break;
      }
      case 'add-set': {
        const last = ex.sets[ex.sets.length - 1];
        const ns = newSet();
        if (mode === 'routine' && last) for (const f of fields) ns[f] = last[f];
        if (mode === 'edit') ns.done = true;
        ex.sets.push(ns);
        changed('structure');
        renderExercise(ex.exerciseId);
        break;
      }
      case 'rest': {
        const cur = ex.restSec ?? getRestFor(ex.exerciseId);
        const v = await actionSheet('Rest Timer', REST_OPTIONS.map((sec) => ({ label: fmtRest(sec), value: String(sec), selected: sec === cur })),
          { message: 'Starts automatically after you check off a set. Saved as the default for this exercise.' });
        if (v == null) return;
        ex.restSec = Number(v);
        await setExPref(ex.exerciseId, { restSec: ex.restSec });
        changed('value');
        renderExercise(ex.exerciseId);
        break;
      }
      case 'ex-menu':
        await exerciseMenu(ex);
        break;
      default:
        break;
    }
    void row;
  }

  async function exerciseMenu(ex) {
    const many = model.exercises.length > 1;
    const items = [
      { label: 'Replace Exercise', value: 'replace', icon: 'swap' },
      ex.supersetId ? { label: 'Remove From Superset', value: 'ss-remove', icon: 'link' }
        : many ? { label: 'Add To Superset', value: 'ss-add', icon: 'link' } : null,
      many ? { label: 'Reorder Exercises', value: 'reorder', icon: 'reorder' } : null,
      { label: 'Remove Exercise', value: 'remove', icon: 'trash', danger: true },
    ].filter(Boolean);
    const v = await actionSheet(getExercise(ex.exerciseId).name, items);
    if (v === 'replace') {
      const ids = await pickExercises({ multi: false, title: 'Replace Exercise' });
      if (!ids) return;
      const oldType = getExercise(ex.exerciseId).type;
      ex.exerciseId = ids[0];
      ex.restSec = getRestFor(ids[0]);
      if (getExercise(ids[0]).type !== oldType) {
        for (const s of ex.sets) Object.assign(s, { weight: null, reps: null, duration: null, distance: null, target: null, done: mode === 'edit' });
      }
      changed('structure');
      render();
    } else if (v === 'ss-add') {
      const others = model.exercises.filter((e) => e !== ex);
      const target = await actionSheet('Superset with…', others.map((o) => ({
        label: getExercise(o.exerciseId).name, value: o.uid, sub: o.supersetId ? 'Already in a superset' : '',
      })));
      if (!target) return;
      const t = model.exercises.find((e) => e.uid === target);
      const gid = t.supersetId || uid('ss_');
      t.supersetId = gid;
      ex.supersetId = gid;
      model.exercises.splice(model.exercises.indexOf(ex), 1);
      const lastIdx = model.exercises.map((e) => e.supersetId).lastIndexOf(gid);
      model.exercises.splice(lastIdx + 1, 0, ex);
      changed('structure');
      render();
    } else if (v === 'ss-remove') {
      const gid = ex.supersetId;
      ex.supersetId = null;
      const restOf = model.exercises.filter((e) => e.supersetId === gid);
      if (restOf.length < 2) restOf.forEach((e) => { e.supersetId = null; });
      changed('structure');
      render();
    } else if (v === 'reorder') {
      openReorder();
    } else if (v === 'remove') {
      if (mode === 'active' && ex.sets.some((s) => s.done)) {
        const ok = await confirmDialog({ title: 'Remove exercise?', message: 'Its completed sets will be removed from this workout.', okLabel: 'Remove', danger: true });
        if (!ok) return;
      }
      const gid = ex.supersetId;
      model.exercises = model.exercises.filter((e) => e !== ex);
      if (gid) {
        const restOf = model.exercises.filter((e) => e.supersetId === gid);
        if (restOf.length < 2) restOf.forEach((e) => { e.supersetId = null; });
      }
      changed('structure');
      render();
    }
  }

  function openReorder() {
    const sh = openSheet({ title: 'Reorder Exercises', html: '<div class="reorder-list"></div><button class="btn btn-primary btn-block reorder-done">Done</button>' });
    const list = sh.body.querySelector('.reorder-list');
    const draw = () => {
      const n = model.exercises.length;
      list.innerHTML = model.exercises.map((e, i) => `
        <div class="reorder-row">
          <span class="reorder-name">${esc(getExercise(e.exerciseId).name)}</span>
          <button class="icon-btn" data-move="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${ICONS.up}</button>
          <button class="icon-btn" data-move="${i}" data-d="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Move down">${ICONS.down}</button>
        </div>`).join('');
    };
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-move]');
      if (!b) return;
      const i = Number(b.dataset.move);
      const j = i + Number(b.dataset.d);
      const arr = model.exercises;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      draw();
      render();
      changed('structure');
    });
    sh.body.querySelector('.reorder-done').addEventListener('click', () => sh.close());
    draw();
  }

  function pickRpe(current) {
    return new Promise((resolve) => {
      const html = `
        <p class="sheet-msg">Rate of Perceived Exertion: 10 = maximum effort, 9 = one more rep possible, 8 = two more reps…</p>
        <div class="rpe-grid">${RPE_VALUES.map((v) => `<button class="rpe-btn ${v === current ? 'on' : ''}" data-v="${v}">${fmtNum(v, 1)}</button>`).join('')}</div>
        <button class="btn btn-secondary btn-block rpe-clear">Clear RPE</button>`;
      let picked;
      const sh = openSheet({ title: 'RPE', html, onClose: () => resolve(picked) });
      sh.body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (b) { picked = Number(b.dataset.v); sh.close(); }
        else if (e.target.closest('.rpe-clear')) { picked = null; sh.close(); }
      });
    });
  }

  function onInput(e) {
    const inp = e.target.closest('.set-in');
    if (inp) {
      const { ex, s } = locate(inp);
      if (!s) return;
      const f = inp.dataset.field;
      if (f === 'duration') {
        const digits = inp.value.replace(/\D/g, '').replace(/^0+/, '').slice(-6);
        if (!digits) { s.duration = null; inp.value = ''; }
        else {
          const n = parseInt(digits, 10);
          const sec = n % 100;
          const min = Math.floor(n / 100);
          s.duration = min * 60 + sec;
          inp.value = `${min}:${String(sec).padStart(2, '0')}`;
        }
      } else if (f === 'reps') {
        const n = parseInt(inp.value.replace(/\D/g, ''), 10);
        s.reps = Number.isFinite(n) ? n : null;
      } else {
        const n = parseNum(inp.value);
        s[f] = n != null && n >= 0 ? n : null;
      }
      changed('value');
      void ex;
      return;
    }
    const ta = e.target.closest('.ex-notes');
    if (ta) {
      const { ex } = locate(ta);
      if (!ex) return;
      ex.notes = ta.value;
      autoGrow(ta);
      changed('notes');
    }
  }

  function onFocusIn(e) {
    const inp = e.target.closest('.set-in');
    if (!inp) return;
    // Select the content so typing replaces it – but only if nothing was typed in the meantime.
    const before = inp.value;
    setTimeout(() => {
      if (document.activeElement !== inp || inp.value !== before) return;
      try { inp.setSelectionRange(0, inp.value.length); } catch { /* ignore */ }
    }, 0);
  }

  // "Next" on the keyboard jumps to the next field.
  function onKeyDown(e) {
    const inp = e.target.closest('.set-in');
    if (!inp || e.key !== 'Enter') return;
    e.preventDefault();
    const all = [...container.querySelectorAll('.set-in')];
    const next = all[all.indexOf(inp) + 1];
    if (next) next.focus(); else inp.blur();
  }

  container.addEventListener('click', onClick);
  container.addEventListener('input', onInput);
  container.addEventListener('focusin', onFocusIn);
  container.addEventListener('keydown', onKeyDown);

  return {
    render,
    addExercises(ids) {
      for (const id of ids) model.exercises.push(newWorkoutExercise(id, mode, hist));
      changed('structure');
      render();
      const cards = container.querySelectorAll('.ex-card');
      const first = cards[cards.length - ids.length];
      if (first) setTimeout(() => first.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    },
    destroy() {
      stopSwipe();
      stopSort();
      hideUndo();
      container.removeEventListener('click', onClick);
      container.removeEventListener('input', onInput);
      container.removeEventListener('focusin', onFocusIn);
      container.removeEventListener('keydown', onKeyDown);
    },
  };
}
