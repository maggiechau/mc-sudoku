import { nextHint, PEERS, BOXES, rowOf, colOf } from './solver.js';
import { loadCats, catFor, startCats, stopCats, duckCats, peekNow } from './cats.js';

const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const STORE_KEY = 'mc-sudoku:v1';
const RESUME_KEY = 'mc-sudoku:resume-after-update';
const UNDO_LIMIT = 100;
const LONG_PRESS_MS = 420;

const $ = (sel) => document.querySelector(sel);
const bit = (d) => 1 << d;

let bank = null;          // { easy: ["<81 puzzle><81 solution>", ...], ... }
let store = load();       // persisted: { games: {level: game}, played: {level: [ids]} }
let game = null;          // the game on screen
let selected = null;      // selected cell index
let notesMode = false;
let hint = null;          // { steps, step, cell, digit, action }
const cells = [];         // cell elements by index
const padButtons = [];

// ───────────── persistence ─────────────
function fresh() { return { games: {}, played: { easy: [], medium: [], hard: [] } }; }
function load() {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(STORE_KEY)) }; } catch { return fresh(); }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* storage full/private mode */ }
}

// ───────────── game lifecycle ─────────────
function newGame(level) {
  const puzzles = bank[level];
  let played = store.played[level] || [];
  if (played.length >= puzzles.length) played = [];
  const unplayed = puzzles.map((_, i) => i).filter((i) => !played.includes(i));
  const id = unplayed[Math.floor(Math.random() * unplayed.length)];
  store.played[level] = [...played, id];
  const s = puzzles[id];
  game = {
    level, id,
    givens: s.slice(0, 81),
    solution: [...s.slice(81)].map(Number),
    values: [...s.slice(0, 81)].map(Number),
    notes: new Array(81).fill(0),
    undo: [],
    solved: false,
  };
  store.games[level] = game;
  save();
  openGame();
}

function resumeOrStart(level) {
  const g = store.games[level];
  if (g && !g.solved) { game = g; openGame(); } else newGame(level);
}

function openGame() {
  selected = null;
  notesMode = false;
  hint = null;
  $('#level-label').textContent = LEVELS[game.level];
  $('#home').hidden = true;
  $('#game').hidden = false;
  $('#solved').hidden = true;
  render();
  const cat = catFor(game); // assigned even when off, so turning cats on keeps this puzzle's cat
  if (catsOn()) startCats(cat);
  save();
}

function goHome() {
  closeMenu();
  stopCats();
  $('#game').hidden = true;
  $('#solved').hidden = true;
  $('#home').hidden = false;
  renderHome();
}

const isGiven = (i) => game.givens[i] !== '0';

// ───────────── editing ─────────────
function snapshot() {
  game.undo.push({ v: game.values.slice(), n: game.notes.slice() });
  if (game.undo.length > UNDO_LIMIT) game.undo.shift();
}

function commit(popCell) {
  hint = null;
  save();
  render(popCell);
  checkSolved();
}

function input(d) {
  if (!game || game.solved || selected == null || isGiven(selected)) return;
  notesMode ? toggleNote(d) : placeDigit(selected, d);
}

function placeDigit(i, d) {
  snapshot();
  if (game.values[i] === d) {
    game.values[i] = 0;
    commit();
    return;
  }
  game.values[i] = d;
  game.notes[i] = 0;
  for (const p of PEERS[i]) game.notes[p] &= ~bit(d);
  commit(i);
}

function toggleNote(d) {
  const i = selected;
  if (selected == null || isGiven(i) || game.values[i] || game.solved) return;
  snapshot();
  game.notes[i] ^= bit(d);
  commit();
}

function erase() {
  const i = selected;
  if (i == null || isGiven(i) || game.solved) return;
  if (!game.values[i] && !game.notes[i]) return;
  snapshot();
  game.values[i] = 0;
  game.notes[i] = 0;
  commit();
}

function undo() {
  if (!game || game.solved || !game.undo.length) return;
  const s = game.undo.pop();
  game.values = s.v;
  game.notes = s.n;
  commit();
}

function restart() {
  if (!confirm('Restart this puzzle? Your progress will be cleared.')) return;
  game.values = [...game.givens].map(Number);
  game.notes = new Array(81).fill(0);
  game.undo = [];
  selected = null;
  commit();
}

function checkSolved() {
  if (game.solved || game.values.some((v, i) => v !== game.solution[i])) return;
  game.solved = true;
  selected = null;
  stopCats();
  save();
  render();
  setTimeout(() => {
    $('#solved-sub').textContent = `${LEVELS[game.level]} puzzle done.`;
    const art = $('#solved-art');
    if (game.cat && catsOn()) {
      const img = new Image();
      img.className = 'card-cat';
      img.alt = '';
      img.src = game.cat;
      art.replaceChildren(img);
    } else art.textContent = '☕';
    $('#solved').hidden = false;
  }, 450);
}

