// An engine: core bound to one Platform, with its own state (DESIGN.md 3.3, 3.4).
//
//   const engine = createEngine({ fs: createMemoryFileSystem(files), path: posixPath });
//   engine.renderTopicXml({ ... });
//
// Each method is the existing function of the same name, run with this engine's
// runtime active. Two engines never share overlays, caches, read roots or
// counters, and neither touches the default runtime the Node entry installs.

import * as api from './api';
import type { STABLE_RUNTIME } from './apiTiers';
import { RUNTIME_DEPENDENT, type RuntimeDependentName } from './exportKinds';
import type { Platform } from './platform';
import { createRuntime, withRuntime } from './runtime';

// An engine has all 50 methods; 11 of them are stable (apiTiers.ts) and the other 39 are internal (DESIGN.md 5.5).
// The 39 stay on the type for one more release, tagged @deprecated; asInternal(engine) returns the same object
// typed with all of them, untagged. At run time nothing differs.
type StableName = (typeof STABLE_RUNTIME)[number];
type StableEngineName = Extract<RuntimeDependentName, StableName>;
type InternalEngineName = Exclude<RuntimeDependentName, StableName>;
type InternalEngineFunctions = { [K in InternalEngineName]: (typeof api)[K] };

// The stable methods are written out member by member too: a mapped type does not carry the JSDoc of the function it
// maps, so a hover on `engine.renderTopicXml` would show nothing. Each summary is that of the function of the same name
// (scripts/check-core-jsdoc.mjs fails for a stable member of `Engine` without one). The assertion below fails to compile
// if this list and the stable tier (apiTiers.ts) differ.
interface StableEngineFunctions {
  /** The keys visible to one document and their text, read from the ditamaps found above it (up to `options.root`). */
  buildKeyMapForDocument: (typeof api)['buildKeyMapForDocument'];
  /** The whole key space for one document: the key values, each key's resource target, and the map files they were read from. */
  buildKeySpaceForDocument: (typeof api)['buildKeySpaceForDocument'];
  /** What is wrong with a source, sorted by position. An empty array means it is well formed and every reference it makes resolves. */
  collectDiagnostics: (typeof api)['collectDiagnostics'];
  /** Lists the referenceable files under a folder, as href strings relative to it, depth-first and up to a soft cap. */
  collectReferenceableFiles: (typeof api)['collectReferenceableFiles'];
  /** True when `target` is `root` itself or somewhere below it. */
  isPathInside: (typeof api)['isPathInside'];
  /** Renders a map and every topic it reaches as one HTML page, in reading order. */
  renderBookXml: (typeof api)['renderBookXml'];
  /** Renders the outline of a map (its topicref tree) as HTML, without the content of the topics. */
  renderMapXml: (typeof api)['renderMapXml'];
  /** Renders one topic of a map at a time, together with the navigation of the whole map. */
  renderSiteXml: (typeof api)['renderSiteXml'];
  /** Renders the XML of one topic to HTML, resolving keys, conrefs and images against `docDir`. */
  renderTopicXml: (typeof api)['renderTopicXml'];
  /** Restricts what the reference resolvers may read to `roots`; an undefined or empty list lifts the limit. */
  setReadRoots: (typeof api)['setReadRoots'];
  /** Turns an absolute path into the forward-slashed, document-relative string that completion inserts. */
  toRelativeHref: (typeof api)['toRelativeHref'];
}
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const stableListMatchesTier: Same<keyof StableEngineFunctions, StableEngineName> = true;
void stableListMatchesTier;

