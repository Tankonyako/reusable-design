#!/usr/bin/env node
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

let raw = '';
for await (const chunk of process.stdin)
{
    raw += chunk;
}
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

let m = {};
try
{
    m = JSON.parse(readFileSync(manifestPath, 'utf8'));
}
catch
{}
const kits = Object.entries(m.kits ?? {}).map(([id, k]) =>
{
    const comps = Object.keys(k.components ?? {});
    return `  kit "${id}" (page ${k.page ?? '?'}, storage ${k.storage ?? '?'}, categories ${(k.categories ?? []).map((c) => c.name).join('/') || '?'}, tokens ${k.tokens?.css ?? '?'}): ${comps.length} components: ${comps.join(', ') || 'none yet'}; text styles: ${(k.textStyles ?? []).join(', ') || '?'}`;
});
const lines = [
    `This project has a reusable-design setup: ${manifestPath}`,
    `Canvas: ${m.canvas?.title ?? '?'} ${m.canvas?.url ?? ''} (slug ${m.canvas?.slug ?? '?'}), local files in ${m.root ?? '?'}.`,
    `Scope ${m.scope ?? '?'}, kit scope ${m.kitScope ?? '?'}, kit placement ${m.kitPlacement ?? '?'}; pages: ${(m.pages ?? []).map((p) => `${p.id}(${p.role})`).join(', ') || '?'}; platform ${m.platform ?? '?'}; breakpoints ${(m.breakpoints ?? []).join(', ') || 'not set'}.`,
    ...kits,
    ...(m.brainstorm?.rounds ?? []).filter((r) => !r.picked).map((r) =>
        `Brainstorm round "${r.topic ?? r.id}" on page ${m.brainstorm.page ?? 'brainstorm'} is waiting for the user's pick: ${(r.files ?? []).join(', ')} (design-brainstorm skill, steps 7-8).`),
    'Before ANY design work on this canvas, invoke the reusable-design skill. Screens mount kit components with <dc-import>, colour with var(--token), text with t-* classes; never redraw a kit component.',
];
const out = { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: lines.join('\n') } };
process.stdout.write(JSON.stringify(out));
