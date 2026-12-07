import * as assert from 'assert';
import { readFileSync } from 'fs';
import { join } from 'path';
import { manifestPageFor, sitePageFor } from '../../editor/locateMapPage';

// dist-test/test/editor -> repo root is three levels up. The provider and the
// topic script import `vscode`, so their wiring is asserted on the source text.
const root = join(__dirname, '..', '..', '..');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');

describe('Locate in Map', () => {
  it('hands site view the manifest\'s own spelling of the topic path', () => {
    const entries = [{ absPath: '/m/Topics/Intro.dita' }];
    const key = (p: string): string => p.toLowerCase();
    assert.strictEqual(sitePageFor(entries, '/m/topics/intro.dita', key), '/m/Topics/Intro.dita');
    assert.strictEqual(sitePageFor(entries, '/m/other.dita', key), '/m/other.dita');
  });

  it('tells a file the manifest has from one it does not (the reverse sync needs the difference)', () => {
    const entries = [{ absPath: '/m/Topics/Intro.dita' }];
    const key = (p: string): string => p.toLowerCase();
    assert.strictEqual(manifestPageFor(entries, '/m/topics/intro.dita', key), '/m/Topics/Intro.dita');
    assert.strictEqual(manifestPageFor(entries, '/m/other.dita', key), undefined);
  });

  it('puts the button on the topic toolbar and routes it to the command', () => {
    assert.ok(read('src/editor/webview/topicScript.ts').includes('toolbar.appendChild(locateBtn)'));
    assert.match(read('src/editor/DitaViewerProvider.ts'), /MSG_LOCATE_IN_MAP\)[\s\S]{0,200}'ditaViewer\.locateInMap', document\.uri, webviewPanel\.viewColumn/);
  });

  it('declares both commands for topics only, in the palette and the context menus', () => {
    const { contributes } = JSON.parse(read('package.json'));
    for (const command of ['ditaViewer.locateInMap', 'ditaViewer.locateInAnotherMap']) {
      assert.ok(contributes.commands.some((c: { command: string }) => c.command === command), command);
      for (const menu of ['commandPalette', 'ditaViewer.editorContext', 'explorer/context']) {
        const entry = contributes.menus[menu].find((e: { command?: string }) => e.command === command);
        assert.ok(entry && !entry.when.includes('.ditamap'), `${command} in ${menu}`);
      }
    }
  });
});
