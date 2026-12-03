#!/usr/bin/env node
// dita-core-cli: what @dita-viewer/core does, from a terminal.
//
//   render <map> --out <dir> [--ditaval <file>]
//   check <map> [--ditaval <file>] [--json]
//   unreferenced <folder> [--map <map>]... [--json]
//   graph <map> [--json]
//
// `check` exits 1 when it reports an error, so it can gate a build.

import { check, graph, render, unreferenced } from './commands';

const USAGE = `usage:
  dita-core-cli render <map> --out <dir> [--ditaval <file>]
  dita-core-cli check <map> [--ditaval <file>] [--json]
  dita-core-cli unreferenced <folder> [--map <map>]... [--json]
  dita-core-cli graph <map> [--json]`;

interface Args {
  command: string;
  positional: string[];
  flags: Map<string, string[]>;
  json: boolean;
}

const VALUE_FLAGS = new Set(['--out', '--ditaval', '--map']);

function parseArgs(argv: string[]): Args {
  const [command = '', ...rest] = argv;
  const flags = new Map<string, string[]>();
  const positional: string[] = [];
  let json = false;
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--json') json = true;
    else if (VALUE_FLAGS.has(a)) {
      const value = rest[++i];
      if (value === undefined) throw new Error(`${a} needs a value`);
      flags.set(a, [...(flags.get(a) ?? []), value]);
    } else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else positional.push(a);
  }
  return { command, positional, flags, json };
}

function one(args: Args, name: string): string | undefined {
  const v = args.flags.get(name);
  if (v && v.length > 1) throw new Error(`${name} given more than once`);
  return v?.[0];
}

function target(args: Args, what: string): string {
  if (args.positional.length !== 1) throw new Error(`${args.command} takes one ${what}`);
  return args.positional[0];
}

function print(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

async function main(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  switch (args.command) {
    case 'render': {
      const out = one(args, '--out');
      if (!out) throw new Error('render needs --out <dir>');
      const r = render(target(args, 'map'), out, one(args, '--ditaval'));
      console.log(`wrote ${r.htmlFile}: ${r.title ?? '(untitled)'}, ${r.topics.length} topic(s)`);
      for (const e of r.excluded) console.log(`${e.topic}: the DITAVAL leaves out ${e.elements} element(s)`);
      return 0;
    }
    case 'check': {
      const findings = await check(target(args, 'map'), one(args, '--ditaval'));
      if (args.json) print(findings);
      else {
        for (const f of findings) console.log(`${f.file}:${f.line}: ${f.severity}: ${f.message} [${f.category}]`);
        console.log(`${findings.length} issue(s)`);
      }
      return findings.some((f) => f.severity === 'error') ? 1 : 0;
    }
    case 'unreferenced': {
      const r = await unreferenced(target(args, 'folder'), args.flags.get('--map') ?? []);
      if (args.json) print(r);
      else {
        for (const f of r.unreferenced) console.log(f);
        console.log(`${r.unreferenced.length} of ${r.scanned} file(s) not referenced`);
      }
      return 0;
    }
    case 'graph': {
      const r = await graph(target(args, 'map'));
      if (args.json) print(r);
      else {
        for (const f of r.files) console.log(`${f.file} (${f.kind}${f.root ? ', root' : ''})` + f.referencedBy.map((b) => `\n  <- ${b}`).join(''));
        console.log(`${r.reachable.length} file(s) reachable from the map`);
      }
      return 0;
    }
    default:
      console.error(USAGE);
      return args.command === '' || args.command === 'help' || args.command === '--help' ? 0 : 2;
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 2;
  },
);
