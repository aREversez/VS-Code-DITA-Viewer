// Paths in the reports are relative to the project folder and use "/", so the same report is the same text on
// every machine and operating system. The page `render` writes and its "wrote ..." line hold absolute paths in
// the platform's own form; verify.mjs makes those portable before it compares them with a committed file.

import { relative, sep } from 'node:path';

export function reportPath(base: string, absPath: string): string {
  return relative(base, absPath).split(sep).join('/');
}
