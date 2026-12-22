// UI building blocks: icons, bottom sheets, dialogs, full-screen modals, toasts.

import { esc } from './util.js';

const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const ICONS = {
  home: P('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>'),
  routines: P('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 12h6M9 16h4"/>'),
  exercises: P('<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>'),
  stats: P('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  settings: P('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  back: P('<path d="M15 5l-7 7 7 7"/>'),
  down: P('<path d="M6 9l6 6 6-6"/>'),
  up: P('<path d="M6 15l6-6 6 6"/>'),
  right: P('<path d="M9 5l7 7-7 7"/>'),
  more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  check: P('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  close: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  search: P('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  timer: P('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'),
  trophy: P('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6"/>'),
  folder: P('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
  trash: P('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  edit: P('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  copy: P('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  calendar: P('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  interval: P('<path d="M20 12a8 8 0 1 1-2.3-5.6L20 8.5"/><path d="M20 4v4.5h-4.5M12 8v4l2.5 2"/>'),
  flame: P('<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 1.5 1 2.5 2 3 3 .5-2 0-4 0-6z"/>'),
  weight: P('<path d="M6 8h12l2 12H4z"/><circle cx="12" cy="5" r="2"/>'),
  cloud: P('<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/><path d="M12 11v6M9.5 13.5L12 11l2.5 2.5"/>'),
  info: P('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
  reorder: P('<path d="M8 6l4-3 4 3M8 18l4 3 4-3M12 3v18"/>'),
  link: P('<path d="M9 15l6-6M10 6l1-1a4 4 0 0 1 6 6l-1 1M14 18l-1 1a4 4 0 0 1-6-6l1-1"/>'),
  swap: P('<path d="M7 7h12l-3-3M17 17H5l3 3"/>'),
  note: P('<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M9 9h6M9 13h4"/>'),
};

export const icon = (name, cls = '') => `<span class="ic ${cls}">${ICONS[name] || ''}</span>`;

/* ---------------- toast ---------------- */

let toastTimer;
export function toast(message, { type = 'info', ms = 2600 } = {}) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, ms);
}

/* ---------------- undo bar ---------------- */

let undoTimer;
export function showUndo(message, onUndo) {
  const el = document.getElementById('undo');
  el.innerHTML = `<span>${esc(message)}</span><button type="button">Undo</button>`;
  el.querySelector('button').addEventListener('click', () => { hideUndo(); onUndo(); });
  el.className = 'show';
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, 6000);
}
export function hideUndo() {
  clearTimeout(undoTimer);
  document.getElementById('undo').className = '';
}

/* ---------------- bottom sheet ---------------- */

// Returns { el, body, close(result) }. `onClose(result)` is called once.
export function openSheet({ title = '', html = '', className = '', onClose } = {}) {
  const root = document.getElementById('sheets');
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `
    <div class="sheet-backdrop"></div>
    <div class="sheet ${className}" role="dialog" aria-modal="true">
      <div class="sheet-handle"></div>
      ${title ? `<div class="sheet-title">${esc(title)}</div>` : ''}
      <div class="sheet-body">${html}</div>
    </div>`;
  root.appendChild(wrap);
  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 220);
    onClose?.(result);
  };
  wrap.querySelector('.sheet-backdrop').addEventListener('click', () => close(null));
  requestAnimationFrame(() => wrap.classList.add('open'));
  return { el: wrap, body: wrap.querySelector('.sheet-body'), close };
}

// List of choices. items: [{ label, value, danger, icon, sub, selected }]
export function actionSheet(title, items, { message = '' } = {}) {
  return new Promise((resolve) => {
    const html = `
      ${message ? `<p class="sheet-msg">${esc(message)}</p>` : ''}
      <div class="action-list">
        ${items.map((it, i) => `
          <button class="action-item ${it.danger ? 'danger' : ''} ${it.selected ? 'selected' : ''}" data-i="${i}">
            ${it.icon ? icon(it.icon) : ''}
            <span class="action-label">${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>
            ${it.selected ? icon('check', 'action-check') : ''}
          </button>`).join('')}
      </div>
      <button class="btn btn-secondary btn-block sheet-cancel">Cancel</button>`;
    const sh = openSheet({ title, html, onClose: (r) => resolve(r ?? null) });
    sh.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (b) sh.close(items[Number(b.dataset.i)].value);
      else if (e.target.closest('.sheet-cancel')) sh.close(null);
    });
  });
}

