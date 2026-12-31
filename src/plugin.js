/* Runtime orchestrator: i18n, workspace helpers, sidebar controller, focus, recents and settings are bundled above. */
const obsidianApi = require('obsidian');
const { Plugin, PluginSettingTab, Setting, Menu, Modal, Notice, Scope, ItemView, FileView, setIcon } = obsidianApi;
const t = (key, values) => (typeof NiflheimI18n !== 'undefined'
  ? NiflheimI18n.t(key, values)
  : String(key).replace(/\{(\w+)\}/g, (m, k) => (values && values[k] !== undefined ? String(values[k]) : m)));
const { DEFAULTS, normalizeSettings, normalizePresets } = ThemeSettingsModel;
const { fadeState, headerWidths, editEmbeddedImage, centerAutoReveal, followVisibleFile, attachTabDragging } = WorkspaceHelpers;
const PersonalSettings = createPersonalSettings({ PluginSettingTab, Setting, Notice, setIcon }, ThemeSettingsModel);
const CSS_SETTINGS = {
  sidebarFont: ['--tp-sidebar-font', 'px'], sidebarPadding: ['--tp-sidebar-padding', 'px'], navigationPadding: ['--tp-navigation-padding', 'px'],
  fileHeight: ['--tp-file-height', '%'], fileFade: ['--tp-file-fade-size', 'px'], fileFont: ['--tp-file-font', 'px'],
  outlineHeight: ['--tp-outline-height', '%'], fadeSize: ['--tp-outline-fade-size', 'px'], outlineFont: ['--tp-outline-font', 'px'], tabWidth: ['--tp-tab-width', 'px']
};

