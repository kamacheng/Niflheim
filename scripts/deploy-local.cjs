'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');

function parseVaultArg(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--vault' && argv[i + 1]) return argv[i + 1];
    if (argv[i].startsWith('--vault=')) return argv[i].slice('--vault='.length);
  }
  return process.env.NIFLHEIM_VAULT || '';
}

function parseConfigDirArg(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config-dir' && argv[i + 1]) return argv[i + 1];
    if (argv[i].startsWith('--config-dir=')) return argv[i].slice('--config-dir='.length);
  }
  return process.env.NIFLHEIM_CONFIG_DIR || '.obsidian';
}

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function main() {
  const vault = parseVaultArg(process.argv.slice(2));
  if (!vault) {
    throw new Error('请指定目标库路径：node scripts/deploy-local.cjs --vault <vault-path> 或设置 NIFLHEIM_VAULT。');
  }
  const configDir = parseConfigDirArg(process.argv.slice(2));
  const vaultRoot = path.resolve(vault);
  const obsidianDir = path.join(vaultRoot, configDir);
  if (!fs.existsSync(obsidianDir) || !fs.statSync(obsidianDir).isDirectory()) {
    throw new Error(`未找到 Obsidian 配置目录：${obsidianDir}`);
  }

  const build = spawnSync(process.execPath, [path.join(root, 'build.cjs')], { cwd: root, stdio: 'inherit' });
  if (build.error) throw build.error;
  if (build.status !== 0) process.exit(build.status ?? 1);

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const srcDir = path.join(root, 'dist', manifest.id);
  const destDir = path.join(obsidianDir, 'plugins', manifest.id);
  fs.mkdirSync(destDir, { recursive: true });

  const files = ['main.js', 'manifest.json', 'styles.css'];
  for (const name of files) {
    fs.copyFileSync(path.join(srcDir, name), path.join(destDir, name));
  }

  console.log(`Synced ${manifest.id}@${manifest.version} -> ${destDir}`);
  for (const name of files) {
    console.log(`  ${name}  ${sha256(path.join(destDir, name))}`);
  }
}

main();
