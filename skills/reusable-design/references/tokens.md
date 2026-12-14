# Tokens (variables) and text styles (headings)

Every colour, space, radius, shadow, font and type size is a token. Tokens are written **once**, in `tokens.json`, in the Design System type's list shape. `tokens.css` is generated from it with the plugin's script, never by hand.

## Where they live

| `tokens.source` | `tokens.json` lives in | canvas copy | Theme menu shows tokens |
|---|---|---|---|
| `artifact` (recommended) | a Design System artifact, `project/tokens.json` | `project/ds/<folder>/tokens.json` + `tokens.css`, plus a `designSystems` record in `canvas.json` | yes |
| `local` | the canvas only, `project/ds/<folder>/tokens.json` | same files, no record | no (bare hexes) |

The canvas's colour pickers and Text style menu read `ds/<folder>/tokens.json`. Artboards read `ds/<folder>/tokens.css`, linked in every `<head>` after the `support.js` line. Keep it a canvas **file**, not an upload, so it stays editable and diffable.

## tokens.json starter

```json
{"name": "Tallyo", "version": 1,
 "color": {"themes": [{"id": "light", "name": "Light"}, {"id": "dark", "name": "Dark"}],
  "tokens": [
   {"name": "bg", "value": {"light": "#ffffff", "dark": "#0f1115"}, "usage": "Page ground."},
   {"name": "surface", "value": {"light": "#f4f5f7", "dark": "#181b21"}, "usage": "Cards, fields."},
   {"name": "ink", "value": {"light": "#14171c", "dark": "#eef0f3"}, "usage": "Text on bg and surface."},
   {"name": "ink-muted", "value": {"light": "#5b6270", "dark": "#a3aab6"}, "usage": "Secondary text, 4.5:1 on bg."},
   {"name": "line", "value": {"light": "#dfe2e7", "dark": "#2a2f38"}, "usage": "Borders, dividers."},
   {"name": "line-strong", "value": {"light": "#8a919e", "dark": "#5d6573"}, "usage": "Control borders (inputs, checkboxes), 3:1 on bg."},
   {"name": "accent", "value": {"light": "#1d4ed8", "dark": "#7aa2ff"}, "usage": "Primary actions, links."},
   {"name": "accent-hover", "value": {"light": "#1e40af", "dark": "#9bb8ff"}, "usage": "Primary action, hovered."},
   {"name": "accent-press", "value": {"light": "#1e3a8a", "dark": "#b8cdff"}, "usage": "Primary action, pressed."},
   {"name": "focus-ring", "value": {"light": "#1d4ed8", "dark": "#7aa2ff"}, "usage": "Focus outline, 2px solid; 3:1 on bg and surface."},
   {"name": "on-accent", "value": {"light": "#ffffff", "dark": "#0f1115"}, "usage": "Text on accent."},
   {"name": "danger", "value": {"light": "#b42318", "dark": "#ff8a80"}, "usage": "Errors, destructive."},
   {"name": "danger-hover", "value": {"light": "#912018", "dark": "#ffa59d"}, "usage": "Destructive action, hovered."},
   {"name": "danger-press", "value": {"light": "#7a1a14", "dark": "#ffc0ba"}, "usage": "Destructive action, pressed."},
   {"name": "success", "value": {"light": "#067647", "dark": "#4ade80"}, "usage": "Success text and icons, 4.5:1 on bg."},
   {"name": "warning", "value": {"light": "#b54708", "dark": "#fbbf24"}, "usage": "Warning icons and text, 3:1 on bg."},
   {"name": "overlay", "value": {"light": "rgba(15,17,21,0.5)", "dark": "rgba(0,0,0,0.6)"}, "usage": "Scrim behind dialogs."}]},
 "type": {"fonts": [],
  "families": {"sans": "\"Inter\", system-ui, sans-serif", "display": "\"Space Grotesk\", \"Inter\", system-ui, sans-serif"},
  "groups": [
   {"name": "Headings", "family": "display", "styles": [
    {"name": "t-display", "fontSize": "56px", "lineHeight": "1.05", "fontWeight": 700},
    {"name": "t-h1", "fontSize": "40px", "lineHeight": "1.1", "fontWeight": 700},
    {"name": "t-h2", "fontSize": "28px", "lineHeight": "1.2", "fontWeight": 600},
    {"name": "t-h3", "fontSize": "20px", "lineHeight": "1.3", "fontWeight": 600}]},
   {"name": "Text", "family": "sans", "styles": [
    {"name": "t-body", "fontSize": "16px", "lineHeight": "1.55", "fontWeight": 400},
    {"name": "t-small", "fontSize": "14px", "lineHeight": "1.45", "fontWeight": 400},
    {"name": "t-label", "fontSize": "14px", "lineHeight": "1.2", "fontWeight": 600}]}]},
 "spacing": {"tokens": [
  {"name": "space-1", "value": "4px", "usage": "Icon gaps."}, {"name": "space-2", "value": "8px", "usage": "Tight stacks."},
  {"name": "space-3", "value": "12px", "usage": "Control padding."}, {"name": "space-4", "value": "16px", "usage": "Card padding."},
  {"name": "space-6", "value": "24px", "usage": "Section gaps."}, {"name": "space-8", "value": "32px", "usage": "Block gaps."},
  {"name": "space-12", "value": "48px", "usage": "Band padding."}]},
 "radius": {"tokens": [
  {"name": "radius-sm", "value": "6px", "usage": "Chips, inputs."}, {"name": "radius-md", "value": "10px", "usage": "Buttons, cards."},
  {"name": "radius-lg", "value": "16px", "usage": "Panels, dialogs."}]},
 "shadow": {"tokens": [
  {"name": "shadow-1", "value": "0 1px 2px rgba(15,17,21,0.08)", "usage": "Raised cards."},
  {"name": "shadow-2", "value": {"light": "0 8px 24px rgba(15,17,21,0.12)", "dark": "0 8px 24px rgba(0,0,0,0.5)"}, "usage": "Menus, dialogs."}]}}
```

