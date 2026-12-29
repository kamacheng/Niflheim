// Explicitly saved, portable appearance. No app registry, paths, visits or timestamps.
function createSharedProfile(plugin, model, toolbar) {
  const t = (key, values) => (typeof NiflheimI18n !== 'undefined' ? NiflheimI18n.t(key, values) : String(key));
  const {adapter, configDir} = plugin.app.vault;
  const folder = plugin.manifest.dir || configDir + '/plugins/' + plugin.manifest.id;
  const file = folder + '/profile.json';
  function snapshot(settings, presets, prefs) {
    return {
      schema: 1,
      settings: model.normalizeSettings(settings),
      savedPresets: model.normalizePresets(presets),
      toolbarPrefs: toolbar.normalizePrefs(prefs)
    };
  }
  const current = () => snapshot(plugin.settings,plugin.presets,plugin.toolbarPrefs);
  const digest = data => require('node:crypto').createHash('sha256').update(JSON.stringify(data)).digest('hex');

  const isPlainObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  function validateSettingsObject(raw, normalized) {
    if (!isPlainObj(raw)) return false;
    const { isDeepStrictEqual } = require('node:util');
    for (const [key, val] of Object.entries(raw)) {
      if (!Object.hasOwn(normalized, key)) return false;
      if (!isDeepStrictEqual(normalized[key], val)) return false;
    }
    return true;
  }
  function validate(input) {
    const { isDeepStrictEqual } = require('node:util');
    if (!isPlainObj(input) || input.schema !== 1) throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
    for (const key of Object.keys(input)) {
      if (key !== 'schema' && key !== 'settings' && key !== 'savedPresets' && key !== 'toolbarPrefs') {
        throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
      }
    }
    const clean = snapshot(input.settings, input.savedPresets, input.toolbarPrefs);
    if (!validateSettingsObject(input.settings, clean.settings)) {
      throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
    }
    if (!Array.isArray(input.savedPresets) || input.savedPresets.length !== clean.savedPresets.length) {
      throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
    }
    for (let i = 0; i < input.savedPresets.length; i++) {
      const rawPreset = input.savedPresets[i], cleanPreset = clean.savedPresets[i];
      if (!isPlainObj(rawPreset) || rawPreset.id !== cleanPreset.id || rawPreset.name !== cleanPreset.name) {
        throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
      }
      for (const key of Object.keys(rawPreset)) {
        if (key !== 'id' && key !== 'name' && key !== 'settings') {
          throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
        }
      }
      if (!validateSettingsObject(rawPreset.settings, cleanPreset.settings)) {
        throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
      }
    }
    if (!isPlainObj(input.toolbarPrefs)) {
      throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
    }
    for (const [key, val] of Object.entries(input.toolbarPrefs)) {
      if (key === 'pinned') {
        if (!isDeepStrictEqual(clean.toolbarPrefs.pinned, val)) throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
      } else if (key === 'hiddenSidebarViews') {
        if (!isDeepStrictEqual(clean.toolbarPrefs.hiddenSidebarViews || [], val)) throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
      } else {
        throw new Error(t('同步文件格式或版本不匹配，已保留本地设置。'));
      }
    }
    return clean;
  }
  async function read() {
    if (!(await adapter.exists(file))) return null;
    const raw = await adapter.read(file);
    let input;
    try { input = JSON.parse(raw.replace(/^\uFEFF/,'')); }
    catch { throw new Error(t('无法读取 profile.json。请先检查文件格式或同步冲突。')); }
    return validate(input);
  }
  async function saveLocal(next, expected) {
    if (plugin.stopped) throw new Error(t('插件已停用。'));
    if (expected && expected !== digest(current()))
      throw new Error(t('读取期间本地设置发生了变化。已保留本地修改，请重新确认。'));
    const hash = digest(next);
    const data = plugin.settingsData(next.settings,next.savedPresets,next.toolbarPrefs);
    await plugin.saveData({...data,profileBase:hash});
    if (plugin.stopped) return;
    plugin.profileBase = hash;
    // A later edit has already updated the UI and queued its own save. Do not
    // put the older snapshot back into memory while that save is waiting.
    if (expected && expected !== digest(current()))
      throw new Error(t('应用期间本地设置发生了变化。已保留最新的本地修改。'));
    plugin.settings = next.settings;
    plugin.presets = next.savedPresets;
    plugin.toolbarPrefs = next.toolbarPrefs;
  }
  return {
    file,
    async load(data) {
      const remote = await read();
      if (!remote || plugin.stopped) return 'absent';
      const here = digest(current()), there = digest(remote);
      if (plugin.profileBase === there) return 'unchanged';
      if (here !== there && data && Object.keys(data).length && plugin.profileBase !== here)
        return 'local';
      await saveLocal(remote);
      return 'applied';
    },
    async writeSnapshot() {
      const next = current();
      if (plugin.historyMigrationBlocked || plugin.stopped) throw new Error(t('请先检查本机设置和历史记录。'));
      // Refuse unknown versions and malformed files, including Git conflicts.
      const previous = await read();
      if (plugin.stopped) return;
      if (!previous || digest(previous)!==digest(next)) {
        await adapter.write(file,JSON.stringify(next,null,2)+'\n');
        const check = await read();
        if (!check || digest(check)!==digest(next)) throw new Error(t('同步文件写入校验失败，请检查文件。'));
      }
      // Do not replace edits made while the adapter was writing the file.
      if (plugin.stopped) return;
      const hash = digest(next);
      await plugin.saveData({...plugin.settingsData(plugin.settings,plugin.presets),profileBase:hash});
      plugin.profileBase = hash;
    },
    async restore() {
      const expected = digest(current());
      const shared = await read();
      if (!shared) throw new Error(t('当前库中没有 profile.json。'));
      await saveLocal(shared, expected);
    }
  };
}
module.exports = createSharedProfile;
