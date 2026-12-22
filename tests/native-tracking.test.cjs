const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,model}=require('./helpers/tracking-fixture.cjs');

test('single-view tracking descriptions explain behavior without view-selection jargon',()=>{
  const f=fixture();f.native('file-explorer',true);f.native('outline',true);f.tab.display();
  assert.match(f.row('自动定位当前文件').descEl.textContent,/切换文档/);
  assert.match(f.row('跟随当前章节').descEl.textContent,/光标/);
  for(const label of ['自动定位当前文件','跟随当前章节'])assert.doesNotMatch(f.row(label).descEl.textContent,/1\/1|首个可用|仅控制/);
});

test('stale native view/button callbacks fail closed before layout refresh',()=>{
  for(const change of ['remove-leaf','replace-view','replace-button','disconnect-button','disconnect-view','missing-field','stop']){
    const f=fixture(),file=f.native('file-explorer',true);f.tab.display();const row=f.row('自动定位当前文件');
    if(change==='remove-leaf')f.leaves.length=0;
    if(change==='replace-view')file.leaf.view=f.native('file-explorer',false).view;
    if(change==='replace-button')file.view.autoRevealButtonEl=file.view.containerEl.appendChild(f.document.createElement('div'));
    if(change==='disconnect-button')file.button.disconnect();
    if(change==='disconnect-view')file.view.containerEl.disconnect();
    if(change==='missing-field')delete file.view.autoRevealFile;
    if(change==='stop')f.p.stopped=true;
    row.toggle.setValue(false);assert.equal(file.clicks,0,change);assert.equal(f.p.saves,0);
  }
});

test('a pending external native change is never reversed by a stale settings click',()=>{
  const f=fixture(),file=f.native('file-explorer',true);f.tab.display();const row=f.row('自动定位当前文件');
  file.button.click();assert.equal(row.toggle.value,true,'observer has not delivered yet');
  row.toggle.setValue(false);assert.equal(file.clicks,1);assert.equal(file.view.autoRevealFile,false);
  assert.equal(row.toggle.value,false);f.flush();assert.equal(file.clicks,1);
});

test('native state stays outside theme reset and presets while ordinary fields still save',async()=>{
  const f=fixture(),file=f.native('file-explorer',true),outline=f.native('outline',false);f.tab.display();
  const field=model.fields.find(field=>field.type==='boolean');const row=f.row(field.label);
  row.toggle.setValue(!f.p.settings[field.key]);await new Promise(setImmediate);
  assert.equal(f.p.saves,1);assert.equal(f.p.settings[field.key],!field.defaultValue);
  await f.p.savePreset('fixture');await f.p.resetGroup('files');await f.p.resetGroup('outline');
  await f.p.resetAll();await f.p.applyPreset(f.p.presets[0].id);f.tab.refreshAll();
  assert.equal(file.view.autoRevealFile,true);assert.equal(outline.view.followCursor,false);
  assert.equal(file.clicks,0);assert.equal(outline.clicks,0);
  for(const object of [f.p.settings,f.p.presets[0].settings,f.p.settingsData(f.p.settings,f.p.presets)]){
    for(const key of ['autoReveal','autoRevealFile','followCursor'])assert.equal(Object.hasOwn(object,key),false);
  }
  assert.equal(f.row('自动定位当前文件').toggle.value,true);assert.equal(f.row('跟随当前章节').toggle.value,false);
});

test('detached settings callbacks cannot operate a still-live native view',()=>{
  const f=fixture(),file=f.native('file-explorer',true);f.tab.display();
  const row=f.row('自动定位当前文件');f.tab.containerEl.disconnect();
  row.toggle.setValue(false);assert.equal(file.clicks,0);
  f.p.app.workspace.trigger('layout-change');
  assert.equal(f.events.size,0);assert.ok(f.settingsDocument.observers.every(o=>o.dead));
  assert.equal(row.toggle.disabled,true);
});

test('multiple native leaves prefer the active same-type leaf without pretending to be global',()=>{
  const f=fixture(),first=f.native('outline',false),second=f.native('outline',true);
  f.p.app.workspace.activeLeaf=second.leaf;f.tab.display();const row=f.row('跟随当前章节');
  assert.equal(row.toggle.value,true);assert.match(row.descEl.textContent,/仅控制.*视图/);
  row.toggle.setValue(false);assert.equal(second.clicks,1);assert.equal(first.clicks,0);
  f.p.app.workspace.activeLeaf=first.leaf;f.p.app.workspace.trigger('active-leaf-change');
  first.view.followCursor=true;f.tab.showPage('navigation');assert.equal(row.toggle.value,true);
  row.toggle.setValue(false);assert.equal(first.clicks,1);assert.equal(second.clicks,1);
  f.p.app.workspace.activeLeaf={view:{getViewType:()=> 'git-view'}};
  first.view.followCursor=true;f.p.app.workspace.trigger('active-leaf-change');assert.equal(row.toggle.value,true);
  row.toggle.setValue(false);assert.equal(first.clicks,2);assert.equal(second.clicks,1);
});

