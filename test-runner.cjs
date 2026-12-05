const path = require('path');
const fs = require('fs');
const { runTests } = require('@vscode/test-electron');

// VS Code saves the window's workspace under the user-data dir, and launching
// with a folder that belongs to a saved multi-root workspace reopens the WHOLE
// workspace instead of just the folder. A manual Dev Host session here once
// added a Temp scratch folder as a second workspace root; every E2E run after
// it started with that (since-deleted) folder restored, and the extension's
// one-watcher-per-workspace-folder pool carried a phantom share that failed the
// preview suite's "one watched folder" assertion. Clearing saved workspaces
// keeps each test launch hermetic: only the folder passed below is opened.
function clearSavedWorkspaces() {
  const workspacesDir = path.join(__dirname, '.vscode-test', 'user-data', 'Workspaces');
  try {
    fs.rmSync(workspacesDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (err) {
    console.warn('Could not clear saved workspaces; a stale entry may restore extra folders:', err);
  }
}

async function main() {
  try {
    clearSavedWorkspaces();
    const extensionDevelopmentPath = path.resolve(__dirname);
    // dist/e2e, and not dist/test: `tsc -p tsconfig.json` (rootDir src, outDir
    // dist) used to emit the UNIT tests to dist/test/<subdir>/*.test.js as a side
    // effect (it is noEmit now, but stale trees remain), and index.ts collects the e2e specs by walking its own directory
    // recursively. Sharing one directory therefore made a stale unit-test build
    // run inside the real VS Code host, against the esbuild output in
    // dist/editor -- where src/test's imports resolve differently and the
    // vscode-API-free assumptions do not hold. Keeping the two outputs apart is
    // what makes "the e2e run tested what I just wrote" true again.
    const extensionTestsPath = path.resolve(__dirname, 'dist/e2e');
    const testWorkspace = path.resolve(__dirname, 'test-dita-file');

    await runTests({
      extensionDevelopmentPath,
      extensionTestsPath,
      // Trust is off by default for a fresh profile; commands that shell out
      // (Compare with Git) stop at the trust gate, which would fail a suite
      // that has nothing to do with trust.
      launchArgs: [testWorkspace, '--disable-extensions', '--disable-workspace-trust'],
    });
  } catch (err) {
    console.error('Test run failed:', err);
    process.exit(1);
  }
}

main();
