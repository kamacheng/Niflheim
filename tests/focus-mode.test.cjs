const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// Test-only dependencies live outside the vault; no runtime package installation.
const deps = process.env.NIFLHEIM_TEST_DEPS || path.resolve(__dirname, '../node_modules');
const {JSDOM} = require(path.join(deps, 'jsdom'));
const sourcePath = path.join(__dirname, '../src/focus-mode.js');
const source = () => fs.existsSync(sourcePath) ? require(sourcePath) : {};
function fixture() {
  const dom = new JSDOM('<body><div class="app-container"><div class="workspace-split mod-root"><div class="workspace-tabs"><div class="workspace-tab-container"><div class="workspace-leaf"><div class="workspace-leaf-content"><div class="markdown-reading-view"><div class="markdown-preview-view"><div class="markdown-preview-section"><div><p>First paragraph</p></div><div><p>Second paragraph</p></div></div></div></div></div></div><div class="workspace-leaf sibling"></div></div></div></div><div class="workspace-split mod-right-split"><div class="workspace-tabs"><div class="workspace-leaf diff"></div><div class="workspace-leaf outline"></div></div></div></div></body>', {pretendToBeVisual:true});
  const document = dom.window.document, events = new Set(), frames = new Map(), commands = [], extensions = [], notices = [];
  let frame = 0;
  dom.window.requestAnimationFrame = fn => {frames.set(++frame, fn); return frame;};
  dom.window.cancelAnimationFrame = id => frames.delete(id);
  const el = document.querySelector('.workspace-leaf-content'), leaf = {containerEl:el.parentElement, view:{containerEl:el,getViewType:()=> 'markdown'}};
  const right = {containerEl:document.querySelector('.mod-right-split'),collapsed:false,collapse(){this.collapsed=true;},expand(){this.collapsed=false;}};
  const group = {children:[],selected:null,setActiveLeaf(l){this.selected=l;for(const c of this.children)c.tabHeaderEl.classList.toggle('is-active',c===l);}};
  const makeSide = type => {const l={containerEl:document.querySelector('.'+type),parent:group,view:{getViewType:()=>type==='diff'?'better-md-diff':'outline'},getViewState:()=>({type:type==='diff'?'better-md-diff':'outline'}),getRoot:()=>right,tabHeaderEl:document.createElement('div')};group.children.push(l);return l;};
  const diff=makeSide('diff'),outline=makeSide('outline');group.setActiveLeaf(diff);
  const workspace = {activeLeaf:leaf,rightSplit:right,rootSplit:{containerEl:document.querySelector('.mod-root')},
    on(type,fn){const ref={type,fn};events.add(ref);return ref;},offref(ref){events.delete(ref);},
    trigger(type,arg){for(const e of [...events])if(e.type===type)e.fn(arg);},
    getLeavesOfType:type=>type==='outline'?[outline]:type==='markdown'?[leaf]:[],
    getMostRecentLeaf:()=>leaf,
    setActiveLeaf(l){l.parent?.setActiveLeaf(l);this.activeLeaf=l;this.trigger('active-leaf-change',l);},
    async revealLeaf(l){right.expand();group.setActiveLeaf(l);this.setActiveLeaf(l);}
  };
  const plugin={app:{workspace,customCss:{theme:'Niflheim'}},addCommand:c=>commands.push(c),registerEditorExtension:x=>extensions.push(x),stopped:false};
  const options={document,Notice:class {constructor(s){notices.push(s);}},setIcon(){},loadCM:()=>({view:require(path.join(deps,'@codemirror/view')),state:require(path.join(deps,'@codemirror/state'))})};
  const flush=()=>{for(const [id,fn] of [...frames]){frames.delete(id);fn();}};
  return {dom,document,plugin,workspace,leaf,right,group,diff,outline,events,frames,flush,commands,extensions,notices,options,create:()=>source().createFocusMode(plugin,options)};
}
test('live-preview embeds are not mistaken for the note reading host', () => {
  const f=fixture(),c=f.create();f.document.querySelector('.markdown-reading-view').remove();
  const editor=f.document.createElement('div');editor.className='cm-editor';editor.innerHTML='<div class="markdown-preview-section"><div><p>Embedded note</p></div></div>';f.leaf.view.containerEl.append(editor);
  c.enter();c.toggleParagraph();assert.equal(editor.querySelectorAll('.tp-paragraph-host,.tp-focus-block').length,0);
  c.destroy();f.dom.window.close();
});
test('late outline failure preserves a newer user active leaf', async () => {
  const f=fixture(),c=f.create();let reject;
  f.workspace.revealLeaf=()=>new Promise((resolve,fail)=>reject=fail);c.enter();const pending=c.toggleOutline();
  f.workspace.setActiveLeaf(f.diff);reject(new Error('closed'));assert.equal(await pending,false);assert.equal(f.workspace.activeLeaf,f.diff);
  c.destroy();f.dom.window.close();
});
test('Escape exits from an editor that consumes Escape in its bubble handler', () => {
  const f=fixture(),c=f.create(),editor=f.document.createElement('div');
  f.leaf.containerEl.append(editor);editor.addEventListener('keydown',event=>event.preventDefault());
  c.enter();editor.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  assert.equal(c.active,false);c.destroy();f.dom.window.close();
});
test('F6 toolbar exit returns focus to the note rather than a removed button', () => {
  const f=fixture(),c=f.create(),target=f.document.createElement('button');f.leaf.containerEl.append(target);target.focus();
  c.enter();f.document.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true}));
  assert.notEqual(f.document.activeElement,target);c.exit();assert.equal(f.document.activeElement,target);
  c.destroy();f.dom.window.close();
});
test('reading focus skips the virtual scroll spacer and Escape dismisses an image before leaving focus', () => {
  const f=fixture(),c=f.create(),section=f.document.querySelector('.markdown-preview-section'),first=section.firstElementChild;
  const spacer=f.document.createElement('div');spacer.className='markdown-preview-pusher';section.prepend(spacer);
  spacer.getBoundingClientRect=()=>({top:40,bottom:40});
  c.enter();c.toggleParagraph();
  assert(first.classList.contains('tp-focus-current'));assert(!spacer.classList.contains('tp-focus-block'));
  const lightbox=f.document.createElement('div');lightbox.className='lightbox';f.document.body.append(lightbox);
  lightbox.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  assert.equal(c.active,true);lightbox.remove();c.destroy();f.dom.window.close();
});
test('reading keyboard page navigation follows visible native block without polling', () => {
  const f=fixture(),c=f.create(),section=f.document.querySelector('.markdown-preview-section'),[first,second]=section.children;
  const scroller=f.document.querySelector('.markdown-preview-view');scroller.getBoundingClientRect=()=>({top:0,bottom:500});
  first.getBoundingClientRect=()=>({top:-200,bottom:-20});second.getBoundingClientRect=()=>({top:20,bottom:160});
  c.enter();c.toggleParagraph();scroller.dispatchEvent(new f.dom.window.KeyboardEvent('keyup',{key:'PageDown',bubbles:true}));
  assert.ok(second.classList.contains('tp-focus-current'));assert.equal(first.classList.contains('tp-focus-current'),false);
  c.destroy();f.dom.window.close();
});
test('outline remains usable, window change exits, and delayed reveal never steals a newer active leaf', async () => {
  const f=fixture(),c=f.create();c.enter();await c.toggleOutline();
  f.workspace.setActiveLeaf(f.outline);assert.equal(c.active,true);
  f.workspace.activeLeaf=f.leaf;f.workspace.trigger('window-open');assert.equal(c.active,false);
  let release;f.workspace.revealLeaf=async target=>{await new Promise(resolve=>release=resolve);f.workspace.setActiveLeaf(target);};
  f.workspace.activeLeaf=f.leaf;c.enter();const pending=c.toggleOutline();
  f.workspace.setActiveLeaf(f.diff);c.exit();release();await pending;
  assert.equal(f.workspace.activeLeaf,f.diff);assert.equal(c.active,false);
  c.destroy();f.dom.window.close();
});
test('layout reflow preserves a reading anchor and body-only exit does not touch native tabs', () => {
  const f=fixture(),c=f.create(),scroller=f.document.querySelector('.markdown-preview-view'),block=f.document.querySelector('.markdown-preview-section > div');
  scroller.scrollTop=100;scroller.getBoundingClientRect=()=>({top:0,bottom:500});
  block.getBoundingClientRect=()=>{const top=(f.document.body.classList.contains('tp-focus-mode')?180:120)-scroller.scrollTop;return {top,bottom:top+100};};
  let navigations=0;const original=f.workspace.setActiveLeaf;f.workspace.setActiveLeaf=function(...args){navigations++;return original.apply(this,args);};
  c.enter();f.flush();assert.equal(scroller.scrollTop,160);
  scroller.scrollTop=170;c.exit();f.flush();assert.equal(scroller.scrollTop,110);assert.equal(navigations,0);
  c.destroy();f.dom.window.close();
});
test('runtime onload registers commands without shortcut conflicts, toolbar entry and teardown lifecycle', async () => {
  const f=fixture(),vm=require('node:vm');
  class Plugin {async loadData(){return {};}registerView(type){f.recentViewType=type;}addSettingTab(){}addCommand(c){f.commands.push(c);}registerEvent(){}registerEditorExtension(x){f.extensions.push(x);}}
  const context={module:{exports:{}},ThemeSettingsModel:require('../src/settings-model.js'),ToolbarModel:require('../src/toolbar-model.js'),createPersonalSettings:()=>class{},
    createSharedProfile:require('../src/shared-profile.js'),
    RecentDocuments:require('../src/recent-documents.js'),createFocusMode:p=>source().createFocusMode(p,f.options),document:f.document,window:f.dom.window,
    requestAnimationFrame:f.dom.window.requestAnimationFrame,cancelAnimationFrame:f.dom.window.cancelAnimationFrame,ResizeObserver:class{observe(){}disconnect(){}},
    require:()=>({Plugin,ItemView:class{},Notice:f.options.Notice,setIcon(){}})};
  require('./helpers/load-plugin.cjs')(context);
  const p=new context.module.exports();p.manifest={id:'niflheim'};p.app=f.plugin.app;
  p.app.vault={getName:()=> 'Test',configDir:'.obsidian',adapter:{exists:async()=>false}};f.workspace.onLayoutReady=()=>{};
  await p.onload();assert.ok(p.focusMode);assert.equal(f.recentViewType,'niflheim-recent-documents');assert.ok(p.recentDocuments);
  assert.equal(p.sharedProfile.file,'.obsidian/plugins/niflheim/profile.json');
  for(const id of ['toggle-focus-mode','toggle-paragraph-focus','toggle-focus-outline','toggle-focus-typewriter']){
    const command=f.commands.find(c=>c.id===id);assert.ok(command,id);assert.equal(command.hotkeys,undefined);
  }
  p.makeBar();const button=p.bar.querySelector('[data-focus-action="enter"]');assert.ok(button);button.click();assert.equal(p.focusMode.active,true);
  p.teardown();assert.equal(p.focusMode.active,false);p.focusMode.enter();p.onunload();assert.equal(p.focusMode.active,false);assert.equal(p.focusMode.enter(),false);
  const build=fs.readFileSync(path.join(__dirname,'../build.cjs'),'utf8');assert.ok(build.includes("'focus-mode.js'"));
  f.dom.window.close();
});
test('real CM6 ViewPlugin line decorations survive edits and clear immediately without writing cm-content DOM', () => {
  const f=fixture(), previous={window:global.window,document:global.document,MutationObserver:global.MutationObserver};
  Object.assign(global,{window:f.dom.window,document:f.document,MutationObserver:f.dom.window.MutationObserver});
  const cmView=require(path.join(deps,'@codemirror/view')),cmState=require(path.join(deps,'@codemirror/state'));
  const c=f.create();assert.equal(f.extensions.length,1);
  const parent=f.document.createElement('div');f.leaf.view.containerEl.append(parent);
  const view=new cmView.EditorView({state:cmState.EditorState.create({doc:'one\ntwo\n\nother\nblock',extensions:f.extensions}),parent});
  try {
    c.enter();c.toggleParagraph();
    assert.ok(view.dom.classList.contains('tp-paragraph-host'));
    assert.deepEqual([...view.dom.querySelectorAll('.tp-focus-current')].map(el=>el.textContent),['one','two']);
    view.dispatch({selection:{anchor:10}});
    assert.deepEqual([...view.dom.querySelectorAll('.tp-focus-current')].map(el=>el.textContent),['other','block']);
    view.dispatch({changes:{from:10,insert:'X'}});
    assert.deepEqual([...view.dom.querySelectorAll('.tp-focus-current')].map(el=>el.textContent),['oXther','block']);
    c.toggleParagraph();assert.equal(view.dom.querySelectorAll('.tp-focus-current').length,0);assert.ok(!view.dom.classList.contains('tp-paragraph-host'));
    c.toggleParagraph();c.exit();assert.equal(view.dom.querySelectorAll('.tp-focus-current').length,0);
    assert.equal(view.state.doc.toString(),'one\ntwo\n\noXther\nblock');
  } finally {c.destroy();view.destroy();f.dom.window.close();Object.assign(global,previous);}
});
test('block ranges keep multiline paragraphs, headings, fences, lists, quotes, tables and selections coherent', () => {
  const fn=source().focusLineNumbers;assert.equal(typeof fn,'function');
  const text='one\ntwo\n\n# Heading\npara\nwrap\n\n```js\na\n\nb\n```\n\n- first\n  continued\n- second\n\n> quoted\n> again\n\n| A | B |\n| --- | --- |\n| C | D |';
  const at=token=>[{from:text.indexOf(token),to:text.indexOf(token)}];
  assert.deepEqual(fn(text,at('two')),[1,2]);assert.deepEqual(fn(text,at('# Heading')),[4]);
  assert.deepEqual(fn(text,at('wrap')),[5,6]);assert.deepEqual(fn(text,at('a\n\nb')),[8,9,10,11,12]);
  assert.deepEqual(fn(text,at('continued')),[14,15,16]);assert.deepEqual(fn(text,at('again')),[18,19]);
  assert.deepEqual(fn(text,at('| C')),[21,22,23]);
  assert.deepEqual(fn(text,[{from:0,to:text.indexOf('para')+2}]),[1,2,3,4,5,6]);
  assert.deepEqual(fn('Title\n=====\nbody\nnext',[{from:1,to:1}]),[1,2]);
});
test('reading paragraph mode tracks native blocks and selection without dimming outline', async () => {
  const f=fixture(),c=f.create(),section=f.document.querySelector('.markdown-preview-section'),[first,second]=section.children;
  c.enter();assert.equal(c.toggleParagraph(),true);
  assert.equal(c.paragraph,true);assert.ok(section.classList.contains('tp-paragraph-host'));
  assert.ok(first.classList.contains('tp-focus-current'));assert.ok(second.classList.contains('tp-focus-block'));
  second.querySelector('p').dispatchEvent(new f.dom.window.MouseEvent('click',{bubbles:true}));
  assert.ok(second.classList.contains('tp-focus-current'));assert.ok(!first.classList.contains('tp-focus-current'));
  const range=f.document.createRange();range.setStart(first.querySelector('p').firstChild,2);range.setEnd(second.querySelector('p').firstChild,2);
  const selection=f.dom.window.getSelection();selection.removeAllRanges();selection.addRange(range);f.document.dispatchEvent(new f.dom.window.Event('selectionchange'));
  assert.ok(first.classList.contains('tp-focus-current'));assert.ok(second.classList.contains('tp-focus-current'));
  assert.equal(f.outline.containerEl.querySelectorAll('.tp-focus-block,.tp-paragraph-host').length,0);
  const replacement=f.document.createElement('div');replacement.innerHTML='<blockquote><p>Quote</p><ul><li>Nested list</li></ul></blockquote>';
  section.replaceChildren(replacement);selection.removeAllRanges();await new Promise(resolve=>setImmediate(resolve));f.flush();
  assert.ok(replacement.classList.contains('tp-focus-current'));assert.equal(replacement.querySelectorAll('.tp-focus-block').length,0);
  c.toggleParagraph();assert.equal(f.document.querySelectorAll('.tp-paragraph-host,.tp-focus-block,.tp-focus-current').length,0);
  assert.equal(first.classList.contains('tp-focus-block'),false);c.destroy();f.dom.window.close();
});
test('outline reveals existing deferred right leaf and restores diff tab, collapse and editor focus', async () => {
  const f=fixture(),c=f.create();
  f.outline.view.getViewType=()=> 'deferred';f.right.collapsed=true;
  const input=f.document.createElement('button');f.leaf.containerEl.append(input);input.focus();
  c.enter();assert.equal(await c.toggleOutline(),true);
  assert.equal(c.active,true);assert.equal(c.outlineShown,true);assert.equal(f.group.selected,f.outline);
  assert.equal(f.workspace.activeLeaf,f.leaf);assert.equal(f.document.activeElement,input);
  assert.equal(f.right.collapsed,false);
  await c.toggleOutline();assert.equal(c.outlineShown,false);
  await c.toggleOutline();c.exit();f.flush();
  assert.equal(f.group.selected,f.diff);assert.equal(f.right.collapsed,true);assert.equal(f.workspace.activeLeaf,f.leaf);
  f.workspace.getLeavesOfType=()=>[];c.enter();assert.equal(await c.toggleOutline(),false);assert.equal(f.notices.length,1);assert.equal(c.outlineShown,false);
  c.destroy();f.dom.window.close();
});
test('deferred outline completing after exit restores native state rather than reopening focus', async () => {
  const f=fixture(),c=f.create();let release;
  f.workspace.revealLeaf=async l=>{await new Promise(resolve=>release=resolve);f.right.expand();f.workspace.setActiveLeaf(l);};
  f.right.collapsed=true;c.enter();const pending=c.toggleOutline();c.exit();release();await pending;f.flush();
  assert.equal(c.active,false);assert.equal(c.outlineShown,false);assert.equal(f.group.selected,f.diff);assert.equal(f.right.collapsed,true);
  assert.equal(f.workspace.activeLeaf,f.leaf);assert.equal(f.document.body.classList.contains('tp-focus-outline'),false);
  c.destroy();f.dom.window.close();
});
test('eligibility, native Escape priority, F6 and workspace lifecycle are fail closed', () => {
  const f=fixture(),c=f.create();
  f.plugin.app.customCss.theme='';assert.equal(c.enter(),true);c.exit();
  f.plugin.app.customCss.theme='Niflheim';f.leaf.view.getViewType=()=> 'canvas';assert.equal(c.enter(),false);
  f.leaf.view.getViewType=()=> 'markdown';
  const foreign=new JSDOM('<div></div>');const original=f.leaf.containerEl;
  f.leaf.containerEl=foreign.window.document.querySelector('div');assert.equal(c.enter(),false);f.leaf.containerEl=original;foreign.window.close();
  assert.equal(c.enter(),true);
  const key=(name,opts={})=>f.document.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...opts}));
  key('F6');assert.equal(f.document.activeElement.dataset.focusAction,'paragraph');
  key('Escape',{isComposing:true});assert.equal(c.active,true);
  for(const cls of ['menu','modal-container','suggestion-container','document-search-container']) {
    const popup=f.document.createElement('div');popup.className=cls;f.document.body.append(popup);key('Escape');assert.equal(c.active,true,cls);popup.remove();
  }
  // A key already consumed by the native capture/keymap keeps priority. An idle
  // editor bubble handler always consumes Escape and cannot block our exit.
  const consumed=new f.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});consumed.preventDefault();
  f.document.activeElement.dispatchEvent(consumed);assert.equal(c.active,true);
  key('Escape');assert.equal(c.active,false);
  c.enter();f.plugin.app.customCss.theme='Other';f.workspace.trigger('css-change');assert.equal(c.active,true);c.exit();
  f.plugin.app.customCss.theme='Niflheim';c.enter();f.workspace.setActiveLeaf(f.diff);assert.equal(c.active,false);
  f.workspace.activeLeaf=f.leaf;c.enter();original.remove();f.workspace.trigger('layout-change');assert.equal(c.active,false);
  c.destroy();assert.equal(f.events.size,0);assert.equal(f.frames.size,0);
  assert.equal(c.enter(),false);f.dom.window.close();
});
test('entry owns only CSS path and exit restores current scroll, without moving leaves', () => {
  assert.equal(typeof source().createFocusMode, 'function');
  const f=fixture(), c=f.create(), el=f.leaf.containerEl, parent=el.parentElement;
  parent.style.width='420px';
  const scroller=f.document.querySelector('.markdown-preview-view');scroller.scrollTop=120;
  assert.equal(c.enter(),true);f.flush();
  assert.equal(parent.style.width,'100%');
  assert.equal(c.active,true);assert.equal(c.paragraph,false);
  assert.ok(f.document.body.classList.contains('tp-focus-mode'));
  assert.ok(el.classList.contains('tp-focus-leaf'));assert.ok(parent.classList.contains('tp-focus-path'));
  assert.equal(el.parentElement,parent);assert.equal(parent.children.length,2);
  assert.equal(f.document.querySelectorAll('.tp-focus-controls button').length,4);
  assert.ok(f.document.querySelector('.tp-focus-hotzone .tp-focus-trigger'));
  assert.ok(f.document.querySelector('.tp-focus-toast'));
  scroller.scrollTop=640;c.exit();f.flush();
  assert.equal(parent.style.width,'420px');
  assert.equal(scroller.scrollTop,640);assert.equal(c.active,false);
  assert.equal(f.document.querySelectorAll('.tp-focus-path,.tp-focus-leaf,.tp-focus-outline-leaf,.tp-focus-outline-tabs,.tp-focus-controls,.tp-focus-hotzone,.tp-focus-toast').length,0);
  assert.equal(el.parentElement,parent);assert.equal(f.right.collapsed,false);
  c.destroy();assert.equal(f.events.size,0);assert.equal(f.frames.size,0);f.dom.window.close();
});
test('Phase 2 focus upgrades: same-group navigation keeps focus, typewriter toggles cleanly, and outline auto-creates/detaches', async () => {
  const f=fixture(), c=f.create();
  const siblingEl=f.document.querySelector('.workspace-leaf.sibling');
  const siblingContent=f.document.createElement('div'); siblingContent.className='workspace-leaf-content';
  siblingEl.append(siblingContent);
  const siblingLeaf={containerEl:siblingEl,view:{containerEl:siblingContent,getViewType:()=>'markdown'}};
  c.enter();
  assert.equal(c.toggleTypewriter(),true);
  assert.ok(f.document.body.classList.contains('tp-focus-typewriter'));
  assert.equal(f.document.querySelector('[data-focus-action="typewriter"]').getAttribute('aria-pressed'),'true');
  // Switching to another markdown leaf in the same tab group retargets without exiting.
  f.workspace.setActiveLeaf(siblingLeaf);
  assert.equal(c.active,true);
  assert.ok(siblingEl.classList.contains('tp-focus-leaf'));
  assert.equal(f.leaf.containerEl.classList.contains('tp-focus-leaf'),false);
  // Auto-create outline when no existing right outline leaf is present, then detach on exit.
  let detached=0;
  f.workspace.getLeavesOfType=()=>[];
  const tempOutline={containerEl:f.document.createElement('div'),view:{getViewType:()=>'outline'},async setViewState(){},detach(){detached++;}};
  f.right.containerEl.append(tempOutline.containerEl);
  f.workspace.getRightLeaf=()=>tempOutline;
  assert.equal(await c.toggleOutline(),true);
  assert.equal(c.outlineShown,true);
  c.exit();f.flush();
  assert.equal(detached,1);
  assert.equal(c.typewriter,false);
  assert.equal(f.document.body.classList.contains('tp-focus-typewriter'),false);
  // Focus default settings auto-enable paragraph focus and typewriter on enter.
  f.plugin.settings = {focusDefaultParagraph: true, focusDefaultTypewriter: true, focusShowTitle: true, focusWordCount: true};
  f.workspace.activeLeaf = f.leaf;
  assert.equal(c.enter(),true);
  assert.equal(c.paragraph,true);
  assert.equal(c.typewriter,true);
  assert.equal(f.document.body.classList.contains('tp-focus-show-title'),true);
  assert.ok(f.document.querySelector('.tp-focus-wordcount'));
  // Pressing F6 twice toggles focus into controls and back to the note.
  const target = f.document.createElement('button');
  f.leaf.containerEl.append(target);
  target.focus();
  f.document.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true}));
  assert.ok(f.document.querySelector('.tp-focus-controls').contains(f.document.activeElement));
  f.document.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true}));
  assert.equal(f.document.activeElement,target);
  c.exit();
  assert.equal(f.document.querySelector('.tp-focus-wordcount'),null);
  assert.equal(f.document.body.classList.contains('tp-focus-show-title'),false);
  // Entering focus mode while a sidebar leaf is active falls back to the visible Markdown leaf.
  f.workspace.activeLeaf = f.diff;
  assert.equal(c.enter(),true);
  assert.equal(f.workspace.activeLeaf,f.leaf);
  c.exit();
  // When no Markdown leaf is eligible, enter() notifies and returns false.
  f.leaf.view.getViewType = () => 'canvas';
  const beforeNotices = f.notices.length;
  assert.equal(c.enter(),false);
  assert.equal(f.notices.length, beforeNotices + 1);
  c.destroy();f.dom.window.close();
});
test('countFocusWords excludes frontmatter, markdown embeds, URLs, comments and HTML tags while keeping link labels', () => {
  const fn = source().countFocusWords;
  assert.equal(typeof fn, 'function');
  const sample = [
    '---',
    'title: Frontmatter Words Ignored',
    'tags: [one, two]',
    '---',
    '<!-- hidden html comment -->',
    '%% hidden obsidian comment %%',
    '![diagram](resources/img_01/screenshot.png)',
    '![[embedded-image.png|400]]',
    '查看 [设计文档](https://example.com/a/b/c?x=1) 与 [[Folder/Target|核心规范]] 和 [[术语表]]',
    '裸链接 https://docs.obsidian.md/Home 不应计入',
    '<div>段落</div> 中 a < b && c > d 保留'
  ].join('\n');
  const res = fn(sample);
  // Counted CJK: 查看设计文档与核心规范和术语表裸链接不应计入段落中保留 = 27
  // Counted Latin: a, b, c, d = 4 -> total 31
  assert.equal(res.count, 31);
  assert.equal(res.cjk, 27);
  assert.equal(res.latin, 4);
  assert.equal(res.minutes, 1);
  assert.deepEqual(fn(''), { count: 0, cjk: 0, latin: 0, minutes: 0 });
  // Code fences, table divider rows, and decimals/version numbers are handled cleanly.
  const prd = [
    '| 名称 | 版本 | 数量 |',
    '| --- | :---: | ---: |',
    '| 测试 | 1.0.7 | 10,000 |',
    '```javascript',
    'const x = 1;',
    '```'
  ].join('\n');
  const prdRes = fn(prd);
  // CJK: 名称版本数量测试 = 8; Latin: 1.0.7, 10,000, const, x, 1 = 5 (fence 'javascript' & table '---' excluded)
  assert.equal(prdRes.cjk, 8);
  assert.equal(prdRes.latin, 5);
  assert.equal(prdRes.count, 13);
});
test('typewriter mode pauses auto-centering during non-empty text selection and resumes on collapsed cursor', () => {
  const f = fixture(), previous = { window: global.window, document: global.document, MutationObserver: global.MutationObserver };
  Object.assign(global, { window: f.dom.window, document: f.document, MutationObserver: f.dom.window.MutationObserver });
  const cmView = require(path.join(deps, '@codemirror/view')), cmState = require(path.join(deps, '@codemirror/state'));
  const c = f.create();
  const parent = f.document.createElement('div');
  f.leaf.view.containerEl.append(parent);
  const view = new cmView.EditorView({ state: cmState.EditorState.create({ doc: 'alpha beta gamma\nsecond line\nthird line', extensions: f.extensions }), parent });
  try {
    view.scrollDOM.getBoundingClientRect = () => ({ top: 0, height: 400 });
    view.coordsAtPos = () => ({ top: 320, bottom: 340 });
    view.scrollDOM.scrollTop = 100;
    c.enter();
    c.toggleTypewriter();
    f.flush();
    // Collapsed cursor centers smoothly (320 - 180 = +140 -> 240).
    assert.equal(view.scrollDOM.scrollTop, 240);
    // Drag-selecting text (non-empty selection) must NOT jump scrollTop.
    view.scrollDOM.scrollTop = 100;
    view.dispatch({ selection: { anchor: 0, head: 10 } });
    f.flush();
    assert.equal(view.scrollDOM.scrollTop, 100);
    // Collapsing the cursor resumes typewriter centering.
    view.dispatch({ selection: { anchor: 10 } });
    f.flush();
    assert.equal(view.scrollDOM.scrollTop, 240);
  } finally {
    c.destroy();
    view.destroy();
    f.dom.window.close();
    Object.assign(global, previous);
  }
});
test('focus mode enters OS fullscreen automatically, exits on Esc/fullscreenchange, preserves pre-existing fullscreen, and handles pending exit race', async () => {
  const f = fixture(), c = f.create();
  let fsEl = null, reqCalls = 0, exitCalls = 0;
  Object.defineProperty(f.document, 'fullscreenElement', { configurable: true, get: () => fsEl });
  f.document.documentElement.requestFullscreen = async () => {
    reqCalls++;
    fsEl = f.document.documentElement;
    f.document.dispatchEvent(new f.dom.window.Event('fullscreenchange'));
  };
  f.document.exitFullscreen = async () => {
    exitCalls++;
    fsEl = null;
    f.document.dispatchEvent(new f.dom.window.Event('fullscreenchange'));
  };
  // 1. Enter requests fullscreen; exit releases it.
  assert.equal(c.enter(), true);
  await Promise.resolve();
  assert.equal(reqCalls, 1);
  assert.equal(fsEl, f.document.documentElement);
  c.exit();
  await Promise.resolve();
  assert.equal(exitCalls, 1);
  assert.equal(fsEl, null);

  // 2. External fullscreen exit (e.g. Electron Esc or F11) exits focus mode cleanly in one step.
  assert.equal(c.enter(), true);
  await Promise.resolve();
  assert.equal(reqCalls, 2);
  fsEl = null;
  f.document.dispatchEvent(new f.dom.window.Event('fullscreenchange'));
  assert.equal(c.active, false);
  assert.equal(exitCalls, 1);

  // 3. Pre-existing F11 fullscreen (is-fullscreen) is preserved untouched.
  f.document.body.classList.add('is-fullscreen');
  assert.equal(c.enter(), true);
  await Promise.resolve();
  assert.equal(reqCalls, 2);
  c.exit();
  await Promise.resolve();
  assert.equal(exitCalls, 1);
  f.document.body.classList.remove('is-fullscreen');

  // 4. Stale pending requestFullscreen resolving after exit() immediately exits fullscreen.
  let settle;
  f.document.documentElement.requestFullscreen = () => new Promise(resolve => { settle = resolve; });
  assert.equal(c.enter(), true);
  c.exit();
  fsEl = f.document.documentElement;
  settle();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(exitCalls, 2);
  assert.equal(fsEl, null);

  c.destroy();
  f.dom.window.close();
});
test('reading typewriter click keeps Paragraph A selected despite programmatic scroll event and cancels jump on double-click', async () => {
  const f = fixture();
  const c = source().createFocusMode(f.plugin, { ...f.options, pointerCenterDelay: 20 });
  const section = f.document.querySelector('.markdown-preview-section');
  const scroller = f.document.querySelector('.markdown-preview-view');
  const paraC = f.document.createElement('div');
  paraC.innerHTML = '<p>Third paragraph</p>';
  section.append(paraC);
  const [paraB, paraA] = section.children;
  scroller.scrollTop = 100;
  scroller.getBoundingClientRect = () => ({ top: 0, bottom: 500, height: 500 });
  // Simulate dynamic positions relative to scrollTop: paraB is at top of viewport, paraA is lower down.
  paraB.getBoundingClientRect = () => ({ top: 120 - scroller.scrollTop, bottom: 180 - scroller.scrollTop, height: 60 });
  paraA.getBoundingClientRect = () => ({ top: 440 - scroller.scrollTop, bottom: 500 - scroller.scrollTop, height: 60 });
  paraC.getBoundingClientRect = () => ({ top: 640 - scroller.scrollTop, bottom: 700 - scroller.scrollTop, height: 60 });

  c.enter();
  c.toggleParagraph();
  c.toggleTypewriter();
  f.flush();

  // Click Paragraph A: should highlight Paragraph A immediately, NOT jump before settle.
  const beforeScroll = scroller.scrollTop;
  paraA.querySelector('p').dispatchEvent(new f.dom.window.MouseEvent('click', { bubbles: true }));
  assert.ok(paraA.classList.contains('tp-focus-current'));
  assert.equal(paraB.classList.contains('tp-focus-current'), false);
  assert.equal(scroller.scrollTop, beforeScroll);

  // After settle delay, centerReading scrolls Paragraph A to center and fires a scroll event.
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.ok(scroller.scrollTop > beforeScroll, 'Paragraph A should scroll toward center');
  scroller.dispatchEvent(new f.dom.window.Event('scroll'));
  f.flush();
  // Programmatic scroll MUST NOT steal focus back to top-of-viewport Paragraph B!
  assert.ok(paraA.classList.contains('tp-focus-current'), 'Paragraph A must remain focused after programmatic centering scroll');
  assert.equal(paraB.classList.contains('tp-focus-current'), false);

  // Double-click: a second mousedown before settle cancels pending scroll so viewport does not jump.
  const settledScroll = scroller.scrollTop;
  paraC.querySelector('p').dispatchEvent(new f.dom.window.MouseEvent('click', { bubbles: true }));
  f.document.dispatchEvent(new f.dom.window.MouseEvent('mousedown', { bubbles: true }));
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(scroller.scrollTop, settledScroll);
  f.dom.window.dispatchEvent(new f.dom.window.MouseEvent('mouseup', { bubbles: true }));

  // Manual wheel scrolling clears programmatic lock and highlights the block crossing the center focus band.
  f.document.dispatchEvent(new f.dom.window.Event('wheel', { bubbles: true }));
  scroller.scrollTop = 450; // paraC spans 190..250, crossing 45% (225)
  scroller.dispatchEvent(new f.dom.window.Event('scroll'));
  f.flush();
  assert.ok(paraC.classList.contains('tp-focus-current'));

  c.destroy();
  f.dom.window.close();
});
test('editor typewriter defers mouse-click centering until mouseup settle so clicking or double-clicking never yanks under cursor', async () => {
  const f = fixture(), previous = { window: global.window, document: global.document, MutationObserver: global.MutationObserver };
  Object.assign(global, { window: f.dom.window, document: f.document, MutationObserver: f.dom.window.MutationObserver });
  const cmView = require(path.join(deps, '@codemirror/view')), cmState = require(path.join(deps, '@codemirror/state'));
  const c = source().createFocusMode(f.plugin, { ...f.options, pointerCenterDelay: 20 });
  const parent = f.document.createElement('div');
  f.leaf.view.containerEl.append(parent);
  const view = new cmView.EditorView({ state: cmState.EditorState.create({ doc: 'paragraph A\n\nparagraph B\n\nparagraph C', extensions: f.extensions }), parent });
  try {
    view.scrollDOM.getBoundingClientRect = () => ({ top: 0, height: 400 });
    view.coordsAtPos = () => ({ top: 320, bottom: 340 });
    view.scrollDOM.scrollTop = 100;
    c.enter();
    c.toggleTypewriter();
    f.flush();
    assert.equal(view.scrollDOM.scrollTop, 240);

    // Simulate clicking Paragraph A: mousedown + selection change MUST NOT jump while mouse button is held down.
    view.scrollDOM.scrollTop = 100;
    f.document.dispatchEvent(new f.dom.window.MouseEvent('mousedown', { bubbles: true }));
    view.dispatch({ selection: { anchor: 14 }, userEvent: 'select.pointer' });
    f.flush();
    assert.equal(view.scrollDOM.scrollTop, 100, 'must not scroll while mouse button is still down');

    // Release mouse button: still waits for settle delay so double-click is safe.
    f.dom.window.dispatchEvent(new f.dom.window.MouseEvent('mouseup', { bubbles: true }));
    assert.equal(view.scrollDOM.scrollTop, 100);

    // Second click arrives before settle -> cancels centering and selects word cleanly without scrolling.
    f.document.dispatchEvent(new f.dom.window.MouseEvent('mousedown', { bubbles: true }));
    view.dispatch({ selection: { anchor: 14, head: 23 }, userEvent: 'select.pointer' });
    f.dom.window.dispatchEvent(new f.dom.window.MouseEvent('mouseup', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(view.scrollDOM.scrollTop, 100, 'double-click word selection must not jump');

    // Clean single click: after mouseup + settle delay, collapsed cursor centers smoothly.
    f.document.dispatchEvent(new f.dom.window.MouseEvent('mousedown', { bubbles: true }));
    view.dispatch({ selection: { anchor: 0 }, userEvent: 'select.pointer' });
    f.dom.window.dispatchEvent(new f.dom.window.MouseEvent('mouseup', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(view.scrollDOM.scrollTop, 240);
  } finally {
    c.destroy();
    view.destroy();
    f.dom.window.close();
    Object.assign(global, previous);
  }
});
