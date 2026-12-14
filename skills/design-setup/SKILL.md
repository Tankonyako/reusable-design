---
name: design-setup
description: "Set up a kit-first Claude Design canvas for a project: structure and kit questions, design system, tokens, UI kit, icons, images, permissions and the design memory. Use when design work starts in a project without .design/manifest.json, or when asked to set up or reconfigure the design canvas."
argument-hint: "[canvas link or title] [project names…]"
---

# Setup: canvas, design system, UI kit, memory

`/design-setup [canvas link or title] [projects]`: interview with `AskUserQuestion`, then build the canvas, the design system, the UI kit and `.design/manifest.json`. Run once per project. A manifest exists already: ask whether to reconfigure (keep the canvas) or stop. Load the `reusable-design` skill first; files named `*.md` here are in its `references/` folder, `<plugin>` is the plugin's root.

## 1. Look before asking (no questions yet)

- `guide` with intent `design`. It names the Design type's slug and the Design System type's slug: keep both for `manifest.types`.
- Existing Design Systems are listed only on the reuse path: when the message names or links one, or asks to reuse one, `list_artifacts` with `type: "Design System"`. A request for a new system never lists them.
- The command's arguments or the user's message may give a canvas link (reuse that canvas), a title, project names or a brand. A given answer is never asked again.

## 1b. Ask: existing brand (its own `AskUserQuestion` call, first)

Skip only when the message already brings brand material (a logo, hexes, fonts, a brand site or repo) or says there is no brand. A message that says a brand exists but brings none counts as the first answer: ask for the materials and stop, without asking this question.

**Brand**, header "Brand", single choice: "Does this product already have a brand (logo, colours, fonts, a site)?" Options:
- "Yes, I'll send materials": logo, colours, fonts, brand book, screenshots.
- "Yes, take it from a site or repo": a URL or a folder path.
- "No, but I have ideas": mood, references, colours to use or avoid.
- "No, suggest looks (Recommended)": setup continues and offers three looks.

Any answer but the last **stops the setup here**: create nothing yet. Reply with what to send for that answer (`brand.md`, What to ask for), end the turn and wait. A site or repo given in the answer's notes is read at once instead. When the materials or ideas arrive, extract the brand as `brand.md` describes, then continue at step 2. Nobody to answer: the last option.

## 2. Ask: structure (one `AskUserQuestion` call, at most 4 questions)

Leave out any question already answered. Tag every call `"metadata": {"source": "reusable-design-setup"}`.

1. **Projects**, header "Projects", single choice: "Will this canvas hold one project or several?"
   - "One project (Recommended)": screens on one page
   - "Several projects": one page per project
2. **Kit scope**, header "Kit scope", single choice: "Should one UI kit serve the whole canvas, or should each page have its own?"
   - "Whole canvas (Recommended)": one kit; every page imports it
   - "Shared + per area": one base kit (buttons, fields, icons, type) that every part uses, plus a kit for each part of the product, such as the marketing site and the dashboard. Recommended when one canvas holds parts that look related but need different components
   - "Per page": each page gets its own kit and tokens, sharing nothing
3. **Kit placement**, header "Kit page", single choice: "Where does the UI kit sit?"
   - "Its own page (Recommended)": a "UI kit" page beside the screens
   - "Same page as screens": kit blocks above the screens
   With several projects and a whole-canvas kit, recommend "Its own page" and say why in the description.
4. **Component storage**, header "Storage", single choice: "How should kit components be stored?"
   - "File per component (Recommended)": each component is its own frame under its category label, with a category frame of all of them below
   - "File per category": one frame per category holds all its components; screens pick one with a `part` prop

## 3. Ask: content (a second call, at most 4 questions)

5. **Variables**, header "Variables", single choice: "Where should the design tokens (colours, type, spacing) live?"
   - "New design system (Recommended)": a Design System artifact; tokens show in the canvas Theme menu
   - "Reuse an existing system": only now `list_artifacts` with `type: "Design System"`, then ask which in the next call: the marked default first, then the user's own (`mine`) systems that have a `project/tokens.json`, most recent first, at most 4, each labelled with the system's title
   - "Canvas only": tokens kept on this canvas; no Theme menu entries
