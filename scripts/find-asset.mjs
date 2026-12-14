#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve, isAbsolute } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const usage = `usage: find-asset.mjs <project> <mode> <query> [options]

Searches the web for real assets, shows the candidates on one numbered contact sheet, then saves the one you pick
with its source, author and licence.

modes
  logo  <brand>    real logo: gilbarbara/logos, simple-icons, Wikimedia Commons, and --site <https://brand.site>
  photo <query>    photos under licences that allow commercial use: Openverse, Wikimedia Commons,
                   plus Unsplash and Pexels when UNSPLASH_ACCESS_KEY / PEXELS_API_KEY are set
  icon  <query>    icons from every Iconify set (for a symbol the project's icon set lacks)
  page  <url>      every logo and image on one page (header SVG, logo images, icons, og:image)
  pick  <n> --as <name>   save candidate n of the last search

options
  --site <url>         logo: also read the brand's own site
  --limit <n>          candidates per source (default 6)
  --orientation <o>    photo: landscape | portrait | square
  --min-width <px>     photo: smallest width to keep (default 1200)
  --any-licence        photo: include non-commercial licences (never for a product design)
  --no-sheet           skip the contact sheet
  --help               this text

Results: .design/found/last.json; contact sheet: .design/found/sheet.png (look at it before picking).
pick writes logos to .design/brands/, icons to .design/icons/, photos to .design/found/, and records each in
manifest.found with source, author and licence.`;

const readArgs = () =>
{
    try
    {
        return parseArgs({
            allowPositionals: true,
            options: {
                site: { type: 'string' },
                limit: { type: 'string' },
                orientation: { type: 'string' },
                'min-width': { type: 'string' },
                'any-licence': { type: 'boolean' },
                'no-sheet': { type: 'boolean' },
                as: { type: 'string' },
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
const MODES = ['logo', 'photo', 'icon', 'page', 'pick'];
if (opts.help || positionals.length < 3 || !MODES.includes(positionals[1]))
{
    console.log(usage);
    process.exit(opts.help ? 0 : 2);
}

const UA = 'reusable-design/0.3 (design asset finder)';
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const TIMEOUT_MS = 30000;
const MAX_BYTES = 25 * 1024 * 1024;
const SHEET_TILE_PX = 240;
const SHEET_COLS = 4;
const COMMONS_MAX_PX = 3840;

const project = resolve(positionals[0]);
const mode = positionals[1];
const query = positionals.slice(2).join(' ').trim();
const limit = Math.max(1, Math.min(20, Number(opts.limit ?? 6) || 6));
const minWidth = Number(opts['min-width'] ?? 1200) || 0;
const foundDir = join(project, '.design', 'found');
const lastPath = join(foundDir, 'last.json');
const manifestPath = join(project, '.design', 'manifest.json');

const slugOf = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const decodeEntities = (s) => s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const stripTags = (s) => decodeEntities(String(s ?? '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const get = async (url, { json = false, headers = {}, binary = false } = {}) =>
{
    try
    {
        const res = await fetch(url, {
            headers: { 'User-Agent': UA, ...headers },
            redirect: 'follow',
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok)
        {
            return null;
        }
        if (binary)
        {
            const buf = Buffer.from(await res.arrayBuffer());
            return buf.length > MAX_BYTES ? null : { buf, type: res.headers.get('content-type') ?? '' };
        }
        return json ? await res.json() : await res.text();
    }
    catch
    {
        return null;
    }
};

const config = (() =>
{
    const path = join(project, '.design', 'image-gen.json');
    try
    {
        return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
    }
    catch
    {
        return {};
    }
})();
const keyFromFile = (file, name) =>
{
    if (!file || !existsSync(file))
    {
        return null;
    }
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/))
    {
        const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
        if (m && m[1] === name)
        {
            return m[2].replace(/^(['"])(.*)\1$/, '$2').trim() || null;
        }
    }
    return null;
};
const readKey = (name) =>
{
    const fromEnv = process.env[name];
    if (fromEnv && !fromEnv.startsWith('${'))
    {
        return fromEnv;
    }
    const envFile = typeof config.envFile === 'string'
        ? config.envFile.replace(/^~\//, `${homedir()}/`)
        : null;
    const projectFile = envFile ? (isAbsolute(envFile) ? envFile : resolve(project, envFile)) : null;
    const shared = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'reusable-design', 'keys.env');
    return keyFromFile(projectFile, name) ?? keyFromFile(shared, name);
};

const commonsSearch = async (search, { svgFirst = false, kind }) =>
{
    const params = new URLSearchParams({
        action: 'query',
        generator: 'search',
        gsrsearch: search,
        gsrnamespace: '6',
        gsrlimit: String(limit * 2),
        prop: 'imageinfo',
        iiprop: 'url|size|mime|extmetadata',
        iiurlwidth: '480',
        format: 'json',
    });
    const data = await get(`https://commons.wikimedia.org/w/api.php?${params}`, { json: true });
    const pages = Object.values(data?.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const out = [];
    for (const p of pages)
    {
        const info = p.imageinfo?.[0];
        if (!info || !/^image\/(svg\+xml|png|jpeg|webp)$/.test(info.mime))
        {
            continue;
        }
        if (kind === 'photo' && (info.mime === 'image/svg+xml' || (info.width ?? 0) < minWidth))
        {
            continue;
        }
        const meta = info.extmetadata ?? {};
        const big = info.mime !== 'image/svg+xml' && (info.width ?? 0) > COMMONS_MAX_PX && info.thumburl
            ? info.thumburl.replace(/\/\d+px-/, `/${COMMONS_MAX_PX}px-`)
            : info.url;
        out.push({
            kind,
            title: p.title.replace(/^File:/, ''),
            source: 'wikimedia-commons',
            url: big,
            thumb: info.thumburl ?? info.url,
            landing: info.descriptionurl,
            creator: stripTags(meta.Artist?.value),
            licence: stripTags(meta.LicenseShortName?.value) || 'see source',
            licenceUrl: meta.LicenseUrl?.value ?? '',
            width: info.width,
            height: info.height,
            mime: info.mime,
        });
    }
    if (svgFirst)
    {
        out.sort((a, b) => Number(b.mime === 'image/svg+xml') - Number(a.mime === 'image/svg+xml'));
    }
    return out.slice(0, limit);
};

const absolute = (href, base) =>
{
    try
    {
        return new URL(href.replace(/&amp;/g, '&'), base).href;
    }
    catch
    {
        return null;
    }
};

const pageCandidates = async (pageUrl, kind) =>
{
    if (!/^https:\/\//.test(pageUrl))
    {
        console.error(`${pageUrl}: https only`);
        return [];
    }
    const html = await get(pageUrl, { headers: { 'User-Agent': BROWSER_UA } });
    if (!html)
    {
        console.error(`${pageUrl}: could not be fetched`);
        return [];
    }
    const out = [];
    const seen = new Set();
    const siteName = new URL(pageUrl).hostname.replace(/^(www|app)\./, '').split('.')[0];
    const logoLike = new RegExp(`logo|brand|${siteName.replace(/[^a-z0-9]/gi, '')}`, 'i');
    const push = (item, score = 0) =>
    {
        const key = item.url ?? item.svg;
        if (key && !seen.has(key))
        {
            seen.add(key);
            out.push({ kind, source: new URL(pageUrl).host, landing: pageUrl, creator: '', licence: 'owner\'s own asset', licenceUrl: '', score, ...item });
        }
    };
    const header = /<header\b[\s\S]*?<\/header>/i.exec(html)?.[0] ?? /<nav\b[\s\S]*?<\/nav>/i.exec(html)?.[0] ?? '';
    const inlineSvgs = [
        ...[...header.matchAll(/<svg\b[\s\S]*?<\/svg>/gi)].slice(0, 2).map((m) => m[0]),
        ...[...html.matchAll(/<svg\b[^>]*(?:logo|brand)[^>]*>[\s\S]*?<\/svg>/gi)].map((m) => m[0]),
    ];
    for (const svg of inlineSvgs)
    {
        if (svg.length > 400)
        {
            push({ title: 'inline SVG from the page', svg, mime: 'image/svg+xml' }, logoLike.test(svg.slice(0, 300)) ? 3 : 2);
        }
    }
    for (const m of html.matchAll(/<img\b[^>]*>/gi))
    {
        const tag = m[0];
        const src = /\ssrc="([^"]+)"/i.exec(tag)?.[1];
        const isLogo = logoLike.test(tag) && !/browser logo|partner|client/i.test(tag);
        if (src && (kind !== 'logo' || isLogo) && !src.startsWith('data:'))
        {
            const url = absolute(src, pageUrl);
            if (url)
            {
                const ownName = new RegExp(siteName, 'i').test(`${/\salt="([^"]*)"/i.exec(tag)?.[1] ?? ''} ${src}`);
                push({ title: stripTags(/\salt="([^"]*)"/i.exec(tag)?.[1]) || 'image', url, thumb: url }, ownName ? 4 : (isLogo ? 3 : 0));
            }
        }
    }
    for (const m of html.matchAll(/<link\b[^>]*rel="([^"]*(?:icon|apple-touch-icon|mask-icon)[^"]*)"[^>]*>/gi))
    {
        const href = /\shref="([^"]+)"/i.exec(m[0])?.[1];
        const url = href && absolute(href, pageUrl);
        if (url)
        {
            push({ title: `${m[1]} ${/\ssizes="([^"]+)"/i.exec(m[0])?.[1] ?? ''}`.trim(), url, thumb: url }, 1);
        }
    }
    const og = /<meta\b[^>]*property="og:image"[^>]*content="([^"]+)"/i.exec(html)?.[1];
    if (og)
    {
        const url = absolute(og, pageUrl);
        if (url)
        {
            push({ title: 'og:image (share picture)', url, thumb: url });
        }
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, kind === 'logo' ? limit + 4 : limit * 3).map(({ score, ...r }) => r);
};

