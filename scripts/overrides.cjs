'use strict';

// Compile the selectors once. At runtime the plugin supplies only validated
// values via custom properties, and only enables the fields the user chose.
const {fields} = require('../src/settings-model.js');
const note = '.workspace-leaf-content[data-type="markdown"]';
const read = note+' .markdown-reading-view .markdown-rendered';
const edit = note+' .markdown-source-view.mod-cm6';
const headings = ':is(h1,h2,h3,h4,h5,h6)';
const shared = {
  Background: 'background-primary-alt background-secondary background-secondary-alt titlebar-background titlebar-background-focused ribbon-background table-background',
  Text: 'table-text-color table-header-color',
  Muted: 'tp-nav-text tp-quote-text blockquote-color',
  Accent: 'interactive-accent interactive-accent-hover text-accent-hover link-color link-color-hover link-external-color link-external-color-hover color-accent color-accent-1 color-accent-2 tp-nav-current tp-nav-hover tp-quote-border blockquote-border-color nav-item-color-active nav-item-color-hover nav-item-color-selected',
  Surface: 'code-background table-row-background-hover nav-item-background-active nav-item-background-hover',
  Border: 'tp-nav-rail background-modifier-border-hover background-modifier-border-focus table-border-color'
};
function compileOverrides() {
  const rules = [];
  const active = 'body.tp-toolbar-enabled';
  const property = key => 'var(--nf-'+key+')';
  const fieldRule = (key, targets, prop, value = property(key)) => {
    const selectors = targets.map(t => active+'.nf-'+key+' '+t);
    rules.push(selectors.join(',\n')+' { '+prop+': '+value+'; }');
  };
  fieldRule('contentWidth',[note,note+' .markdown-reading-view',edit],'--file-line-width');
  fieldRule('lineHeight',[read,edit+' .cm-content'],'line-height');
  fieldRule('paragraphSpacing',[read+' p'],'margin-block');
  fieldRule('pagePaddingX',[read,edit+' .cm-scroller'],'padding-inline');
  fieldRule('pagePaddingY',[read,edit+' .cm-scroller'],'padding-block');
  for (let level=1; level<=6; level++) {
    const title=read+' h'+level, line=edit+' .HyperMD-header-'+level;
    const targets=[title,line,line+' .cm-header-'+level];
    fieldRule('headingSize'+level,targets,'font-size');
    fieldRule('headingWeight'+level,targets,'font-weight');
    for (const [part,side] of [['Before','top'],['After','bottom']]) {
      fieldRule('heading'+part+level,[title],'margin-'+side);
      fieldRule('heading'+part+level,[line],'padding-'+side);
    }
  }
  fieldRule('headingH1Center',[read+' h1',edit+' .HyperMD-header-1'],'text-align','start');
  fieldRule('headingRail',[read+' '+headings+'::before',edit+' .HyperMD-header::before'],'display','none');
  fieldRule('headingRail',[edit+' .HyperMD-header'],'--tp-heading-rail-space','0px');
  fieldRule('headingLabel',[read+' '+headings+'::after',edit+' .HyperMD-header::after'],'display','none');
  rules.push(active+'.nf-focusPaddingX { --nf-focus-padding-x: var(--nf-focusPaddingX); }');
  rules.push(active+'.nf-focusDimOpacity { --nf-focus-dim: var(--nf-focusDimOpacity); }');

  for (const {key,mode,cssVar,type} of fields) {
    if (type!=='color') continue;
    const role=key.slice(mode.length);
    const names=shared[role];
    const props=[cssVar,...(names?names.split(' ').map(n=>'--'+n):[])];
    const declarations=props.map(prop=>prop+': '+property(key)+';');
    if (role==='Muted') {
      declarations.push('--text-faint: color-mix(in srgb, '+property(key)+' 76%, var(--background-primary));');
    }
    if (role==='Accent') {
      declarations.push('--text-selection: rgba('+property(key+'-rgb')+', '+(mode==='dark'?'.22':'.16')+');');
      declarations.push('--background-modifier-hover: rgba('+property(key+'-rgb')+', '+(mode==='dark'?'.09':'.065')+');');
    }
    rules.push(active+'.theme-'+mode+'.nf-'+key+' {\n  '+declarations.join('\n  ')+'\n}');
  }
  return rules.join('\n')+'\n';
}
module.exports = compileOverrides;
