# States: interactive, separate frames, or both

Chosen at setup and stored as `manifest.states`:

| `states` | Kit components | Screens |
|---|---|---|
| `interactive` | live hover/focus/press via handlers; the category frame shows the default state of each variant | `"is_interactive": true`; controls work (tabs switch, filters filter, links go to other screens) |
| `frames` | the category frame shows **every state of every component** as static rows | one static frame per important screen state |
| `both` | live behaviour **and** state rows in the category frame | interactive screens **and** state frames |

## Kit components: one `state` prop, styled from `kit.css`

Pointer and keyboard states are **CSS**, not JS. The kit has one stylesheet, `project/ds/<folder>/kit.css`, linked in every artboard right after `tokens.css`. Each interactive component's look lives there as classes built only from tokens. Every state is written twice: once as the real pseudo-class, once as a forcing class.

```css
.k-btn{display:inline-flex;align-items:center;gap:var(--space-2);min-height:44px;padding:0 var(--space-4);border-radius:var(--radius-md);border:1px solid transparent;font:inherit;cursor:pointer}
.k-btn--primary{background:var(--accent);color:var(--on-accent)}
.k-btn--primary:hover,.k-btn--primary.is-hover{background:var(--accent-hover)}
.k-btn--primary:active,.k-btn--primary.is-active{background:var(--accent-press)}
.k-btn:focus-visible,.k-btn.is-focus{outline:2px solid var(--focus-ring);outline-offset:2px}
.k-btn:disabled,.k-btn.is-disabled{opacity:.5;cursor:not-allowed}
```

The component sets classes from props: `class="k-btn k-btn--{{ variant }} {{ stateClass }}"`, with `stateClass: this.props.state ? 'is-' + this.props.state : ''` in `renderVals()`.
- `state` unset: real hover, focus and press work on Play. This is how screens use it.
- `state` set: the look is forced. This is how category frames and state frames use it.
- The `state` prop has **no** `default` in `data-props`, because unset means live.

Focus is a solid `outline` of `var(--focus-ring)` (3:1 against the ground); a translucent glow can sit outside it but never replaces it.

JS state is only for behaviour CSS cannot do: open/close, selection, typed values, filtering. Layout stays inline; colours and state looks go in `kit.css`. The linter checks `kit.css` for colour literals too.

**One item of a list** (nav, tabs, breadcrumb, list): props `state` plus `state-item` (the index the state applies to), e.g. `<dc-import name="ui-tabs" items="{{ tabs }}" selected="0" state="hover" state-item="{{ two }}">`. In the item loop, `renderVals()` gives each item its `stateClass`.

**With `frames` only**, nothing needs to react, but elements stay real: a tappable row is still a `<button>` or `<a>`, just without a handler.

**Inputs**: `defaultValue="{{ value }}"`, never `value` without a handler. Live typing needs nothing more; a forced `error` state adds `.is-error` and the hint text.

## Category frame rows (`frames`, `both`)

For each component: a row per variant, a column per state (full-width components such as nav bars and tables: a row per state instead), each cell `<dc-import name="ui-button" variant="primary" state="hover" label="Button">`, with the state name as a `t-small` caption above the column. Selectable controls (tabs, checkbox, nav item) add `selected` and `selected + hover`.

## Screen states

A screen keeps its data and view in its own logic. A `view` prop (enum, e.g. `populated`, `empty`, `loading`, `error`) forces a state, and `this.props.view ?? this.state.view ?? 'populated'` is what it renders. Each state's markup sits in its own `<sc-if>`.

- `interactive`, `both`: the screen's `boards` entry has `"is_interactive": true`. Handlers change the screen's `this.state` (a tab click filters the table, "Clear filters" goes from empty back to populated). Navigation between screens is `<a href="other.dc.html">`, styled as the kit's link or button look (`<a>` wrapping a `dc-import` of `ui-button` with `as-link="{{ yes }}"` that renders a span, so the click reaches the `<a>`).

## Modals: their own frames under the page, and live in Play

Every modal, drawer and sheet a screen opens gets both, whatever `states` is:

