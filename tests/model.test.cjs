const activeRules=require('./helpers/active-rules.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const model=require('../src/settings-model.js');
test('disabling heading rail removes its fold offset without altering heading text layout',()=>{
 const css=activeRules({headingRail:false});
 assert.match(css,/\.HyperMD-header \{ --tp-heading-rail-space: 0px;/);
 assert.doesNotMatch(css,/padding|margin|cm-fold-indicator/);
 assert.equal(activeRules({headingRail:true}),'');
});
test('upgrading legacy settings preserves choices and introduces no appearance overrides',()=>{
 const s=model.normalizeSettings({fileHeight:80,fadeSize:64,fileFade:64,outlineHeight:60});
 assert.equal(s.fileHeight,80);assert.equal(s.fadeSize,64);assert.equal(s.fileFade,64);assert.equal(s.outlineHeight,60);
 assert.equal(s.contentWidth,null);assert.equal(s.headingRail,true);assert.equal(activeRules(s),'');
});
test('numeric bounds, zero values and malformed input are safe',()=>{
 assert.equal(model.normalizeSettings({fileFade:0}).fileFade,0);
 assert.equal(model.normalizeSettings({fadeSize:100}).fadeSize,64);
 assert.equal(model.normalizeSettings({contentWidth:-10}).contentWidth,480);
 assert.equal(model.normalizeSettings({contentWidth:9000}).contentWidth,1600);
 assert.equal(model.normalizeSettings({headingSize3:1.278}).headingSize3,1.278);
 for(const f of model.fields.filter(f=>f.type==='number'))for(const bad of [NaN,Infinity,'18',{},null])assert.equal(model.normalizeSettings({[f.key]:bad})[f.key],f.defaultValue);
 assert.equal(model.normalizeSettings({headingRail:'false'}).headingRail,true);
});
test('colors normalize and reject CSS injection',()=>{
 assert.equal(model.normalizeColor('#aBc'),'#aabbcc');
 assert.equal(model.normalizeColor(' #ABCDEF '),'#abcdef');
 assert.equal(model.normalizeColor('red; } body { display:none'),null);
 assert.equal(activeRules({lightText:'red; } body { display:none'}),'');
 assert.match(activeRules({darkText:'#fff'}),/body\.tp-toolbar-enabled\.theme-dark/);
 assert.doesNotMatch(activeRules({darkText:'#fff'}),/theme-light/);
});
test('group reset does not change another group or mutate its input',()=>{
 const input=model.normalizeSettings({lineHeight:2.2,headingSize2:2,fileFade:64});
 const reset=model.resetGroup(input,'typography');
 assert.equal(reset.lineHeight,null);assert.equal(reset.headingSize2,2);assert.equal(reset.fileFade,64);assert.equal(input.lineHeight,2.2);
 assert.throws(()=>model.resetGroup(input,'missing'));
});
test('saved schemes contain only independent validated settings',()=>{
 const saved=model.normalizePresets([{id:'one',name:'  阅读  ',settings:{fileFade:64,savedPresets:['no'],lightText:'#abc'}},{id:'one',name:'重复ID'},{id:'two',name:'阅读'},null]);
 assert.equal(saved.length,1);assert.equal(saved[0].name,'阅读');assert.equal(saved[0].settings.lightText,'#aabbcc');assert.equal(saved[0].settings.savedPresets,undefined);
 saved[0].settings.fileFade=0;assert.equal(model.DEFAULTS.fileFade,18);
});
test('decoration, heading and paragraph settings are scoped to note content',()=>{
 const css=activeRules({headingRail:false,headingWeight2:800,paragraphSpacing:24});
 assert.match(css,/\.markdown-reading-view \.markdown-rendered p \{ margin-block: 24px/);
 assert.match(css,/\.HyperMD-header-2 \.cm-header-2 \{ font-weight: 800/);
 assert.match(css,/::before.*display: none/);assert.doesNotMatch(css,/inline-title|nav-files-container|padding-block/);
});
test('prose element switches default to true, emit disable flags only when false, and reset independently',()=>{
 const keys=['proseCodeBlock','proseInlineCode','proseCallout','proseCheckbox','proseHr'];
 const defaults=model.normalizeSettings({});
 for(const k of keys){
   assert.equal(defaults[k],true);
   assert.equal(model.appearanceValues(defaults).has(k),false);
   assert.equal(model.appearanceValues({[k]:false}).get(k),'');
 }
 const mutated=model.normalizeSettings({proseCallout:false,proseHr:false,lineHeight:2.1});
 const reset=model.resetGroup(mutated,'prose');
 assert.equal(reset.proseCallout,true);
 assert.equal(reset.proseHr,true);
 assert.equal(reset.lineHeight,2.1);
});
test('an unloaded settings page cannot persist stale changes',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),sandbox={module:{exports:{}},require(name){assert.equal(name,'obsidian');return {Plugin:class{},PluginSettingTab:class{}};}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),sandbox);
 const plugin=new sandbox.module.exports();plugin.stopped=true;let writes=0;plugin.saveData=async()=>{writes++;};
 await assert.rejects(plugin.saveSettings(),/重新打开/);assert.equal(writes,0);
});
