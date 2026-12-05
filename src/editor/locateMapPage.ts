import type { PathKey } from './mapMembershipIndex';

/**
 * The manifest's own spelling of a topic's path. Site mode compares pages by
 * exact string, and the map's href may spell the file differently (case,
 * separators) from the editor's uri; the given path is kept when the manifest
 * has no such file, which the renderer answers with the first topic.
 */
export function sitePageFor(entries: readonly { absPath: string }[], topicPath: string, key: PathKey): string {
  return manifestPageFor(entries, topicPath, key) ?? topicPath;
}

/** The manifest's spelling of a topic's path, or undefined when the manifest does not have the file ("preview follows source" must tell the two apart). */
export function manifestPageFor(entries: readonly { absPath: string }[], topicPath: string, key: PathKey): string | undefined {
  const wanted = key(topicPath);
  return entries.find((e) => key(e.absPath) === wanted)?.absPath;
}