6. **Look** (skip if a brand or existing system was given; after "No, but I have ideas", build the three options from those ideas), header "Look": three concrete directions for this product, each naming its ground, accent and type, e.g. "White, cobalt, Inter". Other takes brand hexes. Avoid the anti-slop palettes. Used only if the tokens are new.
7. **Starter kit**, header "Components", multiSelect: "Which component categories should the kit start with?"
   - "Controls (Recommended)": button, text field, select, checkbox
   - "Navigation": nav bar, tabs, breadcrumb. Mark it "(Recommended)" too for a website, which needs a nav bar on every page
   - "Content and data": card surface, list row, stat, avatar; plus table, pagination and chart (`data-components.md`) for a dashboard or app. Mark it "(Recommended)" for a dashboard
   - "Feedback": alert, empty state, dialog

   Foundations is always included.
8. **States**, header "States", single choice: "How should states (hover, disabled, empty, loading…) be shown?"
   - "Both (Recommended)": working prototypes plus a static frame per important state
   - "Interactive only": components and screens react on Play; no state frames
   - "Separate frames": static frames per state; nothing reacts

## 3b. Ask: only what is still unknown (a third call, and a fourth for what does not fit; skipped when nothing is)

- **Icons** (skip when the request names a set), header "Icons": "Which icon set should the kit's ui-icon use?" Options: "Phosphor (Recommended)" (six weights, duotone included), "Lucide", "Tabler", "Heroicons". Other takes Material Symbols or a weight ("Phosphor bold"). The set is generated into `ui-icon` by `scripts/icons.mjs` (`kit-components.md`, Icons); changing it later regenerates the same component.
- **Platform** (skip when the request says "app", "website", "dashboard"…), header "Platform": "What are the screens for?" Options: "Website / web app (Recommended)" (fluid pages), "Phone app" (390×844 frames), "Both".
- **Breakpoints** (skip when the request names widths), header "Breakpoints", multiSelect: "Which widths should screens be shown at?" Options: "Desktop 1440", "Tablet 834", "Mobile 390". Mark the platform's default "(Recommended)": Desktop for a website, Mobile for a phone app, both for "Both". Every listed width beyond a screen's own gets a breakpoint frame beside it, and the render check looks at every listed width (`breakpoints.md`). Nobody to answer: the platform's default.
- **Images** (only when the work will need imagery nobody supplied, and `.design/image-gen.json` is missing), header "Images": "Generate images when the design needs them?" Options: "OpenAI (Recommended)", "Nano Banana (Gemini)", "No generated images". The default tier is `standard`; never set `high` or `max` as the default. Keys come from the plugin config (`images.md`, Keys): after the answer, call `image_models`; if the chosen provider has no key, ask the user to run `/plugin configure reusable-design`. A `.env` path the user names goes into `envFile`. Never ask them to paste a key. Write the config per `images.md`.
- **Cut-outs** (when Images is not "No generated images", or the user will bring product photos), header "Cut-outs": "How should backgrounds be removed from images?" Options: "Local BiRefNet (Recommended)" (free, keeps the pixels, runs on this machine; installs rembg into `~/.cache/reusable-design/rembg`, about 0.5 GB, plus the 0.9 GB model), "Photoroom API" (~$0.02 an image, needs `PHOTOROOM_API_KEY`), "fal.ai API" (~$0.01, needs `FAL_KEY`), "Not needed". Write `removeBg` into `.design/image-gen.json`.
- **Permissions**, header "Permissions": "Let design work run without prompts for artifact tools, asset downloads and this plugin's scripts?" Options: "Allow (Recommended)" (writes the rules in step 4.1), "Ask each time". A permission change needs this yes from the user; with nobody to answer, skip step 4.1 and list the rules in the hand-over for the user to add.
- **Names** (several projects, none given), header "Names": "What are the projects called?" Options: "Name them later" (one page "Project 1" for now) and one guessed from context, if any. The card's Other field takes typed names.

