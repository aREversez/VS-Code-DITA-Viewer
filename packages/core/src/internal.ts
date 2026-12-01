// The internal tier of @dita-viewer/core for Node-compatible hosts (packages/core/DESIGN.md 5.4, 5.5).
//
// Every export of the root entry that src/apiTiers.ts does not list as stable (the list is internalNames.ts),
// the same functions and values. The VS Code viewer is the main client. NOTHING HERE IS COVERED BY THE SEMVER
// POLICY: a name may change or go in any release, so pin the exact version if you import from here.
//
// Like the root entry it installs the Node platform as the default runtime (nodeDefault.ts, once per process).
// Hosts that are not Node use @dita-viewer/core/portable/internal.

import './nodeDefault';

export * from './internalNames';