- **Live in the page.** The screen keeps `modal` in its state: unset at first, then a modal id or `'none'`. The `modal` prop is only the initial value: `const open = this.state.modal ?? this.props.modal ?? 'none'`, so a modal frame opens with it and its close button still works. The button that opens it sets state to the id (`onClick="{{ openExport }}"`); the close button, the scrim and Escape set state to `'none'`. Never `this.props.modal ?? this.state.modal`: the prop wins forever and close does nothing. The modal renders inside `<sc-if>` when `open !== 'none'`, as the kit's `ui-dialog` (its scrim, panel, title, close button and footer) with the modal's own content passed as children. The scrim is `position: fixed` over the whole frame.
- **The scrim is not a clickable div** (a11y-check `click-target`). Its click target is a full-size transparent button behind the panel, a sibling of it, out of the tab order because the close button and Escape cover the keyboard; `.k-dialog-dismiss { position: absolute; inset: 0; background: none; border: 0; }` lives in `kit.css`:

```html
<div class="k-dialog-scrim" role="presentation">
<button type="button" class="k-dialog-dismiss" aria-label="Close dialog" tabindex="-1" onClick="{{ close }}"></button>
<div role="dialog" aria-modal="true" aria-labelledby="dlg-title" class="k-dialog-panel" style="position: relative">…</div>
</div>
```

- **Its own frame, under the page.** One artboard per modal, named `<screen>--modal-<id>.dc.html`, containing only `<dc-import name="<screen>" modal="<id>" hint-size="100%,900px"></dc-import>` in a fluid root, never a copy of the screen or the modal. The frame is the viewport size (1440×900 for desktop, 390×844 for phone), so it shows the top of the page dimmed with the modal on top. Its `boards` entry has a `title` ("Package: Export proxies").
- List them in `manifest.screens.<screen>.modals`. `kit-layout.mjs` puts them in a row directly under the screen's row (state and breakpoint frames stay to its right), so each page's modals are found below it.
- A modal with its own steps or states (a form with an error, a confirm step) takes a second prop, `modal-step`, and gets a frame per important step, in the same row.
- Menus, dropdowns, popovers and toasts are not modals: they stay in the screen as states (a state frame when states are frames).

## Links between screens (every screen set, whatever `states` is)

Screens are joined so Play works as a clickable prototype: open Home, click "See pricing", land on Pricing.

- Every nav item, CTA, card and row whose target screen exists on the canvas is an `<a href="<target>.dc.html">`. Targets not built yet keep `href="#"` and are listed in the hand-over; never invent a file name.
- The kit's nav bar, tabs, breadcrumb and side menu take an `items` prop with `href` per item, and the screen passes the real files. The current screen's item is marked with `current`.
- A link to a page section is `href="#id"`.
- Every screen with a link or a handler gets `"is_interactive": true` in `canvas.json` (`kit-layout.mjs` sets it on screens that have one), so it shows the Play button.
- A flow whose steps share data (cart → checkout → confirmation keeping the items) is one artboard with a `step` in its state (`format.md`, Links between artboards), not one artboard per step.
- Breakpoint frames link to their own width's frames: the wrapper passes a `device` prop (`device="mobile"`) and the screen builds each `href` from it in `renderVals()`, so `Main.mobile.dc.html` goes to `topup.mobile.dc.html` when that frame exists, else to `topup.dc.html` (`breakpoints.md`).
- `frames`, `both`: one extra artboard per important state, named `<screen>--<state>.dc.html` (`app-dashboard--empty.dc.html`). It contains **only** `<dc-import name="app-dashboard" view="empty" hint-size="100%,900px"></dc-import>` inside a fluid root, never a copy of the screen. Its `boards` entry has a `title` ("Dashboard: empty") and sits right of the main screen, 80 px apart, on the same page.

Which states count as important: empty (first use), loading, error, and one edge case the content invites (a long name, zero results, an overdue item). A landing page usually needs none; a dashboard needs at least empty and loading.

A screen's `view` covers its states **and** the steps of its flow: a Send screen has views `form`, `review`, `pending`, `success` and `failed`, each a branch of the one screen file and each its own frame. Like `state`, `view` has no `default` in `data-props`: the screen reads `this.props.view ?? this.state.view`, so a frame forces it and Play leaves it to the screen.

Record each screen and its state frames in `manifest.screens`: `{"app-dashboard.dc.html": {"page": "app", "states": ["populated","empty","loading"], "frames": ["app-dashboard--empty.dc.html", …], "interactive": true}}`.
