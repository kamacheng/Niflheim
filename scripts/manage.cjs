'use strict';

// The launchers need only Git, Node and the assets checked in to this repository.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {createInterface} = require('node:readline/promises');
const {root, presetPath, bundle, active, discover, deploy} = require('./deploy.cjs');
const {capture, equal, stringify, writeAtomic} = require('./config.cjs');
const args=process.argv.slice(2);
const command=args.shift() || 'plan';

function git(...argv) {
  return execFileSync('git',argv,{cwd:root,encoding:'utf8',stdio:['inherit','pipe','inherit']}).trim();
}

function pull() {
  if (!fs.existsSync(path.join(root,'.git'))) throw Error('自动更新需要 Git 克隆目录。离线安装请使用 Install.cmd。');
  if (!/^((https:\/\/github\.com\/)|(git@github\.com:))kamacheng\/Niflheim(\.git)?$/i.test(git('remote','get-url','origin')))
    throw Error('远程地址不是预期的 Niflheim 仓库');
  if (git('branch','--show-current')!=='main' || git('status','--porcelain','--untracked-files=no'))
    throw Error('请先保存 Niflheim 源码变更并切换到 main。没有修改任何笔记库。');
  git('fetch','origin','main');
  const upstream=git('rev-parse','FETCH_HEAD');
  if (git('rev-list','--count',upstream+'..HEAD')!=='0') throw Error('存在未推送的提交，请先核对本地提交。');
  git('merge','--ff-only',upstream);
  console.log('Git 已同步 '+upstream.slice(0,8));
}

async function ask(question) {
  const line=createInterface({input:process.stdin,output:process.stdout});
  try {return (await line.question(question)).trim();} finally {line.close();}
}
async function choose() {
  if(process.platform==='win32'){
    const script = [
      '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)',
      'Add-Type -AssemblyName System.Windows.Forms',
      '$dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
      '$dlg.Description = "Select an Obsidian vault (the folder containing .obsidian)"',
      '$dlg.ShowNewFolderButton = $false',
      'if($dlg.ShowDialog() -eq "OK") { [Console]::Write($dlg.SelectedPath) }',
      '$dlg.Dispose()'
    ].join('; ');
    return execFileSync('powershell.exe',['-NoProfile','-STA','-Command',script],{encoding:'utf8',windowsHide:true}).trim();
  }
  return (await ask('Obsidian 仓库目录 > ')).replace(/^"|"$/g,'');
}
async function publish(vault) {
  if (git('remote','get-url','--push','--all','origin')!==git('remote','get-url','origin'))
    throw Error('推送地址与拉取地址不一致，已取消共享。');
  if (!active(vault)) throw Error('该库没有启用 Niflheim 和配套插件');
  const before=bundle().preset, next=capture(vault);
  if (equal(next,before)) {console.log('配置已一致，无需提交。');return;}
  for (const section of ['appearance','companion']) {
    const keys = new Set([...Object.keys(before[section]),...Object.keys(next[section])]);
    console.log(section, [...keys].filter(k=>!equal(before[section][k],next[section][k])).join(' '));
  }
  console.log('来源 '+vault+'。仅向私有仓库发送共享外观、个人方案和工具栏偏好。');
  if ((await ask('用以上配置更新共享预设？输入 Y 确认 > ')).toLowerCase()!=='y') return;
  if (git('status','--porcelain','--untracked-files=no')) throw Error('确认期间仓库发生了变化，请重试。');
  writeAtomic(presetPath,stringify(next));
  git('commit','--only','-m','同步个人外观与布局偏好','--','presets/default.json');
  git('push','origin','HEAD:main');
  console.log('共享预设已推送。其他电脑运行 Update.cmd 即可获取。');
  deploy([...discover(),vault]);
}
async function main() {
  const allowed=['install','update','deploy','plan','share','publish'];
  if(!allowed.includes(command)) throw Error('参数应为 install、update、deploy、plan 或 share');
  if(command==='update'||command==='share'){
    pull();
    // Apply the updated implementation rather than the copy already in memory.
    execFileSync(process.execPath,[__filename,command==='share'?'publish':'deploy', ...args],{cwd:root,stdio:'inherit'});
    return;
  }
  const usePreset=args.includes('--use-preset');
  const values=args.filter(a=>a!=='--use-preset');
  if(values.some(a=>a.startsWith('-'))) throw Error('未知选项');
  const selected=values.map(p=>path.resolve(p));
  if(command==='publish'||command==='install'){
    const target=selected[0] || await choose();
    if (!target) { console.log('未选择仓库，已取消。');return; }
    if(command==='publish') return publish(target);
    deploy([target],{install:true,usePreset:true});
  } else {
    const targets=selected.length ? selected : discover();
    deploy(targets,{dry:command==='plan',usePreset});
  }
  if(command==='plan') console.log('只读预览，未写入文件。');
  else console.log('已校验。下次打开库时生效，已打开的库请重新加载 Obsidian。');
}
if(require.main===module) main().catch(e=>{console.error(e.message);process.exitCode=1;});
