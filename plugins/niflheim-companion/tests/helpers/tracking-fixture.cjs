const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const model = require('../../src/settings-model.js');
const createPersonalSettings = require('../../src/settings-ui.js');
// Minimal Obsidian/DOM boundary; both runtime and settings UI execute real source.
class Element {
  constructor(doc, tag='div') {
    this.ownerDocument=doc; this.tagName=tag; this.children=[]; this.listeners=new Map();
    this.attrs={}; this.dataset={}; this.isConnected=true; this.scrollTop=0; this.value='';
    this.classes=new Set(); this.classList={contains:x=>this.classes.has(x),add:(...xs)=>xs.forEach(x=>this.classes.add(x)),toggle:(x,on)=>on?this.classes.add(x):this.classes.delete(x)};
    this.validity={badInput:false};
  }
  set className(v){this.classes=new Set(v.split(' '));}
  set textContent(v){this.text=v;this.replaceChildren();}
  get textContent(){return (this.text||'')+this.children.map(c=>c.textContent).join('');}
  appendChild(el){this.children.push(el);el.parentElement=this;return el;}
  replaceChildren(){for(const el of this.children)el.disconnect();this.children=[];}
  disconnect(){this.isConnected=false;for(const child of this.children)child.disconnect();}
  contains(el){return el===this||this.children.some(c=>c.contains(el));}
  setAttribute(k,v){this.attrs[k]=String(v);} getAttribute(k){return this.attrs[k]??null;}
  addEventListener(k,f){if(!this.listeners.has(k))this.listeners.set(k,new Set());this.listeners.get(k).add(f);}
  removeEventListener(k,f){this.listeners.get(k)?.delete(f);}
  click(){for(const f of this.listeners.get('click')||[])f();}
  focus(){} setCustomValidity(){} checkValidity(){return true;}
  querySelector(s){return this.querySelectorAll(s)[0]||null;}
  querySelectorAll(s){const all=this.children.flatMap(c=>[c,...c.querySelectorAll('*')]);return s==='*'?all:all.filter(el=>s[0]==='.'?el.classList.contains(s.slice(1)):el.tagName===s);}
}
function makeDocument(){
  const observers=[];
  class Observer{constructor(fn){this.fn=fn;this.targets=[];observers.push(this);}observe(el,options){this.targets.push({el,options});}disconnect(){this.dead=true;}}
  const doc={observers,defaultView:{MutationObserver:Observer},createElement(tag){return new Element(doc,tag);}};
  doc.body=doc.createElement('body');return doc;
}
function fixture(){
  const document=makeDocument(), settingsDocument=makeDocument(),rows=[], notices=[], events=new Set();
  class Setting{
    constructor(parent){this.settingEl=parent.appendChild(parent.ownerDocument.createElement('div'));this.controlEl=this.settingEl.appendChild(parent.ownerDocument.createElement('div'));this.descEl=this.settingEl.appendChild(parent.ownerDocument.createElement('div'));rows.push(this);}
    setName(name){this.name=name;return this;} setDesc(text){this.descEl.textContent=text;return this;} setHeading(){return this;}
    addToggle(fn){const t={toggleEl:this.controlEl.appendChild(this.controlEl.ownerDocument.createElement('div')),setValue(v){this.value=v;this.changed?.(v);return this;},setDisabled(v){this.disabled=v;return this;},onChange(fn){this.changed=fn;return this;}};this.toggle=t;fn(t);return this;}
  }
  class PluginSettingTab{constructor(app,plugin){this.app=app;this.plugin=plugin;this.containerEl=settingsDocument.createElement('div');}}
  const obsidian={Plugin:class{},PluginSettingTab,Setting,Notice:class{constructor(message){notices.push(message);}}};
  const context={module:{exports:{}},ThemeSettingsModel:model,ToolbarModel:require('../../src/toolbar-model.js'),createPersonalSettings,document,require:()=>obsidian,cancelAnimationFrame(){}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../src/plugin.js'),'utf8'),context);
  const p=new context.module.exports();p.settings={...model.DEFAULTS};p.presets=[];p.toolbarPrefs={pinned:[],nativeSides:[]};p.stopped=false;p.effectiveValue=field=>p.settings[field.key]??field.suggested??null;p.applySettings=()=>{};p.saveData=async()=>{p.saves++;};p.saves=0;
  const leaves=[];const workspace={activeLeaf:null,getLeavesOfType:type=>leaves.filter(l=>l.view.getViewType()===type),on(type,fn){const ref={type,fn};events.add(ref);return ref;},offref(ref){events.delete(ref);},trigger(type){for(const e of [...events])if(e.type===type)e.fn();}};
  p.app={workspace,customCss:{theme:'Niflheim'}};
  const ui={module:{exports:{}},document};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../src/settings-ui.js'),'utf8'),ui);
  const Tab=ui.module.exports(obsidian,model),tab=new Tab(p.app,p);
  function native(type,value){
    const field=type==='file-explorer'?'autoRevealFile':'followCursor',buttonKey=type==='file-explorer'?'autoRevealButtonEl':'followCursorButtonEl';
    const container=document.createElement('div'),button=container.appendChild(document.createElement('div'));
    const view={containerEl:container,[field]:value,[buttonKey]:button,getViewType:()=>type};
    const leaf={view};leaves.push(leaf);let clicks=0;
    button.addEventListener('click',()=>{clicks++;view[field]=!view[field];button.setAttribute('aria-pressed',view[field]);});
    return {view,leaf,button,field,get clicks(){return clicks;}};
  }
  function flush(){for(const doc of [document,settingsDocument])for(const observer of [...doc.observers])if(!observer.dead)observer.fn([]);}
  return {p,tab,rows,events,leaves,native,flush,document,settingsDocument,notices,row:name=>rows.filter(r=>r.name===name).at(-1)};
}
module.exports={fixture,model};
