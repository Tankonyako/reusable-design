import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RUNTIME_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'local-runtime.js');

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.avif': 'image/avif',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
};

export function blobMap(projectDir, manifest)
{
    const out = new Map();
    for (const [key, asset] of Object.entries(manifest.assets ?? {}))
    {
        const id = /\/_blob\/([^/?#]+)/.exec(asset?.url ?? '')?.[1];
        if (!id)
        {
            continue;
        }
        const named = /(\.design\/[^\s,;]+)/.exec(asset.source ?? '')?.[1];
        const candidates = [
            named && path.join(projectDir, named),
            asset.file && path.resolve(projectDir, asset.file),
            path.join(projectDir, '.design', 'assets', key),
        ].filter(Boolean);
        const found = candidates.find((file) => fs.existsSync(file));
        if (found)
        {
            out.set(id, found);
        }
    }
    return out;
}

function harness(params)
{
    const file = params.get('file') ?? '';
    const width = Number(params.get('w')) || 1440;
    const height = Number(params.get('h')) || 900;
    const src = file.split('/').map(encodeURIComponent).join('/');
    return '<!doctype html><html><head><meta charset="utf-8"><title>board</title>'
        + '<style>html,body{margin:0;background:#fff}iframe{display:block;border:0}</style></head>'
        + `<body><iframe id="board" src="/${src}" style="width:${width}px;height:${height}px"></iframe></body></html>`;
}

function send(res, status, type, body)
{
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
}

export function startServer(canvasRoot, blobs)
{
    const root = path.resolve(canvasRoot);
    const server = http.createServer((req, res) =>
    {
        const url = new URL(req.url, 'http://localhost');
        let pathname;
        try
        {
            pathname = decodeURIComponent(url.pathname);
        }
        catch
        {
            send(res, 400, 'text/plain', 'malformed path');
            return;
        }
        if (pathname === '/__board')
        {
            send(res, 200, TYPES['.html'], harness(url.searchParams));
            return;
        }
        if (pathname.endsWith('/support.js'))
        {
            send(res, 200, TYPES['.js'], fs.readFileSync(RUNTIME_FILE));
            return;
        }
        const blob = /^\/_blob\/([^/]+)$/.exec(pathname);
        if (blob)
        {
            const file = blobs.get(blob[1]);
            if (!file)
            {
                send(res, 404, 'text/plain', 'no local file for this blob: add it to manifest.assets');
                return;
            }
            send(res, 200, TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', fs.readFileSync(file));
            return;
        }
        const file = path.resolve(root, '.' + pathname);
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory())
        {
            send(res, 404, 'text/plain', 'not found');
            return;
        }
        send(res, 200, TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', fs.readFileSync(file));
    });
    return new Promise((resolve, reject) =>
    {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () =>
        {
            const { port } = server.address();
            resolve({
                origin: `http://127.0.0.1:${port}`,
                close: () => new Promise((done) =>
                {
                    server.close(() => done());
                    server.closeAllConnections();
                }),
            });
        });
    });
}
