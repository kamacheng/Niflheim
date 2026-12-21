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
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/plugin.js'),'utf8'),c);
  const p=new c.module.exports();p.activeEvents=[];p.pickers=new Map();p.panelTools=new Map();p.toolbarPrefs={pinned:[],nativeSides:[]};p.calls=[];p.schedule=()=>p.calls.push('schedule');p.command=id=>p.calls.push(id);p.launchCommand=id=>p.calls.push(id);p.openLauncher=()=>p.calls.push('launcher');p.openSettings=()=>p.calls.push('theme');p.openSideMenu=side=>p.calls.push('menu:'+side);p.openVault=()=>p.calls.push('vault-list');
  p.app={customCss:{theme:'Niflheim'},workspace:{on(){},leftSplit:{collapsed:false},rightSplit:{collapsed:true}},vault:{getName:()=> '示例知识库'},setting:{open:()=>p.calls.push('settings')}};
  return {p,document,observers,P:c.module.exports};
}
test('D2 global bar exposes vault and direct actions, not two ellipses',()=>{
  const {p,P}=fixture();p.focusMode={toggle:()=>p.calls.push('focus')};p.makeBar();
  assert.equal(p.left.children.length,2);assert.equal(p.right.children.length,5);
  assert.equal(p.left.children[1].textContent,'示例知识库');
  assert.deepEqual(p.right.children.slice(0,4).map(b=>b.getAttribute('aria-label')),['全文搜索','功能面板','正文专注（F6 显示操作／Escape 退出）','Obsidian 设置']);
  [...p.left.children,...p.right.children].forEach(b=>b.click());
  assert.deepEqual(p.calls,['app:toggle-left-sidebar','vault-list','global-search:open','launcher','focus','settings','app:toggle-right-sidebar']);
  assert.ok(P.headerWidths(0,0,1400).left>=160);assert.ok(P.headerWidths(0,0,1400).right>=230);
});
test('vault name opens only the inline vault list with menu semantics',()=>{
  const {p}=fixture();p.makeBar();p.openSideMenu=()=>assert.fail('No aggregate menu');p.showActionMenu=()=>assert.fail('No intermediate menu');
  p.vaultButton.click();assert.deepEqual(p.calls,['vault-list']);
  assert.equal(p.vaultButton.getAttribute('aria-label'),'切换知识库');assert.equal(p.vaultButton.getAttribute('aria-haspopup'),'menu');assert.equal(p.vaultButton.getAttribute('aria-expanded'),'false');
});
test('D2 matches chosen preview: search/functions icons and labelled settings',()=>{
  const {p}=fixture();p.makeBar();
  assert.deepEqual(p.right.children.slice(0,4).map(b=>b.children[0]?.dataset.icon),['search','layout-grid','focus','settings']);
  assert.deepEqual(p.right.children.slice(0,4).map(b=>b.textContent),['','','','设置']);
});
function panelFixture(type='file-explorer') {
  const f=fixture(), {p,document}=f, host=new Element(), tab=new Element(), title=new Element(), container=new Element(), nav=new Element(), create=new Element('button'), svg=new Element('svg'), input=new Element('input');
  host.side='left';tab.className='workspace-tab-header is-active';tab.dataset.type=type;title.className='workspace-tab-header-inner-title';title.textContent=type==='outline'?'大纲':'文件';tab.append(title);host.append(tab);nav.className='nav-header';create.className='nav-action-button';create.setAttribute('aria-label','新建笔记');svg.className='lucide-edit';create.append(svg);nav.append(create);container.append(nav,input);
  const view={containerEl:container,getViewType:()=>type,search:{searchComponent:{inputEl:input},show(){}}};
  p.app.workspace.getLeavesOfType=()=>[{tabHeaderEl:tab,view}];document.querySelectorAll=()=>[host];p.syncPickers();
  const natives={create};
  for(const [role,icon,label] of [['folder','folder-plus','新建文件夹'],['sort','sort-asc','排序'],['collapse','chevrons-down-up','全部折叠']]){
    if(type==='outline'&&role!=='collapse')continue;
    const button=new Element('button'),glyph=new Element('svg');button.className='nav-action-button';button.setAttribute('aria-label',label);glyph.className='lucide-'+icon;button.append(glyph);nav.append(button);natives[role]=button;
  }
  return {...f,host,view,create,input,natives};
}
test('native sort menu lifetime is anchored to the visible proxy, not the hidden native button',()=>{
  const {p,host,natives}=panelFixture();let menuParent,folderCurrentTarget;
  natives.sort.addEventListener('click',event=>{menuParent=event.currentTarget;});
  natives.folder.addEventListener('click',event=>{folderCurrentTarget=Object.hasOwn(event,'currentTarget');});
  p.syncPanelTools();const record=p.panelTools.get(host);record.sortButton.click();
  assert.equal(menuParent,record.sortButton);
  record.folderButton.click();assert.equal(folderCurrentTarget,false);
});
test('flat file tools preserve exact native order and dispatch sort at the visible proxy',()=>{
  const {p,host,natives}=panelFixture();let event;
  natives.sort.addEventListener('click',e=>event=e);p.syncPanelTools();const record=p.panelTools.get(host);
  assert.deepEqual(record.tools.children.map(b=>b.getAttribute('aria-label')),['新建笔记','新建文件夹','筛选文件列表','排序','全部折叠']);
  assert.equal(record.menuButton,undefined);record.tools.children[3].getBoundingClientRect=()=>({left:123,bottom:456});record.tools.children[3].click();
  assert.equal(event.clientX,123);assert.equal(event.clientY,456);assert.equal(event.bubbles,true);
});
test('D2 file header is a picker plus five flat tools; Escape returns locally',()=>{
  const {p,host,view,create,input}=panelFixture();let created=0;create.addEventListener('click',()=>created++);p.syncPanelTools();
  const picker=p.pickers.get(host),record=p.panelTools.get(host);assert.equal(picker.tagName,'BUTTON');assert.equal(picker.getAttribute('aria-haspopup'),'menu');
  let switched;p.openViews=(h,a)=>switched=[h,a];picker.click();assert.deepEqual(switched,[host,picker]);
  assert.ok(record.tools);assert.equal(record.tools.children.length,5);record.createButton.click();assert.equal(created,1);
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
test('D2 replacement views dispose local tools and leave Git business controls native',()=>{
  const {p,host,view,create}=panelFixture();p.syncPanelTools();const old=p.panelTools.get(host);p.syncPanelTools();assert.equal(p.panelTools.get(host),old);assert.equal(host.querySelectorAll('.tp-panel-tools').length,1);
  const git={getViewType:()=> 'git-view',containerEl:new Element()},gitHeader=new Element();gitHeader.className='nav-header';gitHeader.append(create);git.containerEl.append(gitHeader);p.activePanel=()=>git;p.syncPanelTools();const current=p.panelTools.get(host);
  assert.equal(old.disposed,true);assert.equal(old.tools.isConnected,false);assert.equal(current.tools.children.length,1);assert.equal(git.containerEl.classList.contains('tp-compact-navigation'),false);assert.equal(create.parentElement,gitHeader);
  let items,guard;p.showActionMenu=(anchor,populate,h,isCurrent)=>{assert.equal(anchor,current.menuButton);assert.equal(h,host);guard=isCurrent;items=[];populate((title,icon,run)=>items.push({title,run}),{addSeparator(){}});};current.menuButton.click();assert.ok(items.some(i=>i.title==='新建笔记'));assert.ok(!items.some(i=>i.title.includes('原生标签栏')));assert.equal(guard(),true);p.activePanel=()=>view;assert.equal(guard(),false);
});
test('native tabs stay visible on both sides regardless of legacy preference, with no fold menu',()=>{
  const {p,host}=panelFixture('git-view');p.syncPanelTools();let guard,items;p.showActionMenu=(anchor,populate,h,isCurrent)=>{guard=isCurrent;items=[];populate((title)=>items.push(title),{addSeparator(){}});};
  for(const side of ['left','right']){host.side=side;for(const stored of [[],['left'],['right'],['left','right']]){p.toolbarPrefs.nativeSides=stored;p.syncPickers();assert.equal(host.classList.contains('tp-pane-native-tabs'),true);}}
  host.side='left';p.toolbarPrefs.nativeSides=[];p.panelTools.get(host).menuButton.click();assert.equal(guard(),true);assert.ok(!items.some(t=>t.includes('原生标签栏')));p.toolbarPrefs.nativeSides=['left'];assert.equal(guard(),true);assert.equal(p.toggleNativeTabs,undefined);
});
test('D2 pane actions and picker menus invalidate when their sidebar collapses',()=>{
  const {p,host}=panelFixture('git-view');p.syncPanelTools();const record=p.panelTools.get(host);let guard;
  p.showActionMenu=(anchor,populate,h,current)=>{guard=current;populate(()=>{},{addSeparator(){}});};
  p.openPanelMenu(record);assert.equal(guard(),true);p.app.workspace.leftSplit.collapsed=true;assert.equal(guard(),false);
  assert.equal(p.currentPanel(record),false);
  p.app.workspace.leftSplit.collapsed=false;p.openViews(host,p.pickers.get(host));assert.equal(guard(),true);
  p.app.workspace.leftSplit.collapsed=true;assert.equal(guard(),false);
});
test('D2 open panel menu expires on external native toggle or label changes',()=>{
  const {p,host,view}=panelFixture('git-view'),native=new Element('button');native.className='nav-action-button';native.setAttribute('aria-pressed','true');native.setAttribute('aria-label','Git 自动刷新');view.containerEl.querySelector('.nav-header').append(native);p.syncPanelTools();const record=p.panelTools.get(host);let guard;
  p.showActionMenu=(anchor,populate,h,current)=>{guard=current;populate(()=>{},{addSeparator(){}});};
  p.openPanelMenu(record);assert.equal(guard(),true);native.setAttribute('aria-pressed','false');assert.equal(guard(),false);
  p.openPanelMenu(record);assert.equal(guard(),true);native.setAttribute('aria-label','另一个状态');assert.equal(guard(),false);
  p.openPanelMenu(record);assert.equal(guard(),true);native.remove();assert.equal(guard(),false);
});
test('D2 native header mutations close stale menus without a workspace refresh and dispose safely',()=>{
  const {p,host,view,create,observers}=panelFixture('git-view');p.syncPanelTools();const record=p.panelTools.get(host),header=view.containerEl.querySelector('.nav-header');
  p.showActionMenu=(anchor,populate,h,guard)=>{p.menu={hide(){}};p.menuHost=h;p.menuIsCurrent=guard;populate(()=>{},{addSeparator(){}});};
  p.openPanelMenu(record);const observer=observers.find(o=>o.el===header);assert.ok(observer);
  observer.fn();assert.ok(p.menu);create.setAttribute('aria-label','已改变的原生操作');observer.fn();assert.equal(p.menu,null);
  record.dispose();assert.equal(observer.disconnected,true);p.menu={hide(){throw new Error('Disposed observer affected another menu');}};p.menuHost=host;p.menuIsCurrent=()=>false;observer.fn();assert.ok(p.menu);
});
test('file auto reveal is absent from flat tools while all native actions remain untouched',()=>{
  const {p,host,view}=panelFixture();
  for(const label of ['自动显示当前文件','排序','折叠全部']){
    const button=new Element('button');button.className='nav-action-button';button.setAttribute('aria-label',label);
    view.containerEl.querySelector('.nav-header').append(button);
    if(label==='自动显示当前文件')view.autoRevealButtonEl=button;
  }
  view.autoRevealFile=true;p.syncPanelTools();const record=p.panelTools.get(host),items=record.tools.children.map(b=>b.getAttribute('aria-label'));
  assert.ok(!items.some(t=>t.includes('自动显示当前文件')));
  for(const label of ['新建笔记','新建文件夹','排序','全部折叠'])assert.ok(items.includes(label));
  assert.equal(view.autoRevealFile,true);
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
test('flat sort stops proxy bubbling before opening the native menu',()=>{
  const {p,host,natives}=panelFixture();p.syncPanelTools();let stopped=false,clicks=0;
  natives.sort.addEventListener('click',()=>{assert.equal(stopped,true);clicks++;});
  p.panelTools.get(host).sortButton.dispatchEvent({type:'click',stopPropagation(){stopped=true;}});
  assert.equal(clicks,1);
});
test('flat callbacks fail closed for replaced buttons, records, hidden sidebars and stale filter input',()=>{
  const {p,host,view,natives,input,observers}=panelFixture();p.syncPanelTools();const record=p.panelTools.get(host),old=record.sortButton;let clicks=0;
  natives.sort.addEventListener('click',()=>clicks++);
  p.app.workspace.leftSplit.collapsed=true;old.click();record.filterButton.click();assert.equal(clicks,0);assert.equal(record.open,false);
  p.app.workspace.leftSplit.collapsed=false;p.panelTools.set(host,{view});old.click();record.filterButton.click();assert.equal(clicks,0);assert.equal(record.open,false);p.panelTools.set(host,record);
  const replacement=new Element('button'),svg=new Element('svg');replacement.className='nav-action-button';replacement.setAttribute('aria-label','Sort files');svg.className='lucide-sort-asc';replacement.append(svg);replacement.addEventListener('click',()=>clicks++);
  const header=view.containerEl.querySelector('.nav-header');natives.sort.remove();header.append(replacement);old.click();assert.equal(clicks,0);
  observers.find(o=>o.el===header).fn();old.click();assert.equal(clicks,0);record.sortButton.click();assert.equal(clicks,1);
  view.search.searchComponent.inputEl=new Element('input');record.filterButton.click();assert.equal(record.open,false);
  input.value='keep';input.dispatchEvent({type:'keydown',key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(input.value,'keep');
  record.dispose();record.sortButton.click();assert.equal(clicks,1);
});
test('native refresh keeps focused proxy nodes in place and uses the host document',()=>{
  const {p,host,view,observers}=panelFixture();const detachedDocument={...host.ownerDocument,createElement(tag){const el=new Element(tag);el.ownerDocument=this;return el;}};host.ownerDocument=detachedDocument;
  p.syncPanelTools();const record=p.panelTools.get(host);assert.equal(record.tools.ownerDocument,detachedDocument);
  for(const button of record.tools.children){assert.equal(button.ownerDocument,detachedDocument);assert.equal(button.tagName,'BUTTON');assert.equal(button.type,'button');assert.equal(button.listeners.keydown,undefined);}
  let moves=0;const append=record.tools.append.bind(record.tools);record.tools.append=(...nodes)=>{moves++;append(...nodes);};
  if(record.tools.insertBefore){const insert=record.tools.insertBefore.bind(record.tools);record.tools.insertBefore=(...args)=>{moves++;return insert(...args);};}
  const observer=observers.find(o=>o.el===view.containerEl.querySelector('.nav-header'));observer.fn();p.syncPanelTools();assert.equal(moves,0);
});
test('all flat native actions use one coordinate-bearing click and do not rewrite native labels',()=>{
  for(const type of ['file-explorer','outline']){
    const {p,host,view,natives}=panelFixture(type),header=view.containerEl.querySelector('.nav-header'),before=header.children.map(b=>b.getAttribute('aria-label'));
    p.syncPanelTools();const record=p.panelTools.get(host);
    for(const role of type==='outline'?['collapse']:['create','folder','sort','collapse']){
      const native=natives[role],button=record[role+'Button'],events=[];native.addEventListener('click',e=>events.push(e));button.getBoundingClientRect=()=>({left:72,bottom:84});button.click();
      assert.equal(events.length,1);assert.equal(events[0].clientX,72);assert.equal(events[0].clientY,84);
      native.setAttribute('aria-disabled','true');button.click();assert.equal(events.length,1);native.removeAttribute('aria-disabled');
    }
    assert.deepEqual(header.children.map(b=>b.getAttribute('aria-label')),before);
  }
});
module.exports={fixture,Element};
