#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve, dirname, isAbsolute, basename, extname } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const TIERS = {
    openai: {
        draft: { model: 'gpt-image-2.6-flare', quality: 'low' },
        standard: { model: 'gpt-image-2.6-flare', quality: 'medium' },
        high: { model: 'gpt-image-2.6-sunburst', quality: 'high' },
        max: { model: 'gpt-image-2.6-sunburst', quality: 'max' },
    },
    gemini: {
        draft: { model: 'gemini-3.1-flash-lite-image' },
        standard: { model: 'gemini-nano-banana-3', imageSize: '1K' },
        high: { model: 'gemini-nano-banana-3', imageSize: '2K' },
        max: { model: 'gemini-nano-banana-3', imageSize: '4K' },
    },
};
const POLISH_TIERS = new Set(['high', 'max']);
const DESIGN_CEILING_USD = 0.05;

const PRICES = {
    'gpt-image-2.6-flare': { textIn: 5, imageIn: 8, imageOut: 30, perImage: { low: 0.022, medium: 0.036, high: 0.044, xhigh: 0.08, max: 0.16 } },
    'gpt-image-2.6-sunburst': { textIn: 5, imageIn: 8, imageOut: 30, perImage: { low: 0.022, medium: 0.036, high: 0.044, xhigh: 0.08, max: 0.16 } },
    'gemini-3.1-flash-lite-image': { imageOut: 30, perImage: { '1K': 0.022, default: 0.022 } },
    'gemini-nano-banana-3': { imageOut: 30, perImage: { '1K': 0.0336, '2K': 0.0504, '4K': 0.113, '8K': 0.3402 } },
    'gemini-nano-banana-2.1': { imageOut: 30, perImage: { '1K': 0.0336, '2K': 0.0504, '4K': 0.113 } },
    'gemini-3.1-flash-image': { imageOut: 30, perImage: { '1K': 0.0336, '2K': 0.0504, '4K': 0.113 } },
    'gemini-3-pro-image': { textIn: 2, imageOut: 120, perImage: { '1K': 0.134, '2K': 0.134, '4K': 0.24 } },
    'bg:local': { perImage: { default: 0 } },
    'bg:photoroom': { perImage: { default: 0.02 } },
    'bg:fal': { perImage: { default: 0.01 } },
};