// Written out member by member because a mapped type cannot carry a JSDoc tag per member.
// test/deprecations.test.ts fails if a name is missing here, or listed here that is stable.
interface DeprecatedEngineFunctions {
  /** @deprecated Use asInternal(engine).buildKeySpace, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  buildKeySpace: InternalEngineFunctions['buildKeySpace'];
  /** @deprecated Use asInternal(engine).buildRenderContext, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  buildRenderContext: InternalEngineFunctions['buildRenderContext'];
  /** @deprecated Use asInternal(engine).clearAllSourceOverlays, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  clearAllSourceOverlays: InternalEngineFunctions['clearAllSourceOverlays'];
  /** @deprecated Use asInternal(engine).clearImageDimensionsCache, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  clearImageDimensionsCache: InternalEngineFunctions['clearImageDimensionsCache'];
  /** @deprecated Use asInternal(engine).clearSourceOverlay, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  clearSourceOverlay: InternalEngineFunctions['clearSourceOverlay'];
  /** @deprecated Use asInternal(engine).clearTopicRenderCache, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  clearTopicRenderCache: InternalEngineFunctions['clearTopicRenderCache'];
  /** @deprecated Use asInternal(engine).collectDitamapFilesUpward, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  collectDitamapFilesUpward: InternalEngineFunctions['collectDitamapFilesUpward'];
  /** @deprecated Use asInternal(engine).collectDitamapRefs, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  collectDitamapRefs: InternalEngineFunctions['collectDitamapRefs'];
  /** @deprecated Use asInternal(engine).collectMapEntries, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  collectMapEntries: InternalEngineFunctions['collectMapEntries'];
  /** @deprecated Use asInternal(engine).collectMapKeys, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  collectMapKeys: InternalEngineFunctions['collectMapKeys'];
  /** @deprecated Use asInternal(engine).dependsOn, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  dependsOn: InternalEngineFunctions['dependsOn'];
  /** @deprecated Use asInternal(engine).expandDitamapRefs, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  expandDitamapRefs: InternalEngineFunctions['expandDitamapRefs'];
  /** @deprecated Use asInternal(engine).getTopicScopeChains, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  getTopicScopeChains: InternalEngineFunctions['getTopicScopeChains'];
  /** @deprecated Use asInternal(engine).isDitamapRef, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  isDitamapRef: InternalEngineFunctions['isDitamapRef'];
  /** @deprecated Use asInternal(engine).isInsideAny, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  isInsideAny: InternalEngineFunctions['isInsideAny'];
  /** @deprecated Use asInternal(engine).isKeyContextAvailable, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  isKeyContextAvailable: InternalEngineFunctions['isKeyContextAvailable'];
  /** @deprecated Use asInternal(engine).isReadAllowed, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  isReadAllowed: InternalEngineFunctions['isReadAllowed'];
  /** @deprecated Use asInternal(engine).keySourceMaps, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  keySourceMaps: InternalEngineFunctions['keySourceMaps'];
  /** @deprecated Use asInternal(engine).makeConrefRangeResolver, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  makeConrefRangeResolver: InternalEngineFunctions['makeConrefRangeResolver'];
  /** @deprecated Use asInternal(engine).makeConrefResolver, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  makeConrefResolver: InternalEngineFunctions['makeConrefResolver'];
  /** @deprecated Use asInternal(engine).makeFileCache, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  makeFileCache: InternalEngineFunctions['makeFileCache'];
  /** @deprecated Use asInternal(engine).makeFileTitleResolver, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  makeFileTitleResolver: InternalEngineFunctions['makeFileTitleResolver'];
  /** @deprecated Use asInternal(engine).makeIsInCurrentBook, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  makeIsInCurrentBook: InternalEngineFunctions['makeIsInCurrentBook'];
  /** @deprecated Use asInternal(engine).makeRefErrorResolver, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  makeRefErrorResolver: InternalEngineFunctions['makeRefErrorResolver'];
  /** @deprecated Use asInternal(engine).noteSourceDependencies, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  noteSourceDependencies: InternalEngineFunctions['noteSourceDependencies'];
  /** @deprecated Use asInternal(engine).readImageDimensions, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  readImageDimensions: InternalEngineFunctions['readImageDimensions'];
  /** @deprecated Use asInternal(engine).readSourceText, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  readSourceText: InternalEngineFunctions['readSourceText'];
  /** @deprecated Use asInternal(engine).renderDocument, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  renderDocument: InternalEngineFunctions['renderDocument'];
  /** @deprecated Use asInternal(engine).renderElement, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  renderElement: InternalEngineFunctions['renderElement'];
  /** @deprecated Use asInternal(engine).renderTopicCached, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  renderTopicCached: InternalEngineFunctions['renderTopicCached'];
  /** @deprecated Use asInternal(engine).renderTopicToHtml, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  renderTopicToHtml: InternalEngineFunctions['renderTopicToHtml'];
  /** @deprecated Use asInternal(engine).setSourceOverlay, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  setSourceOverlay: InternalEngineFunctions['setSourceOverlay'];
  /** @deprecated Use asInternal(engine).setTopicRenderCacheBudgetForTesting, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  setTopicRenderCacheBudgetForTesting: InternalEngineFunctions['setTopicRenderCacheBudgetForTesting'];
  /** @deprecated Use asInternal(engine).sourceOverlaySize, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  sourceOverlaySize: InternalEngineFunctions['sourceOverlaySize'];
  /** @deprecated Use asInternal(engine).sourceStamp, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  sourceStamp: InternalEngineFunctions['sourceStamp'];
  /** @deprecated Use asInternal(engine).stampFiles, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  stampFiles: InternalEngineFunctions['stampFiles'];
  /** @deprecated Use asInternal(engine).topicRenderCacheBytesHeld, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  topicRenderCacheBytesHeld: InternalEngineFunctions['topicRenderCacheBytesHeld'];
  /** @deprecated Use asInternal(engine).topicRenderCacheSize, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  topicRenderCacheSize: InternalEngineFunctions['topicRenderCacheSize'];
  /** @deprecated Use asInternal(engine).trackSourceReads, from '@dita-viewer/core/portable/internal'. It leaves the Engine type in 0.7.0. */
  trackSourceReads: InternalEngineFunctions['trackSourceReads'];
}

/** The functions of an `Engine`: the stable ones, and the deprecated ones that leave the type in 0.7.0. */
export type EngineFunctions = StableEngineFunctions & DeprecatedEngineFunctions;

/**
 * The engine a `Platform` gives: the stable rendering, resolving and checking functions bound to that
 * platform's file system and path operations, with state of its own.
 */
export interface Engine extends EngineFunctions {
  /** The platform this engine reads through. */
  readonly platform: Platform;
}

/** The engine with every method typed and none tagged: the stable ones and the internal ones. */
export interface InternalEngine extends StableEngineFunctions, InternalEngineFunctions {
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
