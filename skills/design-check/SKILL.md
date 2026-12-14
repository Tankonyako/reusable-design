---
name: design-check
description: "Check a Claude Design canvas for real: lint, accessibility, kit reuse, and every screen rendered locally in headless Chrome at each breakpoint with measured faults and screenshots saved as evidence. Use after the first build of a screen set, when asked to check, review, verify or polish a design, or for final checks."
argument-hint: "[screens or pages to check]"
---

# Design check

`/design-check [screens]`: check the named screens (default: everything in `manifest.screens` plus the kit), fix what is wrong, save evidence, report. Load the `reusable-design` skill first; `*.md` names below are in its `references/` folder, `<plugin>` is the plugin's root.

"Done" means rendered and measured, not only read. Run it once after the first build of a screen set, on request, at "final checks" or polish. Not after every small edit.

## 1. Fresh copy

Run the sync from the `reusable-design` skill (step 3): `get_artifact`, and when its version equals `manifest.canvas.version` the local copy is current, so skip to step 2. Otherwise `list_files` the canvas, then `node <plugin>/scripts/render-check.mjs <project> --hashes`: both print sha256 per file, so compare the first 8 characters, for paths under `project/` only: `list_files` also lists the type's own files (runtime, bundles, references), which are not part of the design. Every file that differs or exists only on the canvas: `read_file` it into `<root>/project/` before anything else, because someone edited it by hand; keep their edits. The checks below run on the local copy, so it must be 1:1 with the canvas.

## 2. Source scripts

- `node <plugin>/scripts/lint-canvas.mjs <root>/project`: colours, controls drawn outside the kit, inline heading sizes, imports, slop, `kit-redraw`.
- `node <plugin>/scripts/a11y-check.mjs <root>/project`: token contrast pairs in every theme, `alt`, button and link names, field labels, click handlers on `div`/`span`, small text, kit targets, heading order, `lang`.

## 3. Render check

```
node <plugin>/scripts/render-check.mjs <project> [--only Main,menu] [--fix-heights] [--stretch 1.35] [--theme render] [--date _scratch] [--no-shots] [--compare <evidence folder>]
```

It renders the local copy the way the canvas does: a local server serves `<root>/project/`, `support.js` is a local runtime for the `.dc.html` format, `/_blob/` images come from the files `manifest.assets` names, and headless Chrome holds each artboard at its canvas size. Each fluid screen also runs at every `manifest.breakpoints` width its breakpoint wrappers do not cover; a wrapper runs only at its own width. `--only` takes stems or prefixes (`--only bs-hero` covers `bs-hero-a`…`f`); a run that matches nothing fails. A full run replaces the day's screenshots and report; an `--only` run writes to `<theme>/only/` instead, so the full report stays whole. Frames over 2400 px are captured in segments and joined, and a Chrome command that gets no answer within 60 s fails that step and the run moves on. Nothing opens claude.ai, so no sign-in and no bot check. Measured against 130 live artboards it matches 1:1: the same size in 129 (one is 1 px off from rounding), a median of 0.3% of pixels different, all glyph antialiasing.

| Checks per artboard × width (a `false` fails the step) | Warnings |
|---|---|
| `rendered`, `rightSize`, `noHorizontalScroll`, `nothingPastTheEdge`, `noClippedText`, `noRawHoles`, `imagesLoad`, `fontsLoad`, `noScriptErrors`, `frameShowsAllContent` (own size), `matchesCompared` (with `--compare`) | low contrast of rendered text, tap targets under 44 px on phone screens, a frame taller than its content |

