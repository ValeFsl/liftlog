// Statistics tab: weekly goal & streak, calendar, muscle groups per week, weekly charts,
// personal records overview, body measurements.

import { S, saveSettings, saveBody, deleteBody, getExercise } from './store.js';
import { BODY_FIELDS, PR_METRICS, PR_LABELS } from './constants.js';
import {
  thisWeekCount, streakWeeks, trainingDays, muscleStats, weeklySeries, workoutStats,
  exerciseUsage, exerciseRecords, fmtMetric,
} from './calc.js';
import { renderChart, segmented, RANGES, filterRange } from './charts.js';
import { topbar, bindBack } from './workout.js';
import { go, refresh } from './nav.js';
import { icon, ICONS, actionSheet, openModal, confirmDialog, toast } from './ui.js';
import {
  esc, fmtNum, fmtDate, fmtDateShort, weekStart, addDays, dayKey, dayKeyToMs, parseNum, numToInput, plural,
} from './util.js';

const st = {
  calMonth: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); })(),
  musWeek: weekStart(Date.now()),
  weekly: 'workouts',
};

function calendarHtml() {
  const first = new Date(st.calMonth);
  const year = first.getFullYear();
  const month = first.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const tdays = trainingDays();
  const today = dayKey(Date.now());
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span></span>';
  let count = 0;
  for (let d = 1; d <= days; d++) {
    const k = dayKey(new Date(year, month, d).getTime());
    const n = tdays.get(k) || 0;
    if (n) count++;
    cells += `<button class="cal-day ${n ? 'on' : ''} ${k === today ? 'today' : ''}" data-day="${k}" ${n ? '' : 'disabled'}>${d}</button>`;
  }
  const title = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return `
    <div class="cal-head">
      <button class="icon-btn cal-prev" aria-label="Previous month">${ICONS.back}</button>
      <div><b>${esc(title)}</b><small class="muted">${plural(count, 'training day')}</small></div>
      <button class="icon-btn cal-next" aria-label="Next month">${ICONS.right}</button>
    </div>
    <div class="cal-grid">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="cal-dow">${d}</span>`).join('')}${cells}</div>`;
}

function musclesHtml() {
  const rows = muscleStats(st.musWeek);
  const max = Math.max(1, ...rows.map((r) => r.sets));
  const isThis = st.musWeek === weekStart(Date.now());
  const end = addDays(st.musWeek, 6);
  return `
    <div class="cal-head">
      <button class="icon-btn mus-prev" aria-label="Previous week">${ICONS.back}</button>
      <div><b>${isThis ? 'This week' : `${esc(fmtDateShort(st.musWeek))} – ${esc(fmtDateShort(end))}`}</b><small class="muted">Working sets by primary muscle</small></div>
      <button class="icon-btn mus-next" aria-label="Next week" ${isThis ? 'disabled' : ''}>${ICONS.right}</button>
    </div>
    ${rows.length ? `
      <div class="mus-table">
        <div class="mus-row head"><span>Muscle</span><span>Sets</span><span>Volume</span></div>
        ${rows.map((r) => `
          <div class="mus-row">
            <span class="mus-name">${esc(r.muscle)}<i style="width:${Math.round((r.sets / max) * 100)}%"></i></span>
            <span>${r.sets}</span><span>${r.volume ? `${fmtNum(r.volume, 0)} kg` : '–'}</span>
          </div>`).join('')}
      </div>` : '<p class="muted small center">No workouts in this week.</p>'}`;
}

export function renderStats(view) {
  const goal = S.settings.weeklyGoal;
  const usage = exerciseUsage();
  const top = [...usage.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const latestWeight = S.body.find((b) => b.weight != null);

  view.innerHTML = `
    <header class="largebar"><h1>Statistics</h1></header>
    <div class="page">
      <div class="stat-grid">
        <button class="stat goal-btn"><small>This week</small><b>${thisWeekCount()} / ${goal}</b><span class="muted small">Goal: ${goal}× per week ✎</span></button>
        <div class="stat"><small>Streak</small><b>${icon('flame')} ${streakWeeks(goal)}</b><span class="muted small">weeks with goal reached</span></div>
        <div class="stat"><small>Workouts</small><b>${S.workouts.length}</b><span class="muted small">total</span></div>
        <div class="stat"><small>Total volume</small><b>${fmtNum(S.workouts.reduce((a, w) => a + workoutStats(w).volume, 0) / 1000, 1)} t</b><span class="muted small">all time</span></div>
      </div>

      <div class="section-title">${icon('calendar')} Training Calendar</div>
      <div class="card cal-card">${calendarHtml()}</div>

      <div class="section-title">Last 12 Weeks</div>
      <div class="card chart-card">
        ${segmented('weekly', [['workouts', 'Workouts'], ['sets', 'Sets'], ['volume', 'Volume']], st.weekly)}
        <div class="chart-box weekly-chart"></div>
      </div>

      <div class="section-title">Muscle Groups</div>
      <div class="card mus-card">${musclesHtml()}</div>

      <div class="section-title">${icon('trophy', 'gold')} Personal Records</div>
      ${top.length ? `<div class="card list-card">${top.map(([id]) => {
        const ex = getExercise(id);
        const rec = exerciseRecords(id);
        const m = (PR_METRICS[ex.type] || [])[0];
        const best = m && rec[m];
        return `<button class="list-row" data-ex="${esc(id)}"><span><b>${esc(ex.name)}</b><small class="muted">${best ? `${esc(PR_LABELS[m])}: ${esc(fmtMetric(m, best.value))}` : ''}</small></span>${icon('right', 'chev')}</button>`;
      }).join('')}</div>
      <button class="btn btn-secondary btn-block all-ex">All exercises & charts</button>`
        : '<p class="muted small">Records appear after your first workouts. Each exercise has its own page with charts.</p>'}

      <div class="section-title">Body</div>
      <button class="card body-link">
        <span>${icon('weight')}</span>
        <span class="grow"><b>Body Measurements</b><small class="muted">${latestWeight ? `Body weight ${fmtNum(latestWeight.weight)} kg · ${esc(fmtDate(dayKeyToMs(latestWeight.date)))}` : 'Track body weight, waist, chest, arms…'}</small></span>
        ${icon('right', 'chev')}
      </button>
    </div>`;

  const drawWeekly = () => {
    const fns = {
      workouts: (ws) => ws.length,
      sets: (ws) => ws.reduce((a, w) => a + workoutStats(w).sets, 0),
      volume: (ws) => ws.reduce((a, w) => a + workoutStats(w).volume, 0),
    };
    const pts = weeklySeries(12, fns[st.weekly]);
    renderChart(view.querySelector('.weekly-chart'), pts, {
      kind: 'bar',
      format: (v) => fmtNum(v, 0),
      tipFormat: (v) => (st.weekly === 'volume' ? `${fmtNum(v, 0)} kg` : plural(Math.round(v), st.weekly === 'sets' ? 'set' : 'workout')),
      xFormat: (x) => fmtDateShort(x),
      tipDate: (x) => `week of ${fmtDateShort(x)}`,
    });
  };
  drawWeekly();

  const page = view.querySelector('.page');
  page.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('.cal-prev') || t.closest('.cal-next')) {
      const d = new Date(st.calMonth);
      d.setMonth(d.getMonth() + (t.closest('.cal-prev') ? -1 : 1));
      st.calMonth = d.getTime();
      view.querySelector('.cal-card').innerHTML = calendarHtml();
      return;
    }
    if (t.closest('.mus-prev') || t.closest('.mus-next')) {
      st.musWeek = weekStart(addDays(st.musWeek, t.closest('.mus-prev') ? -3 : 10));
      view.querySelector('.mus-card').innerHTML = musclesHtml();
      return;
    }
    const day = t.closest('.cal-day.on');
    if (day) {
      const ws = S.workouts.filter((w) => dayKey(w.startedAt) === day.dataset.day);
      if (ws.length === 1) go(`/workout/${ws[0].id}`);
      else {
        const v = await actionSheet(fmtDate(dayKeyToMs(day.dataset.day)), ws.map((w) => ({ label: w.name, value: w.id })));
        if (v) go(`/workout/${v}`);
      }
      return;
    }
    const seg = t.closest('.segmented button');
    if (seg) {
      st.weekly = seg.dataset.v;
      seg.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === seg));
      drawWeekly();
      return;
    }
    if (t.closest('.goal-btn')) {
      const v = await actionSheet('Weekly Goal', [1, 2, 3, 4, 5, 6, 7].map((n) => ({ label: `${plural(n, 'workout')} per week`, value: String(n), selected: n === S.settings.weeklyGoal })));
      if (v) { await saveSettings({ weeklyGoal: Number(v) }); refresh(); }
      return;
    }
    const row = t.closest('.list-row');
    if (row) { go(`/exercise/${encodeURIComponent(row.dataset.ex)}`); return; }
    if (t.closest('.all-ex')) { go('/exercises'); return; }
    if (t.closest('.body-link')) go('/body');
  });
}

/* ---------------- body measurements ---------------- */

const bodyState = { metric: 'weight', range: '3m' };

export function renderBody(view) {
  const latest = {};
  for (const f of BODY_FIELDS) {
    const e = S.body.find((b) => b[f.key] != null);
    if (e) latest[f.key] = { value: e[f.key], date: e.date };
  }
  const field = BODY_FIELDS.find((f) => f.key === bodyState.metric);
  view.innerHTML = `
    ${topbar('Body Measurements', `<button class="text-btn strong body-add">${icon('plus')} Add</button>`)}
    <div class="page">
      <div class="stat-grid">
        ${BODY_FIELDS.map((f) => `<div class="stat"><small>${esc(f.label)}</small><b>${latest[f.key] ? `${fmtNum(latest[f.key].value)} ${f.unit}` : '–'}</b>${latest[f.key] ? `<span class="muted small">${esc(fmtDate(dayKeyToMs(latest[f.key].date), { day: 'numeric', month: 'short' }))}</span>` : ''}</div>`).join('')}
      </div>
      <div class="section-title">Progress</div>
      <div class="card chart-card">
        <div class="seg-scroll">${segmented('metric', BODY_FIELDS.map((f) => [f.key, f.label]), bodyState.metric)}</div>
        <div class="chart-box body-chart"></div>
        ${segmented('range', RANGES, bodyState.range)}
      </div>
      <div class="section-title">Entries</div>
      ${S.body.length ? `<div class="card list-card">${S.body.map((b) => `
        <button class="list-row" data-id="${esc(b.id)}">
          <span><b>${esc(fmtDate(dayKeyToMs(b.date)))}</b><small class="muted">${esc(BODY_FIELDS.filter((f) => b[f.key] != null).map((f) => `${f.label} ${fmtNum(b[f.key])} ${f.unit}`).join(' · '))}</small></span>
          ${icon('right', 'chev')}
        </button>`).join('')}</div>`
        : `<div class="empty small">${icon('weight', 'empty-ic')}<p>No entries yet. Tap “Add” to log your body weight and measurements. Every field is optional.</p></div>`}
    </div>`;
  bindBack(view, '/stats');

  const draw = () => {
    const pts = S.body.filter((b) => b[bodyState.metric] != null)
      .map((b) => ({ x: dayKeyToMs(b.date), y: b[bodyState.metric] }))
      .sort((a, b) => a.x - b.x);
    const f = BODY_FIELDS.find((x) => x.key === bodyState.metric);
    renderChart(view.querySelector('.body-chart'), filterRange(pts, bodyState.range), {
      format: (v) => fmtNum(v, 1),
      tipFormat: (v) => `${fmtNum(v)} ${f.unit}`,
      empty: pts.length ? 'No entries in this period.' : `No ${f.label.toLowerCase()} entries yet.`,
    });
  };
  draw();
  void field;

  view.querySelector('.body-add').addEventListener('click', () => openBodyForm());
  view.querySelector('.page').addEventListener('click', (e) => {
    const seg = e.target.closest('.segmented button');
    if (seg) {
      bodyState[seg.parentElement.dataset.seg] = seg.dataset.v;
      seg.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === seg));
      draw();
      return;
    }
    const row = e.target.closest('.list-row');
    if (row) openBodyForm(S.body.find((b) => b.id === row.dataset.id));
  });
}

function openBodyForm(existing = null) {
  const entry = existing ? { ...existing } : { date: dayKey(Date.now()) };
  const m = openModal({
    title: existing ? 'Edit Entry' : 'New Entry',
    rightLabel: 'Save',
    onRight: async (close) => {
      const date = m.body.querySelector('.b-date').value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Please choose a date.', { type: 'error' }); return; }
      entry.date = date;
      let any = false;
      for (const f of BODY_FIELDS) {
        const v = parseNum(m.body.querySelector(`[data-k="${f.key}"]`).value);
        entry[f.key] = v != null && v > 0 ? v : null;
        if (entry[f.key] != null) any = true;
      }
      if (!any) { toast('Enter at least one value.', { type: 'error' }); return; }
      await saveBody(entry);
      close();
      refresh();
    },
  });
  m.body.innerHTML = `
    <div class="form">
      <label class="field"><span>Date</span><input class="input b-date" type="date" value="${esc(entry.date)}"></label>
      ${BODY_FIELDS.map((f) => `
        <label class="field"><span>${esc(f.label)} (${f.unit})</span>
          <input class="input" data-k="${f.key}" type="text" inputmode="decimal" autocomplete="off" value="${esc(numToInput(entry[f.key]))}" placeholder="optional"></label>`).join('')}
      <p class="hint">Tip: measure at the same time of day, e.g. in the morning before breakfast.</p>
      ${existing ? '<button class="btn btn-danger-soft btn-block b-delete">Delete Entry</button>' : ''}
    </div>`;
  m.body.querySelector('.b-delete')?.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Delete this entry?', okLabel: 'Delete', danger: true });
    if (!ok) return;
    await deleteBody(existing.id);
    m.close();
    refresh();
  });
}
