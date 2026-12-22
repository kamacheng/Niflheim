const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM}=require(path.join(process.env.NIFLHEIM_TEST_DEPS||path.resolve(__dirname, '../node_modules'),'jsdom'));
function fixture(){
 const dom=new JSDOM('<body class="tp-toolbar-enabled"><div class="workspace-split mod-root"><div class="workspace-tabs"><div class="workspace-tab-header-container tp-unified-tabs"></div></div></div></body>'),document=dom.window.document;
 const header=document.querySelector('.tp-unified-tabs'),container=header.parentElement,group={containerEl:container,tabHeaderContainerEl:header};
 header.getBoundingClientRect=()=>({left:100,top:30,right:900,bottom:74,width:800,height:44});
 const calls=[];const proto={getDropLocation(...args){calls.push({name:'location',self:this,args});return 'native-location';},getDropDirection(...args){calls.push({name:'direction',self:this,args});return 'native-direction';}};
 const workspace=Object.assign(Object.create(proto),{iterateAllLeaves(fn){fn({parent:group});},marker:'native-workspace'});
 const ctx={module:{exports:{}},document,ThemeSettingsModel:require('../src/settings-model.js'),ToolbarModel:require('../src/toolbar-model.js'),createPersonalSettings:()=>class{},require:()=>({Plugin:class{}})};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/plugin.js'),'utf8'),ctx);
 const p=new ctx.module.exports();p.app={workspace,customCss:{theme:'Niflheim'}};p.tabHeader=header;p.focusMode={active:false};
 const event=(x=300,y=50)=>({clientX:x,clientY:y,win:dom.window});return {p,workspace,header,group,document,dom,calls,proto,event};
}
test('窗口缩小时露出当前标签，重新绘制、手动滚动及拖动不强制定位',()=>{
 const {p,document,header,dom}=fixture(),strip=document.createElement('div');
 strip.className='workspace-tab-header-container-inner';header.append(strip);
 const first=document.createElement('div'),last=document.createElement('div');
 first.className='workspace-tab-header';last.className='workspace-tab-header is-active';strip.append(first,last);
 let width=740;
 Object.defineProperties(strip,{clientWidth:{get:()=>width},scrollWidth:{get:()=>Math.max(width,728)}});
 strip.getBoundingClientRect=()=>({left:100,right:100+width});
 last.getBoundingClientRect=()=>({left:756-strip.scrollLeft,right:828-strip.scrollLeft});
 first.getBoundingClientRect=()=>({left:100-strip.scrollLeft,right:172-strip.scrollLeft});
 const sync=()=>p.revealSelectedTab(header.parentElement);
 sync();assert.equal(strip.scrollLeft,0);
 width=220;sync();assert.equal(strip.scrollLeft,508);
 strip.scrollLeft=98;sync();assert.equal(strip.scrollLeft,98);
 document.body.classList.add('tp-tab-drop-active');width=210;sync();assert.equal(strip.scrollLeft,98);
 document.body.classList.remove('tp-tab-drop-active');sync();assert.equal(strip.scrollLeft,518);
 first.classList.add('is-active');last.classList.remove('is-active');sync();assert.equal(strip.scrollLeft,0);
 dom.window.close();
});
function tabsFixture(){
 const f=fixture(),{group,header,dom}=f;
 group.children=['A','B','C','D'].map((id,i)=>{const el=f.document.createElement('div');el.className='workspace-tab-header';header.append(el);el.getBoundingClientRect=()=>({left:100+i*120,right:210+i*120,top:35,bottom:69,x:100+i*120,y:35,width:110,height:34});return{id,parent:group,tabHeaderEl:el};});
 group.getTabInsertLocation=function(x){const i=Math.max(0,Math.min(3,Math.floor((x-100)/120)));return{index:i+(x>155+i*120?1:0),rect:{x,y:35,width:10,height:34}};};
 f.originalInsert=group.getTabInsertLocation;
 f.emit=(type,leaf,x)=>{const e=new dom.window.MouseEvent(type,{bubbles:true,clientX:x,clientY:50});Object.defineProperty(e,'win',{value:dom.window});leaf.tabHeaderEl.dispatchEvent(e);return e;};
 return f;
}
test('整个目标标签按源标签方向插入，悬停不移动，松手后清理',async()=>{
 const f=tabsFixture(),{p,group:g,workspace:w}=f;p.syncTabDragging();f.emit('dragstart',g.children[0],150);
 for(const x of [342,390,448]){w.getDropLocation(f.event(x));assert.equal(g.getTabInsertLocation(x).index,3,'向右拖到C的任意位置都排在C之后');assert.equal(g.children[2].tabHeaderEl.classList.contains('tp-tab-drop-target'),true);}
 assert.deepEqual(g.children.map(x=>x.id),['A','B','C','D'],'悬停不重排');assert.equal(f.document.body.classList.contains('tp-tab-drop-active'),true);
 f.emit('drop',g.children[2],390);assert.equal(g.getTabInsertLocation(390).index,3,'原生drop处理期间仍使用整标签索引');await Promise.resolve();assert.equal(g.getTabInsertLocation(390).index,3,'浏览器在捕获与冒泡回调间清空微任务时，不能提前撤销索引');await new Promise(resolve=>f.dom.window.setTimeout(resolve,0));assert.equal(g.getTabInsertLocation,f.originalInsert);assert.equal(f.document.querySelector('.tp-tab-drop-target'),null);
 f.emit('dragstart',g.children[3],510);for(const x of [222,270,328]){w.getDropLocation(f.event(x));assert.equal(g.getTabInsertLocation(x).index,1,'向左拖到B的任意位置都排在B之前');}
 w.getDropLocation(f.event(270,200));assert.equal(g.getTabInsertLocation(270).index,1,'正文区域交还原生');assert.equal(f.document.querySelector('.tp-tab-drop-target'),null);
 f.emit('dragend',g.children[3],510);await new Promise(resolve=>f.dom.window.setTimeout(resolve,0));assert.equal(g.getTabInsertLocation,f.originalInsert);p.restoreTabs();
});
test('离开标签区回退原生结果，回到标签区继续整标签落点，结束后恢复方法',async()=>{
 const f=tabsFixture(),{p,group:g,workspace:w}=f;p.syncTabDragging();f.emit('dragstart',g.children[0],150);
 w.getDropLocation(f.event(342));assert.equal(g.getTabInsertLocation(342).index,3);
 f.emit('dragleave',g.children[2],950);assert.equal(g.getTabInsertLocation(342).index,2,'离开后使用原生半标签索引');assert.equal(f.document.querySelector('.tp-tab-drop-target'),null);
 w.getDropLocation(f.event(342));assert.equal(g.getTabInsertLocation(342).index,3,'同一次拖动返回标签区仍识别源标签');
 f.emit('dragend',g.children[0],150);await new Promise(resolve=>f.dom.window.setTimeout(resolve,0));assert.equal(g.getTabInsertLocation,f.originalInsert);p.restoreTabs();
});
test('整标签反馈突出目标并隐藏该次拖动的竖线',()=>{
 const css=fs.readFileSync(path.join(__dirname,'../styles.css'),'utf8');
 assert.match(css,/body\.tp-toolbar-enabled\.tp-tab-drop-active > \.workspace-drop-overlay\s*\{\s*visibility:\s*hidden;/);
 assert.match(css,/\.tp-tab-drop-target \.workspace-tab-header-inner\s*\{[^}]*background:\s*var\(--background-modifier-hover\)/);
});
test('取消、拖到自身、离开及卸载清除整标签反馈，不接管外部拖动',async()=>{
 const f=tabsFixture(),{p,group:g,workspace:w}=f;p.syncTabDragging();
 f.document.body.dispatchEvent(new f.dom.window.MouseEvent('dragstart',{bubbles:true,clientX:150,clientY:50}));assert.equal(g.getTabInsertLocation,f.originalInsert);
 f.emit('dragstart',g.children[0],150);w.getDropLocation(f.event(390));g.getTabInsertLocation(390);w.getDropLocation(f.event(150));g.getTabInsertLocation(150);assert.equal(f.document.querySelector('.tp-tab-drop-target'),null);
 w.getDropLocation(f.event(390));g.getTabInsertLocation(390);f.emit('dragleave',g.children[2],950);assert.equal(f.document.querySelector('.tp-tab-drop-target'),null);
 w.getDropLocation(f.event(390));g.getTabInsertLocation(390);f.emit('dragend',g.children[0],150);await new Promise(resolve=>f.dom.window.setTimeout(resolve,0));assert.equal(g.getTabInsertLocation,f.originalInsert);assert.equal(f.document.body.classList.contains('tp-tab-drop-active'),false);
 f.emit('dragstart',g.children[0],150);w.getDropLocation(f.event(390));g.getTabInsertLocation(390);const retained=g.getTabInsertLocation,later=function(...args){return retained.apply(this,args);};g.getTabInsertLocation=later;p.restoreTabs();assert.equal(g.getTabInsertLocation,later);assert.equal(g.getTabInsertLocation(342).index,2);assert.equal(f.document.querySelector('.tp-tab-drop-target'),null);
 f.emit('dragstart',g.children[0],150);assert.equal(g.getTabInsertLocation,later,'卸载移除了拖动监听');
});
test('原生插入提示位于固定标签栏上层',()=>{
 const css=fs.readFileSync(path.join(__dirname,'../styles.css'),'utf8');
 assert.match(css,/body\.tp-toolbar-enabled > \.workspace-drop-overlay\s*\{\s*z-index:\s*16;/);
});
test('标签栏及标签间隙不是窗口拖动区域',()=>{
 const css=fs.readFileSync(path.join(__dirname,'../styles.css'),'utf8');
 assert.match(css,/body\.tp-toolbar-enabled \.workspace-tab-header-container\.tp-unified-tabs,\s*body\.tp-toolbar-enabled \.workspace-tab-header-container\.tp-unified-tabs \.workspace-tab-header-container-inner\s*\{\s*-webkit-app-region:\s*no-drag;/);
});
test('卸载恢复原有自有方法且不覆盖后来安装的包装器',()=>{
 const f=fixture(),{p,workspace:w}=f;const own=function(){return 'own';};w.getDropLocation=own;const descriptor=Object.getOwnPropertyDescriptor(w,'getDropLocation');
 p.syncTabDragging();p.restoreTabs();assert.deepEqual(Object.getOwnPropertyDescriptor(w,'getDropLocation'),descriptor);
 p.tabHeader=f.header;f.header.classList.add('tp-unified-tabs');p.syncTabDragging();const retained=w.getDropLocation;const later=function(...args){return retained.apply(this,args);};w.getDropLocation=later;
 p.restoreTabs();assert.equal(w.getDropLocation,later);p.tabHeader=f.header;f.header.classList.add('tp-unified-tabs');assert.equal(w.getDropLocation(f.event()),'own','已释放闭包不会在新布局中复活');
});
test('隐藏、分离、停止或缺少原生接口时不接管拖放',()=>{
 const f=fixture(),{p,workspace:w}=f;p.syncTabDragging();p.stopped=true;assert.equal(w.getDropLocation(f.event()),'native-location');p.stopped=false;
 f.header.getBoundingClientRect=()=>({width:0,height:0});assert.equal(w.getDropLocation(f.event()),'native-location');f.header.remove();assert.equal(w.getDropLocation(f.event()),'native-location');p.restoreTabs();
 delete f.proto.getDropDirection;p.syncTabDragging();assert.equal(w.getDropLocation,f.proto.getDropLocation);
});
test('统一顶栏同步时自动启用拖放兼容，分屏时释放',()=>{
 const f=fixture(),{p,workspace:w}=f;p.center={getBoundingClientRect:()=>({top:30,left:100,width:800})};
 p.syncTabs();assert.equal(w.getDropLocation(f.event()),f.group);
 const extra=f.document.createElement('div');extra.className='workspace-tabs';f.header.closest('.mod-root').append(extra);p.button=()=>({});p.syncTabs();assert.equal(w.getDropLocation,f.proto.getDropLocation);
});
test('统一顶栏返回原生标签组与插入方向，区域外保持原生判定',()=>{
 const f=fixture(),{p,workspace:w}=f;assert.equal(typeof p.syncTabDragging,'function');p.syncTabDragging();
 assert.equal(w.getDropLocation(f.event()),f.group);
 const rect={x:100,y:74,width:800,height:900};assert.equal(w.getDropDirection(f.event(),rect,[],f.group),'center');assert.equal(rect.y,74,'不篡改原生矩形');
 assert.equal(w.getDropLocation(f.event(300,200),'extra'),'native-location');assert.equal(f.calls.at(-1).self,w);assert.equal(f.calls.at(-1).args[1],'extra');
 assert.equal(w.getDropDirection(f.event(300,200),rect,['top'],f.group),'native-direction');assert.equal(w.getDropDirection(f.event(),rect,[],{}),'native-direction');
 assert.equal(w.getDropLocation({...f.event(),win:{}}),'native-location','不影响其他窗口');
 p.focusMode.active=true;assert.equal(w.getDropLocation(f.event()),'native-location');p.focusMode.active=false;
 p.app.customCss.theme='';assert.equal(w.getDropLocation(f.event()),f.group);p.app.customCss.theme='Niflheim';
 const extra=f.document.createElement('div');extra.className='workspace-tabs';f.header.closest('.mod-root').append(extra);assert.equal(w.getDropLocation(f.event()),'native-location','分屏恢复原生判定');extra.remove();
 const wrapped=w.getDropLocation;p.syncTabDragging();assert.equal(w.getDropLocation,wrapped,'重复同步不叠加包装');
 p.restoreTabs();assert.equal(w.getDropLocation,f.proto.getDropLocation);assert.equal(w.getDropDirection,f.proto.getDropDirection);assert.equal(Object.hasOwn(w,'getDropLocation'),false);assert.equal(f.header.classList.contains('tp-unified-tabs'),false);
});
