'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require(path.join(process.env.NIFLHEIM_TEST_DEPS || path.resolve(__dirname, '../node_modules'), 'jsdom'));

const model = require('../src/settings-model.js');
const toolbar = require('../src/toolbar-model.js');
const createStore = require('../src/shared-profile.js');
const loadPlugin = require('./helpers/load-plugin.cjs');
const plain = value => JSON.parse(JSON.stringify(value));

test('toolbar model normalizes hiddenSidebarViews safely and omits empty arrays for schema compatibility', () => {
  assert.deepEqual(toolbar.normalizePrefs({ pinned: ['a'], hiddenSidebarViews: [] }), { pinned: ['a'] });
  const normalized = toolbar.normalizePrefs({
    pinned: [],
    hiddenSidebarViews: [' outgoing-link ', 'tag', 'tag', '', 'bad id with spaces', '../escape', 'git-view', 'x'.repeat(130)]
  });
  assert.deepEqual(normalized, { pinned: [], hiddenSidebarViews: ['outgoing-link', 'tag', 'git-view'] });
  const capped = toolbar.normalizePrefs({
    hiddenSidebarViews: Array.from({ length: 75 }, (_, i) => `view-${i}`)
  });
  assert.equal(capped.hiddenSidebarViews.length, 60);
  assert.equal(toolbar.sidebarPanelSource('outline'), '内置');
  assert.equal(toolbar.sidebarPanelSource('outgoing-link'), '内置');
  assert.equal(toolbar.sidebarPanelSource('niflheim-recent-documents'), 'Niflheim');
  assert.equal(toolbar.sidebarPanelSource('git-view'), '第三方插件');
});

function workspaceFixture() {
  const dom = new JSDOM(`<body>
    <div class="workspace-split mod-left-split">
      <div class="workspace-tabs"><div class="workspace-tab-header-container"></div></div>
    </div>
    <div class="workspace-split mod-right-split">
      <div class="workspace-tabs"><div class="workspace-tab-header-container"></div></div>
    </div>
  </body>`);
  const document = dom.window.document;
  const leftHost = document.querySelector('.mod-left-split .workspace-tab-header-container');
  const rightHost = document.querySelector('.mod-right-split .workspace-tab-header-container');
  const leftSplit = { id: 'left', collapsed: false };
  const rightSplit = { id: 'right', collapsed: false };

  function makeGroup(host, split, defs) {
    const group = {
      activeCalls: [],
      children: [],
      setActiveLeaf(leaf, opts) {
        this.activeCalls.push({ type: leaf.view.getViewType(), opts });
        for (const item of this.children) item.tabHeaderEl.classList.toggle('is-active', item === leaf);
      }
    };
    for (const [index, def] of defs.entries()) {
      const tab = document.createElement('div');
      tab.className = 'workspace-tab-header' + (def.active ? ' is-active' : '');
      tab.dataset.type = def.type;
      const title = document.createElement('div');
      title.className = 'workspace-tab-header-inner-title';
      title.textContent = def.title;
      tab.append(title);
      host.append(tab);
      const leaf = {
        parent: group,
        tabHeaderEl: tab,
        getRoot: () => split,
        getDisplayText: () => def.title,
        getViewState: () => ({ type: def.type }),
        view: { getViewType: () => def.type, getDisplayText: () => def.title }
      };
      group.children.push(leaf);
      if (index === 0 && !defs.some(d => d.active)) tab.classList.add('is-active');
    }
    return group;
  }

  const leftGroup = makeGroup(leftHost, leftSplit, [
    { type: 'file-explorer', title: '文件列表', active: true },
    { type: 'niflheim-recent-documents', title: '最近文档' }
  ]);
  const rightGroup = makeGroup(rightHost, rightSplit, [
    { type: 'outgoing-link', title: '出链' },
    { type: 'all-properties', title: '添加笔记属性' },
    { type: 'outline', title: '大纲' },
    { type: 'git-view', title: 'Source Control', active: true },
    { type: 'better-md-diff-view', title: 'Git 差异' }
  ]);
  const allLeaves = [...leftGroup.children, ...rightGroup.children];
  const events = new Set();
  const workspace = {
    leftSplit, rightSplit,
    // Mirror Obsidian's short-circuit semantics: returning truthy stops iteration immediately.
    iterateLeaves(split, fn) { for (const leaf of allLeaves) if (leaf.getRoot() === split && fn(leaf)) return true; return false; },
    iterateAllLeaves(fn) { for (const leaf of allLeaves) if (fn(leaf)) return true; return false; },
    getLeavesOfType: type => allLeaves.filter(leaf => leaf.view.getViewType() === type),
    on(name, fn) { const ref = { name, fn }; events.add(ref); return ref; },
    offref(ref) { events.delete(ref); },
    trigger(name) { for (const ref of [...events]) if (ref.name === name) ref.fn(); }
  };

  const ctx = {
    module: { exports: {} },
    document,
    window: dom.window,
    cancelAnimationFrame() {},
    ThemeSettingsModel: model,
    ToolbarModel: toolbar,
    createPersonalSettings: () => class {},
    require: () => ({ Plugin: class {}, PluginSettingTab: class {}, Notice: class {}, setIcon() {} })
  };
  const PluginClass = loadPlugin(ctx);
  const p = new PluginClass();
  const writes = [];
  Object.assign(p, {
    settings: { ...model.DEFAULTS },
    presets: [],
    toolbarPrefs: toolbar.normalizePrefs({}),
    stopped: false,
    activeEvents: [],
    fileReveals: new Map(),
    panelTools: new Map(),
    outlines: new Map(),
    sidebarHosts: new Set(),
    schedule() {},
    applySettings() {},
    effectiveValue: field => p.settings[field.key] ?? field.suggested ?? null,
    saveData: async data => { writes.push(JSON.parse(JSON.stringify(data))); },
    app: { workspace, customCss: { theme: '' } }
  });
  return { dom, document, p, leftHost, rightHost, leftGroup, rightGroup, workspace, events, writes };
}

