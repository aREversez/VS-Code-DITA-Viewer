// Editor integration with the command-line tools: dita-check.json, the installed tool, its report, dita-mcp.

import * as assert from 'assert';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { delimiter, dirname, join } from 'path';
import { ditavalForMap, findConfigFile, isWithin, parseConfig } from '../../editor/ditaCheckConfig';
import { checkInvocation, parseReport, runCheck } from '../../editor/ditaCheckRun';
import { mcpServerSpec } from '../../editor/ditaMcpServer';
import { findNode, locateTool } from '../../editor/ditaToolLocator';
import { isExecutionCommandAllowed } from '../../editor/workspaceTrust';

let tmp: string;
const write = (rel: string, text: string): string => {
  const file = join(tmp, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
};
/** A package as npm installs it. */
const install = (modules: string, name: string, script = ''): string => {
  write(join(modules, name, 'package.json'), JSON.stringify({ name, version: '9.8.7', bin: { [name]: './dist/cli.js' } }));
  return write(join(modules, name, 'dist', 'cli.js'), script);
};
const nodeEnv = { PATH: dirname(process.execPath) };

beforeEach(() => {
  tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dita-integration-')));
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe('dita-check.json as the editor reads it', () => {
  const text = JSON.stringify({ root: '..', maps: ['a.ditamap', { map: 'b.ditamap', ditaval: 'b.ditaval' }], checks: {}, aKeyOfALaterVersion: 1 });

  it('takes maps, DITAVALs and root relative to the file, ignoring other keys', () => {
    const config = parseConfig(`\uFEFF${text}`, join(tmp, 'docs', 'dita-check.json'));
    assert.strictEqual(config.root, tmp);
    assert.deepStrictEqual(config.maps, [
      { map: join(tmp, 'docs', 'a.ditamap') },
      { map: join(tmp, 'docs', 'b.ditamap'), ditaval: join(tmp, 'docs', 'b.ditaval') },
    ]);
  });

  it('gives a listed map its DITAVAL, matching names as the file system does', () => {
    const config = parseConfig(text, join(tmp, 'dita-check.json'));
    assert.strictEqual(ditavalForMap(config, join(tmp, 'b.ditamap'), true), join(tmp, 'b.ditaval'));
    assert.strictEqual(ditavalForMap(config, join(tmp, 'a.ditamap'), true), undefined);
    assert.strictEqual(ditavalForMap(config, join(tmp, 'B.ditamap'), true), undefined);
    assert.strictEqual(ditavalForMap(config, join(tmp, 'B.ditamap'), false), join(tmp, 'b.ditaval'));
  });

  it('refuses malformed JSON and malformed maps, naming the file', () => {
    const file = join(tmp, 'dita-check.json');
    for (const bad of ['{', '[]', '{"maps":"a"}', '{"maps":[{"ditaval":"x"}]}', '{"root":5}']) {
      assert.throws(() => parseConfig(bad, file), (e: Error) => e.message.startsWith(`${file}: `), bad);
    }
  });

  it('is found from the map upwards, not above the workspace folder', () => {
    const file = write('ws/dita-check.json', '{}');
    write('dita-check.json', '{}');
    assert.strictEqual(findConfigFile(join(tmp, 'ws', 'a', 'b'), join(tmp, 'ws')), file);
    rmSync(file);
    assert.strictEqual(findConfigFile(join(tmp, 'ws', 'a'), join(tmp, 'ws')), undefined);
    // outside any workspace folder: that folder only
    assert.strictEqual(findConfigFile(join(tmp, 'ws'), undefined), undefined);
  });

  it('does not treat a path on another Windows drive as inside', function () {
    if (process.platform !== 'win32') this.skip();
    assert.strictEqual(isWithin('C:\\ws', 'D:\\proj'), false);
    assert.strictEqual(isWithin('C:\\ws', 'C:\\ws\\a'), true);
    assert.strictEqual(isWithin('C:\\WS', 'c:\\ws\\a'), true);
  });
});

describe('finding an installed tool', () => {
  it('takes the project copy, and nothing above the stop folder', () => {
    const script = install('ws/node_modules', 'dita-check');
    const found = locateTool('dita-check', { startDir: join(tmp, 'ws', 'docs'), stopDir: join(tmp, 'ws'), env: {} });
    assert.deepStrictEqual(found, { script, version: '9.8.7' });
    assert.strictEqual(locateTool('dita-check', { startDir: join(tmp, 'ws', 'docs'), stopDir: join(tmp, 'ws', 'docs'), env: {} }), undefined);
  });

  it('follows a POSIX global command on PATH, as npm links it', function () {
    const script = install('global/lib/node_modules', 'dita-check');
    mkdirSync(join(tmp, 'global', 'bin'), { recursive: true });
    try {
      symlinkSync(script, join(tmp, 'global', 'bin', 'dita-check'));
    } catch {
      this.skip(); // no symlink permission (Windows without developer mode)
    }
    chmodSync(script, 0o755);
    const posix = locateTool('dita-check', { startDir: tmp, env: { PATH: join(tmp, 'global', 'bin') }, platform: 'linux' });
    assert.strictEqual(posix?.script, script);
  });

  it('finds a Windows .cmd shim on PATH', () => {
    const winScript = install('npm/node_modules', 'dita-check');
    write('npm/dita-check.cmd', '@echo off');
    const windows = locateTool('dita-check', { startDir: tmp, env: { Path: join(tmp, 'npm') }, platform: 'win32' });
    assert.strictEqual(windows?.script, winScript);
  });

  it('uses the setting alone when it is set, and ignores relative paths', () => {
    install('ws/node_modules', 'dita-check');
    const other = install('other', 'dita-check');
    const at = (explicit: string) => locateTool('dita-check', { startDir: join(tmp, 'ws'), explicit, env: {} })?.script;
    assert.strictEqual(at(join(tmp, 'other', 'dita-check')), other);
    assert.strictEqual(at(other), other);
    assert.strictEqual(at(join(tmp, 'missing')), undefined);
    assert.strictEqual(at('other/dita-check'), undefined);
  });

  it('ignores a relative PATH entry, which could be read against the current directory', function () {
    const script = install('global/lib/node_modules', 'dita-check');
    mkdirSync(join(tmp, 'global', 'bin'), { recursive: true });
    try {
      symlinkSync(script, join(tmp, 'global', 'bin', 'dita-check'));
    } catch {
      this.skip(); // no symlink permission (Windows without developer mode)
    }
    // Read the entry from the temp folder itself: Windows has no relative path across drives, and a temp folder
    // may sit on another drive than the repository.
    const cwd = process.cwd();
    process.chdir(tmp);
    try {
      const env = { PATH: ['global/bin', ''].join(delimiter) };
      assert.strictEqual(locateTool('dita-check', { startDir: tmp, env, platform: 'linux' }), undefined);
    } finally {
      process.chdir(cwd);
    }
  });

  it('finds Node on PATH, or at the configured path', () => {
    const node = process.execPath;
    assert.strictEqual(findNode({ PATH: dirname(node), Path: dirname(node) }, process.platform), node);
    assert.strictEqual(findNode({}, process.platform, node), node);
    assert.strictEqual(findNode({}, process.platform, 'relative/node'), undefined);
    assert.strictEqual(findNode({}, process.platform, join(tmp, 'missing-node')), undefined);
  });
});

describe('running dita-check', () => {
  it('passes the root it reads paths against, and the map only when the config lists none', () => {
    const map = write('repo/docs/a.ditamap', '');
    mkdirSync(join(tmp, 'repo', '.git'));
    assert.deepStrictEqual(checkInvocation(undefined, map, tmp), { args: ['--json', '--root', join(tmp, 'repo'), '--', map], cwd: tmp, root: join(tmp, 'repo') });

    const file = join(tmp, 'repo', 'dita-check.json');
    const listed = parseConfig('{"maps":["docs/a.ditamap"]}', file);
    assert.deepStrictEqual(checkInvocation(listed, map, tmp)?.args, ['--json', '--config', file, '--root', join(tmp, 'repo')]);
    assert.deepStrictEqual(checkInvocation(parseConfig('{"root":"docs"}', file), map, tmp)?.args, ['--json', '--config', file, '--root', join(tmp, 'repo', 'docs'), '--', map]);
    assert.strictEqual(checkInvocation(parseConfig('{}', file), undefined, tmp), undefined);
  });

  it('checks a map the config does not list on its own', () => {
    const config = parseConfig('{"maps":["a.ditamap"]}', join(tmp, 'dita-check.json'));
    const other = join(tmp, 'b.ditamap');
    assert.deepStrictEqual(checkInvocation(config, other, tmp, true)?.args.slice(-2), ['--', other]);
    assert.ok(!checkInvocation(config, join(tmp, 'a.ditamap'), tmp, true)?.args.includes('--'));
  });

  it('resolves the report against the root and keeps its scope', () => {
    const report = parseReport(
      '{"findings":[{"file":"docs/a.dita","line":3,"severity":"error","category":"c","message":"m"}],"refused":["../secret.dita"],"scope":{"files":4,"filtered":true},"baseline":{"known":2}}',
      tmp,
    );
    assert.strictEqual(report.findings[0].file, join(tmp, 'docs', 'a.dita'));
    assert.strictEqual(report.known, 2);
    assert.deepStrictEqual(report.refused, ['../secret.dita']);
    assert.deepStrictEqual(report.scope, { files: 4, filtered: true });
    assert.throws(() => parseReport('{"findings":[{}]}', tmp));
    assert.throws(() => parseReport('{}', tmp));
  });

  const run = (script: string) => runCheck(process.execPath, script, { args: [], cwd: tmp, root: tmp }).result;

  it('reads a report from exit 1, and fails with stderr otherwise', async () => {
    const found = write('found.js', 'process.stdout.write(\'{"findings":[]}\'); process.exitCode = 1;');
    assert.deepStrictEqual(await run(found), { findings: [], known: 0, refused: [] });
    await assert.rejects(run(write('refused.js', 'console.error("no such map"); process.exitCode = 2;')), /^Error: no such map$/);
    await assert.rejects(run(write('crash.js', 'throw new Error("boom");')), /boom/);
  });
});

// The UI modules import `vscode`, so the wiring is asserted on source text, as mapCheckWiring.test.ts does.
describe('dita-check command wiring', () => {
  const source = (name: string): string => readFileSync(join(__dirname, '..', '..', '..', 'src', 'editor', name), 'utf8');

  it('asks for workspace trust before anything runs', () => {
    assert.strictEqual(isExecutionCommandAllowed('ditaViewer.runDitaCheck', false), false);
    const ui = source('ditaCheckUi.ts');
    assert.ok(ui.indexOf('ensureCommandAllowed(RUN_CMD)') < ui.indexOf('await runDitaCheck('));
  });

  it('drops a changed file\'s findings, and invalidates the run with the config', () => {
    const ui = source('ditaCheckUi.ts');
    const changed = ui.slice(ui.indexOf('function fileChanged'), ui.indexOf('interface Target'));
    assert.ok(changed.includes('diagnostics?.delete(uri)') && changed.includes('basename(uri.fsPath) === CONFIG_FILE_NAME'));
    assert.ok(changed.includes('configVersion++') && changed.includes('cancelRunning?.()') && changed.includes('diagnostics?.clear()'));
    assert.ok(ui.includes('watcher.onDidChange(fileChanged)') && ui.includes('onDidChangeTextDocument'));
  });

  it('Validate applies the config\'s DITAVAL when none was chosen, and offers an explicit unfiltered run', () => {
    const ui = source('completenessCheckUi.ts');
    assert.ok(ui.includes('if (ditavalFiles.length === 0 && readUseConfigDitaval()) fromConfig = configDitaval(map);'));
    assert.ok(ui.includes("it('useConfigDitaval'") && ui.includes("updateSetting(SETTINGS, 'useConfigDitaval'"));
    assert.ok(ui.includes('announce(map, issues, fromConfig)') && ui.includes('from dita-check.json'));
  });
});

describe('dita-mcp for the editor agents', () => {
  it('starts read-only, held to the folder or the root its config names', () => {
    const script = install('ws/node_modules', 'dita-mcp');
    const folder = join(tmp, 'ws');
    const spec = mcpServerSpec(folder, undefined, nodeEnv);
    assert.deepStrictEqual(spec?.args, [script, '--root', folder]);
    assert.strictEqual(spec?.cwd, folder);
    const config = write('ws/dita-check.json', '{"root":".."}');
    assert.deepStrictEqual(mcpServerSpec(folder, undefined, nodeEnv)?.args, [script, '--root', tmp, '--config', config]);
  });

  it('offers nothing when it is not installed', () => {
    assert.strictEqual(mcpServerSpec(tmp, undefined, nodeEnv), undefined);
  });

  it('is declared in the manifest under the id the code registers', () => {
    const repo = join(__dirname, '..', '..', '..');
    const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
    const source = readFileSync(join(repo, 'src', 'editor', 'ditaMcpRegistration.ts'), 'utf8');
    const id = pkg.contributes.mcpServerDefinitionProviders[0].id;
    assert.ok(source.includes(`'${id}'`));
    assert.ok(!readFileSync(join(repo, 'src', 'editor', 'ditaMcpServer.ts'), 'utf8').includes("'--allow-write'"));
  });
});
