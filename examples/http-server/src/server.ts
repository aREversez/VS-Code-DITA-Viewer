#!/usr/bin/env node
// dita-core-http: the files of one folder over HTTP, on node:http only.
//
//   node dist/server.js <folder> [--port <n>]      (port 0, the default, takes a free one)
//
//   /                   the maps in the folder, each linked to its check
//   /topic?path=<file>  the topic rendered, `path` relative to the folder
//   /check?map=<file>   the diagnostics of the map and of every topic it reaches, as JSON
//   /file?path=<file>   an image a topic shows (only image files)
//   /dita-content.css   the stylesheet
//
// A server like this is the place where an author's text meets a filesystem, so there are two guards and
// both are needed. `isPathInside` decides what THIS file may open: every `path` and `map` from a request.
// `setReadRoots` decides what the ENGINE may open on a document's behalf: a `conref`, `conkeyref` or map
// `topicref` written as "../../elsewhere/x.dita" is otherwise read and put in the page. Neither covers the other.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, relative, resolve, sep } from 'node:path';
import {
  analysisHostFromFileSystem,
  buildKeyMapForDocument,
  collectDiagnostics,
  crawlMaps,
  IMAGE_EXT,
  isPathInside,
  renderTopicXml,
  setReadRoots,
} from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';

const host = analysisHostFromFileSystem(nodePlatform);
const css = readFileSync(createRequire(__filename).resolve('@dita-viewer/core/styles/dita-content.css'));
// One entry for every extension IMAGE_EXT admits, so a file that passes the filter is a file a browser can show.
const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.bmp': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff', '.ico': 'image/x-icon', '.emf': 'image/emf',
};
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function createDitaServer(folder: string): Server {
  const root = resolve(folder);
  // The engine's own reads (conref, conkeyref, titles) stay inside the folder. Without this line a topic
  // inside the folder can pull in the text of a file outside it. The boundary is state of the whole process
  // (pathContainment.ts): one process serves one folder. A second createDitaServer here would silently
  // retarget the reads of the first.
  setReadRoots([root]);

  /** The file a request names, or undefined when it is not inside the folder. Never a path from outside. */
  const inside = (name: string | null): string | undefined => {
    if (!name) return undefined;
    const abs = resolve(root, name);
    return isPathInside(root, abs) ? abs : undefined;
  };
  const rel = (abs: string): string => relative(root, abs).split(sep).join('/');
  const send = (res: ServerResponse, code: number, type: string, body: string | Buffer): void => {
    res.writeHead(code, { 'content-type': type, 'x-content-type-options': 'nosniff' }).end(body);
  };
  const html = (res: ServerResponse, code: number, title: string, body: string): void =>
    send(res, code, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><link rel="stylesheet" href="/dita-content.css"><body>${body}</body>`);

  async function route(url: URL, res: ServerResponse): Promise<void> {
    switch (url.pathname) {
      case '/': {
        const maps = readdirSync(root).filter((n) => n.endsWith('.ditamap')).sort();
        return html(res, 200, 'Maps', `<h1>Maps</h1><ul>${maps.map((m) => `<li>${esc(m)} (<a href="/check?map=${encodeURIComponent(m)}">check</a>)</li>`).join('')}</ul>`);
      }
      case '/topic': {
        const file = inside(url.searchParams.get('path'));
        if (!file) return html(res, 403, 'Refused', '<p>That path is outside the folder.</p>');
        if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return html(res, 404, 'Not found', '<p>No such file.</p>');
        const topic = renderTopicXml({
          xml: readFileSync(file, 'utf8'),
          docDir: resolve(file, '..'),
          docFile: file,
          keyMap: buildKeyMapForDocument(file, { root }),
          asWebviewUri: (p) => `/file?path=${encodeURIComponent(rel(resolve(p)))}`,
          headingLevel: 1,
        });
        return topic.error ? html(res, 422, 'Not rendered', `<p>${esc(topic.error)}</p>`) : html(res, 200, topic.title ?? rel(file), topic.html);
      }
      case '/check': {
        const map = inside(url.searchParams.get('map'));
        if (!map) return send(res, 403, 'application/json', '{"error":"outside the folder"}');
        const crawl = await crawlMaps([map], host);
        const files = [...crawl.maps, ...crawl.topics].filter((f) => isPathInside(root, f)).sort();
        const report = files.map((f) => ({
          file: rel(f),
          diagnostics: collectDiagnostics({ xml: readFileSync(f, 'utf8'), absPath: f, keys: buildKeyMapForDocument(f, { root }), isMap: f.endsWith('.ditamap') }),
        }));
        return send(res, 200, 'application/json', JSON.stringify(report, null, 2));
      }
      case '/file': {
        const file = inside(url.searchParams.get('path'));
        if (!file || !IMAGE_EXT.test(file)) return send(res, 403, 'text/plain', 'refused');
        if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return send(res, 404, 'text/plain', 'no such file');
        return send(res, 200, IMAGE_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', readFileSync(file));
      }
      case '/dita-content.css':
        return send(res, 200, 'text/css', css);
      default:
        return html(res, 404, 'Not found', '<p>No such page.</p>');
    }
  }

  return createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    route(url, res).catch((err: unknown) => html(res, 500, 'Error', `<p>${esc(err instanceof Error ? err.message : String(err))}</p>`));
  });
}

if (require.main === module) {
  const [folder, flag, port] = process.argv.slice(2);
  if (!folder || (flag !== undefined && flag !== '--port')) {
    console.error('usage: node dist/server.js <folder> [--port <n>]');
    process.exit(2);
  }
  createDitaServer(folder).listen(Number(port ?? 0), '127.0.0.1', function (this: Server) {
    const a = this.address();
    console.log(`listening on http://127.0.0.1:${typeof a === 'object' && a ? a.port : port}`);
  });
}
