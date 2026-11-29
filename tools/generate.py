#!/usr/bin/env python3
"""Generate the puzzle bank, calibrated to NYT difficulty.

Rules (from grading NYT puzzles, Nov 2026):
  easy   - singles only, 36-40 givens
  medium - needs pointing/claiming (no pairs), 1-3 steps with no single available, 23-28 givens
  hard   - still no X-Wing or beyond, but needs a pair/triple with >=2 stuck steps,
           or has >=4 stuck steps; 22-27 givens

Usage: python3 tools/generate.py [COUNT_PER_LEVEL]   (default 300)
Writes site/puzzles.json as {"easy": ["<puzzle81><solution81>", ...], ...}
"""
import json
import os
import random
import sys
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(__file__))
from grader import PEERS, TIER, Solver, count_solutions  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "site", "puzzles.json")
SUBSETS = {"naked pair", "hidden pair", "naked triple"}


def full_grid(rng):
    g = [0] * 81

    def rec(i=0):
        if i == 81:
            return True
        ds = list(range(1, 10))
        rng.shuffle(ds)
        used = {g[p] for p in PEERS[i]}
        for d in ds:
            if d not in used:
                g[i] = d
                if rec(i + 1):
                    return True
        g[i] = 0
        return False

    rec()
    return g


def minimal_puzzle(rng):
    sol = full_grid(rng)
    g = sol[:]
    cells = list(range(81))
    rng.shuffle(cells)
    for i in cells:
        v, g[i] = g[i], 0
        if count_solutions(g) != 1:
            g[i] = v
    return sol, g


def analyse(g):
    s = Solver(g)
    solved, counts, breathing = s.solve()
    if not solved:
        return None
    tier = max((TIER[k] for k in counts), default=0)
    stuck = sum(1 for b in breathing if b == 0)
    return tier, counts, stuck


def classify(g):
    a = analyse(g)
    if a is None:
        return None
    tier, counts, stuck = a
    givens = sum(1 for v in g if v)
    if tier <= 1:
        return "easy"
    if tier != 2:
        return None
    extra = {k for k in counts if TIER[k] == 2}
    if extra == {"pointing / claiming"} and 1 <= stuck <= 3 and 23 <= givens <= 28:
        return "medium"
    if ((extra & SUBSETS and stuck >= 2) or stuck >= 4) and 22 <= givens <= 27:
        return "hard"
    return None


def make_easy(sol, g, rng):
    """Add clues back to a singles-only puzzle until it has 36-40 givens."""
    target = rng.randint(36, 40)
    empties = [i for i in range(81) if g[i] == 0]
    rng.shuffle(empties)
    g = g[:]
    for i in empties:
        if sum(1 for v in g if v) >= target:
            break
        g[i] = sol[i]
    return g


def worker(seed):
    rng = random.Random(seed)
    sol, g = minimal_puzzle(rng)
    level = classify(g)
    if level == "easy":
        g = make_easy(sol, g, rng)
    if level is None:
        return None
    enc = lambda grid: "".join(str(v) for v in grid)
    return level, enc(g) + enc(sol)


def main():
    per_level = int(sys.argv[1]) if len(sys.argv) > 1 else 300
    bank = {"easy": [], "medium": [], "hard": []}
    seen = set()
    seed = 1
    with Pool() as pool:
        while any(len(v) < per_level for v in bank.values()):
            batch = range(seed, seed + 400)
            seed += 400
            for res in pool.imap_unordered(worker, batch, chunksize=8):
                if res is None:
                    continue
                level, s = res
                if s[:81] in seen or len(bank[level]) >= per_level:
                    continue
                seen.add(s[:81])
                bank[level].append(s)
            print({k: len(v) for k, v in bank.items()}, f"tried {seed - 1}", flush=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as f:
        json.dump(bank, f, separators=(",", ":"))
    print("wrote", os.path.relpath(OUT))


if __name__ == "__main__":
    main()