const searchLogo = async () =>
{
    const results = [];
    const gSlug = slugOf(query);
    const colour = await get(`https://cdn.jsdelivr.net/gh/gilbarbara/logos@main/logos/${gSlug}.svg`);
    if (colour && /<svg[\s>]/i.test(colour))
    {
        results.push({
            kind: 'logo',
            title: `${query} (full colour)`,
            source: 'gilbarbara/logos',
            url: `https://cdn.jsdelivr.net/gh/gilbarbara/logos@main/logos/${gSlug}.svg`,
            svg: colour,
            landing: 'https://github.com/gilbarbara/logos',
            licence: 'CC0 collection; the logo is its owner\'s trademark',
            mime: 'image/svg+xml',
        });
    }
    const siData = await get('https://cdn.jsdelivr.net/npm/simple-icons@latest/data/simple-icons.json', { json: true });
    const icons = Array.isArray(siData) ? siData : (siData?.icons ?? []);
    const wanted = query.toLowerCase();
    const matches = icons
        .filter((i) => i.title.toLowerCase() === wanted || i.slug === gSlug.replace(/-/g, '') || i.title.toLowerCase().includes(wanted))
        .slice(0, 3);
    for (const m of matches)
    {
        const svg = await get(`https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/${m.slug}.svg`);
        if (svg)
        {
            results.push({
                kind: 'logo',
                title: `${m.title} (one colour, #${m.hex})`,
                source: 'simple-icons',
                url: `https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/${m.slug}.svg`,
                svg: svg.replace('<svg ', `<svg fill="#${m.hex}" `),
                landing: m.source ?? 'https://simpleicons.org',
                licence: 'CC0 collection; the logo is its owner\'s trademark',
                hex: m.hex,
                mime: 'image/svg+xml',
            });
        }
    }
    results.push(...(await commonsSearch(`${query} logo`, { svgFirst: true, kind: 'logo' })));
    if (opts.site)
    {
        results.push(...(await pageCandidates(opts.site, 'logo')));
    }
    return results;
};

