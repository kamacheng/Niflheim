/* Runtime: native navigation remains intact; settings UI/model are bundled above. */
const { Plugin, PluginSettingTab, Setting, Menu, Modal, Notice, Scope, ItemView, FileView, setIcon } = require('obsidian');
const { DEFAULTS, normalizeSettings, normalizePresets } = ThemeSettingsModel;
const PersonalSettings = createPersonalSettings({ PluginSettingTab, Setting, Notice }, ThemeSettingsModel);
const CSS_SETTINGS = {
  sidebarFont: ['--tp-sidebar-font', 'px'], sidebarPadding: ['--tp-sidebar-padding', 'px'], navigationPadding: ['--tp-navigation-padding', 'px'],
  fileHeight: ['--tp-file-height', '%'], fileFade: ['--tp-file-fade-size', 'px'], fileFont: ['--tp-file-font', 'px'],
  outlineHeight: ['--tp-outline-height', '%'], fadeSize: ['--tp-outline-fade-size', 'px'], outlineFont: ['--tp-outline-font', 'px'], tabWidth: ['--tp-tab-width', 'px']
};
function fadeState(top, total, visible) {
  const max = Math.max(0, total - visible);
  return { top: max > 1 && top > 1, bottom: max > 1 && top < max - 1 };
}

function headerWidths(left, right, viewport) {
  return {left: Math.max(160, Math.min(left, viewport * .28)), right: Math.max(230, Math.min(right, viewport * .28))};
}

function editEmbeddedImage(event) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const image = event.target;
  if (!image?.matches?.('.markdown-source-view.is-live-preview .cm-content .image-embed > .image-wrapper > img')) return;
  if (image.closest('a, .markdown-embed, .canvas-node, .hover-popover, .is-resizing')) return;
  const edit = image.closest('.image-embed').querySelector(':scope > .embed-actions > .edit-block-button');
  if (!edit) return;
  // Let Obsidian locate and select the exact link, even when the same file appears twice.
  event.preventDefault();
  event.stopPropagation();
  edit.click();
}

function centerAutoReveal(view, enabled) {
  const original = view.revealActiveFile, own = Object.hasOwn(view, 'revealActiveFile');
  function reveal(...args) {
    const result = original.apply(this, args);
    const item = this.activeDom, scroll = this.tree?.infinityScroll;
    if (enabled() && this.autoRevealFile && this.containerEl.isShown() && item && scroll?.scrollEl.clientHeight > 0) {
      // Native virtual-tree coordinates remain authoritative, including clamping.
      scroll.scrollIntoView(item, Math.max(0, (scroll.scrollEl.clientHeight - item.info.height) / 2));
    }
    return result;
  }
  view.revealActiveFile = reveal;
  return () => { if (view.revealActiveFile === reveal) { if (own) view.revealActiveFile = original; else delete view.revealActiveFile; } };
}

function followVisibleFile(workspace, FileView, enabled) {
  const original = workspace.getActiveFileView;
  const descriptor = Object.getOwnPropertyDescriptor(workspace, 'getActiveFileView');
  if (typeof original !== 'function' || typeof FileView !== 'function' ||
      typeof workspace.getMostRecentLeaf !== 'function' || typeof workspace.iterateLeaves !== 'function' || typeof workspace.requestActiveLeafEvents !== 'function' ||
      descriptor && !descriptor.configurable) return () => {};
  let live = true, previousView = original.call(workspace), previousFile = previousView?.file;
  function currentView(...args) {
    const view = original.apply(this, args);
    if (!live || !enabled() || this !== workspace) return view;
    const active = workspace.activeLeaf, root = active?.getRoot?.();
    // Native fallback ranks all navigation leaves by focus time, including
    // hidden tabs. A sidebar may reveal another tab without focusing its body.
    if (active?.view?.navigation || root !== workspace.leftSplit && root !== workspace.rightSplit ||
        !(view instanceof FileView) || view.leaf?.isVisible?.() !== false) return view;
    let visibleCount = 0;
    workspace.iterateLeaves(workspace.rootSplit, leaf => { if (leaf.isVisible?.()) visibleCount++; });
    if (visibleCount !== 1) return view; // Split/stacked layouts retain native semantics.
    const displayed = workspace.getMostRecentLeaf(workspace.rootSplit);
    if (!displayed?.isVisible?.() || displayed.containerEl?.ownerDocument !== active.containerEl?.ownerDocument) return view;
    if (typeof workspace.isAttached === 'function' && (!workspace.isAttached(view.leaf) || !workspace.isAttached(displayed))) return view;
    return displayed.view instanceof FileView ? displayed.view : null;
  }
  Object.defineProperty(workspace, 'getActiveFileView', {value: currentView, configurable: true, writable: true, enumerable: descriptor?.enumerable ?? true});
  const sync = () => {
    if (!live || !enabled()) return;
    const view = workspace.getActiveFileView(), file = view?.file;
    if (view === previousView && file === previousFile) return;
    previousView = view; previousFile = file;
    const active = workspace.activeLeaf, root = active?.getRoot?.();
    if (!active?.view?.navigation && (root === workspace.leftSplit || root === workspace.rightSplit)) workspace.requestActiveLeafEvents();
  };
  const refs = ['layout-change', 'resize'].map(event => workspace.on(event, sync));
  sync();
  return () => {
    if (!live) return;
    live = false;
    for (const ref of refs) workspace.offref(ref);
    if (workspace.getActiveFileView === currentView) {
      if (descriptor) Object.defineProperty(workspace, 'getActiveFileView', descriptor);
      else delete workspace.getActiveFileView;
    }
    workspace.requestActiveLeafEvents();
  };
}

