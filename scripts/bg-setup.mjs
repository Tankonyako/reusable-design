#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const readArgs = () =>
{
    try
    {
        return parseArgs({
            allowPositionals: true,
            options: {
                check: { type: 'boolean' },
                model: { type: 'string' },
            },
        });
    }
    catch (error)
    {
        console.error(`${error.message}\n\n${'usage: bg-setup.mjs [--check] [--model birefnet-general]'}`);
        process.exit(2);
    }
};
const { values: opts, positionals } = readArgs();
const model = opts.model ?? 'birefnet-general';
const venv = process.env.REUSABLE_DESIGN_REMBG_VENV ?? join(homedir(), '.cache', 'reusable-design', 'rembg');
const bin = join(venv, 'bin', 'rembg');
const requirements = join(here, 'requirements-rembg.txt');
const modelFile = join(process.env.U2NET_HOME ?? join(homedir(), '.u2net'), `${model}.onnx`);

const has = (cmd) => spawnSync('which', [cmd], { encoding: 'utf8' }).status === 0;
const run = (cmd, argv) =>
{
    console.log(`$ ${cmd} ${argv.join(' ')}`);
    const r = spawnSync(cmd, argv, { stdio: 'inherit' });
    if (r.status !== 0)
    {
        console.error(`failed: ${cmd} ${argv.join(' ')}`);
        process.exit(1);
    }
};
const works = () => existsSync(bin) && spawnSync(bin, ['--help'], { encoding: 'utf8' }).status === 0;

if (opts.check)
{
    const ok = works();
    console.log(JSON.stringify({ venv, rembg: ok ? bin : null, model, modelDownloaded: existsSync(modelFile) }));
    process.exit(ok ? 0 : 1);
}

if (!works())
{
    mkdirSync(dirname(venv), { recursive: true });
    if (has('uv'))
    {
        run('uv', ['venv', '--python', '3.12', venv]);
        run('uv', ['pip', 'install', '--python', join(venv, 'bin', 'python'), '-r', requirements]);
    }
    else if (has('python3'))
    {
        run('python3', ['-m', 'venv', venv]);
        run(join(venv, 'bin', 'pip'), ['install', '-r', requirements]);
    }
    else
    {
        console.error('needs uv or python3 3.10+; install one, then run this again');
        process.exit(1);
    }
}
if (!existsSync(modelFile))
{
    run(bin, ['d', model]);
}
console.log(`ready: ${bin} with ${model} (${modelFile})`);
