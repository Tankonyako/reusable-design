#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, resolve, extname, basename } from 'node:path';
import { parseArgs } from 'node:util';

const usage = `usage: brand-logos.mjs <project> [--add a,b,name=source] [--flags lv,si] [--remove a,b] [--kit id] [--dry]

Real logos of other companies (payment methods, cards, wallets, coins, banks, social networks, stores, integrations)
as one kit component, ui-brand (props brand, size, tone color|mono). Never an abstract icon in their place.

  --add visa,mastercard,apple-pay   fetched from gilbarbara/logos (full colour) and simple-icons (mono, brand colour)
  --add monobank=logos/mono.svg     a local SVG, e.g. downloaded from the brand's own site
  --add monobank=https://…/logo.svg an SVG from the brand's own site (https only)
  --flags lv,si,cr                  country flags (ISO 3166 alpha-2) from lipis/flag-icons, as brand="flag-lv"
  --remove name,…                   drop logos (flags: flag-lv)
  --kit id                          the kit to write into (default: the kit without extends)
  --dry                             print what would be written
  --help                            this text

Sources are kept in .design/brands/ (<name>.svg, <name>.mono.svg), so the file rebuilds offline. A brand in no set
and with no SVG (only a PNG) is uploaded with upload_asset and shown as an <img> instead (references/assets.md).
Writes <root>/project/ui-brand.dc.html (area kit: ui-<area>-brand) and kits.<id>.brands in the manifest.`;

const readArgs = () =>
{
    try
    {
        return parseArgs({
            allowPositionals: true,
            options: {
                add: { type: 'string' },
                flags: { type: 'string' },
                remove: { type: 'string' },
                kit: { type: 'string' },
                dry: { type: 'boolean' },
                help: { type: 'boolean' },
            },
        });
    }
    catch (error)
    {
        console.error(`${error.message}\n\n${usage}`);
        process.exit(2);
    }
};
const { values: opts, positionals } = readArgs();
if (opts.help || !positionals.length)
{
    console.log(usage);
    process.exit(opts.help ? 0 : 2);
}

const COLOR_URL = (slug) => `https://cdn.jsdelivr.net/gh/gilbarbara/logos@main/logos/${slug}.svg`;
const MONO_URL = (slug) => `https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/${slug}.svg`;
const DATA_URL = 'https://cdn.jsdelivr.net/npm/simple-icons@latest/data/simple-icons.json';
const FLAG_URL = (code) => `https://cdn.jsdelivr.net/gh/lipis/flag-icons@main/flags/4x3/${code}.svg`;
const FETCH_TIMEOUT_MS = 20000;
const BRAND_DIR = join('.design', 'brands');

const list = (value) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const camel = (s) => s.replace(/[^a-zA-Z0-9]+(.)/g, (_, c) => c.toUpperCase()).replace(/^[^a-zA-Z]+/, '');
const titleOf = (s) => s.split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

