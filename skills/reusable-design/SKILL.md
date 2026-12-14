---
name: reusable-design
description: Use when creating, editing or reviewing anything on a Claude Design canvas or Design System artifact (claude.ai artifact canvases, .dc.html artboards, dc-import, UI kits, components, tokens, variables, headings, type styles, logos, icons, fonts, images), and in any project that has a .design/manifest.json
---

# Reusable design

## Overview

A canvas has **one source of truth per concern**: the UI kit owns every component, the tokens own every value, text styles own every heading. Screens only *assemble*: they mount kit components with `<dc-import>`, colour and space with `var(--token)`, and set text with `class="t-…"`.

**Violating the letter of these rules is violating their spirit.** A "quick" inline button is a fork of the kit.

**The canvas's own conventions win.** If the existing kit does something differently from these references (state handling, prop names, file layout), follow the kit, so it stays one system. Mention the difference to the user, and migrate only when asked.

## Every task, in order

1. **Memory.** Read `.design/manifest.json` (project root). None? Run the `design-setup` skill (`/reusable-design:design-setup`), then come back here.
2. **Type rules.** Once per session, read the Design type's instructions and `format.md` (`describe_type`; slug in `manifest.types.design`). They still apply; this skill adds to them.
3. **Sync before any script or edit.** `get_artifact` the canvas. Its version equals `manifest.canvas.version` → the local copy is current; go on. Different (someone edited on the canvas, or another session published), or `manifest.canvas.version` missing or `null` (an older project, or a publish that never recorded it) → `list_files` and `node <plugin>/scripts/render-check.mjs <project> --hashes`, then `read_file` every `project/` file whose sha256 (first 8 characters) differs or is missing locally and write it over the local copy. `project/canvas.json` always comes fresh from the canvas, never from the local copy. Kit artboards on the canvas that the manifest lacks (or the reverse) mean hand edits: update the manifest, keep their edits. Then record the version in `manifest.canvas.version`. Once per session also `read_comments` on the canvas and mention new threads (`references/comments.md`); act on them only when asked. Never run `kit-layout.mjs` or `icons.mjs`, or publish, from an unsynced copy: it puts the user's canvas edits back.
4. **Inventory before markup.** For the screen you are about to write, list every UI element and text level it needs. Map each one:
   - in the kit → `<dc-import name="ui-…">`
   - missing → **add it to the kit first** (`references/kit-components.md`): its file or `part`, its demo frame under the category label, a row in its category frame, the manifest entry. Then import it
   - a value with no token → add the token first (`references/tokens.md`)
   - a heading level with no text style → add the style first
5. **Write the screen** from that map. Layout (flex or grid wrappers, sections) is screen markup; everything inside comes from the kit. Link it to the screens that exist (`references/states.md`, Links between screens), then add its states as `manifest.states` says: interactivity, state frames, or both.
6. **Lint, publish, remember, once per task.** Write every file of the task locally first. Then run `kit-layout.mjs` once, `node <plugin>/scripts/lint-canvas.mjs <root>/project` once (the publish hook runs it too and blocks on errors), and publish every changed file in one `publish_files` call. Never publish file by file. Then update the manifest: components, tokens, assets, `usedBy`, decisions, `canvas.version`.
7. **Check by the size of the task.**
   - **Small change** (copy, a token, a variant, moving frames, fixing a lint error): the publish lint is the whole check. No render check.
   - **A finished complex task** (a new screen or screen set, a new kit category, breakpoint frames, a restyle): one `node <plugin>/scripts/render-check.mjs <project> --only <changed files>` at the end, never after each file.
   - **The full `design-check` skill** (every screen at every breakpoint, a11y, evidence): after the first build of a screen set, and when the user asks for checks, review or final polish (`/reusable-design:design-check`).

## Hand-off to code

After the first screen set is built and checked, and whenever the user asks for a hand-off, write `.design/HANDOFF.md` in the project from `templates/HANDOFF.md`, filling in the product, canvas link and token folder. It is a short brief for whoever builds the real app; keep it current when screens are added.

## Big builds in parallel

When one task adds 3 or more independent kit categories or screens and the Agent tool is available, give each to a subagent. Its brief: the manifest, the kit files it may import, `references/kit-components.md` (and `states.md`, `breakpoints.md` when they apply), the look, and the rule to write files locally only: no publish, no `kit-layout.mjs`, no manifest edits. It returns its file list, the manifest entries to add (as a JSON fragment in its reply), any `kit.css` rules it needs (as a CSS block in its reply, never written into `kit.css` itself), and the icons it needs. Screens it writes for a page not yet in `canvas.json` are linted with `lint-canvas.mjs <file> --page <page id>`, so kit scope is checked before the merge. The main session then adds the icons in one `icons.mjs --add` call, appends the `kit.css` blocks, merges the manifest, runs layout, lint and one publish, and one render check for the whole batch. Pieces that import each other go to the same subagent.

## Quick reference

