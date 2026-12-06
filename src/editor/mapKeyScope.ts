// Which document's key space the map-membership index resolves keys against.
// Pure of vscode so the sharing rule can be unit-tested.
//
// buildKeyMap(docUri) walks every ancestor directory of docUri and collects
// all ditamaps below them. For any map in a workspace folder that walk ends up
// covering the whole folder, so building a separate key map per map directory
// repeats the same expensive scan many times over (tens of seconds when a
// workspace has hundreds of maps). One key map per folder is enough.

/**
 * The document whose key space serves `mapPath`: the key context map when one
 * is set, otherwise the containing workspace folder, otherwise the map itself.
 */
export function keySpaceDocument(mapPath: string, contextMap: string | undefined, workspaceFolder: string | undefined): string {
  if (contextMap !== undefined) return contextMap;
  return workspaceFolder ?? mapPath;
}
