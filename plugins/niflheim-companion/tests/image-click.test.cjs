const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const deps = process.env.NIFLHEIM_TEST_DEPS || path.resolve(__dirname, '../../../node_modules');
const {JSDOM} = require(path.join(deps, 'jsdom'));

function fixture() {
  const {window} = new JSDOM('<div class="markdown-source-view is-live-preview"><div class="cm-content"></div></div>');
  const document = window.document, calls = [];
  const context = {window, document, module:{exports:{}}, require:()=>({Plugin:class{}, PluginSettingTab:class{}})};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../main.js'),'utf8'), context);
  const plugin = new context.module.exports();
  const leaf = {containerEl:document.body};
  plugin.app = {workspace:{getLeavesOfType:()=>[leaf]}};
  const content = document.querySelector('.cm-content');
  for (let i=0; i<2; i++) {
    const embed = document.createElement('div');
    embed.className = 'image-embed';
    embed.innerHTML = '<div class="image-wrapper"><img><div class="image-resize-corner"></div></div><div class="embed-actions"><div class="embed-action"></div><div class="embed-action edit-block-button"></div></div>';
    content.append(embed);
    for (const [selector,name] of [['img','native'],['.image-resize-corner','resize'],['.embed-action','zoom'],['.edit-block-button','edit']]) {
      embed.querySelector(selector).addEventListener('click',()=>calls.push(name+i));
    }
  }
  plugin.syncImageEditors();
  return {window, plugin, calls, embed:content.lastElementChild, img:content.lastElementChild.querySelector('img')};
}

test('Live Preview routes only the clicked image to its own native editor',()=>{
  const {plugin, calls, embed, img} = fixture();
  plugin.syncImageEditors();
  img.click();
  embed.classList.add('is-selected');
  img.click();
  embed.querySelector('.embed-action').click();
  embed.querySelector('.edit-block-button').click();
  embed.querySelector('.image-resize-corner').click();
  assert.deepEqual(calls,['edit1','edit1','zoom1','edit1','resize1']);
});

test('Modifiers, reading, missing controls and detached leaves retain native behavior',()=>{
  const {window, plugin, calls, embed, img} = fixture();
  for(const opts of [{ctrlKey:true},{shiftKey:true},{metaKey:true},{altKey:true},{button:1}])
    img.dispatchEvent(new window.MouseEvent('click',{bubbles:true,...opts}));
  const view = img.closest('.markdown-source-view');
  view.className = 'markdown-reading-view'; img.click();
  view.className = 'markdown-source-view is-live-preview';
  const edit = embed.querySelector('.edit-block-button');
  edit.remove(); img.click(); embed.querySelector('.embed-actions').append(edit);
  plugin.app.workspace.getLeavesOfType=()=>[]; plugin.syncImageEditors(); img.click();
  assert.deepEqual(calls,Array(8).fill('native1'));
});
