# Logos: the product's own and other companies'

Two different things, both real, never drawn from imagination.

## Other companies' logos (`ui-brand`)

Wherever the design names another company, show that company's real logo: payment methods (Visa, Mastercard, PayPal, Apple Pay, Google Pay, banks, wallets), coins (BTC, ETH, USDT), app stores, social networks, sign-in providers, integrations, "trusted by" rows, shipping carriers. An icon from the icon set (a card, a coin, a bank building, a wallet) in their place is an error, and so is the company's name typed in a coloured box.

One kit component holds them all, generated, never hand-drawn:

```
node <plugin>/scripts/brand-logos.mjs <project> --add visa,mastercard,paypal,apple-pay,google-pay,bitcoin,ethereum,tether
```

- It fetches the full-colour SVG from gilbarbara/logos and the one-colour SVG plus brand colour from Simple Icons (both on jsDelivr), keeps the sources in `.design/brands/`, and writes `ui-brand.dc.html` (props `brand`, `size` = height in px, `tone` = `color` | `mono`) and `kits.<id>.brands` in the manifest. When `canvas.json` has no frame for it, it adds one; run `kit-layout.mjs` after.
- **A brand in neither set** (a local bank, a regional wallet, a small SaaS): the script says so. Find it with `node <plugin>/scripts/find-asset.mjs <project> logo <name> --site <the brand's site>` (Wikimedia Commons and the brand's own site; `finding-assets.md`), look at the contact sheet, `pick <n> --as <name>`. By hand: the logo from the brand's own website or its press/brand page: the SVG in the site header, or the SVG/PNG from the press kit. Never a favicon or a small `apple-touch-icon` scaled up, never a logo from a random logo site, never a redraw. Save it to `.design/brands/` and add it: `--add monobank=.design/brands/monobank.svg` (or `=https://…/logo.svg`). A brand that only has a PNG: upload it with `upload_asset` (at least 2× its largest display size, transparent ground) and show it as `<img src="/_blob/…" alt="Monobank">` inside the component that lists methods, recorded in `manifest.assets`.
- **Use**: `<dc-import name="ui-brand" brand="visa" size="24"></dc-import>`. Same height for every logo in a row or grid (logos keep their own width), centred in equal tiles. On dark or glass grounds use `tone="mono"` with a light `color` on the parent, or the brand's own white version when it has one.
- **Countries** get their real flag, never a two-letter text chip: `node <plugin>/scripts/brand-logos.mjs <project> --flags lv,si,cr` (ISO 3166 alpha-2, from lipis/flag-icons) adds `flag-<iso2>` to `ui-brand`, used as `<dc-import name="ui-brand" brand="flag-lv" size="16">`. Size it like the text beside it; its accessible label is the country name.
- **Never** recolour a full-colour logo, stretch it, add effects (shadow, glow, gradient), crop it, or put it in a circle it was not designed for. A crypto method shows a small row of real coin logos, not a generic coin icon.
- The linter warns (`brand-without-logo`) when a screen or kit file names a known brand (Visa, PayPal, Apple Pay, …) and neither it nor a kit component it imports uses `ui-brand` or an uploaded image.
- These logos are trademarks of their owners: use them only to name the real service, as payment and sign-in screens do.

## The product's own logo (`ui-logo`)

- **The product already has one** (brand materials, the product's own site, the screenshots the user sent): use that exact logo, never a lookalike. `find-asset.mjs <project> page <the product's site>` lists the site's logo files first. Otherwise get it as `brand.md` says (the SVG from the site header or the brand files; a PNG at least 512 px wide, cut out when it sits on a solid ground), save it to `.design/brands/<product>.svg` and build `ui-logo` around it. Variants: `full` (mark plus name) and `mark`, tones for light and dark grounds. Keep its proportions and clear space.
- **No logo exists**: make a wordmark, not clip-art. The product name set in the display font at a heavy weight, tracking tuned by eye (tighter for large sizes), optical kerning checked on the screenshot, one colour from the tokens. Add a mark only when the user asks for one, and then a simple geometric form built from the name (an initial, a monogram, a shape that means something in the product), drawn on a grid with the same stroke or corner logic as the type. Never a generic glyph (a lightning bolt, a shield, a globe, a sparkle, a hexagon, a gradient blob) next to the name.
- Look at it at 16, 24 and 40 px on the screenshot before publishing: a mark that turns to mush at 16 px or a wordmark that reads like body text is not done.
