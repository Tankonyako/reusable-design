# `.design/manifest.json`: the design memory

One file per project, at `<project root>/.design/manifest.json`. Written by setup and updated in the same turn as every kit, token, asset, page or decision change. The SessionStart hook summarises it into each new session, and the publish lint reads it.

The canvas is the truth for artboard contents; the manifest is the truth for *what is in the kit and why*. If they disagree, read the canvas, fix the manifest, and say what changed.

```json
{
  "v": 1,
  "types": { "design": "<Design type slug>", "designSystem": "<Design System type slug>" },
  "canvas": { "slug": "<uuid>", "url": "https://claude.ai/artifact/<id>", "title": "Tallyo", "version": "<live version after the last publish or sync>" },
  "root": ".design/canvas",
  "scope": "single",
  "kitScope": "canvas",
  "kitPlacement": "own-page",
  "states": "both",
  "platform": "web",
  "breakpoints": ["desktop", "mobile"],
  "look": { "name": "liquid glass", "allow": ["gradient-wash", "glow"] },
  "brand": { "source": ["logo.svg from the user", "https://tallyo.example"], "derived": ["accent deepened to #1b5fd6 for 4.5:1"], "substituted": ["Gilroy -> Manrope"] },
  "pages": [
    { "id": "kit", "name": "UI kit", "role": "kit", "kit": "main" },
    { "id": "app", "name": "Tallyo", "role": "screens", "kit": "main" },
    { "id": "brainstorm", "name": "Brainstorm", "role": "brainstorm" }
  ],
  "kits": {
    "main": {
      "prefix": "ui-",
      "page": "kit",
      "storage": "per-component",
      "categories": [
        { "id": "foundations", "name": "Foundations", "frame": "ui-cat-foundations.dc.html" },
        { "id": "controls", "name": "Controls", "frame": "ui-cat-controls.dc.html" }
      ],
      "tokens": {
        "source": "artifact",
        "artifact": { "slug": "<uuid>", "url": "https://claude.ai/artifact/<id>", "version": "<id>" },
        "folder": "tallyo",
        "json": "ds/tallyo/tokens.json",
        "css": "ds/tallyo/tokens.css"
      },
      "icons": { "set": "phosphor", "weight": "regular", "version": "2.1.1", "licence": "MIT", "file": "ui-icon.dc.html", "names": ["close", "check", "search", "cart"] },
      "brands": { "file": "ui-brand.dc.html", "logos": { "visa": { "label": "Visa", "hex": "1A1F71", "color": "gilbarbara/logos", "mono": "simple-icons" } } },
      "textStyles": ["t-display", "t-h1", "t-h2", "t-h3", "t-body", "t-small", "t-label"],
      "components": {
        "ui-button": {
          "category": "controls",
          "props": { "variant": ["primary", "secondary", "ghost"], "size": ["md", "sm"], "label": "text", "icon": "text", "disabled": "boolean" },
          "box": "auto,44px",
          "usedBy": ["Main.dc.html", "app-invoices.dc.html"]
        }
      }
    }
  },
  "screens": {
    "app-dashboard.dc.html": { "page": "app", "flow": "Console", "interactive": true, "states": ["populated", "empty", "loading"], "sizes": ["app-dashboard.mobile.dc.html"], "frames": ["app-dashboard--empty.dc.html", "app-dashboard--loading.dc.html"] }
  },
  "brainstorm": {
    "page": "brainstorm",
    "rounds": [
      { "id": "hero", "topic": "Hero", "files": ["bs-hero-a.dc.html", "bs-hero-b.dc.html", "bs-hero-c.dc.html", "bs-hero-d.dc.html"], "allow": ["gradient-wash"], "picked": "bs-hero-c.dc.html", "builtInto": "Main.dc.html" }
    ]
  },
  "assets": {
    "logo.svg": { "url": "/_blob/<id>", "source": "user file ~/brand/logo.svg", "kit": "main" }
  },
  "decisions": [
    { "at": "2026-12-12", "text": "Status filter is ui-tabs, not buttons" }
  ]
}
```

