#!/usr/bin/env node
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative, sep, basename, extname } from 'node:path';
import { parseArgs } from 'node:util';

const usage = `usage: kit-usage.mjs <project> [--json]

Reports what the kit defines but the screens never use: kit components no screen imports (directly or through a kit
component a screen imports; category frames, breakpoint and demo wrappers and brainstorm files do not count), tokens
from tokens.json whose --variable no canvas file uses (kit.css counts, tokens.css does not), and text styles (t-*) no
file uses. A report, not a gate: exits 0, or 2 without a manifest.

  --json   print JSON
  --help   this text`;
const readArgs = () =>
{
    try
    {
        return parseArgs({ allowPositionals: true, options: { json: { type: 'boolean' }, help: { type: 'boolean' } } });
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

const TEXT_EXTENSIONS = new Set(['.html', '.css', '.js', '.mjs']);
const IMPORT_TAG = /<dc-import\b[^>]*>/gi;
const CATEGORY_FRAME = /^ui-(?:[a-z0-9-]+-)?cat-[a-z0-9-]+$/;
const SKIP_FAMILIES = new Set(['name', 'version', 'meta', 'color', 'type']);

const findManifest = (start) =>
{
    for (let dir = resolve(start); ; dir = dirname(dir))
    {
        if (existsSync(join(dir, '.design', 'manifest.json')))
        {
            return { projectDir: dir, file: join(dir, '.design', 'manifest.json') };
        }
        if (dirname(dir) === dir)
        {
            return null;
        }
    }
};

const walk = (dir) => readdirSync(dir).flatMap((name) =>
{
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
});

const listOf = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v) : []);
const cssName = (n) => String(n).replace(/\./g, '-');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const identifier = (name) => new RegExp(`(?<![A-Za-z0-9_-])${escapeRe(name)}(?![A-Za-z0-9_-])`);

const found = findManifest(positionals[0] ?? process.cwd());
if (!found)
{
    console.error(`no .design/manifest.json in or above ${resolve(positionals[0] ?? process.cwd())}`);
    process.exit(2);
}
let manifest;
try
{
    manifest = JSON.parse(readFileSync(found.file, 'utf8'));
}
catch (error)
{
    console.error(`${found.file} is not valid JSON: ${error.message}`);
    process.exit(2);
}
const canvasRoot = resolve(found.projectDir, manifest.root ?? '.design/canvas', 'project');
const files = existsSync(canvasRoot) ? walk(canvasRoot) : [];
const relOf = (file) => relative(canvasRoot, file).split(sep).join('/');

const kits = manifest.kits ?? {};
const prefixes = [...new Set(['ui-', ...Object.values(kits).map((k) => k?.prefix).filter(Boolean)])];
const categoryFrames = new Set(Object.values(kits)
    .flatMap((k) => k?.categories ?? [])
    .map((c) => String(c?.frame ?? '').replace(/\.dc\.html$/, ''))
    .filter(Boolean));
const componentFiles = new Set(Object.values(kits)
    .flatMap((k) => listOf(k?.components).filter((key) => key.includes('#')))
    .map((key) => key.split('#')[0]));
const isCategory = (stem) => !componentFiles.has(stem) && (categoryFrames.has(stem) || CATEGORY_FRAME.test(stem));
const isKitFile = (stem) => prefixes.some((p) => stem.startsWith(p));
const isWrapper = (stem) => stem.includes('.');

const boards = new Map();
for (const file of files.filter((f) => f.endsWith('.dc.html') && !relOf(f).includes('/')))
{
    const stem = basename(file).replace(/\.dc\.html$/, '');
    const refs = [];
    for (const [tag] of readFileSync(file, 'utf8').matchAll(IMPORT_TAG))
    {
        const name = /\sname="([^"{}]+)"/.exec(tag)?.[1].trim();
        const part = /\spart="([^"{}]+)"/.exec(tag)?.[1].trim();
        if (name)
        {
            refs.push(part ? `${name}#${part}` : name);
        }
    }
    boards.set(stem, new Set(refs));
}

const components = [];
const listed = new Set();
for (const [kitId, kit] of Object.entries(kits))
{
    for (const key of listOf(kit?.components))
    {
        components.push({ name: key, kit: kitId, stem: key.split('#')[0] });
        listed.add(key.split('#')[0]);
    }
}
for (const stem of boards.keys())
{
    if (isKitFile(stem) && !isWrapper(stem) && !stem.includes('--') && !isCategory(stem) && !listed.has(stem))
    {
        components.push({ name: stem, kit: null, stem });
    }
}

const counts = (stem) => !isCategory(stem) && !isWrapper(stem) && !stem.startsWith('bs-');
const screens = [...boards.keys()].filter((stem) => !isKitFile(stem) && counts(stem));
const usedRefs = new Set();
const followed = new Set();
const queue = screens.flatMap((stem) => [...boards.get(stem)]);
while (queue.length)
{
    const ref = queue.shift();
    const stem = ref.split('#')[0];
    if (usedRefs.has(ref) || !counts(stem))
    {
        continue;
    }
    usedRefs.add(ref);
    if (!followed.has(stem))
    {
        followed.add(stem);
        queue.push(...(boards.get(stem) ?? []));
    }
}
const isUsed = (c) => usedRefs.has(c.stem) || (c.name.includes('#') ? usedRefs.has(c.name) : followed.has(c.stem));
const importers = (c) => [...boards.entries()]
    .filter(([, refs]) => refs.has(c.name) || refs.has(c.stem) || (!c.name.includes('#') && [...refs].some((r) => r.startsWith(`${c.stem}#`))))
    .map(([from]) => `${from}.dc.html`);