const PROVIDER_ALIASES = { 'nano-banana': 'gemini', google: 'gemini', gpt: 'openai' };
const MODEL_ALIASES = {
    'nano-banana-3': 'gemini-nano-banana-3',
    'nano-banana-2.1': 'gemini-nano-banana-2.1',
    'nano-banana-2': 'gemini-3.1-flash-image',
    'nano-banana-2-lite': 'gemini-3.1-flash-lite-image',
    'nano-banana-pro': 'gemini-3-pro-image',
    flare: 'gpt-image-2.6-flare',
    sunburst: 'gpt-image-2.6-sunburst',
};
const KEY_ENV = { openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY', photoroom: 'PHOTOROOM_API_KEY', fal: 'FAL_KEY' };
const OPENAI_SIZES = {
    '1:1': '1024x1024', '3:2': '1536x1024', '2:3': '1024x1536', '16:9': '1536x864',
    '9:16': '864x1536', '4:5': '1024x1280', '5:4': '1280x1024', '4:3': '1280x960', '3:4': '960x1280',
    '21:9': '1792x768',
};

const usage = `usage:
  gen-image.mjs --prompt "<text>" --out <file-stem> [--provider openai|gemini|nano-banana] [--tier draft|standard]
                [--aspect 1:1|3:2|2:3|16:9|9:16|4:5|5:4|4:3|3:4|21:9] [--transparent] [--cut] [--model <id|alias>] [--format webp|png|jpeg] [--raw] [--dry]
  gen-image.mjs ... --final [--tier max]            final polish the user asked for: high by default, max when named
  gen-image.mjs --batch <jobs.json> [--final] [--raw] [--dry]
                jobs.json: [{"prompt","out","aspect?","tier?","provider?","model?","transparent?","cut?","raw?"}]
  gen-image.mjs --remove-bg <file>... [--bg-provider local|openai|photoroom|fal] [--dry]
  gen-image.mjs --cost [--since today|<ISO date>] [--json]
  gen-image.mjs --models [--json]
Config: <project>/.design/image-gen.json  {"provider","tier","envFile","outDir","tiers","prices","removeBg","direction"}
  "direction" is appended to every generation prompt as "Art direction: …"; --raw or a job's "raw": true skips it`;

const readArgs = () =>
{
    try
    {
        return parseArgs({
            allowPositionals: true,
            options: {
                aspect: { type: 'string' },
                batch: { type: 'string' },
                'bg-provider': { type: 'string' },
                cost: { type: 'boolean' },
                cut: { type: 'boolean' },
                dry: { type: 'boolean' },
                final: { type: 'boolean' },
                format: { type: 'string' },
                help: { type: 'boolean' },
                json: { type: 'boolean' },
                model: { type: 'string' },
                models: { type: 'boolean' },
                out: { type: 'string' },
                prompt: { type: 'string' },
                provider: { type: 'string' },
                raw: { type: 'boolean' },
                'remove-bg': { type: 'boolean' },
                since: { type: 'string' },
                tier: { type: 'string' },
                transparent: { type: 'boolean' },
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
if ((!positionals.length && !Object.keys(opts).length) || opts.help)
{
    console.log(usage);
    process.exit(0);
}

const findProject = (start) =>
{
    let dir = resolve(start);
    for (;;)
    {
        if (existsSync(join(dir, '.design')))
        {
            return dir;
        }
        const up = dirname(dir);
        if (up === dir)
        {
            return resolve(start);
        }
        dir = up;
    }
};
const project = findProject(process.env.CLAUDE_PROJECT_DIR || process.cwd());
const configPath = join(project, '.design', 'image-gen.json');
const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
const outDir = resolve(project, config.outDir ?? '.design/assets');
const logPath = join(outDir, 'images.json');
const prices = { ...PRICES, ...(config.prices ?? {}) };
const direction = typeof config.direction === 'string' && config.direction.trim() ? config.direction.trim() : null;
const usd = (n) => (n == null ? '?' : `$${n < 0.1 ? n.toFixed(4) : n.toFixed(2)}`);

const expandHome = (p) => (p.startsWith('~/') ? join(homedir(), p.slice(2)) : p);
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
const sharedKeyFile = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'reusable-design', 'keys.env');
const readKey = (provider) =>
{
    const name = KEY_ENV[provider];
    const fromEnv = process.env[name];
    if (fromEnv && !fromEnv.startsWith('${'))
    {
        return fromEnv;
    }
    const envFile = config.envFile && expandHome(config.envFile);
    const projectFile = envFile ? (isAbsolute(envFile) ? envFile : resolve(project, envFile)) : null;
    return keyFromFile(projectFile, name) ?? keyFromFile(sharedKeyFile, name);
};
const needKey = (provider) =>
{
    const key = readKey(provider);
    if (!key)
    {
        throw new Error(`no ${KEY_ENV[provider]}: set it in the plugin config (/plugin configure reusable-design), the environment, "envFile" in ${configPath}, or ${sharedKeyFile}`);
    }
    return key;
};

const readLog = () => (existsSync(logPath) ? JSON.parse(readFileSync(logPath, 'utf8')) : []);
const entryCost = (e) => e.cost ?? (e.usage && e.op !== 'remove-bg' ? costFromUsage(e, e.usage) : null);
const appendLog = (entry) =>
{
    mkdirSync(outDir, { recursive: true });
    const log = readLog();
    log.push(entry);
    writeFileSync(logPath, JSON.stringify(log, null, 2) + '\n');
};

const sizeKey = (j) => j.quality ?? j.imageSize ?? (j.provider === 'gemini' ? '1K' : 'default');
const estimate = (j) =>
{
    const seen = readLog().filter((e) => e.op !== 'remove-bg' && e.model === j.model && sizeKey(e) === sizeKey(j) && e.aspect === j.aspect && e.costSource === 'usage' && e.cost != null);
    if (seen.length)
    {
        return seen.reduce((s, e) => s + e.cost, 0) / seen.length;
    }
    const p = prices[j.model];
    const base = p?.perImage?.[sizeKey(j)] ?? p?.perImage?.default;
    return base ?? null;
};
const costFromUsage = (j, u) =>
{
    const p = prices[j.model];
    if (!p || !u)
    {
        return null;
    }
    const perM = (tokens, rate) => (tokens && rate ? (tokens * rate) / 1e6 : 0);
    if (j.provider === 'openai')
    {
        const inText = u.input_tokens_details?.text_tokens ?? u.input_tokens ?? 0;
        const inImage = u.input_tokens_details?.image_tokens ?? 0;
        const outImage = u.output_tokens_details?.image_tokens ?? u.output_tokens ?? 0;
        if (!p.imageOut)
        {
            return null;
        }
        return perM(inText, p.textIn) + perM(inImage, p.imageIn) + perM(outImage, p.imageOut);
    }
    const details = u.candidatesTokensDetails ?? [];
    const outImage = details.find((d) => d.modality === 'IMAGE')?.tokenCount ?? u.candidatesTokenCount ?? 0;
    if (!p.imageOut)
    {
        return null;
    }
    return perM(u.promptTokenCount, p.textIn) + perM(outImage, p.imageOut) + perM(u.thoughtsTokenCount, p.textOut);
};

const resolveJob = (job, final) =>
{
    const model = job.model ? MODEL_ALIASES[job.model] ?? job.model : undefined;
    const inferred = model?.startsWith('gpt-') ? 'openai' : model?.startsWith('gemini-') ? 'gemini' : undefined;
    const provider = PROVIDER_ALIASES[job.provider] ?? job.provider ?? inferred ?? PROVIDER_ALIASES[config.provider] ?? config.provider ?? 'openai';
    if (!TIERS[provider])
    {
        throw new Error(`unknown provider "${provider}" (openai, gemini/nano-banana)`);
    }
    const tier = job.tier ?? (final ? 'high' : config.tier ?? 'standard');
    if (POLISH_TIERS.has(tier) && !final)
    {
        throw new Error(`tier "${tier}" is for final polish only: use draft/standard while designing, and pass --final only when the user asked for final images`);
    }
    const base = { ...TIERS[provider][tier], ...(config.tiers?.[provider]?.[tier] ?? {}) };
    if (!base.model)
    {
        throw new Error(`unknown tier "${tier}" (draft, standard, high, max)`);
    }
    if (model)
    {
        base.model = model;
    }
    const aspect = job.aspect ?? '1:1';
    if (!OPENAI_SIZES[aspect])
    {
        throw new Error(`aspect "${aspect}" is not one of ${Object.keys(OPENAI_SIZES).join(', ')}`);
    }
    const transparent = job.transparent === true;
    if (transparent && provider !== 'openai')
    {
        throw new Error('transparent output needs --provider openai; with Gemini use --cut to remove the background after generating');
    }
    const format = job.format ?? (transparent ? 'png' : provider === 'openai' ? 'webp' : 'png');
    if (!job.prompt || !job.out)
    {
        throw new Error('each job needs prompt and out');
    }
    const { quality: _quality, imageSize: _imageSize, ...own } = job;
    const directed = direction && job.raw !== true && !opts.raw ? direction : null;
    const resolved = { ...own, provider, tier, aspect, transparent, format, ...base, direction: directed };
    const listed = prices[resolved.model]?.perImage;
    const price = listed?.[sizeKey(resolved)] ?? listed?.default;
    if (!final && price != null && price > DESIGN_CEILING_USD)
    {
        throw new Error(`${resolved.model} at ${sizeKey(resolved)} costs about ${usd(price)} an image, above the design `
            + 'tiers: it is final polish only (pass --final only when the user asked for final images)');
    }
    return resolved;
};

const promptOf = (j) => (j.direction ? `${j.prompt}\n\nArt direction: ${j.direction}` : j.prompt);

const callOpenAI = async (j, key) =>
{
    const body = {
        model: j.model,
        prompt: promptOf(j),
        size: OPENAI_SIZES[j.aspect] ?? j.aspect,
        quality: j.quality ?? 'auto',
        output_format: j.format,
        background: j.transparent ? 'transparent' : 'opaque',
        n: 1,
    };
    if (j.format === 'webp' || j.format === 'jpeg')
    {
        body.output_compression = 85;
    }
    const r = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok)
    {
        throw new Error(`openai ${r.status}: ${d.error?.message ?? JSON.stringify(d).slice(0, 300)}`);
    }
    return { bytes: Buffer.from(d.data[0].b64_json, 'base64'), ext: j.format, usage: d.usage ?? null };
};

const callGemini = async (j, key) =>
{
    const imageConfig = { aspectRatio: j.aspect };
    if (j.imageSize)
    {
        imageConfig.imageSize = j.imageSize;
    }
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${j.model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents: [{ parts: [{ text: promptOf(j) }] }],
            generationConfig: { responseModalities: ['IMAGE'], imageConfig },
        }),
    });
    const d = await r.json();
    if (!r.ok)
    {
        const msg = d.error?.message ?? JSON.stringify(d).slice(0, 300);
        const hint = r.status === 429 && /free_tier|limit: 0/.test(msg) ? ' (this key is free tier: Gemini image models need billing enabled on the key)' : '';
        throw new Error(`gemini ${r.status}${hint}: ${msg.split('\n')[0]}`);
    }
    const part = d.candidates?.[0]?.content?.parts?.find((p) => p.inlineData || p.inline_data);
    if (!part)
    {
        throw new Error(`gemini returned no image: ${JSON.stringify(d.candidates?.[0]?.finishReason ?? d.promptFeedback ?? {}).slice(0, 200)}`);
    }
    const inline = part.inlineData ?? part.inline_data;
    const mime = inline.mimeType ?? inline.mime_type ?? 'image/png';
    return { bytes: Buffer.from(inline.data, 'base64'), ext: mime.split('/')[1].replace('jpeg', 'jpg'), usage: d.usageMetadata ?? null };
};

const mimeOf = (file) => ({ '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' })[extname(file).toLowerCase()] ?? 'application/octet-stream';
const bgConfig = () => ({ provider: 'local', ...(config.removeBg ?? {}) });

const removeBg = async (file, provider) =>
{
    const rb = bgConfig();
    const p = provider ?? rb.provider;
    const src = resolve(file);
    if (!existsSync(src))
    {
        throw new Error(`no such file: ${file}`);
    }
    if (p === 'local')
    {
        const venvBin = join(process.env.REUSABLE_DESIGN_REMBG_VENV ?? join(homedir(), '.cache', 'reusable-design', 'rembg'), 'bin', 'rembg');
        const cmd = rb.command ?? [existsSync(venvBin) ? venvBin : 'rembg'];
        const tmp = mkdtempSync(join(tmpdir(), 'rmbg-'));
        const out = join(tmp, 'cut.png');
        const res = spawnSync(cmd[0], [...cmd.slice(1), 'i', '-m', rb.model ?? 'birefnet-general', src, out], { encoding: 'utf8' });
        if (res.error || res.status !== 0 || !existsSync(out))
        {
            rmSync(tmp, { recursive: true, force: true });
            const why = res.error?.code === 'ENOENT' ? `"${cmd[0]}" not found` : `exit ${res.status ?? res.signal}: ${((res.stderr || '') + (res.stdout || '')).trim().split('\n').filter((l) => !/^(Installed|Resolved|Prepared|Downloading|Downloaded|Audited)\b/.test(l.trim())).slice(-6).join(' | ')}`;
            throw new Error(`local rembg failed: ${why}. Run node <plugin>/scripts/bg-setup.mjs to install it, or set removeBg.command in ${configPath}`);
        }
        const bytes = readFileSync(out);
        rmSync(tmp, { recursive: true, force: true });
        return { bytes, model: `rembg/${rb.model ?? 'birefnet-general'}`, priceKey: 'bg:local', usage: null };
    }
    if (p === 'openai')
    {
        const key = needKey('openai');
        const form = new FormData();
        const model = MODEL_ALIASES[rb.model] ?? rb.model ?? 'gpt-image-2.6-flare';
        form.append('model', model);
        form.append('image[]', new Blob([readFileSync(src)], { type: mimeOf(src) }), basename(src));
        form.append('prompt', rb.prompt ?? 'Keep the subject exactly as it is, same shape, colours, light and detail. Remove everything else so the background is fully transparent.');
        form.append('background', 'transparent');
        form.append('output_format', 'png');
        form.append('quality', rb.quality ?? 'medium');
        const r = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form });
        const d = await r.json();
        if (!r.ok)
        {
            throw new Error(`openai edit ${r.status}: ${d.error?.message ?? JSON.stringify(d).slice(0, 300)}`);
        }
        return { bytes: Buffer.from(d.data[0].b64_json, 'base64'), model, priceKey: model, usage: d.usage ?? null, provider: 'openai' };
    }
    if (p === 'photoroom')
    {
        const key = needKey('photoroom');
        const form = new FormData();
        form.append('image_file', new Blob([readFileSync(src)], { type: mimeOf(src) }), basename(src));
        const r = await fetch('https://sdk.photoroom.com/v1/segment', { method: 'POST', headers: { 'x-api-key': key }, body: form });
        if (!r.ok)
        {
            throw new Error(`photoroom ${r.status}: ${(await r.text()).slice(0, 300)}`);
        }
        return { bytes: Buffer.from(await r.arrayBuffer()), model: 'photoroom/segment', priceKey: 'bg:photoroom', usage: null };
    }
    if (p === 'fal')
    {
        const key = needKey('fal');
        const dataUri = `data:${mimeOf(src)};base64,${readFileSync(src).toString('base64')}`;
        const r = await fetch(`https://fal.run/${rb.endpoint ?? 'fal-ai/birefnet/v2'}`, {
            method: 'POST',
            headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ image_url: dataUri, model: rb.model ?? 'General Use (Heavy)', output_format: 'png', sync_mode: true }),
        });
        const d = await r.json();
        if (!r.ok)
        {
            throw new Error(`fal ${r.status}: ${JSON.stringify(d).slice(0, 300)}`);
        }
        const url = d.image?.url;
        if (!url)
        {
            throw new Error('fal returned no image');
        }
        const bytes = url.startsWith('data:') ? Buffer.from(url.split(',')[1], 'base64') : Buffer.from(await (await fetch(url)).arrayBuffer());
        return { bytes, model: `fal/${rb.endpoint ?? 'fal-ai/birefnet/v2'}`, priceKey: 'bg:fal', usage: null };
    }
    throw new Error(`unknown background-removal provider "${p}" (local, openai, photoroom, fal)`);
};

