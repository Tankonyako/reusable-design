#!/usr/bin/env node
import { parseArgs } from 'node:util';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
    closePage,
    evaluate,
    launchChrome,
    navigate,
    openPage,
    screenshot,
    setViewport,
    sleep,
} from './chrome.mjs';
import { blobMap, startServer } from './local-canvas.mjs';

const BREAKPOINT_WIDTHS = { desktop: 1440, tablet: 834, mobile: 390 };
const DEFAULT_HEIGHT = 900;
const MAX_SHOT_HEIGHT = 12000;
const BOARD_LOAD_MS = 20000;
const SETTLE_MS = 800;
const IMAGE_RETRY_MS = 1500;
const TALL_FRAME_SLACK_PX = 160;
const MOBILE_MAX_WIDTH = 767;
const FRAME_MIN_PX = 40;
const FRAME_MAX_PX = 8000;
const RENDER_SCALE = 2;
const DIFF_CHANNEL_THRESHOLD = 48;
const DIFF_FAIL_RATIO = 0.01;
const DIFF_MIN_PIXELS = 400;
const MAX_STRETCH = 3;

const usage = `usage: render-check.mjs <project>... [options]

Renders the local canvas copy (.design/canvas/project) in headless Chrome on 127.0.0.1, at each frame's own width and
at the page's breakpoints, and writes screenshots, meta.json and report.md to .design/checks/<date>/<theme>/.

  --only a,b        only these boards: stems, file names (Main.mobile) or prefixes (bs-hero); fails when none match
  --fix-heights     write measured heights into canvas.json: raise frames that cut content off, lower frames with empty ground
  --compare dir     pixel-compare each screenshot with the same-named one in dir
  --hashes          print sha256 prefixes of the local project files (for sync) and exit
  --no-shots        measure only, no screenshots
  --theme id        evidence subfolder (default render); when id is a colour theme in tokens.json other than the first,
                    the page also renders with data-theme="<id>" on its <html>
  --stretch factor  pseudo-localisation: lengthen every visible text to about factor x its length (e.g. 1.35) before
                    measuring, to find labels that overflow when translated; evidence subfolder stretch unless --theme
  --date name       evidence folder name (default today, dd-mm-yy)
  --help            this text`;