Field notes:
- `kits.<id>.surfaces`: the kit's surface-style classes (`["k-card", "k-panel"]`), see `kit-components.md`.
- `assets.<file>`: `url`, `source`, `file` (the local copy, relative to the project; the render check serves it for the `/_blob/` url, falling back to a `.design/...` path in `source`, then `.design/assets/<file>`), `kit`, `usedBy` (screens and components showing it), `generated` (`provider`, `model`, `tier`, `prompt`) for generated images, and `previous` (the replaced `/_blob/` url) after a re-render.
- `data.<name>`: sample datasets shared by screens (`{"usedBy": [...], "items": [...]}`).
- `canvas.json` `launch` opens on the kit page until the first screen is published; then switch it to that screen's page.
- `kits.<id>.icons`: written by `scripts/icons.mjs`, never by hand. `names` are the semantic names screens may use; `missing` lists names the current set lacks; `map` holds `--map` overrides; `custom` maps each custom icon to its stored SVG in `.design/icons/`.
- `root`: the local folder holding `project/`, the working copy of the canvas files. Keep it in the project (`.design/canvas`), not in a scratch folder, so the next session can edit and publish from it. Add `.design/canvas/` to `.gitignore` only if the user asks.
- `scope`: `single` (one project on the canvas) or `multi` (one page per project).
- `canvas.version`: the version this local copy matches. Every publish result and every sync writes it; a different live version means the canvas changed and the local copy must be synced first (SKILL.md step 3).
- `kitScope`: `canvas` (one kit, key `main`), `page` (one kit per screens page, keyed by page id, prefix `ui-<page>-`) or `layered` (base kit `main` plus area kits, each `{ "prefix": "ui-<area>-", "extends": "main", "page": "<kit page>" }`; every screens page names its kit in `pages[].kit`).
- `kitPlacement`: `own-page` or `same-page` (see SKILL.md, Where things go).
- `states`: `interactive`, `frames` or `both` (`states.md`).
- `usedBy` lists screens and kit components that import a component; state frames and `ui-cat-*` frames don't count.
- `screens`: every screen artboard (the first is `Main.dc.html`; others are named by what they are, e.g. `history.dc.html`), its page, its `flow` (a row block on the page, e.g. "Onboarding", "Send"), its `view` states and its state frames, in flow order.
- `platform`: `web` (fluid pages), `phone` (390×844 frames) or `both`.
- `found.<name>`: written by `find-asset.mjs pick` (`finding-assets.md`): kind, saved file, query, source, page, author, licence. Keep it: it is the credit record for every file taken from the web.
- `kits.<id>.brands`: written by `brand-logos.mjs` (`logos.md`): the `ui-brand` file and each logo's label, brand colour and source; the SVGs live in `.design/brands/`.
- `screens.<file>.modals`: the screen's modal frames (`<screen>--modal-<id>.dc.html`, `states.md`, Modals), placed in a row under the screen.
- `breakpoints`: widths the design is shown at, from `desktop`, `tablet`, `mobile` (`breakpoints.md`). Default `["desktop"]` for web, `["mobile"]` for phone. A page entry can set its own (`pages[].breakpoints`, e.g. a desktop-only dashboard next to a responsive site); the render check uses the page's list, then this one. `screens.<file>.sizes` lists a screen's breakpoint frames.
- `contrastPairs` (optional): `[[fg, bg, min], …]` token pairs `a11y-check.mjs` tests instead of its defaults.
- `checks`: the last design checks, newest first, `{"at", "scope", "result", "left": [...]}` (the `design-check` skill).
- `look`: a named style and the slop rule ids it lifts (`anti-slop.md`).
- `brand` (only when setup started from an existing brand, `brand.md`): where each piece came from, what was derived, what was substituted.
- `comments.seen`: ids of comment threads already handled, so a new session lists only new ones (`comments.md`).
- `brainstorm`: the temporary Brainstorm page and its rounds (the `design-brainstorm` skill). `files` are `bs-*` artboards in variant order; `cols` (optional) sets how many sit in a row; `allow` lifts slop rules for that round only; `picked` and `builtInto` record the choice and the real screen it was rebuilt on. When the user keeps more than one variant, `picked` is an array of files and `builtInto` a map from each picked file to its screen (`{"bs-hero-a.dc.html": "Main.dc.html", "bs-hero-e.dc.html": "landing-events.dc.html"}`); each screen's entry carries `from` with its variant. `kit-layout.mjs` places the rounds; the linter relaxes kit rules for `bs-*` files.
- `images`: optional; the generation config lives in `.design/image-gen.json`, never keys.
- `storage`: `per-component` (key = file stem) or `per-category` (key = `<file stem>#<part>`, e.g. `ui-controls#button`, with `file` and `part` fields). `categories` is in kit-page order; `frame` is the category frame's file.
- `components.<name>.props`: an array = enum options, `"text"`, `"boolean"`, `"number"`, `"object"`. `box` is the `hint-size` to use in importers. `sizes` (optional) lists the component's compact-width demo wrappers (`["ui-nav-bar.mobile.dc.html"]`, `breakpoints.md`), placed right after its demo frame.
- `usedBy`: screens importing the component. Check it before changing a component's props, since every listed screen changes with it.
- `tokens.source`: `artifact` (a Design System artifact installed on the canvas) or `local` (tokens kept only on the canvas).