const project = resolve(positionals[0]);
const manifestPath = join(project, '.design', 'manifest.json');
if (!existsSync(manifestPath))
{
    console.error(`no manifest at ${manifestPath}`);
    process.exit(2);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const kits = manifest.kits ?? {};
const kitId = opts.kit ?? Object.keys(kits).find((k) => !kits[k].extends) ?? Object.keys(kits)[0];
const kit = kits[kitId];
if (!kit)
{
    console.error(`no kit ${opts.kit ?? ''} in the manifest`);
    process.exit(2);
}
const root = join(project, manifest.root ?? '.design/canvas', 'project');
const fileStem = `${kit.prefix ?? 'ui-'}brand`;
const fileName = `${fileStem}.dc.html`;
const brandDir = join(project, BRAND_DIR);

const fetchText = async (url) =>
{
    try
    {
        const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
        return res.ok ? await res.text() : null;
    }
    catch
    {
        return null;
    }
};

let siData = null;
const simpleIconsData = async () =>
{
    if (siData === null)
    {
        const text = await fetchText(DATA_URL);
        try
        {
            const parsed = text ? JSON.parse(text) : [];
            siData = Array.isArray(parsed) ? parsed : (parsed.icons ?? []);
        }
        catch
        {
            siData = [];
        }
    }
    return siData;
};

const isSvg = (text) => typeof text === 'string' && /<svg[\s>]/i.test(text);

const cleanSvg = (raw, idPrefix, label) =>
{
    let svg = raw
        .replace(/<\?xml[^>]*\?>/gi, '')
        .replace(/<!DOCTYPE[^>]*>/gi, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<title>[\s\S]*?<\/title>/gi, '')
        .replace(/<desc>[\s\S]*?<\/desc>/gi, '')
        .replace(/<metadata>[\s\S]*?<\/metadata>/gi, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/\son[a-z]+="[^"]*"/gi, '')
        .trim();
    const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    for (const id of new Set(ids))
    {
        const safe = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        svg = svg
            .replace(new RegExp(`\\sid="${safe}"`, 'g'), ` id="${idPrefix}-${id}"`)
            .replace(new RegExp(`url\\(#${safe}\\)`, 'g'), `url(#${idPrefix}-${id})`)
            .replace(new RegExp(`href="#${safe}"`, 'g'), `href="#${idPrefix}-${id}"`);
    }
    const paintless = !/\bfill\s*[=:]/i.test(svg);
    svg = svg.replace(/<svg\b([^>]*)>/i, (_, attrs) =>
    {
        let a = attrs
            .replace(/\s(width|height|version|class|style|role|aria-label|aria-hidden)="[^"]*"/gi, '')
            .replace(/\sxmlns:xlink="[^"]*"/gi, '');
        if (!/viewBox=/i.test(a))
        {
            const w = /width="([\d.]+)/i.exec(attrs)?.[1];
            const h = /height="([\d.]+)/i.exec(attrs)?.[1];
            if (w && h)
            {
                a += ` viewBox="0 0 ${w} ${h}"`;
            }
        }
        const paint = paintless ? '; fill: currentColor' : '';
        return `<svg${a} role="img" aria-label="${label}" style="display: block; height: 100%; width: auto${paint}">`;
    });
    return svg.replace(/>\s+</g, '><');
};

const ARGS_PER = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

const pathBox = (d) =>
{
    const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i;
    const tokens = [];
    let pos = 0;
    let current = '';
    let argIndex = 0;
    while (pos < d.length)
    {
        const ch = d[pos];
        if (/[\s,]/.test(ch))
        {
            pos += 1;
            continue;
        }
        if (/[a-zA-Z]/.test(ch))
        {
            tokens.push(ch);
            current = ch.toLowerCase();
            argIndex = 0;
            pos += 1;
            continue;
        }
        const isFlag = current === 'a' && (argIndex % 7 === 3 || argIndex % 7 === 4);
        const m = isFlag ? /^[01]/.exec(d.slice(pos)) : NUMBER.exec(d.slice(pos));
        if (!m)
        {
            break;
        }
        tokens.push(m[0]);
        pos += m[0].length;
        argIndex += 1;
    }
    let x = 0;
    let y = 0;
    let startX = 0;
    let startY = 0;
    let cmd = 'M';
    const xs = [];
    const ys = [];
    const mark = (px, py) =>
    {
        xs.push(px);
        ys.push(py);
    };
    let i = 0;
    while (i < tokens.length)
    {
        if (/[a-zA-Z]/.test(tokens[i]))
        {
            cmd = tokens[i];
            i += 1;
            if (cmd.toLowerCase() === 'z')
            {
                x = startX;
                y = startY;
                continue;
            }
        }
        const lower = cmd.toLowerCase();
        const n = ARGS_PER[lower];
        if (!n || i + n > tokens.length)
        {
            break;
        }
        const a = tokens.slice(i, i + n).map(Number);
        i += n;
        const rel = cmd === lower;
        const ox = rel ? x : 0;
        const oy = rel ? y : 0;
        if (lower === 'h')
        {
            x = ox + a[0];
        }
        else if (lower === 'v')
        {
            y = oy + a[0];
        }
        else if (lower === 'a')
        {
            const ex = ox + a[5];
            const ey = oy + a[6];
            mark(Math.min(x, ex), Math.min(y, ey));
            mark(Math.max(x, ex), Math.max(y, ey));
            x = ex;
            y = ey;
        }
        else
        {
            for (let k = 0; k < n; k += 2)
            {
                mark(ox + a[k], oy + a[k + 1]);
            }
            x = ox + a[n - 2];
            y = oy + a[n - 1];
        }
        mark(x, y);
        if (lower === 'm')
        {
            startX = x;
            startY = y;
            cmd = rel ? 'l' : 'L';
        }
    }
    if (!xs.length)
    {
        return null;
    }
    const minX = Math.max(0, Math.min(...xs));
    const minY = Math.max(0, Math.min(...ys));
    const maxX = Math.min(24, Math.max(...xs));
    const maxY = Math.min(24, Math.max(...ys));
    return maxX > minX && maxY > minY ? [minX, minY, maxX - minX, maxY - minY] : null;
};

const monoSvg = (raw, label) =>
{
    const d = /<path[^>]*\sd="([^"]+)"/i.exec(raw)?.[1];
    if (!d)
    {
        return null;
    }
    const box = pathBox(d);
    const viewBox = box ? box.map((v) => Number(v.toFixed(3))).join(' ') : '0 0 24 24';
    return `<svg viewBox="${viewBox}" role="img" aria-label="${label}" style="display: block; height: 100%; width: auto">`
        + `<path d="${d}" style="fill: currentColor"></path></svg>`;
};

