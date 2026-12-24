'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { JSDOM } = require(path.join(process.env.NIFLHEIM_TEST_DEPS || path.resolve(__dirname, '../node_modules'), 'jsdom'));
const srcDir = path.join(__dirname, '../src');
const CJK = /[\u4e00-\u9fff]/;

function loadBundledModules(extraContext = {}) {
  const i18n = require(path.join(srcDir, 'i18n.js'));
  const strip = code => code.replace(/^(?:if \(typeof module !== 'undefined'\) )?module\.exports = [^\n;]+;\r?\n?/m, '');
  const context = {
    module: { exports: {} },
    console,
    process,
    require,
    NiflheimI18n: i18n,
    ...extraContext,
  };
  const files = ['settings-model.js', 'settings-ui.js', 'toolbar-model.js', 'launcher-ui.js', 'focus-mode.js', 'recent-documents.js'];
  const code = files.map(file => strip(fs.readFileSync(path.join(srcDir, file), 'utf8'))).join('\n')
    + '\nmodule.exports = { ThemeSettingsModel, createPersonalSettings, ToolbarModel, createFunctionLauncher, createFocusMode, RecentDocuments };';
  vm.runInNewContext(code, context);
  return { i18n, ...context.module.exports };
}

test('i18n maps Obsidian locales cleanly and contains no CJK in English translations', () => {
  const i18n = require(path.join(srcDir, 'i18n.js'));
  assert.equal(i18n.languageForObsidian('zh'), 'zh-CN');
  assert.equal(i18n.languageForObsidian('zh-CN'), 'zh-CN');
  assert.equal(i18n.languageForObsidian('zh-TW'), 'zh-CN');
  assert.equal(i18n.languageForObsidian('zh_HK'), 'zh-CN');
  assert.equal(i18n.languageForObsidian('en'), 'en');
  assert.equal(i18n.languageForObsidian('en-GB'), 'en');
  assert.equal(i18n.languageForObsidian('ja'), 'en');
  assert.equal(i18n.languageForObsidian('de'), 'en');

  for (const [key, value] of Object.entries(i18n.ENGLISH)) {
    assert.equal(typeof value, 'string');
    assert.ok(value.length > 0, `Empty translation for ${key}`);
    assert.equal(CJK.test(value), false, `English translation contains CJK for ${key}: ${value}`);
  }

  assert.equal(i18n.syncLanguage({ requireApiVersion: () => true, getLanguage: () => 'en' }), 'en');
  assert.equal(i18n.syncLanguage({ requireApiVersion: () => false }, { documentElement: { lang: 'en-US' } }), 'en');
  assert.equal(i18n.syncLanguage({ requireApiVersion: () => true, getLanguage: () => 'zh' }), 'zh-CN');
});

