---
name: design-brainstorm
description: "Explore design directions on a temporary Brainstorm page of a Claude Design canvas: several genuinely different variants of one section or screen side by side, without the kit-reuse rules, still free of AI slop. Use when asked to brainstorm, explore options, try directions, show alternatives, or generate N variants of a hero, page, section or component."
argument-hint: "[what to explore] [how many variants]"
---

# Design brainstorm

`/design-brainstorm <topic> [count]`: draw `count` variants (default 4; the user's number wins) of one thing, such as "6 variants of the hero", on the canvas's Brainstorm page, let the user pick, then build the pick properly. Load the `reusable-design` skill first; `*.md` names below are in its `references/` folder, `<plugin>` is the plugin's root.

The Brainstorm page is a sketchbook. Kit reuse is optional there; quality and slop rules are not.

## What changes on the Brainstorm page

| Rule | On the Brainstorm page |
|---|---|
| Import kit components, never redraw them | optional: draw freely, import what already fits |
| Colours only from tokens | literals allowed, so a variant can try a palette the tokens lack |
| Headings only through `t-*` classes | inline sizes allowed |
| Icons through `ui-icon` | preferred; a drawn icon is a warning, not an error |
| Anti-slop rules (`anti-slop.md`) | **still apply**: badges, eyebrows, filler copy, three-card rows, purple gradients are cut |
| Emoji, lorem ipsum, broken imports, `sc-for` in tables | still errors |
| Real copy from the brief, real or generated images | still required, at the tier `images.md` gives the slot (`standard` for a hero or full-width photo, `draft` for thumbnails) |

The user can lift slop rules for a round by asking ("try gradients", "go neon"): record those rule ids in the round's `allow`, as a requested look does (`anti-slop.md`, Requested looks). Background blur (a `backdrop-filter` panel or a blurred photo behind content) is fine whenever the user wants it, built with a blur value and something real behind it to blur.

## Steps

1. **Memory and canvas.** Read the manifest and `canvas.json` as every task does. No manifest? Run `design-setup` first: variants still use the project's fonts, brief and images.
2. **Brief the round.** Name what is explored (the topic), the frame size (the screen's main width; a hero is `1440×900` on a website, `390×844` on a phone app) and the count. Brainstorm boards are fixed-size (no `expand`), one size per round, so the render check shows them only at that size; a variant at another width is its own board in the same round. Write each variant's idea in one line before drawing: what makes it different.
3. **Make them actually different.** Each variant changes structure, not paint: layout and composition (split, full-bleed photo, type-only, editorial grid, product in context), type scale and family pairing, image treatment, density and rhythm. Two variants that differ only in colour count as one. Keep one variant close to the current design when one exists, so the user can compare. Live readings or prices a variant shows (a water temperature, today's sessions) are product data: believable sample values, marked once as sample, never invented marketing claims.
4. **Files.** Flat in `<root>/project/`, named `bs-<topic>-<letter>.dc.html` (`bs-hero-a`, `bs-hero-b`…). Each links `tokens.css` and `kit.css` like any artboard and may import kit files as siblings. Each board in `canvas.json` gets `"page": "brainstorm"` and a `title` with the letter and idea ("B · Split photo, serif headline").
5. **Manifest.** Add the round under `brainstorm` (`manifest.md`): `page`, and per round `id`, `topic`, `files`, optional `cols` and `allow`. The first round also adds `{"id": "brainstorm", "name": "Brainstorm", "role": "brainstorm"}` to `manifest.pages`. Then `node <plugin>/scripts/kit-layout.mjs <project>`: it adds the Brainstorm page when missing, a `title1` label per round and the variants in rows (2 columns, 3 for more than 4 variants).
6. **Lint, render, publish.** `lint-canvas.mjs` (zero errors; warnings are slop to fix unless the round allows them), then `render-check.mjs <project> --only bs-<topic>` (a prefix: it covers every variant) and fix overflow, then one `publish_files` with the new files and `canvas.json`. Send the user the render-check screenshots so they can compare in chat.
7. **Ask which one.** Up to 3 variants: AskUserQuestion, one option per variant (its letter and one-line idea) plus "Another round"; its Other field takes a mix. More variants than that do not fit its 4 options, so list each letter and idea in the reply with the screenshots and ask for a letter, a mix ("B's layout with D's timetable") or another round. Nobody to answer: stop after step 6 and report.
8. **Build the pick properly.** The pick is a sketch, not the result. Rebuild it on the real screen with the kit-first rules: missing components go into the kit first, new colours become tokens (a colour change in existing tokens needs the user's yes), headings get text styles. Then the screen's states and breakpoints as usual, and `design-check`. Record `picked` (and the screen it went to) on the round.
9. **Clean up on request only.** Brainstorm files stay until the user asks to clear them. Clearing: `publish_files` with `remove` for the round's files and its label note out of `canvas.json`, then drop the round from the manifest. Leave the page when other rounds remain.

## Common mistakes

- Six colourways of one layout. Change the structure.
- Brainstorm markup copied into a real screen. Rebuild the pick with kit components.
- Skipping slop rules because "it's only a sketch". The user judges the sketch; slop in it skews the pick.
- Variants at different sizes. One frame size per round, so they compare side by side.
