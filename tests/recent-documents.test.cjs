const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const modulePath=path.join(__dirname,'../src/recent-documents.js');
function model(){assert.ok(fs.existsSync(modulePath),'最近文档模块尚未实现');return require(modulePath);}
function fixture(saved,times){
 const clock={value:new Date(2026,9,22,17,30).getTime()};
 const m=model();assert.equal(typeof m.create,'function','最近文档控制器尚未实现');
 const {JSDOM}=require(path.join(process.env.NIFLHEIM_TEST_DEPS||path.resolve(__dirname,'../node_modules'),'jsdom'));
 const dom=new JSDOM('<body></body>'),document=dom.window.document;
 function events(){const handlers=new Map();return {on(name,fn){const ref={name,fn};if(!handlers.has(name))handlers.set(name,[]);handlers.get(name).push(ref);return ref;},emit(name,...args){for(const ref of handlers.get(name)||[])ref.fn(...args);}};}
 const files=new Map(['A/note.md','B/note.md','current.md','<img>.md'].map(p=>[p,{path:p,extension:'md',basename:p.split('/').pop().slice(0,-3)}]));
 const views=new Map(),leaves=[],writes=[],notices=[],commands=[];
 const workspace=Object.assign(events(),{activeLeaf:null,getActiveFile(){return this.activeLeaf?.view?.file||null;},getLastOpenFiles:()=>['A/note.md','B/note.md','missing.md'],getLeavesOfType:type=>leaves.filter(l=>l.getViewState().type===type),iterateAllLeaves(fn){for(const l of leaves)fn(l);},async revealLeaf(l){this.activeLeaf=l;},setActiveLeaf(l){this.activeLeaf=l;},getLeaf(mode){workspace.openMode=mode;return {openFile:async f=>{workspace.opened=f;}};},getLeftLeaf(){const leaf={tabHeaderEl:document.createElement('div'),getViewState:()=>({type:leaf.view?.getViewType()}),setViewState:async s=>{leaf.view=views.get(s.type)(leaf);await leaf.view.onOpen();}};leaves.push(leaf);return leaf;}});
 const vault=Object.assign(events(),{getAbstractFileByPath:p=>files.get(p)});
 class ItemView{constructor(leaf){this.leaf=leaf;this.contentEl=document.createElement('div');document.body.append(this.contentEl);}}
 const plugin={app:{workspace,vault},stopped:false,settings:{retained:7},presets:[],registerView:(type,make)=>views.set(type,make),registerEvent:()=>{},addCommand:c=>commands.push(c),saveData(){assert.fail('访问文档不允许写入插件设置');}};
 const history={recentDocuments:saved,recentDocumentTimes:times,write:data=>writes.push(structuredClone(data))};
 const c=m.create(plugin,{ItemView,Notice:class{constructor(text){notices.push(text);}},now:()=>clock.value},history);plugin.recentDocuments=c;
 return {m,c,plugin,history,workspace,vault,files,views,leaves,writes,notices,commands,document,dom,clock};
}
test('首次载入继承原生历史，访问已开标签置顶且仅写入本机历史',async()=>{
 const f=fixture();f.workspace.activeLeaf={view:{file:f.files.get('current.md'),getViewType:()=> 'markdown'}};
 f.c.start();await f.c.pending;
 assert.deepEqual(f.c.paths,['current.md','A/note.md','B/note.md']);
 f.workspace.emit('file-open',f.files.get('B/note.md'));await f.c.pending;
 assert.equal(f.c.paths[0],'B/note.md');assert.deepEqual(Object.keys(f.writes.at(-1)).sort(),['recentDocumentTimes','recentDocuments']);
 f.workspace.emit('active-leaf-change',{view:{file:f.files.get('A/note.md'),getViewType:()=> 'markdown'}});await f.c.pending;
 assert.equal(f.writes.at(-1).recentDocuments[0],'A/note.md');
 f.workspace.emit('active-leaf-change',{view:{getViewType:()=>f.m.TYPE}});
 assert.equal(f.c.paths[0],'A/note.md');
 const f2=fixture(f.writes.at(-1).recentDocuments);f2.c.start();assert.deepEqual(f2.c.paths,f.c.paths);
});
test('重命名删除事件更新记录，停用后的旧事件不能写入',async()=>{
 const f=fixture(['A/note.md','B/note.md']);f.c.start();await f.c.pending;
 const renamed={path:'Renamed/note.md',extension:'md',basename:'note'};f.files.delete('A/note.md');f.files.set(renamed.path,renamed);
 f.vault.emit('rename',{path:'Renamed'},'A');await f.c.pending;
 assert.deepEqual(f.c.paths,['Renamed/note.md','B/note.md']);
 f.files.delete('Renamed/note.md');f.vault.emit('delete',{path:'Renamed'});await f.c.pending;
 assert.deepEqual(f.c.paths,['B/note.md']);
 f.plugin.stopped=true;const before=f.writes.length;f.workspace.emit('file-open',f.files.get('current.md'));f.vault.emit('delete',{path:'B'});
 assert.equal(f.writes.length,before);assert.deepEqual(f.c.paths,['B/note.md']);
});
test('原生最近文档页签显示安全文本、同名路径和当前项，键盘可移动',async()=>{
 const f=fixture(['A/note.md','B/note.md','<img>.md']);f.c.start();await f.c.pending;
 assert.ok(f.views.has(f.m.TYPE),'未注册原生侧栏视图');
 assert.equal(typeof f.c.ensureView,'function');
 const leaf=await f.c.ensureView(false);await f.c.ensureView(false);
 assert.equal(f.leaves.length,1);assert.equal(f.workspace.activeLeaf,null,'创建页签不得抢走当前文档');
 const view=leaf.view;assert.equal(view.getDisplayText(),'最近文档');assert.equal(view.getIcon(),'history');
 const buttons=()=>[...view.contentEl.querySelectorAll('button[data-path]')];
 assert.equal(buttons().length,3);assert.equal(buttons()[0].querySelector('.niflheim-recent-detail').textContent,'A');
 assert.equal(buttons()[1].querySelector('.niflheim-recent-detail').textContent,'B');
 assert.equal(buttons()[2].querySelector('.niflheim-recent-name').textContent,'<img>');assert.equal(view.contentEl.querySelector('img'),null);
 buttons()[0].focus();buttons()[0].dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
 assert.equal(f.document.activeElement,buttons()[1]);
 f.c.record(f.files.get('B/note.md'));await f.c.pending;
 assert.equal(buttons()[0].dataset.path,'A/note.md','访问后列表不立即跳动');assert.equal(buttons()[1].getAttribute('aria-current'),'page');assert.equal(f.document.activeElement,buttons()[1]);
 assert.equal(buttons()[1].querySelector('time').textContent,'时间未记录','时间也保持本次列表快照');
 leaf.tabHeaderEl.click();
 assert.equal(buttons()[0].dataset.path,'B/note.md');assert.equal(f.document.activeElement,buttons()[0]);
 assert.equal(buttons()[0].querySelector('time').textContent,'今天 17:30');assert.equal(buttons()[0].querySelector('time').dateTime,new Date(f.clock.value).toISOString());
 f.clock.value+=60000;f.c.record(f.files.get('B/note.md'));assert.equal(buttons()[0].querySelector('time').textContent,'今天 17:30');
 f.c.record(f.files.get('current.md'));assert.equal(buttons().length,3,'新增访问不在当前快照插入');
 leaf.tabHeaderEl.click();assert.equal(buttons().length,4);assert.equal(buttons()[0].dataset.path,'current.md');
 assert.equal(buttons()[1].querySelector('time').textContent,'今天 17:31');
 await view.onClose();assert.equal(view.contentEl.childElementCount,0);
});
test('仅时钟页签点击和显式打开命令刷新，列表聚焦与活动叶变化不刷新',async()=>{
 const f=fixture(['A/note.md','B/note.md']);f.c.start();const leaf=await f.c.ensureView(false),view=leaf.view,order=()=>[...view.list.querySelectorAll('button')].map(b=>b.dataset.path);
 f.c.record(f.files.get('B/note.md'));f.workspace.emit('active-leaf-change',leaf);view.list.firstElementChild.firstElementChild.focus();
 assert.deepEqual(order(),['A/note.md','B/note.md'],'获得焦点不等于点击历史入口');
 leaf.tabHeaderEl.click();assert.deepEqual(order(),['B/note.md','A/note.md']);
 f.c.record(f.files.get('A/note.md'));await f.c.ensureView(false);assert.deepEqual(order(),['B/note.md','A/note.md']);
 leaf.tabHeaderEl.click();assert.deepEqual(order(),['A/note.md','B/note.md'],'已选中页签再次点击也刷新');
 f.c.record(f.files.get('B/note.md'));await f.c.ensureView(true);assert.deepEqual(order(),['B/note.md','A/note.md']);
 f.c.record(f.files.get('A/note.md'));leaf.tabHeaderEl.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'Enter'}));assert.deepEqual(order(),['A/note.md','B/note.md']);
 await view.onClose();let stale=0;view.refreshSnapshot=()=>stale++;leaf.tabHeaderEl.click();assert.equal(stale,0,'关闭视图后释放入口监听');
});
test('最近列表打开已有标签而不重复创建，新文档走原生打开',async()=>{
 const f=fixture(['A/note.md']);f.c.start();await f.c.pending;
 assert.equal(typeof f.c.open,'function');
 const existing={getViewState:()=>({type:'markdown',state:{file:'A/note.md'}})};f.leaves.push(existing);
 await f.c.open('A/note.md');assert.equal(f.workspace.activeLeaf,existing);assert.equal(f.workspace.opened,undefined);
 await f.c.open('B/note.md');assert.equal(f.workspace.opened.path,'B/note.md');assert.equal(f.workspace.openMode,'tab','未打开的文档必须新建标签，不能替换当前文档');
 f.files.delete('A/note.md');await f.c.open('A/note.md');assert.equal(f.c.paths.includes('A/note.md'),false);
 f.plugin.stopped=true;f.workspace.opened=null;await f.c.open('B/note.md');assert.equal(f.workspace.opened,null);
});
test('最近文档点击不被侧栏辅助视图或非正文视图劫持，无标签组时回退打开并聚焦',async()=>{
 const f=fixture(['A/note.md','B/note.md']);f.c.start();await f.c.pending;
 const leftSplit={id:'left'},rightSplit={id:'right'},rootSplit={id:'root'};
 f.workspace.leftSplit=leftSplit;f.workspace.rightSplit=rightSplit;f.workspace.rootSplit=rootSplit;
 const sidebarOutgoing={getRoot:()=>rightSplit,getViewState:()=>({type:'outgoing-link',state:{file:'A/note.md'}})};
 const sidebarOutline={getRoot:()=>rightSplit,getViewState:()=>({type:'outline',state:{file:'A/note.md'}})};
 const sidebarProps={getRoot:()=>rightSplit,getViewState:()=>({type:'file-properties',state:{file:'A/note.md'}})};
 const rootDiff={getRoot:()=>rootSplit,getViewState:()=>({type:'better-md-diff-view',state:{file:'A/note.md'}})};
 f.leaves.push(sidebarOutgoing,sidebarOutline,sidebarProps,rootDiff);
 await f.c.open('A/note.md');
 assert.equal(f.workspace.opened?.path,'A/note.md','不得把出链/大纲/属性/差异视图当作正文标签');
 assert.equal(f.workspace.openMode,'tab');
 assert.notEqual(f.workspace.activeLeaf,sidebarOutgoing);
 // If rootSplit has no tab group yet, workspace.getLeaf('tab') throws; fall back to getLeaf(false).
 const origGetLeaf=f.workspace.getLeaf;
 f.workspace.opened=null;f.workspace.openMode=null;
 f.workspace.getLeaf=mode=>{if(mode==='tab')throw new Error('No tab group found.');return origGetLeaf.call(f.workspace,mode);};
 await f.c.open('B/note.md');
 assert.equal(f.workspace.opened?.path,'B/note.md');
 assert.equal(f.workspace.openMode,false);
});
function runtime(overrides={}){
 const vm=require('node:vm'),context={module:{exports:{}},ThemeSettingsModel:require('../src/settings-model.js'),ToolbarModel:require('../src/toolbar-model.js'),RecentDocuments:model(),createPersonalSettings:()=>class{},require:()=>({Plugin:class{},PluginSettingTab:class{}})};
 Object.assign(context,overrides);
 return require('./helpers/load-plugin.cjs')(context);
}
test('插件设置和主题方案不携带最近记录，置顶工具保留',()=>{
 const P=runtime(),p=new P();p.recentDocuments={paths:['A/note.md'],times:{'A/note.md':12345}};
 const data=p.settingsData({},[],{pinned:['test-tool']});
 assert.equal(Object.hasOwn(data,'recentDocuments'),false);
 assert.equal(Object.hasOwn(data,'recentDocumentTimes'),false);
 assert.deepEqual(Array.from(data.toolbarPrefs.pinned),['test-tool']);
 assert.equal(Object.hasOwn(p.settingsModel||{},'recentDocuments'),false);assert.equal(Object.hasOwn(p.settingsModel||{},'recentDocumentTimes'),false);
 const build=fs.readFileSync(path.join(__dirname,'../build.cjs'),'utf8');assert.ok(build.includes("'recent-documents.js'"));
});
test('本机历史通过 Obsidian loadLocalStorage/saveLocalStorage 按库持久化，接口缺失时安全报错',()=>{
 const m=model();
 assert.equal(m.STORAGE_KEY,'niflheim-recent-documents');
 assert.throws(()=>m.openHistory({}));
 const bag=new Map();
 const app={loadLocalStorage:k=>bag.has(k)?structuredClone(bag.get(k)):null,saveLocalStorage:(k,v)=>bag.set(k,structuredClone(v))};
 const store=m.openHistory(app);
 assert.equal(store.initial,null);
 store.write({recentDocuments:['A/note.md'],recentDocumentTimes:{'A/note.md':12345}});
 assert.deepEqual(bag.get(m.STORAGE_KEY),{recentDocuments:['A/note.md'],recentDocumentTimes:{'A/note.md':12345}});
});
function storageFixture(){
 const bag=new Map();
 const plugin=new (runtime())(),notices=[],settings=[];
 plugin.app={
   vault:{},
   loadLocalStorage:key=>bag.has(key)?structuredClone(bag.get(key)):null,
   saveLocalStorage:(key,value)=>bag.set(key,structuredClone(value))
 };
 plugin.saveData=async data=>{settings.push(structuredClone(data));};
 const load=data=>model().loadHistory(plugin,data,class {constructor(text){notices.push(text);}});
 return {bag,plugin,notices,settings,load,read:()=>bag.get(model().STORAGE_KEY)};
}
test('旧历史成功落盘之后才清理设置，本机历史包括空列表均优先，反复加载不再改写设置',async()=>{
 const f=storageFixture(),prefs={lineHeight:1.9,savedPresets:[{name:'A'}],toolbarPrefs:{pinned:['x']},extra:'untouched'};
 const old={recentDocuments:['A/note.md'],recentDocumentTimes:{'A/note.md':12345}};
 const history=await f.load({...prefs,...old});assert.deepEqual(f.read(),old);assert.deepEqual(f.settings,[prefs]);
 history.write({recentDocuments:[],recentDocumentTimes:{}});
 const again=await f.load({...prefs,...old});assert.deepEqual(again.recentDocuments,[]);assert.deepEqual(f.read(),{recentDocuments:[],recentDocumentTimes:{}});
 await f.load(prefs);assert.equal(f.settings.length,2);assert.deepEqual(f.notices,[]);
});
test('本机历史损坏时保留原记录和未迁出的旧设置，正常重载后恢复',async()=>{
 const f=storageFixture(),legacy={recentDocuments:['current.md']};f.bag.set(model().STORAGE_KEY,'broken');
 const history=await f.load(legacy);assert.equal(history.write,undefined);assert.equal(f.settings.length,0);assert.equal(f.notices.length,1);
 assert.throws(()=>f.plugin.settingsData({},[]));assert.equal(f.bag.get(model().STORAGE_KEY),'broken');
 f.bag.delete(model().STORAGE_KEY);await f.load(legacy);assert.deepEqual(f.read(),{recentDocuments:['current.md'],recentDocumentTimes:{}});
 assert.doesNotThrow(()=>f.plugin.settingsData({},[]));assert.deepEqual(f.settings,[{}]);
});
test('已成功迁移但设置清理失败时仍保留本机历史，下次重试不会用旧记录覆盖新访问',async()=>{
 const f=storageFixture(),legacy={recentDocuments:['current.md']},save=f.plugin.saveData;f.plugin.saveData=async()=>{throw new Error('disk');};
 const history=await f.load(legacy);assert.equal(f.notices.length,1);assert.deepEqual(f.read().recentDocuments,['current.md']);
 history.write({recentDocuments:['B/note.md'],recentDocumentTimes:{}});f.plugin.saveData=save;
 assert.deepEqual((await f.load(legacy)).recentDocuments,['B/note.md']);assert.deepEqual(f.settings,[{}]);
});
test('记录被其他写入方改动后，不允许旧实例覆盖',async()=>{
 const f=storageFixture(),old=await f.load({recentDocuments:['A/note.md']}),current=await f.load({});
 current.write({recentDocuments:['B/note.md'],recentDocumentTimes:{}});
 assert.throws(()=>old.write({recentDocuments:[],recentDocumentTimes:{}}));assert.deepEqual(f.read().recentDocuments,['B/note.md']);
});
test('本机存储不可写时设置中的历史不删除，首次启动没有旧历史时仍可调外观',async()=>{
 const f=storageFixture(),legacy={recentDocuments:['current.md']};
 f.plugin.app.saveLocalStorage=()=>{throw new Error('quota');};
 const Notice=class {constructor(text){f.notices.push(text);}};
 const old=await model().loadHistory(f.plugin,legacy,Notice);
 assert.equal(old.write,undefined);assert.throws(()=>f.plugin.settingsData({},[]));
 assert.deepEqual(f.settings,[]);assert.deepEqual(old.recentDocuments,legacy.recentDocuments);
 const fresh=await model().loadHistory(f.plugin,null,Notice);
 assert.doesNotThrow(()=>f.plugin.settingsData({},[]));
 assert.equal(fresh.recentDocuments,undefined);
});
test('插件载入、访问、保存外观与卸载分别只写入对应存储',async()=>{
 const store=storageFixture(),f=fixture(),app=f.plugin.app,settings=store.settings;
 app.loadLocalStorage=store.plugin.app.loadLocalStorage;
 app.saveLocalStorage=store.plugin.app.saveLocalStorage;
 app.vault.configDir='.obsidian';app.vault.adapter={exists:async()=>false};
 let ready;app.workspace.onLayoutReady=fn=>{ready=fn;};
 app.workspace.getLeftLeaf=()=>null;
 const Notice=class {constructor(text){store.notices.push(text);}};
 const P=runtime({
   RecentDocuments:model(),
   createSharedProfile:require('../src/shared-profile.js'),
   require:()=>({Plugin:class{},ItemView:class{},Notice}),document:f.document,
   createFocusMode:()=>({destroy(){}}),cancelAnimationFrame:()=>{}
 });
 const prefs={lineHeight:1.9,toolbarPrefs:{pinned:['x']}};
 const p=Object.assign(new P(),{app,manifest:{id:'niflheim'},registerView(){},registerEvent(){},addCommand(){},addSettingTab(){},
   loadData:async()=>({...prefs,recentDocuments:['current.md']}),saveData:store.plugin.saveData,
   sync(){},applySettings(){},teardown(){}});
 await p.onload();assert.deepEqual(settings,[prefs]);assert.deepEqual(store.read().recentDocuments,['current.md']);
 p.recentDocuments.ensureView=async()=>null;
 ready();app.workspace.emit('file-open',f.files.get('A/note.md'));await p.recentDocuments.pending;
 assert.deepEqual(store.read().recentDocuments,['A/note.md','current.md']);assert.equal(settings.length,1);
 await p.saveSettings();assert.equal(settings.length,2);assert.deepEqual(settings[1].toolbarPrefs.pinned,['x']);
 assert.equal(Object.hasOwn(settings[1],'recentDocuments'),false);assert.equal(Object.hasOwn(settings[1],'recentDocumentTimes'),false);
 app.workspace.emit('file-open',f.files.get('B/note.md'));p.onunload();await p.recentDocuments.pending;
 assert.equal(store.read().recentDocuments[0],'B/note.md');assert.equal(settings.length,2);
 app.workspace.emit('file-open',f.files.get('current.md'));assert.equal(store.read().recentDocuments[0],'B/note.md');
 assert.deepEqual(store.notices,[]);f.dom.window.close();
});
test('最近页不添加多余的面板管理按钮，真视图挂载紧凑筛选、刷新与清空工具',async()=>{
 const P=runtime(),p=new P(),host={};p.sidebarHosts=new Set([host]);p.panelTools=new Map();
 p.activePanel=()=>({getViewType:()=>model().TYPE});
 assert.doesNotThrow(()=>p.syncPanelTools());assert.equal(p.panelTools.size,0);
 const f=fixture(['A/note.md','B/note.md']);f.c.start();
 const leaf=await f.c.ensureView(false),view=leaf.view;
 assert.equal(view.filterWrap.hidden,true);
 view.toggleFilter(true);assert.equal(view.filterWrap.hidden,false);
 view.filterInput.value='B/note';view.filterInput.dispatchEvent(new f.dom.window.Event('input',{bubbles:true}));
 assert.deepEqual([...view.list.querySelectorAll('button')].map(b=>b.dataset.path),['B/note.md']);
 view.filterInput.value='missing';view.filterInput.dispatchEvent(new f.dom.window.Event('input',{bubbles:true}));
 assert.equal(view.empty.hidden,false);assert.match(view.empty.textContent,/没有匹配/);
 view.filterInput.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
 assert.equal(view.filterInput.value,'');assert.equal(view.list.querySelectorAll('button').length,2);
 view.toggleClearConfirm(true);assert.equal(view.confirmBox.hidden,false);
 view.confirmBox.querySelector('.mod-cta').click();
 assert.equal(f.c.paths.length,0);assert.equal(view.confirmBox.hidden,true);
 f.dom.window.close();
});
test('空记录显示空态，首次创建并发不重复，显式打开才切换页签',async()=>{
 const f=fixture([]);f.c.start();const [a,b]=await Promise.all([f.c.ensureView(false),f.c.ensureView(false)]);
 assert.equal(a,b);assert.equal(f.leaves.length,1);assert.equal(a.view.empty.hidden,false);
 await f.c.ensureView(true);assert.equal(f.workspace.activeLeaf,a);
});
test('保存失败明确提示，下次相同访问重试且不覆盖新设置',async()=>{
 const f=fixture([]);f.c.start();f.history.write=()=>{throw new Error('disk');};
 f.c.record(f.files.get('A/note.md'));await f.c.pending;assert.equal(f.notices.length,1);
 f.plugin.settings.retained=9;f.history.write=data=>f.writes.push(structuredClone(data));
 f.c.record(f.files.get('A/note.md'));await f.c.pending;assert.equal(f.plugin.settings.retained,9);assert.equal(f.writes.at(-1).recentDocuments[0],'A/note.md');
});
test('停用时保留用户工作区页签位置不主动 detach，仅落盘并清理视图集合',async()=>{
 const f=fixture([]);f.c.start();const own=await f.c.ensureView();let detached=0;
 own.detach=()=>{detached++;};
 const other={getViewState:()=>({type:'markdown',state:{file:'current.md'}}),detach:()=>assert.fail('不得关闭用户文档')};f.leaves.push(other);
 assert.equal(typeof f.c.destroy,'function');f.plugin.stopped=true;f.c.destroy();assert.equal(detached,0);assert.deepEqual(f.leaves,[own,other]);
});
test('异步创建完成前停用，晚到的自有页签必须清理',async()=>{
 const f=fixture([]);let release,detached=0;
 const leaf={getViewState:()=>({type:f.m.TYPE}),setViewState:()=>new Promise(r=>release=r),detach(){detached++;}};
 f.workspace.getLeftLeaf=()=>leaf;
 const pending=f.c.ensureView();f.plugin.stopped=true;release();await pending;assert.equal(detached,1);
});
test('同一批次只写最终状态，重复访问不堆积保存任务',async()=>{
 const f=fixture([]);f.c.start();
 f.c.record(f.files.get('A/note.md'));
 for(let i=0;i<1000;i++)f.c.record(f.files.get('A/note.md'));
 f.c.record(f.files.get('B/note.md'));for(let i=0;i<1000;i++)f.c.record(f.files.get('B/note.md'));
 await f.c.pending;
 assert.equal(f.writes.length,1,'同一状态不得堆积保存任务');assert.deepEqual(f.writes.at(-1).recentDocuments,['B/note.md','A/note.md']);
});
test('清空后不从原生历史或活动标签复活，卸载立即落盘，延迟任务不二次写入',async()=>{
 const f=fixture(['A/note.md'],{'A/note.md':100});f.c.start();assert.equal(f.c.pending,undefined);
 f.c.clear();f.plugin.stopped=true;f.c.destroy();f.c.destroy();await f.c.pending;
 assert.deepEqual(f.writes,[{recentDocuments:[],recentDocumentTimes:{}}]);
 const next=fixture(f.writes[0].recentDocuments,f.writes[0].recentDocumentTimes);
 next.workspace.activeLeaf={view:{file:next.files.get('current.md')}};next.c.start();next.c.start();
 assert.deepEqual(next.c.paths,[]);assert.deepEqual(next.writes,[]);
 next.c.record(next.files.get('B/note.md'));next.plugin.stopped=true;next.c.destroy();await next.c.pending;
 assert.equal(next.writes.length,1);assert.deepEqual(next.writes[0].recentDocuments,['B/note.md']);
});
test('访问时间持久化、旧历史不伪造时间、重命名继承与删除回收',async()=>{
 const f=fixture(['A/note.md','B/note.md']);f.c.start();await f.c.pending;
 assert.deepEqual(f.c.times,{},'旧历史没有已知时间，不得用修改时间或安装时间伪造');
 f.c.record(f.files.get('A/note.md'));await f.c.pending;
 assert.equal(f.c.times['A/note.md'],f.clock.value);assert.equal(f.writes.at(-1).recentDocumentTimes['A/note.md'],f.clock.value);
 const reopened=fixture(f.c.paths,f.c.times);reopened.c.start();assert.deepEqual(reopened.c.times,f.c.times);
 const file={path:'Moved/note.md',extension:'md',basename:'note'};f.files.delete('A/note.md');f.files.set(file.path,file);f.vault.emit('rename',{path:'Moved'},'A');
 assert.equal(f.c.times[file.path],f.clock.value);assert.equal(f.c.times['A/note.md'],undefined);
 f.files.delete(file.path);f.vault.emit('delete',file);assert.deepEqual(f.c.times,{});
 const malformed=fixture(['A/note.md','B/note.md'],{'A/note.md':'fake','B/note.md':Infinity,'outside.md':1});malformed.c.start();assert.deepEqual(malformed.c.times,{});
});
test('时间按本地日历区分今天昨天、跨年显示年份，未知时间明确标注',()=>{
 const m=model(),now=new Date(2026,0,1,9,0).getTime();assert.equal(typeof m.formatTime,'function');
 assert.equal(m.formatTime(new Date(2026,0,1,8,5).getTime(),now),'今天 08:05');
 assert.equal(m.formatTime(new Date(2025,11,31,17,30).getTime(),now),'昨天 17:30');
 assert.equal(m.formatTime(new Date(2025,11,30,17,30).getTime(),now),'2025年12月30日 17:30');
 assert.equal(m.formatTime(new Date(2026,0,1,8,5).getTime(),new Date(2026,1,2).getTime()),'1月1日 08:05');
 assert.equal(m.formatTime(undefined,now),'时间未记录');assert.equal(m.formatTime(Infinity,now),'时间未记录');
});
test('关闭最后文档或打开非Markdown清除当前项，侧栏聚焦不清除当前文档',async()=>{
 const f=fixture(['A/note.md']);f.c.start();const leaf=await f.c.ensureView();
 f.workspace.activeLeaf={view:{file:f.files.get('A/note.md'),getViewType:()=> 'markdown'}};
 f.c.record(f.files.get('A/note.md'));assert.ok(leaf.view.list.querySelector('.is-active'));
 f.workspace.emit('active-leaf-change',{view:{getViewType:()=> 'file-explorer'}});assert.equal(f.c.activePath,'A/note.md');
 f.workspace.activeLeaf=null;f.workspace.emit('file-open',null);assert.equal(f.c.activePath,null);assert.equal(leaf.view.list.querySelector('.is-active'),null);
 f.c.record(f.files.get('A/note.md'));f.workspace.activeLeaf={view:{file:{path:'x.pdf',extension:'pdf'},getViewType:()=> 'pdf'}};
 f.workspace.emit('active-leaf-change',f.workspace.activeLeaf);assert.equal(f.c.activePath,null);
});
test('冻结列表仍同步删除和重命名，并把键盘焦点交给相邻条目',async()=>{
 const f=fixture(['A/note.md','B/note.md','current.md'],{'current.md':new Date(2026,9,22,16).getTime()});f.c.start();const leaf=await f.c.ensureView(),v=leaf.view;
 const buttons=()=>[...v.list.querySelectorAll('button')];buttons()[1].focus();f.c.record(f.files.get('current.md'));
 f.files.delete('B/note.md');f.vault.emit('delete',{path:'B'});
 assert.deepEqual(buttons().map(b=>b.dataset.path),['A/note.md','current.md']);assert.equal(f.document.activeElement,buttons()[1]);
 const file={path:'renamed.md',extension:'md',basename:'renamed'};f.files.delete('current.md');f.files.set(file.path,file);f.vault.emit('rename',file,'current.md');
 assert.deepEqual(buttons().map(b=>b.dataset.path),['A/note.md','renamed.md']);assert.equal(f.document.activeElement,buttons()[1]);assert.equal(buttons()[1].querySelector('time').textContent,'今天 16:00','重命名不能刷新快照时间');
 f.files.delete(file.path);f.vault.emit('delete',file);assert.equal(f.document.activeElement,buttons()[0]);
 f.files.delete('A/note.md');f.vault.emit('delete',{path:'A'});assert.equal(buttons().length,0);assert.equal(v.empty.hidden,false);assert.equal(f.document.activeElement,v.empty);
});
test('文件与父文件夹重命名保持顺序，删除按路径边界移除',()=>{
 const m=model(),resolve=p=>({path:p,extension:p.endsWith('.md')?'md':''});
 assert.equal(typeof m.rename,'function');
 assert.deepEqual(m.rename(['A/x.md','B/y.md','A/z.md'],'A','New',resolve),['New/x.md','B/y.md','New/z.md']);
 assert.deepEqual(m.rename(['A/x.md','B/y.md'],'A/x.md','B/renamed.md',resolve),['B/renamed.md','B/y.md']);
 assert.deepEqual(m.remove(['A/x.md','AA/x.md','A.md'],'A',resolve),['AA/x.md','A.md']);
 assert.deepEqual(m.remove(['A/x.md','B/y.md'],'A/x.md',resolve),['B/y.md']);
});
test('最近访问去重置顶，只保留20篇存在的Markdown文档',()=>{
 const m=model(),files=new Map(Array.from({length:25},(_,i)=>[`${i}.md`,{path:`${i}.md`,extension:'md'}]));
 const resolve=p=>files.get(p);
 let entries=[];
 for(let i=0;i<25;i++)entries=m.visit(entries,`${i}.md`,resolve);
 assert.deepEqual(entries,Array.from({length:20},(_,i)=>`${24-i}.md`));
 entries=m.visit(entries,'10.md',resolve);
 assert.equal(entries[0],'10.md');assert.equal(entries.length,20);assert.equal(new Set(entries).size,20);
 assert.deepEqual(m.visit(entries,'missing.md',resolve),entries);
 assert.deepEqual(m.normalize([null,3,'24.md','24.md','image.png','folder','missing.md'],resolve),['24.md']);
});
test('最近文档支持固定顶栏、单项移除、Delete 移除、可配置上限及非笔记文件开关',async()=>{
 const f=fixture(['A/note.md','B/note.md','current.md']);
 f.files.set('board.canvas',{path:'board.canvas',extension:'canvas',basename:'board'});
 f.plugin.settings={recentLimit:15,recentIncludeMedia:true};
 f.c.start();await f.c.pending;
 f.c.record(f.files.get('board.canvas'));await f.c.pending;
 assert.equal(f.c.paths[0],'board.canvas');
 const leaf=await f.c.ensureView(false),view=leaf.view;
 assert.ok(view.topArea.contains(view.filterWrap),'筛选框应固定在顶部容器，不随居中滚动区域跳动');
 assert.ok(view.scrollArea.contains(view.list));
 const removeBtn=view.list.querySelector('.niflheim-recent-remove');
 assert.ok(removeBtn);
 removeBtn.click();await f.c.pending;
 assert.equal(f.c.paths.includes('board.canvas'),false);
 const firstBtn=view.list.querySelector('button[data-path]');
 const firstPath=firstBtn.dataset.path;
 firstBtn.focus();
 firstBtn.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'Delete',bubbles:true,cancelable:true}));
 await f.c.pending;
 assert.equal(f.c.paths.includes(firstPath),false);
 // Middle click opens the entry in a new tab even if it is already open.
 const nextBtn=view.list.querySelector('button[data-path]');
 f.workspace.opened=null;f.workspace.openMode=null;
 nextBtn.dispatchEvent(new f.dom.window.MouseEvent('auxclick',{button:1,bubbles:true,cancelable:true}));
 await Promise.resolve();
 assert.equal(f.workspace.openMode,'tab');
 assert.equal(f.workspace.opened?.path,nextBtn.dataset.path);
 f.dom.window.close();
});
