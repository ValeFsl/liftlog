// Settings tab: workout defaults, backup & restore, storage, app info.

import { S, saveSettings, seedSample, deleteEverything } from './store.js';
import { REST_OPTIONS } from './constants.js';
import { exportFlow, importFlow, backupAgeText, confirmDeleteAll } from './backup.js';
import { getAppVersion, checkForUpdate, requestPersistence, persistenceStatus } from './pwa.js';
import { wakeLockSupported, beep, unlockAudio, keepAwake } from './timer.js';
import { isStandalone } from './screens-home.js';
import { refresh, go } from './nav.js';
import { icon, actionSheet, toast } from './ui.js';
import { esc, fmtRest, plural } from './util.js';

function toggle(name, on) {
  return `<label class="switch"><input type="checkbox" data-set="${name}" ${on ? 'checked' : ''}><span></span></label>`;
}

export function renderSettings(view) {
  const s = S.settings;
  view.innerHTML = `
    <header class="largebar"><h1>Settings</h1></header>
    <div class="page">
      <div class="section-title">Workout</div>
      <div class="card list-card">
        <button class="list-row set-rest"><span><b>Default rest timer</b><small class="muted">Used for exercises without their own rest time</small></span><span class="val">${esc(fmtRest(s.restDefault))}</span></button>
        <button class="list-row set-goal"><span><b>Weekly goal</b><small class="muted">Used for the streak</small></span><span class="val">${plural(s.weeklyGoal, 'workout')}</span></button>
        <div class="list-row"><span><b>Rest timer sound</b><small class="muted">Beep when the rest is over (app must be open)</small></span>${toggle('sound', s.sound)}</div>
        <button class="list-row test-sound"><span><b>Test sound</b><small class="muted">If you hear nothing: check the silent switch & volume</small></span>${icon('play')}</button>
        <div class="list-row"><span><b>Keep screen on</b><small class="muted">${wakeLockSupported() ? 'During a workout the display stays on' : 'Not supported on this device / iOS version'}</small></span>${toggle('wakeLock', s.wakeLock)}</div>
      </div>

      <div class="section-title">Backup</div>
      <div class="card">
        <div class="card-title">${icon('cloud')} Why backups matter</div>
        <p class="muted small">LiftLog has no server and no account. All your workouts are stored <b>only on this phone</b>, inside this app. If you delete the app from your Home Screen, clear Safari's website data, or lose or replace your phone, the data is gone – unless you have a backup.</p>
        <p class="muted small">Save a backup file to iCloud Drive (Files app) about once a week. You can restore it any time, also on a new phone.</p>
        <div class="info-list"><div><span>Last backup</span><b>${esc(backupAgeText())}</b></div></div>
        <div class="dialog-buttons">
          <button class="btn btn-primary btn-block bk-export">Export Backup</button>
          <button class="btn btn-secondary btn-block bk-import">Import Backup</button>
        </div>
      </div>

      <div class="section-title">Storage</div>
      <div class="card list-card">
        <div class="list-row"><span><b>Persistent storage</b><small class="muted persist-text">Checking…</small></span><button class="btn btn-secondary btn-sm persist-btn" hidden>Request</button></div>
        <div class="list-row"><span><b>Your data</b><small class="muted">${plural(S.workouts.length, 'workout')} · ${plural(S.routines.length, 'routine')} · ${plural(S.custom.filter((e) => !e.deleted).length, 'custom exercise')}</small></span></div>
      </div>

      <div class="section-title">iPhone notes</div>
      <div class="card">
        <ul class="notes-list">
          <li><b>Rest timer:</b> it keeps counting correctly in the background (it is based on the clock), but iOS does not let web apps play sounds or show notifications while they are closed or the phone is locked. You hear the beep only while LiftLog is open on screen.</li>
          <li><b>Vibration:</b> iPhones do not allow web apps to vibrate.</li>
          <li><b>Installed app vs. Safari:</b> the Home Screen app and a Safari tab store data separately. Always use the Home Screen icon.</li>
          <li><b>Offline:</b> after the first start LiftLog works without internet.</li>
        </ul>
        ${!isStandalone() && !window.LIFTLOG_PREVIEW ? '<p class="hint warn">You are currently not using the installed app. In Safari: Share → “Add to Home Screen”.</p>' : ''}
      </div>

      <div class="section-title">App</div>
      <div class="card list-card">
        <div class="list-row"><span><b>Version</b><small class="muted">LiftLog</small></span><span class="val app-version">…</span></div>
        <button class="list-row check-update"><span><b>Check for updates</b><small class="muted">Updates also install automatically when you open the app</small></span>${icon('right', 'chev')}</button>
        <button class="list-row add-sample"><span><b>Add sample routine</b><small class="muted">“Full Body (Sample)” – for trying things out</small></span>${icon('plus')}</button>
        <button class="list-row danger delete-all"><span><b>Delete all data</b><small class="muted">Removes everything on this device</small></span>${icon('trash')}</button>
      </div>
      <p class="hint center">Exercise pictures by
        <a href="https://github.com/everkinetic/data" target="_blank" rel="noopener">Everkinetic</a>,
        <a href="https://github.com/bryllim/workout-guide" target="_blank" rel="noopener">Bryl Lim (Workout Guide)</a> and
        <a href="https://github.com/InlitX/GymMane" target="_blank" rel="noopener">InlitX (GymMane)</a>, adapted for LiftLog,
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</p>
      <p class="hint center">Made for training without limits. Unlimited routines, exercises and workouts.</p>
    </div>`;

  getAppVersion().then((v) => { const el = view.querySelector('.app-version'); if (el) el.textContent = v || '–'; });
  persistenceStatus().then((p) => {
    const t = view.querySelector('.persist-text');
    const b = view.querySelector('.persist-btn');
    if (!t) return;
    if (p === true) t.textContent = 'Granted – the browser will not delete your data to free up space.';
    else if (p === false) { t.textContent = 'Not granted (yet). Installing the app to the Home Screen helps.'; b.hidden = false; }
    else t.textContent = 'Not supported by this browser.';
  });

  view.querySelector('.set-rest').addEventListener('click', async () => {
    const v = await actionSheet('Default Rest Timer', REST_OPTIONS.map((sec) => ({ label: fmtRest(sec), value: String(sec), selected: sec === s.restDefault })));
    if (v == null) return;
    await saveSettings({ restDefault: Number(v) });
    refresh();
  });
  view.querySelector('.set-goal').addEventListener('click', async () => {
    const v = await actionSheet('Weekly Goal', [1, 2, 3, 4, 5, 6, 7].map((n) => ({ label: `${plural(n, 'workout')} per week`, value: String(n), selected: n === s.weeklyGoal })));
    if (!v) return;
    await saveSettings({ weeklyGoal: Number(v) });
    refresh();
  });
  view.querySelectorAll('[data-set]').forEach((inp) => inp.addEventListener('change', async () => {
    await saveSettings({ [inp.dataset.set]: inp.checked });
    if (inp.dataset.set === 'wakeLock') keepAwake(!!S.active);
    toast('Saved');
  }));
  view.querySelector('.test-sound').addEventListener('click', () => { unlockAudio(); beep(true); });
  view.querySelector('.bk-export').addEventListener('click', exportFlow);
  view.querySelector('.bk-import').addEventListener('click', importFlow);
  view.querySelector('.persist-btn').addEventListener('click', async () => {
    const r = await requestPersistence();
    toast(r ? 'Persistent storage granted' : 'The browser declined. Add the app to your Home Screen and try again.');
    refresh();
  });
  view.querySelector('.check-update').addEventListener('click', async () => {
    toast('Checking for updates…');
    const r = await checkForUpdate();
    if (r === 'none') toast('You have the latest version.', { type: 'success' });
    else if (r === 'offline') toast('No internet connection – try again later.', { type: 'error' });
    else if (r === 'unsupported') toast('Updates are only available in the installed app.');
  });
  view.querySelector('.add-sample').addEventListener('click', async () => {
    await seedSample();
    toast('Sample routine added', { type: 'success' });
    go('/routines');
  });
  view.querySelector('.delete-all').addEventListener('click', async () => {
    if (await confirmDeleteAll(deleteEverything)) { toast('All data deleted'); refresh(); }
  });
}