Replace the palette and fonts with the user's brand or the direction they picked. The structure stays. Names match `[A-Za-z0-9][A-Za-z0-9_.-]{0,63}` and are unique across families. Aliases are `"{accent}"`.

## Responsive text sizes

When `manifest.breakpoints` lists `mobile` or `tablet`, add `meta.responsive` to `tokens.json` (the page keeps `meta`; the text styles stay the desktop sizes):

```json
"meta": {"responsive": {"mobile": {"maxWidth": 640, "styles": {"t-display": {"fontSize": "40px", "lineHeight": "1.08"}, "t-h1": {"fontSize": "30px"}, "t-h2": {"fontSize": "24px"}}, "tokens": {"space-12": "32px"}}}}
```

`tokens-css.mjs` emits it as `@media (max-width: 640px)` overriding the size variables, so every `.t-*` class and every screen follows. Display and h1 at phone width: at most about 5 lines for the longest heading.

## Generate tokens.css

```bash
node <plugin>/scripts/tokens-css.mjs <root>/project/ds/<folder>/tokens.json <root>/project/ds/<folder>/tokens.css
```

It emits:
- `:root, [data-theme="light"]{--bg:…}` for the first theme, and `[data-theme="dark"], .theme-dark{…}` for the others; any token family (shadows too) may give per-theme values
- `--font-sans`, `--font-display`
- `--space-*`, `--radius-*`, `--shadow-*`
- one class per text style (`.t-h1{font-family:var(--font-display);font-size:var(--t-h1-size);line-height:1.1;font-weight:700}`)
- `@font-face` for any font with a `file`/`url`

Exit 2 means a bad or duplicate name: fix `tokens.json`, never the CSS.

## Headings and text

Every text element in a screen gets a text-style class and no inline `font-*`:

| element | class |
|---|---|
| hero headline | `t-display` |
| `h1` | `t-h1` |
| `h2` | `t-h2` |
| `h3`, card titles | `t-h3` |
| paragraphs | `t-body` |
| captions, meta, table cells | `t-small` |
| buttons, field labels, tabs | `t-label` |

Inline `margin` and `color: var(--ink-muted)` are fine. A size the scale lacks (a pricing number, say) becomes a new style such as `t-figure`, added to `tokens.json` and regenerated. The linter blocks inline `font-size` on `h1`–`h6` outside the kit.

## Adding or changing a token

Collect every token the task needs first and change them in one pass: each pass repeats the whole sequence below. A new colour token also gets a `manifest.contrastPairs` entry for every text or line colour drawn on it (and every surface it is drawn on), because the a11y check's default pairs only know the starter names.

For `artifact`, the full sequence:
1. `read_file` the system's `project/design-system.json`, `project/tokens.json` and `project/README.md`.
2. Edit `tokens.json` locally, under `.design/system/project/`. If the README names tokens or styles, update it to match.
3. `publish_files` to the **system**: `tokens.json`, `README.md`, and the index last, with `lastChange` set and every other key kept. One call.
4. `copy_file` the system's `project/tokens.json` to canvas `project/ds/<folder>/tokens.json`.
5. Regenerate `tokens.css` and publish it with the artboards that use the new token. One call.

6. Write the system's new version to `kits.<id>.tokens.artifact.version` in the manifest.

For `local`: edit the canvas copy of `tokens.json`, regenerate `tokens.css`, and publish both with the artboards, in one call.

Either way, update `textStyles` in the manifest if a style was added.

## Installing a Design System artifact on the canvas

Follow the Design type's `design-system-components.md`, "Installing", with these specifics:
1. `copy_file` from the system's `project/tokens.json` to canvas `project/ds/<folder>/tokens.json`. `<folder>` is the namespace in lowercase kebab-case.
2. Generate `project/ds/<folder>/tokens.css` locally from that same JSON and publish it as a canvas file. The system's own `tokens.css` only exists after someone saves the system's page, so don't wait for it.
3. In `project/canvas.json`, add to `designSystems`: `{"title","namespace":"<folder>","artifact":"https://claude.ai/artifact/<id>","version":"<id or null>","copiedAt":"<now>"}`. The address is exactly what `list_artifacts`/`create_from_type` returned, cut after the id.
