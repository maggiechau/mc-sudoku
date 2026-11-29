// Human-style solver used for hints. Mirrors tools/grader.py (up to the
// techniques our puzzle bank actually needs), but explains each step.

export const ROWS = [...Array(9)].map((_, r) => [...Array(9)].map((_, c) => r * 9 + c));
export const COLS = [...Array(9)].map((_, c) => [...Array(9)].map((_, r) => r * 9 + c));
export const BOXES = [...Array(9)].map((_, b) => {
  const br = Math.floor(b / 3) * 3, bc = (b % 3) * 3;
  return [...Array(9)].map((_, k) => (br + Math.floor(k / 3)) * 9 + bc + (k % 3));
});
const UNITS = [
  ...ROWS.map((cells, i) => ({ cells, name: `row ${i + 1}` })),
  ...COLS.map((cells, i) => ({ cells, name: `column ${i + 1}` })),
  ...BOXES.map((cells, i) => ({ cells, name: `box ${i + 1}` })),
];
const BOX_UNITS = UNITS.slice(18);
const LINE_UNITS = UNITS.slice(0, 18);

export const rowOf = (i) => Math.floor(i / 9);
export const colOf = (i) => i % 9;
export const boxOf = (i) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);

export const PEERS = [...Array(81)].map((_, i) => {
  const s = new Set([...ROWS[rowOf(i)], ...COLS[colOf(i)], ...BOXES[boxOf(i)]]);
  s.delete(i);
  return [...s];
});

const ALL = 0b1111111110; // bits 1..9
const bit = (d) => 1 << d;
const has = (mask, d) => (mask & bit(d)) !== 0;
const digitsOf = (mask) => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => has(mask, d));
const popcount = (m) => digitsOf(m).length;
const list = (xs) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

function* combos(arr, k, start = 0, acc = []) {
  if (acc.length === k) { yield acc.slice(); return; }
  for (let i = start; i < arr.length; i++) { acc.push(arr[i]); yield* combos(arr, k, i + 1, acc); acc.pop(); }
}

/** True candidates for each empty cell, from placed values only. */
export function computeCandidates(values) {
  const cand = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) {
    if (values[i]) continue;
    let m = ALL;
    for (const p of PEERS[i]) if (values[p]) m &= ~bit(values[p]);
    cand[i] = m;
  }
  return cand;
}

// ---- techniques: each returns a step or null ----

function hiddenSingle(cand, units) {
  for (const u of units) {
    for (let d = 1; d <= 9; d++) {
      const spots = u.cells.filter((i) => has(cand[i], d));
      if (spots.length === 1) {
        return {
          type: 'place', cell: spots[0], digit: d, unit: u.cells,
          text: `Look at ${u.name}. There's only one spot where ${d} can go.`,
        };
      }
    }
  }
  return null;
}

function nakedSingle(cand, values) {
  for (let i = 0; i < 81; i++) {
    if (!values[i] && popcount(cand[i]) === 1) {
      const d = digitsOf(cand[i])[0];
      return {
        type: 'place', cell: i, digit: d, unit: PEERS[i],
        text: `This cell's row, column and box already use every number except ${d}.`,
      };
    }
  }
  return null;
}

function eliminations(cand, cells, digits) {
  const out = [];
  for (const i of cells) for (const d of digits) if (has(cand[i], d)) out.push({ cell: i, digit: d });
  return out;
}

function pointing(cand) {
  for (let b = 0; b < 9; b++) {
    const box = BOXES[b];
    for (let d = 1; d <= 9; d++) {
      const spots = box.filter((i) => has(cand[i], d));
      if (spots.length < 2) continue;
      const rs = new Set(spots.map(rowOf)), cs = new Set(spots.map(colOf));
      for (const [set, lines, word] of [[rs, ROWS, 'row'], [cs, COLS, 'column']]) {
        if (set.size !== 1) continue;
        const li = [...set][0];
        const targets = lines[li].filter((i) => !box.includes(i));
        const elim = eliminations(cand, targets, [d]);
        if (elim.length) {
          const line = lines[li];
          return {
            type: 'elim', elim, focus: spots, unit: [...box, ...line],
            check: (c) => box.every((i) => !has(c[i], d) || line.includes(i)),
            text: `In box ${b + 1}, ${d} can only go in ${word} ${li + 1}. So ${d} can't go anywhere else in ${word} ${li + 1}.`,
          };
        }
      }
    }
  }
  for (const u of LINE_UNITS) {
    for (let d = 1; d <= 9; d++) {
      const spots = u.cells.filter((i) => has(cand[i], d));
      if (spots.length < 2) continue;
      const bs = new Set(spots.map(boxOf));
      if (bs.size !== 1) continue;
      const b = [...bs][0];
      const targets = BOXES[b].filter((i) => !u.cells.includes(i));
      const elim = eliminations(cand, targets, [d]);
      if (elim.length) {
        return {
          type: 'elim', elim, focus: spots, unit: [...u.cells, ...BOXES[b]],
          check: (c) => u.cells.every((i) => !has(c[i], d) || boxOf(i) === b),
          text: `In ${u.name}, ${d} can only go inside box ${b + 1}. So ${d} can't go anywhere else in box ${b + 1}.`,
        };
      }
    }
  }
  return null;
}