const existing = { ...(kit.brands?.logos ?? {}) };
for (const name of list(opts.remove))
{
    delete existing[name];
}

const added = [];
const failed = [];
const pending = {};
const regionName = new Intl.DisplayNames(['en'], { type: 'region' });
for (const code of list(opts.flags).map((c) => c.toLowerCase()))
{
    if (!/^[a-z]{2}$/.test(code))
    {
        failed.push(`${code}: a flag takes a two-letter ISO 3166 code`);
        continue;
    }
    const svg = await fetchText(FLAG_URL(code));
    if (!isSvg(svg))
    {
        failed.push(`${code}: no flag in lipis/flag-icons`);
        continue;
    }
    const name = `flag-${code}`;
    let label = code.toUpperCase();
    try
    {
        label = regionName.of(code.toUpperCase()) ?? label;
    }
    catch
    {
        label = code.toUpperCase();
    }
    pending[name] = { color: svg };
    existing[name] = { label, color: 'lipis/flag-icons' };
    added.push(name);
}
for (const item of list(opts.add))
{
    const [name, source] = item.split('=').map((s) => s.trim());
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name))
    {
        failed.push(`${name}: use lowercase letters, digits and hyphens`);
        continue;
    }
    const entry = { label: existing[name]?.label ?? titleOf(name) };
    if (source)
    {
        let text = null;
        if (/^https:\/\//.test(source))
        {
            text = await fetchText(source);
        }
        else if (/^http:/.test(source))
        {
            failed.push(`${name}: https only`);
            continue;
        }
        else
        {
            const path = resolve(source);
            text = existsSync(path) && extname(path).toLowerCase() === '.svg' ? readFileSync(path, 'utf8') : null;
        }
        if (!isSvg(text))
        {
            failed.push(`${name}: ${source} is not a readable SVG (a PNG goes through upload_asset as an <img>)`);
            continue;
        }
        pending[name] = { color: text };
        Object.assign(entry, { color: source.startsWith('https://') ? source : `file:${basename(source)}` });
    }
    else
    {
        const siSlug = name.replace(/-/g, '');
        const color = await fetchText(COLOR_URL(name));
        const mono = (await fetchText(MONO_URL(siSlug))) ?? (await fetchText(MONO_URL(name)));
        if (!isSvg(color) && !isSvg(mono))
        {
            failed.push(`${name}: in neither gilbarbara/logos nor simple-icons; download its SVG from the brand's own site and add it as ${name}=<file or https url>`);
            continue;
        }
        const data = (await simpleIconsData()).find((x) => x.slug === siSlug || x.slug === name);
        if (data?.title)
        {
            entry.label = data.title;
        }
        if (data?.hex)
        {
            entry.hex = data.hex;
        }
        pending[name] = { ...(isSvg(color) ? { color } : {}), ...(isSvg(mono) ? { mono } : {}) };
        if (isSvg(color))
        {
            entry.color = 'gilbarbara/logos';
        }
        if (isSvg(mono))
        {
            entry.mono = 'simple-icons';
        }
    }
    existing[name] = entry;
    added.push(name);
}

const sourceOf = (name, variant) =>
{
    if (pending[name]?.[variant])
    {
        return pending[name][variant];
    }
    const path = join(brandDir, variant === 'mono' ? `${name}.mono.svg` : `${name}.svg`);
    return existsSync(path) ? readFileSync(path, 'utf8') : null;
};