const readArgs = () =>
{
    try
    {
        return parseArgs({
            allowPositionals: true,
            options: {
                compare: { type: 'string' },
                date: { type: 'string' },
                'fix-heights': { type: 'boolean' },
                hashes: { type: 'boolean' },
                help: { type: 'boolean' },
                'no-shots': { type: 'boolean' },
                only: { type: 'string' },
                stretch: { type: 'string' },
                theme: { type: 'string' },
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
if (opts.help)
{
    console.log(usage);
    process.exit(0);
}
const stretchFactor = opts.stretch === undefined ? null : Number(opts.stretch);
if (stretchFactor !== null && !(stretchFactor > 1 && stretchFactor <= MAX_STRETCH))
{
    console.error(`--stretch needs a factor above 1 and up to ${MAX_STRETCH} (e.g. 1.35)\n\n${usage}`);
    process.exit(2);
}
if (stretchFactor !== null && opts['fix-heights'])
{
    console.error('--fix-heights would write the stretched heights into canvas.json: run it without --stretch');
    process.exit(2);
}
const pad = (n) => String(n).padStart(2, '0');
const today = (d = new Date()) => `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${pad(d.getFullYear() % 100)}`;
const playId = (file) => file.replace(/\.dc\.html$/, '').replace(/[^A-Za-z0-9_-]/g, '-');
const clampFrame = (v) => Math.min(Math.max(v, FRAME_MIN_PX), FRAME_MAX_PX);
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function findManifest(start)
{
    let dir = path.resolve(start);
    while (true)
    {
        const file = path.join(dir, '.design', 'manifest.json');
        if (fs.existsSync(file))
        {
            return { projectDir: dir, file };
        }
        const parent = path.dirname(dir);
        if (parent === dir)
        {
            return null;
        }
        dir = parent;
    }
}

function listLocalFiles(projectRoot)
{
    const out = {};
    const walk = (dir) =>
    {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true }))
        {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory())
            {
                walk(full);
                continue;
            }
            if (entry.name.startsWith('.'))
            {
                continue;
            }
            out['project/' + path.relative(projectRoot, full).split(path.sep).join('/')] = sha256(full);
        }
    };
    walk(projectRoot);
    return out;
}

function readTitle(file)
{
    const match = /<title>([^<]*)<\/title>/i.exec(fs.readFileSync(file, 'utf8'));
    return match ? match[1].trim() : null;
}

function matchesOnly(file, term)
{
    const stem = playId(file);
    const named = file.replace(/\.dc\.html$/, '');
    const bare = term.replace(/\*$/, '').replace(/\.dc\.html$/, '');
    if (named === bare || (term.endsWith('*') ? named.startsWith(bare) : ['.', '-'].some((c) => named.startsWith(bare + c))))
    {
        return true;
    }
    return file === term || stem === bare || stem.startsWith(bare + (term.endsWith('*') || bare.endsWith('-') ? '' : '-'));
}

function splitOf(file, canvas, canvasRoot)
{
    const boards = canvas.boards ?? {};
    const member = /^(.+)-(\d+)\.dc\.html$/.exec(file);
    const series = member && boards[`${member[1]}.dc.html`] ? member[1] : file.replace(/\.dc\.html$/, '');
    const index = member && boards[`${member[1]}.dc.html`] ? Number(member[2]) : 1;
    const last = !boards[`${series}-${index + 1}.dc.html`];
    if (index === 1 && last)
    {
        return null;
    }
    let offset = 0;
    if (index > 1)
    {
        const text = fs.existsSync(path.join(canvasRoot, file)) ? fs.readFileSync(path.join(canvasRoot, file), 'utf8') : '';
        const shift = /margin-top:\s*-(\d+)px/.exec(text);
        offset = shift ? Number(shift[1]) : (index - 1) * (FRAME_MAX_PX - 100);
    }
    return { index, last, offset, next: last ? null : `${series}-${index + 1}.dc.html` };
}

function boardsToCheck(manifest, canvas, only, canvasRoot = '.')
{
    const stateFrames = new Set(Object.values(manifest.screens ?? {}).flatMap((s) => s?.frames ?? []));
    const pages = Array.isArray(manifest.pages) ? manifest.pages : [];
    const widthsOf = (board) =>
    {
        const ids = pages.find((p) => p.id === board.page)?.breakpoints ?? manifest.breakpoints ?? [];
        return ids.map((id) => BREAKPOINT_WIDTHS[id]).filter(Boolean);
    };
    const order = [...new Set([...(canvas.order ?? []), ...Object.keys(canvas.boards ?? {})])];
    const wrappersOf = (file) => (manifest.screens?.[file]?.sizes ?? []).filter((wrapper) => canvas.boards?.[wrapper]);
    const wrappers = new Set(Object.keys(manifest.screens ?? {}).flatMap(wrappersOf));
    const near = (a, b) => Math.abs(a - b) <= 40;
    return order
        .filter((file) => canvas.boards?.[file] && !file.startsWith('ds/'))
        .filter((file) => !only || only.some((term) => matchesOnly(file, term)))
        .map((file) =>
        {
            const board = canvas.boards[file];
            const sizes = [{ width: board.w, height: board.h, own: true, split: splitOf(file, canvas, canvasRoot) }];
            if (board.expand !== 'fill' || wrappers.has(file) || stateFrames.has(file) || file.includes('--'))
            {
                return { file, board, sizes };
            }
            const covered = wrappersOf(file).map((wrapper) => canvas.boards[wrapper].w);
            for (const width of widthsOf(board))
            {
                if (!near(width, board.w) && !covered.some((w) => near(w, width)))
                {
                    sizes.push({ width, height: DEFAULT_HEIGHT, own: false });
                }
            }
            return { file, board, sizes };
        });
}

const MEASURE = String.raw`((expectedTitle, checkTargets) =>
{
    const frames = [...document.querySelectorAll('iframe')]
        .map((frame) => ({ frame, rect: frame.getBoundingClientRect(), title: frame.contentDocument?.title }))
        .filter(({ rect }) => rect.width > 0 && rect.height > 0)
        .sort((a, b) => b.rect.width * b.rect.height - a.rect.width * a.rect.height);
    const pick = frames.find((f) => f.title === expectedTitle) ?? (expectedTitle ? null : frames[0]);
    if (!pick)
    {
        return { found: false };
    }
    const { frame, rect } = pick;
    const win = frame.contentWindow;
    const doc = win.document;
    const style = (el) => win.getComputedStyle(el);
    const describe = (el) =>
    {
        const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : '';
        const text = (el.innerText || el.getAttribute?.('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
        return el.tagName.toLowerCase() + cls + (text ? ' "' + text + '"' : '');
    };
    const parse = (value) =>
    {
        const m = /rgba?\(([^)]+)\)/.exec(value || '');
        if (!m)
        {
            return null;
        }
        const parts = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
        return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
    };
    const lum = (c) =>
    {
        const ch = [c.r, c.g, c.b].map((v) =>
        {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const ratio = (a, b) =>
    {
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
    };
    const backgroundOf = (el) =>
    {
        for (let node = el; node && node.nodeType === 1; node = node.parentElement)
        {
            const s = style(node);
            if (s.backgroundImage !== 'none' || s.backdropFilter !== 'none' || node.tagName === 'IMG' || node.tagName === 'VIDEO')
            {
                return null;
            }
            const c = parse(s.backgroundColor);
            if (c && c.a >= 0.99)
            {
                return c;
            }
            if (c && c.a > 0.01)
            {
                return null;
            }
        }
        return { r: 255, g: 255, b: 255, a: 1 };
    };
    const visible = (el) =>
    {
        const r = el.getBoundingClientRect();
        const s = style(el);
        return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
    };
    const scrollsX = (el) =>
    {
        for (let node = el.parentElement; node && node !== doc.body; node = node.parentElement)
        {
            const s = style(node);
            if (['auto', 'scroll', 'hidden', 'clip'].includes(s.overflowX))
            {
                return true;
            }
        }
        return false;
    };
    const width = win.innerWidth;
    const LEAF_TAGS = ['IMG', 'SVG', 'VIDEO', 'CANVAS', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'IFRAME', 'PICTURE'];
    const all = [...doc.body.querySelectorAll('*')];
    const out = {
        found: true,
        title: doc.title,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        width,
        height: win.innerHeight,
        scrollWidth: doc.documentElement.scrollWidth,
        contentHeight: Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight),
        contentBottom: 0,
        ready: doc.readyState,
        dcReady: doc.documentElement.hasAttribute('data-dc-ready'),
        fonts: doc.fonts.status,
        fontErrors: [...doc.fonts].filter((f) => f.status === 'error').map((f) => f.family),
        rawHoles: (doc.body.innerText.match(/\{\{[^}]*\}\}/g) || []).slice(0, 5),
        brokenImages: [...doc.images].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute('src')).slice(0, 5),
        pendingImages: [...doc.images].filter((img) => !img.complete).length,
        wide: [],
        clipped: [],
        lowContrast: [],
        smallTargets: [],
    };
    const floating = (el) =>
    {
        for (let e = el; e && e !== doc.body; e = e.parentElement)
        {
            if (['fixed', 'sticky'].includes(style(e).position))
            {
                return true;
            }
        }
        return false;
    };
    let lowestLeaf = null;
    for (const el of all)
    {
        if (!visible(el))
        {
            continue;
        }
        const r = el.getBoundingClientRect();
        const s = style(el);
        const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        const isLeaf = ownText || !el.firstElementChild || LEAF_TAGS.includes(el.tagName.toUpperCase());
        if (isLeaf && !floating(el) && Math.round(r.bottom + win.scrollY) >= out.contentBottom)
        {
            out.contentBottom = Math.round(r.bottom + win.scrollY);
            lowestLeaf = el;
        }
        if (r.right > width + 1 && !scrollsX(el) && out.wide.length < 6)
        {
            out.wide.push(describe(el) + ' right ' + Math.round(r.right));
        }
        const clips = ['hidden', 'clip'].includes(s.overflowX) || ['hidden', 'clip'].includes(s.overflowY);
        const over = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
        if (clips && over && r.width > 2 && r.height > 2 && el.innerText?.trim() && s.textOverflow !== 'ellipsis' && s.webkitLineClamp === 'none' && out.clipped.length < 6)
        {
            out.clipped.push(describe(el) + ' ' + el.scrollWidth + 'x' + el.scrollHeight + ' in ' + el.clientWidth + 'x' + el.clientHeight);
        }
        if (ownText && out.lowContrast.length < 8)
        {
            const fg = parse(s.color);
            const bg = backgroundOf(el);
            if (fg && bg && fg.a >= 0.99)
            {
                const size = parseFloat(s.fontSize);
                const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
                const need = large ? 3 : 4.5;
                const got = ratio(fg, bg);
                if (got < need)
                {
                    out.lowContrast.push(describe(el) + ' ' + got.toFixed(2) + ':1 (needs ' + need + ')');
                }
            }
        }
        const interactive = el.matches('a[href], button, input:not([type=hidden]), select, textarea, [role=button]');
        if (checkTargets && interactive && s.display !== 'inline' && Math.min(r.width, r.height) < 44 && out.smallTargets.length < 6)
        {
            out.smallTargets.push(describe(el) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
        }
    }
    for (let a = lowestLeaf?.parentElement; a && a !== doc.documentElement; a = a.parentElement)
    {
        const s = style(a);
        out.contentBottom += Math.round((parseFloat(s.paddingBottom) || 0) + (parseFloat(s.borderBottomWidth) || 0));
    }
    return out;
})`;

async function waitForBoard(page, title, checkTargets, timeoutMs)
{
    const deadline = Date.now() + timeoutMs;
    let last = null;
    let stableSince = 0;
    while (Date.now() < deadline)
    {
        let m = null;
        try
        {
            m = await evaluate(page, `${MEASURE}(${JSON.stringify(title)}, ${checkTargets})`);
        }
        catch
        {
            m = null;
        }
        const matches = m?.found && m.dcReady && m.ready === 'complete' && m.pendingImages === 0;
        if (matches && last && last.contentHeight === m.contentHeight && last.scrollWidth === m.scrollWidth)
        {
            if (Date.now() - stableSince >= SETTLE_MS)
            {
                return m;
            }
        }
        else
        {
            stableSince = Date.now();
        }
        last = matches ? m : null;
        await sleep(250);
    }
    return last;
}

const PREPARE = String.raw`(async (theme, factor) =>
{
    const frame = document.getElementById('board');
    const win = frame?.contentWindow;
    const doc = frame?.contentDocument;
    if (!doc?.body)
    {
        return false;
    }
    if (theme)
    {
        doc.documentElement.setAttribute('data-theme', theme);
    }
    if (factor > 1)
    {
        win.__stretched ??= new WeakSet();
        const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
        const nodes = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode())
        {
            nodes.push(node);
        }
        for (const node of nodes)
        {
            const parent = node.parentElement;
            if (win.__stretched.has(node) || !parent || parent.closest('script, style, noscript, textarea, title'))
            {
                continue;
            }
            const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(node.nodeValue);
            const letters = core.match(/\p{L}/gu);
            const extra = Math.round(core.length * (factor - 1));
            const hidden = !parent.getClientRects().length || win.getComputedStyle(parent).visibility === 'hidden';
            if (!letters || extra < 1 || hidden)
            {
                continue;
            }
            const words = core.split(/\s+/).length;
            const step = words > 1 ? Math.max(2, Math.round(letters.length / words)) + 1 : 0;
            let filler = '';
            let next = 0;
            for (let i = 0; i < extra; i++)
            {
                filler += step && i % step === 0 ? ' ' : letters[next++ % letters.length];
            }
            node.nodeValue = lead + core + filler.replace(/\s$/, letters[0]) + trail;
            win.__stretched.add(node);
        }
    }
    await new Promise((resolve) => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)));
    return true;
})`;

function colourThemes(project)
{
    const { projectDir, manifest, canvasRoot } = project;
    const dsDir = path.join(canvasRoot, 'ds');
    const candidates = [
        ...Object.values(manifest.kits ?? {}).map((kit) => kit?.tokens?.json && path.join(canvasRoot, kit.tokens.json)),
        path.join(projectDir, '.design', 'system', 'project', 'tokens.json'),
        ...(fs.existsSync(dsDir) ? fs.readdirSync(dsDir).map((name) => path.join(dsDir, name, 'tokens.json')) : []),
    ];
    const file = candidates.find((candidate) => candidate && fs.existsSync(candidate));
    if (!file)
    {
        return [];
    }
    try
    {
        return (JSON.parse(fs.readFileSync(file, 'utf8')).color?.themes ?? []).map((theme) => theme.id).filter(Boolean);
    }
    catch
    {
        return [];
    }
}

function newStep(id, title)
{
    return { id, title, status: 'pass', checks: {}, warnings: [], notes: [], shots: [] };
}

function loadProject(dir)
{
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory())
    {
        return { ok: false, error: `${dir} is not a project folder (several --only names go in one value, with commas)` };
    }
    const found = findManifest(dir);
    if (!found)
    {
        return { ok: false, error: `no .design/manifest.json in or above ${dir}` };
    }
    const manifest = JSON.parse(fs.readFileSync(found.file, 'utf8'));
    const canvasRoot = path.resolve(found.projectDir, manifest.root ?? '.design/canvas', 'project');
    const indexFile = path.join(canvasRoot, 'canvas.json');
    if (!fs.existsSync(indexFile))
    {
        return { ok: false, error: `no canvas.json in ${canvasRoot}` };
    }
    const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
    return { ok: true, projectDir: found.projectDir, manifest, canvasRoot, index };
}

