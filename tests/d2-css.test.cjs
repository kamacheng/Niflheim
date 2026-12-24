const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const css=fs.readFileSync(path.join(__dirname,'../styles/appearance.css'),'utf8');
// Source contracts only: layout/zoom rendering is explicitly delegated to live acceptance.
const cleanCss=css.replace(/\/\*[\s\S]*?\*\//g,'');
function rule(selector){return [...cleanCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].trim()===selector).map(m=>m[2]).join('\n');}
test('D2 sidebar chrome stays in a 36px single row with active tab indicator and tool divider',()=>{
  const header=rule('body.tp-toolbar-enabled .tp-pane-header');assert.match(header,/min-height:\s*36px/);assert.match(header,/flex-wrap:\s*nowrap/);assert.match(header,/overflow-x:\s*auto/);
  assert.match(rule('body.tp-toolbar-enabled .tp-panel-tools'),/flex:\s*0 0 auto/);
  assert.match(rule('body.tp-toolbar-enabled .tp-panel-tools:not(:empty)::before'),/width:\s*1px/);
  assert.match(rule('body.tp-toolbar-enabled .workspace-split:is(.mod-left-split,.mod-right-split) .tp-pane-header .workspace-tab-header.is-active::after'),/height:\s*2px/);
  assert.match(rule('body.tp-toolbar-enabled .workspace-split:is(.mod-left-split,.mod-right-split) .workspace-leaf-content:not(.tp-compact-navigation):not([data-type="niflheim-recent-documents"])'),/border-top:/);
  assert.doesNotMatch(css,/\.tp-pane-picker\b|\.tp-pane-native-tabs\b/);
});
test('Phase 1 polish removes click dotted ring, normalizes sup/sub, strengthens bold and quiets status bar',()=>{
  const navFocus=rule(':where(body.nf-active) .workspace-leaf-content:is([data-type="file-explorer"], [data-type="outline"]) .tree-item-self.has-focus');
  assert.match(navFocus,/outline:\s*none/);
  assert.doesNotMatch(navFocus,/dotted/);
  assert.match(rule(':where(body.nf-active) .workspace-leaf-content:is([data-type="file-explorer"], [data-type="outline"]) .tree-item-self:focus-visible'),/outline:\s*1px solid/);
  const navTokens=rule(':where(body.nf-active) .workspace-leaf-content:is([data-type="file-explorer"], [data-type="outline"])');
  assert.match(navTokens,/--nav-item-background-active:\s*color-mix/);
  assert.match(navTokens,/--nav-item-radius:\s*4px/);
  const mdTokens=rule('body.nf-active .workspace-leaf-content[data-type="markdown"]');
  assert.match(mdTokens,/--bold-weight:\s*700/);
  assert.match(rule('body.nf-active.theme-light .workspace-leaf-content[data-type="markdown"]'),/--bold-color:/);
  assert.match(rule('body:where(.nf-active) .workspace-leaf-content[data-type="markdown"] :is(sup, sub)'),/line-height:\s*0/);
  assert.match(rule(':where(body.nf-active) .status-bar'),/border:\s*0/);
  assert.match(rule(':where(body.nf-active.nf-line-numbers) .mod-root .workspace-leaf-content[data-type="markdown"][data-mode="source"] > .view-header'),/padding-inline-start:/);
});
test('Phase 2 prose elements, dark base theme and focus hotzone/typewriter rules exist',()=>{
  assert.match(cleanCss,/body:where\(\.nf-active\)\.theme-dark\s*\{[^}]*--background-primary:\s*#1c1e20/);
  assert.match(cleanCss,/\.markdown-rendered pre\s*\{[^}]*background-color:\s*var\(--code-background\)/);
  assert.match(cleanCss,/\.cm-inline-code:not\(\.cm-formatting\)\s*\{[^}]*border:\s*0/);
  assert.match(cleanCss,/\.cm-inline-code:not\(\.cm-formatting\)\s*\{[^}]*var\(--font-text\)/);
  assert.match(cleanCss,/a\.internal-link:not\(\.is-unresolved\)[^}]*background-color:\s*color-mix/s);
  assert.match(cleanCss,/\.cm-link > \.cm-underline/);
  assert.match(cleanCss,/\.cm-link:not\(\.cm-formatting\):not\(\.cm-underline\)[^}]*background-color:\s*transparent/s);
  assert.match(cleanCss,/a\.internal-link\.is-unresolved[^}]*border:\s*1px dashed/s);
  assert.match(cleanCss,/a\.external-link::after\s*\{[^}]*content:\s*"↗"/);
  assert.doesNotMatch(cleanCss,/!important\b/);
  assert.doesNotMatch(cleanCss,/:has\(/);
  assert.match(cleanCss,/\.callout\s*\{[^}]*mix-blend-mode:\s*normal/);
  assert.match(cleanCss,/\.callout\s*\{[^}]*border-inline-start:\s*3px solid/);
  assert.match(cleanCss,/\.callout-content\s*\{[^}]*color:\s*var\(--text-muted\)/);
  assert.match(cleanCss,/\.HyperMD-codeblock\s*\{[^}]*border-inline:\s*1px solid/);
  assert.match(cleanCss,/input\[type="checkbox"\]\.task-list-item-checkbox\s*\{[^}]*border-radius:\s*4px/);
  assert.match(cleanCss,/\.markdown-rendered hr.*linear-gradient/s);
  for(const flag of ['nf-proseCodeBlock','nf-proseInlineCode','nf-proseCallout','nf-proseCheckbox','nf-proseHr']){
    assert.match(cleanCss,new RegExp(`:not\\(\\.${flag}\\)`));
  }
  assert.match(cleanCss,/\.tp-focus-hotzone\s*\{/);
  assert.match(cleanCss,/\.tp-focus-trigger\s*\{[^}]*height:\s*24px/);
  assert.match(cleanCss,/\.tp-focus-typewriter\s+\.tp-focus-leaf/);
});
test('D2 vault can shrink and narrow viewport retains direct global controls',()=>{
  assert.match(rule('body.tp-toolbar-enabled .tp-vault-button'),/min-width:\s*0/);
  assert.match(css,/@media\s*\(max-width:\s*600px\)/);
  assert.match(css,/grid-template-columns:\s*minmax\(52px,\s*min\(22vw,\s*110px\)\)\s*minmax\(0,\s*1fr\)\s*150px/);
  assert.doesNotMatch(css,/\.tp-global-right[^{}]*\{[^{}]*display:\s*none/);
});
