// Paths in the reports are relative to the project folder and use "/", so the same run gives the same text on
// every machine and operating system. That is what lets CI compare a run with a committed file.

import { relative, sep } from 'node:path';

export function reportPath(base: string, absPath: string): string {
  return relative(base, absPath).split(sep).join('/');
}