function judge(rec, m, board, size, fill, stretched, file = '')
{
    const frameW = clampFrame(board.w);
    const frameH = clampFrame(board.h);
    rec.checks.rendered = m.found;
    rec.checks.rightSize = !size.own || fill || (Math.abs(m.width - frameW) <= 1 && Math.abs(m.height - frameH) <= 1);
    rec.checks.noHorizontalScroll = m.scrollWidth <= m.width + 1;
    rec.checks.noRawHoles = m.rawHoles.length === 0;
    rec.checks.imagesLoad = m.brokenImages.length === 0;
    rec.checks.fontsLoad = m.fontErrors.length === 0;
    rec.checks.noClippedText = m.clipped.length === 0;
    rec.checks.nothingPastTheEdge = m.wide.length === 0;
    if (frameW !== board.w || frameH !== board.h)
    {
        rec.warnings.push(`canvas.json sets ${board.w}x${board.h}; the canvas clamps frames to ${FRAME_MIN_PX}-${FRAME_MAX_PX} and shows ${frameW}x${frameH}`);
    }
    const shownHeight = (size.split?.offset ?? 0) + frameH;
    if (stretched)
    {
        if (size.own && !(size.split && !size.split.last) && m.contentHeight > shownHeight + 1)
        {
            rec.warnings.push(`stretched text makes the content ${m.contentHeight}px tall; the frame shows ${shownHeight}px`);
        }
    }
    else if (size.own && /--modal-/.test(file))
    {
        rec.notes.push('modal frame: shows the viewport, the page below the fold is not judged');
    }
    else if (size.own && size.split && !size.split.last)
    {
        rec.checks.frameShowsAllContent = true;
        rec.notes.push(`continues in ${size.split.next}`);
    }
    else if (size.own && size.split)
    {
        rec.checks.frameShowsAllContent = m.contentHeight <= shownHeight + 1;
        if (!rec.checks.frameShowsAllContent)
        {
            rec.notes.push(`content is ${m.contentHeight}px tall; this last part shows up to ${shownHeight}px: raise h to ${m.contentHeight - size.split.offset}`);
            rec.fitHeight = m.contentHeight - size.split.offset;
        }
    }
    else if (size.own)
    {
        rec.checks.frameShowsAllContent = m.contentHeight <= frameH + 1;
        if (!rec.checks.frameShowsAllContent)
        {
            rec.notes.push(`content is ${m.contentHeight}px tall, frame h is ${frameH}: raise h to ${m.contentHeight}`);
            rec.fitHeight = m.contentHeight;
        }
        else if (m.contentBottom > 0 && frameH - m.contentBottom > TALL_FRAME_SLACK_PX)
        {
            rec.warnings.push(`frame h ${frameH} leaves ${frameH - m.contentBottom}px of empty ground below the content (${m.contentBottom}): lower h to ${m.contentBottom}`);
            rec.fitHeight = Math.max(FRAME_MIN_PX, m.contentBottom);
        }
    }
    const lists = {
        rawHoles: m.rawHoles,
        brokenImages: m.brokenImages,
        fontErrors: m.fontErrors,
        clipped: m.clipped,
        wide: m.wide,
    };
    for (const [key, list] of Object.entries(lists))
    {
        if (list.length)
        {
            rec.notes.push(`${key}: ${list.join('; ')}`);
        }
    }
    if (m.lowContrast.length)
    {
        rec.warnings.push('low contrast: ' + m.lowContrast.join('; '));
    }
    if (m.smallTargets.length)
    {
        rec.warnings.push('tap targets under 44px: ' + m.smallTargets.join('; '));
    }
    rec.measured = {
        width: m.width,
        height: m.height,
        contentHeight: m.contentHeight,
        contentBottom: m.contentBottom,
        scrollWidth: m.scrollWidth,
    };
}