const searchPhotoFor = async (query) =>
{
    const lists = [];
    const ov = new URLSearchParams({ q: query, page_size: String(limit * 2), mature: 'false' });
    if (!opts['any-licence'])
    {
        ov.set('license_type', 'commercial');
    }
    const aspect = { landscape: 'wide', portrait: 'tall', square: 'square' }[opts.orientation];
    if (aspect)
    {
        ov.set('aspect_ratio', aspect);
    }
    const openverse = await get(`https://api.openverse.org/v1/images/?${ov}`, { json: true });
    lists.push((openverse?.results ?? [])
        .filter((r) => !r.width || r.width >= minWidth)
        .slice(0, limit)
        .map((r) => ({
            kind: 'photo',
            title: r.title,
            source: `openverse/${r.source}`,
            url: r.url,
            thumb: r.thumbnail ?? r.url,
            landing: r.foreign_landing_url,
            creator: r.creator ?? '',
            licence: `CC ${String(r.license).toUpperCase()} ${r.license_version ?? ''}`.trim(),
            licenceUrl: r.license_url ?? '',
            width: r.width,
            height: r.height,
        })));
    lists.push(await commonsSearch(`filetype:bitmap ${query}`, { kind: 'photo' }));
    const unsplashKey = readKey('UNSPLASH_ACCESS_KEY');
    if (unsplashKey)
    {
        const p = new URLSearchParams({ query, per_page: String(limit), content_filter: 'high' });
        if (opts.orientation)
        {
            p.set('orientation', opts.orientation === 'square' ? 'squarish' : opts.orientation);
        }
        const data = await get(`https://api.unsplash.com/search/photos?${p}`, {
            json: true,
            headers: { Authorization: `Client-ID ${unsplashKey}`, 'Accept-Version': 'v1' },
        });
        lists.push((data?.results ?? []).map((r) => ({
            kind: 'photo',
            title: r.alt_description ?? r.description ?? 'Unsplash photo',
            source: 'unsplash',
            url: `${r.urls.raw}&w=2400&q=85&fm=jpg`,
            thumb: r.urls.small,
            landing: r.links.html,
            creator: r.user?.name ?? '',
            licence: 'Unsplash License',
            licenceUrl: 'https://unsplash.com/license',
            width: r.width,
            height: r.height,
            track: r.links.download_location,
        })));
    }
    const pexelsKey = readKey('PEXELS_API_KEY');
    if (pexelsKey)
    {
        const p = new URLSearchParams({ query, per_page: String(limit) });
        if (opts.orientation)
        {
            p.set('orientation', opts.orientation);
        }
        const data = await get(`https://api.pexels.com/v1/search?${p}`, { json: true, headers: { Authorization: pexelsKey } });
        lists.push((data?.photos ?? []).map((r) => ({
            kind: 'photo',
            title: r.alt || 'Pexels photo',
            source: 'pexels',
            url: r.src.large2x ?? r.src.original,
            thumb: r.src.medium,
            landing: r.url,
            creator: r.photographer ?? '',
            licence: 'Pexels License',
            licenceUrl: 'https://www.pexels.com/license/',
            width: r.width,
            height: r.height,
        })));
    }
    const out = [];
    for (let i = 0; i < limit; i += 1)
    {
        for (const list of lists)
        {
            if (list[i])
            {
                out.push(list[i]);
            }
        }
    }
    return out;
};

