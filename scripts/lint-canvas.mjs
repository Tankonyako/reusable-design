#!/usr/bin/env node
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, basename, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const slopRules = JSON.parse(readFileSync(join(here, 'slop-rules.json'), 'utf8')).map((r) => ({
    ...r,
    re: new RegExp(r.pattern, r.flags ?? 'i'),
}));

const findManifest = (start) =>
{
    let dir = resolve(start);
    for (;;)
    {
        const p = join(dir, '.design', 'manifest.json');
        if (existsSync(p))
        {
            return p;
        }
        const up = dirname(dir);
        if (up === dir)
        {
            return null;
        }
        dir = up;
    }
};

const loadManifest = (start) =>
{
    const p = findManifest(start);
    if (!p)
    {
        return null;
    }
    try
    {
        return { path: p, data: JSON.parse(readFileSync(p, 'utf8')) };
    }
    catch
    {
        return { path: p, data: {} };
    }
};

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

const stripScripts = (text) =>
    text.replace(/<script\b[\s\S]*?<\/script>/gi, (m) => m.replace(/[^\n]/g, ' '));

const styleChunks = (text) =>
{
    const out = [];
    for (const m of text.matchAll(/\bstyle="([^"]*)"/gi))
    {
        out.push({ s: m[1], i: m.index });
    }
    for (const m of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi))
    {
        out.push({ s: m[1], i: m.index });
    }
    for (const m of text.matchAll(/\b(fill|stroke|stop-color|color)="([^"]*)"/gi))
    {
        out.push({ s: m[2], i: m.index });
    }
    return out;
};

const COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color-mix)\(|(?:^|[\s:;,(])(?:white|black)(?=[\s;,)!]|$)/i;
const EMOJI = /\p{Emoji_Presentation}|️/u;
const CONTROLS = /<(button|input|select|textarea)\b/gi;
const HEADING_SIZE = /<(h[1-6])\b[^>]*style="[^"]*font-size\s*:/gi;
const IMPORT = /<dc-import\b[^>]*?\sname="([^"]+)"/gi;
const BLOB = /\/_blob\/([A-Za-z0-9_-]+)/g;
const HEAD_PARTS = /<helmet\b[\s\S]*?<\/helmet>|<head\b[\s\S]*?<\/head>|<link\b[^>]*>/gi;

const listOf = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v) : []);
const colorIn = (s) => s.replace(/url\([^)]*\)/gi, '').match(COLOR);

const canvasCache = new Map();
const canvasOf = (dir) =>
{
    if (!canvasCache.has(dir))
    {
        let data = null;
        try
        {
            data = JSON.parse(readFileSync(join(dir, 'canvas.json'), 'utf8'));
        }
        catch
        {}
        canvasCache.set(dir, data);
    }
    return canvasCache.get(dir);
};

export const kitScope = (absPath, manifest, fallbackPage = null) =>
{
    const kits = Object.entries(manifest?.kits ?? {});
    if (kits.length < 2)
    {
        return null;
    }
    const prefixOf = (k) => k.prefix ?? 'ui-';
    const ownerOf = (stem) =>
    {
        const listed = kits.find(([, k]) => listOf(k.components).some((c) => c.split('#')[0] === stem));
        if (listed)
        {
            return listed[0];
        }
        const byPrefix = kits
            .filter(([, k]) => stem.startsWith(prefixOf(k)))
            .sort((a, b) => prefixOf(b[1]).length - prefixOf(a[1]).length);
        return byPrefix[0]?.[0] ?? null;
    };
    const chain = (id) =>
    {
        const out = [];
        for (let cur = id; cur && manifest.kits[cur] && !out.includes(cur); cur = manifest.kits[cur].extends)
        {
            out.push(cur);
        }
        return out;
    };
    const file = basename(absPath);
    const stem = file.replace(/\.dc\.html$/, '');
    if (stem.startsWith('bs-'))
    {
        return null;
    }
    let home = stem.startsWith('ui-') ? ownerOf(stem) : null;
    if (!home)
    {
        const boards = canvasOf(dirname(absPath))?.boards ?? {};
        const base = stem.split('.')[0];
        const page = boards[file]?.page ?? boards[`${base}.dc.html`]?.page ?? fallbackPage;
        const pages = Array.isArray(manifest.pages) ? manifest.pages : [];
        home = pages.find((p) => p.id === page)?.kit ?? kits.find(([, k]) => k.page === page)?.[0] ?? null;
    }
    return home ? { home, allowed: new Set(chain(home)), ownerOf } : null;
};

