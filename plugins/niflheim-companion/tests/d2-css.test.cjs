const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const css=fs.readFileSync(path.join(__dirname,'../../../themes/Niflheim/personal.css'),'utf8');
// Source contracts only: layout/zoom rendering is explicitly delegated to live acceptance.
function rule(selector){return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].trim()===selector).map(m=>m[2]).join('\n');}
test('D2 sidebar chrome stays in a 36px single row with protected local actions',()=>{
  const header=rule('body.tp-toolbar-enabled .tp-pane-header');assert.match(header,/min-height:\s*36px/);assert.match(header,/flex-wrap:\s*nowrap/);assert.match(header,/overflow-x:\s*auto/);
  assert.match(rule('body.tp-toolbar-enabled .tp-panel-tools'),/flex:\s*0 0 auto/);
  assert.match(rule('body.tp-toolbar-enabled .tp-pane-picker .tp-pane-label'),/display:\s*block/);
  assert.match(rule('body.tp-toolbar-enabled .tp-pane-picker .tp-pane-label'),/text-overflow:\s*ellipsis/);
});
test('D2 vault can shrink and narrow viewport retains direct global controls',()=>{
  assert.match(rule('body.tp-toolbar-enabled .tp-vault-button'),/min-width:\s*0/);
  assert.match(css,/@media\s*\(max-width:\s*600px\)/);
  assert.match(css,/grid-template-columns:\s*minmax\(52px,\s*min\(22vw,\s*110px\)\)\s*minmax\(0,\s*1fr\)\s*210px/);
  assert.doesNotMatch(css,/\.tp-global-right[^{}]*\{[^{}]*display:\s*none/);
});