test('hiding sidebar tabs updates DOM, switches active hidden tab without stealing focus, persists and restores on teardown', async () => {
  const f = workspaceFixture();
  f.p.syncSidebarHeaders();

  const inventory = plain(f.p.getSidebarPanels());
  assert.deepEqual(inventory.left.map(x => [x.type, x.title, x.source]), [
    ['file-explorer', '文件列表', '内置'],
    ['niflheim-recent-documents', '最近文档', 'Niflheim']
  ]);
  assert.deepEqual(inventory.right.map(x => [x.type, x.title, x.source]), [
    ['outgoing-link', '出链', '内置'],
    ['all-properties', '全部属性', '内置'],
    ['outline', '大纲', '内置'],
    ['git-view', 'Git 源码管理', '第三方插件'],
    ['better-md-diff-view', 'Git 差异', '第三方插件']
  ]);

  // Hide the currently active right sidebar tab (git-view): must switch to first visible tab (outgoing-link) with focus: false.
  await f.p.setSidebarViewHidden('git-view', true);
  assert.deepEqual(plain(f.p.toolbarPrefs.hiddenSidebarViews), ['git-view']);
  assert.deepEqual(f.writes.at(-1).toolbarPrefs, { pinned: [], hiddenSidebarViews: ['git-view'] });
  const gitTab = f.rightHost.querySelector('[data-type="git-view"]');
  const outTab = f.rightHost.querySelector('[data-type="outgoing-link"]');
  assert.equal(gitTab.classList.contains('tp-hidden-tab'), true);
  assert.equal(gitTab.getAttribute('aria-hidden'), 'true');
  assert.equal(outTab.classList.contains('is-active'), true);
  assert.deepEqual(plain(f.rightGroup.activeCalls.at(-1)), { type: 'outgoing-link', opts: { focus: false } });

  // Manually activating a hidden view later keeps the tab hidden without kicking the user out on routine sync.
  f.rightGroup.setActiveLeaf(f.rightGroup.children[3], { focus: true });
  const callCountBeforeSync = f.rightGroup.activeCalls.length;
  f.p.syncSidebarHeaders();
  assert.equal(f.rightGroup.activeCalls.length, callCountBeforeSync);
  assert.equal(gitTab.classList.contains('tp-hidden-tab'), true);

  // Teardown cleanly restores hidden tabs.
  f.p.teardown();
  assert.equal(gitTab.classList.contains('tp-hidden-tab'), false);
  assert.equal(gitTab.getAttribute('aria-hidden'), null);

  // Resetting hidden views omits toolbarPrefs when pinned is also empty.
  f.p.syncSidebarHeaders();
  await f.p.resetHiddenSidebarViews();
  assert.equal(f.p.toolbarPrefs.hiddenSidebarViews, undefined);
  assert.equal(f.writes.at(-1).toolbarPrefs, undefined);
  assert.equal(gitTab.classList.contains('tp-hidden-tab'), false);

  f.dom.window.close();
});

