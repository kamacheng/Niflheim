'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const readJson = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const readText = file => fs.readFileSync(path.join(root, file), 'utf8');

const manifest = readJson('manifest.json');
const pkg = readJson('package.json');
const lock = readJson('package-lock.json');
const versions = readJson('versions.json');
const versionPattern = /^\d+\.\d+\.\d+$/;

for (const key of ['id', 'name', 'version', 'minAppVersion', 'description', 'author', 'authorUrl']) {
  assert(typeof manifest[key] === 'string' && manifest[key].trim(), `Missing manifest.${key}`);
}
assert(/^[a-z]+(?:-[a-z]+)*$/.test(manifest.id), 'Use a lowercase, hyphenated plugin ID');
assert(!manifest.id.includes('obsidian') && !manifest.id.endsWith('plugin'), 'Invalid plugin ID');
assert(!/obsidian|plugin/i.test(manifest.name), 'Plugin name must not contain Obsidian or Plugin');
assert(versionPattern.test(manifest.version) && versionPattern.test(manifest.minAppVersion), 'Use x.y.z versions');
assert.equal(manifest.isDesktopOnly, true, 'Desktop Node.js/Electron features require isDesktopOnly: true');
assert(manifest.description.length <= 250 && manifest.description.endsWith('.'), 'Use a short description ending in a period');
assert(!/^this\s+(?:is\s+a\s+)?plugin/i.test(manifest.description), 'Description must not start with "This plugin"');
assert.equal(pkg.version, manifest.version, 'Package and manifest versions differ');
assert.equal(lock.version, manifest.version, 'Lockfile version differs');
assert.equal(lock.packages[''].version, manifest.version, 'Lockfile root package version differs');
assert.equal(versions[manifest.version], manifest.minAppVersion, 'Missing versions.json compatibility entry');
assert.equal(pkg.license, 'MIT');
if (process.env.RELEASE_TAG !== undefined) {
  assert.equal(process.env.RELEASE_TAG, manifest.version, 'Release tag must match manifest.version without a v prefix');
}

const license = readText('LICENSE');
assert(license.includes('MIT License') && license.includes(manifest.author), 'LICENSE must include MIT License and author');

for (const name of ['main.js', 'manifest.json', 'styles.css']) {
  const source = fs.readFileSync(path.join(root, name));
  const asset = fs.readFileSync(path.join(root, 'dist', manifest.id, name));
  assert(source.length > 0 && source.equals(asset), `Release asset differs: ${name}`);
}

const bundle = readText('main.js');
assert(!/\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/.test(bundle), 'Bundle must not use unsafe HTML injection APIs');
assert(!/\b(?:eval\s*\(|new\s+Function\b)/.test(bundle), 'Bundle must not use dynamic code evaluation');
assert(!/\bnode:fs\b|\bipcRenderer\b|\bipcMain\b/.test(bundle), 'Bundle must not access raw fs or Electron IPC');

const css = readText('styles.css');
assert(!/@font-face|@import|url\(\s*["']?https?:/i.test(css), 'Stylesheet must not load remote fonts or URLs');
assert(!/!important\b/.test(css), 'Stylesheet must avoid !important');
assert(!/:has\(/.test(css), 'Stylesheet must avoid :has()');

const readme = readText('README.md');
const readmeZh = readText('README.zh-CN.md');
assert(readme.includes('(README.zh-CN.md)'), 'README.md must link to README.zh-CN.md');
assert(readme.includes('## Installation') && readme.includes('## Usage'), 'Keep English Installation and Usage sections discoverable');
assert(readme.includes('saveLocalStorage'), 'README.md must document device-local recent history storage');
assert(readmeZh.includes('(README.md)'), 'README.zh-CN.md must link back to README.md');

console.log(`Release ${manifest.version} validated. Use tag ${manifest.version} (without a v prefix).`);
