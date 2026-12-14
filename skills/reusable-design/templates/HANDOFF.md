# Building <product> from its design

For the developer (or coding agent) who turns this design into the real app. The design lives on a Claude Design canvas: <canvas url>. Everything below is in this repository's `.design/` folder, so you can work without opening the canvas.

## Read first

- `.design/manifest.json`: the design memory. `kits.<id>.components` lists every UI component with its props; `screens` lists the screens, their state frames and breakpoints; `assets` maps every image to a local file.
- `.design/canvas/project/ds/<folder>/tokens.json`: colours (per theme), type styles, spacing, radii, shadows. `tokens.css` next to it is the same as CSS variables; `kit.css` holds the components' hover, focus and pressed styles.
- `.design/canvas/project/ui-*.dc.html`: one file per component. `*.dc.html` without the `ui-` prefix are screens; `<screen>--<state>.dc.html` are its states; `<screen>.mobile.dc.html` its phone layout.
- `.design/checks/<date>/render/`: screenshots of every screen at every width. Match these.

## How to build it

1. **Tokens first.** Turn `tokens.json` into the app's theme (CSS variables, Tailwind theme or the framework's tokens), keeping the names. Themes switch on `data-theme="<id>"`. Never hard-code a colour, size or radius that a token covers.
2. **Components next, one per `ui-*` file**, with the same name and the same props (the `data-props` block at the bottom of each file lists them with defaults). Rebuild the markup and styles in the app's framework; the `.dc.html` syntax (`{{holes}}`, `sc-if`, `sc-for`, `dc-import`) is a design format, not code to copy. States from `kit.css` (`:hover`, `:focus-visible`, `[data-state]`) become the component's own states.
3. **Screens last**, assembled only from those components, in the layout the screen file shows. `dc-import name="ui-x" a="1"` means "use component `x` with prop `a`". Links between screens (`href="pricing.dc.html"`) are the app's routes.
4. **Text** in the design is placeholder or sample copy unless the manifest says otherwise; route it through the app's translation catalog if it has one. Data marked as sample is not real.
5. **Images**: the files in `manifest.assets` are the originals; icons come from `ui-icon` (set and names in `kits.<id>.icons`), so use the same icon set's package in code.

Check each screen against its screenshot at each width before calling it done.
