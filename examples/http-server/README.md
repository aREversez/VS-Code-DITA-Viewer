# http-server

The DITA files of one folder over HTTP, on `node:http` only: list the maps, render a topic, return the
diagnostics of a map as JSON. About 100 lines in `src/server.ts`; it needs nothing but Node 20 or later.

```sh
npm run build                          # from this folder, after `npm ci` at the repository root
node dist/server.js ../sample          # port 0 takes a free one; `--port 8080` picks one
```

| Route | What it returns |
| --- | --- |
| `/` | the `.ditamap` files in the folder, each linked to its check |
| `/topic?path=intro.dita` | the topic rendered, `path` relative to the folder |
| `/check?map=guide.ditamap` | `collectDiagnostics` for the map and for every topic it reaches, as JSON |
| `/file?path=images/overview.png` | an image a topic shows (image files only) |
| `/dita-content.css` | the stylesheet |

## Two guards, and why there are two

A server is where an author's text meets a filesystem. This one asks two questions, and neither answers the other:

- **What may this server open?** Every `path` and `map` of a request goes through `isPathInside(root, ...)`.
  `..`, an absolute path, a percent-encoded `..`, a sibling folder that starts with the folder's name, and a
  symlink inside the folder that points out of it are all refused with 403.
- **What may the engine open for a document?** `setReadRoots([root])`. A `conref="../outside/x.dita#id"` in a
  topic that is itself inside the folder is read and inlined by the renderer, and the `path` guard never sees
  it, because the request named only the topic. A map's `topicref` and submap references are the same case.
  With the read roots set, such a target is not read. The
  boundary is process-wide state (`packages/core/src/pathContainment.ts`), so one process serves one folder:
  a second `createDitaServer` in the same process would silently retarget the reads of the first.

Skip the second one and a topic in the folder can print any DITA file on the machine.

## Where each name of the package is used

| Name | File |
| --- | --- |
| `setReadRoots`, `isPathInside` | `server.ts` |
| `buildKeyMapForDocument`, `renderTopicXml` | `server.ts` (`/topic`, `/check`) |
| `collectDiagnostics`, `crawlMaps`, `analysisHostFromFileSystem`, `nodePlatform` (`/node`) | `server.ts` (`/check`) |
| `IMAGE_EXT` | `server.ts` (`/file`) |

Everything is imported from `@dita-viewer/core` and `@dita-viewer/core/node`; nothing from `/internal`.

## What CI checks

`npm run verify` starts the built server on an ephemeral port with a copy of `../sample` as its folder, makes
five requests that must work, and then tries to read a file next to the folder in seven ways, which must all
fail. It is a kill test: it fails when the server does not set the read roots (the conref probe, `leak.dita`)
and when the `path` guard is missing or compares string prefixes (the `..`, absolute, sibling and symlink
probes). The job `examples` in `.github/workflows/test.yml` runs it on every push.

Not covered: Windows path flavours (the examples run on Ubuntu only, see `DESIGN.md` 5.7), and the symlink
probe is skipped on a system that does not let the user create a symlink.

The server is an example of the API, not a hardened web server: no authentication, no limits, plain HTTP on
127.0.0.1.
