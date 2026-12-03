// Installs the Node platform as the default runtime, once per process.
//
// Both Node-installing entries (index.ts and internal.ts) import this module for the side effect. It is a
// module of its own so that importing both entries runs the install once: a second install would replace the
// default runtime and drop what the first one's state holds (source overlays, caches, read roots).

import { nodePlatform } from './node/nodePlatform';
import { createRuntime, setDefaultRuntime } from './runtime';

setDefaultRuntime(createRuntime(nodePlatform));