const BOARD_URL = (origin, file, width, height) =>
    `${origin}/__board?file=${encodeURIComponent(file)}&w=${width}&h=${height}`;

const SET_FRAME_HEIGHT = (height) => `(() =>
{
    document.getElementById('board').style.height = '${height}px';
    return true;
})()`;

async function boardStep(ctx, id, file, board, size, title)
{
    const { page, origin, manifest, outDir, takeShots, dataTheme, stretch } = ctx;
    const prepare = dataTheme || stretch ? `${PREPARE}(${JSON.stringify(dataTheme)}, ${stretch ?? 0})` : null;
    const rec = newStep(id, `${file} @${size.width}${size.own ? '' : ' (breakpoint)'}`);
    const fill = board.expand === 'fill';
    const mobile = fill && size.width <= MOBILE_MAX_WIDTH;
    const isScreen = !path.basename(file).startsWith('ui-');
    const checkTargets = isScreen && (mobile || (manifest.platform === 'phone' && size.width <= MOBILE_MAX_WIDTH));
    const width = fill ? size.width : clampFrame(size.width);
    const firstHeight = fill ? DEFAULT_HEIGHT : clampFrame(size.height);
    page.problems.length = 0;
    await setViewport(page, { width, height: firstHeight, mobile, scale: RENDER_SCALE });
    await navigate(page, BOARD_URL(origin, file, width, firstHeight));
    let m = await waitForBoard(page, title, checkTargets, BOARD_LOAD_MS);
    if (!m)
    {
        throw new Error('artboard did not render' + (title ? ` (title "${title}")` : ''));
    }
    if (prepare)
    {
        await evaluate(page, prepare);
        m = await waitForBoard(page, title, checkTargets, BOARD_LOAD_MS) ?? m;
    }
    if (fill)
    {
        const height = size.own
            ? clampFrame(size.height)
            : Math.min(Math.max(m.contentHeight, DEFAULT_HEIGHT), MAX_SHOT_HEIGHT);
        await setViewport(page, { width, height, mobile, scale: RENDER_SCALE });
        await evaluate(page, SET_FRAME_HEIGHT(height));
        if (prepare)
        {
            await evaluate(page, prepare);
        }
        m = await waitForBoard(page, title, checkTargets, BOARD_LOAD_MS) ?? m;
    }
    if (m.brokenImages.length)
    {
        await sleep(IMAGE_RETRY_MS);
        m = await waitForBoard(page, title, checkTargets, BOARD_LOAD_MS) ?? m;
    }
    judge(rec, m, board, size, fill, Boolean(stretch), file);
    const problems = [...new Set(page.problems)];
    rec.checks.noScriptErrors = problems.length === 0;
    if (problems.length)
    {
        rec.notes.push('script errors: ' + problems.slice(0, 4).join('; '));
    }
    if (!takeShots)
    {
        return rec;
    }
    const shot = `${id}-${playId(file)}-${size.width}.png`;
    await screenshot(page, path.join(outDir, shot), {
        x: m.rect.x,
        y: m.rect.y,
        width: m.rect.width,
        height: Math.min(m.rect.height, MAX_SHOT_HEIGHT),
    });
    rec.shots.push(shot);
    return rec;
}

