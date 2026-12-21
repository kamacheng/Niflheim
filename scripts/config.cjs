'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {isDeepStrictEqual: equal} = require('node:util');
const {createHash, randomUUID} = require('node:crypto');
const model = require('../plugins/niflheim-companion/src/settings-model.js');
const toolbar = require('../plugins/niflheim-companion/src/toolbar-model.js');

const id = 'niflheim-companion';
const plugin = 'plugins/' + id;
const theme = 'themes/Niflheim';
const appearanceKeys = ['theme','accentColor','baseFontSize','baseFontSizeAction','textFontFamily',
  'interfaceFontFamily','monospaceFontFamily','showViewHeader','showRibbon'];
const stringify = value => JSON.stringify(value, null, 2) + '\n';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const vaultKey = root => digest(process.platform === 'win32' ? path.resolve(root).toLowerCase() : path.resolve(root));
const read = (file, fallback) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/,'')); }
  catch (err) { if (err.code === 'ENOENT' && fallback !== undefined) return fallback; throw err; }
};
function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error(label + ' 格式无效');
  return value;
}
function writeAtomic(file, bytes) {
  fs.mkdirSync(path.dirname(file), {recursive:true});
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, bytes, {flag:'wx', mode:0o600});
    fs.renameSync(tmp, file);
  } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
}

// Use an allowlist in both directions, including inside saved presets.
function shared(appearance, data) {
  object(appearance, 'appearance.json'); object(data, 'data.json');
  const native = {};
  for (const k of appearanceKeys) {
    const value = appearance[k];
    if (['boolean','string','number'].includes(typeof value)) native[k] = value;
  }
  return {schema:1, appearance:native, companion:{
    ...model.normalizeSettings(data), settingsVersion:2,
    savedPresets:model.normalizePresets(data.savedPresets),
    toolbarPrefs:toolbar.normalizePrefs(data.toolbarPrefs)
  }};
}
function getPreset(file) {
  const preset = read(file);
  if (!equal(preset, shared(preset.appearance, preset.companion))) throw Error('共享配置含未知、缺失或非法字段');
  return preset;
}
function capture(root) {
  const config = path.join(root, '.obsidian');
  const appearance = read(path.join(config, 'appearance.json'));
  if (appearance.cssTheme !== 'Niflheim') throw Error('请选择使用 Niflheim 的库');
  return shared(appearance, read(path.join(config,plugin,'data.json')));
}
function readConfig(root) {
  const config = path.join(root, '.obsidian');
  const appearance = object(read(path.join(config,'appearance.json'),{}), 'appearance.json');
  const enabled = read(path.join(config,'community-plugins.json'),[]);
  if (!Array.isArray(enabled) || enabled.some(p=>typeof p!=='string')) throw Error('community-plugins.json 格式无效');
  const data = object(read(path.join(config,plugin,'data.json'),{}),'data.json');
  return {appearance, enabled, data};
}
module.exports = {id,plugin,theme,read,readConfig,shared,capture,getPreset,object,equal,stringify,digest,vaultKey,writeAtomic};
