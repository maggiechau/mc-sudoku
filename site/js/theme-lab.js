// Theme lab: live-edit the colors in css/theme.css against a mock board.
import { BOXES } from './solver.js';

const DRAFT_KEY = 'mc-sudoku:theme-draft';
const $ = (s) => document.querySelector(s);

// ───────── presets (partial overrides on top of theme.css) ─────────
const PRESETS = {
  'Espresso': {},  // = theme.css as shipped
  'Latte': {
    '--bg': '#F7F1E8', '--text': '#4A3628', '--text-muted': '#9A8574',
    '--board-bg': '#FFFCF6', '--line-thin': '#E6DAC7', '--line-thick': '#7A5A44',
    '--given': '#4A3628', '--entered': '#B9875E', '--note': '#97806D', '--error': '#C0584A',
    '--selected': '#F0DFC0', '--peer': '#F6EDDC', '--same-digit': '#E8D1A8', '--note-match': '#B9875E',
    '--hint-unit': '#F1E7D4', '--hint-focus': '#DCE8D2', '--hint-target': '#BCD5AA',
    '--button-bg': '#FFFCF6', '--button-text': '#4A3628', '--button-border': '#E6DAC7',
    '--button-active': '#7A5A44', '--button-active-text': '#FFFCF6',
    '--accent': '#8C6649', '--card-bg': '#FFFCF6',
  },
  'Oat & Cocoa': {
    '--bg': '#ECE3D3', '--text': '#3A2618', '--text-muted': '#8A715D',
    '--board-bg': '#F8F2E7', '--line-thin': '#D3C2A8', '--line-thick': '#4B2E1E',
    '--given': '#3A2618', '--entered': '#A0522D', '--note': '#806654', '--error': '#B23A3A',
    '--selected': '#EBCF9C', '--peer': '#EFE4CF', '--same-digit': '#E0BD84', '--note-match': '#A0522D',
    '--hint-unit': '#E6D9C1', '--hint-focus': '#D3DFC0', '--hint-target': '#AFC78F',
    '--button-bg': '#F8F2E7', '--button-text': '#3A2618', '--button-border': '#D3C2A8',
    '--button-active': '#4B2E1E', '--button-active-text': '#F8F2E7',
    '--accent': '#5C3A26', '--card-bg': '#F8F2E7',
  },
  'Mocha (dark)': {
    '--bg': '#241912', '--text': '#F1E6D6', '--text-muted': '#B39A84',
    '--board-bg': '#33251C', '--line-thin': '#4A3729', '--line-thick': '#8A6A52',
    '--given': '#F4EADB', '--entered': '#E0A970', '--note': '#BFA289', '--error': '#E77B6B',
    '--selected': '#6A4B33', '--peer': '#3E2E23', '--same-digit': '#5A402C', '--note-match': '#F0BC82',
    '--hint-unit': '#43342A', '--hint-focus': '#3F5638', '--hint-target': '#5E7F4E', '--hint-strike': '#E77B6B',
    '--button-bg': '#33251C', '--button-text': '#F1E6D6', '--button-border': '#4A3729',
    '--button-active': '#F1E6D6', '--button-active-text': '#241912',
    '--accent': '#E0A970', '--accent-text': '#241912', '--card-bg': '#33251C',
    '--scrim': 'rgba(0, 0, 0, 0.5)', '--shadow': '0 8px 30px rgba(0, 0, 0, 0.45)',
  },
};

// ───────── mock board ─────────
// digit = given, a–i = entered 1–9, . = empty
const GRID = [
  '8...7.9.2',
  '.e.4...1.',
  '6....13..',
  '..7.5..8.',
  '3..9..c..',
  '.1......6',
  '..4.8..5.',
  '.2.......',
  '..e6..7..',
];
const NOTES = { 2: [1, 2, 5], 19: [4, 7, 8], 50: [2, 5, 9], 66: [4, 6], 67: [1, 4], 69: [4, 9], 71: [2, 4] };
const STRIKES = { 66: [4], 67: [4] };
const SELECTED = 10;
const HINT_UNIT = [...BOXES[8], ...[...Array(9)].map((_, c) => 63 + c)];
const HINT_FOCUS = [69, 71];
const HINT_TARGET = 60;

