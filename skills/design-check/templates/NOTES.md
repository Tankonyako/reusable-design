# <theme>: <what was checked> (<DATE>)

Canvas: <url> (version <id>). Change: <one line, or "full check">.

**Result:** PASS | FAIL | PARTIAL

**Not done / not checked:** <list, or "nothing">

## How

`render-check.mjs <project> <flags>`, lint and a11y scripts, widths <list>.

## Checks

| Step | Check | Result |
|---|---|---|
| sync | local copy matches the canvas (`list_files` vs `--hashes`) | pass |
| 01 | <artboard> @<width>: <checks> | pass |

## Looked at

| Screenshot | Images | Type | Rhythm | Phone | Components |
|---|---|---|---|---|---|
| `01-<artboard>-<width>.png` | ok, or what is wrong | ok | ok | ok / n/a | ok / n/a |

## Fixed

- <what, in which file>

## Evidence

- `01-<artboard>-<width>.png`: <what it shows>
- `meta.json`, `report.md`: full run output

## Findings

<anything surprising, with the cause when known>
