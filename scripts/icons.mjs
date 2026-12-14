#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ALIASES = JSON.parse(readFileSync(join(here, 'icon-names.json'), 'utf8'));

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
                      [--add name,name] [--remove name,name] [--map name=set-name,...] [--dry]
  icons.mjs <project> --search <term> [--set <set>]
  icons.mjs --sets
Names are semantic (cart, search, close…; see icon-names.json) or a set's own icon name.
Writes <root>/project/ui-icon.dc.html (per-page kit: ui-<page>-icon.dc.html) and kits.<id>.icons in the manifest.`;

const args = process.argv.slice(2);
const opt = (name) =>
{
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : undefined;
};
const flag = (name) => args.includes(`--${name}`);
const list = (name) => (opt(name) ?? '').split(',').map((s) => s.trim()).filter(Boolean);

if (flag('help') || !args.length)
{
    console.log(usage);
    process.exit(0);
}
if (flag('sets'))
{
    for (const [id, s] of Object.entries(SETS))
    {
        console.log(`${id.padEnd(10)} ${s.pkg.padEnd(28)} ${s.licence.padEnd(11)} weights: ${s.weights.join(', ')}`);
    }
    process.exit(0);
}

const project = resolve(args[0].startsWith('--') ? '.' : args[0]);
const manifestPath = join(project, '.design', 'manifest.json');
if (!existsSync(manifestPath))
{
    console.error(`no manifest at ${manifestPath}`);
    process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const kitId = opt('kit') ?? Object.keys(manifest.kits ?? {})[0] ?? 'main';
manifest.kits ??= {};
if (!manifest.kits[kitId] && !opt('kit') && !Object.keys(manifest.kits).length)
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
const setId = opt('set') ?? current.set ?? 'phosphor';
const set = SETS[setId];
if (!set)
{
    console.error(`unknown set "${setId}" (${Object.keys(SETS).join(', ')})`);
    process.exit(2);
}
const switching = current.set && current.set !== setId;
const weight = opt('weight') ?? (switching ? 'regular' : current.weight ?? 'regular');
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
const version = switching || !current.version || flag('update')
    ? (await jsonFetch(`https://data.jsdelivr.com/v1/packages/npm/${set.pkg}/resolved?specifier=latest`)).version
    : current.version;
const listing = await jsonFetch(`https://data.jsdelivr.com/v1/packages/npm/${set.pkg}@${version}?structure=flat`);
const files = new Set(listing.files.map((f) => f.name.replace(/^\//, '')));

if (opt('search'))
{
    const term = opt('search').toLowerCase();
    const probe = set.path('@@', weight);
    const dir = probe.slice(0, probe.lastIndexOf('/') + 1);
    const suffix = probe.slice(probe.indexOf('@@') + 2);
    const needle = setId === 'material' ? term.replace(/-/g, '_') : term.replace(/_/g, '-');
    const names = [...files].filter((f) => f.startsWith(dir) && f.endsWith(suffix) && !f.slice(dir.length).includes('/')).map((f) => f.slice(dir.length, f.length - suffix.length)).filter((n) => n.includes(needle) && !(suffix === '.svg' && setId === 'material' && n.endsWith('-fill')));
    const semantic = Object.keys(ALIASES).filter((k) => k.includes(term));
    console.log(`${setId}@${version} names containing "${term}": ${[...new Set(names)].sort().slice(0, 60).join(', ') || 'none'}`);
    if (semantic.length)
    {
        console.log(`semantic names: ${semantic.join(', ')}`);
    }
    process.exit(0);
}

const maps = { ...(switching ? {} : current.map ?? {}) };
for (const m of list('map'))
{
    const [k, v] = m.split('=');
    if (k && v)
    {
        maps[k] = v;
    }
}
const remove = new Set(list('remove'));
const names = [...new Set([...(current.names ?? []), ...list('add')])].filter((n) => !remove.has(n));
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

const resolveName = (n) => maps[n] ?? ALIASES[n]?.[setId] ?? n;
const icons = {};
const missing = [];
await Promise.all(
    names.map(async (n) =>
    {
        const real = resolveName(n);
        const rel = real ? set.path(real, weight) : null;
        if (!rel || !files.has(rel))
        {
            missing.push(n);
            return;
        }
        const r = await fetch(`https://cdn.jsdelivr.net/npm/${set.pkg}@${version}/${rel}`);
        if (!r.ok)
        {
            missing.push(n);
            return;
        }
        icons[n] = parseSvg(await r.text());
    }),
);

const paint = set.paint(weight);
const paintCss = paint === 'fill'
    ? 'fill: currentColor; stroke: none'
    : `fill: none; stroke: currentColor; stroke-width: ${paint}; stroke-linecap: round; stroke-linejoin: round`;
const ordered = names.filter((n) => icons[n]);
const fileStem = current.file?.replace(/\.dc\.html$/, '') ?? (manifest.kitScope === 'page' && kit.page ? `ui-${kit.page}-icon` : 'ui-icon');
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
const table = ordered.map((n) => `${JSON.stringify(n)}: ${JSON.stringify(icons[n][1] || icons[n][2] ? icons[n] : [icons[n][0]])}`).join(',\n');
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
<svg viewBox="${set.viewBox}" width="{{ size }}" height="{{ size }}" role="img" aria-label="{{ label }}" aria-hidden="{{ hidden }}" style="display: block; flex: none; ${paintCss}"><path d="{{ faded }}" style="opacity: 0.2"></path><path d="{{ d }}" style="fill-rule: {{ rule }}"></path></svg>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='${JSON.stringify(props)}'>
class Component extends DCLogic {
renderVals() {
const icons = {
${table}
};
const icon = icons[this.props.icon] ?? icons[${JSON.stringify(fallback)}];
const label = this.props.label ?? '';
return { d: icon[0], faded: icon[1] ?? '', rule: icon[2] ? 'evenodd' : 'nonzero', size: Number(this.props.size ?? 20), label, hidden: label ? 'false' : 'true' };
}
}
</script>
</body>
</html>
`;

const summary = `${setId}@${version} ${weight}: ${ordered.length} icon(s) -> ${join(root, fileName)}${missing.length ? `\nnot in ${setId}: ${missing.join(', ')} (find one with --search <term>, then --map name=<${setId}-name>)` : ''}`;
if (flag('dry'))
{
    console.log(`DRY ${summary}`);
    process.exit(missing.length ? 1 : 0);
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
console.log(summary);
process.exit(missing.length ? 1 : 0);
