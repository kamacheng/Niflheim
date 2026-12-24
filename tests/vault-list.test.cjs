const test=require('node:test'),assert=require('node:assert/strict');
function fixture(){
 const calls=[];
 const c={module:{exports:{}},ThemeSettingsModel:require('../src/settings-model.js'),ToolbarModel:require('../src/toolbar-model.js'),createPersonalSettings:()=>class{},require:()=>({Plugin:class{},PluginSettingTab:class{},Notice:class{}})};require('./helpers/load-plugin.cjs')(c);
 const p=new c.module.exports();p.app={customCss:{theme:'Niflheim'}};p.vaultButton={isConnected:true};p.command=id=>calls.push(['command',id]);return {p,calls};
}
test('vault button opens native Obsidian vault switcher without Electron IPC',()=>{const {p,calls}=fixture();p.openVault();assert.deepEqual(calls,[['command','app:open-vault']]);});
test('vault button ignores stopped plugin and detached anchors',()=>{const {p,calls}=fixture();p.stopped=true;p.openVault();assert.equal(calls.length,0);p.stopped=false;p.vaultButton={isConnected:false};p.openVault();assert.equal(calls.length,0);p.vaultButton={isConnected:true};p.app.customCss.theme='';p.openVault();assert.deepEqual(calls,[['command','app:open-vault']]);});
