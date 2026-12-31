const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const model = require('../src/settings-model.js');
const {fixture} = require('./helpers/tracking-fixture.cjs');
const {JSDOM} = require(path.join(process.env.NIFLHEIM_TEST_DEPS || path.resolve(__dirname, '../node_modules'), 'jsdom'));
function ui(t) {
  const {p} = fixture();
  const dom = new JSDOM('<body><div id="settings"></div><button id="outside">outside</button></body>');
  const document = dom.window.document, notices = [];
  t.after(() => { tab.hide(); dom.window.close(); });
  class Setting {
    constructor(parent) {
      this.settingEl = parent.appendChild(document.createElement('div'));
      this.controlEl = this.settingEl.appendChild(document.createElement('div'));
      this.descEl = this.settingEl.appendChild(document.createElement('div'));
    }
    setName(value) { this.settingEl.dataset.name = value; return this; }
    setDesc(value) { this.descEl.textContent = value; return this; }
    setHeading() { return this; }
    addToggle(fn) {
      const toggle = {toggleEl: this.controlEl.appendChild(document.createElement('input')),
        setValue(value) { this.toggleEl.checked = value; return this; },
        setDisabled(value) { this.toggleEl.disabled = value; return this; },
        onChange(fn) { this.changed = fn; return this; }};
      fn(toggle); return this;
    }
  }
  class PluginSettingTab { constructor(app) { this.app = app; this.containerEl = document.querySelector('#settings'); } }
  const context = {module: {exports: {}}, document};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/settings-ui.js'), 'utf8'), context);
  const Tab = context.module.exports({PluginSettingTab, Setting, Notice: class { constructor(text) { notices.push(text); } }}, model);
  const tab = new Tab(p.app, p);
  const q = selector => document.querySelector(selector);
  const button = (text, parent = document) => [...parent.querySelectorAll('button')].find(el => el.textContent === text);
  tab.display();
  return {p, tab, dom, document, notices, q, button};
}
// Model Chromium's disabling-induced blur, which jsdom does not implement.
function blurOnDisable(button) {
  const descriptor = Object.getOwnPropertyDescriptor(button.ownerDocument.defaultView.HTMLButtonElement.prototype, 'disabled');
  Object.defineProperty(button, 'disabled', {get() { return descriptor.get.call(this); }, set(value) {
    if (value && this.ownerDocument.activeElement === this) this.blur();
    descriptor.set.call(this, value);
  }});
}
const tick = () => new Promise(setImmediate);
function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return {promise, resolve, reject}; }

test('profile import still refreshes the workspace when its settings window closes during the read',async t=>{
  const {p,tab,q,button}=ui(t);
  const pending=deferred();let applies=0,scheduled=0,imports=0,writes=0;
  p.sharedProfile={restore(){imports++;return pending.promise;},writeSnapshot(){writes++;}};
  p.applySettings=()=>{applies++;};p.schedule=()=>{scheduled++;};
  tab.display();tab.showPage('presets');
  const dialog=q('.nf-profile-confirm');
  button('写入同步文件').click();await tick();
  button('取消',dialog).click();await tick();
  assert.equal(writes,0);
  button('应用同步文件').click();await tick();
  const confirm=button('确认',dialog);confirm.click();confirm.click();await tick();
  assert.equal(imports,1);assert.equal(applies,0);
  tab.hide();pending.resolve();await tick();
  assert.equal(applies,1);assert.equal(scheduled,1);
});

test('reset confirmation returns focus on cancel and success despite disabling blur', async t => {
  const {tab, p, button, document} = ui(t);
  tab.showPage('presets');
  const trigger = button('全部恢复…');
  trigger.focus(); trigger.click(); await tick();
  const confirm = button('确认恢复全部'), cancel = button('取消', confirm.parentElement);
  blurOnDisable(cancel); cancel.focus(); cancel.click(); await tick();
  assert.equal(document.activeElement, trigger, 'cancel returns to trigger');
  trigger.click(); await tick();
  const pending = deferred(); p.resetAll = () => pending.promise;
  blurOnDisable(confirm); confirm.focus(); confirm.click();
  pending.resolve(); await tick();
  assert.equal(document.activeElement, trigger, 'successful reset returns to trigger');
  assert.equal(confirm.parentElement.hidden, true);
});

