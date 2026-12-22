// Home tab: start a workout, weekly goal, hints, backup reminder, workout history.

import { S, saveMeta, getExercise } from './store.js';
import { workoutStats, thisWeekCount, streakWeeks } from './calc.js';
import { startWorkout } from './workout.js';
import { openIntervalTimer } from './interval.js';
import { backupDue, backupAgeText, exportFlow } from './backup.js';
import { go } from './nav.js';
import { icon, ICONS } from './ui.js';
import { esc, fmtDate, fmtDuration, fmtNum, plural } from './util.js';

const PAGE = 20;
let shown = PAGE;

export const isStandalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

function workoutCard(w) {
  const st = workoutStats(w);
  const lines = w.exercises.slice(0, 4).map((ex) => `<div>${ex.sets.length} × ${esc(getExercise(ex.exerciseId).name)}</div>`).join('');
  const more = w.exercises.length > 4 ? `<div class="muted">+${w.exercises.length - 4} more</div>` : '';
  return `
    <button class="card w-card" data-id="${esc(w.id)}">
      <div class="w-card-head"><b>${esc(w.name)}</b><span class="muted small">${esc(fmtDate(w.startedAt))}</span></div>
      <div class="w-card-stats">
        <span>${icon('timer')} ${esc(fmtDuration(st.duration))}</span>
        <span>${icon('weight')} ${fmtNum(st.volume, 0)} kg</span>
        <span>${icon('check')} ${plural(st.sets, 'set')}</span>
      </div>
      <div class="w-card-ex">${lines}${more}</div>
    </button>`;
}

export function renderHome(view) {
  const goal = S.settings.weeklyGoal;
  const week = thisWeekCount();
  const streak = streakWeeks(goal);
  const dots = Array.from({ length: goal }, (_, i) => `<i class="${i < week ? 'on' : ''}"></i>`).join('');
  const list = S.workouts.slice(0, shown);
  const iosSafari = /iPhone|iPad|iPod/.test(navigator.userAgent) && !isStandalone();

  view.innerHTML = `
    <header class="largebar"><h1>LiftLog</h1></header>
    <div class="page">
      ${window.LIFTLOG_PREVIEW ? `<div class="card banner info">${icon('info')}<div><b>Preview mode</b><p>This is a test version inside Claude. Data entered here is test data only and stays in this preview.</p></div></div>` : ''}
      ${iosSafari && !window.LIFTLOG_PREVIEW ? `
        <div class="card banner info">${icon('info')}<div><b>Install LiftLog</b>
          <p>Tap the Share button in Safari, then <b>“Add to Home Screen”</b>. Then always open LiftLog from the Home Screen icon – data in Safari and in the installed app are stored separately.</p></div></div>` : ''}
      <div class="section-title first">Quick Start</div>
      <button class="btn btn-primary btn-block btn-lg start-empty">${icon('plus')} Start Empty Workout</button>
      <button class="btn btn-secondary btn-block go-routines">${icon('routines')} Start From a Routine</button>
      <button class="btn btn-secondary btn-block open-interval">${icon('interval')} Interval Timer</button>
      ${backupDue() ? `
        <div class="card banner warn">${icon('cloud')}<div><b>Time for a backup</b>
          <p>Last backup: ${esc(backupAgeText())}. Your data is stored only on this phone.</p>
          <button class="btn btn-primary btn-sm home-backup">Back Up Now</button></div></div>` : ''}
      ${!S.meta.welcomeDismissed ? `
        <div class="card welcome">
          <div class="card-title">Welcome to LiftLog 👋</div>
          <ol>
            <li>Start an <b>empty workout</b> below, or open <b>Routines</b> – a sample routine is waiting there (delete it any time).</li>
            <li>Enter kg and reps, then tap <b>✓</b> to complete a set. The rest timer starts automatically.</li>
            <li>Tap a set number to change its type – <b>warm-up (W)</b>, <b>drop set (D)</b>, <b>failure (F)</b>. <b>Swipe a set to the left</b> to delete it.</li>
            <li>Tap an exercise name to see its pictures and records. <b>Hold</b> it to move the exercise.</li>
            <li>Everything is saved instantly – even if you close the app mid-workout.</li>
            <li>Your data lives only on this phone: make regular <b>backups</b> in Settings.</li>
          </ol>
          <button class="btn btn-secondary btn-sm welcome-ok">Got it</button>
        </div>` : ''}
      <div class="card week-card">
        <div class="week-main">
          <div><small class="muted">This week</small><b>${week} / ${goal} workouts</b></div>
          <div class="week-streak">${icon('flame')}<b>${streak}</b><small>week streak</small></div>
        </div>
        <div class="week-dots">${dots}</div>
      </div>
      <div class="section-title">History</div>
      ${list.length ? list.map(workoutCard).join('') : `<div class="empty small">${icon('calendar', 'empty-ic')}<p>Your finished workouts will appear here.</p></div>`}
      ${S.workouts.length > shown ? '<button class="btn btn-secondary btn-block show-more">Show more</button>' : ''}
    </div>`;

  view.querySelector('.start-empty').addEventListener('click', () => startWorkout());
  view.querySelector('.go-routines').addEventListener('click', () => go('/routines'));
  view.querySelector('.open-interval').addEventListener('click', openIntervalTimer);
  view.querySelector('.home-backup')?.addEventListener('click', exportFlow);
  view.querySelector('.welcome-ok')?.addEventListener('click', async () => {
    await saveMeta({ welcomeDismissed: true });
    view.querySelector('.welcome')?.remove();
  });
  view.querySelector('.show-more')?.addEventListener('click', () => { shown += PAGE; renderHome(view); });
  view.querySelectorAll('.w-card').forEach((c) => c.addEventListener('click', () => go(`/workout/${c.dataset.id}`)));
  void ICONS;
}