const cutFile = async (file, provider, dry) =>
{
    const p = provider ?? bgConfig().provider;
    const est = p === 'openai' ? estimate({ provider: 'openai', model: 'gpt-image-2.6-flare', quality: bgConfig().quality ?? 'medium', aspect: '1:1' }) : (prices[`bg:${p}`]?.perImage?.default ?? null);
    const target = join(dirname(resolve(file)), `${basename(file, extname(file)).replace(/-cut$/, '')}-cut.png`);
    if (dry)
    {
        return { summary: `DRY remove-bg ${file} via ${p} -> ${target}  est ${usd(est)}`, cost: est };
    }
    const res = await removeBg(file, p);
    writeFileSync(target, res.bytes);
    const listed = prices[res.priceKey]?.perImage?.default ?? est;
    const cost = res.usage
        ? costFromUsage({ provider: res.provider ?? p, model: res.model }, res.usage) ?? est
        : listed;
    appendLog({
        op: 'remove-bg',
        file: target,
        source: resolve(file),
        provider: p,
        model: res.model,
        at: new Date().toISOString(),
        usage: res.usage,
        cost,
    });
    return { summary: `remove-bg ${file} via ${p} -> ${target} (${Math.round(res.bytes.length / 1024)} KB) ${usd(cost)}`, cost };
};