for (const remaining of [false, true]) test(`delete success returns focus to ${remaining ? 'select' : 'name'}`, async t => {
  const {tab, p, q, button, document} = ui(t);
  await p.savePreset('A'); if (remaining) await p.savePreset('B');
  tab.refreshPresets(); tab.showPage('presets');
  button('删除方案…').click(); await tick();
  const confirm = button('确认删除'); blurOnDisable(confirm); confirm.focus(); confirm.click(); await tick();
  assert.equal(document.activeElement, q(remaining ? '.tp-settings-preset-select' : '.tp-settings-preset-name'));
  assert.equal(confirm.parentElement.hidden, true);
});

for (const operation of ['reset', 'delete']) {
  for (const leave of ['focus', 'page', 'display', 'hide', 'stop']) test(`${operation} completion does not steal ${leave}`, async t => {
    const {tab, p, q, button, document, notices} = ui(t);
    await p.savePreset('A'); tab.refreshPresets(); tab.showPage('presets');
    button(operation === 'reset' ? '全部恢复…' : '删除方案…').click(); await tick();
    const pending = deferred();
    p[operation === 'reset' ? 'resetAll' : 'deletePreset'] = () => pending.promise;
    const confirm = button(operation === 'reset' ? '确认恢复全部' : '确认删除');
    blurOnDisable(confirm); confirm.focus(); confirm.click();
    if (leave === 'page') tab.showPage('colors');
    if (leave === 'display') tab.display();
    if (leave === 'hide') tab.hide();
    if (leave === 'stop') p.stopped = true;
    q('#outside').focus();
    let refreshes = 0; tab.refreshPresets = () => refreshes++;
    pending.resolve(); await tick();
    assert.equal(document.activeElement, q('#outside'));
    if (leave === 'page') assert.equal(confirm.parentElement.hidden, true);
    if (leave !== 'focus') { assert.equal(refreshes, leave === 'page' && operation === 'delete' ? 1 : 0); assert.equal(notices.length, 0); }
  });
  test(`${operation} failure remains open and retryable`, async t => {
    const {tab, p, button} = ui(t);
    await p.savePreset('A'); tab.refreshPresets(); tab.showPage('presets');
    button(operation === 'reset' ? '全部恢复…' : '删除方案…').click(); await tick();
    const method = operation === 'reset' ? 'resetAll' : 'deletePreset';
    const original = p[method].bind(p); p[method] = async () => { throw Error('disk full'); };
    const confirm = button(operation === 'reset' ? '确认恢复全部' : '确认删除');
    confirm.click(); await tick(); assert.equal(confirm.disabled, false); assert.equal(confirm.parentElement.hidden, false);
    p[method] = original; confirm.click(); await tick(); assert.equal(confirm.parentElement.hidden, true);
  });
}

test('real pending deletion refreshes the hidden panel without stealing focus', async t => {
  const {p, tab, q, button, document, notices} = ui(t);
  await p.savePreset('A'); tab.refreshPresets(); tab.showPage('presets');
  button('删除方案…').click(); await tick();
  const pending = deferred(); p.saveData = () => pending.promise;
  const confirm = button('确认删除'); blurOnDisable(confirm); confirm.focus(); confirm.click(); await tick();
  tab.showPage('colors'); tab.navButtons.get('colors').focus();
  pending.resolve(); await p.saveQueue; await tick();
  assert.equal(p.presets.length, 0);
  assert.equal(document.activeElement, tab.navButtons.get('colors'));
  assert.equal(notices.length, 0);
  tab.showPage('presets');
  assert.equal(q('.tp-settings-preset-select').disabled, true);
  assert.equal(q('.tp-settings-preset-select').value, '');
  assert.equal(button('应用方案').disabled, true);
  assert.equal(button('删除方案…').disabled, true);
  assert.equal(confirm.parentElement.hidden, true);
});

