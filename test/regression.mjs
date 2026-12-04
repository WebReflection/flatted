// Cross-language regression runner.
//
// Every port reads test/fixtures/regression.json (produced by the JS
// implementation), rebuilds the same graph, verifies it against the canonical
// schema, serializes it back to the exact same bytes, and reports timings.
// This script runs every available port and prints a comparison table.
//
// Usage:
//   node test/regression.mjs
//   node test/regression.mjs --require-all
//
// Set FLATTED_BENCH_ITERATIONS to change the default number of iterations.

import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const FIXTURE = join(HERE, 'fixtures/regression.json');
const SCHEMA = join(HERE, 'fixtures/regression.schema.json');
const requireAll = process.argv.includes('--require-all');

const which = (candidates, versionArgs = ['--version']) => candidates.find(command => {
  const result = spawnSync(command, versionArgs, {stdio: 'ignore'});
  return !result.error && result.status === 0;
});

const python = which(['python3', 'python']);

const runners = [
  {
    language: 'JavaScript',
    command: process.execPath,
    args: [join(HERE, 'regression/js.mjs')],
    cwd: ROOT
  },
  {
    language: 'Python',
    command: python,
    args: [join(HERE, 'regression/python.py')],
    cwd: ROOT,
    missing: 'python3/python'
  },
  {
    language: 'PHP',
    command: which(['php']),
    args: ['-d', 'xdebug.max_nesting_level=100000', join(HERE, 'regression/php.php')],
    cwd: ROOT,
    missing: 'php'
  },
  {
    language: 'Go',
    command: which(['go'], ['version']),
    args: ['run', './cmd/regression', FIXTURE, SCHEMA],
    cwd: join(ROOT, 'golang'),
    missing: 'go'
  },
  {
    language: 'Rust',
    command: which(['cargo']),
    args: ['run', '--quiet', '--example', 'regression', '--', FIXTURE, SCHEMA],
    cwd: join(ROOT, 'rust'),
    missing: 'cargo'
  }
];

const schema = JSON.parse(readFileSync(SCHEMA, 'utf8'));
const fixture = readFileSync(FIXTURE, 'utf8').trimEnd();
const fixtureBytes = Buffer.byteLength(fixture);
const stats = schema.stats;
const results = [];
const skipped = [];
const failed = [];

for (const runner of runners) {
  if (!runner.command) {
    skipped.push(`${runner.language} (${runner.missing || 'runner'} not found)`);
    continue;
  }

  const started = process.hrtime.bigint();
  const result = spawnSync(runner.command, runner.args, {
    cwd: runner.cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      FLATTED_BENCH_ITERATIONS: process.env.FLATTED_BENCH_ITERATIONS || '50'
    },
    timeout: 10 * 60 * 1000
  });
  const wallMs = Number(process.hrtime.bigint() - started) / 1e6;

  if (result.error) {
    failed.push(`${runner.language}: ${result.error.message}`);
    continue;
  }

  const line = (result.stdout || '')
    .split(/\r?\n/)
    .reverse()
    .find(line => line.startsWith('FLATTED_RESULT '));

  if (result.status !== 0 || !line) {
    const details = (result.stderr || result.stdout || '').trim();
    failed.push(`${runner.language}:${details ? '\n' + details : ` exited with ${result.status}`}`);
    continue;
  }

  let parsed;
  try {
    parsed = JSON.parse(line.slice('FLATTED_RESULT '.length));
  } catch (error) {
    failed.push(`${runner.language}: invalid result line (${error.message})`);
    continue;
  }

  results.push({...parsed, wallMs});
}

const formatNumber = value => value.toFixed(3);
const formatFactor = value => value.toFixed(2) + 'x';
const pad = (value, width, right = false) => {
  const text = String(value);
  return right ? text.padStart(width) : text.padEnd(width);
};

if (results.length > 0) {
  const bestParse = Math.min(...results.map(result => result.parseMs));
  const bestStringify = Math.min(...results.map(result => result.stringifyMs));

  const rows = results.map(result => [
    result.language,
    result.runtime,
    formatNumber(result.parseMs),
    formatFactor(result.parseMs / bestParse),
    formatNumber(result.stringifyMs),
    formatFactor(result.stringifyMs / bestStringify)
  ]);

  const header = [
    'Language',
    'Runtime',
    'Deserialize (ms/op)',
    'vs best',
    'Serialize (ms/op)',
    'vs best'
  ];
  const widths = header.map((value, index) => Math.max(
    value.length,
    ...rows.map(row => String(row[index]).length)
  ));

  const render = row => row
    .map((value, index) => pad(value, widths[index], index >= 2))
    .join('  ');

  console.log('');
  console.log(`Cross-language fixture: ${FIXTURE.replace(ROOT + '/', '')} (${fixtureBytes.toLocaleString()} bytes)`);
  console.log(
    `Graph: ${stats.containers.toLocaleString()} containers ` +
    `(${stats.arrays.toLocaleString()} arrays, ${stats.objects.toLocaleString()} objects), ` +
    `depth ${stats.maxDepth}, ${stats.references.toLocaleString()} shared references`
  );
  console.log('');
  console.log(render(header));
  console.log(widths.map(width => '-'.repeat(width)).join('  '));
  for (const row of rows) console.log(render(row));
  console.log('');

  for (const result of results) {
    console.log(
      `${result.language}: ${result.iterations} iterations, ` +
      `fixture ${result.fixtureBytes.toLocaleString()} bytes, ` +
      `process wall time ${formatNumber(result.wallMs)} ms`
    );
  }
}

if (skipped.length > 0) {
  console.log('');
  for (const entry of skipped) console.log(`skipped ${entry}`);
}

if (failed.length > 0) {
  console.error('');
  for (const entry of failed) console.error(`FAILED ${entry}`);
}

if (requireAll && skipped.length > 0) {
  console.error('');
  console.error(`--require-all: ${skipped.length} port(s) missing`);
  process.exit(1);
}

if (results.length === 0) {
  console.error('');
  console.error('No cross-language runner succeeded.');
  process.exit(1);
}

if (failed.length > 0) process.exit(1);