function nakedSubset(cand, values, n) {
  const word = n === 2 ? 'two' : 'three';
  for (const u of UNITS) {
    const empties = u.cells.filter((i) => !values[i] && popcount(cand[i]) >= 2 && popcount(cand[i]) <= n);
    for (const combo of combos(empties, n)) {
      const mask = combo.reduce((m, i) => m | cand[i], 0);
      if (popcount(mask) !== n) continue;
      const ds = digitsOf(mask);
      const elim = eliminations(cand, u.cells.filter((i) => !combo.includes(i)), ds);
      if (elim.length) {
        return {
          type: 'elim', elim, focus: combo, unit: u.cells,
          check: (c) => popcount(combo.reduce((m, i) => m | c[i], 0)) === n,
          text: `In ${u.name}, these ${word} cells can only hold ${list(ds)}. So ${list(ds)} can't go anywhere else in ${u.name}.`,
        };
      }
    }
  }
  return null;
}

function hiddenPair(cand) {
  for (const u of UNITS) {
    const where = {};
    for (let d = 1; d <= 9; d++) where[d] = u.cells.filter((i) => has(cand[i], d));
    const live = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => where[d].length === 2);
    for (const [a, b] of combos(live, 2)) {
      if (where[a][0] !== where[b][0] || where[a][1] !== where[b][1]) continue;
      const cells = where[a];
      const keep = bit(a) | bit(b);
      const elim = [];
      for (const i of cells) for (const d of digitsOf(cand[i] & ~keep)) elim.push({ cell: i, digit: d });
      if (elim.length) {
        return {
          type: 'elim', elim, focus: cells, unit: u.cells,
          check: (c) => u.cells.every((i) => cells.includes(i) || (!has(c[i], a) && !has(c[i], b))),
          text: `In ${u.name}, ${a} and ${b} can only go in these two cells. So these cells can't hold anything else.`,
        };
      }
    }
  }
  return null;
}

const SINGLES = [
  (c, v) => hiddenSingle(c, BOX_UNITS),
  (c, v) => hiddenSingle(c, LINE_UNITS),
  (c, v) => nakedSingle(c, v),
];
const ELIMS = [
  (c, v) => pointing(c),
  (c, v) => nakedSubset(c, v, 2),
  (c, v) => hiddenPair(c),
  (c, v) => nakedSubset(c, v, 3),
];

function isSingle(cand, cell, digit) {
  if (!has(cand[cell], digit)) return false;
  if (popcount(cand[cell]) === 1) return true;
  return [ROWS[rowOf(cell)], COLS[colOf(cell)], BOXES[boxOf(cell)]]
    .some((u) => u.filter((i) => has(cand[i], digit)).length === 1);
}

/** Replay elimination steps; false if any step's pattern no longer holds. */
function replay(values, steps) {
  const cand = computeCandidates(values);
  for (const st of steps) {
    if (!st.check(cand)) return null;
    for (const { cell, digit } of st.elim) cand[cell] &= ~bit(digit);
  }
  return cand;
}

/** Drop elimination steps the final placement doesn't depend on. */
function prune(values, steps, final) {
  let kept = steps.slice();
  for (let k = kept.length - 1; k >= 0; k--) {
    const trial = kept.filter((_, j) => j !== k);
    const cand = replay(values, trial);
    if (cand && isSingle(cand, final.cell, final.digit)) kept = trial;
  }
  return kept;
}

/**
 * Next hint for the current board. Always ends with a placement:
 *   { kind: 'wrong', cell }                         - a filled-in number is incorrect
 *   { kind: 'place', cell, digit, steps: [...] }    - reasoning steps, last one places a digit
 *   { kind: 'reveal', cell, digit }                 - beyond our techniques (shouldn't happen with our bank)
 */
export function nextHint(values, solution) {
  for (let i = 0; i < 81; i++) {
    if (values[i] && values[i] !== solution[i]) return { kind: 'wrong', cell: i };
  }
  const cand = computeCandidates(values);
  const steps = [];
  for (let guard = 0; guard < 50; guard++) {
    for (const t of SINGLES) {
      const s = t(cand, values);
      if (s) return { kind: 'place', cell: s.cell, digit: s.digit, steps: [...prune(values, steps, s), s] };
    }
    let progressed = false;
    for (const t of ELIMS) {
      const s = t(cand, values);
      if (s) {
        for (const { cell, digit } of s.elim) cand[cell] &= ~bit(digit);
        steps.push(s);
        progressed = true;
        break;
      }
    }
    if (!progressed) break;
  }
  let best = -1;
  for (let i = 0; i < 81; i++) {
    if (!values[i] && (best < 0 || popcount(cand[i]) < popcount(cand[best]))) best = i;
  }
  return best < 0 ? null : { kind: 'reveal', cell: best, digit: solution[best] };
}
