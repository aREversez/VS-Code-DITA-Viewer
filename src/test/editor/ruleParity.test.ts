import * as assert from 'assert';
import { readFileSync, readdirSync } from 'fs';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { CompletenessOptions, DEFAULT_COMPLETENESS_OPTIONS } from '@dita-viewer/core';
import { collectExtensionFindings, collectScenarioFindings, NormalizedFinding } from './completenessHarness';

// The fixture ships with @dita-viewer/core (the workspace core here, the exact pin in dita-tools), so the
// rules and the expectations always belong to the same core version. There is no second copy to keep in sync;
// see packages/core/CHECK-PARITY.md.
const coreRequire = createRequire(__filename);
const fixtureDir = dirname(coreRequire.resolve('@dita-viewer/core/fixtures/rule-parity/expected.json'));

// The same options the CLI's `dita-check` uses by default (CHECK_OPTIONS in dita-project): the core defaults
// plus duplicate topic ids and duplicate keys — CHECK_PRESETS.build.
const PARITY_OPTIONS: CompletenessOptions = {
  ...DEFAULT_COMPLETENESS_OPTIONS,
  checkDuplicateTopicIds: true,
  reportDuplicateKeys: true,
};

interface Expected {
  file: string;
  line: number;
  severity: string;
  category: string;
  message: string;
}

const expected = JSON.parse(readFileSync(join(fixtureDir, 'expected.json'), 'utf8')) as Record<'plain' | 'filtered', Expected[]>;

const shape = (f: NormalizedFinding): Expected => ({
  file: f.file, line: f.line, severity: f.severity, category: f.category, message: f.message,
});

describe('shared rule-parity fixture', () => {
  it('reports the expected findings with no DITAVAL', async () => {
    const found = await collectExtensionFindings(fixtureDir, {
      rootMap: 'guide.ditamap',
      settings: { options: PARITY_OPTIONS },
    });
    assert.deepStrictEqual(found.map(shape), expected.plain);
  });

  it('reports the expected findings with hide.ditaval', async () => {
    const found = await collectExtensionFindings(fixtureDir, {
      rootMap: 'guide.ditamap',
      settings: { options: PARITY_OPTIONS, ditavalFiles: ['hide.ditaval'] },
    });
    assert.deepStrictEqual(found.map(shape), expected.filtered);
  });

  // Each scenario locks one orchestration semantics both products share: publication-scoped duplicates,
  // unreadable files, UTF-16 decoding, profiling preferences, several DITAVAL files, case-strict names.
  for (const name of readdirSync(join(fixtureDir, 'scenarios')).sort()) {
    it(`scenario ${name}: reports the locked findings`, async () => {
      const dir = join(fixtureDir, 'scenarios', name);
      const locked = JSON.parse(readFileSync(join(dir, 'expected.json'), 'utf8')) as Expected[];
      const found = await collectScenarioFindings(dir);
      assert.deepStrictEqual(found.map(shape), locked);
    });
  }

  it('rejects a scenario that names no maps with a clear error', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dita-parity-'));
    try {
      await writeFile(join(dir, 'scenario.json'), JSON.stringify({ maps: [], config: { preset: 'build' } }));
      await assert.rejects(collectScenarioFindings(dir), /names no maps/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
