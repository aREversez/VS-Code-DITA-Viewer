// Regenerate the expected findings of the rule-parity scenarios (packages/core/fixtures/rule-parity/scenarios).
//
// The scenarios are the single source both repositories test against: the extension's production runner and
// dita-check's checkMaps must each produce exactly these findings. This script locks them from core's shared
// executor, the same orchestration both products use; after a deliberate rule change, run it, read the diff,
// and commit it with the CHANGELOG "Output" entry.
//
//   node packages/core/scripts/gen-rule-parity.cjs            rewrite every scenario's expected.json
//   node packages/core/scripts/gen-rule-parity.cjs --check    fail when a committed file differs
//
// Run from the repository root after `npm run build:core`.

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const core = require('../dist/index.js');
const { nodePlatform } = require('../dist/node/index.js');

const scenariosRoot = path.join(__dirname, '..', 'fixtures', 'rule-parity', 'scenarios');
const check = process.argv.includes('--check');

const key = (f) => `${f.file}\t${f.line}\t${f.category}\t${f.severity}\t${f.message}`;
const sorted = (findings) => [...findings].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));

async function runScenario(dir) {
  const scenario = JSON.parse(fs.readFileSync(path.join(dir, 'scenario.json'), 'utf8'));
  const maps = scenario.maps.map((m) => ({
    map: path.resolve(dir, m.map),
    ...(m.ditaval === undefined ? {} : { ditaval: path.resolve(dir, m.ditaval) }),
    given: m.map,
  }));
  const host = core.analysisHostFromFileSystem(nodePlatform);
  const result = await core.runCheckSet({ maps, config: scenario.config, root: dir }, host, {
    conrefCycles: {
      buildKeyMap: (m, f) => core.buildKeyMapFromMap(m, { filter: f }),
      resolveTopic: (input) => core.resolveTopicXml(input),
    },
  });
  return sorted(
    result.findings.map((f) => ({
      file: path.relative(dir, f.file).split(path.sep).join('/'),
      line: f.line,
      severity: f.severity,
      category: f.category,
      message: f.message,
    })),
  );
}

(async () => {
  let failed = false;
  for (const name of fs.readdirSync(scenariosRoot).sort()) {
    const dir = path.join(scenariosRoot, name);
    if (!fs.statSync(dir).isDirectory()) continue;
    const findings = await runScenario(dir);
    const file = path.join(dir, 'expected.json');
    const text = `${JSON.stringify(findings, null, 2)}\n`;
    if (check) {
      const committed = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (committed !== text) {
        failed = true;
        console.error(`${name}: expected.json differs from the run`);
      } else {
        console.log(`${name}: ok (${findings.length} findings)`);
      }
    } else {
      fs.writeFileSync(file, text);
      console.log(`${name}: wrote ${findings.length} findings`);
    }
  }
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
