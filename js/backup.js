// Backup export (Share sheet → "Save to Files" on iPhone, download elsewhere) and import.

import { S, exportBundle, importBundle, saveMeta, DATA_VERSION, migrateBundle } from './store.js';
import { dayKey, fmtDate, fmtDateTime, plural, esc } from './util.js';
import { openSheet, alertDialog, confirmDialog, toast, icon } from './ui.js';
import { resetActiveUI } from './workout.js';
import { refresh } from './nav.js';

const DAY = 86400000;

export function backupDue() {
  if (!S.workouts.length && !S.routines.some((r) => !r.name.includes('(Sample)'))) return false;
  const last = S.meta?.lastBackupAt;
  return !last || Date.now() - last > 7 * DAY;
}

export function backupAgeText() {
  const last = S.meta?.lastBackupAt;
  if (!last) return 'Never';
  const days = Math.floor((Date.now() - last) / DAY);
  const ago = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  return `${fmtDate(last)} (${ago})`;
}

function countsOf(bundle) {
  return {
    workouts: bundle.workouts.length,
    routines: bundle.routines.length,
    exercises: bundle.exercises.filter((e) => !e.deleted).length,
    body: bundle.body.length,
  };
}

function countsHtml(c) {
  return `<div class="stat-grid">
    <div class="stat"><small>Workouts</small><b>${c.workouts}</b></div>
    <div class="stat"><small>Routines</small><b>${c.routines}</b></div>
    <div class="stat"><small>Custom exercises</small><b>${c.exercises}</b></div>
    <div class="stat"><small>Body entries</small><b>${c.body}</b></div>
  </div>`;
}

function buildBackup() {
  const bundle = exportBundle();
  const payload = { app: 'LiftLog', kind: 'backup', dataVersion: DATA_VERSION, exportedAt: new Date().toISOString(), data: bundle };
  const json = JSON.stringify(payload);
  const name = `liftlog-backup-${dayKey(Date.now())}.json`;
  return { json, name, file: new File([json], name, { type: 'application/json' }), counts: countsOf(bundle) };
}

