// App entry point: loads data, sets up tabs, routes, live workout and the service worker.

import { loadAll } from './store.js';
import { initNav, goTab } from './nav.js';
import { initActive, renderWorkoutDetail, renderWorkoutEdit } from './workout.js';
import { renderHome } from './screens-home.js';
import { renderRoutines, renderRoutineEditor } from './screens-routines.js';
import { renderExercises, renderExerciseDetail } from './screens-exercises.js';
import { renderStats, renderBody } from './screens-stats.js';
import { renderSettings } from './screens-settings.js';
import { registerSW, requestPersistence } from './pwa.js';
import { unlockAudio } from './timer.js';
import { ICONS } from './ui.js';
import { esc } from './util.js';

const TABS = [
  ['home', 'Home', '/home'],
  ['routines', 'Routines', '/routines'],
  ['exercises', 'Exercises', '/exercises'],
  ['stats', 'Stats', '/stats'],
  ['settings', 'Settings', '/settings'],
];

const ROUTES = {
  home: { tab: 'home', render: renderHome },
  workout: { tab: 'home', render: (v, p) => (p.parts[2] === 'edit' ? renderWorkoutEdit(v, p) : renderWorkoutDetail(v, p)) },
  routines: { tab: 'routines', render: renderRoutines },
  routine: { tab: 'routines', render: renderRoutineEditor },
  exercises: { tab: 'exercises', render: renderExercises },
  exercise: { tab: 'exercises', render: renderExerciseDetail },
  stats: { tab: 'stats', render: renderStats },
  body: { tab: 'stats', render: renderBody },
  settings: { tab: 'settings', render: renderSettings },
};

let cleanup = null;

function renderRoute(route, { keepScroll = false } = {}) {
  const view = document.getElementById('view');
  const scroll = view.scrollTop;
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  const r = ROUTES[route.parts[0]] || ROUTES.home;
  try {
    const res = r.render(view, route);
    cleanup = typeof res === 'function' ? res : null;
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="page"><div class="card banner warn"><div><b>Something went wrong</b><p>${esc(err.message)}</p><button class="btn btn-secondary btn-sm" onclick="location.hash='#/home';location.reload()">Reload</button></div></div></div>`;
  }
  view.scrollTop = keepScroll ? scroll : 0;
  document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === r.tab));
}

function renderTabbar() {
  const nav = document.getElementById('tabbar');
  nav.innerHTML = TABS.map(([key, label]) => `<button data-tab="${key}"><span class="ic">${ICONS[key]}</span><span>${label}</span></button>`).join('');
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const tab = TABS.find((t) => t[0] === b.dataset.tab);
    goTab(tab[2]);
  });
}

async function boot() {
  try {
    await loadAll();
  } catch (err) {
    console.error(err);
    document.getElementById('view').innerHTML = `
      <div class="page"><div class="card banner warn"><div>
        <b>Could not open the database</b>
        <p>${esc(err.message || String(err))}</p>
        <p>Your data is not deleted. Close the app completely and open it again. If you use Private Browsing in Safari, switch it off.</p>
        <button class="btn btn-primary btn-sm" onclick="location.reload()">Try Again</button>
      </div></div></div>`;
    return;
  }
  renderTabbar();
  initNav(renderRoute);
  initActive();
  registerSW();
  requestPersistence();
  // iOS only allows sound after a tap; prepare audio on every tap (cheap after the first one).
  document.addEventListener('touchend', unlockAudio, { passive: true });
  document.addEventListener('click', unlockAudio, { passive: true });
}

boot();
