// Interval timer: work and rest in rounds, with a sound at each change.
// It follows the clock, so it is still right after the app was in the background
// (iOS plays no sounds while the app is closed or the phone is locked).

import { S, saveSettings } from './store.js';
import { intervalSound, keepAwakeForInterval, skipRest, unlockAudio } from './timer.js';
import { openModal, confirmDialog, icon } from './ui.js';
import { esc, fmtClock, plural } from './util.js';

const PREP = 10; // seconds to get ready
const LABELS = { prep: 'Get ready', work: 'Work', rest: 'Rest' };

const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const SECONDS = [...range(5, 120, 5), ...range(135, 300, 15), ...range(360, 600, 60)];
const FIELDS = {
  work: { label: 'Work', values: SECONDS, text: fmtClock },
  rest: { label: 'Rest', values: [0, ...SECONDS], text: (v) => (v ? fmtClock(v) : 'None') },
  rounds: { label: 'Rounds', values: range(1, 50, 1), text: String },
};

// [{ kind, round, start, end }] in seconds from the start. No rest after the last round.
export function buildPhases({ work, rest, rounds }) {
  const out = [];
  let t = 0;
  const add = (kind, round, sec) => { if (sec > 0) { out.push({ kind, round, start: t, end: t + sec }); t += sec; } };
  add('prep', 1, PREP);
  for (let r = 1; r <= rounds; r++) {
    add('work', r, work);
    if (r < rounds) add('rest', r, rest);
  }
  return out;
}

export function openIntervalTimer() {
  const cfg = { ...S.settings.interval };
  let run = null; // { phases, total, startedAt, pausedAt, index, tick }
  let ticker = null;

  const stop = () => {
    clearInterval(ticker);
    ticker = null;
    run = null;
    keepAwakeForInterval(false);
  };
  const m = openModal({
    title: 'Interval Timer',
    leftLabel: 'Close',
    className: 'interval',
    onLeft: async (close) => {
      if (run && !(await confirmDialog({ title: 'Stop the timer?', okLabel: 'Stop Timer', cancelLabel: 'Keep Going', danger: true }))) return;
      stop();
      close();
    },
  });

  function drawSetup() {
    m.el.dataset.phase = '';
    const total = buildPhases(cfg).at(-1).end - PREP;
    m.body.innerHTML = `
      <div class="iv-fields">
        ${Object.entries(FIELDS).map(([key, f]) => `
          <div class="iv-field">
            <span>${f.label}</span>
            <button class="icon-btn" data-step="-1" data-key="${key}" aria-label="Less ${f.label}" ${cfg[key] === f.values[0] ? 'disabled' : ''}>−</button>
            <select class="select" data-key="${key}" aria-label="${f.label}">${f.values.map((v) => `<option value="${v}" ${v === cfg[key] ? 'selected' : ''}>${f.text(v)}</option>`).join('')}</select>
            <button class="icon-btn" data-step="1" data-key="${key}" aria-label="More ${f.label}" ${cfg[key] === f.values.at(-1) ? 'disabled' : ''}>+</button>
          </div>`).join('')}
      </div>
      <p class="hint center">Total ${fmtClock(total)}, plus ${PREP} seconds to get ready.</p>
      <button class="btn btn-primary btn-block btn-lg iv-start">${icon('play')} Start</button>
      <p class="hint center">High tone: work. Low tone: rest. Keep LiftLog open to hear them.${S.settings.sound ? '' : ' <b class="warn">Timer sounds are off in Settings.</b>'}</p>`;
  }

  function start() {
    saveSettings({ interval: { ...cfg } });
    unlockAudio();
    skipRest(); // two timers at once would only confuse
    const phases = buildPhases(cfg);
    run = { phases, total: phases.at(-1).end, startedAt: Date.now(), pausedAt: null, index: 0, tick: null };
    keepAwakeForInterval(true);
    m.body.innerHTML = `
      <div class="iv-run">
        <div class="iv-label"></div>
        <div class="iv-time"></div>
        <div class="iv-round"></div>
        <div class="iv-next muted"></div>
        <div class="iv-bar"><i></i></div>
        <div class="iv-left muted"></div>
      </div>
      <div class="row-buttons">
        <button class="btn btn-secondary btn-lg iv-stop">Stop</button>
        <button class="btn btn-primary btn-lg iv-pause">Pause</button>
      </div>`;
    drawPhase();
    ticker = setInterval(update, 100);
    update();
  }

  function drawPhase() {
    const p = run.phases[run.index];
    const next = run.phases[run.index + 1];
    m.el.dataset.phase = p.kind;
    m.body.querySelector('.iv-label').textContent = LABELS[p.kind];
    m.body.querySelector('.iv-round').textContent = `Round ${p.round} of ${cfg.rounds}`;
    m.body.querySelector('.iv-next').textContent = next ? `Next: ${LABELS[next.kind]} ${fmtClock(next.end - next.start)}` : 'Last one!';
  }

  function update() {
    if (!run || run.pausedAt) return;
    if (!m.el.isConnected) { stop(); return; }
    const t = (Date.now() - run.startedAt) / 1000;
    if (t >= run.total) {
      if (t - run.total < 2) intervalSound('done');
      stop();
      drawDone();
      return;
    }
    const i = run.phases.findIndex((p) => t < p.end);
    const p = run.phases[i];
    if (i !== run.index) {
      run.index = i;
      run.tick = null;
      if (t - p.start < 2) intervalSound(p.kind); // silent when we come back from the background
      drawPhase();
    }
    const left = Math.ceil(p.end - t);
    if (left <= 3 && run.tick !== left) { run.tick = left; intervalSound('tick'); }
    m.body.querySelector('.iv-time').textContent = fmtClock(left);
    m.body.querySelector('.iv-bar i').style.width = `${(t / run.total) * 100}%`;
    m.body.querySelector('.iv-left').textContent = `${fmtClock(Math.ceil(run.total - t))} left in total`;
  }

  function togglePause(btn) {
    if (run.pausedAt) {
      run.startedAt += Date.now() - run.pausedAt;
      run.pausedAt = null;
      unlockAudio();
    } else run.pausedAt = Date.now();
    btn.textContent = run.pausedAt ? 'Resume' : 'Pause';
    m.el.classList.toggle('paused', !!run.pausedAt);
  }

  function drawDone() {
    m.el.dataset.phase = 'done';
    m.body.innerHTML = `
      <div class="iv-run">
        <div class="iv-label">Done!</div>
        <div class="iv-round">${esc(plural(cfg.rounds, 'round'))} of ${fmtClock(cfg.work)}</div>
      </div>
      <div class="row-buttons">
        <button class="btn btn-secondary btn-lg iv-again">Again</button>
        <button class="btn btn-primary btn-lg iv-close">Close</button>
      </div>`;
  }

  const setValue = (key, v) => { cfg[key] = v; drawSetup(); };
  m.body.addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-key]');
    if (sel) setValue(sel.dataset.key, Number(sel.value));
  });
  m.body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.step) {
      const { values } = FIELDS[b.dataset.key];
      const i = values.indexOf(cfg[b.dataset.key]) + Number(b.dataset.step);
      if (values[i] != null) setValue(b.dataset.key, values[i]);
    } else if (b.matches('.iv-start')) start();
    else if (b.matches('.iv-pause')) togglePause(b);
    else if (b.matches('.iv-stop, .iv-again')) { stop(); m.el.classList.remove('paused'); drawSetup(); }
    else if (b.matches('.iv-close')) m.close();
  });
  drawSetup();
}
