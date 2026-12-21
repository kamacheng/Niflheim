'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
function directories(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => path.join(dir, entry.name))
    .sort();
}

const suites = [root, ...directories(path.join(root, 'plugins'))];
const files = [];
for (const suite of suites) {
  const dir = path.join(suite, 'tests');
  if (!fs.existsSync(dir)) continue;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.test.cjs')) files.push(path.join(dir, entry.name));
  }
}
if (!files.length) throw new Error('No test files found.');

const deps = path.resolve(root, process.env.NIFLHEIM_TEST_DEPS || 'node_modules');
const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files.sort()], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, NIFLHEIM_TEST_DEPS: deps }
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
