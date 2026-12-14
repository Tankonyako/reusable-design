# Screenshot fallback

For when `render-check.mjs` cannot run (no Chrome or Chromium on the machine). It looks at the canvas through the session's browser tools; they cannot run scripts inside the artboards (a sandboxed frame on another origin), so this check is screenshots only and measures nothing. Say in the report that the fallback was used.

## Browser

1. The built-in browser (`mcp__Claude_Browser__*`) when the session has it; Claude in Chrome (`mcp__claude-in-chrome__*`) when the user asks for Chrome or the built-in one is missing.
2. Open the canvas URL (`manifest.canvas.url`). "Sign in to view this page" means that browser is not signed in to claude.ai: show the pane (`mcp__ccd_view__show_pane` with `preview`) and ask the user to sign in there once, then carry on. Never type credentials.
3. No browser tools at all: say the visual check was skipped and do the Design type's source-reading check instead ("Checking a new canvas").

## Addresses

`<canvas url>#play-<path>` plays one screen at the browser's width. `#artboard-<path>` shows a frame on the canvas, `#page-<id>` a page. `<path>` is the file path without `.dc.html`, every character other than letters, digits, `_` and `-` replaced by `-` (`Main.mobile.dc.html` → `Main-mobile`).

## Steps

Widths wider than the browser pane are scaled down to fit, and a scaled view does not scroll. So the frame's own width is checked on the canvas, and narrower widths in play view.

1. **Each screen at its own width, on the canvas.** Navigate to `#artboard-<path>` (no viewport emulation): the whole frame shows at fit zoom; screenshot it. For detail, open the canvas zoom menu (the `%` button, top right), choose 100%, and pan with the scroll wheel (down, and left/right). The built-in browser's `zoom` action only crops, it does not magnify. Canvas keys: `N` next artboard, `Shift+N` previous, `Shift+1` fit all, `Shift+2` zoom to selection.
2. **Narrower breakpoints, in play view.** For every fluid screen and every `manifest.breakpoints` width narrower than the pane (mobile 390 always; tablet 834 only if the pane is wider): `resize_window` with that `width` and its height (390×844, 834×1194), then navigate to `#play-<path>` so it lays out fresh. Wait 4 s, screenshot at scale 0.45 to 0.6. Scroll 10 ticks, wait 2 s, screenshot, until the page ends (the scrollbar at the bottom, or the same picture twice). A blank view after a scroll is the frame still rendering: wait 2 s and take it again; it is never a fault by itself. Click and scroll positions are in the screenshot's coordinate frame, which the tool reports. A width the pane cannot show unscaled is checked through its breakpoint frame on the canvas (step 1) instead.
3. **Fixed screens** (phone, tablet apps): `#play-<path>` at their own size, one screenshot, plus scrolling when the screen scrolls.
4. **State and breakpoint frames**: on the canvas, `#artboard-<path>`, one screenshot each. A state frame that looks the same as its screen is a fault (the `view` prop is not reaching it).
5. **Kit page**: `#page-<kit page id>`, `Shift+1`, then each category frame (`N` steps through them).
6. **Canvas pages**: `Shift+1` on each page: overlapping frames, colliding labels, frames cut off at the bottom or ending in empty ground.
7. Reset the viewport (`resize_window` preset `desktop`) and close any tab you opened.

## Faults

- Text clipped, past its box or the frame, or overlapping other text.
- A sideways scroll at phone width; a row that doesn't wrap.
- A header or toolbar that wraps into several rows at phone width (it needs a compact form, `breakpoints.md` in the reusable-design references).
- A display heading over 5 lines at phone width (it needs a `meta.responsive` size, `breakpoints.md`).
- Images stretched, cropped through the subject, missing or showing alt text.
- A `{{hole}}` or `undefined` shown as text; an empty area that should hold content.
- Low contrast you can see (text on photos, glass, tinted bands).
- A frame whose content stops short (empty ground at the bottom) or is cut off: its `h` in `canvas.json` is wrong. Set it to the content's height (scroll position at the end of play view, plus the top), re-run `kit-layout.mjs`.
- Frames or labels overlapping on the canvas.
- Slop the linter cannot see: same-looking cards in a row, a hero with nothing to look at, centred text everywhere (`anti-slop.md`).

## Fixing

Fix real faults only, in the source, in one pass and one publish (lint runs on publish). Then look again at the views you changed, once. Keep the copy and the type scale unless text cannot fit otherwise.

## Report

One line per screen and breakpoint: clean, fixed (what), or left (what and why). Say which browser was used, or that the check was skipped.
