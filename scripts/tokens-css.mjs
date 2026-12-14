#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

const [, , src, out] = process.argv;
if (!src)
{
    console.error('usage: tokens-css.mjs <tokens.json> [tokens.css]');
    process.exit(1);
}

const t = JSON.parse(readFileSync(src, 'utf8'));
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const cssName = (n) => n.replace(/\./g, '-');
const ref = (v) => String(v).replace(/\{([^}]+)\}/g, (_, n) => `var(--${cssName(n)})`);
const px = (v) => (typeof v === 'number' ? `${v}px` : String(v));

const themes = t.color?.themes?.map((x) => x.id) ?? ['light'];
const first = themes[0];
const themed = Object.fromEntries(themes.map((id) => [id, []]));
const root = [];
const problems = [];
const seen = new Set();

const take = (name) =>
{
    if (!NAME.test(name))
    {
        problems.push(`bad token name: ${name}`);
    }
    if (seen.has(name))
    {
        problems.push(`duplicate token name: ${name}`);
    }
    seen.add(name);
};

for (const c of t.color?.tokens ?? [])
{
    take(c.name);
    const values = typeof c.value === 'string' ? { [first]: c.value } : c.value ?? {};
    const base = values[first] ?? Object.values(values)[0];
    if (base == null)
    {
        problems.push(`color without value: ${c.name}`);
        continue;
    }
    root.push(`  --${cssName(c.name)}: ${ref(base)};`);
    for (const th of themes.slice(1))
    {
        if (values[th] != null && values[th] !== base)
        {
            themed[th].push(`  --${cssName(c.name)}: ${ref(values[th])};`);
        }
    }
}

for (const [key, stack] of Object.entries(t.type?.families ?? {}))
{
    root.push(`  --font-${cssName(key)}: ${stack};`);
}

const skip = new Set(['name', 'version', 'meta', 'color', 'type']);
for (const [family, block] of Object.entries(t))
{
    if (skip.has(family) || !Array.isArray(block?.tokens))
    {
        continue;
    }
    for (const tok of block.tokens)
    {
        take(tok.name);
        const values = tok.value !== null && typeof tok.value === 'object' ? tok.value : { [first]: tok.value };
        const base = values[first] ?? Object.values(values)[0];
        root.push(`  --${cssName(tok.name)}: ${ref(px(base))};`);
        for (const th of themes.slice(1))
        {
            if (values[th] != null && values[th] !== base)
            {
                themed[th].push(`  --${cssName(tok.name)}: ${ref(px(values[th]))};`);
            }
        }
    }
}

const classes = [];
for (const g of t.type?.groups ?? [])
{
    for (const s of g.styles ?? [])
    {
        const fam = s.family ?? g.family;
        const n = cssName(s.name).replace(/^t-/, '');
        root.push(`  --t-${n}-size: ${px(s.fontSize)};`);
        const decl = [
            fam ? `font-family: var(--font-${cssName(fam)})` : null,
            s.fontSize != null ? `font-size: var(--t-${n}-size)` : null,
            s.lineHeight != null ? `line-height: ${s.lineHeight}` : null,
            s.fontWeight != null ? `font-weight: ${s.fontWeight}` : null,
            s.letterSpacing != null ? `letter-spacing: ${s.letterSpacing}` : null,
        ].filter(Boolean);
        classes.push(`.t-${n} { ${decl.join('; ')}; }`);
    }
}

const faces = (t.type?.fonts ?? [])
    .filter((f) => f.file || f.url)
    .map((f) => `@font-face { font-family: "${f.family}"; src: url("${f.url ?? f.file}"); font-weight: ${f.weight ?? '400'}; font-style: ${f.style ?? 'normal'}; font-display: swap; }`);

const blocks = [`/* ${t.name ?? 'Tokens'} — generated from tokens.json */`, ...faces, `:root, [data-theme="${first}"], .theme-${first} {\n${root.join('\n')}\n}`];
for (const th of themes.slice(1))
{
    if (themed[th].length)
    {
        blocks.push(`[data-theme="${th}"], .theme-${th} {\n${themed[th].join('\n')}\n}`);
    }
}
blocks.push(...classes);
for (const [id, r] of Object.entries(t.meta?.responsive ?? {}))
{
    if (!r?.maxWidth)
    {
        problems.push(`meta.responsive.${id} needs maxWidth`);
        continue;
    }
    const vars = [];
    const rules = [];
    for (const [name, st] of Object.entries(r.styles ?? {}))
    {
        const n = cssName(name).replace(/^t-/, '');
        if (st.fontSize != null)
        {
            vars.push(`  --t-${n}-size: ${px(st.fontSize)};`);
        }
        const decl = [
            st.lineHeight != null ? `line-height: ${st.lineHeight}` : null,
            st.letterSpacing != null ? `letter-spacing: ${st.letterSpacing}` : null,
            st.fontWeight != null ? `font-weight: ${st.fontWeight}` : null,
        ].filter(Boolean);
        if (decl.length)
        {
            rules.push(`  .t-${n} { ${decl.join('; ')}; }`);
        }
    }
    for (const [name, v] of Object.entries(r.tokens ?? {}))
    {
        vars.push(`  --${cssName(name)}: ${ref(px(v))};`);
    }
    const inner = [vars.length ? `  :root {\n${vars.map((v) => '  ' + v).join('\n')}\n  }` : null, ...rules].filter(Boolean);
    if (inner.length)
    {
        blocks.push(`@media (max-width: ${px(r.maxWidth)}) {\n${inner.join('\n')}\n}`);
    }
}
const css = blocks.join('\n') + '\n';

if (problems.length)
{
    console.error(problems.join('\n'));
}
if (out)
{
    writeFileSync(out, css);
}
else
{
    process.stdout.write(css);
}
process.exit(problems.length ? 2 : 0);
