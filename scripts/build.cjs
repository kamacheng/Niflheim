'use strict';

const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const plugin = 'plugins/niflheim-companion';
const theme = 'themes/Niflheim';
const dist = path.join(root, 'dist');
const version = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
  throw new Error('VERSION must contain a release version in X.Y.Z format.');
}

// VERSION is authoritative. Keep npm and Obsidian metadata in sync on every build.
function syncVersion(relative) {
  const file = path.join(root, relative);
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  const packageRoot = metadata.packages?.[''];
  if (metadata.version === version && (!packageRoot || packageRoot.version === version)) return;
  metadata.version = version;
  if (packageRoot) packageRoot.version = version;
  fs.writeFileSync(file, JSON.stringify(metadata, null, 2) + '\n');
}

for (const name of ['package.json', 'package-lock.json', plugin + '/manifest.json', theme + '/manifest.json']) {
  syncVersion(name);
}

const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
execFileSync(process.execPath, ['build.cjs'], { cwd: path.join(root, plugin), stdio: 'inherit' });
execFileSync(python, ['build.py'], { cwd: path.join(root, theme), stdio: 'inherit' });

const artifacts = [
  plugin + '/main.js', plugin + '/manifest.json', plugin + '/styles.css',
  theme + '/LICENSE', theme + '/manifest.json', theme + '/theme.css'
];
const outputs = artifacts.map(name => [name, fs.readFileSync(path.join(root, name))]);

// Only replace the project's generated dist folder. Never follow a link or junction.
if (fs.existsSync(dist)) {
  if (!fs.lstatSync(dist).isDirectory() ||
      fs.realpathSync(dist) !== path.join(fs.realpathSync(root), 'dist')) {
    throw new Error('Refusing to replace a redirected dist directory.');
  }
  fs.rmSync(dist, { recursive: true });
}

const files = {};
for (const [name, bytes] of outputs) {
  const target = path.join(dist, name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
  files[name] = createHash('sha256').update(bytes).digest('hex');
}
fs.writeFileSync(path.join(dist, 'checksums.json'), JSON.stringify({ version, files }, null, 2) + '\n');
console.log('Built Niflheim ' + version + ' with ' + outputs.length + ' files in dist/');
