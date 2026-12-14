# Starting from an existing brand

Setup asks about a brand first (`design-setup`, step 1b). An existing brand stops setup until its materials arrive; nothing is created before then, so tokens are never invented and then replaced.

## What to ask for

Send one short reply for the answer given, then wait:

- **Materials**: the logo (SVG best, else a PNG at least 512 px wide, on transparent ground if it has one), brand colours as hex (or the brand book or a screenshot that shows them), font names (and the font files when they are not on Google Fonts), and any screens, ads or a brand book PDF to match. Whatever they have is enough to start; missing pieces are derived and listed in the hand-over.
- **Site or repo**: the site's URL, or the path to the repository or folder that holds the theme (Tailwind config, CSS variables, theme files) and the logo.
- **Ideas**: three to five words for the mood, products or sites whose look they like and what they like about it, colours to use or to avoid, and how formal the copy is.

## Extracting

- **Files**: an SVG logo is kept as is and uploaded with `upload_asset`; a PNG logo is uploaded too, cut out first when it sits on a solid ground (`images.md`, background removal). A PDF or screenshot is read for its hexes and type; a colour picked from a raster is rounded to the brand's evident value, never averaged with antialiasing.
- **Site**: fetch the page and its stylesheets. Take CSS custom properties first, then the most-used colours on the header, buttons, links and text; `font-family` declarations and Google Fonts links; the logo from the header (`<svg>` or `<img>`), else the favicon or `og:image`. Take tokens only: never copy the site's layout or copy.
- **Repo**: read `tailwind.config.*`, `theme.*`, `tokens.json`, `*.scss` variables and the `:root` CSS variables; fonts from `@fontsource/*` packages or `@font-face`; the logo from `public/`, `assets/` or `static/`.
- A brand the user does not own or is not working for (a competitor's site, a famous company): ask whether they have the right to use it before taking anything, and never build a page that passes as that organisation.

## Mapping to tokens

- **accent**: the brand's primary colour. It must give 4.5:1 with `on-accent` for button text; when it does not, keep the brand colour for large fills and decoration and derive a deeper shade of the same hue for `accent` (buttons, links), and say so.
- **hover and press**: the same hue, one and two steps deeper (lighter in a dark theme).
- **Neutrals** (`bg`, `surface`, `text`, `line`): the brand's own when it defines them; otherwise tinted a little toward the brand hue, never pure grey on a warm brand.
- **danger, success, warning**: the brand's when defined, else the starter values adjusted to sit with the palette.
- **Dark theme**: derived only when the platform needs one or the brand has one; every pair rechecked with `a11y-check.mjs`.
- **Fonts**: a Google Fonts family is linked as usual. A font the user supplied, with a licence that allows web use, is uploaded and declared in `tokens.json` `type.fonts`. Otherwise the nearest Google Fonts family stands in, and the hand-over names the substitute.

Record the result in the manifest's `brand` (`manifest.md`): where each piece came from, and what was derived or substituted. The Look question is skipped; the hand-over shows the extracted palette and type so the user can correct a value before screens are built.