const COMPARE = String.raw`(async (left, right, threshold) =>
{
    const load = (src) => new Promise((resolve, reject) =>
    {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('image did not load'));
        img.src = src;
    });
    const [a, b] = await Promise.all([load(left), load(right)]);
    const width = Math.max(a.width, b.width);
    const height = Math.max(a.height, b.height);
    const pixels = (img) =>
    {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ff00ff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, width, height).data;
    };
    const pa = pixels(a);
    const pb = pixels(b);
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const octx = out.getContext('2d');
    const diff = octx.createImageData(width, height);
    const near = (p, q, x, y) =>
    {
        const i = (y * width + x) * 4;
        for (let dy = -1; dy <= 1; dy++)
        {
            for (let dx = -1; dx <= 1; dx++)
            {
                const nx = x + dx;
                const ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= width || ny >= height)
                {
                    continue;
                }
                const j = (ny * width + nx) * 4;
                if (Math.max(Math.abs(p[i] - q[j]), Math.abs(p[i + 1] - q[j + 1]), Math.abs(p[i + 2] - q[j + 2])) <= threshold)
                {
                    return true;
                }
            }
        }
        return false;
    };
    let changed = 0;
    let top = -1;
    for (let y = 0; y < height; y++)
    {
        for (let x = 0; x < width; x++)
        {
            const i = (y * width + x) * 4;
            const grey = (pb[i] + pb[i + 1] + pb[i + 2]) / 3;
            if (!near(pa, pb, x, y) || !near(pb, pa, x, y))
            {
                changed += 1;
                if (top < 0)
                {
                    top = y;
                }
                diff.data.set([255, 0, 0, 255], i);
            }
            else
            {
                const v = 255 - (255 - grey) * 0.25;
                diff.data.set([v, v, v, 255], i);
            }
        }
    }
    octx.putImageData(diff, 0, 0);
    return {
        left: a.width + 'x' + a.height,
        right: b.width + 'x' + b.height,
        ratio: changed / (width * height),
        changed,
        firstRow: top,
        diff: out.toDataURL('image/png'),
    };
})`;