module.exports = class PersonalUI extends Plugin {
  settings = ThemeSettingsModel.initialSettings();

  createNode(tag, className, doc = document) {
    const creator = doc.win?.createEl || (typeof createEl === 'function' ? createEl : null);
    if (creator) return creator(tag, className ? { cls: className } : undefined);
    const el = doc['createElement'](tag);
    if (className) el.className = className;
    return el;
  }

  async onload() {
    if (typeof NiflheimI18n !== 'undefined') NiflheimI18n.syncLanguage(obsidianApi, typeof document !== 'undefined' ? document : null);
    this.tabHeader = null;
    this.outlines = new Map();
    this.fileReveals = new Map();
    this.sidebarHosts = new Set();
    this.panelTools = new Map();
    this.popoutDocs = new Map();
    this.activeEvents = [];
    this.menu = null;
    this.menuHost = null;
    this.onResize = () => this.schedule();
    this.resizeRegistered = false;
    this.frame = 0;
    this.stopped = false;
    if (typeof this.registerDomEvent === 'function' && typeof window !== 'undefined') {
      this.registerDomEvent(window, 'resize', this.onResize);
      this.registerDomEvent(window, 'focus', this.onResize);
      this.registerDomEvent(window, 'fullscreenchange', this.onResize);
      this.resizeRegistered = true;
    }
    if (typeof this.registerDomEvent === 'function' && typeof document !== 'undefined') {
      this.registerDomEvent(document, 'selectionchange', () => this.scheduleWordCount(100));
    }
    const data = await this.loadData();
    this.settings = ThemeSettingsModel.initialSettings(data);
    this.presets = normalizePresets(data?.savedPresets);
    this.toolbarPrefs = ToolbarModel.normalizePrefs(data?.toolbarPrefs);
    this.profileBase = typeof data?.profileBase === 'string' ? data.profileBase : null;
    if (this.stopped) return;
    const history = await RecentDocuments.loadHistory(this, data, Notice);
    if (this.stopped) return;
    this.sharedProfile = createSharedProfile(this,ThemeSettingsModel,ToolbarModel);
    try {
      const result = await this.sharedProfile.load(data);
      if (result === 'local') new Notice(t('同步文件与本地外观均有改动。已保留本地设置，可在「个人方案」中选择要使用的版本。'));
    } catch {
      new Notice(t('无法应用外观同步文件。已保留本地设置，请检查 profile.json。'));
    }
    if (this.stopped) return;
    this.recentDocuments = RecentDocuments.create(this, {ItemView, Notice, Menu, setIcon}, history);
    this.addCommand({id: 'open-recent-documents', name: t('打开最近文档'), callback: () => this.runUiAction(() => this.recentDocuments.ensureView(true))});
    this.addCommand({id: 'clear-recent-documents', name: t('清空最近文档'), callback: () => this.runUiAction(() => { this.recentDocuments.clear(); new Notice(t('已清空当前库的最近文档记录。')); })});
    this.settingsTab = new PersonalSettings(this.app, this);
    this.addSettingTab(this.settingsTab);
    this.addCommand({ id: 'open-theme-settings', name: t('打开外观与布局设置'), callback: () => this.openSettings() });
    this.addCommand({ id: 'open-functions', name: t('打开功能面板'), callback: () => this.openLauncher() });
    this.addCommand({ id: 'toggle-color-scheme', name: t('切换浅色／深色模式'), callback: () => this.runUiAction(() => this.toggleColorScheme()) });
    this.focusMode = createFocusMode(this, {document, Notice, setIcon});
    this.addCommand({ id: 'toggle-focus-mode', name: t('切换正文专注（F6 操作／Escape 退出）'), callback: () => this.focusMode.toggle() });
    this.addCommand({ id: 'toggle-paragraph-focus', name: t('切换专注中的段落聚焦'), callback: () => this.focusMode.toggleParagraph() });
    this.addCommand({ id: 'toggle-focus-outline', name: t('切换专注中的右侧大纲'), callback: () => this.focusMode.toggleOutline() });
    this.addCommand({ id: 'toggle-focus-typewriter', name: t('切换专注中的打字机居中'), callback: () => this.focusMode.toggleTypewriter() });
    this.registerEvent(this.app.workspace.on('css-change', () => {
      this.settingsTab?.syncColorSchemeFromBody?.();
      this.schedule();
    }));
    this.registerEvent(this.app.workspace.on('editor-change', () => this.scheduleWordCount(240)));
    this.registerEvent(this.app.workspace.on('quick-preview', () => this.scheduleWordCount(240)));
    this.registerEvent(this.app.workspace.on('file-open', () => this.updateStatusWordCount()));
    this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.updateStatusWordCount()));
    this.registerEvent(this.app.workspace.on('window-open', (_, win) => {
      const doc = win?.document;
      if (!doc || doc === document || this.stopped) return;
      this.popoutDocs ||= new Map();
      this.syncBodyLayoutFlags(doc.body);
      const { next } = this.syncBodyAppearance(doc.body, this.popoutDocs.get(doc));
      this.popoutDocs.set(doc, next);
    }));
    this.registerEvent(this.app.workspace.on('window-close', (_, win) => {
      const doc = win?.document;
      if (!doc || !this.popoutDocs?.has(doc)) return;
      this.clearBodyAppearance(doc.body, this.popoutDocs.get(doc));
      this.popoutDocs.delete(doc);
    }));
    this.app.workspace.onLayoutReady(() => {
      if (this.stopped) return;
      this.pendingHiddenTabSwitch = Boolean(this.toolbarPrefs?.hiddenSidebarViews?.length);
      this.recentDocuments.start();
      this.recentDocuments.ensureView(false).catch(() => { if (!this.stopped) new Notice(t('最近文档页签未能打开，可从命令面板重试。')); });
      this.sync();
    });
  }

  schedule() {
    if (this.stopped || this.frame) return;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      this.frame = window.requestAnimationFrame(() => { this.frame = 0; this.sync(); });
    } else {
      this.sync();
    }
  }

  openSettings(page) {
    if (typeof page === 'string' && page && this.settingsTab) this.settingsTab.activePage = page;
    this.app.setting.open();
    this.app.setting.openTabById(this.manifest.id);
    if (typeof page === 'string' && page && this.settingsTab?.panels?.has?.(page)) this.settingsTab.showPage(page, false);
  }

  saveSettings() {
    if (this.stopped) return Promise.reject(new Error(t('设置页已重新加载，请重新打开后再修改。')));
    this.settings = normalizeSettings(this.settings);
    this.presets = normalizePresets(this.presets);
    const snapshot = { ...this.settings };
    this.applySettings();
    return this.enqueueSave(() => this.saveData(this.settingsData(snapshot, this.presets)));
  }

  settingsData(settings, presets, prefs = this.toolbarPrefs) {
    if (this.historyMigrationBlocked) throw new Error(t('本机历史未迁移，请检查存储权限后重新加载插件。'));
    const data = {...normalizeSettings(settings), settingsVersion: 2, savedPresets: normalizePresets(presets)};
    if (this.profileBase) data.profileBase = this.profileBase;
    const toolbar = ToolbarModel.normalizePrefs(prefs);
    if (toolbar.pinned.length || toolbar.hiddenSidebarViews?.length) data.toolbarPrefs = toolbar;
    return data;
  }

  saveToolbarPrefs(change) {
    const snapshot = normalizeSettings(this.settings);
    return this.enqueueSave(async () => {
      const next = ToolbarModel.normalizePrefs(change(this.toolbarPrefs));
      await this.saveData(this.settingsData(snapshot, this.presets, next));
      this.toolbarPrefs = next;
      if (this.launcher?.available()) this.launcher.render();
      this.schedule();
    });
  }

  togglePinned(id) {
    return this.saveToolbarPrefs(prefs => {
      if (!prefs.pinned.includes(id) && prefs.pinned.length >= 30) throw new Error(t('最多置顶30个功能，请先取消不需要的置顶。'));
      return {...prefs, pinned: prefs.pinned.includes(id) ? prefs.pinned.filter(k => k !== id) : [...prefs.pinned, id]};
    });
  }

  getSidebarPanels() {
    return SidebarController.collectSidebarPanels(this, ToolbarModel);
  }

  async openSidebarView(type, preferredSide) {
    const clean = typeof type === 'string' ? type.trim() : '';
    if (!clean || this.stopped) return;
    await SidebarController.openSidebarPanel(this, clean, preferredSide || ToolbarModel.defaultSidebarSide(clean));
    if (Array.isArray(this.toolbarPrefs?.hiddenSidebarViews) && this.toolbarPrefs.hiddenSidebarViews.includes(clean)) {
      await this.setSidebarViewHidden(clean, false);
    } else if (!this.stopped) {
      this.syncSidebarHeaders();
      this.schedule();
    }
  }

  notify(message) {
    if (!this.stopped && message) new Notice(message);
  }

  setSidebarViewHidden(type, hidden) {
    const clean = typeof type === 'string' ? type.trim() : '';
    if (!clean) return Promise.resolve();
    return this.saveToolbarPrefs(prefs => {
      const list = Array.isArray(prefs.hiddenSidebarViews) ? prefs.hiddenSidebarViews : [];
      if (hidden && !list.includes(clean) && list.length >= 60) throw new Error(t('最多隐藏 60 个侧栏页签，请先恢复部分页签。'));
      const next = hidden ? (list.includes(clean) ? list : [...list, clean]) : list.filter(item => item !== clean);
      return { ...prefs, hiddenSidebarViews: next };
    }).then(() => {
      if (!this.stopped) this.syncSidebarHeaders({ switchActive: Boolean(hidden), notifyEmpty: Boolean(hidden) });
    });
  }

  resetHiddenSidebarViews() {
    return this.saveToolbarPrefs(prefs => ({ ...prefs, hiddenSidebarViews: [] })).then(() => {
      if (!this.stopped) this.syncSidebarHeaders();
    });
  }

  async removeStaleSidebarView(type) {
    const clean = typeof type === 'string' ? type.trim() : '';
    if (!clean || this.stopped) return false;
    const detached = SidebarController.detachGhostSidebarViews(this, [clean]);
    this.knownSidebarMeta?.delete(clean);
    const inHidden = Array.isArray(this.toolbarPrefs?.hiddenSidebarViews) && this.toolbarPrefs.hiddenSidebarViews.includes(clean);
    if (inHidden) {
      await this.saveToolbarPrefs(prefs => ({
        ...prefs,
        hiddenSidebarViews: (Array.isArray(prefs.hiddenSidebarViews) ? prefs.hiddenSidebarViews : []).filter(item => item !== clean)
      }));
    }
    if (!this.stopped) {
      this.syncSidebarHeaders({ switchActive: true });
      this.schedule();
    }
    return detached > 0 || inHidden;
  }

  async cleanStaleSidebarViews() {
    if (this.stopped) return 0;
    const { orphan = [] } = this.getSidebarPanels() || {};
    const types = [...new Set(orphan.map(item => item.type).filter(Boolean))];
    if (!types.length) return 0;
    const targetSet = new Set(types);
    SidebarController.detachGhostSidebarViews(this, targetSet);
    for (const type of targetSet) this.knownSidebarMeta?.delete(type);
    const hiddenList = Array.isArray(this.toolbarPrefs?.hiddenSidebarViews) ? this.toolbarPrefs.hiddenSidebarViews : [];
    if (hiddenList.some(item => targetSet.has(item))) {
      await this.saveToolbarPrefs(prefs => ({
        ...prefs,
        hiddenSidebarViews: (Array.isArray(prefs.hiddenSidebarViews) ? prefs.hiddenSidebarViews : []).filter(item => !targetSet.has(item))
      }));
    }
    if (!this.stopped) {
      this.syncSidebarHeaders({ switchActive: true });
      this.schedule();
    }
    return types.length;
  }

  openLauncher() {
    if (this.stopped) return;
    this.closeMenu();
    this.launcher?.close();
    const Launcher = createFunctionLauncher({Modal, Notice, setIcon}, ToolbarModel);
    this.launcher = new Launcher(this);
    this.launcher.open();
  }

  enqueueSave(operation) {
    if (this.stopped) return Promise.reject(new Error(t('设置页已重新加载，请重新打开后再修改。')));
    this.saveQueue = (this.saveQueue || Promise.resolve()).catch(() => {}).then(() => {
      if (this.stopped) throw new Error(t('设置页已重新加载，请重新打开后再修改。'));
      return operation();
    });
    return this.saveQueue;
  }

  async applyColorPalette(id) {
    if (this.stopped) throw new Error(t('设置页已重新加载，请重新打开后再修改。'));
    this.settings = ThemeSettingsModel.applyColorPalette(this.settings, id);
    return this.saveSettings();
  }

  async resetColorPalette() {
    if (this.stopped) throw new Error(t('设置页已重新加载，请重新打开后再修改。'));
    this.settings = ThemeSettingsModel.resetColorPalette(this.settings);
    return this.saveSettings();
  }

  async applyDarkPalette(id) {
    if (this.stopped) throw new Error(t('设置页已重新加载，请重新打开后再修改。'));
    this.settings = ThemeSettingsModel.applyDarkPalette(this.settings, id);
    return this.saveSettings();
  }

  async resetDarkPalette() {
    if (this.stopped) throw new Error(t('设置页已重新加载，请重新打开后再修改。'));
    this.settings = ThemeSettingsModel.resetDarkPalette(this.settings);
    return this.saveSettings();
  }

  switchColorScheme(mode) {
    if (this.stopped || (mode !== 'dark' && mode !== 'light') || typeof document === 'undefined') return false;
    const isDark = () => document.body.classList.contains('theme-dark');
    const targetDark = mode === 'dark';
    if (isDark() === targetDark) return false;
    const targetTheme = targetDark ? 'obsidian' : 'moonstone';
    const commands = this.app.commands;
    // Obsidian < 1.10 exposed explicit use-dark / use-light commands; 1.10+ replaced them with a unified toggle.
    const explicitCommand = targetDark ? 'theme:use-dark' : 'theme:use-light';
    if (commands?.executeCommandById?.(explicitCommand) && isDark() === targetDark) return true;
    if (commands?.executeCommandById?.('theme:toggle-light-dark') && isDark() === targetDark) return true;
    if (typeof this.app.changeTheme === 'function') {
      this.app.changeTheme(targetTheme);
      if (isDark() === targetDark) return true;
    }
    if (typeof this.app.setTheme === 'function') {
      this.app.setTheme(targetTheme);
      this.app.vault?.setConfig?.('theme', targetTheme);
      this.app.workspace?.trigger?.('css-change');
      if (isDark() === targetDark) return true;
    }
    if (typeof this.app.vault?.setConfig === 'function' && typeof this.app.updateTheme === 'function') {
      this.app.vault.setConfig('theme', targetTheme);
      this.app.updateTheme();
      this.app.workspace?.trigger?.('css-change');
      return isDark() === targetDark;
    }
    return false;
  }

  toggleColorScheme() {
    if (this.stopped || typeof document === 'undefined') return false;
    const next = document.body.classList.contains('theme-dark') ? 'light' : 'dark';
    return this.switchColorScheme(next);
  }

  resetSetting(key) {
    if (!Object.hasOwn(DEFAULTS, key)) return Promise.reject(new Error(t('未知设置项')));
    this.settings[key] = DEFAULTS[key];
    return this.saveSettings();
  }

  resetGroup(group) {
    this.settings = ThemeSettingsModel.resetGroup(this.settings, group);
    return this.saveSettings();
  }

  resetAll() {
    this.settings = ThemeSettingsModel.initialSettings();
    return this.saveSettings();
  }

  async savePreset(name) {
    name = typeof name === 'string' ? name.trim() : '';
    if (!name || name.length > 60) throw new Error(t('请输入1–60字的方案名称。'));
    const snapshot = normalizeSettings(this.settings);
    return this.enqueueSave(async () => {
      if (this.presets.some(p => p.name === name)) throw new Error(t('已有同名方案，请使用不同名称。'));
      if (this.presets.length >= 30) throw new Error(t('最多保存30个方案，请先删除不需要的方案。'));
      let id = 'preset-' + Date.now().toString(36);
      while (this.presets.some(p => p.id === id)) id += '-1';
      const next = [...this.presets, {id, name, settings: snapshot}];
      await this.saveData(this.settingsData(snapshot, next));
      this.presets = next;
      return id;
    });
  }

  applyPreset(id) {
    const preset = this.presets.find(p => p.id === id);
    if (!preset) return Promise.reject(new Error(t('方案不存在。')));
    this.settings = normalizeSettings(preset.settings);
    return this.saveSettings();
  }

  deletePreset(id) {
    const snapshot = normalizeSettings(this.settings);
    return this.enqueueSave(async () => {
      if (!this.presets.some(p => p.id === id)) throw new Error(t('方案不存在。'));
      const next = this.presets.filter(p => p.id !== id);
      await this.saveData(this.settingsData(snapshot, next));
      this.presets = next;
    });
  }

  updatePreset(id) {
    const snapshot = normalizeSettings(this.settings);
    return this.enqueueSave(async () => {
      const index = this.presets.findIndex(p => p.id === id);
      if (index < 0) throw new Error(t('方案不存在。'));
      const next = this.presets.map((p, i) => (i === index ? { ...p, settings: snapshot } : p));
      await this.saveData(this.settingsData(snapshot, next));
      this.presets = next;
    });
  }

  async renamePreset(id, nextName) {
    const name = typeof nextName === 'string' ? nextName.trim() : '';
    if (!name || name.length > 60) throw new Error(t('请输入1–60字的方案名称。'));
    const snapshot = normalizeSettings(this.settings);
    return this.enqueueSave(async () => {
      const index = this.presets.findIndex(p => p.id === id);
      if (index < 0) throw new Error(t('方案不存在。'));
      if (this.presets.some(p => p.id !== id && p.name === name)) throw new Error(t('已有同名方案，请使用不同名称。'));
      const next = this.presets.map((p, i) => (i === index ? { ...p, name } : p));
      await this.saveData(this.settingsData(snapshot, next));
      this.presets = next;
    });
  }

  exportPresets(id) {
    const list = id ? this.presets.filter(p => p.id === id) : this.presets;
    return JSON.stringify({ schema: 1, savedPresets: normalizePresets(list) }, null, 2);
  }

  importPresets(rawJson) {
    let parsed;
    try { parsed = JSON.parse(String(rawJson || '').replace(/^\uFEFF/, '')); }
    catch { return Promise.reject(new Error(t('方案 JSON 格式无效，请检查内容。'))); }
    const source = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.savedPresets) ? parsed.savedPresets : (parsed?.name && parsed?.settings ? [parsed] : null);
    if (!source) return Promise.reject(new Error(t('未在 JSON 中找到有效的方案数据。')));
    const incoming = normalizePresets(source.map((item, idx) => ({
      id: typeof item?.id === 'string' && /^[-\w]{1,80}$/.test(item.id) ? item.id : `preset-imp-${Date.now().toString(36)}-${idx}`,
      name: item?.name,
      settings: item?.settings
    })));
    if (!incoming.length) return Promise.reject(new Error(t('未在 JSON 中找到有效的方案数据。')));
    const snapshot = normalizeSettings(this.settings);
    return this.enqueueSave(async () => {
      const merged = [...this.presets];
      const existingNames = new Set(merged.map(p => p.name));
      const existingIds = new Set(merged.map(p => p.id));
      let added = 0;
      for (const item of incoming) {
        if (merged.length >= 30) break;
        let name = item.name;
        let suffix = 2;
        while (existingNames.has(name)) {
          const tag = ` (${suffix++})`;
          name = item.name.slice(0, 60 - tag.length) + tag;
        }
        let id = item.id;
        while (existingIds.has(id)) id += '-1';
        existingNames.add(name);
        existingIds.add(id);
        merged.push({ id, name, settings: item.settings });
        added++;
      }
      if (!added) throw new Error(t('最多保存30个方案，请先删除不需要的方案。'));
      await this.saveData(this.settingsData(snapshot, merged));
      this.presets = merged;
      return added;
    });
  }

  getNativeTrackingTarget(kind) {
    const spec = kind === 'files' ? ['file-explorer', 'autoRevealFile', 'autoRevealButtonEl']
      : kind === 'outline' ? ['outline', 'followCursor', 'followCursorButtonEl'] : null;
    if (!spec || this.stopped) return null;
    const [type, field, buttonKey] = spec;
    const leaves = this.app.workspace.getLeavesOfType(type).filter(leaf => {
      const view = leaf.view, button = view?.[buttonKey];
      return typeof view?.[field] === 'boolean' && view.containerEl?.isConnected &&
        button?.isConnected && view.containerEl.contains(button) && typeof button.click === 'function';
    });
    const recent = this.app.workspace.getMostRecentLeaf?.();
    const leaf = recent && leaves.includes(recent) ? recent : leaves[0];
    return leaf ? {kind, leaf, view: leaf.view, field, button: leaf.view[buttonKey], index: leaves.indexOf(leaf) + 1, count: leaves.length} : null;
  }

  setNativeTracking(target, next) {
    const current = target && this.getNativeTrackingTarget(target.kind);
    if (!current || current.view !== target.view || current.button !== target.button) return;
    if (current.view[current.field] !== next) current.button.click();
  }

  openAppearance() {
    this.app.setting.open();
    this.app.setting.openTabById('appearance');
  }

  effectiveValue(field) {
    const value = this.settings[field.key];
    if (value !== null && value !== undefined) return value;
    const mode = document.body.classList.contains('theme-dark') ? 'dark' : 'light';
    const root = this.app.workspace.getMostRecentLeaf()?.view?.containerEl;
    const visible = selector => [...(root?.querySelectorAll(selector) || [])].find(el => el.getClientRects().length);
    if (field.type === 'color' && field.mode === mode) {
      const probe = this.createNode('span', 'nf-color-probe');
      probe.style.setProperty('--nf-probe','var('+field.cssVar+')');
      document.body.append(probe);
      const parts = getComputedStyle(probe).color.match(/[\d.]+/g);probe.remove();
      if (parts?.length >= 3) return '#' + parts.slice(0,3).map(n => Math.round(Number(n)).toString(16).padStart(2,'0')).join('');
    }
    if (field.key === 'contentWidth') {
      const host = visible('.markdown-reading-view, .markdown-source-view.mod-cm6') || document.querySelector('.workspace-split.mod-root') || document.body;
      const probe = host.ownerDocument.createElement('div');
      probe.className = 'nf-width-probe';
      host.append(probe);
      const width = parseFloat(host.ownerDocument.defaultView.getComputedStyle(probe).width); probe.remove();
      if (Number.isFinite(width) && width > 0) return Math.round(width);
    }
    if (field.key === 'lineHeight') {
      const element = visible('.cm-content,.markdown-preview-view');
      if (element) {const s=getComputedStyle(element),ratio=parseFloat(s.lineHeight)/parseFloat(s.fontSize);if(Number.isFinite(ratio)&&ratio>0)return Number(ratio.toFixed(3));}
    }
    if (field.key === 'paragraphSpacing') {
      const paragraph = visible('.markdown-reading-view p');
      if (paragraph) {const spacing=parseFloat(getComputedStyle(paragraph).marginBottom);if(Number.isFinite(spacing)&&spacing>=0)return spacing;}
    }
    if (field.key === 'pagePaddingX' || field.key === 'pagePaddingY') {
      const margins = getComputedStyle(root || document.body).getPropertyValue('--file-margins').trim().split(/\s+/);
      const value = parseFloat(margins[field.key === 'pagePaddingX' && margins.length > 1 ? 1 : 0]);
      if (Number.isFinite(value)) return value;
    }
    if (field.level && field.type === 'number') {
      const heading = visible('.markdown-reading-view h' + field.level + ',.HyperMD-header-' + field.level);
      if (heading) {
        const source = heading.classList.contains('HyperMD-header'),s=getComputedStyle(heading);
        if (field.key.startsWith('headingSize')) {const font=parseFloat(getComputedStyle(heading.closest('.markdown-rendered,.cm-content')).fontSize);return Number((parseFloat(s.fontSize)/font).toFixed(3));}
        if (field.key.startsWith('headingWeight')) return parseFloat(getComputedStyle(heading.querySelector('.cm-header-' + field.level) || heading).fontWeight);
        if (field.key.startsWith('headingBefore')) return parseFloat(source ? s.paddingTop : s.marginTop);
        if (field.key.startsWith('headingAfter')) return parseFloat(source ? s.paddingBottom : s.marginBottom);
      }
    }
    return field.suggested;
  }

  syncBodyLayoutFlags(body) {
    if (!body?.classList || !body?.style) return;
    const useBookSize = this.app?.vault?.getConfig?.('baseFontSize') == null
      && this.app?.loadLocalStorage?.('base-font-size') == null;
    body.classList.toggle('nf-book-size', useBookSize);
    body.classList.toggle('nf-line-numbers', Boolean(this.app?.vault?.getConfig?.('showLineNumber')));
    for (const [key, [variable, unit]] of Object.entries(CSS_SETTINGS)) {
      if (this.settings?.[key] != null) body.style.setProperty(variable, this.settings[key] + unit);
    }
  }

  syncBodyAppearance(body, prev) {
    if (!body?.classList || !body?.style) return { next: prev || new Map(), changed: false };
    const next = ThemeSettingsModel.appearanceValues(this.settings);
    const previous = prev || new Map();
    body.classList.add('nf-active');
    let changed = false;
    for (const key of previous.keys()) {
      if (!next.has(key)) {
        body.classList.remove('nf-' + key);
        body.style.removeProperty('--nf-' + key);
        changed = true;
      }
    }
    for (const [key, value] of next) {
      if (previous.get(key) === value) continue;
      if (!key.endsWith('-rgb')) body.classList.add('nf-' + key);
      if (value !== '') body.style.setProperty('--nf-' + key, value);
      changed = true;
    }
    return { next, changed };
  }

  clearBodyAppearance(body, applied) {
    if (!body?.classList || !body?.style) return;
    body.classList.remove('nf-active', 'nf-book-size', 'nf-line-numbers');
    for (const key of applied?.keys() || []) {
      body.classList.remove('nf-' + key);
      body.style.removeProperty('--nf-' + key);
    }
    for (const [variable] of Object.values(CSS_SETTINGS)) body.style.removeProperty(variable);
  }

  discoverPopoutDocs() {
    if (typeof this.app?.workspace?.iterateAllLeaves !== 'function') return;
    this.popoutDocs ||= new Map();
    this.app.workspace.iterateAllLeaves(leaf => {
      const doc = leaf?.containerEl?.ownerDocument;
      if (doc && doc !== document && doc.body && !this.popoutDocs.has(doc)) {
        this.popoutDocs.set(doc, new Map());
      }
    });
  }

  applyThemeOverrides() {
    const { next, changed } = this.syncBodyAppearance(document.body, this.appliedAppearance);
    this.appliedAppearance = next;
    this.discoverPopoutDocs();
    for (const [doc, prev] of [...(this.popoutDocs || [])]) {
      if (doc?.defaultView?.closed || doc?.body?.isConnected === false) {
        this.popoutDocs.delete(doc);
        continue;
      }
      this.syncBodyLayoutFlags(doc.body);
      const res = this.syncBodyAppearance(doc.body, prev);
      this.popoutDocs.set(doc, res.next);
    }
    if (changed) this.app.workspace.trigger('css-change');
  }

  clearThemeOverrides() {
    this.clearBodyAppearance(document.body, this.appliedAppearance);
    for (const [doc, applied] of this.popoutDocs || []) this.clearBodyAppearance(doc.body, applied);
    this.popoutDocs?.clear();
    this.appliedAppearance = null;
  }

  applySettings() {
    if (this.stopped) return;
    document.body.classList.toggle('tp-no-outline-fade', this.settings.fadeSize === 0);
    document.body.classList.toggle('tp-no-file-fade', this.settings.fileFade === 0);
    this.syncBodyLayoutFlags(document.body);
    this.applyThemeOverrides();
    this.syncWordCount();
    this.syncWidthSlider();
    this.focusMode?.syncOptions?.();
    this.recentDocuments?.syncOptions?.();
  }

  clearWordCountTimer() {
    if (this.wordCountTimer && typeof window !== 'undefined' && typeof window.clearTimeout === 'function') window.clearTimeout(this.wordCountTimer);
    this.wordCountTimer = 0;
  }

  disposeWordCount() {
    this.clearWordCountTimer();
    this.wordCountStatusEl?.remove?.();
    this.wordCountStatusEl = null;
    this.wordCountCache = null;
  }

  scheduleWordCount(delay = 200) {
    if (this.stopped || this.settings?.statusWordCount === false || !this.wordCountStatusEl) return;
    this.clearWordCountTimer();
    if (typeof window === 'undefined' || typeof window.setTimeout !== 'function') {
      this.updateStatusWordCount();
      return;
    }
    this.wordCountTimer = window.setTimeout(() => {
      this.wordCountTimer = 0;
      if (!this.stopped) this.updateStatusWordCount();
    }, delay);
  }

  getActiveMarkdownView() {
    const ws = this.app?.workspace;
    if (!ws) return null;
    const direct = ws.getActiveFileView?.();
    if (direct?.getViewType?.() === 'markdown') return direct;
    const leaf = ws.getMostRecentLeaf?.(ws.rootSplit);
    if (leaf?.view?.getViewType?.() === 'markdown' && leaf.isVisible?.() !== false) return leaf.view;
    return null;
  }

  syncWordCount() {
    if (this.stopped || typeof this.addStatusBarItem !== 'function') return;
    if (this.settings.statusWordCount === false) {
      this.disposeWordCount();
      return;
    }
    if (!this.wordCountStatusEl || this.wordCountStatusEl.isConnected === false) {
      const host = this.addStatusBarItem();
      if (!host) return;
      host.classList.add('tp-word-count');
      const parent = host.parentElement;
      const nativeWord = parent?.querySelector?.('.status-bar-item.plugin-word-count');
      if (nativeWord && nativeWord.parentElement === parent && typeof parent.insertBefore === 'function') {
        parent.insertBefore(host, nativeWord);
      } else if (this.widthStatusEl && this.widthStatusEl.parentElement === parent && typeof parent.insertBefore === 'function') {
        parent.insertBefore(host, this.widthStatusEl);
      }
      this.wordCountStatusEl = host;
    }
    this.updateStatusWordCount();
  }

  updateStatusWordCount() {
    const el = this.wordCountStatusEl;
    if (!el || this.stopped || this.settings?.statusWordCount === false) return;
    const view = this.getActiveMarkdownView();
    if (!view) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const text = typeof view.getViewData === 'function'
      ? (view.getViewData() || '')
      : (typeof view.editor?.getValue === 'function' ? view.editor.getValue() : '');
    let total;
    if (this.wordCountCache && this.wordCountCache.text === text) {
      total = this.wordCountCache.result;
    } else {
      total = typeof countFocusWords === 'function' ? countFocusWords(text) : { count: 0, cjk: 0, latin: 0, minutes: 0 };
      this.wordCountCache = { text, result: total };
    }
    let selText = typeof view.editor?.getSelection === 'function' ? view.editor.getSelection() : '';
    if (!selText) {
      const doc = view.containerEl?.ownerDocument;
      const domSel = doc?.getSelection?.();
      if (domSel && !domSel.isCollapsed && view.containerEl?.contains?.(domSel.anchorNode)) {
        selText = domSel.toString();
      }
    }
    const fmt = n => (typeof n?.toLocaleString === 'function' ? n.toLocaleString() : String(n));
    const selStats = selText && typeof countFocusWords === 'function' ? countFocusWords(selText) : null;
    if (selStats && selStats.count > 0) {
      const nextText = t('{sel} / {total} 字', { sel: fmt(selStats.count), total: fmt(total.count) });
      if (el.textContent !== nextText) el.textContent = nextText;
      el.classList.add('has-selection');
      el.setAttribute('aria-label', t('已选中 {sel} 字（中文 {selCjk} · 英文／数字 {selLatin}）｜全文 {total} 字 · 约 {min} 分钟', {
        sel: fmt(selStats.count),
        selCjk: fmt(selStats.cjk),
        selLatin: fmt(selStats.latin),
        total: fmt(total.count),
        min: total.minutes
      }));
    } else {
      const nextText = t('{count} 字', { count: fmt(total.count) });
      if (el.textContent !== nextText) el.textContent = nextText;
      el.classList.remove('has-selection');
      el.setAttribute('aria-label', total.count > 0
        ? t('正文 {count} 字（中文 {cjk} · 英文／数字 {latin}）· 约 {min} 分钟', {
          count: fmt(total.count),
          cjk: fmt(total.cjk),
          latin: fmt(total.latin),
          min: total.minutes
        })
        : t('正文 0 字'));
    }
  }

  clearWidthSaveTimer() {
    if (this.widthSaveTimer && typeof window !== 'undefined' && typeof window.clearTimeout === 'function') window.clearTimeout(this.widthSaveTimer);
    this.widthSaveTimer = 0;
  }

  disposeWidthSlider() {
    this.clearWidthSaveTimer();
    this.widthStatusEl?.remove?.();
    this.widthStatusEl = null;
    this.widthSliderInput = null;
    this.widthSliderValue = null;
    this.widthSliderEditor = null;
  }

  scheduleWidthSave() {
    this.clearWidthSaveTimer();
    if (typeof window === 'undefined' || typeof window.setTimeout !== 'function') {
      void this.saveSettings().catch(() => {});
      return;
    }
    this.widthSaveTimer = window.setTimeout(() => {
      this.widthSaveTimer = 0;
      if (!this.stopped) void this.saveSettings().catch(() => {});
    }, 240);
  }

  setWidthFromSlider(value, persistNow = false, snapToStep = true) {
    if (this.stopped) return;
    const field = ThemeSettingsModel.fields.find(f => f.key === 'contentWidth');
    const min = field?.min ?? 480, max = field?.max ?? 1800, step = field?.step ?? 20;
    const rounded = value == null ? null : (snapToStep ? Math.round(value / step) * step : Math.round(value));
    const next = rounded == null ? null : Math.min(max, Math.max(min, rounded));
    this.settings.contentWidth = next;
    this.applySettings();
    this.settingsTab?.refreshers?.get('contentWidth')?.();
    this.settingsTab?.refreshers?.get('rhythms')?.();
    if (persistNow) {
      this.clearWidthSaveTimer();
      void this.saveSettings().catch(() => {});
    } else {
      this.scheduleWidthSave();
    }
  }

  openWidthNumberEditor() {
    if (this.stopped || !this.widthStatusEl || !this.widthSliderValue || this.widthSliderEditor) return;
    const field = ThemeSettingsModel.fields.find(f => f.key === 'contentWidth');
    const min = field?.min ?? 480, max = field?.max ?? 1800, def = field?.suggested ?? 900;
    const doc = this.widthStatusEl.ownerDocument || document;
    const editor = this.createNode('input', 'tp-width-editor', doc);
    editor.type = 'text';
    editor.inputMode = 'numeric';
    editor.value = String(this.settings.contentWidth ?? def);
    editor.setAttribute('aria-label', t('输入阅读列宽（{min}–{max}px，留空恢复默认）', { min, max }));
    let done = false;
    const finish = commit => {
      if (done) return;
      done = true;
      const raw = String(editor.value ?? '').trim();
      editor.remove();
      if (this.widthSliderEditor === editor) this.widthSliderEditor = null;
      if (this.widthSliderValue) this.widthSliderValue.hidden = false;
      if (!commit || this.stopped) {
        this.syncWidthSlider();
        return;
      }
      if (!raw) {
        this.setWidthFromSlider(null, true, false);
        return;
      }
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) this.setWidthFromSlider(parsed, true, false);
      else this.syncWidthSlider();
    };
    editor.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault?.();
        event.stopPropagation?.();
        finish(true);
      } else if (event.key === 'Escape') {
        event.preventDefault?.();
        event.stopPropagation?.();
        finish(false);
      }
    });
    editor.addEventListener('blur', () => finish(true));
    this.widthSliderEditor = editor;
    this.widthSliderValue.hidden = true;
    this.widthStatusEl.append(editor);
    editor.focus?.();
    editor.select?.();
  }

  syncWidthSlider() {
    if (this.stopped || typeof this.addStatusBarItem !== 'function') return;
    if (this.settings.statusWidthSlider === false) {
      this.disposeWidthSlider();
      return;
    }
    const field = ThemeSettingsModel.fields.find(f => f.key === 'contentWidth');
    const min = field?.min ?? 480, max = field?.max ?? 1800, step = field?.step ?? 20, def = field?.suggested ?? 900;
    if (!this.widthStatusEl || this.widthStatusEl.isConnected === false) {
      const host = this.addStatusBarItem();
      if (!host) return;
      host.classList.add('tp-width-slider');
      const doc = host.ownerDocument || document;
      const input = this.createNode('input', 'tp-width-range', doc);
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.setAttribute('aria-label', t('阅读列宽'));
      const valueBtn = this.createNode('button', 'tp-width-value', doc);
      valueBtn.type = 'button';
      input.addEventListener('input', () => this.setWidthFromSlider(Number(input.value), false));
      input.addEventListener('change', () => this.setWidthFromSlider(Number(input.value), true));
      input.addEventListener('dblclick', () => this.setWidthFromSlider(null, true));
      host.addEventListener('wheel', event => {
        if (!event || !event.deltaY || this.widthSliderEditor) return;
        event.preventDefault?.();
        const base = this.settings.contentWidth ?? def;
        this.setWidthFromSlider(base + (event.deltaY < 0 ? step : -step), false);
      }, { passive: false });
      valueBtn.addEventListener('click', () => this.openWidthNumberEditor());
      valueBtn.addEventListener('contextmenu', event => {
        event.preventDefault?.();
        this.setWidthFromSlider(null, true);
      });
      host.append(input, valueBtn);
      this.widthStatusEl = host;
      this.widthSliderInput = input;
      this.widthSliderValue = valueBtn;
    }
    const custom = this.settings.contentWidth != null;
    const shown = custom ? this.settings.contentWidth : def;
    const pct = Math.max(0, Math.min(100, ((shown - min) / (max - min)) * 100)).toFixed(2) + '%';
    if (this.widthSliderInput) {
      if (this.widthSliderInput.value !== String(shown)) this.widthSliderInput.value = String(shown);
      this.widthSliderInput.style?.setProperty?.('--tp-width-pct', pct);
    }
    if (this.widthSliderValue) {
      const text = String(shown);
      if (this.widthSliderValue.textContent !== text) this.widthSliderValue.textContent = text;
      this.widthSliderValue.classList.toggle('is-custom', custom);
      this.widthSliderValue.setAttribute('aria-label', custom
        ? t('阅读列宽 {width}px（点击输入数值，右键恢复默认 {def}px）', { width: shown, def })
        : t('阅读列宽 {width}px（默认 · 点击输入数值）', { width: shown }));
    }
  }

  button(parent, label, icon, action, text = '') {
    const doc = parent.ownerDocument;
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'tp-ui-button clickable-icon';
    b.setAttribute('aria-label', label);
    if (icon) {
      const i = doc.createElement('span');
      i.setAttribute('aria-hidden', 'true');
      setIcon(i, icon);
      b.append(i);
    }
    if (text) { const s = doc.createElement('span'); s.textContent = text; b.append(s); }
    b.addEventListener('click', action);
    parent.append(b);
    return b;
  }

  command(id) {
    if (!this.app.commands.executeCommandById(id)) new Notice(t('该功能当前不可用，请检查插件启用状态或当前文档。'));
  }

  commandShortcut(command) {
    const id = command?.id;
    if (!id) return '';
    const manager = this.app?.hotkeyManager;
    const list = manager?.getHotkeys?.(id) || manager?.customKeys?.[id] || manager?.getDefaultHotkeys?.(id) || command.hotkeys;
    if (!Array.isArray(list) || !list.length) return '';
    const mac = typeof document !== 'undefined' && document.body?.classList?.contains('mod-macos');
    return ToolbarModel.formatHotkey(list[0], mac);
  }

  commandIcon(command) {
    if (typeof command?.icon === 'string' && command.icon) return command.icon;
    const id = command?.id || '';
    if (id.includes('git') && id.includes('diff')) return 'file-diff';
    if (id.includes('git')) return 'git-branch';
    if (id.includes('search')) return 'search';
    if (id.includes('outline')) return 'list-tree';
    if (id.includes('graph')) return 'git-fork';
    if (id.includes('focus')) return 'focus';
    if (id.includes('recent')) return 'history';
    if (id.includes('switcher')) return 'files';
    if (id.includes('canvas')) return 'layout-dashboard';
    if (id.includes('properties')) return 'table-properties';
    if (id.includes('tag')) return 'tag';
    if (id.includes('backlink') || id.includes('outgoing-link')) return 'link';
    if (id.includes('setting')) return 'settings';
    return 'terminal';
  }

  getLauncherItems() {
    const commands = Object.values(this.app.commands.commands);
    const aliases = {'properties:open': t('全部属性'), 'obsidian-git:open-git-view': t('Git 源码管理'), 'better-md-diff:open-diff': t('查看当前文档的 Git 差异')};
    const commandItems = commands.map(c => ({id:'command:'+c.id, label:aliases[c.id] || c.name, detail:aliases[c.id] ? c.name : '', icon:this.commandIcon(c), shortcut:this.commandShortcut(c), run:() => this.launchCommand(c.id)}));
    const actions = [], added = new Set();
    // Map verified native ribbon entries by plugin prefix (language-agnostic) without swallowing third-party callbacks.
    const nativeRibbonPrefixes = {switcher:'switcher:open', workspaces:'workspaces:open-modal', graph:'graph:open', canvas:'canvas:new-file', 'command-palette':'command-palette:open'};
    for (const item of this.app.workspace.leftRibbon?.items || []) {
      if (typeof item.callback !== 'function') continue;
      const prefix = typeof item.id === 'string' ? item.id.split(':')[0] : '';
      const mapped = nativeRibbonPrefixes[prefix];
      const match = mapped && commands.find(c => c.id === mapped);
      if (match) { const found = commandItems.find(a => a.id === 'command:'+match.id); if (!added.has(found.id)) { actions.push(found); added.add(found.id); } continue; }
      actions.push({id:'ribbon:'+item.id, label:item.title, detail:t('原生工具带入口'), icon:item.icon || 'sparkles', shortcut:'', run:() => {
        const current = this.app.workspace.leftRibbon?.items.find(i => i.id === item.id);
        if (!current) throw new Error(t('该插件入口已移除。'));
        return current.callback(new MouseEvent('click', {bubbles:true}));
      }});
    }
    const items = actions.concat(commandItems.filter(item => !added.has(item.id)));
    for (const id of this.toolbarPrefs?.pinned || []) {
      if (!items.some(item => item.id === id)) items.push({id, label:t('暂不可用的置顶功能'), detail:t('{id} · 可取消置顶', { id }), icon:'alert-circle', shortcut:'', run:null});
    }
    return items;
  }

  launchCommand(id) {
    const types = {'file-explorer:open':'file-explorer','global-search:open':'search','graph:open':'graph','outline:open':'outline','backlink:open':'backlink','outgoing-links:open':'outgoing-link','tag-pane:open':'tag','properties:open':'all-properties','obsidian-git:open-git-view':'git-view'};
    const leaf = types[id] && this.app.workspace.getLeavesOfType(types[id])[0];
    if (leaf) return this.app.workspace.revealLeaf(leaf).then(() => this.schedule());
    return this.command(id);
  }

  syncTabDragging() {
    attachTabDragging(this);
  }

  restoreTabs() {
    this.tabDragCleanup?.();
    if (!this.tabHeader) return;
    this.tabHeader.classList.remove('tp-unified-tabs');
    for (const key of ['--tp-header-top', '--tp-header-left', '--tp-header-width']) this.tabHeader.style.removeProperty(key);
    this.tabHeader = null;
  }

  makeBar() {
    const host = document.querySelector('.app-container');
    if (!host) return;
    this.currentFileCleanup = followVisibleFile(this.app.workspace, FileView, () => !this.stopped);
    for (const event of ['layout-change', 'active-leaf-change', 'file-open', 'resize']) this.activeEvents.push(this.app.workspace.on(event, () => this.schedule()));
    if (!this.resizeRegistered && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', this.onResize);
      window.addEventListener('focus', this.onResize);
      window.addEventListener('fullscreenchange', this.onResize);
      this.manualResizeAttached = true;
    }
    this.bar = this.createNode('div', 'tp-global-bar');
    this.bar.setAttribute('role', 'region');
    this.bar.setAttribute('aria-label', t('全局导航与文档标签'));
    this.left = this.createNode('div', 'tp-global-left');
    this.center = this.createNode('div', 'tp-tab-slot');
    this.right = this.createNode('div', 'tp-global-right');
    this.bar.append(this.left, this.center, this.right);
    host.prepend(this.bar);
    this.sideButtons = {};
    this.sideButtons.left = this.button(this.left, t('收起／显示左侧栏'), 'panel-left', () => this.runUiAction(() => this.command('app:toggle-left-sidebar')));
    this.vaultButton = this.button(this.left, t('切换知识库'), 'chevron-down', event => this.openVault(event), this.app.vault.getName());
    this.vaultButton.classList.add('tp-vault-button');
    this.vaultButton.setAttribute('aria-haspopup', 'menu');
    this.vaultButton.setAttribute('aria-expanded', 'false');
    this.vaultButton.addEventListener('contextmenu', event => this.openVaultContextMenu(event));
    this.button(this.right, t('正文专注（F6 显示操作／Escape 退出）'), 'focus', () => this.focusMode?.toggle()).setAttribute('data-focus-action', 'enter');
    const settingsBtn = this.button(this.right, t('Obsidian 设置'), 'settings', () => this.runUiAction(() => this.app.setting.open()), t('设置'));
    settingsBtn.addEventListener('contextmenu', event => {
      event.preventDefault();
      this.showActionMenu(settingsBtn, add => {
        const dark = typeof document !== 'undefined' && document.body?.classList?.contains('theme-dark');
        add(t('Niflheim 外观与布局设置'), 'palette', () => this.openSettings());
        add(t(dark ? '切换至浅色模式' : '切换至深色模式'), dark ? 'sun' : 'moon', () => this.toggleColorScheme());
        add(t('打开功能面板'), 'layout-grid', () => this.openLauncher());
        add(t('Obsidian 原生设置'), 'settings', () => this.app.setting.open());
      });
    });
    this.sideButtons.right = this.button(this.right, t('收起／显示右侧栏'), 'panel-right', () => this.runUiAction(() => this.command('app:toggle-right-sidebar')));
    this.topbarPins = null;
    this.topbarPinKey = '';
    this.resize = new ResizeObserver(() => this.schedule());
    this.resize.observe(host);
    // The stylesheet and the sidebars may settle after the main window.
    // The header is fixed to this slot, whose width can change independently.
    this.resize.observe(this.center);
    this.resize.observe(this.bar);
    for (const selector of ['.workspace-split.mod-left-split', '.workspace-split.mod-right-split', '.titlebar-button-container.mod-left', '.titlebar-button-container.mod-right']) {
      const el = document.querySelector(selector);
      if (el) this.resize.observe(el);
    }
  }

  resolvePinnedItem(id) {
    if (typeof id !== 'string') return null;
    const aliases = {'properties:open': t('全部属性'), 'obsidian-git:open-git-view': t('Git 源码管理'), 'better-md-diff:open-diff': t('查看当前文档的 Git 差异')};
    if (id.startsWith('command:')) {
      const cmdId = id.slice(8);
      const cmd = this.app?.commands?.commands?.[cmdId];
      if (cmd) return { id, label: aliases[cmd.id] || cmd.name, icon: this.commandIcon(cmd), shortcut: this.commandShortcut(cmd), run: () => this.launchCommand(cmd.id) };
    } else if (id.startsWith('ribbon:')) {
      const ribId = id.slice(7);
      const item = (this.app?.workspace?.leftRibbon?.items || []).find(entry => entry.id === ribId && typeof entry.callback === 'function');
      if (item) {
        return {
          id, label: item.title, icon: item.icon || 'sparkles', shortcut: '',
          run: () => {
            const current = this.app.workspace.leftRibbon?.items.find(i => i.id === ribId);
            if (!current) throw new Error(t('该插件入口已移除。'));
            return current.callback(new MouseEvent('click', { bubbles: true }));
          }
        };
      }
    }
    return null;
  }

  syncTopbarPins() {
    if (!this.right) return 0;
    const pinned = this.settings?.topbarPins ? ToolbarModel.normalizePrefs(this.toolbarPrefs).pinned : [];
    let resolved = [];
    if (pinned.length) {
      const hasCustomCatalog = Object.hasOwn(this, 'getLauncherItems');
      if (hasCustomCatalog) {
        const items = this.getLauncherItems();
        resolved = pinned.map(id => items.find(i => i.id === id && typeof i.run === 'function')).filter(Boolean).slice(0, 3);
      } else {
        for (const id of pinned) {
          const item = this.resolvePinnedItem(id);
          if (item) {
            resolved.push(item);
            if (resolved.length === 3) break;
          }
        }
      }
    }
    if (!resolved.length) {
      this.topbarPins?.remove();
      this.topbarPins = null;
      this.topbarPinKey = '';
      return 0;
    }
    if (!this.topbarPins || !this.topbarPins.isConnected) {
      this.topbarPins = this.createNode('div', 'tp-topbar-pins');
      this.right.prepend(this.topbarPins);
      this.topbarPinKey = '';
    }
    const key = resolved.map(i => `${i.id}:${i.label}:${i.icon || ''}`).join('|');
    if (key !== this.topbarPinKey) {
      this.topbarPins.textContent = '';
      for (const item of resolved) {
        const tip = item.shortcut ? item.label + t('（{text}）', { text: item.shortcut }) : item.label;
        const b = this.button(this.topbarPins, tip, item.icon || 'terminal', () => this.runUiAction(() => item.run()));
        b.classList.add('tp-topbar-pin-btn');
      }
      this.topbarPinKey = key;
    }
    return resolved.length * 34 + 12;
  }

  framelessInsets() {
    if (!document.body.classList.contains('is-hidden-frameless') || document.body.classList.contains('is-fullscreen')) return { left: 0, right: 0 };
    const mac = document.body.classList.contains('mod-macos');
    const measure = (sel, fallback) => {
      const w = document.querySelector(sel)?.getBoundingClientRect?.().width || 0;
      return w > 0 ? Math.ceil(w) + 6 : fallback;
    };
    return mac
      ? { left: measure('.titlebar-button-container.mod-left', 78), right: 0 }
      : { left: 0, right: measure('.titlebar-button-container.mod-right', 138) };
  }

  sync() {
    if (this.stopped) return;
    if (!this.bar?.isConnected) { this.teardown(); this.makeBar(); }
    if (!this.bar) return;
    document.body.classList.add('tp-toolbar-enabled');
    this.applySettings();
    this.syncSidebarHeaders();
    this.syncPanelTools();
    this.syncNavigationFades();
    this.syncFileReveals();
    this.syncImageEditors();
    const pins = this.syncTopbarPins();
    const insets = this.framelessInsets();
    this.bar.style.setProperty('--tp-window-left', insets.left + 'px');
    this.bar.style.setProperty('--tp-window-right', insets.right + 'px');
    const width = side => document.querySelector('.workspace-split.mod-' + side + '-split')?.getBoundingClientRect().width || 0;
    const {left, right} = headerWidths(this.app.workspace.leftSplit.collapsed ? 0 : width('left'), this.app.workspace.rightSplit.collapsed ? 0 : width('right'), innerWidth, { ...insets, pins });
    this.bar.style.setProperty('--tp-left-width', left + 'px');
    this.bar.style.setProperty('--tp-right-width', right + 'px');

    this.syncTabs();
  }

  syncTabs() {
    const groups = [...document.querySelectorAll('.workspace-split.mod-root .workspace-tabs')];
    const group = groups.length === 1 ? groups[0] : null;
    if (this.tabHeader && this.tabHeader.parentElement !== group) this.restoreTabs();
    if (group) {
      this.fallback?.remove(); this.fallback = null;
      const header = group.querySelector(':scope > .workspace-tab-header-container');
      if (header) {
        // Keep native ancestry: Obsidian delegates tab mouse events to its root.
        this.tabHeader = header;
        header.classList.add('tp-unified-tabs');
        const rect = this.center.getBoundingClientRect();
        for (const edge of ['top','left','width']) {
          const key = '--tp-header-'+edge;
          const value = rect[edge]+'px';
          if (header.style.getPropertyValue?.(key)!==value) header.style.setProperty(key,value);
        }
        this.syncTabDragging();
      }
    } else {
      // Split groups retain their own native tab bars and drag/close behaviour.
      const activeTitle = this.app.workspace.getActiveFile?.()?.basename || t('切换文档');
      const label = groups.length > 1 ? t('{title} · {count} 个分屏', { title: activeTitle, count: groups.length }) : activeTitle;
      if (!this.fallback) {
        this.fallback = this.button(this.center, t('快速切换文档'), 'columns-2', () => this.command('switcher:open'), label);
        this.fallback?.classList?.add('tp-split-switcher');
      } else {
        const textEl = this.fallback.querySelector?.('span:last-child');
        if (textEl && textEl.textContent !== label) textEl.textContent = label;
      }
    }
    if (this.tabFadeListeners) {
      for (const [strip, dispose] of [...this.tabFadeListeners]) {
        if (!strip?.isConnected) { dispose(); this.tabFadeListeners.delete(strip); }
      }
    }
    for (const tabs of groups) this.revealSelectedTab(tabs);
  }

  updateTabStripFade(strip) {
    if (!strip?.isConnected || !strip.style) return;
    const state = fadeState(strip.scrollLeft, strip.scrollWidth, strip.clientWidth);
    const leftVal = state.top ? '0' : '1';
    const rightVal = state.bottom ? '0' : '1';
    if (strip.style.getPropertyValue('--tp-tab-fade-left') !== leftVal) strip.style.setProperty('--tp-tab-fade-left', leftVal);
    if (strip.style.getPropertyValue('--tp-tab-fade-right') !== rightVal) strip.style.setProperty('--tp-tab-fade-right', rightVal);
  }

  revealSelectedTab(tabs) {
    if (this.focusMode?.active || tabs.classList.contains('mod-stacked') || document.body.classList.contains('tp-tab-drop-active')) return;
    const strip = tabs.querySelector(':scope > .workspace-tab-header-container > .workspace-tab-header-container-inner');
    if (strip && strip.clientWidth) {
      if (!this.tabFadeListeners) this.tabFadeListeners = new Map();
      if (!this.tabFadeListeners.has(strip)) {
        const onScroll = () => this.updateTabStripFade(strip);
        strip.addEventListener('scroll', onScroll, { passive: true });
        this.tabFadeListeners.set(strip, () => {
          strip.removeEventListener('scroll', onScroll);
          strip.style?.removeProperty('--tp-tab-fade-left');
          strip.style?.removeProperty('--tp-tab-fade-right');
        });
      }
      this.updateTabStripFade(strip);
    }
    const selected = strip?.querySelector(':scope > .workspace-tab-header.is-active');
    if (!selected || !strip.clientWidth) return;
    const widths = this.tabWidths ||= new WeakMap();
    const previous = widths.get(strip);
    const width = strip.clientWidth, total = strip.scrollWidth;
    // A regular redraw must not undo the user's own horizontal scrolling.
    if (previous?.selected===selected && previous.width===width && previous.total===total) return;
    widths.set(strip,{selected,width,total});
    if (total <= width + 1) return;
    const box = strip.getBoundingClientRect(), tab = selected.getBoundingClientRect();
    if (tab.left < box.left - .5) strip.scrollLeft += Math.floor(tab.left - box.left);
    else if (tab.right > box.right + .5) strip.scrollLeft += Math.ceil(tab.right - box.right);
    this.updateTabStripFade(strip);
  }

  syncSidebarHeaders(options = {}) {
    const switchActive = Boolean(options.switchActive || this.pendingHiddenTabSwitch);
    SidebarController.syncSidebarHeaders(this, { switchActive, notifyEmpty: Boolean(options.notifyEmpty) });
    if (this.sidebarHosts?.size) this.pendingHiddenTabSwitch = false;
  }

  hostSide(host) { return host.closest('.mod-left-split') ? 'left' : 'right'; }

  runUiAction(action) {
    if (this.stopped) return;
    try { Promise.resolve(action()).catch(e => new Notice(e.message || String(e))); }
    catch (e) { new Notice(e.message || String(e)); }
  }

  showActionMenu(anchor, populate, host = null, isCurrent = () => true) {
    if (this.stopped || !anchor.isConnected) return;
    this.closeMenu();
    const menu = new Menu(), epoch = this.menuEpoch; this.menu = menu; this.menuHost = host;
    this.menuIsCurrent = isCurrent;
    const target = anchor.ownerDocument?.defaultView;
    const escape = event => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault(); event.stopImmediatePropagation();
      menu.hide();
      if (anchor.isConnected) anchor.focus();
    };
    // Keyboard-opened menus are handled by Obsidian's scope before DOM listeners.
    if (menu.scope) {
      const scope = new Scope(menu.scope);
      scope.register([], 'Escape', event => { if (event.isComposing) return; escape(event); return false; });
      menu.scope = scope;
    }
    target?.addEventListener('keydown', escape, true);
    anchor.setAttribute?.('aria-expanded', 'true');
    menu.onHide(() => { target?.removeEventListener('keydown', escape, true); anchor.setAttribute?.('aria-expanded', 'false'); if (this.menu === menu) { this.menu = null; this.menuHost = null; this.menuIsCurrent = null; } });
    const add = (title, icon, action, checked) => menu.addItem(item => {
      item.setTitle(title).setIcon(icon);
      if (checked !== undefined) item.setChecked(checked);
      item.onClick(() => { if (epoch === this.menuEpoch && isCurrent() && (!host || this.canUseHost(host))) this.runUiAction(action); });
    });
    populate(add, menu);
    const rect = anchor.getBoundingClientRect(); menu.showAtPosition({x:rect.left, y:rect.bottom});
  }

  delegateNativeVaultMenu(type, event) {
    const button = this.vaultButton;
    if (!button?.isConnected || typeof document === 'undefined') return false;
    const doc = button.ownerDocument || document;
    const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
    const native = doc.querySelector?.('.workspace-split.mod-left-split .workspace-sidedock-vault-profile .workspace-drawer-vault-switcher');
    if (!native || typeof native.dispatchEvent !== 'function' || typeof win?.MouseEvent !== 'function') return false;
    const rect = typeof button.getBoundingClientRect === 'function' ? button.getBoundingClientRect() : { left: 0, bottom: 0 };
    const usePointer = type === 'contextmenu' && Number.isFinite(event?.clientX) && Number.isFinite(event?.clientY) && (event.clientX > 0 || event.clientY > 0);
    const delegated = new win.MouseEvent(type, {
      bubbles: false,
      cancelable: true,
      view: win,
      clientX: usePointer ? event.clientX : rect.left,
      clientY: usePointer ? event.clientY : rect.bottom + 2
    });
    native.dispatchEvent(delegated);
    if (!delegated.defaultPrevented) return false;
    if (typeof Menu?.forEvent === 'function') {
      const menu = Menu.forEvent(delegated);
      menu?.setParentElement?.(button);
      menu?.onHide?.(() => { button.setAttribute?.('aria-expanded', 'false'); });
      button.setAttribute?.('aria-expanded', 'true');
    }
    return true;
  }

  openVault(event) {
    this.runUiAction(() => {
      if (!this.vaultButton?.isConnected) return;
      if (this.vaultButton.classList?.contains('has-active-menu')) return;
      event?.stopPropagation?.();
      if (this.delegateNativeVaultMenu('click', event)) return;
      this.command('app:open-vault');
    });
  }

  openVaultContextMenu(event) {
    this.runUiAction(() => {
      if (!this.vaultButton?.isConnected) return;
      event?.preventDefault?.();
      event?.stopPropagation?.();
      this.delegateNativeVaultMenu('contextmenu', event);
    });
  }

  activePanel(host) {
    const tab = host.querySelector('.workspace-tab-header.is-active');
    return tab && this.app.workspace.getLeavesOfType(tab.dataset.type).find(leaf => leaf.tabHeaderEl === tab)?.view;
  }

  syncPanelTools() { SidebarController.syncPanelTools(this, setIcon); }

  syncFlatPanelTools(record) { SidebarController.syncFlatPanelTools(this, record, setIcon); }

  updateFileFilter(record) { SidebarController.updateFileFilter(record); }

  toggleFileFilter(record) { SidebarController.toggleFileFilter(this, record); }

  currentPanel(record) {
    return !record.disposed && this.canUseHost(record.host) && this.panelTools.get(record.host) === record && this.activePanel(record.host) === record.view;
  }

  closeMenu() {
    this.menuEpoch = (this.menuEpoch || 0) + 1;
    const menu = this.menu;
    this.menu = null; this.menuHost = null; this.menuIsCurrent = null;
    menu?.hide();
  }

  canUseHost(host) {
    return !this.stopped && host.isConnected && this.sidebarHosts.has(host) && !this.app.workspace[this.hostSide(host) + 'Split'].collapsed;
  }

  syncImageEditors() { SidebarController.syncImageEditors(this, editEmbeddedImage); }

  syncFileReveals() { SidebarController.syncFileReveals(this, centerAutoReveal); }

  syncNavigationFades() { SidebarController.syncNavigationFades(this, fadeState); }

  teardown() {
    this.focusMode?.exit();
    this.currentFileCleanup?.(); this.currentFileCleanup = null;
    for (const ref of this.activeEvents) this.app.workspace.offref(ref);
    this.activeEvents = [];
    if (this.manualResizeAttached && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('resize', this.onResize);
      window.removeEventListener('focus', this.onResize);
      window.removeEventListener('fullscreenchange', this.onResize);
      this.manualResizeAttached = false;
    }
    this.closeMenu();
    this.launcher?.close(); this.launcher = null;
    for (const dispose of this.tabFadeListeners?.values() || []) dispose();
    this.tabFadeListeners?.clear();
    SidebarController.disposeSidebar(this, editEmbeddedImage);
    this.resize?.disconnect(); this.resize = null;
    this.tabWidths = null;
    this.restoreTabs();
    this.bar?.remove(); this.bar = null; this.fallback = null; this.topbarPins = null; this.topbarPinKey = '';
    this.disposeWordCount();
    this.disposeWidthSlider();
    document.body.classList.remove('tp-toolbar-enabled');
    document.body.classList.remove('tp-no-outline-fade', 'tp-no-file-fade');
    document.body.classList.remove('nf-book-size', 'nf-line-numbers');
    for (const [variable] of Object.values(CSS_SETTINGS)) document.body.style.removeProperty(variable);
    this.clearThemeOverrides();
  }

  onunload() {
    this.stopped = true;
    this.recentDocuments?.destroy();
    this.focusMode?.destroy();
    for (const dispose of this.nativeTrackingDisposers || []) dispose();
    if (this.frame && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(this.frame);
    }
    this.frame = 0;
    this.teardown();
  }
};
module.exports.fadeState = fadeState;
module.exports.headerWidths = headerWidths;
module.exports.centerAutoReveal = centerAutoReveal;
module.exports.followVisibleFile = followVisibleFile;
module.exports.normalizeSettings = normalizeSettings;
module.exports.settingsModel = ThemeSettingsModel;
