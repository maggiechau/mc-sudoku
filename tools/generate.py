#!/usr/bin/env python3
"""Generate the puzzle bank, calibrated to NYT difficulty.

Rules (from grading NYT puzzles, Nov-Dec 2026):
  easy   - solvable with box scans alone (a number has one spot left in a 3x3 box),
           >=12 box scans open at the start, <=2 steps with only 1-2 open; 36-40 givens
  medium - needs pointing/claiming (no pairs), 1-3 steps with no single available,
           <=8 steps with no box scan open, <=6 harder singles (line scan or
           last-number-in-cell); 23-28 givens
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
from grader import BOXES, PEERS, TIER, Solver, count_solutions  # noqa: E402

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


def box_scans(s):
    """Cells a player can fill right now by box scanning alone (the easiest move to spot)."""
    found = set()
    for b in BOXES:
        for d in range(1, 10):
            spots = [i for i in b if d in s.c[i]]
            if len(spots) == 1:
                found.add(spots[0])
    return len(found)


def feel(g):
    """How a puzzle feels to play: open box scans at each step and how many harder singles it needs."""
    s = Solver(g)
    open_moves, harder = [], 0
    while 0 in s.g:
        open_moves.append(box_scans(s))
        name = s.step()
        if name is None:
            return None
        if name in ("hidden single (line)", "naked single"):
            harder += 1
    return {
        "start": open_moves[0],
        "thin": sum(1 for n in open_moves if n <= 2),
        "box_dry": sum(1 for n in open_moves if n == 0),
        "harder": harder,
    }


def easy_enough(g):
    f = feel(g)
    return f is not None and f["box_dry"] == 0 and f["harder"] == 0 and f["start"] >= 12 and f["thin"] <= 2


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
        f = feel(g)
        if f["box_dry"] <= 8 and f["harder"] <= 6:
            return "medium"
        return None
    if ((extra & SUBSETS and stuck >= 2) or stuck >= 4) and 22 <= givens <= 27:
        return "hard"
    return None


def make_easy(sol, g, rng, tries=30):
    """Add clues back to a singles-only puzzle until it has 36-40 givens and plays easy.
    Returns None if no mix of added clues gets there."""
    for _ in range(tries):
        target = rng.randint(36, 40)
        empties = [i for i in range(81) if g[i] == 0]
        rng.shuffle(empties)
        out = g[:]
        for i in empties:
            if sum(1 for v in out if v) >= target:
                break
            out[i] = sol[i]
        if easy_enough(out):
            return out
    return None


def worker(seed):
    rng = random.Random(seed)
    sol, g = minimal_puzzle(rng)
    level = classify(g)
    if level == "easy":
        g = make_easy(sol, g, rng)
        if g is None:
            return None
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
