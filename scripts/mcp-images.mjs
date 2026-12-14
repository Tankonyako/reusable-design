#!/usr/bin/env node
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

const GEN = join(dirname(fileURLToPath(import.meta.url)), 'gen-image.mjs');
const KEYS = ['OPENAI_API_KEY', 'GEMINI_API_KEY', 'PHOTOROOM_API_KEY', 'FAL_KEY'];
const OUTPUT_LIMIT_BYTES = 4 * 1024 * 1024;

const childEnv = (project) =>
{
    const env = { ...process.env, CLAUDE_PROJECT_DIR: project };
    for (const key of KEYS.filter((k) => !env[k] || env[k].startsWith('${')))
    {
        delete env[key];
    }
    return env;
};

const projectOf = (given) =>
{
    const start = resolve(given || process.env.CLAUDE_PROJECT_DIR || process.cwd());
    for (let dir = start; ; dir = dirname(dir))
    {
        if (existsSync(join(dir, '.design')))
        {
            return dir;
        }
        if (dirname(dir) === dir)
        {
            return start;
        }
    }
};

const runGen = (project, argv) =>
    new Promise((done) =>
    {
        const options = { cwd: project, env: childEnv(project), maxBuffer: OUTPUT_LIMIT_BYTES };
        execFile(process.execPath, [GEN, ...argv], options, (error, stdout, stderr) =>
        {
            const text = `${stdout}${stderr}`.trim() || '(no output)';
            done({ content: [{ type: 'text', text }], isError: Boolean(error) });
        });
    });

const flags = (values) => Object.entries(values).flatMap(([name, value]) =>
{
    if (value === true)
    {
        return [`--${name}`];
    }
    return value ? [`--${name}`, String(value)] : [];
});

const project = z.string().optional().describe('Project folder holding .design/ (defaults to the session project).');
const job = z.object({
    prompt: z.string(),
    out: z.string().describe('file stem, e.g. hero-omakase'),
    aspect: z.enum(['1:1', '3:2', '2:3', '16:9', '9:16', '4:5', '5:4', '4:3', '3:4', '21:9']).optional(),
    tier: z.enum(['draft', 'standard', 'high', 'max']).optional(),
    provider: z.enum(['openai', 'gemini', 'nano-banana']).optional(),
    model: z.string().optional().describe('model id or alias (nano-banana-3, flare, sunburst…)'),
    transparent: z.boolean().optional(),
    cut: z.boolean().optional().describe('remove the background after generating'),
    format: z.enum(['webp', 'png', 'jpeg']).optional(),
    raw: z.boolean().optional().describe('send the prompt as written, without the project art direction'),
}).strict();

const server = new McpServer({ name: 'reusable-design-images', version: '0.2.0' });

server.registerTool('generate_images', {
    description: 'Generate images into <project>/.design/assets with OpenAI or Nano Banana and log their cost. '
        + 'Use draft/standard while designing. Set final only when the user asked for final polish (high/max tiers); '
        + 'run with dry first to quote the cost.',
    inputSchema: z.object({
        jobs: z.array(job),
        final: z.boolean().optional().describe('allow high/max: only when the user asked for final polish'),
        dry: z.boolean().optional().describe('show models and estimated cost without generating'),
        project,
    }),
}, async ({ jobs, final, dry, project: given }) =>
{
    const root = projectOf(given);
    const dir = join(root, '.design', 'tmp');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `jobs-${Date.now()}.json`);
    writeFileSync(file, JSON.stringify(jobs, null, 2));
    return runGen(root, ['--batch', file, ...flags({ final, dry })]);
});

server.registerTool('remove_background', {
    description: 'Cut the background out of images; writes <name>-cut.png beside each file. '
        + 'Provider defaults to the project config (local BiRefNet).',
    inputSchema: z.object({
        files: z.array(z.string()).min(1),
        provider: z.enum(['local', 'openai', 'photoroom', 'fal']).optional(),
        dry: z.boolean().optional(),
        project,
    }),
}, async ({ files, provider, dry, project: given }) =>
    runGen(projectOf(given), ['--remove-bg', ...files, ...flags({ 'bg-provider': provider, dry })]));

server.registerTool('image_cost', {
    description: 'Image spend logged for the project, by model and tier, as JSON.',
    inputSchema: z.object({ since: z.string().optional().describe('today or an ISO date'), project }),
}, async ({ since, project: given }) => runGen(projectOf(given), ['--cost', '--json', ...flags({ since })]));

server.registerTool('image_models', {
    description: 'The tier-to-model table in effect, with estimated price per image, and which provider keys are '
        + 'configured (never the keys).',
    inputSchema: z.object({ project }),
}, async ({ project: given }) => runGen(projectOf(given), ['--models']));

await server.connect(new StdioServerTransport());
