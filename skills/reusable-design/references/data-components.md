# Data components: charts and tables

For dashboards and data-heavy screens. They are kit components like any other (category "Data"), built once and imported with props.

## Charts: `ui-chart`

- Props: `kind` (enum `line`, `area`, `bar`, `sparkline`), `series` (object, `"editor": null`: `[{ "label": "Reviews", "points": [12, 18, 15, 22] }]`), `labels` (the x labels), `unit` (shown on the axis and in the summary), `height`.
- Draw in SVG inside the component. Compute every path, bar rectangle and tick position in `renderVals()` from the props, in a fixed `viewBox` (for example `0 0 600 240`) with `preserveAspectRatio="none"` on the plot and text outside it, so the chart scales with its box and its labels stay crisp.
- Colours from tokens through `style`: `style="stroke: var(--data-1)"`, never `stroke="var(--data-1)"` (SVG presentation attributes ignore `var()`). Add categorical tokens `data-1` … `data-5` to `tokens.json` when the kit gets its first chart: distinct in hue and lightness, each 3:1 on `surface`, with dark-theme values.
- Axes and grid: labels in `t-label` with `var(--ink-muted)`, gridlines `var(--line)` at 1 px, a zero baseline for bars, at most 5 or 6 ticks with round values, numbers in tabular figures. One series needs no legend; two or more get a legend with the series names in the series colours, or direct labels at the line ends.
- No 3D, no shadows on bars, no gradient fills or glows unless the look allows them, no pie with more than 4 slices (a bar chart reads better), no dual y-axes.
- Give the chart a text equivalent: `role="img"` and an `aria-label` that states what it shows ("Reviews closed per week, rising from 12 to 22").
- States: `loading` (the plot area as a soft placeholder, axes kept), `empty` ("No reviews in this period" with the period), and a hovered point (a tooltip with the exact value) shown as a state frame when states are frames.
- Sample data is believable and marked once on the screen as sample.

## Tables: `ui-table` with `ui-pagination`

- Props: `columns` (`[{ "key": "vendor", "label": "Vendor", "align": "start", "sortable": true }]`), `rows` (objects keyed by column), `sort` (`{ "key": "risk", "dir": "desc" }`), `selectable` (boolean), `selected` (row ids), `density` (enum `comfortable`, `compact`).
- Build it as a CSS grid, never `<table>`: `<sc-for>` and `<sc-if>` inside `<table>`, `<thead>`, `<tbody>`, `<tr>` or `<select>` are moved out by the HTML parser and the rows render empty (the linter's `sc-in-table` error). Every row is its own grid on the same column template, so the columns line up:

```html
<div role="table" aria-label="{{ caption }}" style="--cols: {{ gridColumns }}">
<div role="row" class="k-table-row k-table-head">
<sc-for list="{{ headers }}" as="h"><div role="columnheader" aria-sort="{{ h.sort }}" class="t-label {{ h.align }}">{{ h.label }}</div></sc-for>
</div>
<sc-for list="{{ bodyRows }}" as="row" hint-placeholder-count="5">
<div role="row" class="k-table-row">
<sc-for list="{{ row.cells }}" as="cell"><div role="cell" class="t-small {{ cell.align }}">{{ cell.text }}</div></sc-for>
</div>
</sc-for>
</div>
```

  `.k-table-row { display: grid; grid-template-columns: var(--cols); }` lives in `kit.css`; `renderVals()` builds `gridColumns` (`minmax(160px, 2fr) 1fr 120px`), `headers` and `bodyRows` from `columns` and `rows`.
- Cell content that needs a component (status badge, avatar, row actions) renders through kit components inside the table, chosen by the column's `kind`.
- Numbers right-aligned in tabular figures, text left-aligned; the header row sticks only inside a scrolling table box; a wide table sits in an `overflow-x: auto` box so the page itself never scrolls sideways.
- Sorting: the sorted header shows its direction with an icon from `ui-icon` and `aria-sort`; clicking a sortable header changes `sort` when the screen is interactive.
- Selection: a checkbox column (the kit's `ui-checkbox`), a header checkbox that selects the page, and a bulk-action bar that appears when rows are selected.
- `ui-pagination`: previous, next, page numbers with the current one marked, and "1–20 of 148". Under 8 pages show them all; more → first, last, the neighbours of the current one and an ellipsis.
- States, each a frame when states are frames: `loading` (skeleton rows at the real row height), `empty` (no data yet: what will appear and the action that adds it), `no results` (a search or filter matched nothing: say what was searched and offer "Clear filters"), `error` (what failed and "Try again"), and rows selected.
