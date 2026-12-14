import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { stitchVertical } from './png-stitch.mjs';

const PORT_WAIT_MS = 15000;
const POLL_MS = 100;
const COMMAND_TIMEOUT_MS = 60000;
const SHOT_TIMEOUT_MS = 30000;
const SEGMENT_PX = 2400;
const PROFILE_PREFIX = 'reusable-design-chrome-';

const CHROME_PATHS = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
];

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function findChrome()
{
    return CHROME_PATHS.find((candidate) => candidate && fs.existsSync(candidate)) ?? null;
}

function sweepOrphans()
{
    if (process.platform === 'win32')
    {
        return;
    }
    let rows = '';
    try
    {
        rows = execFileSync('ps', ['-ax', '-o', 'pid=,ppid=,command='], { encoding: 'utf8' });
    }
    catch
    {
        return;
    }
    const live = new Set();
    for (const line of rows.split('\n'))
    {
        const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
        const dir = m?.[3].match(/--user-data-dir=(\S*reusable-design-chrome-\w+)/)?.[1];
        if (!dir)
        {
            continue;
        }
        if (m[2] === '1' && /--remote-debugging-port=0/.test(m[3]))
        {
            try
            {
                process.kill(Number(m[1]));
            }
            catch
            {
                live.add(dir);
            }
            continue;
        }
        live.add(dir);
    }
    for (const name of fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith(PROFILE_PREFIX)))
    {
        if (![...live].some((d) => path.basename(d) === name))
        {
            fs.rmSync(path.join(os.tmpdir(), name), { recursive: true, force: true });
        }
    }
}

export async function launchChrome({ headless = true } = {})
{
    if (typeof WebSocket !== 'function')
    {
        throw new Error('Node 22 or newer is needed (global WebSocket)');
    }
    const chrome = findChrome();
    if (!chrome)
    {
        throw new Error('Chrome not found: set CHROME_PATH');
    }
    sweepOrphans();
    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), PROFILE_PREFIX));
    const args = [
        '--user-data-dir=' + profileDir,
        '--remote-debugging-port=0',
        '--no-first-run',
        '--no-default-browser-check',
        '--hide-scrollbars',
        '--disable-extensions',
        '--disable-background-networking',
        'about:blank',
    ];
    if (headless)
    {
        args.unshift('--headless=new');
    }
    const child = spawn(chrome, args, { stdio: 'ignore' });
    const killChild = () =>
    {
        if (child.exitCode === null)
        {
            child.kill();
        }
    };
    const onSignal = (signal) =>
    {
        killChild();
        process.exit(signal === 'SIGINT' ? 130 : 143);
    };
    process.once('exit', killChild);
    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);
    process.once('SIGHUP', onSignal);
    let browser;
    try
    {
        browser = await connect(await readDebuggerUrl(profileDir));
    }
    catch (error)
    {
        killChild();
        throw error;
    }
    browser.close = async () =>
    {
        process.off('exit', killChild);
        try
        {
            await browser.send('Browser.close');
        }
        catch
        {
            child.kill();
        }
        await new Promise((resolve) => child.once('exit', resolve).once('error', resolve));
        fs.rmSync(profileDir, { recursive: true, force: true });
    };
    return browser;
}

async function readDebuggerUrl(profileDir)
{
    const file = path.join(profileDir, 'DevToolsActivePort');
    const deadline = Date.now() + PORT_WAIT_MS;
    while (Date.now() < deadline)
    {
        if (fs.existsSync(file))
        {
            const [port, wsPath] = fs.readFileSync(file, 'utf8').split('\n');
            if (port && wsPath)
            {
                return `ws://127.0.0.1:${port}${wsPath}`;
            }
        }
        await sleep(POLL_MS);
    }
    throw new Error('Chrome did not open its debugging port');
}

