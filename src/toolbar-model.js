const ToolbarModel = (() => {
  function normalizePrefs(value) {
    const prefs = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const pinned = Array.isArray(prefs.pinned) ? prefs.pinned : [];
    return {
      pinned: [...new Set(pinned.filter(id => typeof id === 'string' && id.trim().length > 0 && id.length <= 512))].slice(0, 30)
    };
  }
  function displayName(type, title) {
    if (type === 'all-properties') return '全部属性';
    if (type === 'git-view') return 'Git 源码管理';
    return title;
  }
  function formatHotkey(hotkey, mac = false) {
    if (!hotkey || typeof hotkey !== 'object' || typeof hotkey.key !== 'string' || !hotkey.key) return '';
    const mods = Array.isArray(hotkey.modifiers) ? hotkey.modifiers : [];
    const labels = mac
      ? { Mod: '⌘', Meta: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧' }
      : { Mod: 'Ctrl', Meta: 'Win', Ctrl: 'Ctrl', Alt: 'Alt', Shift: 'Shift' };
    const keyName = hotkey.key === ' ' ? 'Space' : hotkey.key.length === 1 ? hotkey.key.toUpperCase() : hotkey.key;
    const parts = mods.map(m => labels[m] || m).filter(Boolean);
    parts.push(keyName);
    return mac ? parts.join('') : parts.join('+');
  }
  function filterActions(actions, query, pinned) {
    const terms = (typeof query === 'string' ? query : '').toLowerCase().split(/\s+/).filter(Boolean);
    const favorites = new Set(Array.isArray(pinned) ? pinned : []);
    const first = [], rest = [];
    for (const action of Array.isArray(actions) ? actions : []) {
      if (!action || typeof action !== 'object') continue;
      const text = `${typeof action.label === 'string' ? action.label : ''} ${typeof action.detail === 'string' ? action.detail : ''} ${typeof action.shortcut === 'string' ? action.shortcut : ''}`.toLowerCase();
      if (terms.every(term => text.includes(term))) (favorites.has(action.id) ? first : rest).push(action);
    }
    return first.concat(rest);
  }
  return { normalizePrefs, displayName, formatHotkey, filterActions };
})();
module.exports = ToolbarModel;
