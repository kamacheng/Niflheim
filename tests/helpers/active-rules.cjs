'use strict';
// Inspect the actual shipped selectors and substitute only values active in
// this sample. Keep the rule's full selector, including its activation class.
const fs=require('node:fs'), path=require('node:path');
const {appearanceValues}=require('../../src/settings-model.js');
const css=fs.readFileSync(path.join(__dirname,'../../styles.css'),'utf8').split('/* Adjustable appearance */')[1];
module.exports=function activeRules(input) {
  const active=appearanceValues(input);
  const rules=[];
  for(const [text,selector] of css.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    const key=selector.match(/\.nf-([a-zA-Z0-9]+)/)?.[1];
    if (!active.has(key)) continue;
    rules.push(text.trim().replace(/var\(--nf-([\w-]+)\)/g,(expr,name)=>{
      if(!active.has(name)) throw Error('Missing variable '+name);
      return active.get(name);
    }));
  }
  return rules.join('\n');
};