const searchPhoto = async () =>
{
    const words = query.split(/\s+/).filter(Boolean);
    const variants = [...new Set([query, words.slice(0, 3).join(' '), words.slice(0, 2).join(' ')])];
    const out = [];
    const seen = new Set();
    const keyOf = (url) =>
    {
        try
        {
            return decodeURIComponent(new URL(url).pathname.split('/').pop()).toLowerCase().replace(/[\s_]+/g, ' ');
        }
        catch
        {
            return url;
        }
    };
    const fits = (r) =>
    {
        if (!opts.orientation || !r.width || !r.height)
        {
            return true;
        }
        const ratio = r.width / r.height;
        const shapes = { landscape: ratio > 1.15, portrait: ratio < 0.87, square: ratio >= 0.87 && ratio <= 1.15 };
        return shapes[opts.orientation] ?? true;
    };
    for (const variant of variants)
    {
        for (const r of await searchPhotoFor(variant))
        {
            const key = keyOf(r.url);
            if (!seen.has(key) && fits(r))
            {
                seen.add(key);
                out.push(variant === query ? r : { ...r, title: `${r.title} (for "${variant}")` });
            }
        }
        if (out.length >= limit * 2)
        {
            break;
        }
    }
    return out.slice(0, limit * 3);
};

const searchIcon = async () =>
{
    const wantedCount = limit * 4;
    const variants = [...new Set([query, ...query.split(/\s+/).filter((w) => w.length > 2)])];
    const names = [];
    for (const variant of variants)
    {
        const params = new URLSearchParams({ query: variant, limit: String(Math.max(wantedCount, 32)) });
        const data = await get(`https://api.iconify.design/search?${params}`, { json: true });
        for (const name of data?.icons ?? [])
        {
            if (!names.includes(name))
            {
                names.push(name);
            }
        }
        if (names.length >= wantedCount)
        {
            break;
        }
    }
    names.splice(wantedCount);
    const prefixes = [...new Set(names.map((n) => n.split(':')[0]))];
    const collections = prefixes.length
        ? (await get(`https://api.iconify.design/collections?prefixes=${prefixes.join(',')}`, { json: true })) ?? {}
        : {};
    return names.map((full) =>
    {
        const [prefix, name] = full.split(':');
        const set = collections[prefix] ?? {};
        return {
            kind: 'icon',
            title: full,
            source: `iconify/${set.name ?? prefix}`,
            url: `https://api.iconify.design/${prefix}/${name}.svg`,
            thumb: `https://api.iconify.design/${prefix}/${name}.svg?height=64`,
            landing: `https://icon-sets.iconify.design/${prefix}/${name}/`,
            creator: set.author?.name ?? '',
            licence: set.license?.title ?? 'see source',
            licenceUrl: set.license?.url ?? '',
            mime: 'image/svg+xml',
        };
    });
};

