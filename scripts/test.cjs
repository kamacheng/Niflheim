'use strict';
const {spawnSync}=require('node:child_process');
const fs=require('node:fs'), path=require('node:path');
const root=path.join(__dirname,'..');
const deps=path.resolve(root, process.env.NIFLHEIM_TEST_DEPS||'node_modules');
const files=fs.readdirSync(path.join(root,'tests')).filter(f=>f.endsWith('.test.cjs')).sort().map(f=>path.join('tests',f));
if (!files.length) throw Error('No tests');
const test=spawnSync(process.execPath,['--test','--test-reporter=tap',...files],{
  cwd:root,stdio:'inherit',env:{...process.env,NIFLHEIM_TEST_DEPS:deps}
});
if(test.error)throw test.error;
process.exitCode=test.status??1;