// ───────────── hints ─────────────
function showHint() {
  if (!game || game.solved) return;
  const h = nextHint(game.values, game.solution);
  if (!h) return;
  if (h.kind === 'wrong') {
    hint = { steps: [{ text: "This number isn't right.", focus: [h.cell] }], cell: h.cell, action: 'erase' };
  } else if (h.kind === 'reveal') {
    hint = { steps: [{ text: `This one's tricky. This cell is ${h.digit}.`, type: 'place', cell: h.cell }], cell: h.cell, digit: h.digit, action: 'place' };
  } else {
    hint = { steps: h.steps, cell: h.cell, digit: h.digit, action: 'place' };
  }
  hint.step = 0;
  render();
  duckCats(); // the hint card covers the lower gap
}

function hintNext() {
  if (!hint) return;
  if (hint.step < hint.steps.length - 1) { hint.step++; render(); return; }
  const { cell, digit, action } = hint;
  selected = cell;
  hint = null;
  if (action === 'erase') erase(); else placeDigit(cell, digit);
}

function closeHint() { hint = null; render(); }

// ───────────── rendering ─────────────
function buildBoard() {
  const board = $('#board');
  for (let b = 0; b < 9; b++) {
    const box = document.createElement('div');
    box.className = 'box';
    for (const i of BOXES[b]) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.i = i;
      cell.setAttribute('role', 'gridcell');
      cell.innerHTML = '<span class="val"></span><div class="notes">' +
        '<span></span>'.repeat(9) + '</div>';
      cells[i] = cell;
      box.appendChild(cell);
    }
    board.appendChild(box);
  }
  board.addEventListener('pointerdown', (e) => {
    const c = e.target.closest('.cell');
    if (!c) return;
    selected = +c.dataset.i;
    if (hint) hint = null;
    render();
  });
}

function buildPad() {
  const pad = $('#pad');
  for (let d = 1; d <= 9; d++) {
    const btn = document.createElement('button');
    btn.className = 'num';
    btn.textContent = d;
    let timer = null, long = false;
    btn.addEventListener('pointerdown', () => {
      long = false;
      timer = setTimeout(() => { long = true; toggleNote(d); }, LONG_PRESS_MS);
    });
    const cancel = () => clearTimeout(timer);
    btn.addEventListener('pointerup', cancel);
    btn.addEventListener('pointerleave', cancel);
    btn.addEventListener('pointercancel', cancel);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('click', () => { if (!long) input(d); });
    padButtons[d] = btn;
    pad.appendChild(btn);
  }
}

function render(popCell) {
  if (!game) return;
  const { values, notes } = game;
  const step = hint ? hint.steps[hint.step] : null;
  const isLast = hint && hint.step === hint.steps.length - 1;

  const sel = hint ? null : selected;
  const selVal = sel != null ? values[sel] : 0;
  const peers = sel != null ? new Set(PEERS[sel]) : new Set();

  const unit = new Set(step?.unit || []);
  const focus = new Set(step?.focus || []);
  const target = step && step.type === 'place' ? step.cell : null;
  const strikes = new Map();
  for (const { cell, digit } of step?.elim || []) {
    strikes.set(cell, (strikes.get(cell) || 0) | bit(digit));
  }

  for (let i = 0; i < 81; i++) {
    const el = cells[i];
    const v = values[i];
    const conflict = v && !isGiven(i) && PEERS[i].some((p) => values[p] === v);
    el.className = 'cell' +
      (isGiven(i) ? ' given' : '') +
      (conflict ? ' conflict' : '') +
      (hint ? '' :
        (i === sel ? ' selected' : '') +
        (peers.has(i) ? ' peer' : '') +
        (selVal && v === selVal && i !== sel ? ' same' : '')) +
      (unit.has(i) ? ' hint-unit' : '') +
      (focus.has(i) ? ' hint-focus' : '') +
      (i === target ? ' hint-target' : '') +
      (i === popCell ? ' pop' : '');
    el.firstChild.textContent = v || '';
    const spans = el.lastChild.children;
    const strike = strikes.get(i) || 0;
    for (let d = 1; d <= 9; d++) {
      const s = spans[d - 1];
      const shown = !v && (notes[i] & bit(d) || strike & bit(d));
      s.textContent = shown ? d : '';
      s.className = !shown ? '' : (strike & bit(d)) ? 'strike' : (d === selVal ? 'match' : '');
    }
  }

  const counts = new Array(10).fill(0);
  for (const v of values) counts[v]++;
  for (let d = 1; d <= 9; d++) padButtons[d].classList.toggle('done', counts[d] >= 9);

  $('#notes').classList.toggle('on', notesMode);
  $('#cats').classList.toggle('off', !catsOn());
  $('#cats').setAttribute('aria-pressed', String(catsOn()));
  $('#cats-state').textContent = catsOn() ? 'on' : 'off';
  $('#notes-state').textContent = notesMode ? 'on' : 'off';
  $('#pad').classList.toggle('notes-mode', notesMode);

  $('#hint-card').hidden = !hint;
  if (hint) {
    $('#hint-text').textContent = step.text;
    $('#hint-progress').textContent = hint.steps.length > 1 ? `Step ${hint.step + 1} of ${hint.steps.length}` : '';
    $('#hint-next').textContent = !isLast ? 'Next' : hint.action === 'erase' ? 'Erase it' : `Fill in ${hint.digit}`;
  }
}

