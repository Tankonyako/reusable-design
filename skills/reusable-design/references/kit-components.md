# Kit components and dc-import

A kit component is an ordinary artboard file that screens mount with `<dc-import>`. A kit you write for this canvas **is** the shared component the Design type means when it says "mount only an existing or shared component": `x-import` is for a design system's JS bundle (`window.<Ns>`), and `dc-import` is for these files.

## Rules

- **File**: `project/ui-<name>.dc.html` (per-page kit: `ui-<page>-<name>.dc.html`; `per-category` storage: `ui-<category>.dc.html`, see Storage), flat beside the screens, lowercase kebab-case. Importers use the stem: `<dc-import name="ui-button" …></dc-import>`.
- **Variants are props.** A new look is a new option on `variant`, never a second file or part.
- **Head**: the `support.js` line, then the kit's `tokens.css` and `kit.css` (`<link rel="stylesheet" href="ds/<folder>/tokens.css">`, then `kit.css`), so it renders alone on its own artboard too. Screens link the same two. Both files are part of this skill's install, next to the system's copied `tokens.json`.
- **Helmet**: only `body{margin:0}`, a Google Fonts `css2` link, or an upload `@font-face`. It is re-run in every importer, so nothing else goes there.
- **Root**: sets `font-family` and `color` from tokens. Inline-size widgets (button, chip, avatar) use `display: inline-flex`. Fill-width widgets (field, card, nav, table row) use `width: 100%` with `box-sizing: border-box` on the root itself (a `.x *` rule does not reach the root, and padding then pushes it past the frame), and the importer's wrapper sets the width.
- **Values**: tokens only, through `var(--…)` in `style="…"`. SVG paint is `style="fill: var(--x)"` or `stroke="currentColor"`, because `var()` does not work in a presentation attribute.
- **Text**: through props (`label`, `title`, `body`, `meta`). Text styles come from classes: `class="t-label"`.
- **Props**: declare every prop in `data-props`.
  - enum for `variant`/`size`/`tone`, boolean for states, text for copy
  - `editor: null` for objects, arrays and callbacks
  - read each one with a fallback: `this.props.variant ?? 'primary'`
  - avoid a prop named `name`, which selects the component; use `icon` or `item`
  - avoid `ref`, `key` and `children` too: the runtime uses them
- **`$preview`** = the artboard frame size; set the `boards` entry `w`,`h` to match.
- **States**: interactive components take a `state` prop and live handlers (`states.md`). A button also takes `as-link` (boolean): it renders a `<span>` styled the same, for use inside an `<a href>` that navigates between screens.
- **Tables**: never `<sc-for>` or `<sc-if>` inside `<table>`, `<tbody>`, `<tr>` or `<select>`: the HTML parser moves them out and the rows render empty. Build data tables as CSS grid with `role="table"`, `role="row"`, `role="columnheader"` and `role="cell"`.
- **Select / dropdown**: never `<sc-for>` inside a native `<select>` (the parser drops it). Draw the closed trigger as a `<button>` with the value and a chevron. `state="open"` adds a listbox (`<ul role="listbox">` with `<sc-for>` rows) under it.
- **Real elements**: `<button>`, `<a href>`, `<input>` + `<label>`, `aria-label` on icon-only controls. Only `ui-` files may contain raw controls; the linter enforces this.

