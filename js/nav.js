// Minimal hash router: #/home, #/routine/abc, …
// Screens register in app.js. Navigation helpers are used by all screens.

const stack = [];
let renderFn = null;
// The in-chat preview cannot use #/paths, so it keeps the current path in memory.
const useHash = !window.LIFTLOG_PREVIEW;
let memPath = '/home';
let guard = null; // async () => boolean, asked before leaving a screen with unsaved changes

export function initNav(render) {
  renderFn = render;
  if (useHash) window.addEventListener('hashchange', onHashChange);
  stack.push(currentPath());
  render(parse(currentPath()));
}

export function currentPath() {
  if (!useHash) return memPath;
  return (location.hash || '#/home').slice(1) || '/home';
}

function memGo(path, replace) {
  if (replace) stack.pop();
  memPath = path;
  stack.push(path);
  guard = null;
  renderFn(parse(path));
}

export function parse(path) {
  const [p, q] = path.split('?');
  return { path, parts: p.split('/').filter(Boolean), query: new URLSearchParams(q || '') };
}

function onHashChange() {
  const path = currentPath();
  if (stack.length > 1 && stack[stack.length - 2] === path) stack.pop();
  else if (stack[stack.length - 1] !== path) stack.push(path);
  guard = null;
  renderFn(parse(path));
}

export function setGuard(fn) { guard = fn; }

async function passGuard() {
  if (!guard) return true;
  const ok = await guard();
  if (ok) guard = null;
  return ok;
}

export async function go(path, { replace = false } = {}) {
  if (!(await passGuard())) return;
  if (!useHash) { memGo(path, replace); return; }
  if (replace) {
    stack.pop();
    location.replace('#' + path);
  } else {
    location.hash = path;
  }
}

// Go back in the app; if there is no in-app history, open `fallback`.
export async function back(fallback = '/home') {
  if (!(await passGuard())) return;
  if (!useHash) {
    if (stack.length > 1) { stack.pop(); memGo(stack.pop(), false); } else memGo(fallback, true);
    return;
  }
  if (stack.length > 1) history.back();
  else go(fallback, { replace: true });
}

// Switch tab: start a fresh stack.
export async function goTab(path) {
  if (!(await passGuard())) return;
  stack.length = 0;
  if (!useHash) { memGo(path, false); return; }
  if (currentPath() === path) { stack.push(path); renderFn(parse(path)); return; }
  location.hash = path;
}

// Re-render the current screen (e.g. after data changed).
export function refresh() {
  renderFn(parse(currentPath()), { keepScroll: true });
}
