#!/usr/bin/env node
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative, sep, basename } from 'node:path';

const args = process.argv.slice(2);
const json = args.includes('--json');
const target = resolve(args.find((a) => !a.startsWith('--')) ?? '.');

const findUp = (start, rel) =>
{
    for (let dir = start; ; dir = dirname(dir))
    {
        if (existsSync(join(dir, rel)))
        {
            return join(dir, rel);
        }
        if (dirname(dir) === dir)
        {
            return null;
        }
    }
};
const manifestPath = findUp(target, '.design/manifest.json');
const manifest = manifestPath ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};

const findings = [];
const add = (level, rule, where, msg) => findings.push({ level, rule, where, msg });

const NAMED = {
    white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0], red: [255, 0, 0, 1],
    gray: [128, 128, 128, 1], grey: [128, 128, 128, 1], silver: [192, 192, 192, 1], navy: [0, 0, 128, 1],
};
const alphaOf = (a) => (a == null ? 1 : a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a));
const parseColor = (v) =>
{
    v = String(v).trim().toLowerCase();
    let m = v.match(/^#([0-9a-f]{3,8})$/);
    if (m)
    {
        let h = m[1];
        if (h.length <= 4)
        {
            h = [...h].map((c) => c + c).join('');
        }
        const n = (i) => parseInt(h.slice(i, i + 2), 16);
        return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
    }
    if (NAMED[v])
    {
        return NAMED[v];
    }
    m = v.match(/^hsla?\(([^)]+)\)$/);
    if (m)
    {
        const p = m[1].split(/[\s,/]+/).filter(Boolean);
        const h = ((parseFloat(p[0]) % 360) + 360) % 360;
        const s = parseFloat(p[1]) / 100;
        const l = parseFloat(p[2]) / 100;
        const k = (n) => (n + h / 30) % 12;
        const a = s * Math.min(l, 1 - l);
        const f = (n) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
        return [f(0), f(8), f(4), alphaOf(p[3])];
    }
    m = v.match(/^oklch\(([^)]+)\)$/);
    if (m)
    {
        const p = m[1].split(/[\s,/]+/).filter(Boolean);
        const L = p[0].endsWith('%') ? parseFloat(p[0]) / 100 : parseFloat(p[0]);
        const C = p[1].endsWith('%') ? (parseFloat(p[1]) / 100) * 0.4 : parseFloat(p[1]);
        const H = (parseFloat(p[2]) || 0) * Math.PI / 180;
        const a = C * Math.cos(H);
        const b = C * Math.sin(H);
        const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
        const m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
        const s_ = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
        const lin = [
            4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
            -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
            -0.0041960863 * l_ - 0.7034186147 * m_ + 1.7076147010 * s_,
        ];
        const gamma = (x) => 255 * Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
        return [...lin.map(gamma), alphaOf(p[3])];
    }
    m = v.match(/^rgba?\(([^)]+)\)$/);
    if (m)
    {
        const p = m[1].split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith('%') ? parseFloat(x) * 2.55 : parseFloat(x)));
        return [p[0], p[1], p[2], m[1].includes('%') && p.length > 3 ? p[3] / 255 : p[3] ?? 1];
    }
    return null;
};
const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
const lum = (c) =>
{
    const [r, g, b] = c.slice(0, 3).map((x) =>
    {
        x /= 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) =>
{
    const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
};

const tokenFiles = [];
for (const kit of Object.values(manifest.kits ?? {}))
{
    const json = kit.tokens?.json;
    const base = manifestPath ? join(dirname(dirname(manifestPath)), manifest.root ?? '.design/canvas', 'project') : target;
    if (json && existsSync(join(base, json)))
    {
        tokenFiles.push(join(base, json));
    }
}
if (!tokenFiles.length && manifestPath && existsSync(join(dirname(manifestPath), 'system/project/tokens.json')))
{
    tokenFiles.push(join(dirname(manifestPath), 'system/project/tokens.json'));
}
if (!tokenFiles.length)
{
    const ds = join(target, 'ds');
    if (existsSync(ds))
    {
        for (const f of readdirSync(ds))
        {
            if (existsSync(join(ds, f, 'tokens.json')))
            {
                tokenFiles.push(join(ds, f, 'tokens.json'));
            }
        }
    }
}

const DEFAULT_PAIRS = [
    ['ink', 'bg', 4.5], ['ink', 'surface', 4.5], ['ink-muted', 'bg', 4.5], ['ink-muted', 'surface', 4.5],
    ['on-accent', 'accent', 4.5], ['accent', 'bg', 4.5], ['accent', 'surface', 4.5],
    ['danger', 'bg', 4.5], ['success', 'bg', 4.5], ['warning', 'bg', 3],
    ['line-strong', 'bg', 3], ['line-strong', 'surface', 3], ['focus-ring', 'bg', 3],
];

const contrast = [];
for (const file of [...new Set(tokenFiles)])
{
    const t = JSON.parse(readFileSync(file, 'utf8'));
    const themes = t.color?.themes?.map((x) => x.id) ?? ['light'];
    const byName = Object.fromEntries((t.color?.tokens ?? []).map((c) => [c.name, c]));
    const value = (name, th, depth = 0) =>
    {
        const c = byName[name];
        if (!c || depth > 5)
        {
            return null;
        }
        const v = typeof c.value === 'string' ? c.value : c.value?.[th] ?? c.value?.[themes[0]];
        const alias = String(v ?? '').match(/^\{([^}]+)\}$/);
        return alias ? value(alias[1], th, depth + 1) : v;
    };
    const given = manifest.contrastPairs ?? DEFAULT_PAIRS;
    const malformed = given.filter((pair) => !Array.isArray(pair) || typeof pair[0] !== 'string' || typeof pair[1] !== 'string');
    if (malformed.length)
    {
        throw new Error(`manifest.contrastPairs needs [foreground, background, minRatio?] arrays; got ${JSON.stringify(malformed[0])}`);
    }
    const pairs = given.filter(([f, b]) => byName[f] && byName[b]);
    for (const th of themes)
    {
        for (const [fgName, bgName, min = 4.5] of pairs)
        {
            const bg = parseColor(value(bgName, th));
            const fg0 = parseColor(value(fgName, th));
            if (!bg || !fg0)
            {
                const bad = !bg ? `${bgName} = ${value(bgName, th)}` : `${fgName} = ${value(fgName, th)}`;
                add('error', 'contrast-unreadable', `${relative(dirname(manifestPath ?? file), file)} (${th})`,
                    `cannot read the colour ${bad}: give it as hex, rgb(), hsl() or oklch(), so the pair is checked`);
                continue;
            }
            const r = ratio(over(fg0, over(bg, [255, 255, 255, 1])), over(bg, [255, 255, 255, 1]));
            const row = { theme: th, fg: fgName, bg: bgName, ratio: Math.round(r * 100) / 100, min, ok: r >= min };
            contrast.push(row);
            if (!row.ok)
            {
                add('error', 'contrast', `${relative(dirname(manifestPath ?? file), file)} (${th})`, `${fgName} on ${bgName} is ${row.ratio}:1, needs ${min}:1`);
            }
        }
    }
}

const walk = (dir) =>
    readdirSync(dir).flatMap((n) =>
    {
        const p = join(dir, n);
        if (statSync(p).isDirectory())
        {
            return n === 'ds' ? [] : walk(p);
        }
        return p.endsWith('.dc.html') ? [p] : [];
    });

const files = statSync(target).isDirectory() ? walk(target) : [target];
const base = statSync(target).isDirectory() ? target : dirname(target);
const strip = (s) => s.replace(/<script\b[\s\S]*?<\/script>/gi, (m) => m.replace(/[^\n]/g, ' '));
const lineOf = (s, i) => s.slice(0, i).split('\n').length;
const textOf = (s) => s.replace(/<dc-import\b([^>]*)>[\s\S]*?<\/dc-import>/gi, (_, a) => (/\b(?:label|title|text|aria-label)="[^"]+"/.test(a) ? ' x ' : '')).replace(/<[^>]+>/g, '').replace(/\{\{[^}]*\}\}/g, 'x').trim();

for (const p of files)
{
    const rel = relative(base, p).split(sep).join('/');
    const name = basename(p);
    const isKit = name.startsWith('ui-');
    const isWrapper = /--|\.(mobile|tablet|desktop)\.dc\.html$/.test(name);
    const s = strip(readFileSync(p, 'utf8'));
    const at = (i) => `${rel}:${lineOf(s, i)}`;

    for (const m of s.matchAll(/<img\b(?![^>]*\balt=)[^>]*>/gi))
    {
        add('error', 'img-alt', at(m.index), '<img> without alt (alt="" for decoration)');
    }
    for (const m of s.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi))
    {
        if (/aria-label(?:ledby)?=/i.test(m[2]))
        {
            continue;
        }
        if (!textOf(m[3]))
        {
            add('error', 'name', at(m.index), `<${m[1]}> with no text and no aria-label`);
        }
    }
    for (const m of s.matchAll(/<(input|select|textarea)\b([^>]*)>/gi))
    {
        if (/type="(hidden|submit|button)"/i.test(m[2]) || /aria-label(?:ledby)?=/i.test(m[2]))
        {
            continue;
        }
        const id = m[2].match(/\bid="([^"]+)"/)?.[1];
        const before = s.slice(0, m.index);
        const wrapped = before.lastIndexOf('<label') > before.lastIndexOf('</label>');
        if (!wrapped && !(id && s.includes(`for="${id}"`)))
        {
            add('error', 'label', at(m.index), `<${m[1]}> without a <label> or aria-label`);
        }
    }
    for (const m of s.matchAll(/<(div|span|li|img)\b([^>]*)\bon(?:Click|-click|click)=/g))
    {
        const tag = m[0];
        const role = /\brole="(option|tab|menuitem|menuitemradio|menuitemcheckbox|radio|checkbox|switch|treeitem|gridcell|row)"/.exec(tag);
        if (role && /\btabindex=/.test(tag))
        {
            continue;
        }
        const hint = role ? ` (role="${role[1]}" also needs tabindex and key handling)` : '';
        add('error', 'click-target', at(m.index), `click handler on <${m[1]}>: use a <button> or <a href> so Tab reaches it${hint}`);
    }
    for (const m of s.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)px/gi))
    {
        if (parseFloat(m[1]) < 12)
        {
            add('warn', 'tiny-text', at(m.index), `font-size ${m[1]}px is below 12px`);
        }
    }
    if (isKit)
    {
        for (const m of s.matchAll(/<(button|a)\b[^>]*style="([^"]*)"/gi))
        {
            const h = m[2].match(/(?:^|;)\s*(?:min-)?height\s*:\s*(\d+)px/);
            if (h && +h[1] < 44)
            {
                add('warn', 'target-size', at(m.index), `<${m[1]}> ${h[1]}px tall: touch targets are at least 44px (24px for dense desktop rows)`);
            }
        }
    }
    else if (!isWrapper)
    {
        const hs = [...s.matchAll(/<h([1-6])\b/gi)].map((m) => ({ n: +m[1], i: m.index }));
        const h1 = hs.filter((h) => h.n === 1);
        const branches = [...s.matchAll(/<sc-if\b[\s\S]*?<\/sc-if>/gi)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
        const branchOf = (i) => branches.findIndex((b) => i > b.from && i < b.to);
        const outside = h1.filter((h) => branchOf(h.i) === -1).length;
        const perBranch = branches.map((_, k) => h1.filter((h) => branchOf(h.i) === k).length);
        const most = outside + Math.max(0, ...perBranch);
        if (most > 1)
        {
            add('warn', 'h1-count', at(h1[1].i), `up to ${most} <h1> render at once in one screen`);
        }
        for (let k = 1; k < hs.length; k++)
        {
            if (hs[k].n > hs[k - 1].n + 1)
            {
                add('warn', 'heading-skip', at(hs[k].i), `<h${hs[k].n}> after <h${hs[k - 1].n}> skips a level`);
            }
        }
        if (!/<html\b[^>]*\blang=/i.test(s))
        {
            add('warn', 'lang', `${rel}:1`, '<html> without lang');
        }
    }
}

const errors = findings.filter((f) => f.level === 'error').length;
if (json)
{
    console.log(JSON.stringify({ contrast, findings, errors, warnings: findings.length - errors }, null, 2));
}
else
{
    if (contrast.length)
    {
        console.log('contrast:');
        for (const c of contrast)
        {
            console.log(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.fg} on ${c.bg} (${c.theme}) ${c.ratio}:1 (needs ${c.min})`);
        }
    }
    for (const f of findings)
    {
        console.log(`${f.level.toUpperCase()} ${f.where} [${f.rule}] ${f.msg}`);
    }
    console.log(`${files.length} file(s), ${contrast.length} token pair(s), ${errors} error(s), ${findings.length - errors} warning(s)`);
}
process.exit(errors ? 1 : 0);
