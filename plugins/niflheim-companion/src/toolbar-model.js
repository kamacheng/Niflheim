const ToolbarModel = (() => {
  function normalizePrefs(value) {
    const prefs = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const pinned = Array.isArray(prefs.pinned) ? prefs.pinned : [];
    const sides = Array.isArray(prefs.nativeSides) ? prefs.nativeSides : [];
    return {
      pinned: [...new Set(pinned.filter(id => typeof id === 'string' && id.trim().length > 0 && id.length <= 512))].slice(0, 30),
      nativeSides: [...new Set(sides.filter(side => side === 'left' || side === 'right'))]
    };
  }
  function displayName(type, title) {
    if (type === 'all-properties') return '全部属性';
    if (type === 'git-view') return 'Git 源码管理';
    return title;
  }
  function filterActions(actions, query, pinned) {
    const terms = (typeof query === 'string' ? query : '').toLowerCase().split(/\s+/).filter(Boolean);
    const favorites = new Set(Array.isArray(pinned) ? pinned : []);
    const first = [], rest = [];
    for (const action of Array.isArray(actions) ? actions : []) {
      if (!action || typeof action !== 'object') continue;
      const text = `${typeof action.label === 'string' ? action.label : ''} ${typeof action.detail === 'string' ? action.detail : ''}`.toLowerCase();
      if (terms.every(term => text.includes(term))) (favorites.has(action.id) ? first : rest).push(action);
    }
    return first.concat(rest);
  }
  return { normalizePrefs, displayName, filterActions };
})();
module.exports = ToolbarModel;