## Template: `ui-button.dc.html`

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Button</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="ds/tallyo/tokens.css">
<link rel="stylesheet" href="ds/tallyo/kit.css">
</head>
<body>
<x-dc>
<helmet><style>body{margin:0}</style><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700&amp;display=swap"></helmet>
<button class="t-label" disabled="{{ disabled }}" style="display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); min-height: {{ height }}; padding: 0 {{ padX }}; border-radius: var(--radius-md); border: 1px solid {{ border }}; background: {{ bg }}; color: {{ fg }}; cursor: pointer; opacity: {{ opacity }}">{{ label }}</button>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"variant":{"editor":"enum","options":["primary","secondary","ghost"],"default":"primary"},"size":{"editor":"enum","options":["md","sm"],"default":"md"},"label":{"editor":"text","default":"Button"},"disabled":{"editor":"boolean","default":false},"$preview":{"width":160,"height":44}}'>
class Component extends DCLogic {
renderVals() {
const v = this.props.variant ?? 'primary';
const sm = (this.props.size ?? 'md') === 'sm';
const look = {
primary: { bg: 'var(--accent)', fg: 'var(--on-accent)', border: 'var(--accent)' },
secondary: { bg: 'var(--surface)', fg: 'var(--ink)', border: 'var(--line)' },
ghost: { bg: 'transparent', fg: 'var(--ink)', border: 'transparent' }
}[v] ?? {};
const disabled = this.props.disabled === true;
return { ...look, label: this.props.label ?? 'Button', disabled, opacity: disabled ? '0.5' : '1', height: sm ? '36px' : '44px', padX: sm ? 'var(--space-3)' : 'var(--space-4)' };
}
}
</script>
</body>
</html>
```

`transparent`, `currentColor` and `inherit` are fine; every real colour is a token.

## Using it in a screen

```html
<head>
<meta charset="utf-8">
<title>Invoices</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="ds/tallyo/tokens.css">
<link rel="stylesheet" href="ds/tallyo/kit.css">
</head>
…
<header style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-4)">
<h1 class="t-h1" style="margin: 0">Invoices</h1>
<dc-import name="ui-button" variant="primary" label="New invoice" hint-size="140px,44px"></dc-import>
</header>
<div style="display: flex; flex-wrap: wrap; gap: var(--space-2)">
<dc-import name="ui-tabs" items="{{ filters }}" selected="all" hint-size="100%,44px"></dc-import>
</div>
<sc-for list="{{ invoices }}" as="row" hint-placeholder-count="5">
<dc-import name="ui-invoice-row" item="{{ row }}" hint-size="100%,56px"></dc-import>
</sc-for>
```

- Attributes are props, written kebab-case (`icon-only` reaches the component as `iconOnly`).
- Non-strings go through holes: `disabled="{{ yes }}"`, `items="{{ filters }}"`.
- `hint-size` = the component's `box` from the manifest.
- Sizing, margins and grid placement go on a wrapping `<div>`, not on the `dc-import`.

## Defaults are neutral

A `data-props` default is what every screen gets when it leaves the prop out, so optional copy props (`hint`, `helper`, `caption`, `badge`) default to empty. The demo frame and the category frame pass example copy explicitly (`<dc-import name="ui-text-field" hint="We send your tickets here.">`). Only props a component cannot render without (a button's `label`, a card's `title`) carry sample text as their default. An optional slot left empty renders nothing: wrap an image, media box, badge or caption in `sc-if` on its prop, so a card without `image` has no empty grey box where the picture would be.

## Content that wraps arbitrary markup

`dc-import` passes props, so a container whose inside changes per screen (a card holding a chart on one screen and a form on another) works best like this:
- **Small, fixed structure**: a prop-driven component (`ui-stat-card` with `label`, `value`, `delta`).
- **Free content**: a kit **surface style**. Add classes such as `.k-card`, `.k-panel` and `.k-section` to the kit's `ds/<folder>/kit.css`, each built only from tokens. Never to `tokens.css`: `tokens-css.mjs` rewrites that file whole, so anything added by hand is lost on the next token change. Show them as raw `<div class="k-card">` samples in a "Surfaces" row of the Content category frame (no demo frame of their own), list them in the manifest under the kit's `surfaces`, and use `<div class="k-card">…</div>` in screens.

Never copy a container's inline style from one screen to the next.

## Events

Attributes are kebab-case on `dc-import` (`on-select`, `state-item`); the same props are camelCase keys in `data-props` and in `this.props` (`onSelect`, `stateItem`). Every artboard that renders text loads the system's Google Fonts `css2` link in its helmet, since `tokens.css` only names the families (the generated `ui-icon` renders no text and has none).

A kit component reports what happened through callback props named `on-<event>` (in the component: `this.props.onSelect`). Declare them in `data-props` with `"editor": null` and call them if present: `onClick: () => this.props.onSelect?.(item.id)`. The usual names are `on-click`, `on-select`, `on-change`, `on-input`, `on-dismiss` and `on-open-change`. The screen passes its own handler: `<dc-import name="ui-tabs" items="{{ tabs }}" selected="{{ filter }}" on-select="{{ setFilter }}">`. A kit component keeps only its own transient state; the data and selection belong to the screen.

## Domain components

Charts, tables and pagination for dashboards follow `data-components.md`.

Components specific to the product (a map, a route timeline, an invoice row) are kit components too. They go in a category named after the domain ("Maps", "Billing"), added after the starter categories. Their defaults carry a small sample, just enough for their own demo frame; screens pass their real data in as props. A `dc-import` cannot hand data back to its parent, so a dataset used by several screens (the menu, the cart) is written once in the manifest under `data.<name>` and copied verbatim into each screen's logic; change it in the manifest first, then in every screen that lists it in `usedBy`.

## Storage: chosen at setup (`kit.storage`)

| `storage` | Files | A screen imports |
|---|---|---|
| `per-component` | one file per component: `ui-button.dc.html`, `ui-text-field.dc.html`, … | `<dc-import name="ui-button" variant="primary" label="Save">` |
| `per-category` | one file per category: `ui-controls.dc.html` holds button, text field, select, checkbox | `<dc-import name="ui-controls" part="button" variant="primary" label="Save">` |

**`per-category` files**:
- An enum prop `part` lists the category's components, and each part sits in its own `<sc-if value="{{ isButton }}">`.
- With no `part` given (`this.props.part ?? 'all'`), the file renders **every part in every variant**, labelled. Its own artboard is therefore the category's demo frame, while importers get one part.
- Part props are prefixed only where two parts would clash.

## Layered kits: a shared base plus one kit per area (`kitScope: "layered"`)

For one canvas holding parts that belong together but need different components, such as a marketing site and the product dashboard.

| Kit | Prefix | Holds | Imports from |
|---|---|---|---|
| `main` (base) | `ui-` | foundations (`ui-icon`, `ui-logo`, type), controls, feedback: whatever both areas use | itself |
| `site` (area) | `ui-site-` | hero, pricing table, testimonial, footer | itself, `main` |
| `dash` (area) | `ui-dash-` | sidebar, data table, chart card, filter bar | itself, `main` |

- **One token set** (`main.tokens`) for all kits. An area that needs other values (denser rows, a second accent) gets extra tokens in the same `tokens.json`, never its own copy.
- **Pages**: each area kit has its own page ("UI kit — Site", "UI kit — Dashboard") or a kit row on its screens page; the base kit has its own. `pages[].kit` names the kit each screens page uses, and the lint's `kit-scope` rule blocks a `site` screen importing a `dash` component (or the base kit importing an area kit).
- **Where a new component goes**: used by one area → that area's kit. Used by both → the base kit. When an area component turns out to be needed by the other area, move it, all in one task: write `ui-x.dc.html` with the old content (its own class prefix too), change every `dc-import name="ui-dash-x"` to `ui-x`, move its manifest entry (with `usedBy`) to the base kit and its `kit.css` rules to the base section, delete the old local file, run `kit-layout.mjs` (it drops the old frame and places the new one on the base kit page), lint, and publish with `remove: ["project/ui-dash-x.dc.html"]` in the same `publish_files` call.
- **Icons**: `ui-icon` belongs to the base kit; `icons.mjs` writes it there by default. Areas import it.
- **Setup**: build the base kit first (foundations and controls), then each area kit with only what that area needs.

## The kit page: label, demo frames, category frame

Components are grouped into **categories**, in this order: Foundations, then the starter groups chosen at setup (Controls, Navigation, Content, Feedback), then any later ones. Each category is one block on the kit page, laid out top to bottom.

1. **Label**: a `title1` note with the category name (`"kind":"title1"`, `"page"`: the kit page's id, `maxW` = the block's width).
2. **Demo frames** (`per-component` only): one artboard per component, in a row, 80 px apart. Each `boards` entry has a `title` (e.g. "Button"), which shows on its name strip.
3. **Category frame**: 120 px under the demo row, full block width. It shows all of the category's components in all variants and states, each row labelled with the component and variant names. File names:
   - `per-component`: `ui-cat-<category>.dc.html`. Its components appear only as `dc-import`s; the row labels, section headings and layout wrappers around them are plain markup with kit classes
   - `per-category`: the category file itself (`ui-<category>.dc.html` with no `part`), placed here, with no demo row above it

**Foundations** holds the base pieces every other category imports: `ui-icon` always, `ui-logo` when there is a brand, `ui-brand` when the product shows other companies' logos (`logos.md`). They are its demo row, so the block is published first and nothing waits on a later category. `ui-icon` is always its own file, also under `per-category`. `ui-logo` under `per-category` is a part of `ui-foundations.dc.html`; a part that needs another part of the same file renders that markup from a shared helper in its own logic instead of importing itself. Then `ui-cat-foundations.dc.html` with:
- every icon in the kit: one `<dc-import name="ui-icon" icon="…">` per name in `kits.<id>.icons.names`, with the name under it
- colour swatches (a `div` with `background: var(--token)` and the token name as text)
- every text style rendered with its class
- the spacing, radius and shadow scales

### Icons

`ui-icon` is generated, never hand-drawn: `node <plugin>/scripts/icons.mjs <project> --set phosphor --add cart,search,close`. When `canvas.json` has no frame for it yet, the script adds one; run `kit-layout.mjs` after. It fetches the set's SVGs from jsDelivr, converts each to one path, and writes `ui-icon.dc.html` (per-page kit: `ui-<page>-icon.dc.html`) with the props `icon` (enum), `size` (px, default 20) and `label` (empty means decorative and `aria-hidden`; set it on icon-only controls). It also records `kits.<id>.icons` (set, weight, version, names) and the component in the manifest.

- **Each project has its own list**, picked at setup from what its components and pages need (`kits.<id>.icons.names`) and grown with `--add` as screens need more. There is no fixed starter set.
- **Names describe meaning in the product** (`cart`, `close`, `telescope`) and stay the same when the set changes, so screens never change with it. The plugin has no built-in name table: each name resolves through the project's own `kits.<id>.icons.map`, else the set's icon of the same name.
- **A new icon**: `--search a,b,c` finds candidates in the set, then `--add <name>` when the set uses that name, or `--add <name>=<set-name>` when it spells it differently (`--add close=x,search=magnifying-glass`). The script records every resolved name in `map`, and for a name it cannot find it prints the closest icons in the set.
- **Custom icons** (the user wants their own, or no set has it): a single-colour SVG of plain paths or shapes, no transforms, text, images, gradients or styles. `--custom <name>=<file.svg>` copies it to `.design/icons/<name>.svg` (the stored source), records it in `kits.<id>.icons.custom`, and embeds it in `ui-icon` with its own viewBox and fill or stroke. Draw it on the set's grid and weight (Phosphor regular: 24 px box, 1.5 px stroke, round caps; Lucide: 24 px, 2 px), since its stroke width is kept as drawn. It survives set changes. Edit the stored SVG and rerun the script to change it; never paste a path into a component.
- **Changing the set or weight**: `--set lucide` or `--weight bold`, then publish the one regenerated file. The project's `map` is dropped, since it holds the old set's names; every name the new set lacks is reported with the closest icons, so map each with `--add <name>=<set-name>`. Never edit `ui-icon.dc.html` by hand, and never draw an icon's path in another component or screen: import `ui-icon`.
- Sets: `phosphor` (default; regular, bold, light, thin, fill, duotone), `lucide`, `tabler` (fill), `heroicons` (fill), `material` (fill, rounded, sharp). `--sets` lists them with licences; record the licence in the manifest (the script does).
- Colour comes from `currentColor`: set `color` on the parent, never on the icon.

Coordinates for a block starting at `Y` (first block `Y = 0`):
- label at `Y`
- demo row at `Y + 300` (a `title1` needs at least 223 px of clear space under it)
- category frame at the demo row's tallest bottom edge `+ 120`; with no demo row (`per-category`), at `Y + 300`
- the next block's `Y` = this category frame's bottom edge `+ 240`

Demo frames sit left to right from `x = 0`, 80 px apart, wrapping to a new row 120 px lower past the block width (max 1840). Category frames start at `x = 0`, at least 1280 wide.

**Never place kit frames by hand.** After adding or resizing kit boards in `canvas.json`, run `node <plugin>/scripts/kit-layout.mjs <project>`: it applies these rules to every kit block, moves the later blocks and their labels, and creates missing labels. Then publish `canvas.json`. With `same-page` placement, the kit's blocks sit in a column above that page's screens, ending 400 px above the first one; the category labels name the blocks, so no extra "UI kit" note is needed. A category frame's `h` is your estimate of its content: add each row's tallest `box` height from the manifest, 32 px between rows, 64 px padding and 120 for the caption, then 15% on top; estimates usually come out short. When the Design type's fit pass reports real heights after a publish, write them into `canvas.json`, re-run the script and publish `canvas.json` again.

Publishing the kit: this one-call rule replaces the Design type's one-file-per-send advice for kit work (the kit only renders once its imports exist); a screen is still published as soon as it is written. `canvas.json` may list only boards whose files exist. So write every file of the step locally, run the layout script, and send the new and changed files **with** `canvas.json` in **one** `publish_files` call (up to 256 files). Within one call, import order does not matter. Split only past that limit, and then each part's `canvas.json` lists only boards already published. Sample values in demos are believable examples ("Route 12", "38 stops"), marked once as sample in the frame's caption.

Adding a component means, in one publish: its file (or a new `part`), its demo frame in the row (`per-component`), a row in the category frame, and its `category` in the manifest. A new category is a new block below the last one.

## Changing a component

1. Check `usedBy` in the manifest: every listed screen changes.
2. To change it everywhere, edit the component. For one screen only, add a prop (default = today's look) and set it on that screen's `dc-import`s. The Design type's "Revising" rules on page-scoped edits apply.
3. Update its category frame and the manifest entry in the same publish. If its size changed, update its `boards` `w`/`h` and run the layout script before publishing.

## Demo frames work on their own

A kit component reports through `on-<event>` props, but on its own demo frame nobody passes one. So: a component is **controlled** when the screen passes the value and its callback (`selected` + `on-select`), and keeps its own state otherwise, so the demo still reacts. In the manifest, callback props have type `"function"`.

## The ground of a kit frame

Row components (nav bar, toolbar, tabs, footer, filter bar) carry a compact form for the smallest listed breakpoint in `kit.css` (`breakpoints.md`).

`kit.css` starts with `html, body { background: var(--bg); color: var(--ink); }`, so every frame, demo or category, shows the theme's ground (dark systems would otherwise render on white). A look that needs a backdrop (liquid glass over a map or photo) sets it here too: `body { background: var(--bg) url(/_blob/<id>) center / cover; }`, so glass demos have something to blur.
