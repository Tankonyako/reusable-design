#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ICON_DIR = join('.design', 'icons');

const STROKE = { thin: 1, light: 1.5, regular: 2, bold: 2.5 };
const SETS = {
    phosphor: {
        pkg: '@phosphor-icons/core',
        licence: 'MIT',
        weights: ['regular', 'bold', 'light', 'thin', 'fill', 'duotone'],
        path: (n, w) => `assets/${w}/${n}${w === 'regular' ? '' : `-${w}`}.svg`,
        viewBox: '0 0 256 256',
        paint: () => 'fill',
    },
    lucide: {
        pkg: 'lucide-static',
        licence: 'ISC',
        weights: ['regular', 'bold', 'light', 'thin'],
        path: (n) => `icons/${n}.svg`,
        viewBox: '0 0 24 24',
        paint: (w) => STROKE[w],
    },
    tabler: {
        pkg: '@tabler/icons',
        licence: 'MIT',
        weights: ['regular', 'bold', 'light', 'thin', 'fill'],
        path: (n, w) => `icons/${w === 'fill' ? 'filled' : 'outline'}/${n}.svg`,
        viewBox: '0 0 24 24',
        paint: (w) => (w === 'fill' ? 'fill' : STROKE[w]),
    },
    heroicons: {
        pkg: 'heroicons',
        licence: 'MIT',
        weights: ['regular', 'fill'],
        path: (n, w) => `24/${w === 'fill' ? 'solid' : 'outline'}/${n}.svg`,
        viewBox: '0 0 24 24',
        paint: (w) => (w === 'fill' ? 'fill' : 1.5),
    },
    material: {
        pkg: '@material-symbols/svg-400',
        licence: 'Apache-2.0',
        weights: ['regular', 'fill', 'rounded', 'rounded-fill', 'sharp', 'sharp-fill'],
        path: (n, w) =>
        {
            const style = w.startsWith('rounded') ? 'rounded' : w.startsWith('sharp') ? 'sharp' : 'outlined';
            return `${style}/${n}${w.endsWith('fill') ? '-fill' : ''}.svg`;
        },
        viewBox: '0 -960 960 960',
        paint: () => 'fill',
    },
};

const usage = `usage:
  icons.mjs <project> [--set phosphor|lucide|tabler|heroicons|material] [--weight <w>] [--kit <id>]
                      [--add name,name=set-name] [--remove name,name] [--map name=set-name,...]
                      [--custom name=file.svg,...] [--dry]
  icons.mjs <project> --search <term,term,...> [--set <set>]
  icons.mjs --sets
Names are the project's own (cart, telescope, close…). Each resolves through the project's map, else the set's
own name; --add close=x maps and adds in one step. --custom copies a single-colour SVG to .design/icons/ and
embeds it. Writes <root>/project/ui-icon.dc.html (per-page kit: ui-<page>-icon.dc.html) and kits.<id>.icons.`;