A look named in the request (liquid glass, cyber, brutalist…) is not asked again: build the tokens for it and record `look` in the manifest (`anti-slop.md`, Requested looks).

Nobody to answer (headless, subagent, timed out)? Take every Recommended option (Phosphor icons; local BiRefNet only if `bg-setup.mjs --check` already passes, else "Not needed") except Permissions (skip step 4.1 and list its rules in the hand-over), decide the rest, and list the assumptions in the final message.

## 4. Build

`root` = `<project>/.design/canvas`; each canvas file sits at `<root>/project/<its canvas path>` (e.g. `<root>/project/ui-button.dc.html`).

1. **Allowances**, only after "Allow": merge these rules into `<project>/.claude/settings.json` `permissions.allow`, keeping existing entries and removing none.
   - Artifact tools: `mcp__claude-artifacts__guide`, `…__list_artifacts`, `…__list_types`, `…__describe_type`, `…__get_artifact`, `…__read_artifact`, `…__list_files`, `…__read_file`, `…__read_asset`, `…__list_assets`, `…__create_from_type`, `…__publish_files`, `…__edit_version`, `…__copy_file`, `…__copy_asset`, `…__upload_asset`. Never `delete_artifact` or `delete_asset`.
   - Asset downloads: `WebFetch`, `Bash(curl -fsSL:*)`.
   - Plugin scripts: `Bash(node <plugin>/scripts/:*)` with the plugin's absolute path (layout, lint, tokens, icons, images, bg-setup).
   - Icon sets: `WebFetch(domain:cdn.jsdelivr.net)`, `WebFetch(domain:data.jsdelivr.com)`.
   - Image tools: `mcp__plugin_reusable-design_images__generate_images`, `…__remove_background`, `…__image_cost`, `…__image_models`.
1b. **Background removal**, after "Local BiRefNet": `node <plugin>/scripts/bg-setup.mjs` (installs `requirements-rembg.txt` into its own environment and downloads the model once; `--check` reports whether it is ready). Run it in the background, since it can take minutes, and carry on. If it fails, say so in the hand-over and leave `removeBg.provider` as `local`; it can be re-run later.
2. **Canvas**: reuse the given one (`get_artifact`, then `list_files`), or `create_from_type` with the Design type and the title (the user's words, else the project folder's name in sentence case).
3. **Design system**:
   - New: `create_from_type` with the Design System type, titled "<Product> design system". Its local files go in `<project>/.design/system/project/…`. Follow that type's instructions for a first system, but take the token set from `tokens.md` (its spacing scale as given there, plus any token the look needs, recorded in `manifest.decisions`; a second theme only when the look has one, so a "pure black" brand may ship one theme) over the type's "small first system" sizes: `project/tokens.json` (shape and starter in `tokens.md`, with the chosen look), `project/README.md` (which names the tokens and text styles and says screens use `.t-*` classes), the cover, and the index last.
   - Existing: read its `project/README.md` + `project/tokens.json`. If its tokens lack text styles named `t-*`, map its styles in the manifest's `textStyles` instead of renaming them.
   - Canvas only: write `project/ds/<folder>/tokens.json` directly.
4. **Install** on the canvas (`tokens.md`, Installing): copy `tokens.json`, generate `tokens.css`, add the `designSystems` record (not for canvas only). `copy_file` is a publish of its own; run it right after the first publish of `canvas.json`.
5. **Pages** in `canvas.json`:
   - one project with an own-page kit: pages `kit` "UI kit" and `app` "<Project>"
   - one project with a same-page kit: a single page
   - several projects: one page per project; plus a `kit` page if the kit is whole-canvas and on its own page
   - per-page kits: each kit sits on its project's page (same-page) or on its own page "UI kit — <Project>"
   - `launch`: `{"view":"canvas","page":"<kit page>"}`
   - `Main.dc.html` is reserved for the first real screen (usually the home or landing page), so setup writes no screens. The screens pages stay empty until the user asks for one.