async function connect(wsUrl)
{
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) =>
    {
        ws.onopen = resolve;
        ws.onerror = () => reject(new Error('could not connect to Chrome'));
    });
    let lastId = 0;
    const pending = new Map();
    const listeners = new Set();
    ws.onmessage = (message) =>
    {
        const data = JSON.parse(message.data);
        if (data.id && pending.has(data.id))
        {
            const { resolve, reject } = pending.get(data.id);
            pending.delete(data.id);
            if (data.error)
            {
                reject(new Error(data.error.message));
            }
            else
            {
                resolve(data.result);
            }
            return;
        }
        for (const listener of listeners)
        {
            listener(data);
        }
    };
    const send = (method, params = {}, sessionId, timeoutMs = COMMAND_TIMEOUT_MS) => new Promise((resolve, reject) =>
    {
        lastId += 1;
        const id = lastId;
        const timer = setTimeout(() =>
        {
            pending.delete(id);
            reject(new Error(`Chrome did not answer ${method} within ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
        pending.set(id, {
            resolve: (value) =>
            {
                clearTimeout(timer);
                resolve(value);
            },
            reject: (error) =>
            {
                clearTimeout(timer);
                reject(error);
            },
        });
        ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const on = (listener) =>
    {
        listeners.add(listener);
        return () => listeners.delete(listener);
    };
    return { send, on };
}

export async function openPage(browser, viewport)
{
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
    const page = { browser, targetId, sessionId, problems: [] };
    page.stopListening = browser.on((event) =>
    {
        if (event.sessionId !== sessionId)
        {
            return;
        }
        if (event.method === 'Runtime.exceptionThrown')
        {
            const details = event.params.exceptionDetails;
            page.problems.push('exception: ' + String(details.exception?.description ?? details.text).slice(0, 200));
            return;
        }
        if (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error')
        {
            const text = event.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
            page.problems.push('console: ' + text.slice(0, 200));
        }
    });
    await browser.send('Page.enable', {}, sessionId);
    await browser.send('Runtime.enable', {}, sessionId);
    await setViewport(page, viewport);
    return page;
}

export async function setViewport(page, { width, height, mobile = false, scale = 1 })
{
    await page.browser.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: scale,
        mobile,
    }, page.sessionId);
}

export async function navigate(page, url)
{
    await page.browser.send('Page.navigate', { url }, page.sessionId);
}

export async function evaluate(page, expression, sessionId = page.sessionId)
{
    const result = await page.browser.send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
    }, sessionId);
    if (result.exceptionDetails)
    {
        const details = result.exceptionDetails;
        throw new Error(String(details.exception?.description ?? details.text).slice(0, 300));
    }
    return result.result.value;
}

async function capture(page, clip, scale)
{
    const params = { format: 'png' };
    if (clip)
    {
        params.clip = { ...clip, scale };
        params.captureBeyondViewport = false;
    }
    const { data } = await page.browser.send('Page.captureScreenshot', params, page.sessionId, SHOT_TIMEOUT_MS);
    return data;
}

export async function screenshot(page, file, clip)
{
    if (!clip)
    {
        fs.writeFileSync(file, Buffer.from(await capture(page), 'base64'));
        return;
    }
    const ratio = await evaluate(page, 'devicePixelRatio');
    const scale = 1 / (ratio || 1);
    if (clip.height <= SEGMENT_PX)
    {
        fs.writeFileSync(file, Buffer.from(await capture(page, clip, scale), 'base64'));
        return;
    }
    const parts = [];
    for (let top = 0; top < clip.height; top += SEGMENT_PX)
    {
        const height = Math.min(SEGMENT_PX, clip.height - top);
        parts.push(Buffer.from(await capture(page, { ...clip, y: clip.y + top, height }, scale), 'base64'));
    }
    fs.writeFileSync(file, stitchVertical(parts));
}

export async function closePage(page)
{
    page.stopListening();
    await page.browser.send('Target.closeTarget', { targetId: page.targetId }).catch(() =>
    {});
}