const generate = async (job, { dry, final }) =>
{
    const j = resolveJob(job, final);
    const est = estimate(j);
    const summary = `${j.out}: ${j.provider} ${j.model}${j.quality ? ` quality=${j.quality}` : ''}${j.imageSize ? ` size=${j.imageSize}` : ''} aspect=${j.aspect}${j.transparent ? ' transparent' : ''}${j.cut ? ' +cut' : ''}${j.direction ? ' +direction' : ''}`;
    if (dry)
    {
        const directed = j.direction ? `\n  art direction: ${j.direction}` : '';
        return { summary: `DRY ${summary}  est ${usd(est)}${directed}`, cost: est };
    }
    const key = needKey(j.provider);
    const res = j.provider === 'openai' ? await callOpenAI(j, key) : await callGemini(j, key);
    mkdirSync(outDir, { recursive: true });
    const file = join(outDir, `${j.out.replace(/[^A-Za-z0-9_.-]/g, '-')}.${res.ext}`);
    writeFileSync(file, res.bytes);
    const measured = costFromUsage(j, res.usage);
    const cost = measured ?? est;
    appendLog({ op: 'generate', file, provider: j.provider, model: j.model, tier: j.tier, quality: j.quality, imageSize: j.imageSize, aspect: j.aspect, transparent: j.transparent, prompt: j.prompt, direction: j.direction ?? undefined, at: new Date().toISOString(), usage: res.usage, cost, costSource: measured != null ? 'usage' : est != null ? 'estimate' : 'unknown' });
    let line = `${summary} -> ${file} (${Math.round(res.bytes.length / 1024)} KB) ${usd(cost)}`;
    let total = cost;
    if (j.cut)
    {
        try
        {
            const c = await cutFile(file, job.cutProvider, false);
            line += `\n  ${c.summary}`;
            total = (total ?? 0) + (c.cost ?? 0);
        }
        catch (e)
        {
            line += `\n  CUT FAILED (image kept): ${redact(e.message)}`;
        }
    }
    return { summary: line, cost: total };
};