test('display, hide and plugin unload release subscriptions and invalidate old UI callbacks',()=>{
  const f=fixture(),file=f.native('file-explorer',true);f.native('outline',false);f.tab.display();
  const old=f.row('自动定位当前文件').toggle,oldObservers=[...f.settingsDocument.observers],oldEvents=[...f.events];
  f.tab.display();
  assert.ok(oldObservers.every(o=>o.dead),'display must dispose previous observers');
  assert.ok(oldEvents.every(e=>!f.events.has(e)));old.changed(false);assert.equal(file.clicks,0);
  assert.equal(f.settingsDocument.observers.filter(o=>!o.dead).length,2);
  const current=f.row('自动定位当前文件').toggle;f.tab.hide();f.tab.hide();
  assert.equal(f.events.size,0);assert.ok(f.settingsDocument.observers.every(o=>o.dead));
  current.changed(false);for(const observer of oldObservers)observer.fn([]);for(const ref of oldEvents)ref.fn();
  assert.equal(file.clicks,0);assert.equal(f.events.size,0);
  f.tab.display();const unloading=f.row('自动定位当前文件').toggle;
  f.p.teardown=()=>{};f.p.onunload();
  assert.equal(f.events.size,0);assert.ok(f.settingsDocument.observers.every(o=>o.dead));
  unloading.changed(false);assert.equal(file.clicks,0);assert.equal(unloading.disabled,true);
});

test('native rows recover on layout and mirror external button changes in the settings window',()=>{
  const f=fixture();f.tab.display();
  for(const label of ['自动定位当前文件','跟随当前章节']){
    assert.equal(f.row(label).toggle.disabled,true);
    assert.match(f.row(label).descEl.textContent,/打开.*面板/);
  }
  const file=f.native('file-explorer',true),outline=f.native('outline',false);
  f.p.app.workspace.trigger('layout-change');
  assert.equal(f.row('自动定位当前文件').toggle.disabled,false);
  assert.equal(f.row('自动定位当前文件').toggle.value,true);
  assert.equal(f.row('跟随当前章节').toggle.value,false);
  outline.button.click();file.button.click();f.flush();
  assert.equal(f.row('跟随当前章节').toggle.value,true);
  assert.equal(f.row('自动定位当前文件').toggle.value,false);
  assert.equal(file.clicks,1);assert.equal(outline.clicks,1);
  const observers=f.settingsDocument.observers.filter(o=>!o.dead);
  assert.equal(observers.length,2,'observers belong to container ownerDocument window');
  for(const observer of observers)for(const {el,options} of observer.targets){
    assert.ok([file.button,outline.button].includes(el));assert.equal(options.subtree,undefined);
    assert.equal(options.childList,undefined);assert.equal(options.attributes,true);
  }
  f.leaves.splice(f.leaves.indexOf(file.leaf),1);f.p.app.workspace.trigger('layout-change');
  assert.equal(f.row('自动定位当前文件').toggle.disabled,true);
  const replacement=f.native('file-explorer',true);f.p.app.workspace.trigger('layout-change');
  assert.equal(f.row('自动定位当前文件').toggle.value,true);
  replacement.button.click();f.flush();assert.equal(f.row('自动定位当前文件').toggle.value,false);
  assert.equal(f.p.saves,0);
});

test('navigation native toggles preserve initial states and use native clicks, not plugin data',()=>{
  for(const initial of [true,false]){
    const f=fixture(),file=f.native('file-explorer',initial),outline=f.native('outline',initial);
    f.p.app.workspace.activeLeaf={view:{getViewType:()=> 'git-view'}};
    f.tab.display();f.tab.showPage('navigation');
    for(const [native,label,group] of [[file,'自动定位当前文件','files'],[outline,'跟随当前章节','outline']]){
      const row=f.row(label);assert.ok(row,`missing native setting ${label}`);
      assert.equal(row.settingEl.parentElement.dataset.settingsGroup,group);
      assert.equal(row.toggle.value,initial);assert.equal(row.toggle.disabled,false);assert.equal(native.clicks,0);
      row.toggle.setValue(!initial);assert.equal(native.view[native.field],!initial);assert.equal(native.clicks,1);
      row.toggle.setValue(!initial);assert.equal(native.clicks,1,'same requested value is a no-op');
      row.toggle.setValue(initial);assert.equal(native.view[native.field],initial);assert.equal(native.clicks,2);
    }
    f.tab.refreshAll();f.tab.showPage('colors');f.tab.showPage('navigation');
    assert.equal(file.clicks,2);assert.equal(outline.clicks,2);assert.equal(f.p.saves,0);
    assert.deepEqual(Object.keys(f.p.settings).sort(),Object.keys(model.DEFAULTS).sort());
  }
});
