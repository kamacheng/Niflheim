const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
function fixture(extra={}){
 const calls=[],menus=new WeakMap();
 class FakeMenu{
   constructor(){this.parent=null;this.hideCb=null;}
   setParentElement(el){this.parent=el;return this;}
   onHide(cb){this.hideCb=cb;return this;}
   static forEvent(evt){evt.preventDefault();let m=menus.get(evt);if(!m){m=new FakeMenu();menus.set(evt,m);}return m;}
 }
 const c={module:{exports:{}},ThemeSettingsModel:require('../src/settings-model.js'),ToolbarModel:require('../src/toolbar-model.js'),createPersonalSettings:()=>class{},require:()=>({Plugin:class{},PluginSettingTab:class{},Notice:class{},Menu:FakeMenu}),...extra};require('./helpers/load-plugin.cjs')(c);
 const p=new c.module.exports();p.app={customCss:{theme:'Niflheim'}};p.vaultButton={isConnected:true};p.command=id=>calls.push(['command',id]);return {p,calls,FakeMenu,menus};
}
test('vault button falls back to native Obsidian vault manager when native dropdown is absent',()=>{const {p,calls}=fixture();p.openVault();assert.deepEqual(calls,[['command','app:open-vault']]);});
test('vault button ignores stopped plugin and detached anchors',()=>{const {p,calls}=fixture();p.stopped=true;p.openVault();assert.equal(calls.length,0);p.stopped=false;p.vaultButton={isConnected:false};p.openVault();assert.equal(calls.length,0);p.vaultButton={isConnected:true};p.app.customCss.theme='';p.openVault();assert.deepEqual(calls,[['command','app:open-vault']]);});
test('vault button delegates to hidden native vault dropdown and re-anchors menu lifetime to topbar button',()=>{
 const {JSDOM}=require(path.join(process.env.NIFLHEIM_TEST_DEPS||path.resolve(__dirname,'../node_modules'),'jsdom'));
 const dom=new JSDOM('<div class="workspace-split mod-left-split"><div class="workspace-sidedock-vault-profile"><div class="workspace-drawer-vault-switcher"></div></div></div>');
 const {document,window}=dom.window;
 const {p,calls,FakeMenu}=fixture({document,window});
 const native=document.querySelector('.workspace-drawer-vault-switcher');
 const btn=document.createElement('button');
 btn.getBoundingClientRect=()=>({left:44,bottom:36});
 document.body.append(btn);
 p.vaultButton=btn;
 const received=[];
 let lastMenu=null;
 native.addEventListener('click',evt=>{received.push({type:'click',x:evt.clientX,y:evt.clientY});lastMenu=FakeMenu.forEvent(evt).setParentElement(native);});
 native.addEventListener('contextmenu',evt=>{received.push({type:'contextmenu',x:evt.clientX,y:evt.clientY});lastMenu=FakeMenu.forEvent(evt).setParentElement(native);});
 p.openVault();
 assert.equal(calls.length,0,'Native dropdown handled the click; must not pop full vault manager window');
 assert.deepEqual(received,[{type:'click',x:44,y:38}]);
 assert.equal(lastMenu.parent,btn,'Menu lifetime must be re-anchored to visible topbar vault button');
 assert.equal(btn.getAttribute('aria-expanded'),'true');
 lastMenu.hideCb();
 assert.equal(btn.getAttribute('aria-expanded'),'false');
 // Re-clicking while the menu is active must not re-dispatch a second popup.
 btn.classList.add('has-active-menu');
 p.openVault();
 assert.equal(received.length,1);
 btn.classList.remove('has-active-menu');
 // Right-click delegates native path/reveal context menu at pointer coordinates.
 p.openVaultContextMenu({clientX:88,clientY:24,preventDefault(){},stopPropagation(){}});
 assert.deepEqual(received[1],{type:'contextmenu',x:88,y:24});
 dom.window.close();
});
test('vault button falls back to app:open-vault if native switcher does not handle the delegated click',()=>{
 const {JSDOM}=require(path.join(process.env.NIFLHEIM_TEST_DEPS||path.resolve(__dirname,'../node_modules'),'jsdom'));
 const dom=new JSDOM('<div class="workspace-split mod-left-split"><div class="workspace-sidedock-vault-profile"><div class="workspace-drawer-vault-switcher"></div></div></div>');
 const {document,window}=dom.window;
 const {p,calls}=fixture({document,window});
 const btn=document.createElement('button');
 document.body.append(btn);
 p.vaultButton=btn;
 p.openVault();
 assert.deepEqual(calls,[['command','app:open-vault']]);
 dom.window.close();
});