test('restore group labels state exact scope without changing reset behavior or button order', async t => {
  const {p, q} = ui(t);
  const colors = q('[data-settings-group="colors"]'), headings = q('[data-settings-group="headings"]');
  assert.equal(colors.querySelector('button').textContent, '恢复本组配色');
  assert.ok(colors.textContent.includes('本组恢复石墨白和夜石深色，保留标题颜色。'));
  assert.ok(headings.firstElementChild.textContent.includes('恢复 H1–H6 排版与浅／深色颜色，以及标题装饰。'));
  assert.equal(headings.querySelector('button').textContent, '恢复本组');
  assert.equal(q('[data-settings-group="typography"] button').textContent, '恢复本组');
  p.settings.lightText = '#112233'; p.settings.darkText = '#445566'; p.settings.lightHeading1 = '#778899';
  colors.querySelector('button').click(); await tick();
  assert.equal(p.settings.lightText, model.initialSettings().lightText); assert.equal(p.settings.darkText, model.initialSettings().darkText);
  assert.equal(p.settings.lightHeading1, '#778899');
  q('[data-palette-reset]').click(); await tick(); assert.equal(p.settings.lightHeading1, model.initialSettings().lightHeading1);
});

for (const later of ['B', ' A ', null]) test(`save uses returned id and preserves later raw name ${JSON.stringify(later)}`, async t => {
  const {p, tab, q, button} = ui(t); tab.showPage('presets');
  await p.savePreset('existing'); tab.refreshPresets();
  const name = q('.tp-settings-preset-name'), pending = deferred(); let submitted;
  p.savePreset = async value => { submitted = value; await pending.promise; p.presets.push({id: 'saved-id', name: 'normalized server name', settings: {...model.DEFAULTS}}); return 'saved-id'; };
  name.value = 'A'; button('保存方案').click();
  if (later !== null) name.value = later;
  pending.resolve(); await tick();
  assert.equal(submitted, 'A');
  assert.equal(name.value, later === null ? '' : later);
  assert.equal(q('.tp-settings-preset-select').value, 'saved-id');
});

for (const leave of ['display', 'hide', 'stop']) test(`stale save after ${leave} does not refresh or notify`, async t => {
  const {p, tab, q, button, notices} = ui(t); tab.showPage('presets');
  const pending = deferred(); p.savePreset = () => pending.promise;
  q('.tp-settings-preset-name').value = 'A'; button('保存方案').click();
  if (leave === 'display') tab.display();
  if (leave === 'hide') tab.hide();
  if (leave === 'stop') p.stopped = true;
  q('.tp-settings-preset-name').value = 'B';
  let refreshes = 0; tab.refreshPresets = () => refreshes++;
  pending.resolve('saved-id'); await tick();
  assert.equal(refreshes, 0); assert.equal(notices.length, 0); assert.equal(q('.tp-settings-preset-name').value, 'B');
});

for (const leave of ['display', 'hide', 'stop']) test(`stale failed save after ${leave} does not notify`, async t => {
  const {p, tab, q, button, notices} = ui(t); tab.showPage('presets');
  const pending = deferred(); p.savePreset = () => pending.promise;
  q('.tp-settings-preset-name').value = 'A'; button('保存方案').click();
  if (leave === 'display') tab.display();
  if (leave === 'hide') tab.hide();
  if (leave === 'stop') p.stopped = true;
  q('.tp-settings-preset-name').value = 'B';
  pending.reject(Error('old failed save')); await tick();
  assert.equal(notices.length, 0);
  assert.equal(q('.tp-settings-preset-name').value, 'B');
});

test('failed save retains name and enables retry', async t => {
  const {p, q, button, notices} = ui(t);
  p.savePreset = async () => { throw Error('disk full'); };
  q('.tp-settings-preset-name').value = 'A'; const save = button('保存方案'); save.click(); await tick();
  assert.equal(q('.tp-settings-preset-name').value, 'A'); assert.equal(save.disabled, false);
  assert.equal(notices.length, 1); assert.match(notices[0], /disk full/);
});

test('real queued save cannot clear the new view palette state after redisplay', async t => {
  const {p, tab, q, button} = ui(t);
  const pending = deferred(); p.saveData = () => pending.promise;
  q('.tp-settings-preset-name').value = 'A'; button('保存方案').click(); await tick();
  tab.display(); let clears = 0; tab.clearPaletteSaveState = () => clears++;
  pending.resolve(); await tick();
  assert.equal(clears, 0);
});

test('delete cancellation returns to its trigger', async t => {
  const {p, tab, button, document} = ui(t);
  await p.savePreset('A'); tab.refreshPresets(); tab.showPage('presets');
  const trigger = button('删除方案…'); trigger.click(); await tick();
  const cancel = button('取消', button('确认删除').parentElement);
  blurOnDisable(cancel); cancel.focus(); cancel.click(); await tick();
  assert.equal(document.activeElement, trigger);
});