test('shared profile syncs hiddenSidebarViews and keeps older snapshots without it valid', async () => {
  const files = new Map();
  function machine(data) {
    let saved = data;
    const adapter = {
      async exists(name) { return files.has(name); },
      async read(name) { return files.get(name); },
      async write(name, value) { files.set(name, value); }
    };
    const plugin = {
      manifest: { id: 'niflheim' },
      app: { vault: { configDir: '.obsidian', adapter } },
      profileBase: data?.profileBase || null,
      settings: model.initialSettings(data),
      presets: model.normalizePresets(data?.savedPresets),
      toolbarPrefs: toolbar.normalizePrefs(data?.toolbarPrefs),
      async saveData(value) { saved = value; },
      settingsData(settings, presets, prefs = this.toolbarPrefs) {
        const clean = toolbar.normalizePrefs(prefs);
        const out = { ...settings, savedPresets: presets, settingsVersion: 2 };
        if (clean.pinned.length || clean.hiddenSidebarViews?.length) out.toolbarPrefs = clean;
        return out;
      }
    };
    return { plugin, store: createStore(plugin, model, toolbar), saved: () => saved };
  }

  const one = machine(null);
  one.plugin.toolbarPrefs = toolbar.normalizePrefs({ pinned: ['command:a'], hiddenSidebarViews: ['outgoing-link', 'tag'] });
  await one.store.writeSnapshot();

  const two = machine(null);
  assert.equal(await two.store.load(null), 'applied');
  assert.deepEqual(two.plugin.toolbarPrefs, { pinned: ['command:a'], hiddenSidebarViews: ['outgoing-link', 'tag'] });

  // Older profile.json without hiddenSidebarViews must still load cleanly.
  const legacy = JSON.parse(files.get(one.store.file));
  delete legacy.toolbarPrefs.hiddenSidebarViews;
  files.set(one.store.file, JSON.stringify(legacy));
  const three = machine(null);
  assert.equal(await three.store.load(null), 'applied');
  assert.deepEqual(three.plugin.toolbarPrefs, { pinned: ['command:a'] });
});

test('settings UI renders sidebar panel toggles under navigation, reacts to layout-change, rolls back failed writes and cleans up on hide', async () => {
  const f = workspaceFixture();
  f.p.toolbarPrefs = toolbar.normalizePrefs({ hiddenSidebarViews: ['stale-plugin-view'] });
  const settingsDom = new JSDOM('<body><div id="settings"></div></body>');
  const doc = settingsDom.window.document;
  const notices = [];
  class Setting {
    constructor(parent) {
      this.settingEl = parent.appendChild(doc.createElement('div'));
      this.controlEl = this.settingEl.appendChild(doc.createElement('div'));
      this.descEl = this.settingEl.appendChild(doc.createElement('div'));
    }
    setName(value) { this.settingEl.dataset.name = value; return this; }
    setDesc(value) { this.descEl.textContent = value; return this; }
    setHeading() { return this; }
    addToggle(fn) {
      const input = this.controlEl.appendChild(doc.createElement('input'));
      input.type = 'checkbox';
      const toggle = {
        toggleEl: input,
        setValue(value) { input.checked = Boolean(value); return this; },
        setDisabled(value) { input.disabled = Boolean(value); return this; },
        onChange(handler) {
          input.addEventListener('change', () => handler(input.checked));
          return this;
        }
      };
      fn(toggle);
      return this;
    }
  }
  class PluginSettingTab { constructor(app) { this.app = app; this.containerEl = doc.querySelector('#settings'); } }
  const uiCtx = { module: { exports: {} }, document: doc };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/settings-ui.js'), 'utf8'), uiCtx);
  const Tab = uiCtx.module.exports({ PluginSettingTab, Setting, Notice: class { constructor(text) { notices.push(text); } } }, model);
  const tab = new Tab(f.p.app, f.p);
  tab.display();
  tab.showPage('navigation');

  const section = doc.querySelector('[data-settings-group="sidebar-panels"]');
  assert.ok(section, 'sidebar-panels section should render inside navigation page');
  assert.equal(section.closest('[hidden]'), null);
  assert.ok(section.querySelector('[data-sidebar-side="left"]'));
  assert.ok(section.querySelector('[data-sidebar-side="right"]'));
  assert.ok(section.querySelector('[data-sidebar-side="orphan"]'), 'saved hidden view not currently open stays visible to unhide');

  const resetBtn = section.querySelector('button');
  assert.equal(resetBtn.disabled, false);
  assert.match(resetBtn.textContent, /已隐藏 1/);

  // Toggle outgoing-link off.
  const outRow = section.querySelector('[data-sidebar-view-type="outgoing-link"]');
  const outToggle = outRow.querySelector('input[type="checkbox"]');
  assert.equal(outToggle.checked, true);
  outToggle.checked = false;
  outToggle.dispatchEvent(new settingsDom.window.Event('change'));
  await new Promise(setImmediate);
  assert.deepEqual(plain(f.p.toolbarPrefs.hiddenSidebarViews), ['stale-plugin-view', 'outgoing-link']);
  assert.match(resetBtn.textContent, /已隐藏 2/);

  // Failed write snaps toggle back and notifies user.
  const originalSave = f.p.saveData;
  f.p.saveData = async () => { throw new Error('disk locked'); };
  const tagToggle = section.querySelector('[data-sidebar-view-type="all-properties"] input[type="checkbox"]');
  tagToggle.checked = false;
  tagToggle.dispatchEvent(new settingsDom.window.Event('change'));
  await new Promise(setImmediate);
  assert.equal(notices.some(msg => msg.includes('disk locked')), true);
  assert.equal(section.querySelector('[data-sidebar-view-type="all-properties"] input[type="checkbox"]').checked, true);
  f.p.saveData = originalSave;

  // Clicking "全部显示" clears hidden list and leaves button disabled afterwards.
  resetBtn.click();
  await new Promise(setImmediate);
  assert.equal(f.p.toolbarPrefs.hiddenSidebarViews, undefined);
  assert.equal(resetBtn.disabled, true);
  assert.equal(resetBtn.textContent, '全部显示');
  assert.equal(section.querySelector('[data-sidebar-side="orphan"]'), null);

  // Hiding settings tab removes layout-change subscription.
  const beforeHide = f.events.size;
  assert.ok(beforeHide > 0);
  tab.hide();
  assert.equal(f.events.size, 0);

  settingsDom.window.close();
  f.dom.window.close();
});

