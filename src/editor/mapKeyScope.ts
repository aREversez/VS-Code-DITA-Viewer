// Which document's key space the map-membership index resolves keys against.
// Pure of vscode so the sharing rule can be unit-tested.
//
// buildKeyMap(docUri) walks every ancestor directory of docUri and collects
// all ditamaps below them. For any map in a workspace folder that walk ends up
// covering the whole folder, so building a separate key map per map directory
// repeats the same expensive scan many times over (tens of seconds when a
// workspace has hundreds of maps). One key map per folder is enough.

import { join } from 'path';

/**
 * The document whose key space serves `mapPath`: the key context map when one
 * is set, otherwise a stand-in document directly inside the containing
 * workspace folder, otherwise the map itself.
 *
 * buildKeyMap takes a DOCUMENT and walks up from its directory. The folder
 * itself would start the walk one level above the workspace root, outside the
 * walk's bounds, and find no maps at all (an empty key space, quickly).
 */
export function keySpaceDocument(mapPath: string, contextMap: string | undefined, workspaceFolder: string | undefined): string {
  if (contextMap !== undefined) return contextMap;
  return workspaceFolder === undefined ? mapPath : join(workspaceFolder, '.key-space');
}