const shotKey = (name) => name.replace(/^\d+-/, '');

async function compareShots(page, meta, outDir, againstDir)
{
    const theirs = new Map(fs.readdirSync(againstDir)
        .filter((name) => name.endsWith('.png') && !name.startsWith('diff-'))
        .map((name) => [shotKey(name), name]));
    const dataUrl = (file) => 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
    for (const step of meta.steps)
    {
        for (const shot of [...step.shots])
        {
            const other = theirs.get(shotKey(shot));
            if (!other)
            {
                step.warnings.push(`no ${shotKey(shot)} in ${againstDir} to compare with`);
                continue;
            }
            const result = await evaluate(page, `${COMPARE}(${JSON.stringify(dataUrl(path.join(againstDir, other)))}, `
                + `${JSON.stringify(dataUrl(path.join(outDir, shot)))}, ${DIFF_CHANNEL_THRESHOLD})`);
            const name = 'diff-' + shot;
            fs.writeFileSync(path.join(outDir, name), Buffer.from(result.diff.split(',')[1], 'base64'));
            step.compare = {
                against: other,
                ratio: Number(result.ratio.toFixed(5)),
                sizes: [result.left, result.right],
            };
            step.checks.matchesCompared = result.left === result.right
                && (result.ratio <= DIFF_FAIL_RATIO || result.changed < DIFF_MIN_PIXELS);
            if (!step.checks.matchesCompared)
            {
                step.notes.push(`differs from ${other}: ${(result.ratio * 100).toFixed(2)}% of pixels`
                    + (result.left !== result.right ? `, size ${result.left} vs ${result.right}` : '')
                    + (result.firstRow >= 0 ? `, first change at y ${result.firstRow}` : ''));
            }
            else if (result.ratio > 0)
            {
                step.warnings.push(`${(result.ratio * 100).toFixed(3)}% of pixels differ from ${other} (antialiasing level)`);
            }
            step.shots.push(name);
            if (!step.checks.matchesCompared)
            {
                step.status = 'fail';
            }
        }
    }
}

