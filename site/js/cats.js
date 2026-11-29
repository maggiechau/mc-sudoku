// Ambient cats: each puzzle gets one cat, which now and then peeks into the
// space above the board (rising from behind the board's top edge) or below it
// (rising from behind the toolbar), or leans in from a screen edge.
// Tap it and it ducks away.

const ORDER_KEY = 'mc-sudoku:cat-order';
const FIRST_PEEK_MS = 1500;
const STAY_MS = [7000, 12000];       // how long a peek lasts
const AWAY_MS = [18000, 40000];      // gap between peeks
const AWAY_AFTER_TAP_MS = [25000, 45000];
const MIN_ROOM_RISE = 36;            // px of free space needed to rise into a gap
const MIN_ROOM_SIDE = 70;            // px needed to lean in from a screen edge
const SIDE_CHANCE = 0.35;

const $ = (s) => document.querySelector(s);
const rand = ([a, b]) => a + Math.random() * (b - a);
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];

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
function clearSlots() {
  for (const id of ['#cat-top', '#cat-bottom', '#cat-side']) $(id)?.replaceChildren();
}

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
  clearSlots();
}

/** Send a peeking cat away (e.g. when the hint card opens over the lower gap). */
export function duckCats() {
  const img = document.querySelector('#cat-top img.peek, #cat-bottom img.peek, #cat-side img.peek');
  if (img) duck(img, true);
}

/** The two gaps a cat can use: above the board, and between the board and the toolbar. */
function regions() {
  const stage = $('#stage').getBoundingClientRect();
  const header = $('#game .bar').getBoundingClientRect();
  const tools = $('#game .tools').getBoundingClientRect();
  const hintOpen = !$('#hint-card').hidden;
  return {
    game: $('#game').getBoundingClientRect(),
    above: { room: stage.top - header.bottom - 6, edge: stage.top, slot: $('#cat-top'), width: stage.width },
    // the hint card opens over the lower gap, so it's off-limits while a hint is showing
    below: hintOpen ? null : {
      room: tools.top - stage.bottom - 6, edge: tools.top, slot: $('#cat-bottom'),
      width: $('#cat-bottom').getBoundingClientRect().width,
    },
  };
}

/**
 * Where this cat can peek without showing a hard photo-frame edge:
 *  rise - up into a gap, only if neither side nor the top is cut (the bottom stays hidden)
 *  side - from the side that's cut (the cut stays offscreen), or either side if none is
 */
function options(cat, R) {
  const cut = new Set(cat.cut || []);
  const opts = [];
  if (cut.has('top')) return { opts, cut };
  for (const where of ['above', 'below']) {
    const r = R[where];
    if (!r) continue;
    if (r.room >= MIN_ROOM_RISE && !cut.has('left') && !cut.has('right')) opts.push({ where, kind: 'rise' });
    if (r.room >= MIN_ROOM_SIDE) {
      if (cut.has('left') && cut.has('right')) continue; // no clean side peek
      if (cut.has('left')) opts.push({ where, kind: 'left' });
      else if (cut.has('right')) opts.push({ where, kind: 'right' });
      else opts.push({ where, kind: 'left' }, { where, kind: 'right' });
    }
  }
  return { opts, cut };
}

/** Pick a gap first (above/below, evenly), then rise vs. side within it. */
function choose(opts) {
  const where = pick([...new Set(opts.map((o) => o.where))]);
  const here = opts.filter((o) => o.where === where);
  const rise = here.find((o) => o.kind === 'rise');
  const sides = here.filter((o) => o.kind !== 'rise');
  return rise && (!sides.length || Math.random() >= SIDE_CHANCE) ? rise : pick(sides);
}

/** Dev names: 'top' | 'bottom' | 'left' | 'right' | 'left-below' | 'right-below'. */
function parseForce(force) {
  if (force === 'top') return { where: 'above', kind: 'rise' };
  if (force === 'bottom') return { where: 'below', kind: 'rise' };
  const [kind, w] = force.split('-');
  return { where: w === 'below' ? 'below' : 'above', kind };
}

function peek(force) {
  if (!active) return;
  const cat = bySrc(src);
  const R = regions();
  const { opts, cut } = options(cat, R);
  let mode;
  if (force) mode = parseForce(force);
  else if (opts.length) mode = choose(opts);
  const r = mode && R[mode.where];
  if (!r) { later(rand(AWAY_MS), peek); return; }

  const img = new Image();
  img.alt = '';
  img.draggable = false;
  img.addEventListener('pointerdown', (e) => { e.stopPropagation(); duck(img, true); });

  img.onload = () => {
    if (!active) return;
    const aspect = img.naturalWidth / img.naturalHeight || 1;
    clearSlots();
    if (mode.kind === 'rise') {
      let h = Math.min(170, Math.max(70, r.room * 1.5));
      h = Math.min(h, (r.width * 0.55) / aspect); // keep wide (lying-down) cats from spanning the screen
      const w = h * aspect;
      r.slot.style.setProperty('--cat-room', `${r.room}px`);
      img.style.setProperty('--cat-h', `${h}px`);
      img.style.setProperty('--cat-rise', `${Math.min(r.room - 4, h * 0.62)}px`);
      // keep the whole cat inside the slot's width, so its sides are never clipped
      img.style.setProperty('--cat-x', `${w / 2 + Math.random() * Math.max(0, r.width - w)}px`);
      r.slot.replaceChildren(img);
    } else {
      const h = Math.min(150, r.room - 10);
      // Mirror a right-side cat so it faces inward, unless its cut edge must stay at the screen edge.
      const flip = mode.kind === 'right' && !cut.has('right') ? -1 : mode.kind === 'left' && cut.has('right') ? -1 : 1;
      img.classList.add(mode.kind);
      img.style.setProperty('--flip', flip);
      img.style.setProperty('--cat-h', `${h}px`);
      // sits level with the board's top edge (above) or the toolbar's top edge (below)
      img.style.setProperty('--cat-y', `${r.edge - R.game.top - h + 2}px`);
      // show about half of a cat leaning in, but more of a narrow one so its face isn't cut off
      const w = h * aspect;
      img.style.setProperty('--cat-rise', `${Math.round(Math.min(w * (w < 90 ? 0.8 : 0.55), R.game.width * 0.38))}px`);
      $('#cat-side').replaceChildren(img);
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

/** Dev helper (localhost only): peekCat() picks like normal; peekCat('bottom') etc. forces one. */
export function peekNow(mode) {
  if (!active) return;
  clearTimers();
  clearSlots();
  peek(mode);
}
