const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const modelPath = path.join(__dirname, '../src/toolbar-model.js');
const model = fs.existsSync(modelPath) ? require(modelPath) : {};

// Deliberately minimal in-memory DOM; not an Obsidian/browser integration test.
class Element {
  constructor(tag, doc) {
    this.tagName = tag; this.ownerDocument = doc; this.children = []; this.listeners = new Map();
    this.attributes = {}; this.style = {}; this.value = ''; this.className = ''; this._text = '';
    this.classList = {
      add: name => { this.className += ` ${name}`; },
      toggle: (name, on) => {
        const classes = new Set(this.className.split(/\s+/).filter(Boolean));
        on ? classes.add(name) : classes.delete(name); this.className = [...classes].join(' ');
      }
    };
  }
  get textContent() { return (this._text || '') + this.children.map(c => c.textContent || '').join(''); }
  set textContent(v) { this._text = v == null ? '' : String(v); this.children = []; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  removeAttribute(key) { delete this.attributes[key]; }
  addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(fn); }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  emit(type, data = {}) { for (const fn of this.listeners.get(type) || []) fn({target: this, preventDefault() {}, ...data}); }
  focus() { this.ownerDocument.activeElement = this; }
  scrollIntoView() {}
}
function harness() {
  const doc = {createElement: tag => new Element(tag, doc)};
  class Modal {
    constructor(app) { this.app = app; this.contentEl = doc.createElement('div'); this.modalEl = doc.createElement('div'); }
    open() { this.onOpen(); }
    close() { this.onClose(); }
  }
  const notices = [], executions = [];
  let source = [{id: 'a', label: 'Alpha', detail: '说明', run: () => executions.push('a')}];
  const plugin = {
    app: {}, stopped: false, toolbarPrefs: {pinned: []},
    getLauncherItems: () => source,
    togglePinned: async id => { plugin.toolbarPrefs.pinned = [id]; }
  };
  const filename = path.join(__dirname, '../src/launcher-ui.js');
  const vm = require('node:vm');
  const create = fs.existsSync(filename) ? vm.runInNewContext(`${fs.readFileSync(filename, 'utf8')}\ncreateFunctionLauncher;`) : undefined;
  assert.equal(typeof create, 'function');
  const Launcher = create({Modal, Notice: class {constructor(message) {notices.push(message);}}, setIcon: (el, icon) => {el.icon = icon;}}, model);
  const modal = new Launcher(plugin);
  const elements = (className, root = modal.contentEl) => {
    const result = [];
    function walk(el) { if (el.className.split(/\s+/).includes(className)) result.push(el); el.children.forEach(walk); }
    walk(root); return result;
  };
  return {modal, plugin, notices, executions, elements, setItems: items => {source = items;}};
}

test('launcher opens a fresh dynamic list without running actions and cleans up on close', () => {
  const h = harness(); h.modal.open();
  assert.equal(h.elements('tp-launcher-action').length, 1);
  assert.equal(h.elements('tp-launcher-pin').length, 1);
  assert.equal(h.executions.length, 0);
  const input = h.elements('tp-launcher-search')[0];
  h.modal.close();
  assert.equal(h.modal.contentEl.children.length, 0);
  assert.equal([...input.listeners.values()].reduce((n, s) => n + s.size, 0), 0);
  h.setItems([{id: 'b', label: 'Beta', run() {}}]); h.modal.open();
  assert.match(h.elements('tp-launcher-action')[0].textContent, /Beta/);
});

test('search and keyboard navigation select actions but ignore IME Enter and leave Esc native', async () => {
  const h = harness();
  h.setItems(Array.from({length: 150}, (_, i) => ({id: `item-${i}`, label: `功能 ${i}`, detail: '工具', run: () => h.executions.push(i)})));
  h.modal.open();
  assert.equal(h.elements('tp-launcher-action').length, 150);
  const input = h.elements('tp-launcher-search')[0];
  input.emit('keydown', {key: 'ArrowDown'});
  assert.equal(h.elements('tp-launcher-active')[0], h.elements('tp-launcher-row')[1]);
  input.emit('keydown', {key: 'ArrowUp'});
  input.emit('keydown', {key: 'Enter', isComposing: true});
  input.emit('keydown', {key: 'Enter', keyCode: 229});
  input.emit('compositionstart'); input.emit('keydown', {key: 'Enter'}); input.emit('compositionend');
  assert.equal(h.executions.length, 0);
  let prevented = false;
  input.emit('keydown', {key: 'Escape', preventDefault: () => {prevented = true;}});
  assert.equal(prevented, false);
  input.value = '工具 149'; input.emit('input');
  assert.equal(h.elements('tp-launcher-action').length, 1);
  input.emit('keydown', {key: 'Enter'});
  await Promise.resolve();
  assert.deepEqual(h.executions, [149]);
});

