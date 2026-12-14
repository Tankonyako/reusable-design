# reusable-design

A Claude Code plugin for kit-first design on Claude Design canvases (claude.ai artifacts): screens are assembled from a reusable `dc-import` UI kit, values come from tokens, headings from text styles, and every check runs on the real render.

[![reusable-design: kit components from ten projects, screens built from them, the checks, and the demo projects. Click for the full-quality video.](docs/showcase.gif)](https://cdn.jsdelivr.net/gh/Tankonyako/reusable-design@main/docs/showcase.mp4)

Each skill is also a slash command:

| Command | Does |
|---|---|
| `/reusable-design:design-setup [canvas or title] [projects]` | Asks first whether a brand exists and, if so, waits for its logo, colours and fonts (or a site or repo to read them from). Then an interview (projects, kit scope and page, component storage, tokens, look, starter components, states, icon set, platform, breakpoints, images, permissions), then builds the canvas, a Design System artifact, the UI kit laid out by category and `.design/manifest.json` |
| `/reusable-design:design-check [screens]` | Lint, accessibility, kit reuse, then every screen rendered in Chrome at each breakpoint with measured faults; fixes what it can and saves evidence to `.design/checks/<DD-MM-YY>/<theme>/` |
| `/reusable-design:design-brainstorm [topic] [count]` | N genuinely different variants of a section or screen on a temporary Brainstorm page (kit rules relaxed, slop rules kept), then the pick rebuilt kit-first on the real screen |
| `reusable-design` (loads by itself) | The discipline: kit components by `<dc-import>`, `var(--token)` values, `t-*` text styles, uploaded assets, anti-slop, screens linked for Play, canvas comments turned into changes, charts and tables for dashboards, and a `.design/HANDOFF.md` brief for whoever builds the app |

`design-setup` also runs by itself when design work starts in a project without a manifest; `design-check` after the first build of a screen set.

## Install

```bash
claude plugin marketplace add Tankonyako/reusable-design
```

```bash
claude plugin install reusable-design@reusable-design
```

Add `--scope project` to both to install it for one project only (recorded in that project's `.claude/settings.json`). Claude Code installs the scripts' npm packages (`package.json`, pinned, with a lockfile) by itself.

Image keys, once (kept in Claude Code's credential store, used only by the plugin's image tools):

```
/plugin configure reusable-design
```

Without them the image script reads `OPENAI_API_KEY`/`GEMINI_API_KEY` from the environment, a project `.env` (`envFile`), or `~/.config/reusable-design/keys.env`.

The render check needs Google Chrome or Chromium and Node 22. It renders the local canvas copy in headless Chrome on `localhost`; it never opens claude.ai.

### From a clone

For working on the plugin itself:

```bash
git clone https://github.com/Tankonyako/reusable-design.git
```

```bash
cd reusable-design && npm ci --ignore-scripts
```

```bash
claude --plugin-dir /path/to/reusable-design
```

A local folder gets no automatic package install, so run `npm ci --ignore-scripts` again after `package.json` changes.

## Layout

```
.claude-plugin/   plugin.json (userConfig image keys, images MCP server), marketplace.json
hooks/            hooks.json, run-node.sh (finds node, fails open)
skills/
├── reusable-design/  SKILL.md + references/ (tokens, kit, states, breakpoints, assets, images, manifest, anti-slop)
├── design-setup/     SKILL.md
├── design-brainstorm/ SKILL.md
└── design-check/     SKILL.md + visual-check.md (screenshot fallback) + templates/NOTES.md
scripts/
├── render-check.mjs     every artboard and breakpoint rendered locally: measurements, screenshots, pixel compare
├── local-canvas.mjs     local server for the canvas copy, /_blob/ images from manifest.assets
├── local-runtime.js     support.js for local renders: the .dc.html format (holes, sc-if, sc-for, dc-import, state)
├── chrome.mjs           headless Chrome through puppeteer-core (your installed Chrome, no download)
├── png-stitch.mjs       joins screenshot segments of tall frames into one PNG (pngjs)
├── kit-usage.mjs        kit components no screen uses, tokens and text styles nothing references (report only)
├── lint-canvas.mjs      linter, CLI and PreToolUse hook (colours, kit redraws, headings, imports, slop)
├── a11y-check.mjs       token contrast in every theme, names, labels, alt, heading order, targets
├── tokens-css.mjs       tokens.json to tokens.css, with responsive text sizes
├── kit-layout.mjs       kit page, screen rows and brainstorm rounds on the canvas
├── icons.mjs            ui-icon from Phosphor, Lucide, Tabler, Heroicons or Material, plus custom SVGs
├── brand-logos.mjs      ui-brand: real logos of payment methods, coins, stores, integrations
├── find-asset.mjs       search the web for logos, photos, icons and a site's images; contact sheet, pick, credit
├── gen-image.mjs        OpenAI and Nano Banana images in draft/standard/high/max, cost log, background removal
├── mcp-images.mjs       images MCP server on the MCP SDK (generate_images, remove_background, image_cost, image_models)
├── bg-setup.mjs         local rembg + BiRefNet environment
└── session-context.mjs  SessionStart summary of the manifest
```

Scripts are Node ESM (Node 22.12+). Packages: `@modelcontextprotocol/server` and `zod` (image tools server), `puppeteer-core` and `pngjs` (render check), `culori` (contrast check). The hooks (`session-context.mjs`, `lint-canvas.mjs`) use none, so they work before `npm ci`. Code style: Allman braces, 4 spaces, single quotes, semicolons, about 120 columns, no explanatory comments.

## Lint by hand

```bash
node scripts/lint-canvas.mjs <project>/.design/canvas/project
```

## Tests

Saved scenarios in `evals/` run with Claude Code's plugin evals (`claude plugin eval`, Claude Code 2.1.269+):

| Case | Checks |
|---|---|
| `brand-stops-setup` | "We already have a brand" makes setup ask for logo, colours and fonts and stop, with nothing created |
| `screen-kit-first` | a new screen on the Tempo fixture imports kit components, has no hard-coded colours, raw buttons or inline font sizes, is recorded in the manifest, and the lint ran |
| `brainstorm-variants` | a brainstorm writes `bs-*` variants, records the round and asks for a pick |

```bash
claude plugin eval . --scaffold --allow-tools Write Edit Bash --trust-plugin --no-publish
```

Add `--case <name>`, `--runs 1` or `--ablation none` for a quicker, cheaper run. Runs have no claude.ai connector, so the cases work on a local copy (`evals/fixtures/tempo`, copied into each run by the case's `scaffold.sh`) and skip publishing. Results go to `evals/results/` (ignored by git).

## License

MIT, see [LICENSE](LICENSE).