| Need | Do | Never |
|---|---|---|
| Button, field, card, nav, tabs, row… | `<dc-import name="ui-button" variant="primary" label="Save" hint-size="auto,44px"></dc-import>` | copy its markup, `<button style=…>` in a screen |
| Variant or state | an `enum` or `boolean` prop on the kit component | a near-copy component (`ui-button-2`) |
| Colour, space, radius, shadow | `var(--token)` | hex, `rgb()`, `white`/`black` in an artboard |
| Heading or body text | `<h2 class="t-h2">` | inline `font-size`/`font-weight`/`font-family` |
| Logo, photo, icon, font from the web | download, `upload_asset`, `/_blob/` url (`references/assets.md`) | a remote URL or `data:` URI |
| Imagery nobody supplied | generate it with the plugin's `generate_images` tool (or `scripts/gen-image.mjs`), OpenAI or Nano Banana at `draft`/`standard`, keys from the plugin config; cut-outs with `--transparent`, `--cut` or `--remove-bg`; report the spend after each run (`references/images.md`) | `high`/`max` or `--final` unless the user asked for final polish, text inside images, keys in files |
| A look the brief names (liquid glass, cyber neon, brutalist) | tokens + `kit.css` surfaces, and `look.allow` in the manifest (`references/anti-slop.md`) | inline one-off effects |
| Kit file name | `ui-<name>.dc.html`, or `ui-<category>.dc.html` + `part` (per `kit.storage`), beside the screens (flat) | subfolders, capitals |
| Kit page | per category: a `title1` label, the demo frames row, the category frame (all components, all variants) under it | one undivided sheet |
| Hover, focus, disabled, empty, loading… | the `state` prop on kit components, the `view` prop on screens, frames per `manifest.states` (`references/states.md`) | a copied screen per state |
| A kit component reports a click or selection | an `on-select`/`on-change` callback prop; the screen owns the data | data or selection stored inside the kit component |
| Kit page positions | `node <plugin>/scripts/kit-layout.mjs <project>` | hand-placed `x`,`y` |
| "Show me 6 heroes", explore directions, alternatives | the `design-brainstorm` skill: `bs-*` variants on the Brainstorm page, pick, then rebuild the pick kit-first | variants drawn on the screens page, sketch markup copied into a screen |
| An icon | `<dc-import name="ui-icon" icon="cart">`; a missing one: `node <plugin>/scripts/icons.mjs <project> --search <term>` then `--add <name>`; your own SVG: `--custom <name>=<file.svg>`; another set: `--set <set>` (`references/kit-components.md`, Icons) | a hand-drawn `<svg>`/path anywhere outside the generated `ui-icon`, emoji |
| Another company's logo (payment method, card, coin, bank, store, sign-in, integration), a country | the real logo through `ui-brand`: `node <plugin>/scripts/brand-logos.mjs <project> --add visa,paypal`; a brand in no set: its SVG from the brand's own site, `--add name=file.svg`; a country: its flag, `--flags lv,si` (`references/logos.md`) | an icon-set glyph (card, coin, bank), the name in a coloured box, a redrawn logo, a two-letter country chip |
| A real photo, a site's own images, a missing brand logo or icon from the web | `node <plugin>/scripts/find-asset.mjs <project> logo|photo|icon|page <query>`, look at the contact sheet, then `pick <n> --as <name>` (`references/finding-assets.md`) | an image URL hotlinked from a page, a scaled-up favicon, a watermarked or paid stock image |
| The product's own logo | its real logo from the brand materials or the product's site; with none, a well-set wordmark (`references/logos.md`) | an invented clip-art mark (bolt, shield, globe, sparkle, blob) |
| Mobile, tablet, desktop | the widths in `manifest.breakpoints`: breakpoint frames `<screen>.mobile.dc.html` importing the screen, fluid inline layout, `@media` only in `kit.css`, `meta.responsive` text sizes (`references/breakpoints.md`) | a copied screen per width, a fixed-px page root |
| Boolean prop | `disabled="{{ yes }}"` with `yes: true` in `renderVals()` | `disabled="false"` (a string) |

## Publishing safely

- Every publish names `base_version` from the last result. On a 409 conflict, `get_artifact`, re-read what changed, and retry; never publish over a version you have not seen.
- Stage files to publish inside this project (`.design/canvas/project/…`), never in a shared temp folder; scratch scripts go in `.design/tmp/`.
- After a publish, check its result lists your files and write its version to `manifest.canvas.version`, so the next sync can skip the file comparison. `list_files` only when the version moved (the result is huge on big canvases).

## Where things go

- Apps (phone, tablet) are fixed-size frames: phone 390×844, tablet 834×1194. Websites and consoles are fluid `expand: "fill"` pages. No fake status bars or device bezels unless asked.
- Screens are placed by `node <plugin>/scripts/kit-layout.mjs <project>`. It reads `manifest.screens` (`page`, `flow`, `frames`) and lays out each flow as a labelled row block: each screen followed by its state frames. Kit blocks are placed the same way.

Taken from the manifest; never guess.
- `kitScope: "canvas"`: one kit for every page. `"page"`: each page has its own kit, files `ui-<page>-<name>.dc.html`, and its screens import only their own kit. `"layered"`: a shared base kit plus one kit per product area (landing, dashboard…); see `references/kit-components.md`, Layered kits. Each page's kit is `manifest.pages[].kit`; the lint's `kit-scope` rule blocks an import from a kit the file's page does not use.
- `kitPlacement: "own-page"`: kit artboards live on the kit's page. `"same-page"`: a kit row at the top of the screens' page under a `title1` note "UI kit", with the screens below it.
- `scope: "multi"`: one canvas page per project, listed in `manifest.pages`.

## Red flags: stop and go back to step 4

- "It's only one button, faster inline."
- "This screen needs a slightly different card." That's a variant prop.
- "I'll add it to the kit later."
- "The token doesn't exist, so a hex just this once."
- "A heading size tweak for this hero." Add a `t-display` style.
- "dc-import is unproven, so I'll inline it." It is the documented reuse mechanism (format.md, Child DCs).
- Any `font-size` on an `h1`–`h6`, any colour literal, any `<button>`/`<input>` in a non-`ui-` file.

## Anti-slop

Before every publish, check `references/anti-slop.md`. The linter warns on most of it (`scripts/slop-rules.json`); a warning is fixed unless the user asked for that thing.

## Memory

`.design/manifest.json` is the design memory (`references/manifest.md`). Update it in the same turn as any change to the kit, the tokens, the assets, the pages or a decision. The SessionStart hook loads a summary of it into every new session.
