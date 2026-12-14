import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { stitchVertical } from './png-stitch.mjs';

const PROTOCOL_TIMEOUT_MS = 60000;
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
        const dir = m?.[3].match(new RegExp(`--user-data-dir=(\\S*${PROFILE_PREFIX}\\w+)`))?.[1];
        if (!dir)
        {
            continue;
        }
        if (m[2] === '1' && /--remote-debugging-(port|pipe)/.test(m[3]))
        {
            try
            {
                process.kill(Number(m[1]));
                continue;
            }
            catch
            {}
        }
        live.add(path.basename(dir));
    }
    for (const name of fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith(PROFILE_PREFIX) && !live.has(n)))
    {
        fs.rmSync(path.join(os.tmpdir(), name), { recursive: true, force: true });
    }
}

export async function launchChrome({ headless = true } = {})
{
    const executablePath = findChrome();
    if (!executablePath)
    {
        throw new Error('Chrome not found: set CHROME_PATH');
    }
    sweepOrphans();
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), PROFILE_PREFIX));
    const browser = await puppeteer.launch({
        executablePath,
        headless,
        userDataDir,
        protocolTimeout: PROTOCOL_TIMEOUT_MS,
        defaultViewport: null,
        args: ['--hide-scrollbars', '--disable-extensions', '--disable-background-networking'],
    });
    const close = browser.close.bind(browser);
    browser.close = async () =>
    {
        await close().catch(() =>
        {});
        fs.rmSync(userDataDir, { recursive: true, force: true });
    };
    return browser;
}

export async function openPage(browser, viewport)
{
    const raw = await browser.newPage();
    const cdp = await raw.createCDPSession();
    const page = { browser, raw, cdp, problems: [] };
    raw.on('pageerror', (error) => page.problems.push('exception: ' + String(error?.message ?? error).slice(0, 200)));
    cdp.on('Runtime.consoleAPICalled', (event) =>
    {
        if (event.type === 'error')
        {
            const text = event.args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
            page.problems.push('console: ' + text.slice(0, 200));
        }
    });
    await cdp.send('Runtime.enable');
    await setViewport(page, viewport);
    return page;
}

export async function setViewport(page, { width, height, mobile = false, scale = 1 })
{
    page.scale = scale;
    await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
}

export async function navigate(page, url)
{
    await page.raw.goto(url, { waitUntil: 'domcontentloaded' });
}

export async function evaluate(page, expression)
{
    return page.raw.evaluate(expression);
}

const capture = async (page, clip, scale) =>
{
    const params = clip ? { format: 'png', clip: { ...clip, scale }, captureBeyondViewport: false } : { format: 'png' };
    const { data } = await page.cdp.send('Page.captureScreenshot', params);
    return Buffer.from(data, 'base64');
};

export async function screenshot(page, file, clip)
{
    if (!clip)
    {
        fs.writeFileSync(file, await capture(page));
        return;
    }
    const scale = 1 / (page.scale || 1);
    const parts = [];
    for (let top = 0; top < clip.height; top += SEGMENT_PX)
    {
        const height = Math.min(SEGMENT_PX, clip.height - top);
        parts.push(await capture(page, { ...clip, y: clip.y + top, height }, scale));
    }
    fs.writeFileSync(file, parts.length === 1 ? parts[0] : stitchVertical(parts));
}

export async function closePage(page)
{
    await page.raw.close().catch(() =>
    {});
}
