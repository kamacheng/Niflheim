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

test('dual signature theme cards and live preview sit at the top of the default colors page',()=>{
  const {p,tab,dom,q}=uiFixture();tab.display();
  assert.equal(tab.activePage,'colors');
  const section=q('.tp-palette-section'),preview=q('.nf-settings-preview'),colors=tab.panels.get('colors');
  assert.equal(section.parentElement,colors);
  assert.equal(colors.firstElementChild,section);
  assert.equal(preview.parentElement,colors);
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
  await p.applyColorPalette('graphite-white');assert.equal(value(),'#f7f7f5');
  assert.equal(document.querySelector('style'),null);
  const selector='body.tp-toolbar-enabled.theme-light.nf-lightBackground';
  assert.equal(document.body.matches(selector),false);
  document.body.classList.replace('theme-dark','theme-light');
  assert.equal(document.body.matches(selector),true);
  p.app.customCss.theme='';
  await p.resetColorPalette();assert.equal(value(),'#f7f7f5');
  await p.resetSetting('lightBackground');
  assert.equal(value(),'');assert.equal(document.body.matches(selector),false);
  await p.resetAll();assert.equal(value(),'#f7f7f5');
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
  const first=p.applyColorPalette('graphite-white');await new Promise(setImmediate);
  const queued=p.applyDarkPalette('night-slate');const rejected=assert.rejects(queued,/重新/);
  p.stopped=true;release();await first;await rejected;
  assert.equal(writes.length,1);assert.equal(model.colorPaletteId(writes[0]),'graphite-white');
});