test('focus below sticky navigation uses measured geometry only on focus, including reverse traversal and wrapped nav', t => {
  const {tab, q, document} = ui(t);
  tab.showPage('typography');
  const nav = q('nav'), host = tab.containerEl, input = q('input[type="number"]'), slider = q('input[type="range"]');
  let navBottom = 83.5, top = 46.48;
  nav.getBoundingClientRect = () => ({top: 0, bottom: navBottom});
  input.getBoundingClientRect = slider.getBoundingClientRect = () => ({top, bottom: top + 30});
  host.scrollTop = 200;
  input.focus();
  assert.equal(host.scrollTop, 200 - (83.5 - 46.48));
  top = 100; slider.focus(); assert.equal(host.scrollTop, 200 - (83.5 - 46.48));
  host.scrollTop = 300; host.dispatchEvent(new document.defaultView.Event('scroll'));
  assert.equal(host.scrollTop, 300, 'manual scroll must not follow focus');
  navBottom = 160; top = 90; input.focus(); assert.equal(host.scrollTop, 230);
  top = 60; slider.focus(); assert.equal(host.scrollTop, 130, 'reverse traversal');
  tab.navButtons.get('typography').focus(); assert.equal(host.scrollTop, 130);
  tab.hide(); input.focus(); assert.equal(host.scrollTop, 130, 'hidden view unbinds');
});

test('settings header renders plugin version and organizes 4 clean pages with workspace focus/tuning and presets reset', t => {
  const {p, tab, q} = ui(t);
  assert.equal(q('.tp-settings-version'), null);
  p.manifest = {id: 'niflheim', version: '2.5.0'};
  tab.display();
  assert.equal(q('.tp-settings-version')?.textContent, 'v2.5.0');
  assert.equal(tab.activePage, 'colors');
  assert.deepEqual([...tab.panels.keys()], ['colors', 'typography', 'navigation', 'presets']);
  const pairBadge = q('.nf-preview-pair');
  assert.ok(pairBadge);
  assert.equal(q('.nf-preview-mode'), null);
  const before = pairBadge.textContent;
  q('[data-scheme-mode="dark"]').click();
  assert.notEqual(pairBadge.textContent, before);
  q('[data-scheme-mode="light"]').click();
  // Reset-all lives inside presets page rather than cluttering daily pages.
  assert.equal(q('[data-settings-group="reset-all"]').closest('.tp-settings-panel'), tab.panels.get('presets'));
  // Boolean toggles stay clean without redundant reset buttons.
  assert.equal(q('[data-setting-key="headingRail"] button'), null);
  tab.showPage('navigation');
  assert.equal(q('[data-setting-key="collapseRibbon"]'), null);
  assert.equal(q('[data-setting-key="alwaysClose"]'), null);
  assert.ok(q('[data-setting-key="focusDefaultParagraph"]'));
  assert.ok(q('[data-setting-key="focusDefaultTypewriter"]'));
  assert.ok(q('[data-setting-key="focusShowTitle"]'));
  assert.ok(q('[data-setting-key="focusWordCount"]'));
  assert.ok(q('[data-setting-key="focusPaddingX"]'));
  assert.ok(q('[data-setting-key="focusDimOpacity"]'));
  assert.ok(q('[data-setting-key="topbarPins"]'));
  assert.ok(q('[data-setting-key="recentLimit"]'));
  assert.ok(q('[data-setting-key="recentIncludeMedia"]'));
  assert.equal(q('[data-settings-group="workspace-tuning"] details').open, false);
});