test('collectSidebarPanels handles short-circuit iterateLeaves fallback and DeferredView tabs without truncating', () => {
  const f = workspaceFixture();
  delete f.workspace.iterateAllLeaves;
  // Simulate Obsidian DeferredView on background tabs.
  for (const leaf of f.rightGroup.children.slice(1)) leaf.view.getViewType = () => 'deferred';
  const inventory = plain(f.p.getSidebarPanels());
  assert.equal(inventory.left.length, 2);
  assert.deepEqual(inventory.right.map(x => x.type), [
    'outgoing-link', 'all-properties', 'outline', 'git-view', 'better-md-diff-view'
  ]);
  f.dom.window.close();
});

test('unopened registered third-party views (e.g. re-enabled better-md-diff) appear in available list and open into sidebar when toggled on', async () => {
  const f = workspaceFixture();
  // Simulate better-md-diff being disabled (detached from right sidebar) and re-enabled (registered in viewRegistry only).
  const detached = f.rightGroup.children.pop();
  detached.tabHeaderEl.remove();
  const openedLeaves = [];
  f.workspace.getRightLeaf = () => ({
    async setViewState(state) {
      openedLeaves.push(state);
      const tab = f.document.createElement('div');
      tab.className = 'workspace-tab-header';
      tab.dataset.type = state.type;
      f.rightHost.append(tab);
      const leaf = {
        parent: f.rightGroup,
        tabHeaderEl: tab,
        getRoot: () => f.workspace.rightSplit,
        getDisplayText: () => 'Git 差异',
        getViewState: () => ({ type: state.type }),
        view: { getViewType: () => state.type, getDisplayText: () => 'Git 差异' }
      };
      f.rightGroup.children.push(leaf);
      f.workspace.iterateAllLeaves = fn => {
        for (const item of [...f.leftGroup.children, ...f.rightGroup.children]) if (fn(item)) return true;
        return false;
      };
      f.workspace.getLeavesOfType = type => [...f.leftGroup.children, ...f.rightGroup.children].filter(l => l.view.getViewType() === type);
    }
  });
  f.p.app.viewRegistry = {
    viewByType: {
      markdown: () => {},
      image: () => {},
      graph: () => {},
      'git-read-only-file-view': () => {},
      'git-split-diff-view': () => {},
      'better-md-diff-view': () => {},
      'outline': () => {},
      'custom-notes-panel': () => {}
    },
    typeByExtension: { md: 'markdown', png: 'image' }
  };
  f.p.app.plugins = { manifests: { 'custom-notes': { id: 'custom-notes', name: '自定义笔记面板' } } };

  // Remove detached leaf from initial iterator too.
  f.workspace.iterateAllLeaves = fn => {
    for (const item of [...f.leftGroup.children, ...f.rightGroup.children]) if (fn(item)) return true;
    return false;
  };
  f.workspace.getLeavesOfType = type => [...f.leftGroup.children, ...f.rightGroup.children].filter(l => l.view.getViewType() === type);

  const inventory = plain(f.p.getSidebarPanels());
  assert.equal(inventory.right.some(x => x.type === 'better-md-diff-view'), false);
  assert.deepEqual(inventory.available.map(x => [x.type, x.title, x.side]), [
    ['better-md-diff-view', 'Git 差异', 'right'],
    ['custom-notes-panel', '自定义笔记面板', 'right']
  ]);

  // Opening via openSidebarView restores it into the right sidebar and removes it from available.
  await f.p.openSidebarView('better-md-diff-view', 'right');
  assert.deepEqual(plain(openedLeaves), [{ type: 'better-md-diff-view', active: false }]);
  const after = plain(f.p.getSidebarPanels());
  assert.equal(after.right.some(x => x.type === 'better-md-diff-view'), true);
  assert.equal(after.available.some(x => x.type === 'better-md-diff-view'), false);

  // Opening an incompatible view detaches the temporary leaf and throws a friendly Chinese error.
  let detachedCount = 0;
  f.workspace.getRightLeaf = () => ({
    async setViewState() { throw new TypeError("Cannot read properties of undefined (reading 'split')"); },
    detach() { detachedCount++; }
  });
  await assert.rejects(f.p.openSidebarView('broken-context-view', 'right'), /依赖特定文档上下文/);
  assert.equal(detachedCount, 1);

  f.dom.window.close();
});

