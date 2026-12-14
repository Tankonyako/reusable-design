# Finding real assets on the web

`find-asset.mjs` searches the web for real logos, photos, icons and a site's own images, shows the candidates on one numbered contact sheet, and saves the pick with its source, author and licence.

```
node <plugin>/scripts/find-asset.mjs <project> logo monobank --site https://monobank.ua
node <plugin>/scripts/find-asset.mjs <project> photo "indoor swimming pool" --orientation landscape
node <plugin>/scripts/find-asset.mjs <project> icon "proxy server"
node <plugin>/scripts/find-asset.mjs <project> page https://stableproxy.com
node <plugin>/scripts/find-asset.mjs <project> pick 2 --as pool-spa
```

## Search or generate

| The design shows | Do |
|---|---|
| Another company's logo | `brand-logos.mjs --add <name>` first; a brand it lacks: `find-asset.mjs logo <name> --site <its site>`, then `brand-logos.mjs --add <name>=.design/brands/<name>.svg` (`logos.md`) |
| The product's own logo, images, screenshots | `find-asset.mjs page <the product's site>` and pick the real file (`logos.md`) |
| A real place, landmark, building, species, dish, object that must look like itself | `find-asset.mjs photo` |
| Mood, atmosphere, a scene that does not need to be a specific real thing, product shots of a fictional product | generate (`images.md`) |
| A symbol the project's icon set lacks | `find-asset.mjs icon`, then `icons.mjs --custom <name>=.design/icons/<name>.svg`, only when its stroke and grid match the set |

Don't know the brand's site? Find its official URL with the WebSearch tool first, then pass it as `--site` or to `page`.

## Steps

1. Search. The script prints numbered candidates and writes `.design/found/sheet.png`. Each logo and icon tile shows a light and a dark half.
2. Look at the sheet with Read before picking. Pick the official artwork: the SVG over a PNG, the brand's own site or Commons over anything else, a file at least 2× its largest display size. Never pick a favicon scaled up, a watermarked image, a screenshot of a logo, or a lookalike.
3. `pick <n> --as <name>`. Logos go to `.design/brands/`, icons to `.design/icons/`, photos and page images to `.design/found/`. Everything is recorded in `manifest.found` (source, page, author, licence). The script prints the next step.
4. Photos and PNG logos: `upload_asset`, record the blob in `manifest.assets`, use `<img src="/_blob/…">`. SVG logos go through `ui-brand` or `ui-logo`.

## Licences

- Photo search keeps only licences that allow commercial use (CC0, public domain, CC BY, CC BY-SA, Unsplash, Pexels). `--any-licence` widens it; never use that for a product design.
- **Credit**: a CC BY or BY-SA pick prints a credit line. Put it in the page's credits or footer and in `HANDOFF.md`. Keep `manifest.found` intact: it is the record of where every picked file came from.
- Logos are trademarks of their owners: use them only to name the real company or service.
- Never take images from paid stock sites, social media posts or search-engine image results, and never photos of identifiable private people.
- Unsplash and Pexels are searched only when `UNSPLASH_ACCESS_KEY` or `PEXELS_API_KEY` is set (environment, the `envFile` in `image-gen.json`, or `~/.config/reusable-design/keys.env`). Without them the free sources are Openverse and Wikimedia Commons.
