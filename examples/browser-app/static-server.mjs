// A file server for dist/ and nothing else: three file types, no directory listing, no path outside dist/.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

export function createStaticServer() {
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let requested;
    try {
      requested = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname); // throws on `%zz`
    } catch {
      res.writeHead(400).end('bad request');
      return;
    }
    const file = normalize(join(dist, requested));
    const type = TYPES[file.slice(file.lastIndexOf('.'))];
    if (!file.startsWith(dist + sep) || !type) {
      res.writeHead(404).end('not found');
      return;
    }
    try {
      res.writeHead(200, { 'content-type': type }).end(await readFile(file));
    } catch {
      res.writeHead(404).end('not found');
    }
  });
}
