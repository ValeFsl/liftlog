// Rest timer (timestamp based), beep sound, vibration and screen wake lock.
//
// iOS limits (honest version):
// - A web app cannot run code or show alerts while it is in the background or the
//   phone is locked (that would need a push server). The timer is therefore based on
//   timestamps: when you come back it shows the correct remaining time instantly.
// - The beep only plays while the app is open on screen. It follows the ring/silent switch.
// - iPhones do not support web vibration (navigator.vibrate); Android phones do.

import { S, saveActive } from './store.js';
import { toast } from './ui.js';

const listeners = new Set();
let interval = null;

export function onTick(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function startTicker() {
  if (interval) return;
  interval = setInterval(tick, 250);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick();
  });
}

function tick() {
  const r = S.active?.rest;
  if (r && Date.now() >= r.endsAt) {
    const late = Date.now() - r.endsAt;
    S.active.rest = null;
    saveActive();
    if (late < 4000) {
      beep();
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      toast('Rest is over – next set!', { type: 'success' });
    }
  }
  for (const fn of listeners) fn();
}

export function restRemaining() {
  const r = S.active?.rest;
  if (!r) return null;
  return Math.max(0, (r.endsAt - Date.now()) / 1000);
}

export function startRest(seconds, exUid = null) {
  if (!S.active || !seconds) return;
  S.active.rest = { endsAt: Date.now() + seconds * 1000, total: seconds, exUid };
  saveActive();
  tick();
}

export function adjustRest(delta) {
  const r = S.active?.rest;
  if (!r) return;
  r.endsAt += delta * 1000;
  r.total = Math.max(1, r.total + delta);
  if (r.endsAt <= Date.now()) S.active.rest = null;
  saveActive();
  tick();
}

export function skipRest() {
  if (!S.active) return;
  S.active.rest = null;
  saveActive();
  tick();
}

/* ---------------- sound ---------------- */

let audioCtx = null;

// iOS only allows audio after a user interaction. Called on the first tap.
export function unlockAudio() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (audioCtx && audioCtx.state === 'running') return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const buf = audioCtx.createBuffer(1, 1, 22050);
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(audioCtx.destination);
    src.start(0);
  } catch { /* audio not available */ }
}

export function beep(force = false) {
  if (!force && !S.settings.sound) return;
  try {
    if (!audioCtx) unlockAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t0 = audioCtx.currentTime + 0.02;
    [0, 0.22, 0.44].forEach((offset, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 2 ? 1320 : 880;
      gain.gain.setValueAtTime(0.0001, t0 + offset);
      gain.gain.exponentialRampToValueAtTime(0.5, t0 + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.18);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0 + offset);
      osc.stop(t0 + offset + 0.2);
    });
  } catch { /* ignore */ }
}

/* ---------------- wake lock ---------------- */

let sentinel = null;

export const wakeLockSupported = () => 'wakeLock' in navigator;

export async function keepAwake(on) {
  if (!wakeLockSupported()) return false;
  if (on && S.settings.wakeLock) {
    if (sentinel && !sentinel.released) return true;
    try {
      sentinel = await navigator.wakeLock.request('screen');
      return true;
    } catch {
      return false;
    }
  }
  try { if (sentinel) await sentinel.release(); } catch { /* ignore */ }
  sentinel = null;
  return false;
}

// The lock is released automatically when the app goes to the background.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.active) keepAwake(true);
});