const readArgs = () =>
{
    try
    {
        return parseArgs({
            allowPositionals: true,
            options: {
                add: { type: 'string' },
                custom: { type: 'string' },
                dry: { type: 'boolean' },
                help: { type: 'boolean' },
                kit: { type: 'string' },
                map: { type: 'string' },
                remove: { type: 'string' },
                search: { type: 'string' },
                set: { type: 'string' },
                sets: { type: 'boolean' },
                update: { type: 'boolean' },
                weight: { type: 'string' },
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
const list = (value) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);

if (opts.help || (!positionals.length && !Object.keys(opts).length))
{
    console.log(usage);
    process.exit(0);
}
if (opts.sets)
{
    for (const [id, s] of Object.entries(SETS))
    {
        console.log(`${id.padEnd(10)} ${s.pkg.padEnd(28)} ${s.licence.padEnd(11)} weights: ${s.weights.join(', ')}`);
    }
    process.exit(0);
}

const project = resolve(positionals[0] ?? '.');
const manifestPath = join(project, '.design', 'manifest.json');
if (!existsSync(manifestPath))
{
    console.error(`no manifest at ${manifestPath}`);
    process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const kitIds = Object.keys(manifest.kits ?? {});
const baseKits = kitIds.filter((id) => !manifest.kits[id].extends);
if (!opts.kit && kitIds.length > 1 && baseKits.length !== 1)
{
    console.error(`this canvas has several kits (${kitIds.join(', ')}): pass --kit <id> for the kit whose ui-icon to change`);
    process.exit(2);
}
const kitId = opts.kit ?? (kitIds.length > 1 ? baseKits[0] : kitIds[0]) ?? 'main';
manifest.kits ??= {};
if (!manifest.kits[kitId] && !opts.kit && !Object.keys(manifest.kits).length)
{
    manifest.kits[kitId] = { prefix: 'ui-', components: {} };
}
const kit = manifest.kits[kitId];
if (!kit)
{
    console.error(`no kit "${kitId}" in the manifest`);
    process.exit(1);
}
const current = kit.icons ?? {};
const setId = opts.set ?? current.set ?? 'phosphor';
const set = SETS[setId];
if (!set)
{
    console.error(`unknown set "${setId}" (${Object.keys(SETS).join(', ')})`);
    process.exit(2);
}
const switching = current.set && current.set !== setId;
const weight = opts.weight ?? (switching ? 'regular' : current.weight ?? 'regular');
if (!set.weights.includes(weight))
{
    console.error(`${setId} has no weight "${weight}" (${set.weights.join(', ')})`);
    process.exit(2);
}

const jsonFetch = async (url) =>
{
    const r = await fetch(url);
    if (!r.ok)
    {
        throw new Error(`${r.status} ${url}`);
    }
    return r.json();
};
const version = switching || !current.version || opts.update
    ? (await jsonFetch(`https://data.jsdelivr.com/v1/packages/npm/${set.pkg}/resolved?specifier=latest`)).version
    : current.version;
const listing = await jsonFetch(`https://data.jsdelivr.com/v1/packages/npm/${set.pkg}@${version}?structure=flat`);
const files = new Set(listing.files.map((f) => f.name.replace(/^\//, '')));

const setNames = () =>
{
    const probe = set.path('@@', weight);
    const dir = probe.slice(0, probe.lastIndexOf('/') + 1);
    const suffix = probe.slice(probe.indexOf('@@') + 2);
    return [...new Set([...files]
        .filter((f) => f.startsWith(dir) && f.endsWith(suffix) && !f.slice(dir.length).includes('/'))
        .map((f) => f.slice(dir.length, f.length - suffix.length))
        .filter((n) => !(setId === 'material' && n.endsWith('-fill'))))];
};
const needleOf = (term) => (setId === 'material' ? term.replace(/-/g, '_') : term.replace(/_/g, '-'));
const suggest = (name, all) =>
{
    const terms = [name, ...name.split(/[-_]/)].filter((t) => t.length >= 3).map(needleOf);
    return all.filter((n) => terms.some((t) => n.includes(t))).sort((a, b) => a.length - b.length).slice(0, 6);
};

if (opts.search)
{
    const all = setNames();
    for (const raw of list(opts.search))
    {
        const term = raw.toLowerCase();
        const needle = needleOf(term);
        const rank = (n) =>
        {
            if (n === needle)
            {
                return 0;
            }
            if (n.startsWith(needle))
            {
                return 1;
            }
            return n.split('-').some((w) => w.startsWith(needle)) ? 2 : 3;
        };
        const found = [...new Set(all.filter((n) => n.includes(needle)))]
            .sort((a, b) => rank(a) - rank(b) || a.length - b.length || a.localeCompare(b));
        console.log(`${term}: ${found.slice(0, 24).join(', ') || 'none in ' + setId}`);
    }
    process.exit(0);
}

const maps = { ...(switching ? {} : current.map ?? {}) };
for (const m of list(opts.map))
{
    const [k, v] = m.split('=');
    if (k && v)
    {
        maps[k] = v;
    }
}
for (const a of list(opts.add))
{
    const [k, v] = a.split('=');
    if (k && v)
    {
        maps[k] = v;
    }
}
const remove = new Set(list(opts.remove));
const custom = { ...(current.custom ?? {}) };
const customSrc = {};
for (const c of list(opts.custom))
{
    const [k, file] = c.split('=');
    if (!k || !file || !existsSync(resolve(file)))
    {
        console.error(`--custom ${c}: give name=path/to/icon.svg`);
        process.exit(2);
    }
    const svg = readFileSync(resolve(file), 'utf8');
    const bad = svg.match(/\btransform=|<image\b|<text\b|<use\b|Gradient\b|<style\b|<script\b/);
    if (bad)
    {
        console.error(`--custom ${k}: ${file} has "${bad[0]}"; flatten it to plain single-colour paths first`);
        process.exit(2);
    }
    custom[k] = join(ICON_DIR, `${k}.svg`);
    customSrc[k] = resolve(file);
}
for (const k of Object.keys(custom))
{
    if (remove.has(k))
    {
        delete custom[k];
    }
}
const names = [...new Set([...(current.names ?? []), ...list(opts.add).map((a) => a.split('=')[0]), ...Object.keys(custom)])]
    .filter((n) => !remove.has(n));
if (!names.length)
{
    console.error('no icons yet: pass --add cart,search,close,…');
    process.exit(2);
}

const num = (v) => Number(v ?? 0);
const attrs = (s) => Object.fromEntries([...s.matchAll(/([a-zA-Z:-]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]));
const NUM = /^[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/i;
const absoluteStart = (d) =>
{
    const t = d.trim();
    if (t[0] !== 'm')
    {
        return t;
    }
    const m = t.slice(1).match(NUM);
    if (!m)
    {
        return t;
    }
    const rest = t.slice(1 + m[0].length);
    return `M${m[1]} ${m[2]}${/^[\s,]*[+-.\d]/.test(rest) ? `l${rest.replace(/^[\s,]+/, '')}` : rest}`;
};
const toPath = (tag, a) =>
{
    if (tag === 'path')
    {
        return absoluteStart(a.d);
    }
    if (tag === 'line')
    {
        return `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`;
    }
    if (tag === 'polyline' || tag === 'polygon')
    {
        const pts = a.points.trim().split(/[\s,]+/);
        let d = '';
        for (let i = 0; i < pts.length; i += 2)
        {
            d += `${i ? 'L' : 'M'}${pts[i]} ${pts[i + 1]}`;
        }
        return tag === 'polygon' ? `${d}Z` : d;
    }
    if (tag === 'circle' || tag === 'ellipse')
    {
        const cx = num(a.cx), cy = num(a.cy), rx = num(a.r ?? a.rx), ry = num(a.r ?? a.ry);
        return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
    }
    if (tag === 'rect')
    {
        const x = num(a.x), y = num(a.y), w = num(a.width), h = num(a.height);
        const rx = Math.min(num(a.rx ?? a.ry), w / 2), ry = Math.min(num(a.ry ?? a.rx), h / 2);
        if (!rx)
        {
            return `M${x} ${y}h${w}v${h}h${-w}Z`;
        }
        return `M${x + rx} ${y}h${w - 2 * rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}v${h - 2 * ry}a${rx} ${ry} 0 0 1 ${-rx} ${ry}h${-(w - 2 * rx)}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}v${-(h - 2 * ry)}a${rx} ${ry} 0 0 1 ${rx} ${-ry}Z`;
    }
    return '';
};
const parseSvg = (svg) =>
{
    const main = [];
    const faded = [];
    let evenodd = false;
    for (const m of svg.matchAll(/<(path|circle|rect|line|polyline|polygon|ellipse)\b([^>]*?)\/?>/g))
    {
        const a = attrs(m[2]);
        if (a.stroke === 'none' && a.fill === 'none')
        {
            continue;
        }
        if (a.d === 'M0 0h24v24H0z')
        {
            continue;
        }
        const d = toPath(m[1], a);
        if (!d)
        {
            continue;
        }
        if (a['fill-rule'] === 'evenodd' || a['clip-rule'] === 'evenodd')
        {
            evenodd = true;
        }
        (a.opacity && Number(a.opacity) < 1 ? faded : main).push(d.replace(/\s+/g, ' ').trim());
    }
    return [main.join(''), faded.join(''), evenodd ? 1 : 0];
};
const customIcon = (n) =>
{
    const svg = readFileSync(customSrc[n] ?? join(project, custom[n]), 'utf8');
    const root = attrs(svg.match(/<svg\b([^>]*)>/)?.[1] ?? '');
    const viewBox = root.viewBox ?? `0 0 ${num(root.width) || 24} ${num(root.height) || 24}`;
    const stroked = /\bstroke="(?!none)[^"]+"/.test(svg) && /\bfill="none"/.test(svg);
    const width = Number(svg.match(/stroke-width="([\d.]+)"/)?.[1] ?? root['stroke-width'] ?? 2);
    const [d, faded, rule] = parseSvg(svg);
    return [d, faded, rule, viewBox, stroked ? width : 0];
};

const resolveName = (n) => maps[n] ?? n;
const icons = {};
const missing = [];
const unfetched = [];
await Promise.all(
    names.map(async (n) =>
    {
        if (custom[n])
        {
            icons[n] = customIcon(n);
            return;
        }
        const real = resolveName(n);
        const rel = real ? set.path(real, weight) : null;
        if (!rel || !files.has(rel))
        {
            missing.push(n);
            return;
        }
        let r;
        try
        {
            r = await fetch(`https://cdn.jsdelivr.net/npm/${set.pkg}@${version}/${rel}`);
        }
        catch (error)
        {
            unfetched.push(`${n} (${error.message})`);
            return;
        }
        if (!r.ok)
        {
            unfetched.push(`${n} (HTTP ${r.status})`);
            return;
        }
        icons[n] = parseSvg(await r.text());
        if (real !== n)
        {
            maps[n] = real;
        }
    }),
);
for (const n of Object.keys(maps))
{
    if (!names.includes(n) || custom[n])
    {
        delete maps[n];
    }
}
const allNames = missing.length ? setNames() : [];
const hintsFor = missing.map((n) => `  ${n}: ${suggest(n, allNames).join(', ') || 'nothing close'}`).join('\n');

const strokeCss = (w) =>
    `fill: none; stroke: currentColor; stroke-width: ${w}; stroke-linecap: round; stroke-linejoin: round`;
const paint = set.paint(weight);
const paintCss = paint === 'fill' ? 'fill: currentColor; stroke: none' : strokeCss(paint);
const ordered = names.filter((n) => icons[n]);
const ownPaint = (n) =>
{
    const icon = icons[n];
    if (!custom[n])
    {
        return null;
    }
    return { vb: icon[3], paint: icon[4] ? strokeCss(icon[4]) : 'fill: currentColor; stroke: none' };
};
const fileStem = current.file?.replace(/\.dc\.html$/, '') ?? `${kit.prefix ?? 'ui-'}icon`;
const fileName = `${fileStem}.dc.html`;
const root = join(project, manifest.root ?? '.design/canvas', 'project');
const css = kit.tokens?.css ?? (kit.tokens?.folder ? `ds/${kit.tokens.folder}/tokens.css` : null);
const kitCss = kit.tokens?.folder ? `ds/${kit.tokens.folder}/kit.css` : null;
const fallback = ordered[0];
const props = {
    icon: { editor: 'enum', options: ordered, default: fallback },
    size: { editor: 'int', default: 20, min: 12, max: 64 },
    label: { editor: 'text', default: '' },
    $preview: { width: 48, height: 48 },
};
const entry = (n) =>
{
    const [d, faded, rule] = icons[n];
    const own = ownPaint(n);
    if (own)
    {
        return [d, faded, rule, own.vb, own.paint];
    }
    return faded || rule ? [d, faded, rule] : [d];
};
const table = ordered.map((n) => `${JSON.stringify(n)}: ${JSON.stringify(entry(n))}`).join(',\n');
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Icon</title>
<script src="./support.js"></script>
${css ? `<link rel="stylesheet" href="${css}">\n` : ''}${kitCss ? `<link rel="stylesheet" href="${kitCss}">\n` : ''}</head>
<body>
<x-dc>
<helmet><style>body{margin:0}</style></helmet>
<svg viewBox="{{ vb }}" width="{{ size }}" height="{{ size }}" role="img" aria-label="{{ label }}" aria-hidden="{{ hidden }}" style="display: block; flex: none; {{ paint }}"><path d="{{ faded }}" style="opacity: 0.2"></path><path d="{{ d }}" style="fill-rule: {{ rule }}"></path></svg>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='${JSON.stringify(props)}'>
class Component extends DCLogic {
renderVals() {
const icons = {
${table}
};
const icon = icons[this.props.icon] ?? icons[${JSON.stringify(fallback)}];
const label = this.props.label ?? '';
return { d: icon[0], faded: icon[1] ?? '', rule: icon[2] ? 'evenodd' : 'nonzero', vb: icon[3] ?? ${JSON.stringify(set.viewBox)}, paint: icon[4] ?? ${JSON.stringify(paintCss)}, size: Number(this.props.size ?? 20), label, hidden: label ? 'false' : 'true' };
}
}
</script>
</body>
</html>
`;

const summary = `${setId}@${version} ${weight}: ${ordered.length} icon(s) -> ${join(root, fileName)}${missing.length ? `\nnot in ${setId} (pick one with --add name=<${setId}-name>, try --search <other term>, or draw one and add it with --custom name=file.svg):\n${hintsFor}` : ''}`;
if (unfetched.length)
{
    console.error(`download failed for ${unfetched.join(', ')}: nothing was written, run the same command again`);
    process.exit(1);
}
if (opts.dry)
{
    console.log(`DRY ${summary}`);
    process.exit(missing.length ? 1 : 0);
}
for (const [k, src] of Object.entries(customSrc))
{
    mkdirSync(join(project, ICON_DIR), { recursive: true });
    if (src !== join(project, custom[k]))
    {
        copyFileSync(src, join(project, custom[k]));
    }
}
mkdirSync(root, { recursive: true });
writeFileSync(join(root, fileName), html);
kit.icons = {
    set: setId,
    weight,
    version,
    licence: set.licence,
    file: fileName,
    names,
    ...(missing.length ? { missing } : {}),
    ...(Object.keys(maps).length ? { map: maps } : {}),
    ...(Object.keys(custom).length ? { custom } : {}),
};
kit.components ??= {};
const stem = fileStem;
kit.components[stem] = {
    ...(kit.components[stem] ?? {}),
    category: kit.components[stem]?.category ?? 'foundations',
    props: { icon: ordered, size: 'int', label: 'text' },
    box: kit.components[stem]?.box ?? '20px,20px',
    generated: 'scripts/icons.mjs',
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
        canvas.boards[fileName] = { x: 0, y: 0, w: 48, h: 48, ...(page ? { page } : {}), title: 'Icon' };
        canvas.order ??= [];
        const before = canvas.order.findIndex((f) => canvas.boards[f]?.page === page);
        canvas.order.splice(before < 0 ? canvas.order.length : before, 0, fileName);
        writeFileSync(canvasPath, JSON.stringify(canvas, null, 2) + '\n');
        placedNote = `\nadded a ${fileName} frame to canvas.json: run kit-layout.mjs to place it`;
    }
}
console.log(summary + placedNote);
process.exit(missing.length ? 1 : 0);