test('personal presets support overwrite, rename, swatch cards, and JSON export/import', async t => {
  const {p, tab, q, button} = ui(t);
  p.updatePreset = async id => {
    const idx = p.presets.findIndex(x => x.id === id);
    p.presets[idx] = { ...p.presets[idx], settings: model.normalizeSettings(p.settings) };
  };
  p.renamePreset = async (id, nextName) => {
    const idx = p.presets.findIndex(x => x.id === id);
    p.presets[idx] = { ...p.presets[idx], name: nextName.trim() };
  };
  p.exportPresets = () => JSON.stringify({ schema: 1, savedPresets: p.presets });
  p.importPresets = async raw => {
    const data = JSON.parse(raw);
    for (const item of data.savedPresets) p.presets.push({ id: 'imp-' + item.name, name: item.name + ' (2)', settings: model.normalizeSettings(item.settings) });
    return data.savedPresets.length;
  };
  tab.display();
  await p.savePreset('日间手稿');
  tab.refreshPresets();
  tab.showPage('presets');
  assert.equal(q('.tp-preset-cards .tp-preset-card')?.textContent, '日间手稿');
  p.settings.contentWidth = 1040;
  button('覆盖更新').click(); await tick();
  assert.equal(p.presets[0].settings.contentWidth, 1040);
  button('重命名…').click(); await tick();
  const renameInput = q('.tp-preset-rename input');
  renameInput.value = '精修手稿';
  button('确认重命名').click(); await tick();
  assert.equal(p.presets[0].name, '精修手稿');
  button('导出全部方案').click(); await tick();
  const ioText = q('.tp-preset-io-text');
  assert.match(ioText.value, /精修手稿/);
  button('导入方案').click(); await tick();
  assert.equal(p.presets.length, 2);
});

test('refactored settings header switches light/dark directly, shows dual signature cards, and exposes rhythm presets + H1-H6 strip', async t => {
  const {p, tab, q} = ui(t);
  const switched = [];
  p.switchColorScheme = mode => { switched.push(mode); return true; };
  tab.display();
  const lightCard = q('[data-palette-id="graphite-white"]');
  const darkCard = q('[data-palette-id="night-slate"]');
  assert.ok(lightCard && darkCard);
  assert.equal(lightCard.classList.contains('is-mode-active'), true);
  assert.equal(darkCard.classList.contains('is-mode-active'), false);
  // Clicking dark in the top settings bar switches real app scheme and activates the dark signature card.
  q('[data-scheme-mode="dark"]').click();
  assert.deepEqual(switched, ['dark']);
  assert.equal(lightCard.classList.contains('is-mode-active'), false);
  assert.equal(darkCard.classList.contains('is-mode-active'), true);
  // Typography tab has reading rhythm presets and single-row H1-H6 level switcher.
  tab.showPage('typography');
  assert.equal(q('[data-rhythm-id="default"]').getAttribute('aria-pressed'), 'true');
  q('[data-rhythm-id="editorial"]').click(); await tick();
  assert.equal(p.settings.contentWidth, 760);
  assert.equal(p.settings.lineHeight, 1.7);
  assert.equal(q('[data-rhythm-id="editorial"]').getAttribute('aria-pressed'), 'true');
  q('[data-rhythm-id="default"]').click(); await tick();
  assert.equal(p.settings.contentWidth, null);
  assert.equal(p.settings.lineHeight, null);
  assert.equal(q('[data-rhythm-id="default"]').getAttribute('aria-pressed'), 'true');
  assert.equal(q('[data-heading-panel="1"]').hidden, false);
  assert.equal(q('[data-heading-panel="3"]').hidden, true);
  assert.ok(q('[data-heading-level="1"] .tp-heading-level-dot'));
  q('[data-heading-level="3"]').click();
  assert.equal(q('[data-heading-panel="1"]').hidden, true);
  assert.equal(q('[data-heading-panel="3"]').hidden, false);
});

test('switching preset cards cancels open delete confirmation and Enter submits save/rename inputs', async t => {
  const {p, tab, q, button, document} = ui(t);
  p.renamePreset = async (id, nextName) => {
    const idx = p.presets.findIndex(x => x.id === id);
    p.presets[idx] = { ...p.presets[idx], name: nextName.trim() };
  };
  await p.savePreset('方案A');
  await p.savePreset('方案B');
  tab.display();
  tab.showPage('presets');
  button('删除方案…').click(); await tick();
  const confirmBtn = button('确认删除');
  assert.equal(confirmBtn.parentElement.hidden, false);
  // Switching to card B must dismiss A's delete confirmation so A cannot be deleted accidentally.
  const cardB = [...document.querySelectorAll('.tp-preset-card')].find(el => el.textContent === '方案B');
  cardB.click();
  assert.equal(confirmBtn.parentElement.hidden, true);
  assert.equal(p.presets.length, 2);
  // Enter in new preset name input saves preset.
  const nameInput = q('.tp-settings-preset-name');
  nameInput.value = '回车方案';
  nameInput.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await tick();
  assert.ok(p.presets.some(item => item.name === '回车方案'));
});
