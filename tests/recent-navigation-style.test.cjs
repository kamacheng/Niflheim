const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM}=require(path.join(process.env.NIFLHEIM_TEST_DEPS||path.resolve(__dirname, '../node_modules'),'jsdom'));
function fixture(){
 const dom=new JSDOM('<body><div class="workspace-split mod-left-split"><div class="workspace-leaf-content" data-type="niflheim-recent-documents"><div class="view-content niflheim-recents"><div class="niflheim-recent-top"></div><div class="niflheim-recent-scroll"><ul></ul></div></div></div><div class="workspace-leaf-content" data-type="file-explorer"><div class="nav-files-container"></div></div><div class="workspace-leaf-content" data-type="search"><div class="view-content"></div></div></div><div class="workspace-split mod-right-split"><div class="workspace-leaf-content" data-type="outline"><div class="view-content"></div></div></div></body>');
 const {document}=dom.window,observers=[];
 class Observer{constructor(fn){this.fn=fn;this.targets=new Set();observers.push(this);}observe(el){this.targets.add(el);}unobserve(el){this.targets.delete(el);}disconnect(){this.disconnected=true;this.targets.clear();}}
 const ctx={module:{exports:{}},document,ResizeObserver:Observer,MutationObserver:Observer,ThemeSettingsModel:require('../src/settings-model.js'),ToolbarModel:require('../src/toolbar-model.js'),createPersonalSettings:()=>class{},require:()=>({Plugin:class{}})};
 require('./helpers/load-plugin.cjs')(ctx);
 const p=new ctx.module.exports();p.outlines=new Map();return {p,dom,document,observers};
}
const css=fs.readFileSync(path.join(__dirname,'../styles.css'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
const scope='body.tp-toolbar-enabled .workspace-split:is(.mod-left-split,.mod-right-split) .workspace-leaf-content[data-type="niflheim-recent-documents"]';
function rule(selector){return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].trim()===selector).map(m=>m[2]).join('\n');}
test('最近列表顶部筛选固定、滚动列表居中并复用文件列表高度与渐隐变量，时间与标题错开',()=>{
 assert.match(rule(scope),/grid-template-rows:\s*minmax\(0, 1fr\)/);
 const host=rule(scope+' > .niflheim-recents');assert.match(host,/grid-template-rows:\s*auto minmax\(0, 1fr\)/);
 const pane=rule(scope+' > .niflheim-recents > .niflheim-recent-scroll');assert.match(pane,/align-self:\s*center/);assert.match(pane,/height:\s*auto/);assert.match(pane,/--tp-file-height/);assert.match(pane,/--tp-file-fade-size/);assert.match(pane,/--tp-fade-top/);assert.match(pane,/--tp-fade-bottom/);assert.match(pane,/padding:\s*8px var\(--tp-navigation-padding/);
 const off=scope.replace('body.tp-toolbar-enabled','body.tp-toolbar-enabled.tp-no-file-fade')+' > .niflheim-recents > .niflheim-recent-scroll';assert.match(rule(off),/mask-image:\s*none/);
 assert.match(rule('body .niflheim-recents .niflheim-recent-button'),/row-gap:\s*3px/);
 assert.match(rule('.niflheim-recents .niflheim-recent-meta'),/padding-inline-start:\s*8px/);
 assert.match(rule('.niflheim-recents .niflheim-recent-meta'),/font-size:.*--tp-file-font/);
});
test('最近文档复用导航渐隐控制器，随滚动更新边缘并在移除后释放观察器',()=>{
 const f=fixture(),el=f.document.querySelector('.niflheim-recent-scroll');let total=800,visible=300;
 Object.defineProperties(el,{scrollHeight:{get:()=>total},clientHeight:{get:()=>visible}});
 f.p.syncNavigationFades();assert.equal(f.p.outlines.size,3,'仅文件、目录和最近文档接入渐隐，不影响搜索');assert.ok(f.p.outlines.has(el));
 assert.equal(el.style.getPropertyValue('--tp-fade-top'),'1');assert.equal(el.style.getPropertyValue('--tp-fade-bottom'),'0');
 el.scrollTop=100;el.dispatchEvent(new f.dom.window.Event('scroll'));assert.equal(el.style.getPropertyValue('--tp-fade-top'),'0');assert.equal(el.style.getPropertyValue('--tp-fade-bottom'),'0');
 el.scrollTop=500;el.dispatchEvent(new f.dom.window.Event('scroll'));assert.equal(el.style.getPropertyValue('--tp-fade-bottom'),'1');
 total=200;el.scrollTop=0;f.p.outlines.get(el).update();assert.equal(el.style.getPropertyValue('--tp-fade-top'),'1');assert.equal(el.style.getPropertyValue('--tp-fade-bottom'),'1');
 const attached=f.observers.filter(o=>o.targets.has(el));el.remove();f.p.syncNavigationFades();assert.equal(f.p.outlines.has(el),false);assert.ok(attached.every(o=>o.disconnected));assert.equal(el.style.getPropertyValue('--tp-fade-top'),'');
});