function renderHome() {
  for (const btn of document.querySelectorAll('.level')) {
    const g = store.games[btn.dataset.level];
    btn.querySelector('small').textContent = g && !g.solved ? 'Continue' : '';
  }
}

// ───────────── cats on/off ─────────────
// Saved with the rest of your progress; on unless you turn it off.
const catsOn = () => store.catsOn !== false;

function toggleCats() {
  store.catsOn = !catsOn();
  save();
  if (catsOn() && game && !game.solved) startCats(catFor(game));
  else stopCats();
  render();
}

// ───────────── menu ─────────────
function closeMenu() { $('#menu').hidden = true; }

// ───────────── wiring ─────────────
function wire() {
  for (const btn of document.querySelectorAll('.level')) {
    btn.addEventListener('click', () => bank && resumeOrStart(btn.dataset.level));
  }
  $('#back').addEventListener('click', goHome);
  $('#undo').addEventListener('click', undo);
  $('#erase').addEventListener('click', erase);
  $('#notes').addEventListener('click', () => { notesMode = !notesMode; render(); });
  $('#hint').addEventListener('click', () => (hint ? closeHint() : showHint()));
  $('#cats').addEventListener('click', toggleCats);
  $('#hint-next').addEventListener('click', hintNext);
  $('#hint-close').addEventListener('click', closeHint);
  $('#solved-new').addEventListener('click', () => newGame(game.level));
  $('#solved-home').addEventListener('click', goHome);

  $('#menu-btn').addEventListener('click', (e) => { e.stopPropagation(); $('#menu').hidden = !$('#menu').hidden; });
  document.addEventListener('click', (e) => { if (!e.target.closest('#menu')) closeMenu(); });
  $('#menu').addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.action;
    closeMenu();
    if (a === 'restart') restart();
    if (a === 'new' && confirm('Start a new puzzle? This one will be dropped.')) newGame(game.level);
  });

  document.addEventListener('keydown', (e) => {
    if ($('#game').hidden || !game) return;
    const k = e.key;
    if (k >= '1' && k <= '9') input(+k);
    else if (k === 'Backspace' || k === 'Delete' || k === '0') erase();
    else if (k === 'n' || k === 'N') { notesMode = !notesMode; render(); }
    else if (k === 'c' || k === 'C') toggleCats();
    else if ((k === 'z' && (e.metaKey || e.ctrlKey)) || k === 'u') undo();
    else if (k === 'h') (hint ? closeHint() : showHint());
    else if (k === 'Escape') closeHint();
    else if (k.startsWith('Arrow')) {
      const i = selected ?? 40;
      let r = rowOf(i), c = colOf(i);
      if (k === 'ArrowUp') r = (r + 8) % 9;
      if (k === 'ArrowDown') r = (r + 1) % 9;
      if (k === 'ArrowLeft') c = (c + 8) % 9;
      if (k === 'ArrowRight') c = (c + 1) % 9;
      selected = r * 9 + c;
      hint = null;
      render();
    } else return;
    e.preventDefault();
  });
}

/**
 * Offline support + updates. When a new version takes over while the app is open,
 * reload once so it shows right away (progress is saved on every move).
 * Also check for a new version whenever the app comes back to the foreground,
 * since iOS often resumes a home-screen app instead of relaunching it.
 */
async function setUpUpdates() {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return; // first install: nothing stale on screen
    reloading = true;
    // come back to the same puzzle after the reload, not the home screen
    if (game && !$('#game').hidden) sessionStorage.setItem(RESUME_KEY, game.level);
    location.reload();
  });
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reg.update().catch(() => {});
  });
}

async function init() {
  buildBoard();
  buildPad();
  wire();
  renderHome();
  [bank] = await Promise.all([fetch('puzzles.json').then((r) => r.json()), loadCats()]);
  const resume = sessionStorage.getItem(RESUME_KEY);
  if (resume && LEVELS[resume]) { sessionStorage.removeItem(RESUME_KEY); resumeOrStart(resume); }
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if ('serviceWorker' in navigator && !local) setUpUpdates();
  if (local) window.peekCat = peekNow;
}

init();
