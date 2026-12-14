# Anti-slop

Patterns that mark a design as machine-made. Each one is cut unless the user's brief or brand asks for it. Rules marked **lint** are checked by `scripts/slop-rules.json`. To add a rule, add an entry there (`id`, `where`: `style`|`markup`, `pattern`, `message`, `level`: `warn`|`error`) and a line here.

## Decoration
- **Badges and pills** saying New, Beta, AI, Pro, Popular, Coming soon, a version number. A real status in a data table is not slop; a decorative one is. **lint: badge**
- Tracked-caps eyebrows above headings ("FEATURES", "HOW IT WORKS"), whether made with `text-transform` or typed in capitals with letter-spacing; a logo wordmark is exempt. **lint: eyebrow**
- 01 / 02 / 03 numbering on sections or cards. **lint: numbered-eyebrow**
- Accent bar on the left edge of cards. **lint: left-border-card**
- Gradient text; gradient washes and blobs; purple-to-blue anything. **lint: gradient-text, gradient-wash**
- Glows and neon shadows. **lint: glow**
- Emoji used as icons or bullets. **lint: emoji (error)**
- Sparkle or magic-wand icons next to anything "AI".
- A coloured word inside a headline.
- Glassmorphism panels over a blurred gradient, when nobody asked for glass. Background blur the user asks for (a frosted panel over a photo or map, a blurred photo behind text) is not slop: build it with a blur token and something real behind it.
- Bento grids of identical bordered tiles, each with an icon, a title and one line.
- A generic icon (card, coin, bank, wallet) or the name in a coloured box where a real company's logo belongs: payment methods, coins, stores, sign-in, integrations (`logos.md`). **lint: brand-without-logo**
- An invented logo mark: a lightning bolt, shield, globe, sparkle, hexagon or gradient blob next to the product name. Use the real logo, or a well-set wordmark (`logos.md`).

## Copy
- Filler verbs: unlock, supercharge, seamless, elevate, revolutionize, empower, effortless, next-level, cutting-edge, game-changer. **lint: slogan-words**
- Lorem ipsum. **lint: lorem (error)**
- Invented stats, logos of real companies, testimonials, star ratings in marketing copy. Write `[YOUR METRIC]` instead. Inside product UI (a dashboard's counts, a driver's stops), and live readings a marketing page shows from the product (today's water temperature, the next session, a price), believable sample values are expected; mark them once as sample data.
- Three-word slogans as section titles. A heading states its point.

## Layout
- Hero, then three feature cards, then a testimonial carousel, then a CTA band, then a footer, when the content doesn't call for it.
- Everything centred.
- Cards inside cards.
- Equal visual weight everywhere. Pick the one thing that matters on the screen and make it bigger.

## Requested looks lift rules

When the brief names a style, the matching rules above stop applying **for that look only**, and the style is built properly instead of as a cliché:

| Look named | Lifted rule ids | Done properly |
|---|---|---|
| liquid glass, glassmorphism, frosted | `gradient-wash`, `glow` | translucent surfaces from tokens (`glass-fill` rgba, `glass-stroke`, `glass-highlight`), a `.k-glass` class in `kit.css` with `backdrop-filter: blur(var(--glass-blur)) saturate(160%)`, a 1 px inner highlight, and a vivid backdrop to blur (a photo, map tiles, a generated image, or a large token-coloured shape), since glass over a flat ground looks grey. Text on glass passes 4.5:1. Menus, popovers, dropdowns, tooltips and tour steps opened inside a blurred panel cannot blur what is behind the panel (a `backdrop-filter` inside another samples only that panel), so give them an opaque or near-opaque fill token (add one to `tokens.json`, light and dark, next to `glass-fill`) plus a shadow token. |
| cyber, neon, terminal, synthwave | `glow`, `gradient-text`, `eyebrow` | black ground, one or two neon accents as tokens, glow as a shadow token (`--glow-accent`), monospace as a text style (`t-code`), a scanline or grid texture as a generated image or an uploaded SVG pattern (not a CSS gradient), and restraint: glow only on the one thing to look at per section |
| brutalist | `left-border-card` | heavy borders and raw type as tokens |

Record it in the manifest: `"look": {"name": "liquid glass", "allow": ["gradient-wash", "glow"]}`. The linter then skips those warnings. Errors (colour literals, emoji, lorem) are never lifted. On the Brainstorm page a round can lift rules too ("try gradients"): its `allow` in `manifest.brainstorm.rounds` covers only that round's files.
