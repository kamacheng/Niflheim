'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {bundle,discover,deploy,root,commitChanges} = require('../scripts/deploy.cjs');
const {id,theme,plugin,capture,read,stringify,vaultKey,writeAtomic} = require('../scripts/config.cjs');
const recent = require('../plugins/niflheim-companion/src/recent-documents.js');
function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'nf-check-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const home=path.join(tmp,'local');
  const json=(f,obj)=>writeAtomic(f,stringify(obj));
  const registry=path.join(tmp,'obsidian.json');
  function make(name) {
    const v=path.join(tmp,name), config=path.join(v,'.obsidian');
    const file=n=>path.join(config,n);
    const data=file(plugin+'/data.json'), appearance=file('appearance.json');
    json(file('community-plugins.json'),['keep']);
    json(file('workspace.json'),{active:'private-tab'});
    json(appearance,{cssTheme:'Other',baseFontSize:15,enabledCssSnippets:['keep']});
    return {v,file,data,appearance,history:path.join(home,'history',vaultKey(v)+'.json')};
  }
  return {home,registry,make,json,tmp};
}

test('combined install keeps workspaces and unrelated settings intact, then becomes a no-op',t=>{
  const {make,home}=fixture(t), a=make('库 A');
  const release=bundle();
  const apply=()=>deploy([a.v],{home,install:true,usePreset:true});
  apply();
  assert.deepEqual(capture(a.v),release.preset);
  assert.deepEqual(read(a.file('community-plugins.json')),['keep',id]);
  assert.deepEqual(read(a.appearance).enabledCssSnippets,['keep']);
  assert.deepEqual(read(a.file('workspace.json')),{active:'private-tab'});
  assert.equal(read(a.file(theme+'/manifest.json')).version,release.version);
  assert.equal(read(a.file(plugin+'/manifest.json')).version,release.version);
  assert.equal(apply()[0].changes.length,0);
});
test('migration backs up original data and keeps histories separate on the same device',t=>{
  const {make,json,home}=fixture(t), a=make('alpha'), b=make('beta');
  const record=name=>({recentDocuments:[name],recentDocumentTimes:{[name]:123}});
  json(a.data,{...record('alpha.md'),unknownLocalSetting:'keep'});
  json(b.data,record('beta.md'));
  const targets=[a.v,b.v];
  const opts={home,install:true,usePreset:true};
  deploy(targets,{...opts,dry:true});assert.equal(fs.existsSync(home),false);
  deploy(targets,opts);
  const backup=fs.readdirSync(path.join(home,'backups'))[0];
  for(const v of [a,b]){
    const name=path.basename(v.v)+'.md';
    assert.equal(path.basename(recent.historyPath(v.v)),path.basename(v.history));
    assert.deepEqual(read(v.history),record(name));
    assert.equal(read(v.data).recentDocuments,undefined);
    assert.equal(read(v.data).recentDocumentTimes,undefined);
    assert.ok(!stringify(capture(v.v)).includes(name));
    assert.equal(read(path.join(home,'backups',backup,vaultKey(v.v),'config',plugin,'data.json')).recentDocuments[0],name);
  }
  assert.equal(read(a.data).unknownLocalSetting,'keep');
  assert.ok(!stringify(capture(a.v)).includes('unknownLocalSetting'));
  json(a.data,{...read(a.data),...record('other-device.md')});
  deploy(targets,{home});
  assert.deepEqual(read(a.history),record('alpha.md'));
});
test('only registered/remembered and still-enabled pairs are discovered; locally changed preferences win',t=>{
  const {make,json,home,registry}=fixture(t),a=make('enabled'),b=make('other');
  json(registry,{vaults:{a:{path:a.v},b:{path:b.v}}});
  deploy([a.v],{home,install:true,usePreset:true});
  assert.deepEqual(discover(home,registry),[a.v]);
  const unpinned=read(a.data);
  delete unpinned.toolbarPrefs;
  json(a.data,unpinned);
  deploy([a.v],{home});
  assert.equal(read(a.data).toolbarPrefs,undefined);
  json(a.data,{...read(a.data),tabWidth:271});
  const [plan]=deploy([a.v],{home});
  assert.ok(plan.kept.includes('tabWidth'));assert.equal(read(a.data).tabWidth,271);
  deploy([a.v],{home,usePreset:true});
  assert.equal(read(a.data).tabWidth,bundle().preset.companion.tabWidth);
  json(a.file('community-plugins.json'),['keep']);assert.deepEqual(discover(home,registry),[]);
  assert.throws(()=>deploy([a.v],{home}));
  assert.deepEqual(read(b.appearance).cssTheme,'Other');
});
test('remote changes apply to unmodified preferences, while local edits and history stay local',t=>{
  const {tmp,make,home,json}=fixture(t),a=make('alpha');
  deploy([a.v],{home,install:true,usePreset:true});
  const dir=path.join(tmp,'release');
  fs.cpSync(path.join(root,'dist'),path.join(dir,'dist'),{recursive:true});
  fs.copyFileSync(path.join(root,'VERSION'),path.join(dir,'VERSION'));
  const fixturePreset=bundle().preset;
  fixturePreset.companion.tabWidth=278; fixturePreset.appearance.baseFontSize=21;
  json(path.join(dir,'presets','default.json'),fixturePreset);
  json(a.appearance,{...read(a.appearance),baseFontSize:17});
  deploy([a.v],{home,dir});
  assert.equal(read(a.appearance).baseFontSize,17);
  assert.equal(read(a.data).tabWidth,278);
  fs.appendFileSync(path.join(dir,'dist',plugin,'main.js'),'bad');
  assert.throws(()=>deploy([a.v],{home,dir}),/校验失败/);
});
test('mixed plans abort before writes if one vault has invalid data',t=>{
  const {make,home}=fixture(t),a=make('good'),b=make('bad');
  writeAtomic(b.data,'{');
  assert.throws(()=>deploy([a.v,b.v],{home,install:true}));
  assert.equal(fs.existsSync(a.data),false);
  assert.equal(fs.existsSync(home),false);
});
test('failure during deployment restores earlier writes, never overwrites a concurrent edit',t=>{
  const {tmp,home}=fixture(t);
  const changes=['first','second'].map(n=>({dest:path.join(tmp,n),sub:n,before:null,bytes:Buffer.from('new')}));
  assert.throws(()=>commitChanges(changes,home,(target,bytes)=>{
    writeAtomic(target,bytes); writeAtomic(changes[1].dest,'edited');
  }),/并发/);
  assert.equal(fs.existsSync(changes[0].dest),false);
  assert.equal(fs.readFileSync(changes[1].dest,'utf8'),'edited');
});