- Evidence goes to `.design/checks/<DD-MM-YY>/<theme>/`: one PNG per step, `meta.json`, `report.md`. Exit code 1 on any failure.
- Screenshot names are `NN-<stem>-<width>.png`: `NN` is the step number, the stem is the file name without `.dc.html` with every character other than letters, digits, `_` and `-` turned into `-` (`ui-topbar.mobile` at 390 → `01-ui-topbar-mobile-390.png`). `meta.json` lists each step's shots.
- **Phone width, every check**: also run `render-check.mjs <project> --stretch 1.35` on the phone-width frames (`--only` the `.mobile` wrappers, or every screen of a phone app). Stretched copy can push a phone header past 390 px, which the normal run cannot show. Its evidence goes to `stretch/` (`stretch/only/` with `--only`).
- `--only` takes file names or stems (`Main.mobile`, `ui-cat-lido`); a name also matches its breakpoint and continuation frames (`landing-events.mobile` takes `landing-events.mobile-2`).
- `--fix-heights` writes every measured content height that does not fit into `canvas.json` and the file's `$preview` height, instead of guessing frame heights by hand; run `kit-layout.mjs` after it, then publish. It only raises heights; empty ground below the content stays a warning to fix by hand.
- State frames (`manifest.screens.<f>.frames`, or `--` in the name) run only at their own width. A phone page split into `<screen>.mobile` and `<screen>.mobile-2` is judged as one page: each part passes when the series shows all of it.
- `--compare <folder>`: diffs every screenshot with the same-named one in an earlier evidence folder and saves `diff-*.png` (changed pixels red). Use it after a fix to see that only what you meant to change moved.
- `frameShowsAllContent` false: the note gives the content height; set that `h` in `canvas.json` and re-run `kit-layout.mjs`.
- "empty ground below the content": the frame is taller than its last element (text, image, control); lower `h` to the number given plus the section's bottom padding. A root with `min-height: 100vh` does not hide this.
- `imagesLoad` false on a `/_blob/` image: the asset has no local file in `manifest.assets`; add its `file`.
- `noScriptErrors` false: a `renderVals()` threw or a `dc-import` names a missing file; the canvas breaks the same way.
- No Chrome on the machine: use the screenshot fallback in `visual-check.md` (this folder) and say so.

## 3b. Themes and longer copy (full checks, final polish)

- **Every theme**: when `tokens.json` has more than one colour theme, run `render-check.mjs <project> --theme <id>` for each theme after the first; it sets `data-theme` on the page, so the dark theme is really rendered. Look at its screenshots too.
- **Longer copy**: `render-check.mjs <project> --stretch 1.35` over every frame (phone width already ran in step 3) lengthens every text by about a third, as a translation (Ukrainian, German) does, and measures again. Text that clips or overflows there gets room now (wrap, `min-width: 0`, no fixed widths on text boxes), not when the translation lands.
- **Kit upkeep**: `node <plugin>/scripts/kit-usage.mjs <project>` lists kit components no screen uses and tokens and text styles nothing references. Report them; remove one only when the user agrees (a component may be waiting for a screen not built yet).

## 4. Look at the evidence (required)

The scripts measure boxes; they cannot see a bad picture. Open with Read, at least: every screen at its own width and at phone width when it has one, every state frame once, and each kit category frame after a kit change. A passing step on a blank or broken picture is a failure.

For each screenshot opened, answer these and write the answers into `NOTES.md` (Looked at): the list is the check, so a screen with no answers was not looked at.

1. **Images**: is any photo used twice on one page, or a photo that shows nothing (an empty sheet, a blank desk, generic stock unrelated to the copy)? Is anything stretched or cropped through a face or the product? (`image-repeat` in the lint finds repeats in one file; across a page's imported sections only your eye does.)
2. **Type**: a font from another role inside running text (a mono font for dates in a sentence, a display face in body copy), a display heading over 5 lines, widows in headlines, text over a busy image without a scrim.
3. **Rhythm**: three or more sections in a row with the same layout, a row of identical cards, a hero with nothing to look at, empty ground at the bottom, sections that crowd each other (`anti-slop.md`).
4. **Phone width**: header wrapping into rows, buttons squeezed into a column of one-word lines, horizontal scroll, tap targets that look under 44 px.
5. **Components**: a visible focus outline of `var(--focus-ring)` passing 3:1, disabled looks disabled, errors named in text, every state frame visibly different from the base screen.

Each "yes" is a finding: fix it in step 5 (an image problem means a new or different image, which is a cost: say so) or list it as not done.

## 5. Fix

- **Directly**: layout faults, lint errors, missing names, labels and `alt`, heading order, kit redraws (import the kit component, adding a variant first if needed), frame heights.
- **Ask first**: a token colour change, which changes the brand. Propose the nearest passing value (same hue, adjusted lightness) with its ratio, apply it on a yes.
- One publish of all changed files, `kit-layout.mjs` if frames moved, then `render-check.mjs --only <changed>` once.

## 6. Notes and report

1. Write `NOTES.md` in the evidence folder from `templates/NOTES.md`: what was checked, result, what is not done.
2. Record the date and result in `manifest.checks` (`manifest.md`).
3. Report in a few lines: the evidence folder, passed/failed counts, what you fixed, what is left and why.