const names = Object.keys(existing).sort();
const branches = [];
const table = [];
for (const name of names)
{
    const entry = existing[name];
    const label = String(entry.label).replace(/[<>"&]/g, '');
    const key = camel(name) || `b${names.indexOf(name)}`;
    const color = sourceOf(name, 'color');
    const mono = sourceOf(name, 'mono');
    if (color)
    {
        branches.push(`<sc-if value="{{ show.${key}Color }}" hint-placeholder-val="{{ false }}">${cleanSvg(color, `${fileStem}-${name}`, label)}</sc-if>`);
    }
    const monoMarkup = mono ? monoSvg(mono, label) : null;
    if (monoMarkup)
    {
        branches.push(`<sc-if value="{{ show.${key}Mono }}" hint-placeholder-val="{{ false }}">${monoMarkup}</sc-if>`);
    }
    if (!color && !monoMarkup)
    {
        failed.push(`${name}: its stored SVG is missing from ${BRAND_DIR}; add it again`);
        continue;
    }
    table.push(`${JSON.stringify(name)}: { key: ${JSON.stringify(key)}, color: ${Boolean(color)}, mono: ${Boolean(monoMarkup)}, hex: ${JSON.stringify(entry.hex ?? '')} }`);
}
if (!table.length)
{
    console.error(failed.length ? failed.join('\n') : 'no logos: add some with --add visa,mastercard');
    process.exit(1);
}

const props = {
    brand: { editor: 'enum', options: names.filter((n) => table.some((t) => t.startsWith(JSON.stringify(n)))), default: names[0] },
    size: { editor: 'int', default: 24, min: 12, max: 96 },
    tone: { editor: 'enum', options: ['color', 'mono'], default: 'color' },
    $preview: { width: 160, height: 64 },
};
props.brand.default = props.brand.options[0];
const css = kit.tokens?.css ?? null;
const kitCss = kit.tokens?.kitCss ?? (css ? css.replace(/tokens\.css$/, 'kit.css') : null);
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Brand logo</title>
<script src="./support.js"></script>
${css ? `<link rel="stylesheet" href="${css}">\n` : ''}${kitCss ? `<link rel="stylesheet" href="${kitCss}">\n` : ''}</head>
<body>
<x-dc>
<helmet><style>body{margin:0}</style></helmet>
<span style="display: inline-flex; align-items: center; height: {{ height }}px; color: {{ ink }}; flex: none">${branches.join('')}</span>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='${JSON.stringify(props).replace(/'/g, '&#39;')}'>
class Component extends DCLogic {
renderVals() {
const brands = {
${table.join(',\n')}
};
const b = brands[this.props.brand] ?? brands[${JSON.stringify(props.brand.default)}];
const wantMono = this.props.tone === 'mono';
const variant = (wantMono && b.mono) || !b.color ? 'Mono' : 'Color';
const ink = variant === 'Mono' && !wantMono && b.hex ? '#' + b.hex : 'currentColor';
return { show: { [b.key + variant]: true }, height: Number(this.props.size ?? 24), ink };
}
}
</script>
</body>
</html>
`;

const summary = `${table.length} logo(s) -> ${join(root, fileName)}${added.length ? `\nadded: ${added.join(', ')}` : ''}${failed.length ? `\nnot added:\n  ${failed.join('\n  ')}` : ''}`;
if (opts.dry)
{
    console.log(`DRY ${summary}`);
    process.exit(failed.length ? 1 : 0);
}
mkdirSync(brandDir, { recursive: true });
for (const [name, variants] of Object.entries(pending))
{
    if (variants.color)
    {
        writeFileSync(join(brandDir, `${name}.svg`), variants.color);
    }
    if (variants.mono)
    {
        writeFileSync(join(brandDir, `${name}.mono.svg`), variants.mono);
    }
}
for (const name of list(opts.remove))
{
    for (const file of [`${name}.svg`, `${name}.mono.svg`])
    {
        if (existsSync(join(brandDir, file)))
        {
            unlinkSync(join(brandDir, file));
        }
    }
}
mkdirSync(root, { recursive: true });
writeFileSync(join(root, fileName), html);
kit.brands = { file: fileName, logos: existing };
kit.components ??= {};
kit.components[fileStem] = {
    ...(kit.components[fileStem] ?? {}),
    category: kit.components[fileStem]?.category ?? 'foundations',
    props: { brand: props.brand.options, size: 'int', tone: ['color', 'mono'] },
    box: kit.components[fileStem]?.box ?? 'auto,24px',
    generated: 'scripts/brand-logos.mjs',
};
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
const canvasPath = join(root, 'canvas.json');
let placedNote = '';
if (existsSync(canvasPath))
{
    const canvas = JSON.parse(readFileSync(canvasPath, 'utf8'));
    canvas.boards ??= {};
    if (!canvas.boards[fileName])
    {
        const page = kit.page ?? canvas.pages?.[0]?.id;
        canvas.boards[fileName] = { x: 0, y: 0, w: 160, h: 64, ...(page ? { page } : {}), title: 'Brand logo' };
        canvas.order ??= [];
        canvas.order.push(fileName);
        writeFileSync(canvasPath, JSON.stringify(canvas, null, 2) + '\n');
        placedNote = `\nadded a ${fileName} frame to canvas.json: run kit-layout.mjs to place it`;
    }
}
console.log(summary + placedNote);
process.exit(failed.length ? 1 : 0);
