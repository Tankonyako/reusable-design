# Breakpoints

`manifest.breakpoints` lists the widths the design is shown at, set during setup:

| id | width | default for |
|---|---|---|
| `desktop` | 1440 | websites, web apps, dashboards |
| `tablet` | 834 | |
| `mobile` | 390 | phone apps |

A website defaults to `["desktop"]`, a phone app to `["mobile"]`. Setup asks, and the hand-over says what was chosen, so the user can change it.

## How a page responds

A frame's width is the page's viewport, so CSS reacts to the frame. A `data-props` tweak cannot resize a frame, so a breakpoint is a frame of its own, never a copy of the screen. Play view follows the browser window, so every width can also be seen there without frames.

- Inline styles stay fluid without media queries: `grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr))`, `flex-wrap: wrap`, `padding-inline: clamp(16px, 5vw, 64px)`, `max-width` containers.
- `@media` rules live only in `kit.css` (a kit component's compact form, a layout helper class such as `.k-split`) and in `tokens.css` (generated). Never in a screen's `<helmet>`.
- Text styles get smaller sizes at phone width from `tokens.json` `meta.responsive` (`tokens.md`); `tokens-css.mjs` turns them into a media block. The display and h1 styles always get one when `mobile` or `tablet` is listed.
- Every kit component that lays out a row (nav bar, toolbar, tabs, footer, filter bar) has a compact form under the smallest listed width, in `kit.css`: a nav bar collapses to the logo, the main action and a menu button; tabs scroll sideways; a footer stacks. A media query reacts to the frame, not to a narrow box inside it, so the compact form gets a frame of its own: a wrapper `ui-<component>.mobile.dc.html` that only imports the component, a board 390 wide, listed in that component's manifest entry as `"sizes": ["ui-<component>.mobile.dc.html"]`. `kit-layout.mjs` places it right after the component's demo frame.
- **Page sections that change layout** (a split that stacks, a three-column band that becomes one) use layout helper classes in `kit.css`, such as `.k-split`, `.k-band`, `.k-wrap`, each built from tokens with its own `@media` rule and listed under the kit's `surfaces` in the manifest. A section whose content is a whole composition (a hero with photo and panel) becomes a kit component with a variant prop instead.
- **Content that only belongs on wide frames** (a decorative photo, a side illustration): one helper class, `.k-wide-only { }` with `@media (max-width: <smallest listed width + 1>px) { .k-wide-only { display: none } }`, in `kit.css`, listed in `surfaces`. Never hide real content this way.
- Touch targets stay 44 px at every width.

## Breakpoint frames

For a fluid screen and each listed width other than the screen's own (desktop pages are 1440 wide):

- a wrapper artboard `<screen>.<id>.dc.html` (`Main.mobile.dc.html`) containing only `<dc-import name="<screen>" device="<id>" hint-size="100%,<h>px"></dc-import>` inside a fluid root with the screen's head links, like a state frame. The screen reads `device` (an enum of the listed ids, no `default` in `data-props`, unset means its own width) only to pick link targets: with `device="mobile"` its links go to the other phone frames (`topup.mobile.dc.html`) when they exist, else to the screen. Layout still follows the frame width, never the prop;
- a `boards` entry with `w` = the width, `h` = the page's height at that width, `title` "<Screen title> · Mobile", `expand: "fill"`. Start with `h` 8000 (the canvas's limit), run the render check, then set `h` to the content height it reports (the empty-ground warning gives it);
- listed in `manifest.screens[<screen>].sizes`. `kit-layout.mjs` places them right after the screen, before its state frames.

State frames stay at the screen's own width unless the user asks for them at other widths. The render check renders a wrapper only at its own width, and a screen only at widths its wrappers do not cover.

### Heights on the canvas

- A frame is at most 8000 px tall; the canvas clamps a taller `h`. A phone page longer than that gets a second wrapper, `<screen>.mobile-2.dc.html`, whose import (with the same `device`) sits inside `<div style="margin-top: -7900px">` so it shows the rest of the page with a 100 px overlap. List both in `sizes`. Never cut content to fit.
- `vh` in a frame is the frame's height, and a page frame is as tall as the whole page, so `92vh` makes a hero thousands of pixels tall. Size heroes with `clamp(560px, 62vw, 900px)` or fixed px. `min-height: 100vh` belongs only on a phone app screen's root, whose frame is the device height.

Phone apps with `tablet` listed: the screen root is `width: 100%; min-height: 100vh`, the screen's board is 390×844, and the wrapper's board is 834×1194.
