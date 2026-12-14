#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const usage = `usage: kit-layout.mjs <project> [--dry]

Places kit frames (label, demo row, category frame per category, each kit on its page), screens with their state
and breakpoint frames, and brainstorm rounds in .design/canvas/project/canvas.json, from .design/manifest.json.
Adds frames for kit files that exist locally but are missing from canvas.json.

  --dry    print the moves without writing
  --help   this text`;
const readArgs = () =>
{
    try
    {
        return parseArgs({ allowPositionals: true, options: { dry: { type: 'boolean' }, help: { type: 'boolean' } } });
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
const dry = Boolean(opts.dry);
const project = resolve(positionals[0] ?? '.');
const manifestPath = join(project, '.design', 'manifest.json');
if (!existsSync(manifestPath))
{
    console.error(`no manifest at ${manifestPath}`);
    process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const canvasPath = join(project, manifest.root ?? '.design/canvas', 'project', 'canvas.json');
const canvas = JSON.parse(readFileSync(canvasPath, 'utf8'));
canvas.notes ??= {};
const moves = [];

const GAP_X = 80;
const GAP_ROW = 120;
const LABEL_TO_ROW = 300;
const BLOCK_GAP = 240;
const MIN_W = 1280;
const MAX_ROW = 1840;

const projectRoot = join(project, manifest.root ?? '.design/canvas', 'project');
const previewOf = (file) =>
{
    const text = readFileSync(join(projectRoot, file), 'utf8');
    const props = /data-props='([^']*)'/.exec(text);
    try
    {
        const preview = props ? JSON.parse(props[1].replace(/&#39;/g, "'").replace(/&amp;/g, '&')).$preview : null;
        return { w: Number(preview?.width) || 360, h: Number(preview?.height) || 240 };
    }
    catch
    {
        return { w: 360, h: 240 };
    }
};
canvas.boards ??= {};
canvas.order ??= Object.keys(canvas.boards);
for (const kit of Object.values(manifest.kits ?? {}))
{
    const files = [
        ...Object.entries(kit.components ?? {}).flatMap(([c, v]) => [`${c.split('#')[0]}.dc.html`, ...(v?.sizes ?? [])]),
        ...(kit.categories ?? []).map((c) => c.frame).filter(Boolean),
    ];
    for (const file of new Set(files))
    {
        if (canvas.boards[file] || !existsSync(join(projectRoot, file)))
        {
            continue;
        }
        const title = /<title>([^<]*)<\/title>/i.exec(readFileSync(join(projectRoot, file), 'utf8'))?.[1];
        canvas.boards[file] = {
            x: 0,
            y: 0,
            ...previewOf(file),
            ...(kit.page ? { page: kit.page } : {}),
            ...(title ? { title } : {}),
        };
        canvas.order.push(file);
        moves.push(`${file}: new frame ${canvas.boards[file].w}x${canvas.boards[file].h}`);
    }
}

const boardOf = (file) => canvas.boards[file];
const builtBoard = (file) => (file && existsSync(join(projectRoot, file)) ? canvas.boards[file] : undefined);
const move = (file, x, y) =>
{
    const b = boardOf(file);
    if (!b)
    {
        return;
    }
    if (b.x !== x || b.y !== y)
    {
        moves.push(`${file}: (${b.x},${b.y}) -> (${x},${y})`);
    }
    b.x = x;
    b.y = y;
};

const allKitFiles = new Set(Object.values(manifest.kits ?? {}).flatMap((k) => [
    ...Object.entries(k.components ?? {}).flatMap(([c, v]) => [`${c.split('#')[0]}.dc.html`, ...(v?.sizes ?? [])]),
    ...(k.categories ?? []).map((c) => c.frame).filter(Boolean),
]));

const planKit = (kitId, kit) =>
{
    const comps = Object.entries(kit.components ?? {});
    const perCategory = kit.storage === 'per-category';
    const frames = (kit.categories ?? []).map((c) => builtBoard(c.frame)).filter(Boolean);
    const width = Math.max(MIN_W, ...frames.map((b) => b.w));
    const rowMax = Math.max(width, MAX_ROW);
    const blocks = (kit.categories ?? []).map((cat) =>
    {
        const demos = [...new Set(comps
            .filter(([, c]) => c.category === cat.id)
            .flatMap(([k, c]) => [`${k.split('#')[0]}.dc.html`, ...(c.sizes ?? [])]))]
            .filter((f) => f !== cat.frame && boardOf(f) && !(perCategory && f === `${kit.prefix ?? 'ui-'}${cat.id}.dc.html`));
        return { cat, demos };
    });
    const layout = (startY) =>
    {
        const placed = [];
        let y = startY;
        for (const { cat, demos } of blocks)
        {
            const labelY = y;
            let rowY = y + LABEL_TO_ROW;
            let x = 0;
            let rowH = 0;
            for (const f of demos)
            {
                const b = boardOf(f);
                if (x > 0 && x + b.w > rowMax)
                {
                    rowY += rowH + GAP_ROW;
                    x = 0;
                    rowH = 0;
                }
                placed.push([f, x, rowY]);
                x += b.w + GAP_X;
                rowH = Math.max(rowH, b.h);
            }
            const frameY = demos.length ? rowY + rowH + GAP_ROW : y + LABEL_TO_ROW;
            const frame = builtBoard(cat.frame);
            if (!frame && !demos.length)
            {
                continue;
            }
            if (frame)
            {
                placed.push([cat.frame, 0, frameY]);
            }
            placed.push([{ label: cat }, 0, labelY]);
            y = frameY + (frame?.h ?? 0) + BLOCK_GAP;
        }
        return { placed, height: y - startY };
    };

    const kitFiles = new Set(blocks.flatMap((b) => [...b.demos, b.cat.frame]));
    const others = Object.entries(canvas.boards).filter(
        ([f, b]) => !kitFiles.has(f) && !allKitFiles.has(f) && (b.page ?? canvas.pages?.[0]?.id) === kit.page,
    );
    let startY = 0;
    if (others.length)
    {
        const { height } = layout(0);
        startY = Math.min(...others.map(([, b]) => b.y ?? 0)) - 400 - height;
    }
    const { placed } = layout(startY);
    for (const [what, x, y] of placed)
    {
        if (typeof what === 'string')
        {
            move(what, x, y);
            if (kit.page && canvas.boards[what].page !== kit.page)
            {
                moves.push(`${what}: page ${canvas.boards[what].page ?? '(first)'} -> ${kit.page}`);
                canvas.boards[what].page = kit.page;
            }
            continue;
        }
        const id = `kit-${kitId}-${what.label.id}`;
        const existing =
            canvas.notes[id] ??
      Object.values(canvas.notes).find((n) => n.kind === 'title1' && n.text === what.label.name && (n.page ?? kit.page) === kit.page);
        const note = existing ?? (canvas.notes[id] = { text: what.label.name, kind: 'title1' });
        if (note.x !== x || note.y !== y)
        {
            moves.push(`label "${what.label.name}": (${note.x},${note.y}) -> (${x},${y})`);
        }
        Object.assign(note, { x, y, maxW: width, page: kit.page });
    }
};

const isLive = (file) =>
{
    const path = join(projectRoot, file);
    if (!existsSync(path))
    {
        return false;
    }
    const text = readFileSync(path, 'utf8');
    return /\bon[A-Z][a-zA-Z]+="\{\{/.test(text) || /<a\b[^>]*\bhref="(?!#")[^"]+"/.test(text);
};
const markLive = (file) =>
{
    const b = boardOf(file);
    if (b && !b.is_interactive && isLive(file))
    {
        b.is_interactive = true;
        moves.push(`${file}: is_interactive (has links or handlers)`);
    }
};
const listOf = (v) => (Array.isArray(v) ? v : Object.keys(v ?? {}));
const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'flow';
const planScreens = () =>
{
    const screens = Object.entries(manifest.screens ?? {}).filter(([f]) => boardOf(f));
    const pages = [...new Set(screens.map(([, sc]) => sc.page ?? boardOf(screens[0][0]).page))];
    for (const page of pages)
    {
        const flows = new Map();
        for (const [file, sc] of screens.filter(([, x]) => (x.page ?? boardOf(screens[0][0]).page) === page))
        {
            const flow = sc.flow ?? 'Screens';
            if (!flows.has(flow))
            {
                flows.set(flow, []);
            }
            flows.get(flow).push([file, sc]);
        }
        let y = 0;
        for (const [flow, items] of flows)
        {
            let rowY = y + LABEL_TO_ROW;
            let widest = 0;
            for (const [file, sc] of items)
            {
                let x = 0;
                let rowH = 0;
                for (const f of [file, ...(sc.sizes ?? []), ...(sc.frames ?? [])].filter((f) => boardOf(f)))
                {
                    const b = boardOf(f);
                    move(f, x, rowY);
                    markLive(f);
                    if (page && !b.page)
                    {
                        b.page = page;
                    }
                    x += b.w + GAP_X;
                    rowH = Math.max(rowH, b.h);
                }
                widest = Math.max(widest, x - GAP_X);
                rowY += rowH + GAP_ROW;
                const modals = listOf(sc.modals).filter((f) => boardOf(f));
                if (modals.length)
                {
                    let mx = 0;
                    let modalH = 0;
                    for (const f of modals)
                    {
                        const b = boardOf(f);
                        move(f, mx, rowY);
                        if (page && !b.page)
                        {
                            b.page = page;
                        }
                        mx += b.w + GAP_X;
                        modalH = Math.max(modalH, b.h);
                    }
                    widest = Math.max(widest, mx - GAP_X);
                    rowY += modalH + GAP_ROW;
                }
            }
            const id = `flow-${slug(page ?? 'p')}-${slug(flow)}`;
            const note = canvas.notes[id] ?? (canvas.notes[id] = { text: flow, kind: 'title1' });
            if (note.x !== 0 || note.y !== y)
            {
                moves.push(`label "${flow}": (${note.x},${note.y}) -> (0,${y})`);
            }
            Object.assign(note, { x: 0, y, maxW: Math.max(MIN_W, widest), ...(page ? { page } : {}) });
            y = rowY - GAP_ROW + BLOCK_GAP;
        }
    }
};

const planBrainstorm = () =>
{
    const bs = manifest.brainstorm;
    if (!bs?.rounds?.length)
    {
        return;
    }
    const page = bs.page ?? 'brainstorm';
    canvas.pages ??= [];
    if (!canvas.pages.some((p) => p.id === page))
    {
        canvas.pages.push({ id: page, name: 'Brainstorm' });
        moves.push(`page "${page}" added`);
    }
    let y = 0;
    for (const round of bs.rounds)
    {
        const files = (round.files ?? []).filter((f) => boardOf(f));
        const cols = Math.max(1, round.cols ?? (files.length > 4 ? 3 : 2));
        let rowY = y + LABEL_TO_ROW;
        let x = 0;
        let rowH = 0;
        let widest = 0;
        files.forEach((f, i) =>
        {
            const b = boardOf(f);
            if (i > 0 && i % cols === 0)
            {
                rowY += rowH + GAP_ROW;
                x = 0;
                rowH = 0;
            }
            move(f, x, rowY);
            b.page = page;
            x += b.w + GAP_X;
            rowH = Math.max(rowH, b.h);
            widest = Math.max(widest, x - GAP_X);
        });
        const id = `bs-${slug(round.id ?? round.topic)}`;
        const text = round.topic ?? round.id;
        const note = canvas.notes[id] ?? (canvas.notes[id] = { text, kind: 'title1' });
        if (note.x !== 0 || note.y !== y)
        {
            moves.push(`label "${text}": (${note.x},${note.y}) -> (0,${y})`);
        }
        Object.assign(note, { text, x: 0, y, maxW: Math.max(MIN_W, widest), page });
        y = rowY + rowH + BLOCK_GAP;
    }
};

planScreens();
planBrainstorm();
for (const [id, kit] of Object.entries(manifest.kits ?? {}))
{
    planKit(id, kit);
}

const missing = Object.values(manifest.kits ?? {})
    .flatMap((k) => (k.categories ?? []).map((c) => c.frame))
    .filter((f) => f && !boardOf(f));
if (missing.length)
{
    console.error(`category frames with no file to place (write them first): ${missing.join(', ')}`);
}

console.log(moves.length ? moves.join('\n') : 'kit layout already up to date');
if (!dry && moves.length)
{
    writeFileSync(canvasPath, JSON.stringify(canvas, null, 2) + '\n');
}
