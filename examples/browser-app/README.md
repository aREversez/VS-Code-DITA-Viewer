# browser-app

A page that renders a DITA map from a folder the user picks, in a browser, with `@dita-viewer/core/portable` and no
Node built-in. About 90 lines of TypeScript in `src/app.ts`.

```sh
npm run build        # typecheck, then bundle to dist/ (after `npm ci` at the repository root)
npm start            # http://127.0.0.1:8080/ : pick examples/sample
npm run verify       # Chromium via Playwright; `npx playwright install chromium` once
```

## How it works

Core reads files synchronously and never writes, and a browser cannot read a folder synchronously. So the page does
the two halves apart:

1. `loadFolder(input)` reads the files of an `<input type="file" webkitdirectory>` into a record of absolute POSIX
   path to text (DITA files) or bytes (everything else).
2. `showMap(folder, target)` makes an engine over that record, `createEngine({ fs: createMemoryFileSystem(files),
   path: posixPath })`, builds the key map for the map, renders it with `renderBookXml` and puts the HTML in the page.
   Images are served from the bytes in memory as blob URLs through `toResourceUrl`.

Stable names used: `createEngine`, `createMemoryFileSystem`, `posixPath` (all from `/portable`), and the engine's
`buildKeyMapForDocument` and `renderBookXml`. Colours come from the stylesheet's own fallbacks;
`packages/core/styles/TOKENS.md` lists the custom properties a host can set instead.

## What CI checks

`verify.mjs` serves `dist/`, opens it in Chromium and picks `../sample` through the page's own input, so the loader
is the code under test. It checks that

- the bundle holds no `require` of a Node built-in and no `node:` import (and `build.mjs` fails on one anyway: esbuild
  runs with `platform: "browser"`, and `tsconfig.json` has no Node types);
- the title and the three topic titles are in the DOM, the keyref to `usage.dita` resolved, the image decoded, and the
  stylesheet applies;
- there is no console error, page error or failed request, and no request to anything but the page's own server;
- a folder with no `.ditamap` is reported on the page.

Not tested, on purpose: the real folder picker (Playwright sets the files, the operating system's dialog is not
driven) and any browser other than Chromium. `/portable` has no Node built-in whatever the engine, so a second
browser would add download time and little evidence.

Things to know: a folder pick can be large, and `loadFolder` reads all of it before showing anything; a real
application would read only the files the map reaches. `pickMap` shows the first ditamap that no other one names.
