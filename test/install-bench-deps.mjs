// Installs the benchmark-only packages listed in test/package.json.
// They deliberately live outside `devDependencies` so the root install and the
// repository dependency graph stay limited to build, test, and production code.

import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { benchDependencies } = JSON.parse(
  readFileSync(join(here, 'package.json'), 'utf8')
);

const specs = Object.entries(benchDependencies).map(
  ([name, version]) => `${name}@${version}`
);

const result = spawnSync(
  'npm',
  [
    'install',
    '--prefix',
    here,
    '--no-save',
    '--no-package-lock',
    '--no-audit',
    '--no-fund',
    ...specs,
  ],
  { stdio: 'inherit', shell: process.platform === 'win32' }
);

if (result.error) throw result.error;
process.exit(result.status ?? 1);
