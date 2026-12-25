const activeRules=require('./helpers/active-rules.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const model=require('../src/settings-model.js');
function plugin(){const context={module:{exports:{}},require(name){assert.equal(name,'obsidian');return {Plugin:class{},PluginSettingTab:class{}};}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),context);const p=new context.module.exports();p.settings={...model.DEFAULTS};p.presets=[];p.stopped=false;p.applySettings=()=>{};return p;}
test('failed scheme creation leaves no ghost and permits same-name retry',async()=>{
 const p=plugin();let fail=true;p.saveData=async()=>{if(fail){fail=false;throw Error('disk failure');}};
 await assert.rejects(p.savePreset('阅读'),/disk failure/);assert.equal(p.presets.length,0);
 await p.savePreset('阅读');assert.equal(p.presets.length,1);
});
test('queued normal save cannot resurrect a failed scheme',async()=>{
 const p=plugin(),writes=[];let rejectFirst,calls=0;p.saveData=data=>{if(++calls===1)return new Promise((_,reject)=>{rejectFirst=reject;});writes.push(data);return Promise.resolve();};
 const creation=p.savePreset('阅读');creation.catch(()=>{});await new Promise(setImmediate);
 p.settings.lineHeight=2;const normal=p.saveSettings();rejectFirst(Error('disk failure'));
 await assert.rejects(creation,/disk failure/);await normal;assert.equal(p.presets.length,0);assert.equal(writes.at(-1).savedPresets.length,0);assert.equal(writes.at(-1).lineHeight,2);
});
test('successful scheme survives a following queued preference save',async()=>{
 const p=plugin(),writes=[];p.saveData=async data=>{writes.push(data);};const creation=p.savePreset('阅读');p.settings.lineHeight=2.2;const normal=p.saveSettings();await creation;await normal;
 assert.equal(writes.at(-1).savedPresets.length,1);assert.equal(writes.at(-1).lineHeight,2.2);assert.equal(p.presets[0].settings.lineHeight,null);
});
test('failed scheme deletion retains the scheme',async()=>{
 const p=plugin();p.saveData=async()=>{};const id=await p.savePreset('阅读');p.saveData=async()=>{throw Error('disk failure');};await assert.rejects(p.deletePreset(id),/disk failure/);assert.equal(p.presets.length,1);
});
test('unload cancels queued writes that have not started',async()=>{
 const p=plugin();let release,writes=0;p.saveData=async()=>{writes++;};p.saveQueue=new Promise(resolve=>{release=resolve;});const pending=p.saveSettings();p.stopped=true;release();
 await assert.rejects(pending,/重新打开/);assert.equal(writes,0);
});
test('single-axis margin and width overrides do not cover unrelated layout',()=>{
 const x=activeRules({pagePaddingX:60});assert.match(x,/padding-inline: 60px/);assert.doesNotMatch(x,/--file-margins|padding-block/);
 const y=activeRules({pagePaddingY:20});assert.match(y,/padding-block: 20px/);assert.doesNotMatch(y,/--file-margins|padding-inline/);
 const width=activeRules({contentWidth:800});assert.doesNotMatch(width,/workspace-split\.mod-root|view-header/);assert.match(width,/markdown-source-view/);
});
test('runtime preset overwrite, rename and JSON export/import enforce validation and deduplication',async()=>{
 const p=plugin();p.saveData=async()=>{};
 const id=await p.savePreset('阅读');
 p.settings.contentWidth=1020;
 await p.updatePreset(id);
 assert.equal(p.presets[0].settings.contentWidth,1020);
 await p.renamePreset(id,'深读');
 assert.equal(p.presets[0].name,'深读');
 await assert.rejects(p.renamePreset(id,'   '),/1–60/);
 const exported=p.exportPresets();
 assert.match(exported,/深读/);
 const added=await p.importPresets(exported);
 assert.equal(added,1);
 assert.equal(p.presets.length,2);
 assert.equal(p.presets[1].name,'深读 (2)');
 await assert.rejects(p.importPresets('{invalid'),/JSON/);
});
