const activeRules=require('./helpers/active-rules.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../src/settings-model.js');
const {fixture} = require('./helpers/tracking-fixture.cjs');
const plain = x => JSON.parse(JSON.stringify(x));
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM}=require(path.join(process.env.NIFLHEIM_TEST_DEPS||path.resolve(__dirname, '../node_modules'),'jsdom'));
function uiFixture(){
  const {p}=fixture(),dom=new JSDOM('<body class="theme-light"><div id="settings"></div></body>'),document=dom.window.document,notices=[];
  class Setting{
    constructor(parent){this.settingEl=parent.appendChild(document.createElement('div'));this.controlEl=this.settingEl.appendChild(document.createElement('div'));this.descEl=this.settingEl.appendChild(document.createElement('div'));}
    setName(name){this.settingEl.dataset.name=name;return this;}setDesc(text){this.descEl.textContent=text;return this;}setHeading(){return this;}
    addToggle(fn){const input=this.controlEl.appendChild(document.createElement('input'));input.type='checkbox';const t={toggleEl:input,setValue(v){this.toggleEl.checked=v;this.changed?.(v);return this;},setDisabled(v){this.toggleEl.disabled=v;return this;},onChange(fn){this.changed=fn;return this;}};input.addEventListener('change',()=>t.changed?.(input.checked));fn(t);return this;}
  }
  class PluginSettingTab{constructor(app){this.app=app;this.containerEl=document.querySelector('#settings');}}
  const context={module:{exports:{}},document};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/settings-ui.js'),'utf8'),context);
  const Tab=context.module.exports({PluginSettingTab,Setting,Notice:class{constructor(s){notices.push(s);}}},model),tab=new Tab(p.app,p);
  const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
  const change=(el,value)=>{el.value=value;el.dispatchEvent(new dom.window.Event('change'));};
  const tick=()=>new Promise(setImmediate);
  return {p,tab,dom,document,q,all,change,tick,notices};
}

