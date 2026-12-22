// Exercise pictures: small thumbnails for lists and picture sets that show the movement.

import { ART, EXERCISE_ART, THUMB_COLS, THUMB_ROWS, PACK_SIZE } from './art-data.js';
import { esc } from './util.js';
import { ICONS, openSheet } from './ui.js';

const ORDER = Object.keys(ART);
const FRAME_MS = 900;
const packs = new Map(); // pack number -> Promise of { set: data URL }

export const hasArt = (exerciseId) => !!EXERCISE_ART[exerciseId];

// Thumbnail, or the first letter for exercises without pictures (custom exercises).
export function avatar(ex, tag = 'span', attrs = '') {
  const art = EXERCISE_ART[ex.id];
  if (!art) return `<span class="ex-avatar">${esc(ex.name.charAt(0))}</span>`;
  const i = ORDER.indexOf(art[0]);
  const x = ((i % THUMB_COLS) / (THUMB_COLS - 1)) * 100;
  const y = (Math.floor(i / THUMB_COLS) / (THUMB_ROWS - 1)) * 100;
  return `<${tag} class="ex-avatar pic" ${attrs} style="background-size:${THUMB_COLS * 100}% ${THUMB_ROWS * 100}%;background-position:${x}% ${y}%"></${tag}>`;
}

function loadPack(n) {
  if (!packs.has(n)) {
    const p = fetch(`./art/pack-${String(n).padStart(2, '0')}.json`).then((r) => {
      if (!r.ok) throw new Error(`Pictures could not be loaded (${r.status})`);
      return r.json();
    });
    p.catch(() => packs.delete(n)); // try again next time
    packs.set(n, p);
  }
  return packs.get(n);
}

export function artHtml(exerciseId) {
  const art = EXERCISE_ART[exerciseId];
  if (!art) return '';
  const [frames, w, h] = ART[art[0]];
  const frame = (i, cls, tag, attrs) => `<${tag} class="${cls}" ${attrs}><i class="art-img" style="--r:${(w / h).toFixed(3)};background-size:${frames * 100}% 100%;background-position:${(i / (frames - 1)) * 100}% 0"></i>`;
  return `
    <div class="art" data-art="${esc(exerciseId)}">
      ${frame(0, 'art-main', 'button', 'type="button" aria-label="Play or pause the movement"')}<span class="art-play"></span></button>
      <div class="art-strip">
        ${Array.from({ length: frames }, (_, i) => `${frame(i, 'art-step', 'button', `type="button" data-i="${i}" aria-label="Picture ${i + 1} of ${frames}"`)}<small>${i + 1}</small></button>`).join('')}
      </div>
      ${art[1] ? `<p class="hint">${esc(art[1])}</p>` : ''}
    </div>`;
}

// Loads the pictures into the markup from artHtml() and plays them as a loop. Returns a stop function.
export function mountArt(root) {
  const el = root.querySelector('.art');
  if (!el) return () => {};
  const set = EXERCISE_ART[el.dataset.art][0];
  const frames = ART[set][0];
  const main = el.querySelector('.art-main .art-img');
  const steps = [...el.querySelectorAll('.art-step')];
  const playIcon = el.querySelector('.art-play');
  let cur = 0;
  let dir = 1;
  let timer = null;

  const show = (i) => {
    cur = i;
    main.style.backgroundPosition = `${(i / (frames - 1)) * 100}% 0`;
    steps.forEach((s, n) => s.classList.toggle('on', n === i));
  };
  const stop = () => { clearInterval(timer); timer = null; playIcon.innerHTML = ICONS.play; };
  const play = () => {
    playIcon.innerHTML = '';
    clearInterval(timer);
    timer = setInterval(() => {
      if (!el.isConnected) { clearInterval(timer); return; }
      if (cur + dir >= frames || cur + dir < 0) dir = -dir;
      show(cur + dir);
    }, FRAME_MS);
  };

  show(0);
  stop();
  loadPack(Math.floor(ORDER.indexOf(set) / PACK_SIZE) + 1).then((pack) => {
    el.querySelectorAll('.art-img').forEach((i) => { i.style.backgroundImage = `url(${pack[set]})`; });
    if (el.isConnected && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) play();
  }).catch(() => {
    el.innerHTML = '<p class="hint center">The pictures could not be loaded. Connect to the internet once and open this page again.</p>';
  });

  el.querySelector('.art-main').addEventListener('click', () => (timer ? stop() : play()));
  steps.forEach((s) => s.addEventListener('click', () => { stop(); show(Number(s.dataset.i)); }));
  return stop;
}

export function openArtSheet(ex) {
  let stop = () => {};
  const sh = openSheet({ title: ex.name, html: `${artHtml(ex.id)}<button class="btn btn-secondary btn-block art-close">Close</button>`, onClose: () => stop() });
  stop = mountArt(sh.body);
  sh.body.querySelector('.art-close').addEventListener('click', () => sh.close(null));
}