const sinceOf = (s) =>
{
    if (!s)
    {
        return null;
    }
    if (s === 'today')
    {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
    }
    const d = new Date(s);
    if (Number.isNaN(d.getTime()))
    {
        throw new Error(`bad --since "${s}"`);
    }
    return d;
};

const costReport = () =>
{
    const since = sinceOf(opts.since);
    const entries = readLog().filter((e) => !since || new Date(e.at) >= since);
    const rows = {};
    let total = 0;
    let unknown = 0;
    for (const e of entries)
    {
        e.cost = entryCost(e);
        const k = `${e.op ?? 'generate'}|${e.model}|${e.tier ?? e.provider ?? ''}`;
        rows[k] ??= { op: e.op ?? 'generate', model: e.model, tier: e.tier ?? null, provider: e.provider, count: 0, usd: 0 };
        rows[k].count++;
        if (e.cost == null)
        {
            unknown++;
        }
        else
        {
            rows[k].usd += e.cost;
            total += e.cost;
        }
    }
    const cents = (v) => Math.round(v * 10000) / 10000;
    const report = {
        project,
        since: since?.toISOString() ?? null,
        images: entries.length,
        usd: cents(total),
        unpriced: unknown,
        rows: Object.values(rows).map((r) => ({ ...r, usd: cents(r.usd) })),
    };
    if (opts.json)
    {
        console.log(JSON.stringify(report));
        return;
    }
    console.log(`Image spend${since ? ` since ${opts.since}` : ''}: ${usd(total)} for ${entries.length} image(s)${unknown ? `, ${unknown} without a price (add them under "prices" in image-gen.json)` : ''}`);
    for (const r of report.rows)
    {
        console.log(`  ${r.op.padEnd(9)} ${String(r.model).padEnd(28)} ${String(r.tier ?? '').padEnd(8)} x${String(r.count).padEnd(4)} ${usd(r.usd)}`);
    }
    console.log('Prices are estimates from token usage and list prices; check the provider dashboard for the bill.');
};