function writeReport(meta, outDir)
{
    const failed = meta.steps.filter((s) => s.status === 'fail');
    meta.summary = {
        steps: meta.steps.length,
        passed: meta.steps.length - failed.length,
        failed: failed.length,
        warnings: meta.steps.reduce((n, s) => n + s.warnings.length, 0),
    };
    const row = (s) => [
        `${s.id} ${s.title}`,
        s.status + (s.error ? `: ${s.error}` : ''),
        Object.entries(s.checks).filter(([, v]) => v === false).map(([k]) => `FAIL ${k}`).join(', ') || 'ok',
        [...s.notes, ...s.warnings.map((w) => 'warn: ' + w)].join('<br>').replace(/\|/g, '/'),
        s.shots.join(', '),
    ].join(' | ');
    fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 2));
    fs.writeFileSync(path.join(outDir, 'report.md'), [
        `# ${meta.theme} (${meta.date})`,
        '',
        `${meta.summary.passed}/${meta.summary.steps} steps passed, ${meta.summary.warnings} warnings. `
            + `Rendered locally from ${meta.source}.${meta.against ? ` Compared with ${meta.against}.` : ''}`
            + (meta.dataTheme ? ` Theme: data-theme="${meta.dataTheme}".` : '')
            + (meta.stretch ? ` Text stretched to ${meta.stretch}x its length.` : ''),
        meta.error ? `\nStopped: ${meta.error}\n` : '',
        '| Step | Result | Checks | Notes | Evidence |',
        '|---|---|---|---|---|',
        ...meta.steps.map((s) => `| ${row(s)} |`),
        '',
    ].join('\n'));
    return failed.length;
}

