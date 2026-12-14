# Sudoku

A small home-screen web app. Plain HTML/CSS/JS, no build step.

## Run locally

```bash
python3 -m http.server 8642 --directory site
```

Then open http://localhost:8642.

## Change colors

Every color is in [site/css/theme.css](site/css/theme.css). Edit, reload.

## Puzzles

`site/puzzles.json` is pre-generated and calibrated to NYT difficulty:

| Level | Rule |
|---|---|
| Easy | box scans only (a number has one spot left in a 3×3 box); 12+ of them open at the start, at most 2 steps with only 1–2 open; 36–40 givens |
| Medium | needs pointing/claiming (no pairs), 1–3 steps with no single available, at most 8 steps with no box scan and at most 6 harder singles (row/column scan or last number in a cell); 23–28 givens |
| Hard | needs a pair/triple, or 4+ stuck steps; never X-Wing or beyond; 22–27 givens |

Regenerate (300 per level, ~4 min) and check that hints can solve every puzzle:

```bash
python3 tools/generate.py 300
```

```bash
node tools/test-hints.mjs
```

`tools/grader.py` grades any puzzle: `python3 tools/grader.py <81 chars, . for blanks>`.

## Deploying

Bump `VERSION` in `site/sw.js` whenever you publish changes so installed phones pick them up.

## Cats

Each puzzle gets one cat. The board sits in the middle of the screen, and now and then the cat peeks into the gap above it (rising from behind the board) or below it (rising from behind the toolbar), or leans in from a screen edge. Tap it and it ducks away; it also ducks when a hint opens. The Solved card shows it too.

1. Drop photos (JPG, HEIC or PNG) into `photos/`. That folder is git-ignored, so originals never get published.
2. Cut the cats out (Apple's built-in subject lifting, macOS 14+):

```bash
swift tools/cutout.swift photos site/cats
```

This writes a transparent PNG per photo into `site/cats/` and rewrites `site/cats/cats.json`.

Each entry in `cats.json` can carry options. Hand-set ones survive re-running the script:

| Option | Set by | Effect |
|---|---|---|
| `"cut": ["left"]` | script | Where the photo frame clipped the cat. The app only peeks it from that screen edge, so the hard edge stays offscreen. A cat cut on both sides never peeks. |
| `"peek": false` | you | Only shows on the Solved card (e.g. upside-down cats, or shots from above). |
| `"exclude": true` | you | Never shown, and no cutout is written, so nothing gets published. |

While testing on localhost, `peekCat()` in the browser console makes the cat peek right away. Force a spot with `peekCat('top')`, `'bottom'`, `'left'`, `'right'`, `'left-below'` or `'right-below'`.