module.exports = class PersonalUI extends Plugin {
  async onload() {
    this.tabHeader = null;
    this.outlines = new Map();
    this.fileReveals = new Map();
    this.pickers = new Map();
    this.panelTools = new Map();
    this.activeEvents = [];
    this.menu = null;
    this.menuHost = null;
    this.onResize = () => this.schedule();
    this.frame = 0;
    this.stopped = false;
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
      if (result === 'local') new Notice('同步文件与本地外观均有改动。已保留本地设置，可在「个人方案」中选择要使用的版本。');
    } catch {
      new Notice('无法应用外观同步文件。已保留本地设置，请检查 profile.json。');
    }
    if (this.stopped) return;
    this.recentDocuments = RecentDocuments.create(this, {ItemView, Notice}, history);
    this.addCommand({id: 'open-recent-documents', name: '打开最近文档', callback: () => this.runUiAction(() => this.recentDocuments.ensureView(true))});
    this.addSettingTab(new PersonalSettings(this.app, this));
    this.addCommand({ id: 'open-theme-settings', name: '打开外观与布局设置', callback: () => this.openSettings() });
    this.addCommand({ id: 'open-functions', name: '打开功能面板', callback: () => this.openLauncher() });
    this.focusMode = createFocusMode(this, {document, Notice, setIcon});
    this.addCommand({ id: 'toggle-focus-mode', name: '切换正文专注（F6 操作／Escape 退出）', callback: () => this.focusMode.toggle() });
    this.addCommand({ id: 'toggle-paragraph-focus', name: '切换专注中的段落聚焦', callback: () => this.focusMode.toggleParagraph() });
    this.addCommand({ id: 'toggle-focus-outline', name: '切换专注中的右侧大纲', callback: () => this.focusMode.toggleOutline() });
    this.registerEvent(this.app.workspace.on('css-change', () => this.schedule()));
    this.app.workspace.onLayoutReady(() => {
      if (this.stopped) return;
      this.recentDocuments.start();
      this.recentDocuments.ensureView(false).catch(() => { if (!this.stopped) new Notice('最近文档页签未能打开，可从命令面板重试。'); });
      this.sync();
    });
  }

  schedule() {
    if (this.stopped || this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.sync(); });
  }

  openSettings() {
    this.app.setting.open();
    this.app.setting.openTabById(this.manifest.id);
  }

  saveSettings() {
    if (this.stopped) return Promise.reject(new Error('设置页已重新加载，请重新打开后再修改。'));
    this.settings = normalizeSettings(this.settings);
    this.presets = normalizePresets(this.presets);
    const snapshot = { ...this.settings };
    this.applySettings();
    return this.enqueueSave(() => this.saveData(this.settingsData(snapshot, this.presets)));
  }

  settingsData(settings, presets, prefs = this.toolbarPrefs) {
    if (this.historyMigrationBlocked) throw new Error('本机历史未迁移，请检查存储权限后重新加载插件。');
    const data = {...normalizeSettings(settings), settingsVersion: 2, savedPresets: normalizePresets(presets)};
    if (this.profileBase) data.profileBase = this.profileBase;
    const toolbar = ToolbarModel.normalizePrefs(prefs);
    if (toolbar.pinned.length || toolbar.nativeSides.length) data.toolbarPrefs = toolbar;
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
      if (!prefs.pinned.includes(id) && prefs.pinned.length >= 30) throw new Error('最多置顶30个功能，请先取消不需要的置顶。');
      return {...prefs, pinned: prefs.pinned.includes(id) ? prefs.pinned.filter(k => k !== id) : [...prefs.pinned, id]};
    });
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
    if (this.stopped) return Promise.reject(new Error('设置页已重新加载，请重新打开后再修改。'));
    this.saveQueue = (this.saveQueue || Promise.resolve()).catch(() => {}).then(() => {
      if (this.stopped) throw new Error('设置页已重新加载，请重新打开后再修改。');
      return operation();
    });
    return this.saveQueue;
  }

  async applyColorPalette(id) {
    if (this.stopped) throw new Error('设置页已重新加载，请重新打开后再修改。');
    this.settings = ThemeSettingsModel.applyColorPalette(this.settings, id);
    return this.saveSettings();
  }

  async resetColorPalette() {
    if (this.stopped) throw new Error('设置页已重新加载，请重新打开后再修改。');
    this.settings = ThemeSettingsModel.resetColorPalette(this.settings);
    return this.saveSettings();
  }

  resetSetting(key) {
    if (!Object.hasOwn(DEFAULTS, key)) return Promise.reject(new Error('未知设置项'));
    this.settings[key] = key === 'collapseRibbon' ? true : DEFAULTS[key];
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
    if (!name || name.length > 60) throw new Error('请输入1–60字的方案名称。');
    const snapshot = normalizeSettings(this.settings);
    return this.enqueueSave(async () => {
      if (this.presets.some(p => p.name === name)) throw new Error('已有同名方案，请使用不同名称。');
      if (this.presets.length >= 30) throw new Error('最多保存30个方案，请先删除不需要的方案。');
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
    if (!preset) return Promise.reject(new Error('方案不存在。'));
    this.settings = normalizeSettings(preset.settings);
    return this.saveSettings();
  }

  deletePreset(id) {
    const snapshot = normalizeSettings(this.settings);
    return this.enqueueSave(async () => {
      if (!this.presets.some(p => p.id === id)) throw new Error('方案不存在。');
      const next = this.presets.filter(p => p.id !== id);
      await this.saveData(this.settingsData(snapshot, next));
      this.presets = next;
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
    const leaf = leaves.includes(this.app.workspace.activeLeaf) ? this.app.workspace.activeLeaf : leaves[0];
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
      const probe = document.createElement('span');
      probe.className = 'nf-color-probe';
      probe.style.setProperty('--nf-probe','var('+field.cssVar+')');
      document.body.append(probe);
      const parts = getComputedStyle(probe).color.match(/[\d.]+/g);probe.remove();
      if (parts?.length >= 3) return '#' + parts.slice(0,3).map(n => Math.round(Number(n)).toString(16).padStart(2,'0')).join('');
    }
    if (field.key === 'contentWidth') {
      const probe = document.createElement('div');
      probe.className = 'nf-width-probe';
      (document.querySelector('.workspace-split.mod-root') || document.body).append(probe);
      const width = parseFloat(getComputedStyle(probe).width);probe.remove();
      if (Number.isFinite(width)) return width;
    }
    if (field.key === 'lineHeight') {
      const element = visible('.cm-content,.markdown-preview-view');
      if (element) {const s=getComputedStyle(element),ratio=parseFloat(s.lineHeight)/parseFloat(s.fontSize);if(Number.isFinite(ratio))return Number(ratio.toFixed(3));}
    }
    if (field.key === 'paragraphSpacing') {
      const paragraph = visible('.markdown-reading-view p');
      if (paragraph) return parseFloat(getComputedStyle(paragraph).marginBottom);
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

  applyThemeOverrides() {
    const next = ThemeSettingsModel.appearanceValues(this.settings);
    const prev = this.appliedAppearance || new Map();
    const body = document.body;
    body.classList.add('nf-active');
    let changed = false;
    for (const key of prev.keys()) {
      if (!next.has(key)) {
        body.classList.remove('nf-'+key);
        body.style.removeProperty('--nf-'+key);
        changed = true;
      }
    }
    for (const [key,value] of next) {
      if (prev.get(key) === value) continue;
      if (!key.endsWith('-rgb')) body.classList.add('nf-'+key);
      if (value !== '') body.style.setProperty('--nf-'+key,value);
      changed = true;
    }
    this.appliedAppearance = next;
    if (changed) this.app.workspace.trigger('css-change');
  }

  clearThemeOverrides() {
    document.body.classList.remove('nf-active');
    for (const key of this.appliedAppearance?.keys() || []) {
      document.body.classList.remove('nf-'+key);
      document.body.style.removeProperty('--nf-'+key);
    }
    this.appliedAppearance = null;
  }

  applySettings() {
    if (this.stopped) return;
    for (const [key, [variable, unit]] of Object.entries(CSS_SETTINGS)) document.body.style.setProperty(variable, this.settings[key] + unit);
    document.body.classList.toggle('tp-tabs-close-always', this.settings.alwaysClose);
    document.body.classList.toggle('nf-compact', this.settings.collapseRibbon);
    // Obsidian keeps the size on the device when per-vault font syncing is off.
    // An explicitly chosen 16px is also a preference, even though it is native's default.
    const useBookSize = this.app.vault?.getConfig?.('baseFontSize') == null
      && this.app.loadLocalStorage?.('base-font-size') == null;
    document.body.classList.toggle('nf-book-size', useBookSize);
    document.body.classList.toggle('tp-no-outline-fade', this.settings.fadeSize === 0);
    document.body.classList.toggle('tp-no-file-fade', this.settings.fileFade === 0);
    this.applyThemeOverrides();
  }

  button(parent, label, icon, action, text = '') {
    const doc = parent.ownerDocument;
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'tp-ui-button clickable-icon';
    b.title = label;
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
    if (!this.app.commands.executeCommandById(id)) new Notice('该功能当前不可用，请检查插件启用状态或当前文档。');
  }

  getLauncherItems() {
    const commands = Object.values(this.app.commands.commands);
    const aliases = {'properties:open':'全部属性', 'obsidian-git:open-git-view':'Git 源码管理', 'better-md-diff:open-diff':'查看当前文档的 Git 差异'};
    const commandItems = commands.map(c => ({id:'command:'+c.id, label:aliases[c.id] || c.name, detail:aliases[c.id] ? c.name : '', icon:'terminal', run:() => this.launchCommand(c.id)}));
    const actions = [], added = new Set();
    // Only verified native identities are aliases; titles do not prove equivalence.
    const ribbonCommands = {'switcher:打开快速切换':'switcher:open', 'workspaces:管理工作区布局':'workspaces:open-modal', 'graph:查看关系图谱':'graph:open', 'canvas:新建白板':'canvas:new-file', 'command-palette:打开命令面板':'command-palette:open'};
    for (const item of this.app.workspace.leftRibbon?.items || []) {
      if (typeof item.callback !== 'function') continue;
      const match = commands.find(c => c.id === ribbonCommands[item.id]);
      if (match) { const found = commandItems.find(a => a.id === 'command:'+match.id); if (!added.has(found.id)) { actions.push(found); added.add(found.id); } continue; }
      actions.push({id:'ribbon:'+item.id, label:item.title, detail:'原生工具带入口', icon:item.icon, run:() => {
        const current = this.app.workspace.leftRibbon?.items.find(i => i.id === item.id);
        if (!current) throw new Error('该插件入口已移除。');
        return current.callback(new MouseEvent('click', {bubbles:true}));
      }});
    }
    const items = actions.concat(commandItems.filter(item => !added.has(item.id)));
    for (const id of this.toolbarPrefs?.pinned || []) {
      if (!items.some(item => item.id === id)) items.push({id, label:'暂不可用的置顶功能', detail:id + ' · 可取消置顶', run:null});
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
    if (this.tabDragCleanup) return;
    const workspace = this.app.workspace;
    if (typeof workspace.getDropLocation !== 'function' || typeof workspace.getDropDirection !== 'function') return;
    const originalLocation = workspace.getDropLocation, originalDirection = workspace.getDropDirection;
    const descriptors = Object.fromEntries(['getDropLocation', 'getDropDirection'].map(key => [key, Object.getOwnPropertyDescriptor(workspace, key)]));
    let live = true, drag = null, painted = null;
    const paint = target => {
      if (painted !== target) {
        painted?.classList.remove('tp-tab-drop-target');
        target?.classList.add('tp-tab-drop-target');
        painted = target;
      }
      document.body.classList.toggle('tp-tab-drop-active', !!target);
    };
    const finishDrag = () => {
      paint(null);
      if (!drag) return;
      const {group, wrapper, descriptor} = drag;
      if (group.getTabInsertLocation === wrapper) {
        if (descriptor) Object.defineProperty(group, 'getTabInsertLocation', descriptor);
        else delete group.getTabInsertLocation;
      }
      drag = null;
    };
    const headerTarget = event => {
      const header = this.tabHeader;
      if (!live || this.stopped || this.focusMode?.active || !header?.isConnected || !header.classList.contains('tp-unified-tabs')) return null;
      if (!document.body.classList.contains('tp-toolbar-enabled') || (event?.win && event.win !== header.ownerDocument.defaultView)) return null;
      if (!Number.isFinite(event?.clientX) || !Number.isFinite(event?.clientY) || document.querySelectorAll('.workspace-split.mod-root .workspace-tabs').length !== 1) return null;
      const rect = header.getBoundingClientRect();
      if (!rect.width || !rect.height || event.clientX < rect.left || event.clientX >= rect.right || event.clientY < rect.top || event.clientY >= rect.bottom) return null;
      let group = null;
      workspace.iterateAllLeaves(leaf => {
        if (leaf.parent?.tabHeaderContainerEl === header && leaf.parent.containerEl === header.parentElement) group = leaf.parent;
      });
      return group;
    };
    const onStart = event => {
      finishDrag();
      const group = headerTarget(event), el = event.target?.closest?.('.workspace-tab-header');
      const source = group?.children?.find(leaf => leaf.tabHeaderEl === el);
      if (!source || typeof group.getTabInsertLocation !== 'function') return;
      const original = group.getTabInsertLocation;
      const session = {group, source, over: true, event, descriptor: Object.getOwnPropertyDescriptor(group, 'getTabInsertLocation')};
      session.wrapper = function(x, ...args) {
        const result = original.call(this, x, ...args);
        if (drag !== session || this !== group || !session.over || headerTarget(session.event) !== group || source.parent !== group) return result;
        const from = group.children.indexOf(source);
        const to = group.children.findIndex(leaf => {
          const rect = leaf.tabHeaderEl.getBoundingClientRect();
          return x >= rect.left && x < rect.right;
        });
        if (from < 0 || to < 0 || from === to) { paint(null); return result; }
        paint(group.children[to].tabHeaderEl);
        return {...result, index: from < to ? to + 1 : to};
      };
      drag = session;
      group.getTabInsertLocation = session.wrapper;
    };
    const onEnd = () => {
      const session = drag;
      if (!session) return;
      // Browser microtasks may run between capture and native bubble listeners.
      // Keep the index adapter until the entire drop dispatch has completed.
      win.setTimeout(() => { if (drag === session) finishDrag(); }, 0);
    };
    const onLeave = event => { if (drag && !headerTarget(event)) { drag.over = false; paint(null); } };
    const win = this.tabHeader.ownerDocument.defaultView;
    for (const [name, fn] of [['dragstart', onStart], ['drop', onEnd], ['dragend', onEnd], ['dragleave', onLeave]]) win.addEventListener(name, fn, true);
    // Keep native leaf movement; only the visible header's hit and insertion rules change.
    const location = function(event, ...args) {
      const target = this === workspace && headerTarget(event);
      if (drag) {
        drag.over = target === drag.group;
        drag.event = event;
        if (!drag.over) paint(null);
      }
      return target || originalLocation.call(this, event, ...args);
    };
    const direction = function(event, rect, excluded, target, ...args) {
      if (this === workspace && target && headerTarget(event) === target) return 'center';
      return originalDirection.call(this, event, rect, excluded, target, ...args);
    };
    workspace.getDropLocation = location;
    workspace.getDropDirection = direction;
    this.tabDragCleanup = () => {
      live = false;
      finishDrag();
      for (const [name, fn] of [['dragstart', onStart], ['drop', onEnd], ['dragend', onEnd], ['dragleave', onLeave]]) win.removeEventListener(name, fn, true);
      for (const [key, wrapper] of [['getDropLocation', location], ['getDropDirection', direction]]) {
        if (workspace[key] !== wrapper) continue;
        if (descriptors[key]) Object.defineProperty(workspace, key, descriptors[key]); else delete workspace[key];
      }
      this.tabDragCleanup = null;
    };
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
    for (const event of ['layout-change', 'active-leaf-change', 'resize']) this.activeEvents.push(this.app.workspace.on(event, () => this.schedule()));
    window.addEventListener('resize', this.onResize);
    this.bar = document.createElement('div');
    this.bar.className = 'tp-global-bar';
    this.bar.setAttribute('role', 'region');
    this.bar.setAttribute('aria-label', '全局导航与文档标签');
    this.left = document.createElement('div'); this.left.className = 'tp-global-left';
    this.center = document.createElement('div'); this.center.className = 'tp-tab-slot';
    this.right = document.createElement('div'); this.right.className = 'tp-global-right';
    this.bar.append(this.left, this.center, this.right);
    host.prepend(this.bar);
    this.sideButtons = {};
    this.sideButtons.left = this.button(this.left, '收起／显示左侧栏', 'panel-left', () => this.runUiAction(() => this.command('app:toggle-left-sidebar')));
    this.vaultButton = this.button(this.left, '切换知识库', 'chevron-down', () => this.openVault(), this.app.vault.getName());
    this.vaultButton.classList.add('tp-vault-button');
    this.vaultButton.setAttribute('aria-haspopup', 'menu');
    this.vaultButton.setAttribute('aria-expanded', 'false');
    this.button(this.right, '全文搜索', 'search', () => this.runUiAction(() => this.launchCommand('global-search:open')));
    this.button(this.right, '功能面板', 'layout-grid', () => this.openLauncher());
    this.button(this.right, '正文专注（F6 显示操作／Escape 退出）', 'focus', () => this.focusMode?.toggle()).setAttribute('data-focus-action', 'enter');
    this.button(this.right, 'Obsidian 设置', 'settings', () => this.runUiAction(() => this.app.setting.open()), '设置');
    this.sideButtons.right = this.button(this.right, '收起／显示右侧栏', 'panel-right', () => this.runUiAction(() => this.command('app:toggle-right-sidebar')));
    this.resize = new ResizeObserver(() => this.schedule());
    this.resize.observe(host);
    // The stylesheet and the sidebars may settle after the main window.
    // The header is fixed to this slot, whose width can change independently.
    this.resize.observe(this.center);
    this.resize.observe(this.bar);
    for (const side of ['.mod-left-split', '.mod-right-split']) {
      const el = document.querySelector('.workspace-split' + side);
      if (el) this.resize.observe(el);
    }
  }

  sync() {
    if (this.stopped) return;
    if (!this.bar?.isConnected) { this.teardown(); this.makeBar(); }
    if (!this.bar) return;
    document.body.classList.add('tp-toolbar-enabled');
    this.applySettings();
    this.syncPickers();
    this.syncPanelTools();
    this.syncNavigationFades();
    this.syncFileReveals();
    this.syncImageEditors();
    const width = side => document.querySelector('.workspace-split.mod-' + side + '-split')?.getBoundingClientRect().width || 0;
    const {left, right} = headerWidths(this.app.workspace.leftSplit.collapsed ? 0 : width('left'), this.app.workspace.rightSplit.collapsed ? 0 : width('right'), innerWidth);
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
    } else if (!this.fallback) {
      // Split groups retain their own native tab bars and drag/close behaviour.
      this.fallback = this.button(this.center, '快速切换文档', 'files', () => this.command('switcher:open'), '切换文档');
    }
    for (const tabs of groups) this.revealSelectedTab(tabs);
  }

  revealSelectedTab(tabs) {
    if (this.focusMode?.active || tabs.classList.contains('mod-stacked') || document.body.classList.contains('tp-tab-drop-active')) return;
    const strip = tabs.querySelector(':scope > .workspace-tab-header-container > .workspace-tab-header-container-inner');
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
  }

  syncPickers() {
    const hosts = new Set(document.querySelectorAll('.workspace-split:is(.mod-left-split,.mod-right-split) .workspace-tab-header-container'));
    for (const [host, b] of this.pickers) if (!hosts.has(host)) {
      if (this.menuHost === host) this.closeMenu();
      b.remove(); host.classList.remove('tp-pane-header', 'tp-pane-native-tabs'); this.pickers.delete(host);
    }
    for (const host of hosts) {
      if (!this.pickers.has(host)) {
        const b = this.button(host, '切换面板', 'chevron-down', () => {
          if (this.pickers.get(host) === b && this.canUseHost(host)) this.openViews(host, b);
        });
        b.classList.add('tp-pane-picker');
        b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false');
        host.classList.add('tp-pane-header');
        this.pickers.set(host, b);
      }
      const active = host.querySelector('.workspace-tab-header.is-active');
      const name = ToolbarModel.displayName(active?.dataset.type, active?.querySelector('.workspace-tab-header-inner-title')?.textContent || '面板');
      const b = this.pickers.get(host);
      let label = b.querySelector('.tp-pane-label');
      if (!label) { label = document.createElement('span'); label.className = 'tp-pane-label'; b.prepend(label); }
      label.textContent = name;
      b.setAttribute('aria-label', name + '：切换面板'); b.title = name + '：切换面板';
      host.classList.add('tp-pane-native-tabs');
    }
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

  openVault() {
    this.runUiAction(() => {
      const anchor = this.vaultButton;
      if (!anchor?.isConnected) return;
      const ipc = anchor.ownerDocument.defaultView.electron.ipcRenderer;
      const current = ipc.sendSync('vault').path;
      const vaults = ipc.sendSync('vault-list');
      const isCurrent = () => this.vaultButton === anchor && anchor.isConnected;
      this.showActionMenu(anchor, (add, menu) => {
        for (const [id, vault] of Object.entries(vaults)) {
          const path = vault.path;
          add(require('path').basename(path), '', () => {
            if (!isCurrent() || ipc.sendSync('vault').path === path) return;
            if (ipc.sendSync('vault-list')[id]?.path !== path) return;
            if (ipc.sendSync('vault-open', path, false) !== true) new Notice('无法打开该知识库，请从“管理仓库”检查路径。');
          }, path === current);
        }
        menu.addSeparator();
        add('管理仓库…', 'open-vault', () => this.command('app:open-vault'));
      }, null, isCurrent);
    });
  }

  activePanel(host) {
    const tab = host.querySelector('.workspace-tab-header.is-active');
    return tab && this.app.workspace.getLeavesOfType(tab.dataset.type).find(leaf => leaf.tabHeaderEl === tab)?.view;
  }

  syncPanelTools() {
    for (const [host, record] of this.panelTools) if (!this.pickers.has(host) || record.view !== this.activePanel(host)) {
      if (this.menuHost === host) this.closeMenu();
      record.dispose(); this.panelTools.delete(host);
    }
    for (const host of this.pickers.keys()) {
      const view = this.activePanel(host); if (!view) continue;
      let record = this.panelTools.get(host);
      if (!record) {
        const type = view.getViewType(), compact = type === 'file-explorer' || type === 'outline';
        if (type === 'niflheim-recent-documents') continue;
        record = {host, view, compact, open:false, cleanups:[], proxies:new Map()};
        record.dispose = () => { record.disposed = true; for (const cleanup of record.cleanups) cleanup(); record.tools?.remove(); view.containerEl.classList.remove('tp-compact-navigation','tp-filter-open'); };
        if (compact) view.containerEl.classList.add('tp-compact-navigation');
        if (compact) {
          const input = view.search?.searchComponent?.inputEl;
          if (input) {
            record.input = input; record.open = !!input.value;
            const original = {placeholder:input.getAttribute('placeholder'), label:input.getAttribute('aria-label')};
            const label = type === 'file-explorer' ? '筛选文件列表' : '筛选大纲';
            input.setAttribute('placeholder',label + '…'); input.setAttribute('aria-label',label);
            const currentInput = () => this.currentPanel(record) && view.search?.searchComponent?.inputEl === input && view.containerEl.contains(input);
            const change = () => { if (!currentInput()) return; if (input.value) record.open = true; this.schedule(); };
            const key = e => { if (!currentInput() || e.key !== 'Escape' || e.isComposing) return; e.preventDefault(); e.stopPropagation(); if (input.value) { input.value = ''; input.dispatchEvent(new input.ownerDocument.defaultView.Event('input',{bubbles:true})); } else { record.open = false; this.updateFileFilter(record); record.filterButton?.focus(); } };
            input.addEventListener('input',change); input.addEventListener('change',change); input.addEventListener('keydown',key,true);
            record.cleanups.push(() => { input.removeEventListener('input',change); input.removeEventListener('change',change); input.removeEventListener('keydown',key,true); for (const [attr,value] of [['placeholder',original.placeholder],['aria-label',original.label]]) { if (value === null) input.removeAttribute(attr); else input.setAttribute(attr,value); } });
            const clear = view.search.searchComponent.clearButtonEl;
            if (clear) {
              const role = clear.getAttribute('role'), tab = clear.getAttribute('tabindex');
              const keyClear = e => { if (currentInput() && view.search.searchComponent.clearButtonEl === clear && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); clear.click(); input.focus(); } };
              clear.setAttribute('role','button'); clear.tabIndex = 0; clear.addEventListener('keydown',keyClear);
              record.cleanups.push(() => { clear.removeEventListener('keydown',keyClear); for (const [attr,value] of [['role',role],['tabindex',tab]]) { if (value === null) clear.removeAttribute(attr); else clear.setAttribute(attr,value); } });
            }
          }
        }

        const nativeHeader = view.containerEl.querySelector('.nav-header');
        if (nativeHeader) {
          const observer = new nativeHeader.ownerDocument.defaultView.MutationObserver(() => {
            if (!this.currentPanel(record)) return;
            if (compact) this.syncFlatPanelTools(record);
            if (!record.disposed && this.menuHost === host && this.menuIsCurrent && !this.menuIsCurrent()) this.closeMenu();
          });
          observer.observe(nativeHeader, {subtree:true, childList:true, attributes:true, attributeFilter:['class','aria-pressed','aria-label','title','disabled','aria-disabled']});
          record.cleanups.push(() => observer.disconnect());
        }
        this.panelTools.set(host, record);
        record.tools = host.ownerDocument.createElement('div'); record.tools.className = 'tp-panel-tools'; host.append(record.tools);
        if (compact) {
          if (record.input) record.filterButton = this.button(record.tools, type === 'outline' ? '筛选大纲' : '筛选文件列表', 'list-filter', () => {
            if (this.currentPanel(record) && view.containerEl.contains(record.input)) this.toggleFileFilter(record);
          });
        } else {
          record.menuButton = this.button(record.tools, '面板更多操作', 'ellipsis', () => this.openPanelMenu(record));
          record.menuButton.setAttribute('aria-haspopup', 'menu'); record.menuButton.setAttribute('aria-expanded', 'false');
        }
      }
      if (record.compact) this.syncFlatPanelTools(record);
      this.updateFileFilter(record);
    }
    if (this.menu && this.menuIsCurrent && !this.menuIsCurrent()) this.closeMenu();
  }

  syncFlatPanelTools(record) {
    if (!this.currentPanel(record)) return;
    const actions = [...record.view.containerEl.querySelectorAll('.nav-header .nav-action-button')];
    const roles = record.view.getViewType() === 'file-explorer'
      ? [['create','.lucide-edit,.lucide-file-plus'],['folder','.lucide-folder-plus'],['filter'],['sort','.lucide-sort-asc,.lucide-sort-desc'],['collapse','.lucide-chevrons-down-up,.lucide-chevrons-up-down']]
      : [['filter'],['collapse','.lucide-chevrons-down-up,.lucide-chevrons-up-down']];
    const ordered = [];
    for (const [role, selector] of roles) {
      if (role === 'filter') { if (record.filterButton) ordered.push(record.filterButton); continue; }
      const previous = record.proxies.get(role);
      const native = actions.find(button => button !== record.view.autoRevealButtonEl && button !== record.view.followCursorButtonEl && button.querySelector(selector));
      if (previous && previous.native !== native) { previous.button.remove(); record.proxies.delete(role); }
      if (!native) continue;
      let proxy = record.proxies.get(role);
      if (!proxy) {
        const button = this.button(record.tools, '', '', event => {
          // Do not let the initiating proxy click dismiss the native popup it opens.
          event.stopPropagation?.();
          if (!this.currentPanel(record) || record.proxies.get(role)?.button !== button || !record.tools.contains(button) || !record.view.containerEl.querySelector('.nav-header')?.contains(native) || native.disabled || native.getAttribute('aria-disabled') === 'true') return;
          const rect = button.getBoundingClientRect();
          const click = new native.ownerDocument.defaultView.MouseEvent('click', {bubbles:true,clientX:rect.left,clientY:rect.bottom});
          // Native sort binds menu lifetime to currentTarget; the hidden source would close it after 500ms.
          if (role === 'sort') Object.defineProperty(click, 'currentTarget', {value:button});
          native.dispatchEvent(click);
          this.schedule();
        });
        proxy = {native,button}; record.proxies.set(role,proxy); record[role + 'Button'] = button;
      }
      const label = native.getAttribute('aria-label') || native.title || '';
      const icon = native.querySelector('svg')?.getAttribute('class')?.match(/lucide-([\w-]+)/)?.[1];
      if (proxy.button.getAttribute('aria-label') !== label) { proxy.button.setAttribute('aria-label',label); proxy.button.title = label; }
      if (proxy.icon !== icon) { proxy.button.textContent = ''; if (icon) setIcon(proxy.button,icon); proxy.icon = icon; }
      const pressed = native.getAttribute('aria-pressed');
      if (pressed === null) proxy.button.removeAttribute('aria-pressed');
      else if (proxy.button.getAttribute('aria-pressed') !== pressed) proxy.button.setAttribute('aria-pressed',pressed);
      proxy.button.disabled = !!native.disabled || native.getAttribute('aria-disabled') === 'true';
      ordered.push(proxy.button);
    }
    // Native state refreshes must not detach the keyboard-focused button.
    ordered.forEach((button,index) => {
      if (record.tools.children[index] !== button) record.tools.insertBefore(button,record.tools.children[index] || null);
    });
  }

  updateFileFilter(record) {
    if (!record.input) return;
    const active = !!record.input.value;
    record.view.containerEl.classList.toggle('tp-filter-open', record.open || active);
    record.filterButton?.setAttribute('aria-pressed', String(record.open || active));

  }

  toggleFileFilter(record) {
    if (!this.currentPanel(record) || !record.input || record.view.search?.searchComponent?.inputEl !== record.input || !record.view.containerEl.contains(record.input)) return;
    record.open = !!record.input.value || !record.open;
    this.updateFileFilter(record);
    if (record.open) { record.view.search.show(); record.input.focus(); }
  }

  nativeActionState(view, button) {
    if (button === view.autoRevealButtonEl) return !!view.autoRevealFile;
    if (button === view.followCursorButtonEl) return button.classList.contains('is-active');
    const pressed = button.getAttribute('aria-pressed');
    return pressed === 'true' ? true : pressed === 'false' ? false : undefined;
  }

  currentPanel(record) {
    return !record.disposed && this.canUseHost(record.host) && this.panelTools.get(record.host) === record && this.activePanel(record.host) === record.view;
  }

  openPanelMenu(record) {
    if (!record.menuButton || !this.currentPanel(record)) return;
    const states = [...record.view.containerEl.querySelectorAll('.nav-header .nav-action-button')].map(button => ({button, checked:this.nativeActionState(record.view, button), label:button.getAttribute('aria-label') || button.title}));
    const isCurrent = () => this.currentPanel(record) && states.every(({button,checked,label}) => record.view.containerEl.contains(button) && this.nativeActionState(record.view, button) === checked && (button.getAttribute('aria-label') || button.title) === label);
    this.showActionMenu(record.menuButton, (add, menu) => {
      this.addPanelActions(record, add, record.menuButton);
    }, record.host, isCurrent);
  }

  addPanelActions(record, add, anchor) {
    const current = () => this.currentPanel(record);
    if (record.input) {
      const label = record.view.getViewType?.() === 'outline' ? '筛选大纲' : '筛选文件列表';
      add(label + (record.input.value ? '：生效中…' : '…'), 'list-filter', () => { if (current()) this.toggleFileFilter(record); });
    }
    const actions = [...record.view.containerEl.querySelectorAll('.nav-header .nav-action-button')];
      for (const button of actions) {
        if (button === record.view.followCursorButtonEl || button === record.view.autoRevealButtonEl) continue;
        const isCreate = !!button.querySelector('.lucide-edit,.lucide-file-plus,.lucide-folder-plus');
        if (record.input && button === record.view.search?.buttonEl) continue;
        const label = button.getAttribute('aria-label') || button.title;
        if (!label) continue;
        const checked = this.nativeActionState(record.view, button);
        const icon = button.querySelector('svg')?.getAttribute?.('class')?.match(/lucide-([\w-]+)/)?.[1] || (isCreate ? 'plus' : 'sliders-horizontal');
        add(label + (checked === undefined ? '' : checked ? '：已开启' : '：已关闭'), icon, () => {
          if (!current() || !record.view.containerEl.contains(button) || this.nativeActionState(record.view, button) !== checked) return;
          const rect = anchor.getBoundingClientRect();
          button.dispatchEvent(new button.ownerDocument.defaultView.MouseEvent('click',{bubbles:true,clientX:rect.left,clientY:rect.bottom}));
          this.schedule();
        }, checked);
      }
  }

  closeMenu() {
    this.menuEpoch = (this.menuEpoch || 0) + 1;
    const menu = this.menu;
    this.menu = null; this.menuHost = null; this.menuIsCurrent = null;
    menu?.hide();
  }

  canUseHost(host) {
    return !this.stopped && host.isConnected && this.pickers.has(host) && !this.app.workspace[this.hostSide(host) + 'Split'].collapsed;
  }

  openViews(host, anchor = this.pickers.get(host)) {
    const b = this.pickers.get(host);
    if (!b || !this.canUseHost(host)) return;
    const view = this.activePanel(host);
    this.showActionMenu(anchor, (add, menu) => {
      // The original tabs remain the source of truth, including third-party views.
      for (const tab of host.querySelectorAll('.workspace-tab-header')) {
        const title = ToolbarModel.displayName(tab.dataset.type, tab.querySelector('.workspace-tab-header-inner-title')?.textContent || tab.getAttribute('aria-label') || '面板');
        add(title, 'panel-top', () => {
          if (!host.contains(tab)) return;
          const leaf = this.app.workspace.getLeavesOfType(tab.dataset.type).find(item => item.tabHeaderEl === tab);
          if (leaf) this.app.workspace.setActiveLeaf(leaf, { focus: true });
          this.schedule();
        }, tab.classList.contains('is-active'));
      }
      menu.addSeparator();
      add('打开其他功能…','layout-grid',() => this.openLauncher());
    }, host, () => this.canUseHost(host) && this.pickers.get(host) === b && this.activePanel(host) === view);
  }

  syncImageEditors() {
    const current = new Set(this.app.workspace.getLeavesOfType('markdown').map(leaf => leaf.containerEl));
    for (const el of this.imageEditors || []) if (!current.has(el)) el.removeEventListener('click', editEmbeddedImage, true);
    for (const el of current) if (!this.imageEditors?.has(el)) el.addEventListener('click', editEmbeddedImage, true);
    this.imageEditors = current;
  }

  syncFileReveals() {
    const current = new Set(this.app.workspace.getLeavesOfType('file-explorer').map(leaf => leaf.view));
    for (const [view, dispose] of this.fileReveals) if (!current.has(view)) { dispose(); this.fileReveals.delete(view); }
    for (const view of current) {
      if (this.fileReveals.has(view) || typeof view.revealActiveFile !== 'function' || typeof view.tree?.infinityScroll?.scrollIntoView !== 'function') continue;
      this.fileReveals.set(view, centerAutoReveal(view, () => !this.stopped));
      if (view.autoRevealFile) view.revealActiveFile();
    }
  }

  syncNavigationFades() {
    const current = new Set(document.querySelectorAll('.workspace-split:is(.mod-left-split,.mod-right-split) .workspace-leaf-content:is([data-type="outline"],[data-type="niflheim-recent-documents"]) > .view-content, .workspace-split:is(.mod-left-split,.mod-right-split) .workspace-leaf-content[data-type="file-explorer"] > .nav-files-container'));
    for (const [el, record] of this.outlines) if (!current.has(el)) { record.dispose(); this.outlines.delete(el); }
    for (const el of current) {
      if (!this.outlines.has(el)) {
        let child = null;
        const update = () => {
          if (!el.isConnected) return;
          if (child !== el.firstElementChild) {
            if (child) observer.unobserve(child);
            child = el.firstElementChild;
            if (child) observer.observe(child);
          }
          const state = fadeState(el.scrollTop, el.scrollHeight, el.clientHeight);
          for (const [name, value] of [['--tp-fade-top', state.top ? '0' : '1'], ['--tp-fade-bottom', state.bottom ? '0' : '1']]) {
            if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
          }
        };
        const observer = new ResizeObserver(update);
        observer.observe(el);
        const mutation = new MutationObserver(update);
        mutation.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
        el.addEventListener('scroll', update, { passive: true });
        this.outlines.set(el, { update, dispose() {
          observer.disconnect(); mutation.disconnect(); el.removeEventListener('scroll', update);
          el.style.removeProperty('--tp-fade-top'); el.style.removeProperty('--tp-fade-bottom');
        } });
      }
      this.outlines.get(el).update();
    }
  }

  teardown() {
    for (const el of this.imageEditors || []) el.removeEventListener('click', editEmbeddedImage, true);
    this.imageEditors = null;
    this.focusMode?.exit();
    this.currentFileCleanup?.(); this.currentFileCleanup = null;
    for (const ref of this.activeEvents) this.app.workspace.offref(ref);
    this.activeEvents = [];
    window.removeEventListener('resize', this.onResize);
    this.closeMenu();
    this.launcher?.close(); this.launcher = null;
    for (const dispose of this.fileReveals.values()) dispose();
    this.fileReveals.clear();
    for (const record of this.panelTools.values()) record.dispose();
    this.panelTools.clear();
    for (const record of this.outlines.values()) record.dispose();
    this.outlines.clear();
    for (const [host, b] of this.pickers) { b.remove(); host.classList.remove('tp-pane-header', 'tp-pane-native-tabs'); }
    this.pickers.clear();
    this.resize?.disconnect(); this.resize = null;
    this.tabWidths = null;
    this.restoreTabs();
    this.bar?.remove(); this.bar = null; this.fallback = null;
    document.body.classList.remove('tp-toolbar-enabled');
    document.body.classList.remove('tp-tabs-close-always', 'tp-no-outline-fade', 'tp-no-file-fade');
    document.body.classList.remove('nf-compact', 'nf-book-size');
    for (const [variable] of Object.values(CSS_SETTINGS)) document.body.style.removeProperty(variable);
    this.clearThemeOverrides();
  }

  onunload() {
    this.stopped = true;
    this.recentDocuments?.destroy();
    this.focusMode?.destroy();
    for (const dispose of this.nativeTrackingDisposers || []) dispose();
    cancelAnimationFrame(this.frame); this.frame = 0;
    this.teardown();
  }
};
module.exports.fadeState = fadeState;
module.exports.headerWidths = headerWidths;
module.exports.centerAutoReveal = centerAutoReveal;
module.exports.followVisibleFile = followVisibleFile;
module.exports.normalizeSettings = normalizeSettings;
module.exports.settingsModel = ThemeSettingsModel;
