#!/usr/bin/env node
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const here = dirname(fileURLToPath(import.meta.url));
const GEN = join(here, 'gen-image.mjs');
const KEYS = ['OPENAI_API_KEY', 'GEMINI_API_KEY', 'PHOTOROOM_API_KEY', 'FAL_KEY'];

const childEnv = () =>
{
    const env = { ...process.env };
    for (const k of KEYS)
    {
        if (!env[k] || env[k].startsWith('${'))
        {
            delete env[k];
        }
    }
    return env;
};

const projectOf = (given) =>
{
    let dir = resolve(given || process.env.CLAUDE_PROJECT_DIR || process.cwd());
    const start = dir;
    for (;;)
    {
        if (existsSync(join(dir, '.design')))
        {
            return dir;
        }
        const up = dirname(dir);
        if (up === dir)
        {
            return start;
        }
        dir = up;
    }
};

const runGen = (project, argv) =>
    new Promise((done) =>
    {
        const env = { ...childEnv(), CLAUDE_PROJECT_DIR: project };
        const p = spawn(process.execPath, [GEN, ...argv], { cwd: project, env });
        let out = '';
        p.stdout.on('data', (d) => (out += d));
        p.stderr.on('data', (d) => (out += d));
        p.on('close', (code) => done({ code, out: out.trim() }));
    });

const projectProp = { type: 'string', description: 'Project folder holding .design/ (defaults to the session project).' };
const TOOLS = [
    {
        name: 'generate_images',
        description: 'Generate images into <project>/.design/assets with OpenAI or Nano Banana and log their cost. Use draft/standard while designing. Set final only when the user asked for final polish (high/max tiers); run with dry first to quote the cost.',
        inputSchema: {
            type: 'object',
            properties: {
                jobs: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            prompt: { type: 'string' },
                            out: { type: 'string', description: 'file stem, e.g. hero-omakase' },
                            aspect: { type: 'string', enum: ['1:1', '3:2', '2:3', '16:9', '9:16', '4:5', '5:4', '21:9'] },
                            tier: { type: 'string', enum: ['draft', 'standard', 'high', 'max'] },
                            provider: { type: 'string', enum: ['openai', 'gemini', 'nano-banana'] },
                            model: { type: 'string', description: 'model id or alias (nano-banana-3, flare, sunburst…)' },
                            transparent: { type: 'boolean' },
                            cut: { type: 'boolean', description: 'remove the background after generating' },
                            format: { type: 'string', enum: ['webp', 'png', 'jpeg'] },
                        },
                        required: ['prompt', 'out'],
                    },
                },
                final: { type: 'boolean', description: 'allow high/max: only when the user asked for final polish' },
                dry: { type: 'boolean', description: 'show models and estimated cost without generating' },
                project: projectProp,
            },
            required: ['jobs'],
        },
    },
    {
        name: 'remove_background',
        description: 'Cut the background out of images; writes <name>-cut.png beside each file. Provider defaults to the project config (local BiRefNet).',
        inputSchema: {
            type: 'object',
            properties: {
                files: { type: 'array', items: { type: 'string' } },
                provider: { type: 'string', enum: ['local', 'openai', 'photoroom', 'fal'] },
                dry: { type: 'boolean' },
                project: projectProp,
            },
            required: ['files'],
        },
    },
    {
        name: 'image_cost',
        description: 'Image spend logged for the project, by model and tier, as JSON.',
        inputSchema: { type: 'object', properties: { since: { type: 'string', description: 'today or an ISO date' }, project: projectProp } },
    },
    {
        name: 'image_models',
        description: 'The tier-to-model table in effect, with estimated price per image, and which provider keys are configured (never the keys).',
        inputSchema: { type: 'object', properties: { project: projectProp } },
    },
];

const call = async (name, a = {}) =>
{
    const project = projectOf(a.project);
    if (name === 'generate_images')
    {
        const dir = join(project, '.design', 'tmp');
        mkdirSync(dir, { recursive: true });
        const file = join(dir, `jobs-${Date.now()}.json`);
        writeFileSync(file, JSON.stringify(a.jobs ?? [], null, 2));
        return runGen(project, ['--batch', file, ...(a.final ? ['--final'] : []), ...(a.dry ? ['--dry'] : [])]);
    }
    if (name === 'remove_background')
    {
        return runGen(project, ['--remove-bg', ...(a.files ?? []), ...(a.provider ? ['--bg-provider', a.provider] : []), ...(a.dry ? ['--dry'] : [])]);
    }
    if (name === 'image_cost')
    {
        return runGen(project, ['--cost', '--json', ...(a.since ? ['--since', a.since] : [])]);
    }
    if (name === 'image_models')
    {
        return runGen(project, ['--models']);
    }
    throw new Error(`unknown tool ${name}`);
};

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const rl = createInterface({ input: process.stdin });
rl.on('line', async (line) =>
{
    if (!line.trim())
    {
        return;
    }
    let msg;
    try
    {
        msg = JSON.parse(line);
    }
    catch
    {
        return;
    }
    const { id, method, params } = msg;
    if (id === undefined)
    {
        return;
    }
    try
    {
        if (method === 'initialize')
        {
            send({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'reusable-design-images', version: '0.2.0' } } });
        }
        else if (method === 'tools/list')
        {
            send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
        }
        else if (method === 'tools/call')
        {
            const r = await call(params.name, params.arguments);
            send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: r.out || '(no output)' }], isError: r.code !== 0 } });
        }
        else if (method === 'ping')
        {
            send({ jsonrpc: '2.0', id, result: {} });
        }
        else
        {
            send({ jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } });
        }
    }
    catch (e)
    {
        send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: e.message }], isError: true } });
    }
});