6. **Starter kit**, laid out per `kit-components.md` (Storage, The kit page):
   - Before the first script runs, write `canvas.json` (step 5) and the manifest skeleton (`v`, `root`, `types`, `canvas`, `kits.<id>` with `prefix`, `storage`, `tokens`, `categories`); step 7 completes it. `icons.mjs` and `kit-layout.mjs` read both; `icons.mjs` adds the `ui-icon` frame only when `canvas.json` exists.
   - Other companies' logos: when the product shows payment methods, cards, coins, banks, stores, sign-in providers or integrations, generate `ui-brand` with their real logos now (`brand-logos.mjs`, `logos.md`), fetching any brand missing from the sets from its own site. The product's logo is the real one when it exists (`logos.md`), never an invented mark.
   - Foundations first: `ui-icon` and, for a brand, `ui-logo`. The icon list is chosen for this project every time, never copied from another project or a fixed list:
     1. List what the project needs: the controls of the chosen starter categories (a select needs a chevron, a dialog a close, an alert its status icons), then the product's own nouns and actions from the brief and the planned pages (a sushi menu: fish, bowl, chili; an observatory: telescope, moon, ticket).
     2. Look them up in the chosen set in one call: `node <plugin>/scripts/icons.mjs <project> --set <set> --search telescope,moon,ticket,…`. It prints matches per term.
     3. Generate: `--add <names>`, naming each icon by what it means in this product; `--add <name>=<set-name>` when the set calls it something else (`--add close=x,search=magnifying-glass`).
     4. Nothing fitting in the set: try another term, or draw a single-colour SVG and add it with `--custom <name>=<file.svg>` (Icons in `kit-components.md`). Never substitute an unrelated icon.
   - with `mobile` or `tablet` in `breakpoints`: `meta.responsive` sizes in `tokens.json` (`tokens.md`), and a compact form plus a 390 px demo for each row component (`breakpoints.md`)
   - then each chosen category (3 or more: build them in parallel, as in the `reusable-design` skill's "Big builds in parallel"; foundations stay in this session since every category imports `ui-icon`): its label note, its component files or category file, its category frame; with `states` `frames` or `both`, the category frame has the state columns (`states.md`)
   - written locally only; step 8 publishes it all in one `publish_files` call with `canvas.json`, `tokens.css` and `kit.css` (`kit-components.md`, Publishing the kit), then `copy_file` of `tokens.json`
7. **Memory**: when images are on, write `direction` into `.design/image-gen.json` from the look or brand (`images.md`). Write `.design/manifest.json` (`manifest.md`) before laying out, since the layout script reads it: `platform`, `breakpoints`, `look` (if any), `states`, `storage`, `categories`, and every component's category, props, `box` and `usedBy` (screens and kit components that import it).
8. **Layout and lint**: `node <plugin>/scripts/kit-layout.mjs <project>` and `node <plugin>/scripts/lint-canvas.mjs <root>/project`, which must report zero errors, then the publish, then the render check of the kit page (`/design-check`, step 3, `--only` the kit files). Add `.design/canvas/` and `.design/assets/` to `.gitignore` only if the project is a git repo and the user agrees.

Where a type asks for something the user's own rules forbid (a comment in the cover SVG, say), follow the user's rules and record the derivation in `manifest.decisions`. The system's `tokens.css` exists only after someone saves its page, so every `var()` in the cover carries a fallback value: `var(--accent, #f2b441)`.

## 5. Hand over

One short message:
- the canvas link and the design system link
- the pages it made
- the kit components
- the assumptions taken
- the breakpoints it will show ("Desktop 1440; say if you want Mobile or Tablet frames too")
- the render check: clean, fixed (what), or skipped because Chrome is not installed
- what to do next: "ask for a screen; it will be built from this kit"

When the plugin is installed, say that the publish lint and the session hook are active from now on; otherwise say to run the linter before each publish. List the permission rules only when Permissions was skipped for lack of an answer, not after an explicit "Ask each time".