function download(b) {
  const url = URL.createObjectURL(new Blob([b.json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = b.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}

const canShareFile = (file) => {
  try { return !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch { return false; }
};

// Step 1: build the file (instant, data is in memory). Step 2: the user taps "Save" → Share sheet.
export function exportFlow() {
  const b = buildBackup();
  const kb = Math.max(1, Math.round(b.json.length / 1024));
  const share = canShareFile(b.file);
  const sh = openSheet({
    title: 'Backup ready',
    html: `
      ${countsHtml(b.counts)}
      <p class="sheet-msg">File: <b>${esc(b.name)}</b> (${kb} KB)</p>
      ${share ? `<p class="sheet-msg">Tap the button, then choose <b>“Save to Files”</b> and pick iCloud Drive (or send it to yourself).</p>` : ''}
      <div class="dialog-buttons">
        ${share ? `<button class="btn btn-primary btn-block bk-share">${icon('cloud')} Save to Files / Share</button>` : ''}
        <button class="btn ${share ? 'btn-secondary' : 'btn-primary'} btn-block bk-download">Download File</button>
        <button class="btn btn-secondary btn-block bk-cancel">Cancel</button>
      </div>`,
  });
  const done = async (how) => {
    await saveMeta({ lastBackupAt: Date.now() });
    sh.close();
    toast(how === 'download' ? 'Backup downloaded' : 'Backup saved', { type: 'success' });
    refresh();
  };
  sh.body.querySelector('.bk-share')?.addEventListener('click', async () => {
    try {
      await navigator.share({ files: [b.file] });
      await done('share');
    } catch (err) {
      if (err && err.name === 'AbortError') return; // user closed the share sheet
      download(b);
      await done('download');
    }
  });
  sh.body.querySelector('.bk-download').addEventListener('click', async () => { download(b); await done('download'); });
  sh.body.querySelector('.bk-cancel').addEventListener('click', () => sh.close());
}

export function parseBackup(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error('This file is not valid JSON. Please choose a LiftLog backup file (.json).'); }
  if (!obj || obj.app !== 'LiftLog' || typeof obj.data !== 'object' || !obj.data) throw new Error('This file is not a LiftLog backup.');
  const version = Number(obj.dataVersion) || 1;
  if (version > DATA_VERSION) throw new Error('This backup was made with a newer version of LiftLog. Please update the app first, then import again.');
  const d = obj.data;
  const arr = (x) => (Array.isArray(x) ? x : []);
  let bundle = {
    kv: { settings: d.kv?.settings || {}, meta: d.kv?.meta || {}, exPrefs: d.kv?.exPrefs || {}, active: d.kv?.active || null },
    exercises: arr(d.exercises), workouts: arr(d.workouts), routines: arr(d.routines), folders: arr(d.folders), body: arr(d.body),
  };
  const bad = (what) => { throw new Error(`The backup contains a damaged ${what} entry and cannot be restored.`); };
  for (const w of bundle.workouts) if (!w || typeof w.id !== 'string' || !Array.isArray(w.exercises) || !Number.isFinite(w.startedAt)) bad('workout');
  for (const r of bundle.routines) if (!r || typeof r.id !== 'string' || !Array.isArray(r.exercises)) bad('routine');
  for (const e of bundle.exercises) if (!e || typeof e.id !== 'string' || typeof e.name !== 'string') bad('exercise');
  for (const f of bundle.folders) if (!f || typeof f.id !== 'string') bad('folder');
  for (const b of bundle.body) if (!b || typeof b.id !== 'string' || typeof b.date !== 'string') bad('body measurement');
  bundle = migrateBundle(bundle, version);
  return { bundle, exportedAt: obj.exportedAt, counts: countsOf(bundle) };
}

export function importFlow() {
  const input = document.createElement('input');
  input.type = 'file'; // no "accept" filter: iOS sometimes greys out .json files otherwise
  input.style.display = 'none';
  document.body.appendChild(input);
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.remove();
    if (!file) return;
    let parsed;
    try {
      parsed = parseBackup(await file.text());
    } catch (err) {
      await alertDialog({ title: 'Cannot import this file', message: err.message });
      return;
    }
    const cur = { workouts: S.workouts.length, routines: S.routines.length };
    const sh = openSheet({
      title: 'Restore backup?',
      html: `
        <p class="sheet-msg">Backup from <b>${parsed.exportedAt ? esc(fmtDateTime(Date.parse(parsed.exportedAt))) : 'unknown date'}</b> contains:</p>
        ${countsHtml(parsed.counts)}
        <p class="sheet-msg warn">Restoring replaces <b>all</b> data on this device (currently ${plural(cur.workouts, 'workout')} and ${plural(cur.routines, 'routine')}${S.active ? ', plus the workout in progress' : ''}).</p>
        <div class="dialog-buttons">
          <button class="btn btn-danger btn-block bk-restore">Replace & Restore</button>
          <button class="btn btn-secondary btn-block bk-cancel">Cancel</button>
        </div>`,
    });
    sh.body.querySelector('.bk-cancel').addEventListener('click', () => sh.close());
    sh.body.querySelector('.bk-restore').addEventListener('click', async () => {
      try {
        await importBundle(parsed.bundle);
      } catch (err) {
        sh.close();
        await alertDialog({ title: 'Restore failed', message: `Nothing was changed. (${err.message || err})` });
        return;
      }
      sh.close();
      resetActiveUI();
      refresh();
      toast('Backup restored', { type: 'success' });
    });
  }, { once: true });
  input.click();
}

export async function confirmDeleteAll(deleteEverything) {
  const ok = await confirmDialog({ title: 'Delete all data?', message: 'All workouts, routines, custom exercises, measurements and settings on this device will be deleted. Make a backup first!', okLabel: 'Continue', danger: true });
  if (!ok) return false;
  const ok2 = await confirmDialog({ title: 'Are you really sure?', message: 'This cannot be undone.', okLabel: 'Delete Everything', danger: true });
  if (!ok2) return false;
  await deleteEverything();
  resetActiveUI();
  return true;
}