test('built-in palettes and live preview live at the top of the default colors page',()=>{
  const {p,tab,dom,q}=uiFixture();tab.display();
  assert.equal(tab.activePage,'colors');
  const preview=q('.nf-settings-preview'),section=q('.tp-palette-section'),colors=tab.panels.get('colors');
  assert.equal(preview.parentElement,colors);
  assert.equal(colors.firstElementChild,preview);
  assert.equal(section.parentElement,colors);
  assert.ok(q('.tp-settings-nav').compareDocumentPosition(colors)&dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  for(const page of ['colors','typography','navigation','presets']){
    tab.showPage(page);
    assert.equal(section.closest('[hidden]')===null,page==='colors');
  }
  assert.equal(p.saves,0);
  dom.window.close();
});

test('standalone colors work on default and third-party themes without inserting style tags; unload removes overrides',async()=>{
  const dom=new JSDOM('<body class="theme-dark tp-toolbar-enabled"></body>'),document=dom.window.document;
  const context={module:{exports:{}},ThemeSettingsModel:model,ToolbarModel:require('../src/toolbar-model.js'),createPersonalSettings:()=>class{},require:()=>({Plugin:class{}}),document,window:dom.window,cancelAnimationFrame(){}};
  require('./helpers/load-plugin.cjs')(context);
  const p=new context.module.exports();
  Object.assign(p,{settings:{...model.DEFAULTS},presets:[],toolbarPrefs:{},stopped:false,activeEvents:[],fileReveals:new Map(),panelTools:new Map(),outlines:new Map(),sidebarHosts:new Set(),app:{customCss:{theme:'Other'},workspace:{trigger(){},offref(){}}},saveData:async()=>{}});
  document.body.style.setProperty('--external-color','#abc');
  const value=()=>document.body.style.getPropertyValue('--nf-lightBackground');
  await p.applyColorPalette('rose-ash');assert.equal(value(),'#faf3f3');
  assert.equal(document.querySelector('style'),null);
  const selector='body.tp-toolbar-enabled.theme-light.nf-lightBackground';
  assert.equal(document.body.matches(selector),false);
  document.body.classList.replace('theme-dark','theme-light');
  assert.equal(document.body.matches(selector),true);
  p.app.customCss.theme='';
  await p.applyColorPalette('rain-jade');assert.equal(value(),'#f0f7f6');
  await p.resetColorPalette();assert.equal(value(),'#f6f6f4');
  await p.resetSetting('lightBackground');
  assert.equal(value(),'');assert.equal(document.body.matches(selector),false);
  await p.resetAll();assert.equal(value(),'#f6f6f4');
  p.onunload();
  assert.equal(document.querySelector('style'),null);
  assert.equal(value(),'');
  assert.equal(document.body.style.getPropertyValue('--external-color'),'#abc');
  assert.deepEqual([...document.body.classList],['theme-light']);
  dom.window.close();
});

test('existing save queue rejects a queued palette after stopping without additional disk writes',async()=>{
  const {p}=fixture();let release;const writes=[];
  p.saveData=async d=>{await new Promise(r=>release=r);writes.push(plain(d));};
  const first=p.applyColorPalette('mist-pine');await new Promise(setImmediate);
  const queued=p.applyColorPalette('moon-blue');const rejected=assert.rejects(queued,/重新/);
  p.stopped=true;release();await first;await rejected;
  assert.equal(writes.length,1);assert.equal(model.colorPaletteId(writes[0]),'mist-pine');
});

test('new color card CSS is compact, scoped, and visibly selected',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../styles.css'),'utf8');
  assert.match(css,/\.tp-settings-center \.tp-palette-grid\s*\{[^}]*display:\s*grid/s);
  assert.match(css,/\.tp-palette-card\[aria-pressed="true"\]/);
  assert.match(css,/\.tp-palette-swatch\s*\{/);
});

test('stopped and hidden color reset controls cannot change settings',async()=>{
  const {p,tab,dom,q,tick}=uiFixture();tab.display();tab.showPage('colors');
  await p.applyColorPalette('rose-ash');tab.refreshAll();
  const before=plain(p.settings);p.stopped=true;
  q('[data-setting-key="lightHeading1"] button').click();
  q('[data-settings-group="colors"] button').click();await tick();
  assert.deepEqual(plain(p.settings),before);
  p.stopped=false;tab.hide();q('[data-palette-id="moon-blue"]').click();await tick();assert.deepEqual(plain(p.settings),before);
  dom.window.close();
});

test('settings top color cards apply, synchronize fields and selection, and restore graphite white and night slate without writes at opening',async()=>{
  const {p,tab,dom,document,q,all,change,tick}=uiFixture();
  tab.display();tab.showPage('colors');
  assert.equal(all('button[data-palette-id][data-palette-mode="light"]').length,8);
  assert.equal(all('button[data-palette-id][data-palette-mode="dark"]').length,4);
  assert.equal(p.saves,0);
  assert.ok(q('.tp-settings-nav').compareDocumentPosition(q('.tp-palette-grid')) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(all('[data-palette-id][aria-pressed="true"]').length,0);
  assert.match(q('.tp-palette-status').textContent,/基础配色/);
  assert.equal(all('.tp-palette-swatch').length,48);
  const card=q('[data-palette-id="rose-ash"]');card.click();
  assert.equal(model.colorPaletteId(p.settings),'rose-ash');
  assert.equal(card.getAttribute('aria-pressed'),'true');
  assert.match(card.textContent,/✓/);
  for(const field of model.fields.filter(f=>f.mode==='light'))assert.equal(q(`[data-setting-key="${field.key}"] .tp-settings-hex`).value,p.settings[field.key]);
  await tick();assert.equal(p.saves,1);
  // Dark palette selection updates only dark fields and preserves light palette.
  const executed=[];
  p.app.commands={executeCommandById(id){executed.push(id);if(id==='theme:use-dark')document.body.classList.replace('theme-light','theme-dark');if(id==='theme:use-light')document.body.classList.replace('theme-dark','theme-light');return true;}};
  p.switchColorScheme=mode=>{const current=document.body.classList.contains('theme-dark')?'dark':'light';if(current===mode)return false;return p.app.commands.executeCommandById(mode==='dark'?'theme:use-dark':'theme:use-light');};
  const darkCard=q('[data-palette-id="ink-pine"]');darkCard.click();
  assert.equal(model.darkPaletteId(p.settings),'ink-pine');
  assert.equal(model.colorPaletteId(p.settings),'rose-ash');
  assert.equal(darkCard.getAttribute('aria-pressed'),'true');
  assert.deepEqual(executed,['theme:use-dark']);
  await tick();
  q('[data-dark-palette-reset]').click();await tick();
  assert.equal(model.darkPaletteId(p.settings),'night-slate');
  assert.equal(model.colorPaletteId(p.settings),'rose-ash');
  assert.deepEqual(executed,['theme:use-dark']);
  card.click();await tick();
  assert.deepEqual(executed,['theme:use-dark','theme:use-light']);
  change(q('[data-setting-key="lightHeading2"] .tp-settings-hex'),'#123456');await tick();
  assert.match(q('.tp-palette-status').textContent,/自定义/);assert.equal(card.getAttribute('aria-pressed'),'false');
  card.click();await tick();
  q('[data-setting-key="lightText"] button').click();await tick();
  assert.match(q('.tp-palette-status').textContent,/自定义/);
  card.click();await tick();
  q('[data-settings-group="headings"] button').click();await tick();
  assert.match(q('.tp-palette-status').textContent,/自定义/);
  await p.savePreset('custom');
  p.presets.push({id:'builtin',name:'内置存档',settings:model.applyColorPalette({},'moon-blue')});tab.refreshAll();
  change(q('.tp-settings-preset-select'),'builtin');
  all('button').find(b=>b.textContent==='应用方案').click();await tick();
  assert.equal(q('[data-palette-id="moon-blue"]').getAttribute('aria-pressed'),'true');
  p.settings.darkAccent='#ffffff';p.settings.lineHeight=2;
  q('[data-palette-reset]').click();await tick();
  assert.equal(model.colorPaletteId(p.settings),'graphite-white');
  assert.equal(p.settings.darkAccent,'#ffffff');assert.equal(p.settings.lineHeight,2);
  assert.match(q('.tp-palette-status').textContent,/石墨白/);
  assert.equal(q('[data-setting-key="lightHeading1"] .tp-settings-hex').value,'#39454b');
  const count=p.saves;tab.display();tab.showPage('colors');tab.refreshAll();assert.equal(p.saves,count);
  dom.window.close();
});

test('card persistence exposes retry and latest rapid click wins; stale controls cannot mutate',async()=>{
  const {p,tab,dom,q,tick,notices,change}=uiFixture();tab.display();tab.showPage('colors');
  assert.equal(q('[data-palette-id="mist-pine"]')?.tagName,'BUTTON');
  const a=q('[data-palette-id="mist-pine"]'),b=q('[data-palette-id="moon-blue"]');
  let release;const writes=[];
  p.saveData=async d=>{if(!writes.length)await new Promise(r=>release=r);writes.push(plain(d));};
  a.click();await tick();b.click();a.click();
  assert.equal(model.colorPaletteId(p.settings),'mist-pine');
  release();await tick();await tick();
  assert.deepEqual(writes.map(d=>model.colorPaletteId(d)),['mist-pine','moon-blue','mist-pine']);
  assert.equal(a.getAttribute('aria-pressed'),'true');
  p.saveData=async()=>{throw new Error('disk full');};b.click();await tick();
  assert.match(q('.tp-palette-status').textContent,/保存失败/);assert.ok(notices.some(x=>x.includes('disk full')));
  p.saveData=async d=>writes.push(plain(d));b.click();await tick();
  assert.doesNotMatch(q('.tp-palette-status').textContent,/失败/);assert.equal(model.colorPaletteId(writes.at(-1)),'moon-blue');
  tab.display();tab.showPage('colors');const unchanged=plain(p.settings);a.click();await tick();assert.deepEqual(plain(p.settings),unchanged);
  p.stopped=true;q('[data-palette-id="old-paper"]').click();q('[data-palette-reset]').click();
  change(q('[data-setting-key="lightText"] .tp-settings-hex'),'#112233');await tick();
  assert.deepEqual(plain(p.settings),unchanged);
  dom.window.close();
});

test('a later manual save clears palette failure without overwriting custom colors',async()=>{
  const {p,tab,dom,q,change,tick}=uiFixture();tab.display();tab.showPage('colors');
  p.saveData=async()=>{throw Error('disk full');};
  q('[data-palette-id="moon-blue"]').click();await tick();
  assert.match(q('.tp-palette-status').textContent,/保存失败/);
  const writes=[];p.saveData=async d=>writes.push(plain(d));
  change(q('[data-setting-key="lightText"] .tp-settings-hex'),'#123456');await tick();
  assert.equal(writes.at(-1).lightText,'#123456');
  assert.match(q('.tp-palette-status').textContent,/自定义/);
  assert.doesNotMatch(q('.tp-palette-status').textContent,/保存失败/);
  dom.window.close();
});

test('an older manual save cannot clear a newer palette save failure',async()=>{
  const {p,tab,dom,q,change,tick}=uiFixture();tab.display();tab.showPage('colors');
  let release,calls=0;p.saveData=async()=>{if(++calls===1)await new Promise(r=>release=r);else throw Error('new failure');};
  change(q('[data-setting-key="lightText"] .tp-settings-hex'),'#123456');await tick();
  q('[data-palette-id="moon-blue"]').click();release();await tick();await tick();
  assert.match(q('.tp-palette-status').textContent,/保存失败/);
  dom.window.close();
});

test('runtime palette actions preserve unrelated data, serialize rapid changes, retry failures and reject stale calls',async()=>{
  const {p}=fixture();
  assert.equal(typeof p.applyColorPalette,'function');
  p.settings.darkText='#abcdef';p.settings.contentWidth=1080;
  p.toolbarPrefs={pinned:['app:open-settings']};
  p.presets=model.normalizePresets([{id:'legacy',name:'旧方案',settings:{lineHeight:2}}]);
  const before=plain(p.settings),presets=plain(p.presets),toolbar=plain(p.toolbarPrefs),writes=[];
  let release;
  p.saveData=async data=>{if(!writes.length)await new Promise(r=>release=r);writes.push(plain(data));};
  const a=p.applyColorPalette('mist-pine');
  await new Promise(setImmediate);
  const b=p.applyColorPalette('rose-ash'),c=p.applyColorPalette('rain-jade');
  assert.equal(model.colorPaletteId(p.settings),'rain-jade');
  release();await Promise.all([a,b,c]);
  assert.deepEqual(writes.map(d=>model.colorPaletteId(d)),['mist-pine','rose-ash','rain-jade']);
  assert.deepEqual(writes.at(-1).savedPresets,presets);
  assert.deepEqual(writes.at(-1).toolbarPrefs,toolbar);
  assert.equal(p.settings.darkText,before.darkText);assert.equal(p.settings.contentWidth,1080);
  await p.savePreset('配色方案');
  await p.resetColorPalette();assert.deepEqual(plain(p.settings),model.applyColorPalette(before,'graphite-white'));
  await p.applyPreset(p.presets.find(x=>x.name==='配色方案').id);
  assert.equal(model.colorPaletteId(p.settings),'rain-jade');
  p.saveData=async()=>{throw new Error('disk full');};
  await assert.rejects(p.applyColorPalette('moon-blue'),/disk full/);
  assert.equal(model.colorPaletteId(p.settings),'moon-blue');
  p.saveData=async data=>writes.push(plain(data));
  await p.applyColorPalette('moon-blue');assert.equal(model.colorPaletteId(writes.at(-1)),'moon-blue');
  const stable=plain(p.settings),count=writes.length;
  await assert.rejects(p.applyColorPalette('invalid'),/配色/);assert.deepEqual(plain(p.settings),stable);
  p.stopped=true;
  await assert.rejects(p.applyColorPalette('old-paper'),/重新/);
  await assert.rejects(p.resetColorPalette(),/重新/);
  assert.deepEqual(plain(p.settings),stable);assert.equal(writes.length,count);
});

test('light and dark palette CSS cover surfaces, code, quote, table, nav and headings while yielding snippet link vars',()=>{
  assert.equal(activeRules(model.DEFAULTS),'');
  const css=activeRules(model.applyColorPalette({},'rose-ash'));
  for(const [value,tokens] of [
    ['#faf3f3',['background-primary','background-primary-alt','background-secondary','background-secondary-alt','titlebar-background','titlebar-background-focused','ribbon-background','table-background']],
    ['#47383d',['text-normal','tp-quote-text','blockquote-color','table-text-color','table-header-color']],
    ['#7b616a',['text-muted','tp-nav-text']],
    ['color-mix(in srgb, #7b616a 68%, var(--background-primary))',['text-faint']],
    ['#915167',['text-accent','link-color','link-external-color','link-external-color-hover','tp-nav-current','tp-nav-hover','tp-quote-border','blockquote-border-color','nav-item-color-active','nav-item-color-hover','nav-item-color-selected']],
    ['#f2e4e8',['tp-quote-bg','blockquote-background-color','code-background','table-header-background','table-header-background-hover','table-row-background-hover','nav-item-background-active','nav-item-background-hover']],
    ['#e7d6dd',['tp-nav-rail','background-modifier-border','background-modifier-border-hover','background-modifier-border-focus','table-border-color']]
  ])for(const token of tokens)assert.ok(css.includes('--'+token+': '+value),token);
  assert.doesNotMatch(css,/--(internal|external)-link:/);
  for(let i=1;i<=6;i++)assert.ok(css.includes('--tp-h'+i+': '));
  assert.match(css,/^body\.tp-toolbar-enabled\.theme-light\.nf-\w+ \{/);
  assert.doesNotMatch(css,/theme-dark|padding|margin|width|height|font-size|text-error|text-warning|color-red/);
  const partial=activeRules({lightText:'#123456'});
  assert.doesNotMatch(partial,/background|border/);
  const dark=activeRules(model.applyDarkPalette({},'night-slate'));
  assert.doesNotMatch(dark,/theme-light/);
  assert.ok(dark.includes('--background-primary: #1c1e20'));
  assert.ok(dark.includes('--code-background: #24282b'));
  assert.ok(dark.includes('--tp-nav-rail: #33393e'));
  assert.ok(dark.includes('--text-faint: color-mix(in srgb, #92999e 68%, var(--background-primary))'));
  assert.equal(model.BUILTIN_DARK_PALETTES.length,4);
  for (const p of model.BUILTIN_DARK_PALETTES) {
    const applied=model.applyDarkPalette({lightBackground:'#faf9f5'},p.id);
    assert.equal(model.darkPaletteId(applied),p.id);
    assert.equal(applied.lightBackground,'#faf9f5');
  }
});

test('eight built-in light palettes apply exact colors and reset only light colors', () => {
  assert.equal(model.BUILTIN_PALETTES?.length, 8);
  const expected = [
    ['mist-pine','雾松','#faf9f5','#303d35','#617065','#426b50','#edf1e8','#dce2d8',['#96536a','#806339','#426b50','#376f72','#4f648d','#745d85']],
    ['moon-blue','月白','#f4f7fb','#2c3848','#5b6c82','#3d6491','#e7edf5','#d8e0eb',['#3b557c','#4f6686','#386d7c','#52658e','#676287','#5b6c82']],
    ['moss-field','苔原','#f3f6ef','#303e32','#5c6e5b','#53713d','#e5ecdc','#d8e0d0',['#516638','#6d663c','#42704e','#3e7069','#586c52','#726048']],
    ['old-paper','旧纸','#f7f0e4','#443a30','#786450','#875b37','#eee2d0','#ded0bc',['#85553c','#816332','#6b6a40','#4d6d63','#66637c','#865c62']],
    ['rose-ash','玫瑰灰','#faf3f3','#47383d','#7b616a','#915167','#f2e4e8','#e7d6dd',['#915167','#865b58','#766344','#586f64','#656780','#7a5c7d']],
    ['iris-mist','鸢尾','#f6f3fa','#3d374b','#706481','#72558f','#ebe4f2','#ded6e7',['#72558f','#875c79','#626393','#446f78','#626e53','#7e654c']],
    ['rain-jade','雨后青','#f0f7f6','#2d4140','#587473','#2b7270','#dfeeeb','#cfe2df',['#2b7270','#3a6c84','#4c7060','#5b687f','#776078','#7c644a']],
    ['graphite-white','石墨白','#f6f6f4','#303233','#676c6d','#4f5c65','#e9ebe9','#daddda',['#39454b','#4f5c65','#4d625b','#5c6267','#66616c','#6c6258']]
  ];
  const original = model.normalizeSettings({darkBackground:'#123456',darkHeading1:'#654321',contentWidth:1100,headingSize2:2.1,headingRail:false});
  assert.equal(model.colorPaletteId(original), 'default');
  for(const [id,name,bg,text,muted,accent,soft,line,headings] of expected){
    assert.equal(model.BUILTIN_PALETTES.find(p=>p.id===id).name,name);
    const next=model.applyColorPalette(original,id);
    assert.deepEqual(['Background','Text','Muted','Accent','Surface','Border'].map(k=>next['light'+k]),[bg,text,muted,accent,soft,line]);
    assert.deepEqual(headings.map((_,i)=>next['lightHeading'+(i+1)]),headings);
    for(const field of model.fields.filter(f=>!(f.type==='color'&&f.mode==='light')))assert.equal(next[field.key],original[field.key]);
    assert.equal(model.colorPaletteId(next),id);
    assert.equal(model.colorPaletteId({...next,lightHeading6:'#000000'}),'custom');
    assert.equal(model.colorPaletteId({...next,lightBorder:null}),'custom');
    assert.deepEqual(model.resetColorPalette(next),model.applyColorPalette(original,'graphite-white'));
    assert.deepEqual(model.normalizePresets([{id:'old',name:'old',settings:next}])[0].settings,next);
  }
  assert.throws(()=>model.applyColorPalette(original,'not-a-palette'));
  assert.equal(model.normalizeSettings({}).lightSurface,null);
  assert.equal(model.normalizeSettings({}).lightBorder,null);
  assert.equal(JSON.stringify(model.BUILTIN_PALETTES).includes('D:'),false);
});

test('prose element switches render on typography tab, toggle body flags, and switchColorScheme invokes Obsidian theme commands', async () => {
  const {p,tab,dom,q,all,tick}=uiFixture();
  tab.display();
  tab.showPage('typography');
  const proseGroup=q('[data-settings-group="prose"]');
  assert.ok(proseGroup);
  const keys=['proseCodeBlock','proseInlineCode','proseCallout','proseCheckbox','proseHr'];
  for(const key of keys){
    const row=proseGroup.querySelector(`[data-setting-key="${key}"]`);
    assert.ok(row,`missing prose switch: ${key}`);
    const input=row.querySelector('input[type="checkbox"]');
    assert.equal(input.checked,true);
  }
  const calloutToggle=proseGroup.querySelector('[data-setting-key="proseCallout"] input[type="checkbox"]');
  calloutToggle.checked=false;
  calloutToggle.dispatchEvent(new dom.window.Event('change'));
  await tick();
  assert.equal(p.settings.proseCallout,false);
  proseGroup.querySelector('button').click();
  await tick();
  assert.equal(p.settings.proseCallout,true);

  const dom2=new JSDOM('<body class="theme-light tp-toolbar-enabled"></body>');
  const calls=[];
  const ctx={module:{exports:{}},ThemeSettingsModel:model,ToolbarModel:require('../src/toolbar-model.js'),createPersonalSettings:()=>class{},require:()=>({Plugin:class{}}),document:dom2.window.document,window:dom2.window,cancelAnimationFrame(){}};
  require('./helpers/load-plugin.cjs')(ctx);
  const real=new ctx.module.exports();
  Object.assign(real,{settings:{...model.DEFAULTS,proseCallout:false},stopped:false,app:{workspace:{trigger(){}},commands:{executeCommandById(id){calls.push(id);if(id==='theme:use-dark')dom2.window.document.body.classList.replace('theme-light','theme-dark');if(id==='theme:use-light')dom2.window.document.body.classList.replace('theme-dark','theme-light');return true;}}}});
  real.applyThemeOverrides();
  assert.equal(dom2.window.document.body.classList.contains('nf-proseCallout'),true);
  assert.equal(dom2.window.document.body.classList.contains('nf-proseCodeBlock'),false);
  assert.equal(real.switchColorScheme('light'),false);
  assert.equal(real.switchColorScheme('dark'),true);
  assert.equal(real.switchColorScheme('dark'),false);
  assert.equal(real.switchColorScheme('light'),true);
  assert.deepEqual(calls,['theme:use-dark','theme:use-light']);
  dom2.window.close();
  dom.window.close();
});