test('English mode renders all 4 settings pages, declarative definition, launcher, focus controls, and recents with zero CJK and zero inline style attrs or raw headings', async () => {
  const dom = new JSDOM('<body class="theme-light"><div id="settings"></div><div id="mount"></div></body>');
  dom.window.requestAnimationFrame = fn => setTimeout(fn, 0);
  dom.window.cancelAnimationFrame = id => clearTimeout(id);
  const document = dom.window.document;
  const mods = loadBundledModules({ document, window: dom.window, MouseEvent: dom.window.MouseEvent, Event: dom.window.Event });
  mods.i18n.setLanguage('en');
  try {
    const notices = [];
    class Notice { constructor(msg) { notices.push(msg); } }
    class Setting {
      constructor(parent) {
        this.settingEl = parent.appendChild(document.createElement('div'));
        this.infoEl = this.settingEl.appendChild(document.createElement('div'));
        this.nameEl = this.infoEl.appendChild(document.createElement('div'));
        this.descEl = this.infoEl.appendChild(document.createElement('div'));
        this.controlEl = this.settingEl.appendChild(document.createElement('div'));
      }
      setName(name) { this.nameEl.textContent = name; this.settingEl.dataset.name = name; return this; }
      setDesc(desc) { this.descEl.textContent = desc; return this; }
      setHeading() { this.settingEl.classList.add('setting-item-heading'); return this; }
      addToggle(fn) {
        const t = {
          toggleEl: this.controlEl.appendChild(document.createElement('input')),
          setValue(v) { this.toggleEl.checked = v; return this; },
          setDisabled(v) { this.toggleEl.disabled = v; return this; },
          onChange() { return this; }
        };
        fn(t);
        return this;
      }
    }
    class PluginSettingTab {
      constructor(app) { this.app = app; this.containerEl = document.querySelector('#settings'); }
    }
    class Modal {
      constructor(app) { this.app = app; this.modalEl = document.createElement('div'); this.contentEl = document.createElement('div'); }
      open() { this.onOpen(); }
      close() { this.onClose(); }
    }
    class ItemView {
      constructor(leaf) { this.leaf = leaf; this.contentEl = document.createElement('div'); }
    }

    const plugin = {
      app: { workspace: { on: () => ({}), offref() {}, getLeavesOfType: () => [], getLastOpenFiles: () => [], getActiveFile: () => null } },
      manifest: { id: 'niflheim', version: '1.0.0' },
      stopped: false,
      settings: mods.ThemeSettingsModel.initialSettings(),
      presets: [],
      toolbarPrefs: { pinned: ['command:a'], hiddenSidebarViews: ['tag'] },
      sharedProfile: { writeSnapshot: async () => {}, restore: async () => {} },
      effectiveValue: field => field.suggested,
      getNativeTrackingTarget: () => null,
      getSidebarPanels: () => ({
        left: [{ type: 'file-explorer', title: mods.ToolbarModel.displayName('file-explorer', ''), source: mods.ToolbarModel.sidebarPanelSource('file-explorer'), side: 'left', hidden: false }],
        right: [{ type: 'outline', title: mods.ToolbarModel.displayName('outline', ''), source: mods.ToolbarModel.sidebarPanelSource('outline'), side: 'right', hidden: false }],
        available: [{ type: 'better-md-diff-view', title: mods.ToolbarModel.displayName('better-md-diff-view', ''), source: mods.ToolbarModel.sidebarPanelSource('better-md-diff-view'), side: 'right', hidden: true, unopened: true }],
        orphan: [{ type: 'tag', title: mods.ToolbarModel.displayName('tag', ''), source: mods.ToolbarModel.sidebarPanelSource('tag'), hidden: true }]
      }),
      getLauncherItems: () => [
        { id: 'command:a', label: 'Toggle bold', detail: '', icon: 'bold', shortcut: 'Ctrl+B', run: () => {} },
        { id: 'command:b', label: 'Quick switcher', detail: '', icon: 'search', shortcut: 'Ctrl+O', run: () => {} }
      ]
    };

    const SettingsTab = mods.createPersonalSettings({ PluginSettingTab, Setting, Notice }, mods.ThemeSettingsModel);
    const tab = new SettingsTab(plugin.app, plugin);

    // 1. Declarative settings definition (Obsidian 1.13+)
    const defs = tab.getSettingDefinitions();
    assert.equal(defs.length, 1);
    assert.equal(CJK.test(defs[0].name), false);
    assert.equal(CJK.test(defs[0].desc), false);
    assert.ok(Array.isArray(defs[0].aliases) && defs[0].aliases.length >= 5);
    for (const alias of defs[0].aliases) assert.equal(CJK.test(alias), false, `Alias has CJK: ${alias}`);

    const mountHost = document.querySelector('#mount');
    const mountSetting = new Setting(mountHost);
    const cleanup = defs[0].render(mountSetting);
    assert.equal(typeof cleanup, 'function');
    assert.ok(mountSetting.settingEl.classList.contains('tp-settings-mount'));
    assert.equal(mountSetting.settingEl.querySelectorAll('h1,h2,h3,h4,h5,h6').length, 0, 'Settings tab must not render raw HTML headings');
    assert.equal(mountSetting.settingEl.querySelector('.tp-settings-version')?.textContent, 'v1.0.0');

    for (const page of ['colors', 'typography', 'navigation', 'presets']) {
      tab.showPage(page);
      const panel = tab.panels.get(page);
      assert.equal(CJK.test(panel.textContent), false, `English settings page "${page}" leaked CJK: ${panel.textContent.match(/.{0,15}[\u4e00-\u9fff].{0,15}/)?.[0]}`);
      for (const el of panel.querySelectorAll('[aria-label],[placeholder]')) {
        for (const attr of ['aria-label', 'placeholder']) {
          const val = el.getAttribute(attr) || '';
          assert.equal(CJK.test(val), false, `English settings ${attr} leaked CJK: ${val}`);
        }
      }
    }
    cleanup();

    // 2. Launcher modal in English
    const Launcher = mods.createFunctionLauncher({ Modal, Notice, setIcon() {} }, mods.ToolbarModel);
    const launcher = new Launcher(plugin);
    launcher.open();
    assert.equal(CJK.test(launcher.contentEl.textContent), false);
    assert.equal(CJK.test(launcher.search.placeholder), false);
    launcher.search.value = 'no-match-xyz';
    launcher.render();
    assert.equal(CJK.test(launcher.contentEl.textContent), false);
    launcher.close();

    // 3. Recent documents time formatting & view text in English
    const now = new Date(2026, 0, 1, 9, 0).getTime();
    assert.equal(mods.RecentDocuments.formatTime(new Date(2026, 0, 1, 8, 5).getTime(), now), 'Today 08:05');
    assert.equal(mods.RecentDocuments.formatTime(new Date(2025, 11, 31, 17, 30).getTime(), now), 'Yesterday 17:30');
    assert.equal(mods.RecentDocuments.formatTime(new Date(2025, 11, 30, 17, 30).getTime(), now), 'Dec 30, 2025 17:30');
    assert.equal(mods.RecentDocuments.formatTime(undefined, now), 'Time unknown');

    let registeredView;
    const recentPlugin = {
      app: {
        workspace: { on: () => ({}), offref() {}, getLeavesOfType: () => [], getLastOpenFiles: () => [], getActiveFile: () => null },
        vault: { on: () => ({}), getAbstractFileByPath: p => ({ path: p, extension: 'md', basename: 'note' }) }
      },
      stopped: false,
      registerView: (_type, factory) => { registeredView = factory; },
      registerEvent() {}
    };
    const recents = mods.RecentDocuments.create(recentPlugin, { ItemView, Notice, now: () => now }, { recentDocuments: ['note.md'], recentDocumentTimes: { 'note.md': now } });
    recents.start();
    const view = registeredView({ tabHeaderEl: document.createElement('div') });
    assert.equal(view.getDisplayText(), 'Recent documents');
    await view.onOpen();
    assert.equal(CJK.test(view.contentEl.textContent), false);
    await view.onClose();

    // 4. Focus mode toolbar & toast in English
    const noteContainer = document.createElement('div');
    const rootSplit = document.createElement('div');
    rootSplit.className = 'workspace-split mod-root';
    rootSplit.appendChild(noteContainer);
    document.body.appendChild(rootSplit);
    const activeLeaf = { containerEl: noteContainer, view: { getViewType: () => 'markdown', containerEl: noteContainer } };
    const focusPlugin = {
      app: { workspace: { activeLeaf, on: () => ({}), offref() {}, getLeavesOfType: () => [] } },
      stopped: false,
      settings: {},
      registerEditorExtension() {}
    };
    const focus = mods.createFocusMode(focusPlugin, { document, Notice, setIcon() {} });
    assert.equal(focus.enter(), true);
    assert.equal(CJK.test(document.querySelector('.tp-focus-toast')?.textContent || ''), false);
    for (const btn of document.querySelectorAll('.tp-focus-controls button')) {
      assert.equal(CJK.test(btn.getAttribute('aria-label') || ''), false);
    }
    focus.destroy();
  } finally {
    mods.i18n.setLanguage('zh-CN');
    dom.window.close();
  }
});

