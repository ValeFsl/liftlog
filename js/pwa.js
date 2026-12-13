// Service worker registration, update banner, app version, persistent storage.
//
// How an update works:
// 1. You upload new files to GitHub (including sw.js with a higher VERSION).
// 2. When the app is opened (or brought to the foreground), the browser checks sw.js.
// 3. If sw.js changed, the new version downloads ALL files in the background.
// 4. A banner "New version available" appears. Tap "Update" → the app reloads with the new files.
// Your data (IndexedDB) is never touched by an update.

let registration = null;
let updateRequested = false;

export function registerSW() {
  if (!('serviceWorker' in navigator) || window.LIFTLOG_PREVIEW) return;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    registration = reg;
    if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(worker);
      });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((err) => console.warn('Service worker registration failed:', err));

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateRequested) location.reload();
  });
}

function showUpdateBanner(worker) {
  const el = document.getElementById('update-banner');
  el.innerHTML = '<span><b>New version available.</b> Your data stays safe.</span><button class="btn btn-primary btn-sm">Update</button>';
  el.hidden = false;
  document.body.classList.add('has-banner');
  el.querySelector('button').addEventListener('click', () => {
    updateRequested = true;
    el.querySelector('button').textContent = 'Updating…';
    worker.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(() => location.reload(), 3000); // fallback
  });
}

// Returns 'update' (banner shown), 'none', 'offline' or 'unsupported'
export async function checkForUpdate() {
  if (!registration) return 'unsupported';
  try {
    await registration.update();
  } catch {
    return 'offline';
  }
  if (registration.installing) {
    await new Promise((resolve) => {
      const w = registration.installing;
      w.addEventListener('statechange', () => { if (w.state !== 'installing') resolve(); });
      setTimeout(resolve, 15000);
    });
  }
  if (registration.waiting) { showUpdateBanner(registration.waiting); return 'update'; }
  return 'none';
}

export function getAppVersion() {
  return new Promise((resolve) => {
    const ctrl = navigator.serviceWorker?.controller;
    if (!ctrl) { resolve(window.LIFTLOG_PREVIEW ? 'preview' : null); return; }
    const ch = new MessageChannel();
    const t = setTimeout(() => resolve(null), 1500);
    ch.port1.onmessage = (e) => { clearTimeout(t); resolve(e.data?.version || null); };
    ctrl.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
  });
}

export async function requestPersistence() {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function persistenceStatus() {
  try {
    if (!navigator.storage?.persisted) return null;
    return await navigator.storage.persisted();
  } catch {
    return null;
  }
}
