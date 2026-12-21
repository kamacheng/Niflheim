const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function runtime(){const c={module:{exports:{}},ThemeSettingsModel:require('../src/settings-model.js'),createPersonalSettings:()=>class{},require:()=>({Plugin:class{}})};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/plugin.js'),'utf8'),c);return c.module.exports;}
function fixture(){
 class FileView {constructor(path){this.file={path};this.navigation=true;}}
 const root={},left={},right={},doc={},events=new Map(),calls=[];
 function leaf(view,visible,side=root){const l={view,containerEl:{ownerDocument:doc},getRoot:()=>side,isVisible:()=>visible};view.leaf=l;return l;}
 const A=leaf(new FileView('A.md'),false),B=leaf(new FileView('B.md'),true),sidebar=leaf({navigation:false},true,left);
 const native=function(...args){calls.push({self:this,args});return A.view;};
 const w={rootSplit:root,leftSplit:left,rightSplit:right,activeLeaf:sidebar,rootLeaves:[A,B],iterateLeaves(root,fn){for(const l of this.rootLeaves)fn(l);},getActiveFileView:native,getMostRecentLeaf:()=>B,requests:0,requestActiveLeafEvents(){this.requests++;},on(name,fn){const ref={name,fn};events.set(name,ref);return ref;},offref(ref){events.delete(ref.name);}};
 return {FileView,A,B,sidebar,w,native,events,calls,leaf,doc};
}
test('侧栏保持焦点时，当前文件跟随可见正文而不是隐藏的旧文件',()=>{
 const f=fixture(),P=runtime();assert.equal(typeof P.followVisibleFile,'function');
 const dispose=P.followVisibleFile(f.w,f.FileView,()=>true);
 assert.equal(f.w.getActiveFileView(),f.B.view);
 assert.equal(f.w.activeLeaf,f.sidebar,'不能切换活动叶或抢走侧栏焦点');
 assert.ok(f.w.requests>0,'通过原生文件事件同步文件列表和最近文档');
 dispose();assert.equal(f.w.getActiveFileView,f.native);assert.equal(f.events.size,0);
});
test('正常可见文档、正文活动叶及主区非导航面板保留原生判定',()=>{
 for(const mode of ['visible','navigation','main']){const f=fixture();if(mode==='visible')f.A.isVisible=()=>true;if(mode==='navigation')f.w.activeLeaf=f.A;if(mode==='main')f.w.activeLeaf=f.leaf({navigation:false},true);const dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true);assert.equal(f.w.getActiveFileView(),f.A.view,mode);assert.equal(f.w.requests,0);dispose();}
});
test('空标签清空当前文件，PDF等FileView仍按原生文件视图处理',()=>{
 for(const pdf of [false,true]){const f=fixture(),view=pdf?new f.FileView('x.pdf'):{navigation:true};f.w.getMostRecentLeaf=()=>f.leaf(view,true);const dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true);assert.equal(f.w.getActiveFileView(),pdf?view:null);dispose();}
});
test('不把其他窗口或不可见标签当成当前正文',()=>{
 for(const foreign of [false,true]){const f=fixture();if(foreign)f.B.containerEl.ownerDocument={};else f.B.isVisible=()=>false;const dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true);assert.equal(f.w.getActiveFileView(),f.A.view);dispose();}
});
test('主题关闭时回退原生，重复布局事件不产生刷新循环，同叶换文件会同步',()=>{
 const f=fixture();let enabled=false;const dispose=runtime().followVisibleFile(f.w,f.FileView,()=>enabled);assert.equal(f.w.getActiveFileView(),f.A.view);assert.equal(f.w.requests,0);
 enabled=true;f.events.get('resize').fn();assert.equal(f.w.getActiveFileView(),f.B.view);assert.equal(f.w.requests,1);for(let i=0;i<20;i++)f.events.get('layout-change').fn();assert.equal(f.w.requests,1);
 f.B.view.file={path:'C.md'};f.events.get('layout-change').fn();assert.equal(f.w.requests,2);enabled=false;assert.equal(f.w.getActiveFileView(),f.A.view);dispose();
});
test('包装转发this和参数，非所属workspace不改变结果',()=>{
 const f=fixture(),dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true),other={};assert.equal(f.w.getActiveFileView.call(other,1,2),f.A.view);assert.equal(f.calls.at(-1).self,other);assert.deepEqual(f.calls.at(-1).args,[1,2]);dispose();
});
test('卸载恢复原有属性描述符或继承方法',()=>{
 for(const inherited of [false,true]){const f=fixture();if(inherited){delete f.w.getActiveFileView;Object.setPrototypeOf(f.w,{getActiveFileView:f.native});}else Object.defineProperty(f.w,'getActiveFileView',{value:f.native,configurable:true,writable:false,enumerable:false});const before=Object.getOwnPropertyDescriptor(f.w,'getActiveFileView');const dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true);dispose();assert.deepEqual(Object.getOwnPropertyDescriptor(f.w,'getActiveFileView'),before);assert.equal(f.w.getActiveFileView,f.native);}
});
test('卸载不覆盖后安装的第三方包装，遗留闭包失效且监听释放',()=>{
 const f=fixture(),dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true),own=f.w.getActiveFileView,later=function(...args){return own.apply(this,args);};f.w.getActiveFileView=later;dispose();assert.equal(f.w.getActiveFileView,later);assert.equal(f.w.getActiveFileView(),f.A.view);assert.equal(f.events.size,0);assert.equal(f.w.requests,2,'后装包装保留时也须通知原生当前文件已恢复');dispose();assert.equal(f.w.requests,2,'重复清理不得再次通知');
});
test('返回原先的可见标签也发出文件事件，不保留上一标签的高亮',()=>{
 const f=fixture(),dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true);assert.equal(f.w.requests,1);
 f.A.isVisible=()=>true;f.w.getMostRecentLeaf=()=>f.A;f.events.get('resize').fn();assert.equal(f.w.getActiveFileView(),f.A.view);assert.equal(f.w.requests,2);dispose();
});
test('多个可见正文时不猜测目标，保留分屏原生当前文件语义',()=>{
 const f=fixture();f.w.rootLeaves.push(f.leaf(new f.FileView('C.md'),true));const dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true);assert.equal(f.w.getActiveFileView(),f.A.view);assert.equal(f.w.requests,0);dispose();
});
test('第三方返回的非FileView对象不被当作隐藏文件替换',()=>{
 const f=fixture(),other={file:{path:'virtual'},leaf:f.A};f.w.getActiveFileView=()=>other;const dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true);assert.equal(f.w.getActiveFileView(),other);dispose();
});
test('已脱离工作区的原视图或候选视图不参与替换',()=>{
 for(const detached of ['A','B']){const f=fixture();f.w.isAttached=l=>l!==f[detached];const dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true);assert.equal(f.w.getActiveFileView(),f.A.view);dispose();}
});
test('缺少必要接口或属性不可配置时安全保留原行为',()=>{
 for(const mode of ['request','recent','iterate','descriptor']){const f=fixture();if(mode==='request')delete f.w.requestActiveLeafEvents;if(mode==='recent')delete f.w.getMostRecentLeaf;if(mode==='iterate')delete f.w.iterateLeaves;if(mode==='descriptor')Object.defineProperty(f.w,'getActiveFileView',{configurable:false});const dispose=runtime().followVisibleFile(f.w,f.FileView,()=>true);assert.equal(f.w.getActiveFileView,f.native);assert.equal(f.events.size,0);dispose();}
});
