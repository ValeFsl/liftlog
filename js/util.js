// Small helpers used everywhere: escaping, ids, number and date formatting.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function uid(prefix = '') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function clone(obj) {
  return obj == null ? obj : JSON.parse(JSON.stringify(obj));
}

// Accepts "82,5" (German keyboard) as well as "82.5".
export function parseNum(input) {
  if (input == null) return null;
  const s = String(input).trim().replace(',', '.');
  if (s === '' || s === '.') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function fmtNum(n, decimals = 2) {
  if (n == null || !Number.isFinite(n)) return '–';
  return (decimals === 0 ? nf0 : decimals === 1 ? nf1 : nf).format(n);
}

// Plain number for input fields (no thousands separator).
export function numToInput(n) {
  if (n == null || !Number.isFinite(n)) return '';
  return String(Math.round(n * 100) / 100);
}

export function fmtKg(n) {
  return `${fmtNum(n)} kg`;
}

// 95 -> "1:35", 3725 -> "1:02:05"
export function fmtClock(totalSec) {
  if (totalSec == null || !Number.isFinite(totalSec)) return '';
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (x) => String(x).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

// 3725 -> "1h 2min", 300 -> "5min", 45 -> "45s"
export function fmtDuration(totalSec) {
  const s = Math.max(0, Math.round(totalSec || 0));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

// Rest time label: 90 -> "1min 30s", 0 -> "Off"
export function fmtRest(sec) {
  if (!sec) return 'Off';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m && s) return `${m}min ${s}s`;
  return m ? `${m}min` : `${s}s`;
}

const LOCALE = 'en-GB';
export function fmtDate(ms, opts = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Date(ms).toLocaleDateString(LOCALE, opts);
}
export function fmtDateShort(ms) {
  return new Date(ms).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
}
export function fmtTime(ms) {
  return new Date(ms).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
}
export function fmtDateTime(ms) {
  return `${fmtDate(ms)}, ${fmtTime(ms)}`;
}

// Local calendar day as "YYYY-MM-DD"
export function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dayKeyToMs(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

// Monday 00:00 (local time) of the week containing ms
export function weekStart(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return d.getTime();
}
export function addDays(ms, days) {
  const d = new Date(ms);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

// For <input type="datetime-local">
export function toLocalInput(ms) {
  const d = new Date(ms);
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fromLocalInput(str) {
  const t = new Date(str).getTime();
  return Number.isFinite(t) ? t : null;
}

export function plural(n, word, pluralWord = word + 's') {
  return `${n} ${n === 1 ? word : pluralWord}`;
}

export function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
