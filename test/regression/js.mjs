// JavaScript runner for the cross-language regression fixture.
//
// Prints a single `FLATTED_RESULT {json}` line so test/regression.mjs can
// collect timings and compare the canonical schema across ports.

import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalize, deepEqual} from '../fixtures/schema.mjs';

const require = createRequire(import.meta.url);
const {parse, stringify} = require('../../cjs');

const HERE = dirname(fileURLToPath(import.meta.url));
const fixture = readFileSync(join(HERE, '../fixtures/regression.json'), 'utf8').trimEnd();
const expected = JSON.parse(
  readFileSync(join(HERE, '../fixtures/regression.schema.json'), 'utf8')
);

const fail = message => {
  console.error(`JavaScript: ${message}`);
  process.exit(1);
};

const value = parse(fixture);
const schema = canonicalize(value);
if (schema.root !== expected.root || !deepEqual(schema.nodes, expected.nodes)) {
  fail('parsed graph does not match the expected schema');
}

const serialized = stringify(value);
if (serialized !== fixture) {
  let at = 0;
  while (at < serialized.length && serialized[at] === fixture[at]) at++;
  fail(`round-trip differs at byte ${at}\nexpected: ${fixture.slice(at, at + 80)}\nactual:   ${serialized.slice(at, at + 80)}`);
}

const iterations = Number(process.env.FLATTED_BENCH_ITERATIONS || 50);
const now = () => Number(process.hrtime.bigint()) / 1e6;

for (let i = 0; i < 3; i++) parse(fixture);
let parseMs = now();
for (let i = 0; i < iterations; i++) parse(fixture);
parseMs = (now() - parseMs) / iterations;

for (let i = 0; i < 3; i++) stringify(value);
let stringifyMs = now();
for (let i = 0; i < iterations; i++) stringify(value);
stringifyMs = (now() - stringifyMs) / iterations;

console.log('FLATTED_RESULT ' + JSON.stringify({
  language: 'JavaScript',
  runtime: process.version,
  parseMs,
  stringifyMs,
  fixtureBytes: Buffer.byteLength(fixture),
  iterations
}));
