// Solve every puzzle in the bank using only hints; fail if a hint is wrong
// or has to fall back to "reveal".  Run: node tools/test-hints.mjs
import { readFileSync } from 'node:fs';
import { nextHint } from '../site/js/solver.js';

const bank = JSON.parse(readFileSync(new URL('../site/puzzles.json', import.meta.url)));
let failures = 0;
for (const [level, puzzles] of Object.entries(bank)) {
  const stats = { reveal: 0, wrong: 0, maxSteps: 0, hints: 0 };
  for (const s of puzzles) {
    const values = [...s.slice(0, 81)].map(Number);
    const solution = [...s.slice(81)].map(Number);
    while (values.includes(0)) {
      const h = nextHint(values, solution);
      stats.hints++;
      if (h.kind === 'reveal') stats.reveal++;
      if (h.kind === 'wrong' || h.digit !== solution[h.cell]) { stats.wrong++; break; }
      if (h.steps) stats.maxSteps = Math.max(stats.maxSteps, h.steps.length);
      values[h.cell] = h.digit;
    }
  }
  if (stats.reveal || stats.wrong) failures++;
  console.log(`${level.padEnd(6)} ${puzzles.length} puzzles, ${stats.hints} hints, reveals: ${stats.reveal}, wrong: ${stats.wrong}, longest hint: ${stats.maxSteps} steps`);
}

// Wrong-number detection
const s = bank.easy[0];
const values = [...s.slice(0, 81)].map(Number);
const solution = [...s.slice(81)].map(Number);
const empty = values.indexOf(0);
values[empty] = (solution[empty] % 9) + 1;
const h = nextHint(values, solution);
if (h.kind !== 'wrong' || h.cell !== empty) { failures++; console.log('wrong-number detection FAILED'); }
else console.log('wrong-number detection ok');

process.exit(failures ? 1 : 0);
