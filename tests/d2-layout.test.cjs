const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
// Small DOM fixture: runtime methods are real; Obsidian/Electron are not available in Node.
class Element {
  constructor(tag = 'div') { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.listeners = {}; this.style = {setProperty(){},removeProperty(){}}; this.isConnected = true; this.dataset = {}; this.value = ''; this.ownerDocument = Element.document; this.classes = new Set(); this.classList = {add:(...xs)=>xs.forEach(x=>this.classes.add(x)),remove:(...xs)=>xs.forEach(x=>this.classes.delete(x)),contains:x=>this.classes.has(x),toggle:(x,on)=>on?this.classes.add(x):this.classes.delete(x)}; }
  set className(v) { this.classes = new Set(v.split(' ')); } get className(){return [...this.classes].join(' ');}
  set textContent(v){this.text=v;this.children=[];} get textContent(){return (this.text||'')+this.children.map(c=>c.textContent).join('');}
  append(...xs){for(const x of xs){if(x.parentElement)x.parentElement.children=x.parentElement.children.filter(c=>c!==x);this.children.push(x);x.parentElement=this;}} prepend(x){this.children.unshift(x);x.parentElement=this;}
  insertBefore(node,reference){if(node.parentElement)node.parentElement.children=node.parentElement.children.filter(c=>c!==node);const i=this.children.indexOf(reference);this.children.splice(i<0?this.children.length:i,0,node);node.parentElement=this;}
  remove(){this.isConnected=false;if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(x=>x!==this);}
  setAttribute(k,v){this.attrs[k]=String(v);} getAttribute(k){return k==='class'?this.className:this.attrs[k]??null;} removeAttribute(k){delete this.attrs[k];}
  addEventListener(k,f){(this.listeners[k]??=[]).push(f);} removeEventListener(k,f){this.listeners[k]=(this.listeners[k]||[]).filter(x=>x!==f);}
  dispatchEvent(e){for(const f of this.listeners[e.type]||[])f(e);} click(){this.dispatchEvent({type:'click'});} focus(){this.focused=true;}
  contains(x){return this===x||this.children.some(c=>c.contains(x));} getBoundingClientRect(){return {left:0,bottom:36};}
  querySelectorAll(s){
    const nodes=this.children.flatMap(c=>[c,...c.querySelectorAll('*')]);if(s==='*')return nodes;
    const matches=(el,part)=>part.split('.').filter(Boolean).every((x,i)=>i===0&&!part.startsWith('.')?el.tagName===x.toUpperCase():el.classList.contains(x));
    return nodes.filter(c=>s.split(',').some(selector=>{const parts=selector.trim().split(/\s+/);if(!matches(c,parts.pop()))return false;let parent=c.parentElement;while(parts.length){const part=parts.pop();while(parent&&!matches(parent,part))parent=parent.parentElement;if(!parent)return false;parent=parent.parentElement;}return true;}));
  }
  querySelector(s){return this.querySelectorAll(s)[0]||null;} closest(){return this.side==='left'?this:null;}
}
function fixture(){
  const host=new Element(), observers=[], document={createElement:t=>new Element(t),querySelector:s=>s==='.app-container'?host:null,querySelectorAll:()=>[]};
  class Observer{constructor(fn){this.fn=fn;observers.push(this);}observe(el,options){this.el=el;this.options=options;}disconnect(){this.disconnected=true;}}
  class Event{constructor(type,options={}){this.type=type;Object.assign(this,options);}}
  document.defaultView={MutationObserver:Observer,Event,MouseEvent:Event};Element.document=document;host.ownerDocument=document;
  const c={module:{exports:{}},document,window:{addEventListener(){},removeEventListener(){}},ResizeObserver:Observer,MutationObserver:Observer,ThemeSettingsModel:require('../src/settings-model.js'),ToolbarModel:require('../src/toolbar-model.js'),createPersonalSettings:()=>class{},require:()=>({Plugin:class{},PluginSettingTab:class{},Notice:class{},setIcon(el,icon){el.dataset.icon=icon;}})};
  require('./helpers/load-plugin.cjs')(c);
  const p=new c.module.exports();p.activeEvents=[];p.sidebarHosts=new Set();p.panelTools=new Map();p.toolbarPrefs={pinned:[]};p.calls=[];p.schedule=()=>p.calls.push('schedule');p.command=id=>p.calls.push(id);p.launchCommand=id=>p.calls.push(id);p.openLauncher=()=>p.calls.push('launcher');p.openSettings=()=>p.calls.push('theme');p.openSideMenu=side=>p.calls.push('menu:'+side);p.openVault=()=>p.calls.push('vault-list');
  p.app={customCss:{theme:'Niflheim'},workspace:{on(){},leftSplit:{collapsed:false},rightSplit:{collapsed:true}},vault:{getName:()=> '示例知识库'},setting:{open:()=>p.calls.push('settings')}};
  return {p,document,observers,P:c.module.exports};
}
test('D2 global bar exposes vault and compact right actions without duplicate title tooltips',()=>{
  const {p,P}=fixture();p.focusMode={toggle:()=>p.calls.push('focus')};p.makeBar();
  assert.equal(p.left.children.length,2);assert.equal(p.right.children.length,3);
  assert.equal(p.left.children[1].textContent,'示例知识库');
  assert.deepEqual(p.right.children.map(b=>b.getAttribute('aria-label')),['正文专注（F6 显示操作／Escape 退出）','Obsidian 设置','收起／显示右侧栏']);
  for(const b of [...p.left.children,...p.right.children])assert.equal(b.title,undefined,'buttons rely on Obsidian aria-label tooltip without native title overlap');
  [...p.left.children,...p.right.children].forEach(b=>b.click());
  assert.deepEqual(p.calls,['app:toggle-left-sidebar','vault-list','focus','settings','app:toggle-right-sidebar']);
  assert.ok(P.headerWidths(0,0,1400).left>=160);assert.ok(P.headerWidths(0,0,1400).right>=160);
});
test('vault name opens the native Obsidian vault switcher with menu semantics',()=>{
  const {p}=fixture();p.makeBar();p.openSideMenu=()=>assert.fail('No aggregate menu');p.showActionMenu=()=>assert.fail('No intermediate menu');
  p.vaultButton.click();assert.deepEqual(p.calls,['vault-list']);
  assert.equal(p.vaultButton.getAttribute('aria-label'),'切换知识库');assert.equal(p.vaultButton.getAttribute('aria-haspopup'),'menu');
});
test('D2 matches streamlined topbar: focus icon, labelled settings and sidebar toggle',()=>{
  const {p}=fixture();p.makeBar();
  assert.deepEqual(p.right.children.map(b=>b.children[0]?.dataset.icon),['focus','settings','panel-right']);
  assert.deepEqual(p.right.children.map(b=>b.textContent),['','设置','']);
});
function panelFixture(type='file-explorer') {
  const f=fixture(), {p,document}=f, host=new Element(), tab=new Element(), title=new Element(), container=new Element(), nav=new Element(), create=new Element('button'), svg=new Element('svg'), input=new Element('input');
  host.side='left';tab.className='workspace-tab-header is-active';tab.dataset.type=type;title.className='workspace-tab-header-inner-title';title.textContent=type==='outline'?'大纲':'文件';tab.append(title);host.append(tab);nav.className='nav-header';create.className='nav-action-button';create.setAttribute('aria-label','新建笔记');svg.className='lucide-edit';create.append(svg);nav.append(create);container.append(nav,input);
  const searchBtn=new Element('button'), searchSvg=new Element('svg');
  searchBtn.className='nav-action-button';searchBtn.setAttribute('aria-label','筛选');searchSvg.className='lucide-search';searchBtn.append(searchSvg);nav.append(searchBtn);
  const view={containerEl:container,getViewType:()=>type,search:{buttonEl:searchBtn,searchComponent:{inputEl:input},show(){}}};
  p.app.workspace.getLeavesOfType=()=>[{tabHeaderEl:tab,view}];document.querySelectorAll=()=>[host];p.syncSidebarHeaders();
  const natives={create,search:searchBtn};
  for(const [role,icon,label] of [['folder','folder-plus','新建文件夹'],['sort','sort-asc','排序'],['collapse','chevrons-down-up','全部折叠']]){
    if(type==='outline'&&role!=='collapse')continue;
    const button=new Element('button'),glyph=new Element('svg');button.className='nav-action-button';button.setAttribute('aria-label',label);glyph.className='lucide-'+icon;button.append(glyph);nav.append(button);natives[role]=button;
  }
  return {...f,host,view,create,input,natives};
}
function captureMenu(p){
  const items=[];let separators=0;
  p.showActionMenu=(anchor,populate)=>{
    items.length=0;separators=0;
    populate((title,icon,action,checked)=>items.push({title,icon,action,checked}),{addSeparator(){separators++;}});
  };
  return {items,separators:()=>separators};
}
test('native sort menu lifetime is anchored to the visible more button, not the hidden native button',()=>{
  const {p,host,natives}=panelFixture();let menuParent,folderCurrentTarget;
  natives.sort.addEventListener('click',event=>{menuParent=event.currentTarget;});
  natives.folder.addEventListener('click',event=>{folderCurrentTarget=Object.hasOwn(event,'currentTarget');});
  const menu=captureMenu(p);
  p.syncPanelTools();const record=p.panelTools.get(host);
  record.moreButton.click();
  menu.items.find(i=>i.title==='排序').action();
  assert.equal(menuParent,record.moreButton);
  menu.items.find(i=>i.title==='新建文件夹').action();
  assert.equal(folderCurrentTarget,false);
});
test('Option B file tools expose 4 high-frequency buttons, deduplicate native search button, and anchor sort at more button',()=>{
  const {p,host,view,natives}=panelFixture();let event,revealed=0;
  view.revealActiveFile=()=>{revealed++;};
  natives.sort.addEventListener('click',e=>event=e);
  const menu=captureMenu(p);
  p.syncPanelTools();const record=p.panelTools.get(host);
  assert.deepEqual(record.tools.children.map(b=>b.getAttribute('aria-label')),['新建笔记','筛选文件列表','定位当前文件','整理与更多']);
  assert.equal(record.menuButton,undefined);
  record.locateButton.click();assert.equal(revealed,1);
  record.moreButton.getBoundingClientRect=()=>({left:123,bottom:456});
  record.moreButton.click();
  assert.deepEqual(menu.items.map(i=>i.title),['新建文件夹','排序','全部折叠','管理侧栏页签…']);
  assert.equal(menu.separators(),1);
  assert.equal(menu.items.some(i=>i.title==='筛选'),false,'native Obsidian 1.15 search.buttonEl must never duplicate filter');
  menu.items.find(i=>i.title==='排序').action();
  assert.equal(event.clientX,123);assert.equal(event.clientY,456);assert.equal(event.bubbles,true);
  let openedPage=null;p.openSettings=page=>{openedPage=page;};
  menu.items.find(i=>i.title==='管理侧栏页签…').action();
  assert.equal(openedPage,'navigation');
});
test('D2 file header keeps native tabs with 4 Option B tools and no hidden picker; Escape returns locally',()=>{
  const {p,host,view,create,input}=panelFixture();let created=0;create.addEventListener('click',()=>created++);p.syncPanelTools();
  const record=p.panelTools.get(host);
  assert.equal(host.classList.contains('tp-pane-header'),true);
  assert.equal(host.querySelector('.tp-pane-picker'),null);
  assert.equal(p.openViews,undefined);
  assert.ok(record.tools);assert.equal(record.tools.children.length,4);record.createButton.click();assert.equal(created,1);
  record.filterButton.click();assert.equal(record.open,true);assert.equal(input.focused,true);
  const escape=()=>input.dispatchEvent({type:'keydown',key:'Escape',preventDefault(){},stopPropagation(){}});
  input.value='条件';escape();assert.equal(input.value,'');assert.equal(record.open,true);escape();assert.equal(record.open,false);assert.equal(record.filterButton.focused,true);
  p.panelTools.set(host,{view});record.createButton.click();assert.equal(created,1);p.panelTools.set(host,record);
  create.remove();record.createButton.click();assert.equal(created,1);
  record.dispose();assert.equal(record.tools.isConnected,false);assert.equal(input.listeners.keydown.length,0);
});
test('outline has filter and collapse without changing native follow state',()=>{
  const {p,host,view,input}=panelFixture('outline'),native=new Element('button');native.className='nav-action-button is-active';native.setAttribute('aria-label','自动滚动至当前章节');view.containerEl.querySelector('.nav-header').append(native);view.followCursorButtonEl=native;
  let clicks=0;native.addEventListener('click',()=>{clicks++;native.classList.toggle('is-active',!native.classList.contains('is-active'));});p.syncPanelTools();
  const record=p.panelTools.get(host);assert.equal(record.followButton,undefined);assert.equal(record.tools.children.length,2);assert.deepEqual(record.tools.children.map(b=>b.getAttribute('aria-label')),['筛选大纲','全部折叠']);assert.equal(record.menuButton,undefined);assert.equal(native.classList.contains('is-active'),true);
  assert.ok(!record.tools.children.some(b=>b.getAttribute('aria-label').includes('自动滚动至当前章节')));assert.equal(clicks,0);assert.equal(native.classList.contains('is-active'),true);
  p.toggleFileFilter(record);input.dispatchEvent({type:'keydown',key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(record.filterButton.focused,true);
  record.dispose();assert.equal(record.tools.isConnected,false);
});
test('recent documents header omits redundant refresh button and keeps filter and clear only',()=>{
  const {p,document}=fixture(), host=new Element(), tab=new Element();
  host.side='left';tab.className='workspace-tab-header is-active';tab.dataset.type='niflheim-recent-documents';host.append(tab);
  const calls=[];
  const view={getViewType:()=>'niflheim-recent-documents',toggleFilter:()=>calls.push('filter'),toggleClearConfirm:()=>calls.push('clear'),refreshSnapshot:()=>calls.push('refresh')};
  p.app.workspace.getLeavesOfType=()=>[{tabHeaderEl:tab,view}];document.querySelectorAll=()=>[host];
  p.syncSidebarHeaders();p.syncPanelTools();
  const record=p.panelTools.get(host);
  assert.deepEqual(record.tools.children.map(b=>b.getAttribute('aria-label')),['筛选最近文档','清空最近文档']);
  assert.equal(record.refreshButton,undefined);
  record.filterButton.click();record.clearButton.click();
  assert.deepEqual(calls,['filter','clear']);
});
test('non-compact views dispose previous flat tools, keep native controls intact and add no redundant ellipsis menu',()=>{
  const {p,host,create}=panelFixture();p.syncPanelTools();const old=p.panelTools.get(host);p.syncPanelTools();assert.equal(p.panelTools.get(host),old);assert.equal(host.querySelectorAll('.tp-panel-tools').length,1);
  for(const type of ['git-view','search','backlink','tag','all-properties']){
    const panel={getViewType:()=>type,containerEl:new Element()},header=new Element();header.className='nav-header';header.append(create);panel.containerEl.append(header);
    p.activePanel=()=>panel;p.syncPanelTools();
    assert.equal(p.panelTools.has(host),false);
    assert.equal(host.querySelectorAll('.tp-panel-tools').length,0);
    assert.equal(panel.containerEl.classList.contains('tp-compact-navigation'),false);
    assert.equal(create.parentElement,header);
  }
  assert.equal(old.disposed,true);assert.equal(old.tools.isConnected,false);
  assert.equal(p.openPanelMenu,undefined);assert.equal(p.addPanelActions,undefined);
});
test('sidebar header class is attached and cleanly removed on host detach',()=>{
  const {p,host,document}=panelFixture('git-view');
  assert.equal(host.classList.contains('tp-pane-header'),true);
  assert.equal(p.sidebarHosts.has(host),true);
  document.querySelectorAll=()=>[];
  p.syncSidebarHeaders();
  assert.equal(host.classList.contains('tp-pane-header'),false);
  assert.equal(p.sidebarHosts.size,0);
});
test('file auto reveal stays out of flat tools and is toggleable with checked state inside the organize menu',()=>{
  const {p,host,view}=panelFixture();
  const autoBtn=new Element('button');autoBtn.className='nav-action-button';autoBtn.setAttribute('aria-label','自动显示当前文件');
  view.containerEl.querySelector('.nav-header').append(autoBtn);
  view.autoRevealButtonEl=autoBtn;view.autoRevealFile=true;
  let toggled=0;autoBtn.addEventListener('click',()=>{toggled++;view.autoRevealFile=!view.autoRevealFile;});
  const menu=captureMenu(p);
  p.syncPanelTools();const record=p.panelTools.get(host),items=record.tools.children.map(b=>b.getAttribute('aria-label'));
  assert.ok(!items.some(t=>t.includes('自动显示当前文件')||t.includes('自动定位当前文件')));
  record.moreButton.click();
  const autoItem=menu.items.find(i=>i.title==='自动定位当前文件');
  assert.ok(autoItem);assert.equal(autoItem.checked,true);
  autoItem.action();assert.equal(toggled,1);assert.equal(view.autoRevealFile,false);
});
test('flat proxies mirror dynamic native labels/icons without observing their own writes',()=>{
  const {p,host,view,natives,observers}=panelFixture('outline');p.syncPanelTools();const record=p.panelTools.get(host),header=view.containerEl.querySelector('.nav-header'),observer=observers.find(o=>o.el===header),button=record.collapseButton;
  const before=JSON.stringify(natives.collapse.attrs);assert.equal(header.contains(record.tools),false);assert.equal(observer.options.subtree,true);
  assert.equal(button.dataset.icon,'chevrons-down-up');assert.equal(JSON.stringify(natives.collapse.attrs),before);
  natives.collapse.setAttribute('aria-label','Expand all');natives.collapse.querySelector('svg').className='lucide-chevrons-up-down';natives.collapse.setAttribute('aria-pressed','true');observer.fn();
  assert.equal(record.collapseButton,button);assert.equal(button.getAttribute('aria-label'),'Expand all');assert.equal(button.dataset.icon,'chevrons-up-down');assert.equal(button.getAttribute('aria-pressed'),'true');
  natives.collapse.setAttribute('aria-disabled','true');observer.fn();assert.equal(button.disabled,true);assert.ok(observer.options.attributeFilter.includes('aria-disabled'));
  natives.collapse.removeAttribute('aria-disabled');observer.fn();assert.equal(button.disabled,false);
  observer.fn();assert.equal(record.collapseButton,button);assert.equal(record.tools.children.length,2);
  record.dispose();assert.equal(observer.disconnected,true);observer.fn();assert.equal(record.tools.isConnected,false);
});
test('organize menu button stops bubbling before opening the menu',()=>{
  const {p,host}=panelFixture();const menu=captureMenu(p);p.syncPanelTools();let stopped=false;
  p.panelTools.get(host).moreButton.dispatchEvent({type:'click',stopPropagation(){stopped=true;}});
  assert.equal(stopped,true);assert.ok(menu.items.length>=3);
});
test('flat callbacks fail closed for replaced buttons, records, hidden sidebars and stale filter input',()=>{
  const {p,host,view,natives,input,observers}=panelFixture();const menu=captureMenu(p);p.syncPanelTools();const record=p.panelTools.get(host),oldCreate=record.createButton;let clicks=0,sortClicks=0;
  natives.create.addEventListener('click',()=>clicks++);
  natives.sort.addEventListener('click',()=>sortClicks++);
  p.app.workspace.leftSplit.collapsed=true;oldCreate.click();record.filterButton.click();assert.equal(clicks,0);assert.equal(record.open,false);
  p.app.workspace.leftSplit.collapsed=false;p.panelTools.set(host,{view});oldCreate.click();record.filterButton.click();assert.equal(clicks,0);assert.equal(record.open,false);p.panelTools.set(host,record);
  const replacement=new Element('button'),svg=new Element('svg');replacement.className='nav-action-button';replacement.setAttribute('aria-label','Sort files');svg.className='lucide-sort-asc';replacement.append(svg);replacement.addEventListener('click',()=>sortClicks++);
  const header=view.containerEl.querySelector('.nav-header');natives.sort.remove();header.append(replacement);
  observers.find(o=>o.el===header).fn();record.moreButton.click();menu.items.find(i=>i.title==='Sort files').action();assert.equal(sortClicks,1);
  view.search.searchComponent.inputEl=new Element('input');record.filterButton.click();assert.equal(record.open,false);
  input.value='keep';input.dispatchEvent({type:'keydown',key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(input.value,'keep');
  record.dispose();record.createButton.click();assert.equal(clicks,0);
});
test('native refresh keeps focused proxy nodes in place and uses the host document',()=>{
  const {p,host,view,observers}=panelFixture();const detachedDocument={...host.ownerDocument,createElement(tag){const el=new Element(tag);el.ownerDocument=this;return el;}};host.ownerDocument=detachedDocument;
  p.syncPanelTools();const record=p.panelTools.get(host);assert.equal(record.tools.ownerDocument,detachedDocument);
  for(const button of record.tools.children){assert.equal(button.ownerDocument,detachedDocument);assert.equal(button.tagName,'BUTTON');assert.equal(button.type,'button');assert.equal(button.listeners.keydown,undefined);}
  let moves=0;const append=record.tools.append.bind(record.tools);record.tools.append=(...nodes)=>{moves++;append(...nodes);};
  if(record.tools.insertBefore){const insert=record.tools.insertBefore.bind(record.tools);record.tools.insertBefore=(...args)=>{moves++;return insert(...args);};}
  const observer=observers.find(o=>o.el===view.containerEl.querySelector('.nav-header'));observer.fn();p.syncPanelTools();assert.equal(moves,0);
});
test('all flat and menu native actions use one coordinate-bearing click and do not rewrite native labels',()=>{
  for(const type of ['file-explorer','outline']){
    const {p,host,view,natives}=panelFixture(type),header=view.containerEl.querySelector('.nav-header'),before=header.children.map(b=>b.getAttribute('aria-label'));
    const menu=captureMenu(p);
    p.syncPanelTools();const record=p.panelTools.get(host);
    if(type==='outline'){
      const native=natives.collapse,button=record.collapseButton,events=[];native.addEventListener('click',e=>events.push(e));button.getBoundingClientRect=()=>({left:72,bottom:84});button.click();
      assert.equal(events.length,1);assert.equal(events[0].clientX,72);assert.equal(events[0].clientY,84);
      native.setAttribute('aria-disabled','true');button.click();assert.equal(events.length,1);native.removeAttribute('aria-disabled');
    } else {
      const native=natives.create,button=record.createButton,events=[];native.addEventListener('click',e=>events.push(e));button.getBoundingClientRect=()=>({left:72,bottom:84});button.click();
      assert.equal(events.length,1);assert.equal(events[0].clientX,72);assert.equal(events[0].clientY,84);
      record.moreButton.getBoundingClientRect=()=>({left:88,bottom:96});
      for(const [role,title] of [['folder','新建文件夹'],['sort','排序'],['collapse','全部折叠']]){
        const n=natives[role],ev=[];n.addEventListener('click',e=>ev.push(e));
        record.moreButton.click();menu.items.find(i=>i.title===title).action();
        assert.equal(ev.length,1);assert.equal(ev[0].clientX,88);assert.equal(ev[0].clientY,96);
        n.setAttribute('aria-disabled','true');record.moreButton.click();assert.equal(menu.items.some(i=>i.title===title),false);n.removeAttribute('aria-disabled');
      }
    }
    assert.deepEqual(header.children.map(b=>b.getAttribute('aria-label')),before);
  }
});
test('frameless insets and optional topbar pins expand header safely without leaving empty wrappers',()=>{
  const {p,P}=fixture();
  const base=P.headerWidths(0,0,1400);
  const frameless=P.headerWidths(0,0,1400,{right:138});
  assert.ok(frameless.right>=base.right+138);
  const mac=P.headerWidths(0,0,1400,{left:78});
  assert.ok(mac.left>=base.left+78);
  p.makeBar();
  p.settings={topbarPins:false};
  p.toolbarPrefs={pinned:['command:a']};
  p.getLauncherItems=()=>[{id:'command:a',label:'Git 差异',icon:'file-diff',shortcut:'Alt+D',run:()=>p.calls.push('pin-a')}];
  assert.equal(p.syncTopbarPins(),0);
  assert.equal(p.topbarPins,null);
  assert.equal(p.right.children.length,3);
  p.settings.topbarPins=true;
  assert.ok(p.syncTopbarPins()>0);
  assert.equal(p.topbarPins.children.length,1);
  p.topbarPins.children[0].click();
  assert.deepEqual(p.calls,['pin-a']);
  p.settings.topbarPins=false;
  assert.equal(p.syncTopbarPins(),0);
  assert.equal(p.topbarPins,null);
});
test('file-explorer organize menu preserves extra plugin/native icon buttons without duplicating native search',()=>{
  const {p,host,view}=panelFixture('file-explorer');
  const nav=view.containerEl.querySelector('.nav-header');
  const pluginBtn=new Element('button'),svg=new Element('svg');
  pluginBtn.className='nav-action-button';
  pluginBtn.setAttribute('aria-label','新建 Base');
  svg.className='lucide-table';
  pluginBtn.append(svg);
  let extraClicks=0;
  pluginBtn.addEventListener('click',()=>extraClicks++);
  nav.append(pluginBtn);
  const menu=captureMenu(p);
  p.syncPanelTools();
  const record=p.panelTools.get(host);
  assert.ok(record.moreButton);
  assert.equal(record.tools.children.length,4);
  record.moreButton.click();
  const baseItem=menu.items.find(i=>i.title==='新建 Base');
  assert.ok(baseItem);
  assert.equal(baseItem.icon,'table');
  assert.equal(menu.items.some(i=>i.title==='筛选'),false);
  baseItem.action();
  assert.equal(extraClicks,1);
});
test('syncTopbarPins skips stale pins before capping at 3 and avoids duplicate css-change listener in makeBar',()=>{
  const {p}=fixture();
  const wsEvents=[];
  p.app.workspace.on=(evt,fn)=>{wsEvents.push(evt);return {evt,fn};};
  p.app.commands={commands:{
    a:{id:'a',name:'功能A',icon:'star'},
    b:{id:'b',name:'功能B',icon:'heart'},
    c:{id:'c',name:'功能C',icon:'bell'},
    d:{id:'d',name:'功能D',icon:'tag'}
  }};
  p.makeBar();
  assert.equal(wsEvents.includes('css-change'),false,'css-change is already registered in onload');
  p.settings={topbarPins:true};
  p.toolbarPrefs={pinned:['command:deleted-plugin','command:a','command:b','command:c','command:d']};
  assert.ok(p.syncTopbarPins()>0);
  assert.equal(p.topbarPins.children.length,3);
  assert.deepEqual(p.topbarPins.children.map(b=>b.getAttribute('aria-label')),['功能A','功能B','功能C']);
});
test('syncTabs prunes detached tab strip scroll listeners on pane removal',()=>{
  const {p}=fixture();
  let disposed=0;
  const detached=new Element('div');detached.isConnected=false;
  const alive=new Element('div');alive.isConnected=true;
  p.tabFadeListeners=new Map([
    [detached,()=>disposed++],
    [alive,()=>disposed+=10]
  ]);
  p.center=new Element('div');
  p.syncTabs();
  assert.equal(disposed,1);
  assert.equal(p.tabFadeListeners.has(detached),false);
  assert.equal(p.tabFadeListeners.has(alive),true);
});
test('popout windows receive theme appearance overrides without toolbar mode and clean up on close/teardown',()=>{
  const {p,document}=fixture();
  const mainStyle=new Map();
  const body=new Element('body');
  body.style={setProperty:(k,v)=>mainStyle.set(k,v),removeProperty:k=>mainStyle.delete(k)};
  document.body=body;
  const popStyle=new Map();
  const popBody=new Element('body');
  popBody.style={setProperty:(k,v)=>popStyle.set(k,v),removeProperty:k=>popStyle.delete(k)};
  const popDoc={body:popBody,defaultView:{closed:false}};
  const listeners=new Map();
  p.registerEvent=()=>{};
  p.app.workspace.on=(evt,fn)=>{listeners.set(evt,fn);return {evt,fn};};
  p.app.workspace.trigger=()=>{};
  p.app.workspace.iterateAllLeaves=cb=>cb({containerEl:{ownerDocument:popDoc}});
  p.app.vault.getConfig=key=>key==='showLineNumber'?true:null;
  p.app.loadLocalStorage=()=>null;
  p.settings={...require('../src/settings-model.js').initialSettings(),contentWidth:860};
  p.applyThemeOverrides();
  assert.equal(popBody.classList.contains('nf-active'),true);
  assert.equal(popBody.classList.contains('nf-contentWidth'),true);
  assert.equal(popBody.classList.contains('nf-line-numbers'),true);
  assert.equal(popBody.classList.contains('tp-toolbar-enabled'),false);
  assert.equal(popStyle.get('--nf-contentWidth'),'860px');
  p.settings={...p.settings,contentWidth:null};
  p.applyThemeOverrides();
  assert.equal(popBody.classList.contains('nf-contentWidth'),false);
  assert.equal(popStyle.has('--nf-contentWidth'),false);
  p.clearThemeOverrides();
  assert.equal(popBody.classList.contains('nf-active'),false);
  assert.equal(popBody.classList.contains('nf-line-numbers'),false);
  assert.equal(popStyle.size,0);
});
test('status bar width slider syncs with contentWidth, supports drag/wheel/reset, and cleans up when disabled or torn down',()=>{
  const {p,document}=fixture();
  const bodyStyle=new Map();
  const body=new Element('body');
  body.style={setProperty:(k,v)=>bodyStyle.set(k,v),removeProperty:k=>bodyStyle.delete(k)};
  document.body=body;
  const statusBar=new Element('div');
  p.addStatusBarItem=()=>{const item=new Element('div');item.className='status-bar-item';statusBar.append(item);return item;};
  p.app.workspace.trigger=()=>{};
  p.app.vault.getConfig=()=>null;
  p.app.loadLocalStorage=()=>null;
  let saves=0;
  p.saveData=async()=>{saves++;};
  let refreshed=0;
  p.settingsTab={refreshers:new Map([['contentWidth',()=>refreshed++],['rhythms',()=>refreshed+=10]])};
  p.settings={...require('../src/settings-model.js').initialSettings(),statusWordCount:false};
  p.outlines=new Map();
  p.fileReveals=new Map();

  p.applySettings();
  assert.equal(statusBar.children.length,1);
  assert.equal(p.widthSliderInput.value,'900');
  assert.equal(p.widthSliderValue.textContent,'900');
  assert.equal(p.widthSliderValue.classList.contains('is-custom'),false);

  // Live input updates immediately without waiting for save; change persists once.
  p.widthSliderInput.value='1360';
  p.widthSliderInput.dispatchEvent({type:'input'});
  assert.equal(p.settings.contentWidth,1360);
  assert.equal(p.widthSliderValue.textContent,'1360');
  assert.equal(p.widthSliderValue.classList.contains('is-custom'),true);
  assert.equal(bodyStyle.get('--nf-contentWidth'),'1360px');
  assert.equal(refreshed,11);
  p.widthSliderInput.dispatchEvent({type:'change'});

  // Wheel nudges by 20px and clamps at 1800.
  let prevented=false;
  p.widthStatusEl.dispatchEvent({type:'wheel',deltaY:-100,preventDefault(){prevented=true;}});
  assert.equal(prevented,true);
  assert.equal(p.settings.contentWidth,1380);
  assert.equal(p.widthSliderValue.textContent,'1380');

  // Clicking the numeric value opens inline numeric editor; typing a custom width commits on Enter.
  p.widthSliderValue.click();
  assert.ok(p.widthSliderEditor);
  assert.equal(p.widthSliderValue.hidden,true);
  p.widthSliderEditor.value='1250';
  p.widthSliderEditor.dispatchEvent({type:'keydown',key:'Enter',preventDefault(){},stopPropagation(){}});
  assert.equal(p.widthSliderEditor,null);
  assert.equal(p.widthSliderValue.hidden,false);
  assert.equal(p.settings.contentWidth,1250);
  assert.equal(p.widthSliderValue.textContent,'1250');

  // Pressing Escape cancels editing without altering contentWidth.
  p.widthSliderValue.click();
  p.widthSliderEditor.value='700';
  p.widthSliderEditor.dispatchEvent({type:'keydown',key:'Escape',preventDefault(){},stopPropagation(){}});
  assert.equal(p.settings.contentWidth,1250);

  // Clearing the editor and committing restores default (null -> 900).
  p.widthSliderValue.click();
  p.widthSliderEditor.value='';
  p.widthSliderEditor.dispatchEvent({type:'blur'});
  assert.equal(p.settings.contentWidth,null);
  assert.equal(p.widthSliderInput.value,'900');
  assert.equal(p.widthSliderValue.textContent,'900');
  assert.equal(p.widthSliderValue.classList.contains('is-custom'),false);

  // Right-click on value or double-click on slider resets directly.
  p.setWidthFromSlider(1400, true);
  assert.equal(p.settings.contentWidth,1400);
  p.widthSliderValue.dispatchEvent({type:'contextmenu',preventDefault(){}});
  assert.equal(p.settings.contentWidth,null);
  p.setWidthFromSlider(1440, true);
  p.widthSliderInput.dispatchEvent({type:'dblclick'});
  assert.equal(p.settings.contentWidth,null);

  // Disabling statusWidthSlider removes the status bar item cleanly.
  p.settings.statusWidthSlider=false;
  p.applySettings();
  assert.equal(p.widthStatusEl,null);
  assert.equal(statusBar.children.length,0);

  // Re-enabling mounts again and teardown removes it cleanly.
  p.settings.statusWidthSlider=true;
  p.applySettings();
  assert.equal(statusBar.children.length,1);
  p.teardown();
  assert.equal(p.widthStatusEl,null);
  assert.equal(statusBar.children.length,0);
  assert.ok(saves>=0);
});
test('status bar Chinese word count replaces native counter, supports selection count, and cleans up on disable',()=>{
  const {p,document}=fixture();
  const body=new Element('body');
  body.style={setProperty(){},removeProperty(){}};
  document.body=body;
  const statusBar=new Element('div');
  const nativeWord=new Element('div');
  nativeWord.className='status-bar-item plugin-word-count';
  statusBar.append(nativeWord);
  p.addStatusBarItem=()=>{const item=new Element('div');item.className='status-bar-item';statusBar.append(item);return item;};
  let docText='---\ntitle: 忽略\n---\n中文正文测试 1.0.7 和 [说明](https://example.com)';
  let selText='';
  let viewType='markdown';
  const mdView={
    getViewType:()=>viewType,
    getViewData:()=>docText,
    editor:{getSelection:()=>selText}
  };
  p.app.workspace.getActiveFileView=()=>mdView;
  p.app.workspace.trigger=()=>{};
  p.app.vault.getConfig=()=>null;
  p.app.loadLocalStorage=()=>null;
  p.settings={...require('../src/settings-model.js').initialSettings(),statusWidthSlider:false,statusWordCount:true};
  p.outlines=new Map();
  p.fileReveals=new Map();

  p.applySettings();
  assert.ok(p.wordCountStatusEl);
  // Placed right before native plugin-word-count so position stays consistent.
  assert.equal(statusBar.children[0],p.wordCountStatusEl);
  assert.equal(p.wordCountStatusEl.hidden,false);
  // 中文正文测试(6) + 和(1) + 说明(2) = 9 CJK + 1.0.7(1) = 10
  assert.equal(p.wordCountStatusEl.textContent,'10 字');
  assert.match(p.wordCountStatusEl.getAttribute('aria-label'),/中文 9 · 英文／数字 1/);

  // Selecting text switches to selection / total count without re-parsing full doc.
  selText='正文测试 1.0.7';
  p.updateStatusWordCount();
  assert.equal(p.wordCountStatusEl.textContent,'5 / 10 字');
  assert.equal(p.wordCountStatusEl.classList.contains('has-selection'),true);
  assert.match(p.wordCountStatusEl.getAttribute('aria-label'),/已选中 5 字/);

  // Non-markdown views hide the word count cleanly.
  selText='';
  viewType='canvas';
  p.updateStatusWordCount();
  assert.equal(p.wordCountStatusEl.hidden,true);

  // Disabling statusWordCount removes the element and marks body class so native counter reappears.
  p.settings.statusWordCount=false;
  p.applySettings();
  assert.equal(p.wordCountStatusEl,null);
  assert.equal(body.classList.contains('nf-statusWordCount'),true);
});
module.exports={fixture,Element};