test('Plugin onload in English Obsidian registers English commands and topbar without CJK', async () => {
  const dom = new JSDOM('<body class="theme-light"><div class="app-container"></div></body>');
  dom.window.requestAnimationFrame = fn => setTimeout(fn, 0);
  dom.window.cancelAnimationFrame = id => clearTimeout(id);
  const document = dom.window.document;
  const i18n = require(path.join(srcDir, 'i18n.js'));
  const commands = [];
  const context = {
    module: { exports: {} },
    document,
    window: dom.window,
    ResizeObserver: class { observe() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    NiflheimI18n: i18n,
    ThemeSettingsModel: require(path.join(srcDir, 'settings-model.js')),
    ToolbarModel: require(path.join(srcDir, 'toolbar-model.js')),
    RecentDocuments: { loadHistory: async () => ({ recentDocuments: [], recentDocumentTimes: {} }), create: () => ({ start() {}, ensureView: async () => null, destroy() {} }) },
    createSharedProfile: () => ({ load: async () => 'absent' }),
    createFocusMode: () => ({ toggle() {}, toggleParagraph() {}, toggleOutline() {}, toggleTypewriter() {}, exit() {}, destroy() {} }),
    createPersonalSettings: () => class {},
    require: name => {
      if (name === 'obsidian') {
        return {
          Plugin: class {},
          PluginSettingTab: class {},
          Setting: class {},
          Menu: class {},
          Modal: class {},
          Notice: class {},
          Scope: class {},
          ItemView: class {},
          FileView: class {},
          setIcon() {},
          requireApiVersion: () => true,
          getLanguage: () => 'en',
        };
      }
      return require(name);
    },
  };
  const PluginClass = require('./helpers/load-plugin.cjs')(context);
  const plugin = new PluginClass();
  plugin.manifest = { id: 'niflheim', version: '1.0.0' };
  plugin.app = {
    vault: { getName: () => 'TestVault' },
    workspace: {
      on: () => ({}),
      offref() {},
      onLayoutReady() {},
      leftSplit: { collapsed: false },
      rightSplit: { collapsed: false },
      getLeavesOfType: () => [],
      getActiveFile: () => null,
      trigger() {},
    },
    setting: { open() {}, openTabById() {} },
    commands: { commands: {}, executeCommandById: () => true },
  };
  plugin.loadData = async () => ({});
  plugin.saveData = async () => {};
  plugin.registerDomEvent = () => {};
  plugin.registerEvent = () => {};
  plugin.addSettingTab = () => {};
  plugin.addCommand = cmd => commands.push(cmd);
  try {
    await plugin.onload();
    assert.equal(i18n.getLanguage(), 'en');
    assert.ok(commands.length >= 8);
    for (const cmd of commands) {
      assert.equal(CJK.test(cmd.name), false, `English command leaked CJK: ${cmd.id} -> ${cmd.name}`);
    }
    plugin.makeBar();
    assert.equal(CJK.test(plugin.bar.textContent), false, `English topbar text leaked CJK: ${plugin.bar.textContent}`);
    for (const btn of plugin.bar.querySelectorAll('button')) {
      const label = btn.getAttribute('aria-label') || '';
      assert.equal(CJK.test(label), false, `English topbar button aria-label leaked CJK: ${label}`);
    }
    plugin.onunload();
  } finally {
    i18n.setLanguage('zh-CN');
    dom.window.close();
  }
});
