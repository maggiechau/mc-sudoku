// Ambient cats: each puzzle gets one cat, which now and then peeks over the
// top of the board or leans in from a screen edge. Tap it and it ducks away.

const ORDER_KEY = 'mc-sudoku:cat-order';
const FIRST_PEEK_MS = 1500;
const STAY_MS = [7000, 12000];       // how long a peek lasts
const AWAY_MS = [18000, 40000];      // gap between peeks
const AWAY_AFTER_TAP_MS = [25000, 45000];
const MIN_ROOM_TOP = 36;             // px of space above the board needed to peek
const MIN_ROOM_SIDE = 70;
const SIDE_CHANCE = 0.35;

const $ = (s) => document.querySelector(s);
const rand = ([a, b]) => a + Math.random() * (b - a);

let cats = [];
let src = null;
let active = false;
let timers = [];

export async function loadCats() {
  try {
    const list = await fetch('cats/cats.json', { cache: 'no-cache' }).then((r) => r.json());
    // entries: "cats/x.png" or { src, cut: ['left'|'right'|'top'|'bottom'], peek?: false, exclude?: true }
    cats = list.map((c) => (typeof c === 'string' ? { src: c } : c)).filter((c) => !c.exclude);
  } catch { cats = []; }
}

const bySrc = (s) => cats.find((c) => c.src === s);

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Next cat in a shuffled rotation, so every cat shows up before any repeats. */
function nextCat() {
  if (!cats.length) return null;
  const all = cats.map((c) => c.src);
  let { order = [], i = 0 } = JSON.parse(localStorage.getItem(ORDER_KEY) || '{}');
  const valid = order.length === all.length && all.every((c) => order.includes(c));
  if (!valid || i >= order.length) { order = shuffle([...all]); i = 0; }
  const cat = order[i];
  localStorage.setItem(ORDER_KEY, JSON.stringify({ order, i: i + 1 }));
  return cat;
}

/** The cat (image path) for this game: keeps the one it had, or assigns the next. */
export function catFor(game) {
  if (!game.cat || !bySrc(game.cat)) game.cat = nextCat();
  return game.cat;
}

const later = (ms, fn) => timers.push(setTimeout(fn, ms));
function clearTimers() { timers.forEach(clearTimeout); timers = []; }

export function startCats(cat) {
  stopCats();
  const c = bySrc(cat);
  if (!c || c.peek === false) return; // card-only cats don't peek
  src = cat;
  active = true;
  new Image().src = cat; // warm the cache
  later(FIRST_PEEK_MS, peek);
}

export function stopCats() {
  active = false;
  clearTimers();
  $('#cat-top')?.replaceChildren();
  $('#cat-side')?.replaceChildren();
}

/**
 * Where this cat can peek without showing a hard photo-frame edge:
 *  top   - only if neither side nor the top is cut (the bottom hides behind the board)
 *  side  - from the side that's cut (the cut stays offscreen), or either side if none is
 */
function options(cat, room) {
  const cut = new Set(cat.cut || []);
  const opts = [];
  if (room >= MIN_ROOM_TOP && !cut.has('top') && !cut.has('left') && !cut.has('right')) opts.push('top');
  if (room >= MIN_ROOM_SIDE && !cut.has('top')) {
    if (cut.has('left') && cut.has('right')) { /* both sides cut: no clean side peek */ }
    else if (cut.has('left')) opts.push('left');
    else if (cut.has('right')) opts.push('right');
    else opts.push('left', 'right');
  }
  return { opts, cut };
}

function peek(force) {
  if (!active) return;
  const cat = bySrc(src);
  const game = $('#game').getBoundingClientRect();
  const header = $('#game .bar').getBoundingClientRect();
  const stage = $('#stage').getBoundingClientRect();
  const room = stage.top - header.bottom - 6;
  const { opts, cut } = options(cat, room);
  let mode = force;
  if (!mode) {
    if (!opts.length) { later(rand(AWAY_MS), peek); return; }
    const sides = opts.filter((o) => o !== 'top');
    mode = opts.includes('top') && (!sides.length || Math.random() >= SIDE_CHANCE)
      ? 'top' : sides[Math.floor(Math.random() * sides.length)];
  }

  const img = new Image();
  img.alt = '';
  img.draggable = false;
  img.addEventListener('pointerdown', (e) => { e.stopPropagation(); duck(img, true); });

  img.onload = () => {
    if (!active) return;
    const aspect = img.naturalWidth / img.naturalHeight || 1;
    if (mode !== 'top') {
      const h = Math.min(150, room - 10);
      // Mirror a right-side cat so it faces inward, unless its cut edge must stay at the screen edge.
      const flip = mode === 'right' && !cut.has('right') ? -1 : mode === 'left' && cut.has('right') ? -1 : 1;
      img.classList.add(mode);
      img.style.setProperty('--flip', flip);
      img.style.setProperty('--cat-h', `${h}px`);
      img.style.setProperty('--cat-y', `${stage.top - game.top - h + 2}px`); // sits level with the board's top edge
      img.style.setProperty('--cat-rise', `${Math.round(Math.min(h * aspect * 0.55, game.width * 0.38))}px`);
      $('#cat-top').replaceChildren();
      $('#cat-side').replaceChildren(img);
    } else {
      let h = Math.min(170, Math.max(70, room * 1.5));
      h = Math.min(h, (stage.width * 0.55) / aspect); // keep wide (lying-down) cats from spanning the board
      const w = h * aspect;
      const slot = $('#cat-top');
      slot.style.setProperty('--cat-room', `${room}px`);
      img.style.setProperty('--cat-h', `${h}px`);
      img.style.setProperty('--cat-rise', `${Math.min(room - 4, h * 0.62)}px`);
      // keep the whole cat inside the board's width, so the slot never clips its sides
      img.style.setProperty('--cat-x', `${w / 2 + Math.random() * Math.max(0, stage.width - w)}px`);
      $('#cat-side').replaceChildren();
      slot.replaceChildren(img);
    }
    // two frames so the starting (hidden) position renders before we animate
    requestAnimationFrame(() => requestAnimationFrame(() => img.classList.add('peek')));
    later(rand(STAY_MS), () => duck(img));
  };
  img.src = src;
}

function duck(img, quick = false) {
  if (!img.classList.contains('peek')) return;
  clearTimers();
  img.classList.toggle('quick', quick);
  img.classList.remove('peek');
  if (active) later(rand(quick ? AWAY_AFTER_TAP_MS : AWAY_MS), peek);
}

/** Dev helper (localhost only): peekCat() picks like normal; peekCat('top' | 'left' | 'right') forces one. */
export function peekNow(mode) {
  if (!active) return;
  clearTimers();
  $('#cat-top').replaceChildren();
  $('#cat-side').replaceChildren();
  peek(mode);
}