function buildMock() {
  const values = [], given = [];
  GRID.join('').split('').forEach((ch, i) => {
    if (ch >= '1' && ch <= '9') { values[i] = +ch; given[i] = true; }
    else if (ch >= 'a' && ch <= 'i') { values[i] = ch.charCodeAt(0) - 96; given[i] = false; }
    else values[i] = 0;
  });
  const r = (i) => Math.floor(i / 9), c = (i) => i % 9, b = (i) => Math.floor(i / 27) * 3 + Math.floor(c(i) / 3);
  const isPeer = (i) => i !== SELECTED && (r(i) === r(SELECTED) || c(i) === c(SELECTED) || b(i) === b(SELECTED));
  const peersOf = (i) => [...Array(81).keys()].filter((j) => j !== i && (r(j) === r(i) || c(j) === c(i) || b(j) === b(i)));
  const selVal = values[SELECTED];

  const board = $('#board');
  for (let bx = 0; bx < 9; bx++) {
    const box = document.createElement('div');
    box.className = 'box';
    for (const i of BOXES[bx]) {
      const v = values[i];
      const conflict = v && !given[i] && peersOf(i).some((p) => values[p] === v);
      const cls = ['cell'];
      if (given[i]) cls.push('given');
      if (conflict) cls.push('conflict');
      if (i === SELECTED) cls.push('selected');
      else if (isPeer(i)) cls.push('peer');
      if (v && v === selVal && i !== SELECTED) cls.push('same');
      if (HINT_UNIT.includes(i)) cls.push('hint-unit');
      if (HINT_FOCUS.includes(i)) cls.push('hint-focus');
      if (i === HINT_TARGET) cls.push('hint-target');
      const cell = document.createElement('div');
      cell.className = cls.join(' ');
      const notes = NOTES[i] || [];
      const strikes = STRIKES[i] || [];
      cell.innerHTML = `<span class="val">${v || ''}</span><div class="notes">${
        [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
          if (v || !notes.includes(d)) return '<span></span>';
          const k = strikes.includes(d) ? 'strike' : d === selVal ? 'match' : '';
          return `<span class="${k}">${d}</span>`;
        }).join('')}</div>`;
      box.appendChild(cell);
    }
    board.appendChild(box);
  }
  const pad = $('#pad');
  pad.classList.add('notes-mode');
  for (let d = 1; d <= 9; d++) {
    const btn = document.createElement('button');
    btn.className = 'num' + (d === 8 ? ' done' : '');
    btn.textContent = d;
    pad.appendChild(btn);
  }
}

// ───────── variables panel ─────────
let source = '';     // theme.css text
let defaults = {};   // name -> value from theme.css
let current = {};    // name -> value now
const rows = {};

const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v);

function parseTheme(text) {
  const items = [];
  for (const line of text.split('\n')) {
    const g = line.match(/^\s*\/\*\s*([a-z][^*]*?)\s*\*\/\s*$/i);
    if (g) { items.push({ group: g[1] }); continue; }
    const m = line.match(/--([\w-]+):\s*([^;]+);\s*(?:\/\*\s*(.*?)\s*\*\/)?/);
    if (m) items.push({ name: `--${m[1]}`, value: m[2].trim(), label: m[3] || m[1] });
  }
  return items;
}

function apply(name, value, { persist = true } = {}) {
  current[name] = value;
  document.documentElement.style.setProperty(name, value);
  const row = rows[name];
  if (row) {
    if (isHex(value)) row.color.value = value.toLowerCase();
    row.text.value = value;
    row.el.classList.toggle('changed', value.toLowerCase() !== defaults[name].toLowerCase());
  }
  if (persist) saveDraft();
}

function saveDraft() {
  const diff = Object.fromEntries(Object.entries(current).filter(([k, v]) => v !== defaults[k]));
  localStorage.setItem(DRAFT_KEY, JSON.stringify(diff));
}

/** Full theme.css text with the current values. Also readable from devtools. */
function themeCSS() {
  return source.replace(/(--([\w-]+):\s*)([^;]+)(;)/g, (all, pre, name, val, semi) => {
    const v = current[`--${name}`];
    return v ? pre + v + semi : all;
  });
}
window.themeCSS = themeCSS;

function buildPanel(items) {
  const host = $('#vars');
  for (const it of items) {
    if (it.group) {
      if (/THEME|every color|Cream|Tweak/i.test(it.group)) continue;
      const h = document.createElement('h3');
      h.textContent = it.group;
      host.appendChild(h);
      continue;
    }
    const el = document.createElement('div');
    el.className = 'row';
    const color = document.createElement('input');
    color.type = 'color';
    const text = document.createElement('input');
    text.type = 'text';
    text.spellcheck = false;
    const label = document.createElement('div');
    label.className = 'label';
    label.innerHTML = `${it.label}<small>${it.name}</small>`;
    if (!isHex(it.value)) color.style.visibility = 'hidden';
    color.addEventListener('input', () => apply(it.name, color.value));
    text.addEventListener('change', () => apply(it.name, text.value.trim()));
    el.append(color, text, label);
    host.appendChild(el);
    rows[it.name] = { el, color, text };
  }
}

function buildPresets() {
  const host = $('#presets');
  for (const [name, overrides] of Object.entries(PRESETS)) {
    const btn = document.createElement('button');
    const full = { ...defaults, ...overrides };
    btn.innerHTML = `<i style="background:${full['--bg']}"></i><i style="background:${full['--line-thick']}"></i><i style="background:${full['--entered']}"></i>${name}`;
    btn.addEventListener('click', () => {
      for (const [k, v] of Object.entries(full)) apply(k, v, { persist: false });
      saveDraft();
    });
    host.appendChild(btn);
  }
}

function toast(msg) {
  $('#toast').textContent = msg;
  setTimeout(() => ($('#toast').textContent = ''), 1800);
}

async function init() {
  buildMock();
  source = await fetch('css/theme.css', { cache: 'no-store' }).then((r) => r.text());
  const items = parseTheme(source);
  for (const it of items) if (it.name) defaults[it.name] = it.value;
  current = { ...defaults };
  buildPanel(items);
  buildPresets();
  const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}');
  for (const k of Object.keys(defaults)) apply(k, draft[k] ?? defaults[k], { persist: false });

  $('#copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(themeCSS()); toast('Copied'); } catch { toast('Copy failed — ask Claude to save it'); }
  });
  $('#reset').addEventListener('click', () => {
    for (const k of Object.keys(defaults)) apply(k, defaults[k], { persist: false });
    localStorage.removeItem(DRAFT_KEY);
    toast('Reset');
  });
}

init();
