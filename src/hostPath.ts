import { comparablePath } from '@dita-viewer/core/internal';
import { nodePlatform } from '@dita-viewer/core/node';

/**
 * The path operations of the machine the extension host runs on, which is what the
 * moved reference tools (broken references, rename edits, href matching) take
 * instead of a platform name. `caseSensitive` is false on Windows only.
 */
export const hostPath = nodePlatform.path;

/** The key under which two paths of this machine compare equal. */
export const hostPathKey = (p: string): string => comparablePath(p, hostPath.caseSensitive);
