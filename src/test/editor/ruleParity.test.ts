import * as assert from 'assert';
import { readFileSync } from 'fs';
import { join } from 'path';
import { CompletenessOptions, DEFAULT_COMPLETENESS_OPTIONS } from '@dita-viewer/core';
import { collectExtensionFindings, NormalizedFinding } from './completenessHarness';

// __dirname is dist-test/test/editor at runtime, so the repo root is three up.
const fixtureDir = join(__dirname, '..', '..', '..', 'test-dita-file', 'rule-parity');

// The same options the CLI's `dita-check` uses by default (CHECK_OPTIONS in dita-project): the core defaults
// plus duplicate topic ids and duplicate keys. The fixture is copied verbatim to
// packages/dita-check/fixtures/rule-parity in dita-tools, where dita-check runs on it with these options.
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
});
