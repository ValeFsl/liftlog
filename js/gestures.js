// Touch gestures for the exercise cards: hold and drag to sort, swipe left to delete.

const HOLD_MS = 350;
const MOVE_TOLERANCE = 8;    // px a finger may tremble while holding
const EDGE = 90;             // px at the top and bottom where the list scrolls by itself
const SWIPE_START = 10;      // px before a movement counts as a swipe
const SWIPE_DELETE = 90;     // px to delete on release
const FLICK_SPEED = 0.5;     // px per ms: a quick flick deletes earlier

function listen(el, handlers) {
  // passive: false, because a running gesture has to stop the page from scrolling.
  const entries = Object.entries(handlers);
  for (const [type, fn] of entries) el.addEventListener(type, fn, { passive: false });
  return () => { for (const [type, fn] of entries) el.removeEventListener(type, fn); };
}

/**
 * Hold `handle` inside an `item` and drag the item to a new place.
 * While dragging, the container has the class "sorting" (cards shrink to their title).
 * onDrop(items in their new order, moved item, its last position on screen)
 */
export function holdToSort(container, { item, handle, ignore, onDrop }) {
  let timer = null;
  let start = null; // finger is down, not dragging yet
  let drag = null;

  const cancelHold = () => { clearTimeout(timer); timer = null; start = null; };
  const items = () => [...container.querySelectorAll(item)];

  function begin() {
    const { card, y } = start;
    cancelHold();
    if (!card.isConnected || items().length < 2) return;
    document.activeElement?.blur?.();
    const before = card.getBoundingClientRect().top;
    const scroller = container.closest('.aw-scroll, #view');
    container.classList.add('sorting');
    card.classList.add('dragging');
    scroller.scrollTop += card.getBoundingClientRect().top - before;
    drag = { card, scroller, y, grab: y - before, top: before, frame: 0 };
    loop();
  }

  // The dragged card itself never leaves its place in the page (iOS would lose the touch);
  // its neighbours move around it instead.
  function swap(other, after) {
    const from = other.offsetTop;
    if (after) drag.card.after(other); else drag.card.before(other);
    other.animate([{ transform: `translateY(${from - other.offsetTop}px)` }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
  }

  function loop() {
    const { card, scroller } = drag;
    const box = scroller.getBoundingClientRect();
    const up = box.top + EDGE - drag.y;
    const down = drag.y - (box.bottom - EDGE);
    if (up > 0) scroller.scrollTop -= Math.min(14, up / 5);
    else if (down > 0) scroller.scrollTop += Math.min(14, down / 5);

    drag.top = drag.y - drag.grab;
    const origin = container.getBoundingClientRect().top - container.offsetTop; // offsetTop → screen
    const mid = drag.top + card.offsetHeight / 2 - origin;
    for (let p = card.previousElementSibling; p && mid < p.offsetTop + p.offsetHeight / 2; p = card.previousElementSibling) swap(p, true);
    for (let n = card.nextElementSibling; n && mid > n.offsetTop + n.offsetHeight / 2; n = card.nextElementSibling) swap(n, false);
    card.style.transform = `translateY(${drag.top - origin - card.offsetTop}px)`;
    drag.frame = requestAnimationFrame(loop);
  }

  function end() {
    const { card, top, frame } = drag;
    cancelAnimationFrame(frame);
    drag = null;
    card.style.transform = '';
    card.classList.remove('dragging');
    container.classList.remove('sorting');
    onDrop(items(), card, top);
  }

  const stop = listen(container, {
    touchstart(e) {
      if (drag) return;
      cancelHold();
      const h = e.target.closest(handle);
      if (!h || e.target.closest(ignore) || e.touches.length > 1) return;
      const t = e.touches[0];
      start = { card: h.closest(item), x: t.clientX, y: t.clientY };
      timer = setTimeout(begin, HOLD_MS);
    },
    touchmove(e) {
      const t = e.touches[0];
      if (drag) {
        if (e.cancelable) e.preventDefault();
        drag.y = t.clientY;
      } else if (start && Math.hypot(t.clientX - start.x, t.clientY - start.y) > MOVE_TOLERANCE) cancelHold();
    },
    touchend(e) {
      cancelHold();
      if (!drag) return;
      if (e.cancelable) e.preventDefault(); // no tap after dragging
      end();
    },
    touchcancel() { cancelHold(); if (drag) end(); },
    contextmenu(e) { if (e.target.closest(handle)) e.preventDefault(); },
  });
  return () => { cancelHold(); if (drag) { cancelAnimationFrame(drag.frame); drag = null; } stop(); };
}

/** Swipe a `row` from right to left to delete it. */
export function swipeToDelete(container, row, onDelete) {
  let s = null;

  const reset = (el) => {
    el.style.transition = 'transform 0.18s ease';
    el.style.transform = '';
    setTimeout(() => { el.style.transition = ''; el.classList.remove('swiping', 'will-delete'); }, 180);
  };

  return listen(container, {
    touchstart(e) {
      if (s?.active) reset(s.el);
      s = null;
      const el = e.target.closest(row);
      if (!el || e.touches.length > 1) return;
      const t = e.touches[0];
      s = { el, x: t.clientX, y: t.clientY, dx: 0, active: false, last: t.clientX, lastTime: e.timeStamp, speed: 0 };
    },
    touchmove(e) {
      if (!s) return;
      const t = e.touches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (!s.active) {
        if (Math.abs(dy) > SWIPE_START || dx > SWIPE_START) { s = null; return; } // scrolling
        if (dx > -SWIPE_START || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        s.active = true;
        s.el.classList.add('swiping');
      }
      if (e.cancelable) e.preventDefault();
      const dt = e.timeStamp - s.lastTime;
      if (dt > 0) s.speed = (s.last - t.clientX) / dt;
      s.last = t.clientX;
      s.lastTime = e.timeStamp;
      s.dx = Math.min(0, dx);
      s.el.style.transform = `translateX(${s.dx}px)`;
      s.el.classList.toggle('will-delete', s.dx < -SWIPE_DELETE);
    },
    touchend(e) {
      if (!s?.active) { s = null; return; }
      if (e.cancelable) e.preventDefault(); // no tap after swiping
      const { el, dx, speed } = s;
      s = null;
      if (dx > -SWIPE_DELETE && !(speed > FLICK_SPEED && dx < -40)) { reset(el); return; }
      el.style.transition = 'transform 0.15s ease-in';
      el.style.transform = 'translateX(-100%)';
      setTimeout(() => onDelete(el), 150);
    },
    touchcancel() { if (s?.active) reset(s.el); s = null; },
  });
}