test('search displays an empty message without executing anything', () => {
  const h = harness(); h.modal.open();
  const input = h.elements('tp-launcher-search')[0]; input.value = 'no match'; input.emit('input');
  assert.equal(h.elements('tp-launcher-action').length, 0);
  assert.equal(h.elements('tp-launcher-empty').length, 1);
  input.emit('keydown', {key: 'Enter'});
  assert.equal(h.executions.length, 0);
});

const flush = () => new Promise(resolve => setImmediate(resolve));

test('unavailable favorites can be unpinned and disappear without reopening',async()=>{const h=harness();h.setItems([{id:'gone',label:'暂不可用',run:null}]);h.plugin.toolbarPrefs.pinned=['gone'];h.plugin.togglePinned=async()=>{h.plugin.toolbarPrefs.pinned=[];h.setItems([]);};h.modal.open();assert.equal(h.elements('tp-launcher-action')[0].disabled,true);assert.notEqual(h.elements('tp-launcher-pin')[0].disabled,true);h.elements('tp-launcher-pin')[0].emit('click');await flush();assert.equal(h.elements('tp-launcher-row').length,0);});

test('pin commits before rerender; failures notify without changing committed favorites', async () => {
  const h = harness(); let resolveSave;
  h.plugin.togglePinned = id => new Promise(resolve => {resolveSave = () => {h.plugin.toolbarPrefs.pinned = [id]; resolve();};});
  h.modal.open(); const pin = h.elements('tp-launcher-pin')[0];
  pin.emit('click');
  assert.equal(typeof resolveSave, 'function');
  assert.equal(h.elements('tp-launcher-pin')[0].attributes['aria-pressed'], 'false');
  assert.equal(h.executions.length, 0);
  resolveSave(); await flush();
  assert.equal(h.elements('tp-launcher-pin')[0].attributes['aria-pressed'], 'true');
  h.plugin.togglePinned = async () => {throw new Error('disk failed');};
  h.elements('tp-launcher-pin')[0].emit('click'); await flush();
  assert.match(h.notices[0], /disk failed/);
  assert.deepEqual(h.plugin.toolbarPrefs.pinned, ['a']);
});

test('click runs only the chosen action and catches synchronous and async failures', async () => {
  for (const run of [() => {throw new Error('sync failed');}, async () => {throw new Error('async failed');}]) {
    const h = harness(); h.setItems([{id: 'bad', label: '失败', run}]); h.modal.open();
    h.elements('tp-launcher-action')[0].emit('click'); await flush();
    assert.equal(h.notices.length, 1); assert.match(h.notices[0], /failed/);
  }
  const h = harness(); h.modal.open(); h.elements('tp-launcher-action')[0].emit('click'); await flush();
  assert.deepEqual(h.executions, ['a']);
});

test('closed and stopped launchers refuse actions and pinning regardless of theme', async () => {
  for (const stop of [h => h.modal.close(), h => {h.plugin.stopped = true;}]) {
    const h = harness(); let pins = 0; h.plugin.togglePinned = async () => {pins++;};
    h.modal.open(); const action = h.elements('tp-launcher-action')[0], pin = h.elements('tp-launcher-pin')[0];
    stop(h); action.emit('click'); pin.emit('click'); await flush();
    assert.equal(pins, 0); assert.equal(h.executions.length, 0);
  }
  for (const disabled of [h => {h.plugin.stopped = true;}]) {
    const h = harness(); disabled(h); h.modal.open();
    assert.equal(h.elements('tp-launcher-action').length, 0);
  }
});

test('async completion cannot rerender or close a reopened modal', async () => {
  const h = harness(); let finish;
  h.plugin.togglePinned = () => new Promise(resolve => {finish = resolve;});
  h.modal.open(); h.elements('tp-launcher-pin')[0].emit('click');
  assert.equal(typeof finish, 'function');
  h.modal.close(); h.modal.open();
  const input = h.elements('tp-launcher-search')[0]; input.value = 'unchanged';
  finish(); await flush(); assert.equal(h.elements('tp-launcher-search')[0], input);
  assert.equal(h.elements('tp-launcher-action').length, 1);
  h.setItems([{id: 'wait', label: '等待', run: () => new Promise(resolve => {finish = resolve;})}]);
  h.modal.close(); h.modal.open(); h.elements('tp-launcher-action')[0].emit('click');
  h.modal.close(); h.modal.open(); finish(); await flush();
  assert.equal(h.elements('tp-launcher-action').length, 1);
});