test('uninstalled ghost sidebar tabs auto-hide safely, separate into stale bucket, and clean up via remove / clean-all', async () => {
  const f = workspaceFixture();
  f.workspace.layoutReady = true;
  // Simulate an uninstalled plugin leaf (obsidian-git's git-history-view turned into UnknownView / lucide-ghost).
  const ghostTab = f.document.createElement('div');
  ghostTab.className = 'workspace-tab-header is-active';
  ghostTab.dataset.type = 'git-history-view';
  const ghostSvg = f.document.createElement('svg');
  ghostSvg.setAttribute('class', 'svg-icon lucide-ghost');
  ghostTab.append(ghostSvg);
  f.rightHost.append(ghostTab);
  // Clear active state on existing tabs so the ghost tab is the active tab.
  for (const child of f.rightGroup.children) child.tabHeaderEl.classList.remove('is-active');
  let detachedGhost = 0;
  let detachedLive = 0;
  f.rightGroup.children[0].detach = () => { detachedLive++; };
  const ghostLeaf = {
    parent: f.rightGroup,
    tabHeaderEl: ghostTab,
    getRoot: () => f.workspace.rightSplit,
    getDisplayText: () => 'git-history-view',
    getViewState: () => ({ type: 'git-history-view' }),
    view: { getViewType: () => 'git-history-view', getDisplayText: () => 'git-history-view', getIcon: () => 'lucide-ghost' },
    detach() {
      detachedGhost++;
      ghostTab.remove();
      const idx = f.rightGroup.children.indexOf(ghostLeaf);
      if (idx >= 0) f.rightGroup.children.splice(idx, 1);
    }
  };
  f.rightGroup.children.push(ghostLeaf);
  const allLeaves = () => [...f.leftGroup.children, ...f.rightGroup.children];
  f.workspace.iterateAllLeaves = fn => { for (const item of allLeaves()) if (fn(item)) return true; return false; };
  f.workspace.getLeavesOfType = type => allLeaves().filter(l => l.view.getViewType() === type);
  const registered = new Set(['file-explorer', 'niflheim-recent-documents', 'outgoing-link', 'all-properties', 'outline', 'git-view', 'better-md-diff-view']);
  f.p.app.viewRegistry = { getViewCreatorByType: type => (registered.has(type) ? (() => {}) : null) };
  f.p.toolbarPrefs = toolbar.normalizePrefs({ hiddenSidebarViews: ['git-history-view', 'old-deleted-view'] });

  // While layoutReady === false during early boot, never misclassify as ghost.
  f.workspace.layoutReady = false;
  f.p.syncSidebarHeaders();
  assert.equal(ghostTab.classList.contains('tp-ghost-tab'), false);

  // Once layoutReady === true, ghost tab is auto-hidden and active focus shifts to a live visible tab.
  f.workspace.layoutReady = true;
  f.p.syncSidebarHeaders();
  assert.equal(ghostTab.classList.contains('tp-ghost-tab'), true);
  assert.equal(ghostTab.classList.contains('tp-hidden-tab'), true);
  assert.equal(f.rightGroup.activeCalls.at(-1)?.type, 'outgoing-link', 'active ghost tab should switch to first visible live tab');

  // Ghost leaf is separated out of normal right-sidebar list into orphan with hasLeaf: true.
  const inv = plain(f.p.getSidebarPanels());
  assert.equal(inv.right.some(item => item.type === 'git-history-view'), false);
  assert.deepEqual(inv.orphan.map(item => [item.type, item.hasLeaf, item.side || null]), [
    ['git-history-view', true, 'right'],
    ['old-deleted-view', false, null]
  ]);

  // Safety guard: removeStaleSidebarView refuses to detach a live registered panel.
  await f.p.removeStaleSidebarView('outgoing-link');
  assert.equal(detachedLive, 0);

  // Removing a single stale view detaches the ghost leaf and removes its saved hidden entry.
  await f.p.removeStaleSidebarView('git-history-view');
  assert.equal(detachedGhost, 1);
  assert.deepEqual(plain(f.p.toolbarPrefs.hiddenSidebarViews), ['old-deleted-view']);

  // Clean-all removes remaining stale hidden entries cleanly.
  const cleaned = await f.p.cleanStaleSidebarViews();
  assert.equal(cleaned, 1);
  assert.equal(f.p.toolbarPrefs.hiddenSidebarViews, undefined);
  assert.equal(f.p.getSidebarPanels().orphan.length, 0);

  f.dom.window.close();
});