const modelsReport = () =>
{
    const out = [];
    for (const provider of Object.keys(TIERS))
    {
        for (const tier of Object.keys(TIERS[provider]))
        {
            const j = { provider, tier, aspect: '1:1', ...TIERS[provider][tier], ...(config.tiers?.[provider]?.[tier] ?? {}) };
            out.push({
                provider,
                tier,
                model: j.model,
                quality: j.quality ?? null,
                imageSize: j.imageSize ?? null,
                estSquare: estimate(j),
                finalOnly: POLISH_TIERS.has(tier),
            });
        }
    }
    const keys = Object.fromEntries(
        Object.entries(KEY_ENV).map(([provider, name]) => [name, Boolean(readKey(provider))]),
    );
    if (opts.json)
    {
        return console.log(JSON.stringify({ models: out, keys }));
    }
    console.log('keys: ' + Object.entries(keys).map(([name, set]) => `${name} ${set ? 'set' : 'missing'}`).join(', '));
    for (const r of out)
    {
        console.log(`${r.provider.padEnd(7)} ${r.tier.padEnd(9)} ${r.model.padEnd(28)} ${(r.quality ?? r.imageSize ?? '').padEnd(7)} ~${usd(r.estSquare)}/img${r.finalOnly ? '  (--final only)' : ''}`);
    }
    console.log(`aliases: ${Object.keys(MODEL_ALIASES).join(', ')}`);
};