test('signature theme card CSS is compact, scoped, and visibly selected',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../styles.css'),'utf8');
  assert.match(css,/\.tp-settings-center \.tp-palette-grid\.tp-signature-grid\s*\{[^}]*repeat\(2/s);
  assert.match(css,/\.tp-palette-card\[aria-pressed="true"\]/);
  assert.match(css,/\.tp-palette-swatch\s*\{/);
});

test('stopped and hidden color reset controls cannot change settings',async()=>{
  const {p,tab,dom,q,tick}=uiFixture();tab.display();tab.showPage('colors');
  p.settings.lightBackground='#faf3f3';tab.refreshAll();
  const before=plain(p.settings);p.stopped=true;
  q('[data-setting-key="lightHeading1"] button').click();
  q('[data-settings-group="colors"] button').click();await tick();
  assert.deepEqual(plain(p.settings),before);
  p.stopped=false;tab.hide();q('[data-palette-id="graphite-white"]').click();await tick();assert.deepEqual(plain(p.settings),before);
  dom.window.close();
});

test('dual signature theme cards apply, switch modes, synchronize fields, and restore defaults without writes at opening',async()=>{
  const {p,tab,dom,document,q,all,change,tick}=uiFixture();
  tab.display();tab.showPage('colors');
  assert.equal(all('button[data-palette-id][data-palette-mode="light"]').length,1);
  assert.equal(all('button[data-palette-id][data-palette-mode="dark"]').length,1);
  assert.equal(p.saves,0);
  assert.ok(q('.tp-settings-nav').compareDocumentPosition(q('.tp-palette-grid')) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(all('[data-palette-id][aria-pressed="true"]').length,0);
  assert.match(q('.tp-palette-status').textContent,/基础配色/);
  assert.equal(all('.tp-palette-swatch').length,8);
  const lightCard=q('[data-palette-id="graphite-white"]');lightCard.click();
  assert.equal(model.colorPaletteId(p.settings),'graphite-white');
  assert.equal(lightCard.getAttribute('aria-pressed'),'true');
  assert.match(lightCard.textContent,/✓/);
  for(const field of model.fields.filter(f=>f.mode==='light'))assert.equal(q(`[data-setting-key="${field.key}"] .tp-settings-hex`).value,p.settings[field.key]);
  await tick();assert.equal(p.saves,1);
  // Dark signature card updates dark fields, switches Obsidian to dark, and preserves light fields.
  const executed=[];
  p.app.commands={executeCommandById(id){executed.push(id);if(id==='theme:use-dark')document.body.classList.replace('theme-light','theme-dark');if(id==='theme:use-light')document.body.classList.replace('theme-dark','theme-light');return true;}};
  p.switchColorScheme=mode=>{const current=document.body.classList.contains('theme-dark')?'dark':'light';if(current===mode)return false;return p.app.commands.executeCommandById(mode==='dark'?'theme:use-dark':'theme:use-light');};
  const darkCard=q('[data-palette-id="night-slate"]');darkCard.click();
  assert.equal(model.darkPaletteId(p.settings),'night-slate');
  assert.equal(model.colorPaletteId(p.settings),'graphite-white');
  assert.equal(darkCard.getAttribute('aria-pressed'),'true');
  assert.deepEqual(executed,['theme:use-dark']);
  await tick();
  // Customizing dark text marks custom and enables dark reset button without hijacking theme.
  change(q('[data-setting-key="darkText"] .tp-settings-hex'),'#eeeeee');await tick();
  assert.match(q('.tp-palette-status').textContent,/自定义/);
  assert.equal(q('[data-palette-reset]').disabled,false);
  q('[data-palette-reset]').click();await tick();
  assert.equal(model.darkPaletteId(p.settings),'night-slate');
  assert.deepEqual(executed,['theme:use-dark']);
  lightCard.click();await tick();
  assert.deepEqual(executed,['theme:use-dark','theme:use-light']);
  change(q('[data-setting-key="lightHeading2"] .tp-settings-hex'),'#123456');await tick();
  assert.match(q('.tp-palette-status').textContent,/自定义/);assert.equal(lightCard.getAttribute('aria-pressed'),'false');
  lightCard.click();await tick();
  q('[data-setting-key="lightText"] button').click();await tick();
  assert.match(q('.tp-palette-status').textContent,/自定义/);
  lightCard.click();await tick();
  q('[data-settings-group="headings"] button').click();await tick();
  assert.equal(model.colorPaletteId(p.settings),'graphite-white');
  await p.savePreset('custom');
  p.presets.push({id:'builtin',name:'内置存档',settings:model.applyColorPalette({},'graphite-white')});tab.refreshAll();
  change(q('.tp-settings-preset-select'),'builtin');
  all('button').find(b=>b.textContent==='应用方案').click();await tick();
  assert.equal(q('[data-palette-id="graphite-white"]').getAttribute('aria-pressed'),'true');
  p.settings.lightBackground='#faf3f3';p.settings.darkAccent='#ffffff';p.settings.lineHeight=2;tab.refreshAll();
  q('[data-palette-reset]').click();await tick();
  assert.equal(model.colorPaletteId(p.settings),'graphite-white');
  assert.equal(p.settings.darkAccent,'#ffffff');assert.equal(p.settings.lineHeight,2);
  assert.match(q('.tp-palette-status').textContent,/石墨白/);
  assert.equal(q('[data-setting-key="lightHeading1"] .tp-settings-hex').value,'#26323a');
  const count=p.saves;tab.display();tab.showPage('colors');tab.refreshAll();assert.equal(p.saves,count);
  dom.window.close();
});

test('card persistence exposes retry and latest rapid click wins; stale controls cannot mutate',async()=>{
  const {p,tab,dom,q,tick,notices,change}=uiFixture();tab.display();tab.showPage('colors');
  const light=q('[data-palette-id="graphite-white"]'),dark=q('[data-palette-id="night-slate"]');
  assert.equal(light?.tagName,'BUTTON');
  let release;const writes=[];
  p.saveData=async d=>{if(!writes.length)await new Promise(r=>release=r);writes.push(plain(d));};
  light.click();await tick();dark.click();light.click();
  assert.equal(model.colorPaletteId(p.settings),'graphite-white');
  assert.equal(model.darkPaletteId(p.settings),'night-slate');
  release();await tick();await tick();
  assert.equal(writes.length,3);
  assert.equal(light.getAttribute('aria-pressed'),'true');
  p.saveData=async()=>{throw new Error('disk full');};dark.click();await tick();
  assert.match(q('.tp-palette-status').textContent,/保存失败/);assert.ok(notices.some(x=>x.includes('disk full')));
  p.saveData=async d=>writes.push(plain(d));dark.click();await tick();
  assert.doesNotMatch(q('.tp-palette-status').textContent,/失败/);assert.equal(model.darkPaletteId(writes.at(-1)),'night-slate');
  tab.display();tab.showPage('colors');const unchanged=plain(p.settings);light.click();await tick();assert.deepEqual(plain(p.settings),unchanged);
  p.stopped=true;q('[data-palette-id="graphite-white"]').click();q('[data-palette-reset]').click();
  change(q('[data-setting-key="lightText"] .tp-settings-hex'),'#112233');await tick();
  assert.deepEqual(plain(p.settings),unchanged);
  dom.window.close();
});

test('a later manual save clears palette failure without overwriting custom colors',async()=>{
  const {p,tab,dom,q,change,tick}=uiFixture();tab.display();tab.showPage('colors');
  p.saveData=async()=>{throw Error('disk full');};
  q('[data-palette-id="graphite-white"]').click();await tick();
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
  q('[data-palette-id="graphite-white"]').click();release();await tick();await tick();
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
  const a=p.applyColorPalette('graphite-white');
  await new Promise(setImmediate);
  const b=p.applyDarkPalette('night-slate'),c=p.resetColorPalette();
  assert.equal(model.colorPaletteId(p.settings),'graphite-white');
  release();await Promise.all([a,b,c]);
  assert.equal(writes.length,3);
  assert.deepEqual(writes.at(-1).savedPresets,presets);
  assert.deepEqual(writes.at(-1).toolbarPrefs,toolbar);
  assert.equal(p.settings.contentWidth,1080);
  await p.savePreset('配色方案');
  p.settings.lightText='#111111';
  await p.resetColorPalette();assert.equal(model.colorPaletteId(p.settings),'graphite-white');
  await p.applyPreset(p.presets.find(x=>x.name==='配色方案').id);
  assert.equal(model.colorPaletteId(p.settings),'graphite-white');
  p.saveData=async()=>{throw new Error('disk full');};
  await assert.rejects(p.applyColorPalette('graphite-white'),/disk full/);
  p.saveData=async data=>writes.push(plain(data));
  await p.applyColorPalette('graphite-white');assert.equal(model.colorPaletteId(writes.at(-1)),'graphite-white');
  const stable=plain(p.settings),count=writes.length;
  await assert.rejects(p.applyColorPalette('invalid'),/配色/);assert.deepEqual(plain(p.settings),stable);
  p.stopped=true;
  await assert.rejects(p.applyColorPalette('graphite-white'),/重新/);
  await assert.rejects(p.resetColorPalette(),/重新/);
  assert.deepEqual(plain(p.settings),stable);assert.equal(writes.length,count);
  assert.equal(before.contentWidth,1080);
});

test('light and dark palette CSS cover surfaces, code, quote, table, nav and headings while yielding snippet link vars',()=>{
  assert.equal(activeRules(model.DEFAULTS),'');
  const css=activeRules(model.applyColorPalette({},'graphite-white'));
  for(const [value,tokens] of [
    ['#f7f7f5',['background-primary','background-primary-alt','background-secondary','background-secondary-alt','titlebar-background','titlebar-background-focused','ribbon-background','table-background']],
    ['#2b2d2f',['text-normal','table-text-color','table-header-color']],
    ['#5e6266',['text-muted','tp-nav-text','tp-quote-text','blockquote-color']],
    ['color-mix(in srgb, #5e6266 76%, var(--background-primary))',['text-faint']],
    ['#455664',['text-accent','link-color','link-external-color','link-external-color-hover','tp-nav-current','tp-nav-hover','tp-quote-border','blockquote-border-color','nav-item-color-active','nav-item-color-hover','nav-item-color-selected']],
    ['#eeeeec',['tp-quote-bg','code-background','table-row-background-hover','nav-item-background-active','nav-item-background-hover']],
    ['#dfdfdc',['tp-nav-rail','background-modifier-border','background-modifier-border-hover','background-modifier-border-focus','table-border-color']]
  ])for(const token of tokens)assert.ok(css.includes('--'+token+': '+value),token);
  assert.doesNotMatch(css,/--(internal|external)-link:/);
  for(let i=1;i<=6;i++)assert.ok(css.includes('--tp-h'+i+': '));
  assert.match(css,/^body\.tp-toolbar-enabled\.theme-light\.nf-\w+ \{/);
  assert.doesNotMatch(css,/theme-dark|padding|margin|width|height|font-size|text-error|text-warning|color-red/);
  const partial=activeRules({lightText:'#123456'});
  assert.doesNotMatch(partial,/background|border/);
  const dark=activeRules(model.applyDarkPalette({},'night-slate'));
  assert.doesNotMatch(dark,/theme-light/);
  assert.ok(dark.includes('--background-primary: #1a1c1e'));
  assert.ok(dark.includes('--code-background: #222529'));
  assert.ok(dark.includes('--tp-nav-rail: #31363c'));
  assert.ok(dark.includes('--text-faint: color-mix(in srgb, #9299a0 76%, var(--background-primary))'));
  assert.equal(model.BUILTIN_DARK_PALETTES.length,1);
  const applied=model.applyDarkPalette({lightBackground:'#f7f7f5'},'night-slate');
  assert.equal(model.darkPaletteId(applied),'night-slate');
  assert.equal(applied.lightBackground,'#f7f7f5');
});

test('curated light and dark signature palettes apply exact tuned colors and isolate resets by mode', () => {
  assert.equal(model.BUILTIN_PALETTES?.length, 1);
  assert.equal(model.BUILTIN_DARK_PALETTES?.length, 1);
  const original = model.normalizeSettings({darkBackground:'#123456',darkHeading1:'#654321',contentWidth:1100,headingSize2:2.1,headingRail:false});
  assert.equal(model.colorPaletteId(original), 'default');
  const light = model.applyColorPalette(original, 'graphite-white');
  assert.deepEqual(['Background','Text','Muted','Accent','Surface','Border'].map(k=>light['light'+k]),['#f7f7f5','#2b2d2f','#5e6266','#455664','#eeeeec','#dfdfdc']);
  assert.deepEqual([1,2,3,4,5,6].map(i=>light['lightHeading'+i]),['#26323a','#3f515e','#445d55','#535a61','#605b69','#675d52']);
  for(const field of model.fields.filter(f=>!(f.type==='color'&&f.mode==='light')))assert.equal(light[field.key],original[field.key]);
  assert.equal(model.colorPaletteId(light),'graphite-white');
  assert.equal(model.colorPaletteId({...light,lightHeading6:'#000000'}),'custom');
  assert.equal(model.colorPaletteId({...light,lightBorder:null}),'custom');
  assert.deepEqual(model.resetColorPalette(light),model.applyColorPalette(original,'graphite-white'));
  const dark = model.applyDarkPalette(light, 'night-slate');
  assert.deepEqual(['Background','Text','Muted','Accent','Surface','Border'].map(k=>dark['dark'+k]),['#1a1c1e','#dadde0','#9299a0','#93aec2','#222529','#31363c']);
  assert.deepEqual([1,2,3,4,5,6].map(i=>dark['darkHeading'+i]),['#e6edf3','#a6bfd1','#94bda9','#9fb3c7','#b5aad0','#c2ae97']);
  assert.equal(model.colorPaletteId(dark),'graphite-white');
  assert.equal(model.darkPaletteId(dark),'night-slate');
  assert.throws(()=>model.applyColorPalette(original,'not-a-palette'));
  assert.equal(model.normalizeSettings({}).lightSurface,null);
  assert.equal(model.normalizeSettings({}).lightBorder,null);
  assert.equal(JSON.stringify(model.BUILTIN_PALETTES).includes('D:'),false);
});

test('prose element switches render on typography tab, toggle body flags, and switchColorScheme invokes Obsidian theme commands', async () => {
  const {p,tab,dom,q,tick}=uiFixture();
  tab.display();
  tab.showPage('typography');
  const proseGroup=q('[data-settings-group="prose"]');
  assert.ok(proseGroup);
  const keys=['proseCodeBlock','proseInlineCode','proseLinks','proseCallout','proseCheckbox','proseHr','proseMeta'];
  for(const key of keys){
    const row=proseGroup.querySelector(`[data-setting-key="${key}"]`);
    assert.ok(row,`missing prose switch: ${key}`);
    const input=row.querySelector('input[type="checkbox"]');
    assert.equal(input.checked,true);
  }
  assert.ok(q('[data-settings-group="headings"] [data-setting-key="headingH1Center"]'));
  assert.ok(tab.panels.get('typography').querySelector('.nf-settings-preview'));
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

test('both tuned signature palettes exceed WCAG AA/AAA contrast and dark H1 outshines body text', () => {
  const lum = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  for (const [list, pfx] of [[model.BUILTIN_PALETTES, 'light'], [model.BUILTIN_DARK_PALETTES, 'dark']]) {
    assert.equal(list.length, 1);
    const p = list[0], s = p.settings;
    const bg = s[pfx + 'Background'], surf = s[pfx + 'Surface'];
    assert.ok(ratio(bg, s[pfx + 'Text']) >= 12.0, `${p.id} bg/text`);
    assert.ok(ratio(bg, s[pfx + 'Muted']) >= 5.5, `${p.id} bg/muted`);
    assert.ok(ratio(surf, s[pfx + 'Muted']) >= 5.0, `${p.id} surface/muted`);
    assert.ok(ratio(bg, s[pfx + 'Accent']) >= 7.0, `${p.id} bg/accent AAA`);
    assert.ok(ratio(bg, s[pfx + 'Heading1']) >= 12.0, `${p.id} bg/h1`);
  }
  const dark = model.BUILTIN_DARK_PALETTES[0].settings;
  assert.ok(lum(dark.darkHeading1) > lum(dark.darkText), 'dark H1 should be brighter than dark body text');
});

test('settings tab syncs live dark/light mode on reopen and reset preserves opposite theme', async () => {
  const {p,tab,dom,document,q,tick}=uiFixture();
  const executed = [];
  p.switchColorScheme = mode => {
    executed.push(mode);
    document.body.classList.toggle('theme-dark', mode === 'dark');
    document.body.classList.toggle('theme-light', mode === 'light');
    return true;
  };
  tab.display();
  assert.equal(tab.previewMode, 'light');
  // Resetting light palette while in light mode must NOT trigger switchColorScheme.
  q('[data-palette-reset]').click();
  await tick();
  assert.deepEqual(executed, []);
  // Switching Obsidian externally to dark mode then re-rendering settings syncs preview/color mode.
  document.body.classList.replace('theme-light', 'theme-dark');
  tab.display();
  assert.equal(tab.previewMode, 'dark');
  assert.equal(tab.colorMode, 'dark');
  dom.window.close();
});

test('switchColorScheme supports Obsidian 1.10+ theme:toggle-light-dark and changeTheme/setTheme fallbacks', () => {
  const loadPlugin = body => {
    const ctx = {module: {exports: {}}, ThemeSettingsModel: model, ToolbarModel: require('../src/toolbar-model.js'), createPersonalSettings: () => class {}, require: () => ({Plugin: class {}}), document: body.ownerDocument, window: body.ownerDocument.defaultView, cancelAnimationFrame() {}};
    require('./helpers/load-plugin.cjs')(ctx);
    return new ctx.module.exports();
  };

  // 1. Obsidian 1.10+ (theme:use-dark / theme:use-light removed, replaced by theme:toggle-light-dark)
  const dom1 = new JSDOM('<body class="theme-light"></body>');
  const calls1 = [];
  const p1 = loadPlugin(dom1.window.document.body);
  Object.assign(p1, {
    stopped: false,
    app: {
      commands: {
        executeCommandById(id) {
          calls1.push(id);
          if (id === 'theme:toggle-light-dark') {
            const dark = dom1.window.document.body.classList.contains('theme-dark');
            dom1.window.document.body.classList.toggle('theme-dark', !dark);
            dom1.window.document.body.classList.toggle('theme-light', dark);
            return true;
          }
          return false;
        }
      }
    }
  });
  assert.equal(p1.switchColorScheme('dark'), true);
  assert.equal(dom1.window.document.body.classList.contains('theme-dark'), true);
  assert.equal(p1.switchColorScheme('light'), true);
  assert.equal(dom1.window.document.body.classList.contains('theme-light'), true);
  assert.deepEqual(calls1, ['theme:use-dark', 'theme:toggle-light-dark', 'theme:use-light', 'theme:toggle-light-dark']);
  dom1.window.close();

  // 2. Fallback to app.changeTheme('obsidian' | 'moonstone') when commands are absent
  const dom2 = new JSDOM('<body class="theme-light"></body>');
  const changed = [];
  const p2 = loadPlugin(dom2.window.document.body);
  Object.assign(p2, {
    stopped: false,
    app: {
      commands: {executeCommandById() { return false; }},
      changeTheme(theme) {
        changed.push(theme);
        dom2.window.document.body.classList.toggle('theme-dark', theme === 'obsidian');
        dom2.window.document.body.classList.toggle('theme-light', theme === 'moonstone');
      }
    }
  });
  assert.equal(p2.switchColorScheme('dark'), true);
  assert.equal(p2.switchColorScheme('light'), true);
  assert.deepEqual(changed, ['obsidian', 'moonstone']);
  dom2.window.close();

  // 3. Fallback to app.setTheme + vault.setConfig + workspace.trigger('css-change')
  const dom3 = new JSDOM('<body class="theme-light"></body>');
  const events = [];
  const p3 = loadPlugin(dom3.window.document.body);
  Object.assign(p3, {
    stopped: false,
    app: {
      setTheme(theme) {
        events.push(['setTheme', theme]);
        dom3.window.document.body.classList.toggle('theme-dark', theme === 'obsidian');
        dom3.window.document.body.classList.toggle('theme-light', theme === 'moonstone');
      },
      vault: {setConfig(k, v) { events.push(['setConfig', k, v]); }},
      workspace: {trigger(e) { events.push(['trigger', e]); }}
    }
  });
  assert.equal(p3.switchColorScheme('dark'), true);
  assert.deepEqual(events, [['setTheme', 'obsidian'], ['setConfig', 'theme', 'obsidian'], ['trigger', 'css-change']]);
  dom3.window.close();
});

test('CSS aligns view-header contentWidth, styles soft tags, borderless properties, three-line tables, and uses --font-monospace for inline code', () => {
  const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
  assert.match(css, /body\.tp-toolbar-enabled\.nf-contentWidth \.workspace-leaf-content\[data-type="markdown"\],/);
  assert.match(css, /--tag-background:\s*color-mix/);
  assert.match(css, /\.cm-hashtag-begin\s*\{[^}]*border-start-start-radius:\s*var\(--tag-radius\)/s);
  assert.match(css, /\.cm-inline-code:not\(\.cm-formatting\)\s*\{\s*font-family:\s*var\(--font-monospace\),\s*var\(--font-text\);/s);
  assert.match(css, /\.tp-focus-show-title\.nf-headingH1Center \.tp-focus-leaf \.inline-title\s*\{\s*text-align:\s*start;/s);
  assert.match(css, /\.cm-table-widget thead tr:last-child > th\s*\{[^}]*border-bottom:\s*1\.5px solid/s);
  assert.match(css, /\.cm-table-widget :is\(th, td\)\s*\{[^}]*border-left:\s*0;\s*border-right:\s*0;/s);
  assert.match(css, /\.metadata-container\s*\{[^}]*border-top:\s*1px solid/s);
  assert.match(css, /\.metadata-container\s*\{[^}]*--tag-border-width:\s*1px/s);
});

test('initialSettings seamlessly upgrades unmodified legacy 1.0.2 default palettes while preserving custom edits', () => {
  const legacy = {
    settingsVersion: 2,
    lightBackground: '#f6f6f4', lightText: '#303233', lightMuted: '#606566',
    lightAccent: '#4f5c65', lightSurface: '#e9ebe9', lightBorder: '#daddda',
    lightHeading1: '#39454b', lightHeading2: '#4f5c65', lightHeading3: '#4d625b',
    lightHeading4: '#5c6267', lightHeading5: '#66616c', lightHeading6: '#6c6258',
    darkBackground: '#1c1e20', darkText: '#d8dcdf', darkMuted: '#92999e',
    darkAccent: '#8da6b8', darkSurface: '#24282b', darkBorder: '#33393e',
    darkHeading1: '#cad6df', darkHeading2: '#9cb4c5', darkHeading3: '#8eb8a6',
    darkHeading4: '#9ab0c4', darkHeading5: '#b1a6c9', darkHeading6: '#bca892'
  };
  const upgraded = model.initialSettings(legacy);
  assert.equal(model.colorPaletteId(upgraded), 'graphite-white');
  assert.equal(model.darkPaletteId(upgraded), 'night-slate');
  assert.equal(upgraded.lightSurface, '#eeeeec');
  assert.equal(upgraded.darkHeading1, '#e6edf3');
  const customized = model.initialSettings({ ...legacy, lightText: '#111111' });
  assert.equal(customized.lightText, '#111111');
  assert.equal(customized.lightSurface, '#e9ebe9');
  assert.equal(model.darkPaletteId(customized), 'night-slate');
});
