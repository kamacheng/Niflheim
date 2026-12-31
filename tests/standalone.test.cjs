'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const model = require('../src/settings-model.js');
const toolbar = require('../src/toolbar-model.js');
const createStore = require('../src/shared-profile.js');
const bundle = path.join(__dirname,'../dist/niflheim');
const pluginId = 'niflheim';

test('install consists of the three plugin files with no theme, runtime stylesheet injection or remote assets',()=>{
  assert.deepEqual(fs.readdirSync(bundle).sort(),['main.js','manifest.json','styles.css']);
  const js=fs.readFileSync(path.join(bundle,'main.js'),'utf8');
  const css=fs.readFileSync(path.join(bundle,'styles.css'),'utf8');
  assert.doesNotMatch(js,/customCss|\.cssTheme|createElement\(['"]style['"]\)|\.themeStyle\b|\/themes\/Niflheim/);
  assert.doesNotMatch(js,/\.title\s*=|setAttribute\(\s*['"]title['"]/);
  assert.doesNotMatch(js,/module\.exports\s*=\s*(?:WorkspaceHelpers|SidebarController)\b/);
  assert.match(js,/\bconst WorkspaceHelpers\b/);
  assert.match(js,/\bconst SidebarController\b/);
  assert.doesNotMatch(css,/@import|@font-face|data:font|url\(["']?http/);
  assert.match(css,/\.nf-active/);
  assert.match(css,/\.tp-global-bar/);
  assert.match(css,/image-embed\.no-hover-actions/);
  assert.match(css,/--nf-lightHeading6/);
  assert.doesNotMatch(css,/\bimg:active/);
});
test('new vaults start in graphite white and night slate dark palette',()=>{
  for(const data of [null,undefined,{}, {recentDocuments:['old.md']}]) {
    const initial=model.initialSettings(data);
    assert.equal(model.colorPaletteId(initial),'graphite-white');
    assert.equal(model.darkPaletteId(initial),'night-slate');
    assert.equal(initial.lightBackground,'#f7f7f5');
    assert.equal(initial.lightText,'#2b2d2f');
    assert.equal(initial.lightHeading1,'#26323a');
    assert.equal(initial.darkBackground,'#1a1c1e');
    assert.equal(initial.darkText,'#dadde0');
    assert.equal(initial.darkSurface,'#222529');
    assert.equal(initial.darkBorder,'#31363c');
    assert.equal(initial.darkHeading1,'#e6edf3');
    assert.equal(Object.hasOwn(initial,'collapseRibbon'),false);
    assert.equal(Object.hasOwn(initial,'alwaysClose'),false);
  }
});
test('existing vaults keep explicit base colors, prior palettes, custom values and drop removed legacy toggles',()=>{
  const older={settingsVersion:2,lightText:null,lightBackground:null,tabWidth:282,collapseRibbon:true,alwaysClose:true};
  assert.equal(model.colorPaletteId(model.initialSettings(older)),'default');
  assert.equal(model.initialSettings(older).tabWidth,282);
  assert.equal(Object.hasOwn(model.initialSettings(older),'collapseRibbon'),false);
  assert.equal(Object.hasOwn(model.initialSettings(older),'alwaysClose'),false);
  const custom={...model.applyColorPalette({},'graphite-white'),lightBackground:'#faf3f3',darkHeading2:'#543210',headingSize4:2,tabWidth:252};
  assert.deepEqual(model.initialSettings(custom),custom);
  assert.equal(model.initialSettings({lightText:'#123456'}).lightText,'#123456');
  assert.equal(model.colorPaletteId(model.resetColorPalette(custom)),'graphite-white');
  assert.equal(model.resetColorPalette(custom).darkHeading2,'#543210');
});
test('the default 18px only applies without a vault or per-device font size, including an explicit 16px',()=>{
  const vm = require('node:vm');
  const classes = new Set();
  const body = {
    classList:{toggle(key,on){ if (on) classes.add(key); else classes.delete(key); }},
    style:{setProperty(){}}
  };
  const ctx={module:{exports:{}},document:{body},require:()=>({Plugin:class{},PluginSettingTab:class{}})};
  vm.runInNewContext(fs.readFileSync(path.join(bundle,'main.js'),'utf8'),ctx);
  const plugin=new ctx.module.exports();
  plugin.settings=model.initialSettings();
  plugin.applyThemeOverrides=()=>{};
  for(const [vault,local,book,lineNumbers] of [[undefined,null,true,false],[undefined,22,false,true],[undefined,16,false,false],[24,null,false,true],[16,18,false,false],[null,null,true,true]]){
    plugin.app={vault:{getConfig(key){assert.ok(key==='baseFontSize'||key==='showLineNumber');return key==='showLineNumber'?lineNumbers:vault;}},
      loadLocalStorage(key){assert.equal(key,'base-font-size');return local;}};
    plugin.applySettings();
    assert.equal(classes.has('nf-book-size'),book);
    assert.equal(classes.has('nf-line-numbers'),lineNumbers);
  }
});
test('every adjustable typography and palette field has a matching static CSS selector',()=>{
  const css=fs.readFileSync(path.join(bundle,'styles.css'),'utf8');
  for (const field of model.fields.filter(f=>['typography','colors','headings'].includes(f.group))) {
    const key=field.key;
    const sample=field.type==='boolean'?false:field.suggested;
    const values=model.appearanceValues({[key]:sample});
    assert.ok(values.has(key),key);
    assert.ok(css.includes('.nf-'+key+' ')||css.includes('.nf-'+key+'.'),key);
    if(field.type!=='boolean')assert.ok(css.includes('var(--nf-'+key+')'),key);
  }
  assert.equal(model.appearanceValues({contentWidth:880}).get('contentWidth'),'880px');
  assert.equal(model.appearanceValues({lineHeight:1.6}).get('lineHeight'),'1.6');
  assert.equal(model.appearanceValues({headingSize3:1.6}).get('headingSize3'),'1.6em');
  assert.equal(model.appearanceValues({headingWeight2:600}).get('headingWeight2'),'600');
  assert.equal(model.appearanceValues({focusPaddingX:12}).get('focusPaddingX'),'12%');
  assert.equal(model.appearanceValues({focusPaddingX:0}).get('focusPaddingX'),'0%');
  assert.ok(css.includes('.nf-focusPaddingX { --nf-focus-padding-x: var(--nf-focusPaddingX); }'));
  assert.equal(model.appearanceValues({lightHeading1:'#aaa; color:red'}).size,0);
});
test('effectiveValue ignores zero-width contentWidth probes and falls back to suggested width',()=>{
  const vm = require('node:vm');
  const fakeProbe = {className:'',remove(){}};
  const doc = {
    body:{classList:{contains:()=>false},append(){}},
    querySelector:()=>null,
    createElement:()=>fakeProbe,
    defaultView:{getComputedStyle:()=>({width:'0px'})}
  };
  doc.body.ownerDocument = doc;
  const ctx={module:{exports:{}},document:doc,getComputedStyle:doc.defaultView.getComputedStyle,require:()=>({Plugin:class{},PluginSettingTab:class{}})};
  vm.runInNewContext(fs.readFileSync(path.join(bundle,'main.js'),'utf8'),ctx);
  const plugin=new ctx.module.exports();
  plugin.settings=model.DEFAULTS;
  plugin.app={workspace:{getMostRecentLeaf:()=>null}};
  const field=model.fields.find(f=>f.key==='contentWidth');
  assert.equal(plugin.effectiveValue(field),field.suggested);
  doc.defaultView.getComputedStyle=()=>({width:'840.4px'});
  assert.equal(plugin.effectiveValue(field),840);
});
function machine(folder,data,files) {
  let saved=data;
  const adapter={
    async exists(f){return files.has(f);},
    async read(f){return files.get(f);},
    async write(f,v){files.set(f,v);}
  };
  const plugin={
    manifest:{id:pluginId}, app:{vault:{configDir:folder,adapter}},
    profileBase:data?.profileBase||null,
    settings:model.initialSettings(data),
    presets:model.normalizePresets(data?.savedPresets),
    toolbarPrefs:toolbar.normalizePrefs(data?.toolbarPrefs),
    async saveData(value){saved=value;},
    settingsData(settings,presets,toolbarPrefs=this.toolbarPrefs){
      return {...settings,savedPresets:presets,toolbarPrefs,settingsVersion:2};
    }
  };
  return {plugin,store:createStore(plugin,model,toolbar),saved:()=>saved};
}
test('shared file is opt-in and contains only validated appearance, presets and toolbar preferences',async()=>{
  const files=new Map(),one=machine('.alternate',null,files);
  assert.equal(await one.store.load(null),'absent');
  assert.equal(files.size,0);
  one.plugin.settings.recentDocuments=['Sensitive.md'];
  one.plugin.presets=[{id:'one',name:'方案一',settings:{contentWidth:800,otherPrivateKey:'Sensitive.md'}}];
  one.plugin.toolbarPrefs={pinned:['app:open-settings'],nativeSides:['left'],recentDocumentTimes:{'Sensitive.md':2345}};
  await one.store.writeSnapshot();
  assert.equal(one.store.file,'.alternate/plugins/niflheim/profile.json');
  assert.equal(files.size,1);
  const raw=files.get(one.store.file);
  assert.doesNotMatch(raw,/Sensitive|recentDocument|otherPrivateKey|profileBase|workspace|nativeSides/);
  const profile=JSON.parse(raw);
  assert.equal(profile.savedPresets[0].name,'方案一');
  assert.deepEqual(profile.toolbarPrefs.pinned,['app:open-settings']);
  assert.equal(profile.savedPresets[0].settings.contentWidth,800);
});
test('new installs and unmodified devices follow the shared file; diverging devices retain local settings until explicitly applied',async()=>{
  const files=new Map(),one=machine('.obsidian',null,files);
  one.plugin.settings.tabWidth=251;
  await one.store.writeSnapshot();
  const two=machine('.obsidian',null,files);
  assert.equal(await two.store.load(null),'applied');
  assert.equal(two.plugin.settings.tabWidth,251);
  one.plugin.settings.tabWidth=272;
  await one.store.writeSnapshot();
  const refreshed=machine('.obsidian',two.saved(),files);
  assert.equal(await refreshed.store.load(two.saved()),'applied');
  assert.equal(refreshed.plugin.settings.tabWidth,272);
  const local={...refreshed.saved(),tabWidth:308};
  one.plugin.settings.tabWidth=280;
  await one.store.writeSnapshot();
  const changed=machine('.obsidian',local,files);
  assert.equal(await changed.store.load(local),'local');
  assert.equal(changed.plugin.settings.tabWidth,308);
  assert.deepEqual(changed.saved(),local);
  await changed.store.restore();
  assert.equal(changed.plugin.settings.tabWidth,280);
  assert.equal(await changed.store.load(changed.saved()),'unchanged');
});
test('a setting edited while reading a profile is not overwritten by the pending restore',async()=>{
  const files=new Map(),one=machine('.obsidian',null,files);
  await one.store.writeSnapshot();
  const two=machine('.obsidian',{tabWidth:183},files);
  const reading=two.store.restore();
  two.plugin.settings.tabWidth=195;
  await assert.rejects(reading,/读取期间/);
  assert.equal(two.plugin.settings.tabWidth,195);
  assert.equal(two.saved().tabWidth,183);
  const source=two.plugin.saveData;
  two.plugin.saveData=async data=>{await source(data);two.plugin.settings.tabWidth=206;};
  await assert.rejects(two.store.restore(),/应用期间/);
  assert.equal(two.plugin.settings.tabWidth,206);
});
test('invalid shared data cannot overwrite a local setup or a conflicted file',async()=>{
  const files=new Map(),one=machine('.obsidian',{lightText:'#123456'},files);
  for (const raw of ['<<<<< conflict', '{"schema":7}', '{"schema":1,"settings":{"recentDocuments":["not-shared.md"]}}']) {
    files.set(one.store.file,raw);
    await assert.rejects(one.store.load(one.saved()));
    await assert.rejects(one.store.writeSnapshot());
    await assert.rejects(one.store.restore());
    assert.equal(files.get(one.store.file),raw);
    assert.equal(one.plugin.settings.lightText,'#123456');
  }
});
test('older schema 1 profile.json missing newer settings keys stays compatible while still rejecting unknown keys or bad values',async()=>{
  const files=new Map(),writer=machine('.obsidian',null,files);
  writer.plugin.settings.tabWidth=264;
  writer.plugin.presets=[{id:'old-preset',name:'旧版方案',settings:{...writer.plugin.settings,contentWidth:820}}];
  await writer.store.writeSnapshot();
  const legacy=JSON.parse(files.get(writer.store.file));
  delete legacy.settings.focusWordCount;
  delete legacy.settings.recentLimit;
  delete legacy.settings.topbarPins;
  delete legacy.savedPresets[0].settings.proseCodeBlock;
  legacy.toolbarPrefs={pinned:['command:a'],hiddenSidebarViews:[]};
  files.set(writer.store.file,JSON.stringify(legacy,null,2));
  const reader=machine('.obsidian',null,files);
  assert.equal(await reader.store.load(null),'applied');
  assert.equal(reader.plugin.settings.tabWidth,264);
  assert.equal(reader.plugin.settings.focusWordCount,model.DEFAULTS.focusWordCount);
  assert.equal(reader.plugin.settings.recentLimit,model.DEFAULTS.recentLimit);
  assert.equal(reader.plugin.presets[0].settings.contentWidth,820);
  assert.equal(reader.plugin.presets[0].settings.proseCodeBlock,model.DEFAULTS.proseCodeBlock);
  assert.deepEqual(reader.plugin.toolbarPrefs,{pinned:['command:a']});
  // Out-of-range value or unknown toolbarPrefs key must still reject.
  const badValue=JSON.parse(JSON.stringify(legacy));
  badValue.settings.tabWidth=9999;
  files.set(writer.store.file,JSON.stringify(badValue));
  await assert.rejects(reader.store.restore());
  const badToolbar=JSON.parse(JSON.stringify(legacy));
  badToolbar.toolbarPrefs.nativeSides=['left'];
  files.set(writer.store.file,JSON.stringify(badToolbar));
  await assert.rejects(reader.store.restore());
});