test('search during a pending failed save does not leave pin buttons disabled', async () => {
  const h = harness(); let rejectSave;
  h.plugin.togglePinned = () => new Promise((resolve, reject) => {rejectSave = reject;});
  h.modal.open(); h.elements('tp-launcher-pin')[0].emit('click');
  const input = h.elements('tp-launcher-search')[0]; input.emit('input');
  rejectSave(new Error('failed')); await flush();
  assert.notEqual(h.elements('tp-launcher-pin')[0].disabled, true);
});

test('preferences reject invalid shapes and IDs, strip legacy nativeSides, cap unique IDs at 30, and copy arrays', () => {
  for (const value of [null, undefined, [], 42, 'bad', true, {pinned: {}, nativeSides: 'left'}]) {
    assert.deepEqual(model.normalizePrefs(value), {pinned: []});
  }
  const input = {pinned: [null, 42, {}, '', '  ', 'x'.repeat(513), ...Array.from({length: 40}, (_, i) => `id-${i}`)], nativeSides: ['left', 'right']};
  const result = model.normalizePrefs(input);
  assert.equal(result.pinned.length, 30);
  assert.equal(result.pinned[0], 'id-0');
  assert.equal(result.pinned[29], 'id-29');
  assert.equal(Object.hasOwn(result, 'nativeSides'), false);
  assert.notEqual(result.pinned, input.pinned);
  assert.equal(input.pinned.length, 46);
});

test('display names only override the two known sidebar types', () => {
  assert.equal(model.displayName('all-properties', 'Properties'), '全部属性');
  assert.equal(model.displayName('git-view', 'Git'), 'Git 源码管理');
  assert.equal(model.displayName('outline', 'Outline'), 'Outline');
  assert.equal(model.displayName('__proto__', 'Original'), 'Original');
});

test('filter matches every case-insensitive term across label/detail and stably puts pins first', () => {
  const actions = Object.freeze([
    Object.freeze({id: 'a', label: 'Git Alpha', detail: 'SOURCE'}),
    Object.freeze({id: 'b', label: 'Git Beta', detail: 'source'}),
    Object.freeze({id: 'c', label: 'Other', detail: 'source'}),
    Object.freeze({id: 'd', label: 'Git Delta', detail: 'source'})
  ]);
  assert.deepEqual(model.filterActions(actions, '  git SOURCE  ', ['d', 'b']).map(a => a.id), ['b', 'd', 'a']);
  assert.deepEqual(model.filterActions(actions, '', []).map(a => a.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(model.filterActions(actions, 'missing', []), []);
  assert.equal(model.filterActions(actions, '', [])[0], actions[0]);
});

test('normalizes stored preferences without duplicates or legacy fields', () => {
  assert.equal(typeof model.normalizePrefs, 'function');
  assert.deepEqual(model.normalizePrefs({pinned: ['a', 'a', 'b'], nativeSides: ['right', 'bad', 'left', 'right']}), {
    pinned: ['a', 'b']
  });
});

test('formats hotkeys for Windows and macOS and renders launcher icons, shortcuts and pinned sections', () => {
  assert.equal(model.formatHotkey({modifiers: ['Mod', 'Shift'], key: 'g'}, false), 'Ctrl+Shift+G');
  assert.equal(model.formatHotkey({modifiers: ['Mod', 'Shift'], key: 'g'}, true), '⌘⇧G');
  assert.equal(model.formatHotkey({modifiers: ['Alt'], key: ' '}, false), 'Alt+Space');
  assert.equal(model.formatHotkey(null), '');
  const h = harness();
  h.setItems([
    {id: 'a', label: 'Git 差异', detail: 'Diff', icon: 'file-diff', shortcut: 'Alt+D', run() {}},
    {id: 'b', label: '关系图谱', detail: '', icon: 'git-fork', shortcut: 'Ctrl+G', run() {}}
  ]);
  h.plugin.toolbarPrefs.pinned = ['a'];
  h.modal.open();
  assert.equal(h.elements('tp-launcher-section').length, 2);
  assert.equal(h.elements('tp-launcher-icon').length, 2);
  assert.equal(h.elements('tp-launcher-icon')[0].icon, 'file-diff');
  assert.equal(h.elements('tp-launcher-kbd')[0].textContent, 'Alt+D');
  const input = h.elements('tp-launcher-search')[0];
  input.value = 'ctrl+g'; input.emit('input');
  assert.equal(h.elements('tp-launcher-row').length, 1);
  assert.match(h.elements('tp-launcher-action')[0].textContent, /关系图谱/);
});