const redact = (msg) => String(msg).replace(/(api key provided:?\s*)\S+/gi, '$1[redacted]').replace(/\b(sk-|AIza)[A-Za-z0-9_*.-]{6,}/g, '[redacted]');

const runAll = async (tasks, fn) =>
{
    let failed = 0;
    let total = 0;
    let unpriced = 0;
    const queue = [...tasks];
    const worker = async () =>
    {
        while (queue.length)
        {
            const t = queue.shift();
            try
            {
                const r = await fn(t);
                console.log(r.summary);
                if (r.cost == null)
                {
                    unpriced++;
                }
                else
                {
                    total += r.cost;
                }
            }
            catch (e)
            {
                failed++;
                console.error(`FAILED ${t.out ?? t}: ${redact(e.message)}`);
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(3, tasks.length) }, worker));
    const all = readLog().reduce((s, e) => s + (entryCost(e) ?? 0), 0);
    const label = opts.dry ? 'estimated' : 'this run';
    console.log(`cost: ${usd(total)} ${label}${unpriced ? ` (+${unpriced} unpriced)` : ''} · project total ${usd(all)}`);
    return failed;
};

const fatal = (error) =>
{
    console.error(`FAILED: ${redact(error?.message ?? error)}`);
    process.exit(1);
};
process.on('uncaughtException', fatal);
process.on('unhandledRejection', fatal);

const dry = opts.dry;
const final = opts.final;
let failed = 0;
if (opts.cost)
{
    costReport();
}
else if (opts.models)
{
    modelsReport();
}
else if (opts['remove-bg'])
{
    const files = positionals;
    if (!files.length)
    {
        console.error('--remove-bg needs one or more files');
        process.exit(2);
    }
    failed = await runAll(files, (f) => cutFile(f, opts['bg-provider'], dry));
}
else
{
    const jobs = opts.batch
        ? JSON.parse(readFileSync(resolve(opts.batch), 'utf8'))
        : [{ prompt: opts.prompt, out: opts.out, provider: opts.provider, tier: opts.tier, aspect: opts.aspect, model: opts.model, format: opts.format, transparent: opts.transparent, cut: opts.cut, cutProvider: opts['bg-provider'], raw: opts.raw }];
    failed = await runAll(jobs, (job) => generate(job, { dry, final }));
}
process.exit(failed ? 1 : 0);