// Dialog with custom buttons. options: [{ label, value, style: 'primary'|'danger'|'secondary' }]
export function choiceDialog({ title, message = '', options }) {
  return new Promise((resolve) => {
    const html = `
      ${message ? `<p class="sheet-msg">${esc(message)}</p>` : ''}
      <div class="dialog-buttons">
        ${options.map((o, i) => `<button class="btn btn-${o.style || 'secondary'} btn-block" data-i="${i}">${esc(o.label)}</button>`).join('')}
      </div>`;
    const sh = openSheet({ title, html, onClose: (r) => resolve(r ?? null) });
    sh.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (b) sh.close(options[Number(b.dataset.i)].value);
    });
  });
}

export async function confirmDialog({ title, message = '', okLabel = 'OK', cancelLabel = 'Cancel', danger = false }) {
  const r = await choiceDialog({
    title, message,
    options: [{ label: okLabel, value: true, style: danger ? 'danger' : 'primary' }, { label: cancelLabel, value: false }],
  });
  return r === true;
}

export function alertDialog({ title, message = '' }) {
  return choiceDialog({ title, message, options: [{ label: 'OK', value: true, style: 'primary' }] });
}

export function promptDialog({ title, value = '', placeholder = '', okLabel = 'Save', message = '' }) {
  return new Promise((resolve) => {
    const html = `
      ${message ? `<p class="sheet-msg">${esc(message)}</p>` : ''}
      <form class="prompt-form">
        <input class="input" type="text" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" enterkeyhint="done">
        <div class="dialog-buttons">
          <button type="submit" class="btn btn-primary btn-block">${esc(okLabel)}</button>
          <button type="button" class="btn btn-secondary btn-block prompt-cancel">Cancel</button>
        </div>
      </form>`;
    const sh = openSheet({ title, html, onClose: (r) => resolve(r ?? null) });
    const input = sh.body.querySelector('input');
    input.focus();
    sh.body.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) { input.focus(); return; }
      sh.close(v);
    });
    sh.body.querySelector('.prompt-cancel').addEventListener('click', () => sh.close(null));
  });
}

/* ---------------- full-screen modal page ---------------- */

// A full-screen layer with its own header. Returns { el, body, close, setRight(label, disabled) }.
export function openModal({ title, leftLabel = 'Cancel', rightLabel = '', onLeft, onRight, className = '' }) {
  const root = document.getElementById('sheets');
  const wrap = document.createElement('div');
  wrap.className = `modal ${className}`;
  wrap.innerHTML = `
    <header class="modal-head">
      <button class="text-btn modal-left">${esc(leftLabel)}</button>
      <div class="modal-title">${esc(title)}</div>
      <button class="text-btn strong modal-right" ${rightLabel ? '' : 'hidden'}>${esc(rightLabel)}</button>
    </header>
    <div class="modal-body"></div>`;
  root.appendChild(wrap);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 220);
  };
  wrap.querySelector('.modal-left').addEventListener('click', () => (onLeft ? onLeft(close) : close()));
  wrap.querySelector('.modal-right').addEventListener('click', (e) => {
    if (!e.currentTarget.disabled) onRight?.(close);
  });
  requestAnimationFrame(() => wrap.classList.add('open'));
  const setRight = (label, disabled = false) => {
    const b = wrap.querySelector('.modal-right');
    b.textContent = label;
    b.hidden = !label;
    b.disabled = disabled;
  };
  return { el: wrap, body: wrap.querySelector('.modal-body'), close, setRight };
}

/* ---------------- misc ---------------- */

export function emptyState(iconName, title, text) {
  return `<div class="empty">${icon(iconName, 'empty-ic')}<div class="empty-title">${esc(title)}</div><p>${esc(text)}</p></div>`;
}

// Auto-growing textarea
export function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

export function shake(el) {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}
