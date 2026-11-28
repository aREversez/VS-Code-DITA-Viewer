import * as nodePath from 'path';
import type { PathOps } from '../../src/platform';

// The two flavours of path the reference tools are tested against, built from Node's own
// POSIX and Windows implementations so either one runs on any machine: `linux` is
// case-sensitive, `win32` is not (backslashes, drive letters, case-insensitive keys).
export const linux: PathOps = { ...nodePath.posix, caseSensitive: true } as unknown as PathOps;
export const win32: PathOps = { ...nodePath.win32, caseSensitive: false } as unknown as PathOps;