const sanitizeSvg = (svg) => svg
    .replace(/<\?xml[^>]*\?>/gi, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+="[^"]*"/gi, '')
    .replace(/\s(?:xlink:)?href="(?!#|data:image\/)[^"]*"/gi, '')
    .trim() + '\n';

const sheet = async (results, title) =>
{
    if (opts['no-sheet'] || !results.length)
    {
        return null;
    }
    const tiles = results.map((r, i) =>
    {
        const img = r.svg
            ? `<div class="svg">${sanitizeSvg(r.svg)}</div>`
            : `<img src="${escapeHtml(r.thumb ?? r.url)}" data-full="${escapeHtml(r.url ?? '')}" referrerpolicy="no-referrer">`;
        const size = r.width && r.height ? `${r.width}×${r.height}` : (r.mime === 'image/svg+xml' ? 'SVG' : '');
        const pair = r.kind !== 'photo';
        return `<figure><div class="art${pair ? ' pair' : ''}"><div class="light">${img}</div>${pair ? `<div class="dark">${img}</div>` : ''}</div>`
            + `<figcaption><b>${i + 1}</b> ${escapeHtml(r.source)} ${escapeHtml(size)}<br><span>${escapeHtml(String(r.title).slice(0, 60))}</span><br><span>${escapeHtml(r.licence)}</span></figcaption></figure>`;
    }).join('');
    const rows = Math.ceil(results.length / SHEET_COLS);
    const width = SHEET_COLS * (SHEET_TILE_PX + 16) + 32;
    const height = rows * (SHEET_TILE_PX + 88) + 80;
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:16px;font:12px/1.35 -apple-system,Helvetica,Arial,sans-serif;background:#f4f4f2;color:#222}
h1{font-size:14px;margin:0 0 12px}
main{display:grid;grid-template-columns:repeat(${SHEET_COLS},${SHEET_TILE_PX}px);gap:16px}
figure{margin:0;background:#fff;border:1px solid #ddd;border-radius:8px;overflow:hidden}
.art{height:${SHEET_TILE_PX - 60}px;display:flex}
.art>div{flex:1;display:flex;align-items:center;justify-content:center;padding:12px;min-width:0}
.light{background:#fff;color:#111}.dark{background:#1d1f24;color:#f4f4f2}
.art img,.art svg{max-width:100%;max-height:100%;object-fit:contain;display:block}
.art .svg{display:flex;align-items:center;justify-content:center;width:100%;height:100%}
.art .svg svg{width:auto;height:auto;max-height:100%;max-width:100%}
.art:not(.pair) img{width:100%;height:100%;object-fit:cover}
.art:not(.pair)>div{padding:0}
figcaption{padding:8px 10px;color:#555;height:60px;overflow:hidden}
figcaption b{color:#000;font-size:14px;margin-right:4px}
figcaption span{color:#777}
</style></head><body><h1>${escapeHtml(title)}</h1><main>${tiles}</main></body></html>`;
    mkdirSync(foundDir, { recursive: true });
    const htmlPath = join(foundDir, 'sheet.html');
    writeFileSync(htmlPath, html);
    const pngPath = join(foundDir, 'sheet.png');
    try
    {
        const { launchChrome, openPage, navigate, evaluate, screenshot, closePage } = await import('./chrome.mjs');
        const browser = await launchChrome();
        try
        {
            const page = await openPage(browser, { width, height });
            await navigate(page, pathToFileURL(htmlPath).href);
            await evaluate(page, `[...document.images].forEach((i) =>
            {
                const retry = () =>
                {
                    if (!i.dataset.tried && i.dataset.full)
                    {
                        i.dataset.tried = '1';
                        i.src = i.dataset.full;
                    }
                };
                if (i.complete && !i.naturalWidth)
                {
                    retry();
                }
                i.addEventListener('error', retry);
            })`);
            await evaluate(page, `Promise.race([
                Promise.all([...document.images].map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))),
                new Promise((r) => setTimeout(r, 15000)),
            ])`);
            await evaluate(page, `Promise.race([
                Promise.all([...document.images].map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))),
                new Promise((r) => setTimeout(r, 15000)),
            ])`);
            const bottom = await evaluate(page, 'Math.ceil(document.querySelector("main").getBoundingClientRect().bottom) + 16');
            await screenshot(page, pngPath, { x: 0, y: 0, width, height: Math.min(height, bottom) });
            await closePage(page);
        }
        finally
        {
            await browser.close();
        }
        return pngPath;
    }
    catch (error)
    {
        console.error(`contact sheet not rendered (${String(error.message).slice(0, 120)}); open ${htmlPath}`);
        return null;
    }
};

const pick = async () =>
{
    const n = Number(query);
    const name = opts.as && slugOf(opts.as);
    if (!existsSync(lastPath))
    {
        console.error('no search yet: run a logo, photo, icon or page search first');
        process.exit(2);
    }
    if (!name)
    {
        console.error('give the file a name: pick <n> --as <name>');
        process.exit(2);
    }
    const last = JSON.parse(readFileSync(lastPath, 'utf8'));
    const r = last.results[n - 1];
    if (!r)
    {
        console.error(`no candidate ${n}: the last search had ${last.results.length}`);
        process.exit(2);
    }
    let body;
    let ext;
    if (r.svg)
    {
        body = sanitizeSvg(r.svg);
        ext = 'svg';
    }
    else
    {
        const file = await get(r.url, { binary: true, headers: r.source.includes('.') ? { 'User-Agent': BROWSER_UA } : {} });
        if (!file)
        {
            console.error(`download failed: ${r.url}`);
            process.exit(1);
        }
        const b = file.buf;
        if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
        {
            ext = 'png';
        }
        else if (b[0] === 0xff && b[1] === 0xd8)
        {
            ext = 'jpg';
        }
        else if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP')
        {
            ext = 'webp';
        }
        else if (/<svg[\s>]/i.test(b.subarray(0, 4096).toString('utf8')))
        {
            ext = 'svg';
        }
        else
        {
            console.error(`${r.url} is not a PNG, JPEG, WebP or SVG image; nothing was saved`);
            process.exit(1);
        }
        body = ext === 'svg' ? sanitizeSvg(b.toString('utf8')) : b;
    }
    const dir = { logo: join('.design', 'brands'), icon: join('.design', 'icons') }[r.kind] ?? join('.design', 'found');
    mkdirSync(join(project, dir), { recursive: true });
    const rel = join(dir, `${name}.${ext}`);
    writeFileSync(join(project, rel), body);
    if (r.track)
    {
        const key = readKey('UNSPLASH_ACCESS_KEY');
        if (key)
        {
            await get(r.track, { json: true, headers: { Authorization: `Client-ID ${key}` } });
        }
    }
    if (existsSync(manifestPath))
    {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        manifest.found ??= {};
        manifest.found[name] = {
            kind: r.kind,
            file: rel,
            query: last.query,
            source: r.source,
            url: r.url ?? null,
            landing: r.landing ?? null,
            creator: r.creator || null,
            licence: r.licence,
            licenceUrl: r.licenceUrl || null,
            ...(r.width ? { width: r.width, height: r.height } : {}),
        };
        writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    }
    const credit = /\bBY\b/i.test(r.licence) || /attribution/i.test(r.licence)
        ? `\ncredit required: "${r.title}" by ${r.creator || 'unknown'}, ${r.licence} (${r.landing}). Put it in the page's credits or footer and in HANDOFF.md.`
        : '';
    const next = {
        logo: ext === 'svg'
            ? `next: node <plugin>/scripts/brand-logos.mjs ${project} --add ${name}=${rel}`
            : `next: upload_asset ${rel}, then show it as <img src="/_blob/…" alt="…"> (record it in manifest.assets)`,
        icon: `next: node <plugin>/scripts/icons.mjs ${project} --custom ${name}=${rel} (check it matches the set's stroke and grid)`,
        photo: `next: upload_asset ${rel}, record it in manifest.assets, use it as <img src="/_blob/…">`,
        page: `next: the product's own logo -> build ui-logo around ${rel} (references/logos.md); another company's SVG logo -> brand-logos.mjs --add ${name}=${rel}; anything else -> upload_asset ${rel}`,
    }[r.kind] ?? '';
    console.log(`saved ${rel} (${r.source}, ${r.licence})${credit}\n${next}`);
};

if (mode === 'pick')
{
    await pick();
    process.exit(0);
}

const search = { logo: searchLogo, photo: searchPhoto, icon: searchIcon, page: () => pageCandidates(query, 'page') }[mode];
const results = (await search()).map((r, i) => ({ n: i + 1, ...r }));
mkdirSync(foundDir, { recursive: true });
writeFileSync(lastPath, JSON.stringify({ mode, query, at: new Date().toISOString(), results }, null, 2) + '\n');
if (!results.length)
{
    console.log(`nothing found for ${mode} "${query}"${mode === 'logo' && !opts.site ? ': try --site <https://the brand\'s site>' : ''}`);
    process.exit(1);
}
for (const r of results)
{
    const size = r.width ? ` ${r.width}×${r.height}` : (r.mime === 'image/svg+xml' ? ' SVG' : '');
    console.log(`${String(r.n).padStart(2)}. [${r.source}]${size} ${String(r.title).slice(0, 70)} | ${r.licence}${r.creator ? ` | ${r.creator.slice(0, 40)}` : ''}`);
}
const png = await sheet(results, `${mode}: ${query}`);
console.log(`${png ? `\ncontact sheet: ${png} (look at it before picking)` : ''}\npick one: node <plugin>/scripts/find-asset.mjs ${project} pick <n> --as <name>`);

process.exit(0);
