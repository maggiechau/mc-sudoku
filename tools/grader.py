#!/usr/bin/env python3
"""Human-style Sudoku grader.

Solves a puzzle by always applying the *easiest* available technique, and
reports which techniques were needed. A puzzle's difficulty = hardest
technique required. Also checks the solution is unique.

Usage: python3 grader.py PUZZLE [PUZZLE ...]
  PUZZLE = 81 chars, digits 1-9, '.' or '0' for blanks.
  Or: python3 grader.py -f file.txt   (one puzzle per line, optional "label: " prefix)
"""
import sys
from itertools import combinations

# ---------- geometry ----------
ROWS = [[r * 9 + c for c in range(9)] for r in range(9)]
COLS = [[r * 9 + c for r in range(9)] for c in range(9)]
BOXES = [[(br * 3 + r) * 9 + bc * 3 + c for r in range(3) for c in range(3)]
         for br in range(3) for bc in range(3)]
UNITS = ROWS + COLS + BOXES
UNIT_NAMES = [f"row {i+1}" for i in range(9)] + [f"col {i+1}" for i in range(9)] + [f"box {i+1}" for i in range(9)]
CELL_UNITS = [[u for u in UNITS if i in u] for i in range(81)]
PEERS = [set(x for u in CELL_UNITS[i] for x in u) - {i} for i in range(81)]
row_of = lambda i: i // 9
col_of = lambda i: i % 9
box_of = lambda i: (i // 27) * 3 + (i % 9) // 3

# Technique tiers (name -> tier). Tier is what maps to Easy/Medium/Hard.
TECHNIQUES = [
    ("hidden single (box)", 1),
    ("hidden single (line)", 1),
    ("naked single", 1),
    ("pointing / claiming", 2),
    ("naked pair", 2),
    ("hidden pair", 2),
    ("naked triple", 2),
    ("hidden triple", 3),
    ("x-wing", 3),
    ("xy-wing", 3),
    ("naked quad", 3),
    ("swordfish", 4),
    ("xyz-wing", 4),
    ("hidden quad", 4),
]
TIER = dict(TECHNIQUES)
TIER_LABEL = {0: "trivial", 1: "Easy (singles only)", 2: "Medium (pairs/pointing)",
              3: "Hard (x-wing / xy-wing / triples)", 4: "Expert (swordfish etc.)",
              9: "Beyond (needs chains/guessing)"}


def parse(s):
    s = [ch for ch in s if ch in "0123456789."]
    assert len(s) == 81, f"expected 81 cells, got {len(s)}"
    return [0 if ch in ".0" else int(ch) for ch in s]


# ---------- brute force (uniqueness check) ----------
def count_solutions(grid, limit=2):
    g = grid[:]
    cands = [None] * 81

    def options(i):
        used = {g[p] for p in PEERS[i]}
        return [d for d in range(1, 10) if d not in used]

    def rec():
        best, best_opts = -1, None
        for i in range(81):
            if g[i] == 0:
                o = options(i)
                if not o:
                    return 0
                if best_opts is None or len(o) < len(best_opts):
                    best, best_opts = i, o
                    if len(o) == 1:
                        break
        if best == -1:
            return 1
        n = 0
        for d in best_opts:
            g[best] = d
            n += rec()
            if n >= limit:
                break
        g[best] = 0
        return n

    return rec()


# ---------- logical solver ----------
class Solver:
    def __init__(self, grid):
        self.g = grid[:]
        self.c = [set() if v else set(range(1, 10)) for v in grid]
        for i, v in enumerate(grid):
            if v:
                for p in PEERS[i]:
                    self.c[p].discard(v)
        self.log = []  # (technique, detail)

    def place(self, i, d):
        self.g[i] = d
        self.c[i] = set()
        for p in PEERS[i]:
            self.c[p].discard(d)

    def eliminate(self, cells, digits):
        changed = False
        for i in cells:
            if self.g[i] == 0:
                before = len(self.c[i])
                self.c[i] -= set(digits)
                changed |= len(self.c[i]) != before
        return changed

    # --- tier 1 ---
    def hidden_single(self, units, name):
        for u in units:
            for d in range(1, 10):
                spots = [i for i in u if d in self.c[i]]
                if len(spots) == 1:
                    self.place(spots[0], d)
                    return True
        return False

    def naked_single(self):
        for i in range(81):
            if self.g[i] == 0 and len(self.c[i]) == 1:
                self.place(i, next(iter(self.c[i])))
                return True
        return False

    # --- tier 2 ---
    def pointing_claiming(self):
        for b in BOXES:
            for d in range(1, 10):
                spots = [i for i in b if d in self.c[i]]
                if len(spots) < 2:
                    continue
                rs = {row_of(i) for i in spots}
                cs = {col_of(i) for i in spots}
                if len(rs) == 1 and self.eliminate([x for x in ROWS[rs.pop()] if x not in b], [d]):
                    return True
                if len(cs) == 1 and self.eliminate([x for x in COLS[cs.pop()] if x not in b], [d]):
                    return True
        for line in ROWS + COLS:
            for d in range(1, 10):
                spots = [i for i in line if d in self.c[i]]
                if len(spots) < 2:
                    continue
                bs = {box_of(i) for i in spots}
                if len(bs) == 1 and self.eliminate([x for x in BOXES[bs.pop()] if x not in line], [d]):
                    return True
        return False

    def naked_subset(self, n):
        for u in UNITS:
            empties = [i for i in u if self.g[i] == 0 and 2 <= len(self.c[i]) <= n]
            for combo in combinations(empties, n):
                digits = set().union(*(self.c[i] for i in combo))
                if len(digits) == n:
                    others = [i for i in u if i not in combo]
                    if self.eliminate(others, digits):
                        return True
        return False

    def hidden_subset(self, n):
        for u in UNITS:
            where = {d: [i for i in u if d in self.c[i]] for d in range(1, 10)}
            live = [d for d in range(1, 10) if 2 <= len(where[d]) <= n]
            for ds in combinations(live, n):
                cells = set().union(*(where[d] for d in ds))
                if len(cells) == n:
                    changed = False
                    for i in cells:
                        extra = self.c[i] - set(ds)
                        if extra:
                            self.c[i] -= extra
                            changed = True
                    if changed:
                        return True
        return False

    # --- fish ---
    def fish(self, n):
        for d in range(1, 10):
            for base, cover, pos in ((ROWS, COLS, col_of), (COLS, ROWS, row_of)):
                lines = []
                for idx, line in enumerate(base):
                    spots = [i for i in line if d in self.c[i]]
                    if 2 <= len(spots) <= n:
                        lines.append((idx, {pos(i) for i in spots}))
                for combo in combinations(lines, n):
                    covers = set().union(*(s for _, s in combo))
                    if len(covers) == n:
                        base_idx = {idx for idx, _ in combo}
                        targets = [i for ci in covers for i in cover[ci]
                                   if (row_of(i) if base is ROWS else col_of(i)) not in base_idx]
                        if self.eliminate(targets, [d]):
                            return True
        return False

    # --- wings ---
    def xy_wing(self):
        bivalue = [i for i in range(81) if len(self.c[i]) == 2]
        for pivot in bivalue:
            x, y = sorted(self.c[pivot])
            wings = [w for w in bivalue if w in PEERS[pivot]]
            for a, b in combinations(wings, 2):
                ca, cb = self.c[a], self.c[b]
                for p, q in ((x, y), (y, x)):
                    # a = {p, z}, b = {q, z}
                    if p in ca and q in cb and q not in ca and p not in cb:
                        za, zb = ca - {p}, cb - {q}
                        if za == zb and len(za) == 1:
                            z = next(iter(za))
                            if z in (x, y):
                                continue
                            targets = PEERS[a] & PEERS[b] - {pivot}
                            if self.eliminate(targets, [z]):
                                return True
        return False

    def xyz_wing(self):
        for pivot in range(81):
            if len(self.c[pivot]) != 3:
                continue
            pc = self.c[pivot]
            wings = [w for w in PEERS[pivot] if len(self.c[w]) == 2 and self.c[w] <= pc]
            for a, b in combinations(wings, 2):
                if self.c[a] | self.c[b] == pc and self.c[a] != self.c[b]:
                    z = next(iter(self.c[a] & self.c[b]))
                    targets = PEERS[pivot] & PEERS[a] & PEERS[b]
                    if self.eliminate(targets, [z]):
                        return True
        return False

    def step(self):
        """Apply the easiest technique that makes progress. Returns its name or None."""
        steps = [
            ("hidden single (box)", lambda: self.hidden_single(BOXES, "box")),
            ("hidden single (line)", lambda: self.hidden_single(ROWS + COLS, "line")),
            ("naked single", self.naked_single),
            ("pointing / claiming", self.pointing_claiming),
            ("naked pair", lambda: self.naked_subset(2)),
            ("hidden pair", lambda: self.hidden_subset(2)),
            ("naked triple", lambda: self.naked_subset(3)),
            ("hidden triple", lambda: self.hidden_subset(3)),
            ("x-wing", lambda: self.fish(2)),
            ("xy-wing", self.xy_wing),
            ("naked quad", lambda: self.naked_subset(4)),
            ("swordfish", lambda: self.fish(3)),
            ("xyz-wing", self.xyz_wing),
            ("hidden quad", lambda: self.hidden_subset(4)),
        ]
        for name, fn in steps:
            if fn():
                return name
        return None

    def singles_available(self):
        """How many cells could be filled right now with singles alone (a 'breathing room' metric)."""
        n = set()
        for i in range(81):
            if self.g[i] == 0 and len(self.c[i]) == 1:
                n.add(i)
        for u in UNITS:
            for d in range(1, 10):
                spots = [i for i in u if d in self.c[i]]
                if len(spots) == 1:
                    n.add(spots[0])
        return len(n)

    def solve(self):
        counts = {}
        breathing = []
        while 0 in self.g:
            if self.g.count(0) and any(len(self.c[i]) == 0 for i in range(81) if self.g[i] == 0):
                return False, counts, breathing
            breathing.append(self.singles_available())
            name = self.step()
            if name is None:
                return False, counts, breathing
            counts[name] = counts.get(name, 0) + 1
        return True, counts, breathing


def grade(puzzle_str):
    grid = parse(puzzle_str)
    givens = sum(1 for v in grid if v)
    nsol = count_solutions(grid)
    s = Solver(grid)
    solved, counts, breathing = s.solve()
    tier = max((TIER[k] for k in counts), default=0) if solved else 9
    placements = [b for b in breathing if b > 0]
    return {
        "givens": givens,
        "unique": nsol == 1,
        "solutions": nsol,
        "solved_logically": solved,
        "tier": tier,
        "label": TIER_LABEL[tier],
        "techniques": counts,
        "min_singles_available": min(placements) if placements else 0,
        "avg_singles_available": round(sum(placements) / len(placements), 1) if placements else 0,
        "stuck_points": sum(1 for b in breathing if b == 0),
    }


def main(argv):
    items = []
    if argv[:1] == ["-f"]:
        for line in open(argv[1]):
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            label, _, p = line.rpartition(":")
            items.append((label.strip() or f"#{len(items)+1}", p.strip()))
    else:
        items = [(f"#{i+1}", p) for i, p in enumerate(argv)]
    for label, p in items:
        r = grade(p)
        print(f"== {label}")
        print(f"   givens: {r['givens']}   unique: {r['unique']}   solved by logic: {r['solved_logically']}")
        print(f"   grade:  {r['label']}")
        print(f"   steps where a single was NOT available (had to use a harder technique): {r['stuck_points']}")
        print(f"   singles available per step: min {r['min_singles_available']}, avg {r['avg_singles_available']}")
        tech = ", ".join(f"{k} x{v}" for k, v in sorted(r["techniques"].items(), key=lambda kv: TIER[kv[0]]))
        print(f"   techniques: {tech}")


if __name__ == "__main__":
    main(sys.argv[1:])
