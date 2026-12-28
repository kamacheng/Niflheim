const ToolbarModel = (() => {
  const t = (key, values) => (typeof NiflheimI18n !== 'undefined' ? NiflheimI18n.t(key, values) : String(key));
  const CORE_SIDEBAR_TYPES = new Set([
    'file-explorer', 'search', 'bookmarks', 'tag', 'outline', 'backlink',
    'outgoing-link', 'all-properties', 'file-properties', 'localgraph',
    'starred', 'sync', 'graph', 'file-recovery'
  ]);
  const LEFT_SIDEBAR_TYPES = new Set([
    'file-explorer', 'search', 'bookmarks', 'starred', 'niflheim-recent-documents'
  ]);
  const NON_SIDEBAR_VIEWS = new Set([
    'empty', 'markdown', 'image', 'pdf', 'audio', 'video', 'canvas', 'bases',
    'graph', 'release-notes', 'webviewer', 'file-recovery', 'diff-view',
    'split-diff-view', 'git-split-diff-view', 'git-read-only-file-view',
    'deferred', 'sync-activity', 'publish-changes', 'footnotes'
  ]);
  const KNOWN_TITLES = Object.freeze({
    'file-explorer': '文件列表',
    'search': '搜索',
    'bookmarks': '书签',
    'tag': '标签',
    'outline': '大纲',
    'backlink': '反向链接',
    'outgoing-link': '出链',
    'all-properties': '全部属性',
    'file-properties': '当前笔记属性',
    'localgraph': '局部关系图谱',
    'niflheim-recent-documents': '最近文档',
    'git-view': 'Git 源码管理',
    'git-history-view': 'Git 历史记录',
    'better-md-diff-view': 'Git 差异'
  });
  const KNOWN_ICONS = Object.freeze({
    'file-explorer': 'folder',
    'search': 'search',
    'bookmarks': 'bookmark',
    'tag': 'tags',
    'outline': 'list-tree',
    'backlink': 'links-coming-in',
    'outgoing-link': 'links-going-out',
    'all-properties': 'table-properties',
    'file-properties': 'file-spreadsheet',
    'localgraph': 'git-fork',
    'niflheim-recent-documents': 'history',
    'git-view': 'git-branch',
    'git-history-view': 'git-commit-horizontal',
    'better-md-diff-view': 'file-diff'
  });
  function normalizeHiddenViews(value) {
    const list = Array.isArray(value) ? value : [];
    return [...new Set(
      list
        .filter(id => typeof id === 'string')
        .map(id => id.trim())
        .filter(id => /^[a-z0-9][a-z0-9._:-]{0,127}$/i.test(id))
    )].slice(0, 60);
  }
  function normalizePrefs(value) {
    const prefs = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const pinned = Array.isArray(prefs.pinned) ? prefs.pinned : [];
    const result = {
      pinned: [...new Set(pinned.filter(id => typeof id === 'string' && id.trim().length > 0 && id.length <= 512))].slice(0, 30)
    };
    const hiddenSidebarViews = normalizeHiddenViews(prefs.hiddenSidebarViews);
    if (hiddenSidebarViews.length) result.hiddenSidebarViews = hiddenSidebarViews;
    return result;
  }
  function displayName(type, title) {
    if (type === 'all-properties') return t('全部属性');
    if (type === 'git-view') return t('Git 源码管理');
    if (title && title !== type) return title;
    return Object.hasOwn(KNOWN_TITLES, type) ? t(KNOWN_TITLES[type]) : (title || type);
  }
  function sidebarPanelSource(type) {
    if (type === 'niflheim-recent-documents') return 'Niflheim';
    if (CORE_SIDEBAR_TYPES.has(type)) return t('内置');
    return t('第三方插件');
  }
  function sidebarPanelIcon(type) {
    return Object.hasOwn(KNOWN_ICONS, type) ? KNOWN_ICONS[type] : 'panel-right';
  }
  function defaultSidebarSide(type) {
    return LEFT_SIDEBAR_TYPES.has(type) ? 'left' : 'right';
  }
  function isSidebarCandidate(type, extensionTypes = []) {
    if (typeof type !== 'string' || !type) return false;
    if (NON_SIDEBAR_VIEWS.has(type)) return false;
    if (Array.isArray(extensionTypes) && extensionTypes.includes(type)) return false;
    if (Object.hasOwn(KNOWN_TITLES, type)) return true;
    if (/(?:^|[-_])(?:read-only|diff-view|diff-viewer|conflict-view|preview-view)(?:$|[-_])|(?:^|[-_])file-view$|split-diff/i.test(type)) return false;
    return true;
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
  return {
    normalizePrefs, normalizeHiddenViews, displayName, sidebarPanelSource, sidebarPanelIcon,
    defaultSidebarSide, isSidebarCandidate, formatHotkey, filterActions
  };
})();
module.exports = ToolbarModel;