async function checkProject(page, project, options)
{
    const { projectDir, manifest, canvasRoot, index } = project;
    const dayDir = path.join(projectDir, '.design', 'checks', options.date, options.theme);
    const outDir = options.only ? path.join(dayDir, 'only') : dayDir;
    fs.mkdirSync(outDir, { recursive: true });
    for (const name of fs.readdirSync(outDir).filter((n) => /\.png$|^meta\.json$|^report\.md$/.test(n)))
    {
        fs.rmSync(path.join(outDir, name));
    }
    const themes = colourThemes(project);
    const dataTheme = themes.indexOf(options.theme) > 0 ? options.theme : null;
    if (options.themeGiven && !themes.includes(options.theme))
    {
        console.log(`theme "${options.theme}" is not a colour theme in tokens.json (${themes.join(', ') || 'none found'}): `
            + 'used only as the evidence folder name');
    }
    const meta = {
        theme: options.theme,
        dataTheme,
        stretch: options.stretch,
        date: options.date,
        canvas: manifest.canvas?.url ?? null,
        source: path.relative(projectDir, canvasRoot),
        renderer: 'local',
        startedAt: new Date().toISOString(),
        steps: [],
    };
    const record = (rec) =>
    {
        if (Object.values(rec.checks).some((v) => v === false))
        {
            rec.status = 'fail';
        }
        meta.steps.push(rec);
        const failed = Object.entries(rec.checks).filter(([, v]) => v === false).map(([k]) => ` [x ${k}]`).join('');
        const count = rec.warnings.length;
        const warned = count ? ` (${count} warning${count > 1 ? 's' : ''})` : '';
        console.log(`${rec.status.toUpperCase().padEnd(4)} ${rec.id} ${rec.title}${rec.error ? ' :: ' + rec.error : ''}${failed}${warned}`);
    };
    const boards = boardsToCheck(manifest, index, options.only, canvasRoot);
    if (options.only && !boards.length)
    {
        meta.error = `--only ${options.only.join(',')} matched no board in canvas.json`;
        console.error('FAIL ' + meta.error);
        writeReport(meta, outDir);
        return false;
    }
    const fixes = [];
    const server = await startServer(canvasRoot, blobMap(projectDir, manifest));
    try
    {
        const ctx = {
            page,
            origin: server.origin,
            manifest,
            outDir,
            takeShots: options.takeShots,
            dataTheme,
            stretch: options.stretch,
        };
        let n = 0;
        for (const { file, board, sizes } of boards)
        {
            const title = readTitle(path.join(canvasRoot, file));
            for (const size of sizes)
            {
                n += 1;
                let rec;
                try
                {
                    rec = await boardStep(ctx, pad(n), file, board, size, title);
                }
                catch (e)
                {
                    rec = newStep(pad(n), `${file} @${size.width}`);
                    rec.status = 'fail';
                    rec.error = String(e?.message ?? e).slice(0, 300);
                    if (/did not answer|timed out/i.test(rec.error))
                    {
                        await closePage(ctx.page).catch(() =>
                        {});
                        ctx.page = await openPage(ctx.page.browser, {
                            width: BREAKPOINT_WIDTHS.desktop,
                            height: DEFAULT_HEIGHT,
                            scale: RENDER_SCALE,
                        });
                    }
                }
                record(rec);
                if (options.fixHeights && rec.fitHeight)
                {
                    fixes.push([file, Math.min(FRAME_MAX_PX, Math.ceil(rec.fitHeight))]);
                }
            }
        }
        if (options.against && options.takeShots)
        {
            meta.against = options.against;
            await compareShots(ctx.page, meta, outDir, path.resolve(options.against));
        }
    }
    catch (e)
    {
        meta.error = String(e?.message ?? e);
        console.error('FAIL ' + meta.error);
    }
    finally
    {
        await server.close();
    }
    const failed = writeReport(meta, outDir);
    console.log(`${meta.summary.passed}/${meta.summary.steps} passed, ${meta.summary.warnings} warnings -> ${outDir}`);
    if (fixes.length)
    {
        applyHeights(canvasRoot, index, fixes);
    }
    return !meta.error && failed === 0;
}

function applyHeights(canvasRoot, index, fixes)
{
    for (const [file, h] of fixes)
    {
        const was = index.boards[file].h;
        index.boards[file].h = h;
        console.log(`fixed height: ${file} h ${was} -> ${h}`);
    }
    fs.writeFileSync(path.join(canvasRoot, 'canvas.json'), JSON.stringify(index, null, 2) + '\n');
    console.log('canvas.json heights updated (cut-off frames raised, frames with empty ground lowered): rerun kit-layout.mjs, then publish canvas.json');
}

function printHashes(project)
{
    const files = listLocalFiles(project.canvasRoot);
    for (const name of Object.keys(files).sort())
    {
        console.log(`${files[name].slice(0, 8)} ${name}`);
    }
}

function projectArgs()
{
    return positionals.length ? positionals : [process.cwd()];
}

async function main()
{
    const projects = projectArgs().map(loadProject);
    const bad = projects.find((p) => !p.ok);
    if (bad)
    {
        console.error(bad.error);
        process.exit(2);
    }
    if (opts.hashes)
    {
        for (const project of projects)
        {
            printHashes(project);
        }
        process.exit(0);
    }
    const options = {
        only: opts.only ? opts.only.split(',') : null,
        theme: opts.theme ?? (stretchFactor ? 'stretch' : 'render'),
        themeGiven: opts.theme !== undefined,
        stretch: stretchFactor,
        date: opts.date ?? today(),
        takeShots: !opts['no-shots'],
        fixHeights: opts['fix-heights'],
        against: opts.compare ?? null,
    };
    const browser = await launchChrome({ headless: true });
    const page = await openPage(browser, {
        width: BREAKPOINT_WIDTHS.desktop,
        height: DEFAULT_HEIGHT,
        scale: RENDER_SCALE,
    });
    let allPassed = true;
    try
    {
        for (const project of projects)
        {
            if (projects.length > 1)
            {
                console.log(`\n== ${project.manifest.canvas?.title ?? project.projectDir}`);
            }
            allPassed = await checkProject(page, project, options) && allPassed;
        }
    }
    finally
    {
        await closePage(page);
        await browser.close();
    }
    process.exit(allPassed ? 0 : 1);
}

main();
