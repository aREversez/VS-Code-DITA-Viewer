// An engine: core bound to one Platform, with its own state (DESIGN.md 3.3, 3.4).
//
//   const engine = createEngine({ fs: createMemoryFileSystem(files), path: posixPath });
//   engine.renderTopicXml({ ... });
//
// Each method is the existing function of the same name, run with this engine's
// runtime active. Two engines never share overlays, caches, read roots or
// counters, and neither touches the default runtime the Node entry installs.

import * as api from './surface';
import type { STABLE_RUNTIME } from './apiTiers';
import { RUNTIME_DEPENDENT, type RuntimeDependentName } from './exportKinds';
import type { Platform } from './platform';
import { createRuntime, withRuntime } from './runtime';

// At run time an engine has all 51 methods. `Engine` is typed with the 12 stable ones (apiTiers.ts);
// asInternal(engine) returns the same object typed with all of them (DESIGN.md 5.5).
type StableName = (typeof STABLE_RUNTIME)[number];
type StableEngineName = Extract<RuntimeDependentName, StableName>;
type InternalEngineName = Exclude<RuntimeDependentName, StableName>;
type InternalEngineFunctions = { [K in InternalEngineName]: (typeof api)[K] };

// The stable methods are written out member by member too: a mapped type does not carry the JSDoc of the function it
// maps, so a hover on `engine.renderTopicXml` would show nothing. Each summary is that of the function of the same name
// (scripts/check-core-jsdoc.mjs fails for a member of `Engine` without one). The assertion below fails to compile
// if this list and the stable tier (apiTiers.ts) differ.
/** The functions of an `Engine`: the stable ones. */
export interface EngineFunctions {
  /** The keys visible to one document and their text, read from the ditamaps found above it (up to `options.root`). */
  buildKeyMapForDocument: (typeof api)['buildKeyMapForDocument'];
  /** Key name to value as one root map defines them, its submaps included. Throws when that map cannot be read or parsed. */
  buildKeyMapFromMap: (typeof api)['buildKeyMapFromMap'];
  /** The whole key space for one document: the key values, each key's resource target, and the map files they were read from. */
  buildKeySpaceForDocument: (typeof api)['buildKeySpaceForDocument'];
  /** What is wrong with a source, sorted by position. An empty array means it is well formed and every reference it makes resolves. */
  collectDiagnostics: (typeof api)['collectDiagnostics'];
  /** Lists the referenceable files under a folder, as href strings relative to it, depth-first and up to a soft cap. */
  collectReferenceableFiles: (typeof api)['collectReferenceableFiles'];
  /** True when `target` is `root` itself or somewhere below it. */
  isPathInside: (typeof api)['isPathInside'];
  /** The titles of the files of one crawl, as a reader of that publication meets them. */
  makeCrawlTitleResolver: (typeof api)['makeCrawlTitleResolver'];
  /** Renders a map and every topic it reaches as one HTML page, in reading order. */
  renderBookXml: (typeof api)['renderBookXml'];
  /** Renders the outline of a map (its topicref tree) as HTML, without the content of the topics. */
  renderMapXml: (typeof api)['renderMapXml'];
  /** Renders one topic of a map at a time, together with the navigation of the whole map. */
  renderSiteXml: (typeof api)['renderSiteXml'];
  /** Renders the XML of one topic to HTML, resolving keys, conrefs and images against `docDir`. */
  renderTopicXml: (typeof api)['renderTopicXml'];
  /** Parses one topic and fills in its conref, conkeyref, conrefend and keyref references. */
  resolveTopicXml: (typeof api)['resolveTopicXml'];
  /** Restricts what the reference resolvers may read to `roots`; an undefined or empty list lifts the limit. */
  setReadRoots: (typeof api)['setReadRoots'];
  /** Turns an absolute path into the forward-slashed, document-relative string that completion inserts. */
  toRelativeHref: (typeof api)['toRelativeHref'];
}
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const stableListMatchesTier: Same<keyof EngineFunctions, StableEngineName> = true;
void stableListMatchesTier;

/**
 * The engine a `Platform` gives: the stable rendering, resolving and checking functions bound to that
 * platform's file system and path operations, with state of its own.
 */
export interface Engine extends EngineFunctions {
  /** The platform this engine reads through. */
  readonly platform: Platform;
}

/** The engine with every method typed: the stable ones and the internal ones. */
export interface InternalEngine extends EngineFunctions, InternalEngineFunctions {
  readonly platform: Platform;
}

/**
 * The same engine, typed with its internal methods. Nothing changes at run time. Internal methods may change in
 * any release (DESIGN.md 5.4).
 */
export function asInternal(engine: Engine): InternalEngine {
  return engine as unknown as InternalEngine;
}

/**
 * Creates an `Engine` on a `Platform`. Two engines never share source overlays, caches, read roots or
 * counters.
 */
export function createEngine(platform: Platform): Engine {
  const runtime = createRuntime(platform);
  const engine: Record<string, unknown> = { platform };
  for (const name of RUNTIME_DEPENDENT) {
    const fn = api[name] as (...args: unknown[]) => unknown;
    engine[name] = (...args: unknown[]) => withRuntime(runtime, () => fn(...args));
  }
  return engine as unknown as Engine;
}
