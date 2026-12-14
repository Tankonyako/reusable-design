#!/usr/bin/env node
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

const STDIN_WAIT_MS = 300;
const readStdin = async () =>
{
    if (process.stdin.isTTY)
    {
        return '';
    }
    let raw = '';
    const done = new Promise((resolveDone) =>
    {
        process.stdin.on('data', (chunk) =>
        {
            raw += chunk;
        });
        process.stdin.on('end', resolveDone);
        process.stdin.on('error', resolveDone);
    });
    await Promise.race([done, new Promise((r) => setTimeout(r, STDIN_WAIT_MS).unref())]);
    process.stdin.pause();
    return raw;
};
const raw = await readStdin();
let input = {};
try
{
    input = JSON.parse(raw);
}
catch
{}

let dir = resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
let manifestPath = null;
for (;;)
{
    const p = join(dir, '.design', 'manifest.json');
    if (existsSync(p))
    {
        manifestPath = p; break;
    }
    const up = dirname(dir);
    if (up === dir)
    {
        break;
    }
    dir = up;
}
if (!manifestPath)
{
    process.exit(0);
}

const emit = (lines) =>
{
    const out = { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: lines.join('\n') } };
    process.stdout.write(JSON.stringify(out));
    process.exit(0);
};
let m;
try
{
    m = JSON.parse(readFileSync(manifestPath, 'utf8'));
}
catch (error)
{
    emit([
        `This project has a reusable-design manifest at ${manifestPath}, but it does not parse: ${error.message}.`,
        'Fix the JSON (or restore it from the canvas and the local files) before any design work; '
            + 'the kit, tokens and screens are recorded there.',
    ]);
}
const list = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v) : []);
const names = (v, key) => (Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? x?.[key] ?? x?.id : x)) : list(v));
try
{
    const kits = Object.entries(m.kits ?? {}).map(([id, k]) =>
    {
        const comps = list(k.components);
        const parts = [
            `page ${k.page ?? '?'}`,
            `prefix ${k.prefix ?? 'ui-'}`,
            `storage ${k.storage ?? '?'}`,
            `categories ${names(k.categories, 'name').join('/') || '?'}`,
            `tokens ${k.tokens?.css ?? '?'}`,
        ];
        const styles = list(k.textStyles).join(', ') || '?';
        return `  kit "${id}" (${parts.join(', ')}): ${comps.length} components: ${comps.join(', ') || 'none yet'}; `
            + `text styles: ${styles}`;
    });
    const pages = (Array.isArray(m.pages) ? m.pages : []).map((p) => `${p.id}(${p.role ?? '?'}${p.kit ? `, kit ${p.kit}` : ''})`);
    const brainstorm = m.brainstorm && typeof m.brainstorm === 'object' ? m.brainstorm : {};
    const rounds = (Array.isArray(brainstorm.rounds) ? brainstorm.rounds : []).filter((r) => r && !r.picked);
    emit([
        `This project has a reusable-design setup: ${manifestPath}`,
        `Canvas: ${m.canvas?.title ?? '?'} ${m.canvas?.url ?? ''} (slug ${m.canvas?.slug ?? '?'}), local files in ${m.root ?? '?'}.`,
        `Scope ${m.scope ?? '?'}, kit scope ${m.kitScope ?? '?'}, kit placement ${m.kitPlacement ?? '?'}; `
            + `pages: ${pages.join(', ') || '?'}; platform ${m.platform ?? '?'}; `
            + `breakpoints ${list(m.breakpoints).join(', ') || 'not set'}.`,
        ...kits,
        ...rounds.map((r) => `Brainstorm round "${r.topic ?? r.id}" on page ${brainstorm.page ?? 'brainstorm'} is waiting `
            + `for the user's pick: ${list(r.files).join(', ')} (design-brainstorm skill, steps 7-8).`),
        'Before ANY design work on this canvas, invoke the reusable-design skill. First sync: the canvas may have changed '
            + 'since the local copy. Screens mount kit components with <dc-import>, colour with var(--token), text with '
            + 't-* classes; never redraw a kit component.',
    ]);
}
catch (error)
{
    emit([
        `This project has a reusable-design manifest at ${manifestPath}, but its shape is unexpected (${error.message}).`,
        'Read it directly before any design work, and invoke the reusable-design skill.',
    ]);
}
