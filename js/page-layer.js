// Pages that lie on top of a running workout or a routine that is being edited.
// Whatever is underneath stays untouched, so sets, timers and unsaved changes are kept.
// Each layer adds a browser history entry, so swiping back on the iPhone closes the layer
// and does not leave the screen underneath.

const useHistory = !window.LIFTLOG_PREVIEW;
const layers = [];

// render(view, layer) draws the page and may return a cleanup function.
// layer: { back(), refresh() }
export function openPage(render, onClose) {
  const el = document.createElement('div');
  el.className = 'modal page-layer';
  document.getElementById('sheets').appendChild(el);
  let cleanup = null;
  let leaving = false;

  const draw = () => {
    const scroll = el.scrollTop;
    cleanup?.();
    cleanup = render(el, layer) || null;
    el.scrollTop = scroll;
  };
  const layer = {
    refresh: draw,
    back() {
      if (leaving) return; // double tap
      leaving = true;
      if (useHistory) history.back(); else close();
    },
  };
  function close() {
    layers.splice(layers.indexOf(close), 1);
    cleanup?.();
    el.classList.remove('open');
    setTimeout(() => el.remove(), 220);
    onClose?.();
  }

  layers.push(close);
  if (useHistory) history.pushState({ layer: layers.length }, '');
  draw();
  requestAnimationFrame(() => el.classList.add('open'));
}

window.addEventListener('popstate', (e) => {
  const depth = e.state?.layer || 0;
  while (layers.length > depth) layers[layers.length - 1]();
  // Swiped forward to a layer that is already closed: go back to where we were.
  if (depth > layers.length) history.back();
});