const unusedComponents = components
    .filter((c) => !isUsed(c))
    .map((c) => ({ name: c.name, kit: c.kit, file: `${c.stem}.dc.html`, exists: boards.has(c.stem), importedBy: importers(c) }));

const tokenFiles = [];
for (const kit of Object.values(kits))
{
    if (kit?.tokens?.json && existsSync(join(canvasRoot, kit.tokens.json)))
    {
        tokenFiles.push(join(canvasRoot, kit.tokens.json));
    }
}
if (!tokenFiles.length && existsSync(join(found.projectDir, '.design', 'system', 'project', 'tokens.json')))
{
    tokenFiles.push(join(found.projectDir, '.design', 'system', 'project', 'tokens.json'));
}
if (!tokenFiles.length && existsSync(join(canvasRoot, 'ds')))
{
    for (const folder of readdirSync(join(canvasRoot, 'ds')))
    {
        if (existsSync(join(canvasRoot, 'ds', folder, 'tokens.json')))
        {
            tokenFiles.push(join(canvasRoot, 'ds', folder, 'tokens.json'));
        }
    }
}

const tokens = new Map();
const textStyles = new Map();
const tokenProblems = [];
const readTokens = (file) =>
{
    try
    {
        return JSON.parse(readFileSync(file, 'utf8'));
    }
    catch (error)
    {
        tokenProblems.push(`${relative(found.projectDir, file)} is not valid JSON: ${error.message}`);
        return {};
    }
};
for (const file of [...new Set(tokenFiles)])
{
    const t = readTokens(file);
    const add = (family, tok) =>
    {
        if (!tok?.name || tokens.has(tok.name))
        {
            return;
        }
        const values = tok.value !== null && typeof tok.value === 'object' ? Object.values(tok.value) : [tok.value];
        const aliases = values.flatMap((v) => [...String(v ?? '').matchAll(/\{([^}]+)\}/g)].map((m) => m[1]));
        tokens.set(tok.name, { name: tok.name, family, variable: `--${cssName(tok.name)}`, aliases });
    };
    for (const tok of t.color?.tokens ?? [])
    {
        add('color', tok);
    }
    for (const [family, block] of Object.entries(t))
    {
        if (!SKIP_FAMILIES.has(family) && Array.isArray(block?.tokens))
        {
            for (const tok of block.tokens)
            {
                add(family, tok);
            }
        }
    }
    for (const style of (t.type?.groups ?? []).flatMap((g) => g?.styles ?? []))
    {
        const bare = cssName(style?.name ?? '').replace(/^t-/, '');
        if (bare && !textStyles.has(bare))
        {
            textStyles.set(bare, { name: `t-${bare}`, className: `t-${bare}`, sizeVariable: `--t-${bare}-size` });
        }
    }
}

const corpus = files
    .filter((f) => TEXT_EXTENSIONS.has(extname(f).toLowerCase()) && basename(f) !== 'tokens.css')
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n');
const usedTokens = new Set();
const markToken = (name) =>
{
    if (usedTokens.has(name) || !tokens.has(name))
    {
        return;
    }
    usedTokens.add(name);
    tokens.get(name).aliases.forEach(markToken);
};
for (const tok of tokens.values())
{
    if (identifier(tok.variable).test(corpus))
    {
        markToken(tok.name);
    }
}
const unusedTokens = [...tokens.values()]
    .filter((tok) => !usedTokens.has(tok.name))
    .map(({ name, family, variable }) => ({ name, family, variable }));
const unusedStyles = [...textStyles.values()]
    .filter((s) => !identifier(s.className).test(corpus) && !identifier(s.sizeVariable).test(corpus))
    .map((s) => s.name);

const report = {
    project: found.projectDir,
    canvas: relative(found.projectDir, canvasRoot),
    screens: screens.length,
    components: { total: components.length, unused: unusedComponents },
    tokens: {
        files: [...new Set(tokenFiles)].map((f) => relative(found.projectDir, f)),
        problems: tokenProblems,
        total: tokens.size,
        unused: unusedTokens,
    },
    textStyles: { total: textStyles.size, unused: unusedStyles },
};

if (opts.json)
{
    console.log(JSON.stringify(report, null, 2));
    process.exit(0);
}

const lines = [`Kit usage: ${manifest.canvas?.title ?? basename(found.projectDir)} (${screens.length} screens)`];
lines.push(`Components: ${unusedComponents.length} of ${components.length} not used by any screen`);
for (const c of unusedComponents)
{
    const where = !c.exists
        ? 'no file on the canvas'
        : c.importedBy.length ? `imported only by ${c.importedBy.join(', ')}` : 'imported nowhere';
    lines.push(`  ${c.name}${c.kit ? ` (${c.kit})` : ' (not in the manifest)'}: ${where}`);
}
lines.push(...tokenProblems.map((problem) => `Tokens: ${problem}`));
if (!tokenFiles.length)
{
    lines.push('Tokens: no tokens.json found');
}
else
{
    lines.push(`Tokens: ${unusedTokens.length} of ${tokens.size} not used by any file`);
    const families = [...new Set(unusedTokens.map((tok) => tok.family))];
    for (const family of families)
    {
        lines.push(`  ${family}: ${unusedTokens.filter((tok) => tok.family === family).map((tok) => tok.name).join(', ')}`);
    }
    lines.push(`Text styles: ${unusedStyles.length} of ${textStyles.size} not used by any file`);
    if (unusedStyles.length)
    {
        lines.push(`  ${unusedStyles.join(', ')}`);
    }
}
console.log(lines.join('\n'));
process.exit(0);