test('main-pane diff views (e.g. git-it-diff-view) and root-open views do not leak into available sidebar list while better-md-diff-view remains eligible', () => {
  const f = workspaceFixture();
  const rootSplit = { id: 'root' };
  f.workspace.rootSplit = rootSplit;
  const mainLeaf = {
    getRoot: () => rootSplit,
    getViewState: () => ({ type: 'custom-main-board' }),
    view: { getViewType: () => 'custom-main-board' }
  };
  const syncTab = f.document.createElement('div');
  syncTab.className = 'workspace-tab-header';
  syncTab.dataset.type = 'git-it-sync-view';
  f.rightHost.append(syncTab);
  const syncLeaf = {
    parent: f.rightGroup,
    tabHeaderEl: syncTab,
    getRoot: () => f.workspace.rightSplit,
    getDisplayText: () => 'Git 同步',
    getViewState: () => ({ type: 'git-it-sync-view' }),
    view: { getViewType: () => 'git-it-sync-view', getDisplayText: () => 'Git 同步', getIcon: () => 'git-branch' }
  };
  f.rightGroup.children.push(syncLeaf);
  const leaves = [...f.leftGroup.children, ...f.rightGroup.children, mainLeaf];
  f.workspace.iterateAllLeaves = fn => { for (const item of leaves) if (fn(item)) return true; return false; };
  f.p.app.viewRegistry = {
    viewByType: {
      'git-it-sync-view': () => {},
      'git-it-diff-view': () => {},
      'custom-main-board': () => {},
      'better-md-diff-view': () => {}
    },
    typeByExtension: {}
  };
  f.p.app.plugins = { manifests: { 'git-it': { id: 'git-it', name: 'Git It' } } };

  const inv = plain(f.p.getSidebarPanels());
  assert.equal(inv.right.some(x => x.type === 'git-it-sync-view'), true);
  assert.equal(inv.available.some(x => x.type === 'git-it-diff-view'), false, 'main-pane diff view must not show up as unopened sidebar panel');
  assert.equal(inv.available.some(x => x.type === 'custom-main-board'), false, 'view open in rootSplit must not show up as unopened sidebar panel');
  assert.equal(toolbar.isSidebarCandidate('better-md-diff-view'), true);
  assert.equal(toolbar.isSidebarCandidate('git-it-diff-view'), false);
  f.dom.window.close();
});

test('built stylesheet hides .tp-hidden-tab sidebar headers', () => {
  const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
  assert.match(css, /\.tp-pane-header\s+\.workspace-tab-header\.tp-hidden-tab\s*\{\s*display:\s*none;/);
});
