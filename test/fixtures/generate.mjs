// Generates the cross-language regression fixture.
//
// JS is the reference implementation, so the payload is produced by the JS
// build (`cjs`) and stored next to the canonical "schema" (the graph shape with
// object keys sorted and shared references kept as ids). Every other port must
// parse this exact payload, rebuild the exact same graph, and serialize it back
// to the exact same bytes.
//
// Run with: node test/fixtures/generate.mjs
// Check only: node test/fixtures/generate.mjs --check

import {createRequire} from 'node:module';
import {writeFileSync, readFileSync, existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalize, stats} from './schema.mjs';

const require = createRequire(import.meta.url);
const {parse, stringify} = require('../../cjs');

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, 'regression.json');
const SCHEMA = join(HERE, 'regression.schema.json');

// Assign entries in sorted order so object key order is stable in every
// language (Go maps sort keys while serializing, the others preserve order).
const object = entries => {
  const output = {};
  for (const [key, value] of entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    output[key] = value;
  }
  return output;
};

const DEEP = 512;
const WIDE = 256;
const OBJECTS = 160;
const STRINGS = 256;

const build = () => {
  // A node reused from many places. It also points back at itself.
  const shared = {};
  const sharedEntries = [
    ['id', 'shared-node'],
    ['label', 'reused across the graph'],
    ['self', shared],
    ['tags', ['alpha', 'beta', 'alpha', 'gamma']],
    ['visits', 7]
  ];
  for (const [key, value] of sharedEntries) shared[key] = value;

  // A deep chain: object -> next -> object -> ... -> leaf.
  let deep = object([
    ['kind', 'leaf'],
    ['level', 0],
    ['value', 'terminal']
  ]);
  for (let level = 1; level <= DEEP; level++) {
    deep = object([
      ['kind', 'node'],
      ['level', level],
      ['next', deep],
      ['parity', level % 2 ? 'odd' : 'even']
    ]);
  }

  // Root is created early so cycles can point at it.
  const root = {};

  const cycle = object([
    ['back', root],
    ['label', 'cycle-to-root'],
    ['shared', shared]
  ]);

  // Wide arrays with shared and nested values, plus a couple of cycles.
  const arrays = [];
  for (let i = 0; i < WIDE; i++) {
    const nested = object([
      ['depth', (i % 5) + 1],
      ['id', i],
      ['label', `nested-${i}`]
    ]);
    arrays.push(object([
      ['even', i % 2 === 0],
      ['id', i],
      ['nested', nested],
      ['shared', shared],
      ['values', [i, i + 1, i * 2, `value-${i % 16}`]]
    ]));
  }
  // A back reference from the wide array into the root, and a self reference.
  arrays.push(root);
  arrays.push(arrays);

  const objects = [];
  for (let i = 0; i < OBJECTS; i++) {
    objects.push(object([
      ['id', i],
      ['label', `object-${i}`],
      ['nested', object([
        ['index', i],
        ['shared', shared],
        ['values', [true, false, null, i]]
      ])],
      ['shared', shared]
    ]));
  }

  const strings = [];
  for (let i = 0; i < STRINGS; i++) {
    // Repeated values exercise string deduplication, the rest unique values.
    strings.push(i % 4 === 0 ? 'repeat-me' : `string-${i}`);
  }
  strings.push('quote " inside');
  strings.push('backslash \\ inside');
  strings.push('line\nbreak');
  strings.push('tab\tchar');

  const numbers = [
    0, 1, -1, 42, 255, 1024, 65535, 9007199254740991,
    3.5, -12.25, 0.125, 1e-3, 1e3
  ];

  const matrix = [];
  for (let row = 0; row < 40; row++) {
    const cells = [];
    for (let column = 0; column < 20; column++) {
      cells.push(row * 20 + column);
    }
    matrix.push(cells);
  }

  const meta = object([
    ['arrays', WIDE],
    ['deep', DEEP],
    ['matrix', [40, 20]],
    ['name', 'flatted cross-language regression'],
    ['objects', OBJECTS],
    ['strings', STRINGS],
    ['version', 1]
  ]);

  for (const [key, value] of [
    ['arrays', arrays],
    ['cycle', cycle],
    ['deep', deep],
    ['matrix', matrix],
    ['meta', meta],
    ['numbers', numbers],
    ['objects', objects],
    ['self', root],
    ['shared', shared],
    ['strings', strings]
  ]) root[key] = value;

  return root;
};

const value = build();
const fixture = stringify(value);
// The fixture must be a fixed point: parsing it and serializing it again has to
// reproduce the exact same bytes in JS before it is handed to other ports.
if (stringify(parse(fixture)) !== fixture) {
  throw new Error('JS round-trip is not a fixed point');
}

const graph = canonicalize(parse(fixture));
const schema = {
  version: 1,
  fixture: 'regression.json',
  generatedBy: 'test/fixtures/generate.mjs',
  stats: stats(parse(fixture)),
  root: graph.root,
  nodes: graph.nodes
};

const check = process.argv.includes('--check');
// Keep the schema compact: pretty-printing a 500-level graph makes the
// indentation dominate the file (tens of megabytes).
const files = [
  [FIXTURE, fixture + '\n'],
  [SCHEMA, JSON.stringify(schema) + '\n']
];

let stale = false;
for (const [path, contents] of files) {
  if (check) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== contents) {
      stale = true;
      console.error(`stale: ${path}`);
    }
  } else {
    writeFileSync(path, contents);
  }
}

if (check && stale) {
  console.error('Run `node test/fixtures/generate.mjs` to regenerate the fixture.');
  process.exit(1);
}

console.log(JSON.stringify({
  fixtureBytes: Buffer.byteLength(fixture),
  stats: schema.stats
}, null, 2));