const declPairs = (style) =>
    style
        .split(';')
        .map((d) => d.trim().toLowerCase().replace(/\s+/g, ' '))
        .filter((d) => d.includes(':') && !d.includes('{{'))
        .map((d) => d.replace(/\s*:\s*/, ':'));

const kitCache = new Map();
export const kitInfo = (dir, surfaces = []) =>
{
    if (kitCache.has(dir))
    {
        return kitCache.get(dir);
    }
    const info = { classes: new Map(), signatures: [] };
    if (existsSync(dir))
    {
        const allowed = new Set(surfaces);
        const owners = new Map();
        for (const n of readdirSync(dir).filter((f) => /^ui-.*\.dc\.html$/.test(f) && !/^ui-(?:[a-z0-9-]+-)?(?:icon|cat-[a-z0-9-]+)\.dc\.html$/.test(f)))
        {
            const raw = readFileSync(join(dir, n), 'utf8');
            const text = stripScripts(raw);
            const stem = n.replace(/\.dc\.html$/, '');
            const own = (c, strong) =>
            {
                if (!/^k-[a-z0-9-]+$/.test(c) || allowed.has(c) || allowed.has(c.split('--')[0]))
                {
                    return;
                }
                const o = owners.get(c) ?? { stems: new Set(), strong: false };
                o.stems.add(stem);
                o.strong ||= strong;
                owners.set(c, o);
            };
            for (const sc of raw.match(/<script\b[^>]*data-dc-script[\s\S]*?<\/script>/gi) ?? [])
            {
                for (const m of sc.matchAll(/['"`](k-[a-z0-9-]+?)(?:--)?['"`]/g))
                {
                    own(m[1], true);
                }
            }
            const markup = text.slice(Math.max(0, text.indexOf('</helmet>')));
            const rootAt = markup.search(/<(?!\/|helmet)[a-z]/i);
            for (const m of markup.matchAll(/<([a-z][a-z0-9-]*)\b[^>]*\bclass="([^"]*)"/gi))
            {
                const strong = m.index === rootAt || /^(button|input|select|textarea|a|label)$/i.test(m[1]);
                for (const c of m[2].split(/\s+/))
                {
                    own(c, strong);
                }
            }
            for (const m of text.matchAll(/\bstyle="([^"]*)"/g))
            {
                const pairs = declPairs(m[1]).filter((d) => !/^(display|position|box-sizing|margin|min-width|flex|width|height)\b/.test(d));
                if (pairs.length >= 5)
                {
                    info.signatures.push({ stem, pairs: new Set(pairs) });
                }
            }
        }
        for (const [c, o] of owners)
        {
            if (o.stems.size === 1 && o.strong)
            {
                info.classes.set(c, [...o.stems][0]);
            }
        }
    }
    kitCache.set(dir, info);
    return info;
};

export const lintText = (text, ctx) =>
{
    const { rel, kitPrefix, known, siblingExists, siblingText, allow = new Set(), kit, scope } = ctx;
    const { iconFiles, brandFiles } = ctx;
    const findings = [];
    const add = (level, rule, index, msg) => findings.push({ level, rule, file: rel, line: lineOf(text, index), msg });
    if (rel.endsWith('kit.css'))
    {
        for (const m of text.matchAll(/:[^;{}]*(?:;|(?=\}))/g))
        {
            const c = colorIn(m[0]);
            if (c)
            {
                add('error', 'hardcoded-color', m.index, `color literal "${c[0].trim()}" in kit.css: use a token var(--…)`);
            }
        }
        return findings;
    }
    const isDs = rel.split('/').includes('ds');
    if (isDs)
    {
        return findings;
    }
    const isKit = basename(rel).startsWith(kitPrefix);
    const isBrainstorm = basename(rel).startsWith('bs-');
    const body = stripScripts(text);

    const isBrandFile = brandFiles?.size
        ? brandFiles.has(basename(rel))
        : /^ui-(?:[a-z0-9]+-)?brand\.dc\.html$/.test(basename(rel));
    for (const { s, i } of isBrainstorm || isBrandFile ? [] : styleChunks(body))
    {
        const m = colorIn(s);
        if (m)
        {
            add('error', 'hardcoded-color', i, `color literal "${m[0].trim()}": use a token var(--…); add the token first if it is missing`);
        }
    }

    for (const m of body.matchAll(/>([^<]+)</g))
    {
        const e = m[1].match(EMOJI);
        if (e)
        {
            add('error', 'emoji', m.index, `emoji "${e[0]}" in markup: use ui-icon (<dc-import name="ui-icon" icon="…">)`);
        }
    }

    for (const m of body.matchAll(/<(table|thead|tbody|tfoot|tr|select)\b[\s\S]*?<\/\1>/gi))
    {
        const inner = /<sc-(for|if)\b/.exec(m[0]);
        if (inner)
        {
            add('error', 'sc-in-table', m.index + inner.index, `<sc-${inner[1]}> inside <${m[1]}>: the HTML parser moves it out and nothing renders; build the rows as a CSS grid with role="row"/"cell"`);
        }
    }

    const BRAND_NAMES = /\b(Visa|Mastercard|MasterCard|PayPal|Apple Pay|Google Pay|Stripe|Klarna|Bitcoin|Ethereum|Tether|USDT|Monobank|Privat24|LiqPay|WhitePay|Paddle|Revolut|Wise|Payoneer|Binance|Coinbase|MetaMask|App Store|Google Play|Slack|Discord|Telegram|WhatsApp|GitHub|Shopify|Notion|Figma)\b/;
    if (!isBrandFile && (isKit || !isBrainstorm))
    {
        const visible = body.replace(/<(?:style|helmet)\b[\s\S]*?<\/(?:style|helmet)>/gi, '').replace(/<[^>]*>/g, ' ');
        const named = BRAND_NAMES.exec(visible);
        const brandImport = /<dc-import\b[^>]*\bname="ui-(?:[a-z0-9]+-)?brand"/;
        const usesLogo = (markup) => brandImport.test(markup) || /<img\b[^>]*src="\/_blob\//.test(markup);
        if (named && !usesLogo(body))
        {
            const imported = [...body.matchAll(/<dc-import\b[^>]*\bname="([^"]+)"/g)].map((m) => m[1]);
            const viaKit = imported.some((name) => usesLogo(siblingText?.(name) ?? ''));
            if (!viaKit)
            {
                add('warn', 'brand-without-logo', text.indexOf(named[0]), `"${named[0]}" is named but no real logo is shown: add it to ui-brand (scripts/brand-logos.mjs --add) and import it, or an uploaded logo image (references/logos.md)`);
            }
        }
    }

    const isIconFile = iconFiles?.size ? iconFiles.has(basename(rel)) : /^ui-(?:[a-z0-9]+-)?icon\.dc\.html$/.test(basename(rel));
    if (!isIconFile && !isBrandFile)
    {
        for (const m of body.matchAll(/<svg\b[^>]*\bviewBox="(0 0 24 24|0 0 256 256|0 -960 960 960|0 0 20 20|0 0 16 16)"/g))
        {
            add(isBrainstorm ? 'warn' : 'error', 'icon-outside-ui-icon', m.index, `icon-sized <svg viewBox="${m[1]}"> drawn by hand: use <dc-import name="ui-icon" icon="…">, and add a missing icon with scripts/icons.mjs --add (or --custom name=file.svg)`);
        }
    }

    if (!isKit && !isBrainstorm)
    {
        for (const m of body.matchAll(CONTROLS))
        {
            add('error', 'control-outside-kit', m.index, `<${m[1]}> drawn in a screen: mount the kit component with <dc-import>, or add it to the kit first`);
        }
        for (const m of body.matchAll(HEADING_SIZE))
        {
            add('error', 'heading-size-outside-kit', m.index, `<${m[1]}> with an inline font-size: use a text-style class (class="t-…") from tokens.css`);
        }
        if (kit)
        {
            for (const m of body.matchAll(/\bclass="([^"]*)"/g))
            {
                const hit = m[1].split(/\s+/).map((c) => (kit.classes.has(c) ? c : c.split('--')[0])).find((c) => kit.classes.has(c));
                if (hit)
                {
                    add('error', 'kit-redraw', m.index, `class "${hit}" belongs to ${kit.classes.get(hit)}: mount it with <dc-import name="${kit.classes.get(hit)}"> instead of rebuilding its markup`);
                }
            }
            for (const m of body.matchAll(/\bstyle="([^"]*)"/g))
            {
                const pairs = declPairs(m[1]);
                if (pairs.length < 5)
                {
                    continue;
                }
                for (const sig of kit.signatures)
                {
                    const shared = pairs.filter((d) => sig.pairs.has(d)).length;
                    if (shared >= 5 && shared / sig.pairs.size >= 0.8)
                    {
                        add('warn', 'kit-redraw', m.index, `this element's style copies ${sig.stem} (${shared} of its ${sig.pairs.size} declarations): mount <dc-import name="${sig.stem}">, or add a variant to it`);
                        break;
                    }
                }
            }
        }
    }

    if (!isKit)
    {
        const firstLine = new Map();
        const reported = new Set();
        const outsideHead = text.replace(HEAD_PARTS, (m) => m.replace(/[^\n]/g, ' '));
        for (const m of outsideHead.matchAll(BLOB))
        {
            if (!firstLine.has(m[1]))
            {
                firstLine.set(m[1], lineOf(text, m.index));
                continue;
            }
            if (reported.has(m[1]))
            {
                continue;
            }
            reported.add(m[1]);
            add('warn', 'image-repeat', m.index, `uploaded image /_blob/${m[1]} is shown again (first on line `
                + `${firstLine.get(m[1])}): the same photo twice on one page reads as filler; use another image or drop one`);
        }
    }

    for (const m of body.matchAll(IMPORT))
    {
        const name = m[1];
        if (name.includes('/'))
        {
            add('error', 'import-path', m.index, `dc-import name "${name}" has a folder: kit files live flat beside the screens`);
        }
        else if (!known.has(name) && !siblingExists(name))
        {
            add('error', 'import-missing', m.index, `dc-import "${name}" has no ${name}.dc.html beside this file and is not in the kit registry`);
        }
        else if (scope)
        {
            const owner = scope.ownerOf(name);
            if (owner && !scope.allowed.has(owner))
            {
                add('error', 'kit-scope', m.index, `"${name}" belongs to kit "${owner}", but this file uses kit "${scope.home}" `
                    + `(may import: ${[...scope.allowed].join(', ')}). Move the component to a kit both extend, or add it to "${scope.home}"`);
            }
        }
    }

    const props = text.match(/data-props='([^']*)'/);
    if (props)
    {
        try
        {
            const decl = JSON.parse(props[1].replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
            if (Object.prototype.hasOwnProperty.call(decl, 'name'))
            {
                add('error', 'prop-name', props.index, 'a prop called "name" collides with dc-import\'s component selector: rename it (title, label, item)');
            }
        }
        catch
        {
            add('error', 'data-props-json', props.index, 'data-props is not valid JSON');
        }
    }

    for (const m of body.matchAll(/<a\b[^>]*\bhref="([^"#:?{]+\.dc\.html)(?:#[^"]*)?"/gi))
    {
        if (!siblingExists(m[1].replace(/\.dc\.html$/, '').replace(/^\//, '')))
        {
            add('warn', 'link-missing', m.index, `link to ${m[1]}, which is not beside this file`);
        }
    }

    for (const r of slopRules.filter((x) => !allow.has(x.id) && !(x.skip && basename(rel).includes(x.skip))))
    {
        const scope = r.where === 'style' ? styleChunks(body) : [{ s: body, i: 0 }];
        for (const { s, i } of scope)
        {
            const m = s.match(r.re);
            if (m)
            {
                add(r.level ?? 'warn', `slop:${r.id}`, i + (r.where === 'style' ? 0 : m.index ?? 0), r.message);
            }
        }
    }
    return findings;
};

const contextFor = (absPath, rel, manifest, page = null) =>
{
    const kits = Object.values(manifest?.kits ?? {});
    const known = new Set(kits.flatMap((k) => listOf(k.components).map((c) => c.split('#')[0])));
    const iconFiles = new Set(kits.flatMap((k) => [`${k.prefix ?? 'ui-'}icon.dc.html`, k.icons?.file].filter(Boolean)));
    const brandFiles = new Set(kits.flatMap((k) => [`${k.prefix ?? 'ui-'}brand.dc.html`, k.brands?.file].filter(Boolean)));
    return {
        rel,
        kitPrefix: 'ui-',
        known,
        allow: new Set([
            ...(manifest?.look?.allow ?? []),
            ...(manifest?.brainstorm?.rounds ?? [])
                .filter((r) => (r.files ?? []).includes(basename(absPath)))
                .flatMap((r) => r.allow ?? []),
        ]),
        siblingExists: (name) => existsSync(join(dirname(absPath), `${name}.dc.html`)),
        siblingText: (name) =>
        {
            const path = join(dirname(absPath), `${name}.dc.html`);
            return existsSync(path) ? readFileSync(path, 'utf8') : '';
        },
        kit: kitInfo(dirname(absPath), kits.flatMap((k) => listOf(k.surfaces))),
        scope: kitScope(absPath, manifest, page),
        iconFiles,
        brandFiles,
    };
};

const walk = (dir) =>
    readdirSync(dir).flatMap((n) =>
    {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : p.endsWith('.dc.html') || basename(p) === 'kit.css' ? [p] : [];
    });

const format = (f) => `${f.level.toUpperCase()} ${f.file}:${f.line} [${f.rule}] ${f.msg}`;

const runHook = async () =>
{
    let raw = '';
    for await (const chunk of process.stdin)
    {
        raw += chunk;
    }
    let input;
    try
    {
        input = JSON.parse(raw);
    }
    catch
    {
        process.exit(0);
    }
    const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
    const manifest = loadManifest(projectDir);
    if (!manifest)
    {
        process.exit(0);
    }
    const ti = input.tool_input ?? {};
    if (manifest.data.canvas?.slug && ti.slug && ti.slug !== manifest.data.canvas.slug)
    {
        process.exit(0);
    }

    const findings = [];
    for (const f of ti.files ?? [])
    {
        const asPath = String(f?.as ?? f?.path ?? '');
        if (!f?.path || !(asPath.endsWith('.dc.html') || basename(asPath) === 'kit.css') || !existsSync(f.path))
        {
            continue;
        }
        const rel = String(f.as ?? basename(f.path)).replace(/^project\//, '');
        findings.push(...lintText(readFileSync(f.path, 'utf8'), contextFor(f.path, rel, manifest.data)));
    }
    if (ti.path && (String(ti.path).endsWith('.dc.html') || basename(String(ti.path)) === 'kit.css'))
    {
        const rel = String(ti.path).replace(/^project\//, '');
        const local = join(dirname(dirname(manifest.path)), manifest.data.root ?? join('.design', 'canvas'), 'project', rel);
        for (const e of ti.edits ?? [])
        {
            const ctx = { ...contextFor(local, rel, manifest.data), siblingExists: () => true };
            findings.push(...lintText(e.new_text ?? '', ctx).map((x) => ({ ...x, line: '(edit)' })));
        }
    }

    const errors = findings.filter((f) => f.level === 'error');
    const warns = findings.filter((f) => f.level !== 'error');
    if (errors.length)
    {
        process.stderr.write(
            `reusable-design lint blocked this publish (${errors.length} error${errors.length > 1 ? 's' : ''}). Fix them and publish again:\n` +
        [...errors, ...warns].map(format).join('\n') +
        '\n',
        );
        process.exit(2);
    }
    if (warns.length)
    {
        process.stdout.write(
            JSON.stringify({
                hookSpecificOutput: {
                    hookEventName: 'PreToolUse',
                    additionalContext: `reusable-design lint warnings (AI-slop patterns; fix in the next edit unless the user asked for them):\n${warns.map(format).join('\n')}`,
                },
            }),
        );
    }
    process.exit(0);
};

const runCli = (argv) =>
{
    const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { page: { type: 'string' } } });
    const target = resolve(positionals[0] ?? '.');
    const manifest = loadManifest(target) ?? loadManifest(process.cwd());
    const files = statSync(target).isDirectory() ? walk(target) : [target];
    const base = statSync(target).isDirectory() ? target : dirname(target);
    const findings = files.flatMap((p) =>
        lintText(readFileSync(p, 'utf8'), contextFor(p, relative(base, p).split(sep).join('/'), manifest?.data, values.page)),
    );
    if (findings.length)
    {
        console.log(findings.map(format).join('\n'));
    }
    const errors = findings.filter((f) => f.level === 'error').length;
    console.log(`${files.length} file(s), ${errors} error(s), ${findings.length - errors} warning(s)`);
    process.exit(errors ? 1 : 0);
};

if (process.argv[2] === '--hook')
{
    await runHook();
}
else
{
    runCli(process.argv.slice(2));
}
