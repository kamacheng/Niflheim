'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const {id,plugin,theme,read,readConfig,getPreset,object,equal,stringify,digest,vaultKey,writeAtomic} = require('./config.cjs');
const {historyPath} = require('../plugins/niflheim-companion/src/recent-documents.js');

const root = path.resolve(__dirname, '..');
const local = path.dirname(path.dirname(historyPath(root)));
const files = [plugin+'/main.js',plugin+'/manifest.json',plugin+'/styles.css',
  theme+'/LICENSE',theme+'/manifest.json',theme+'/theme.css'];
const presetPath = path.join(root,'presets/default.json');

function bundle(dir = root) {
  const version = fs.readFileSync(path.join(dir,'VERSION'),'utf8').trim();
  const dist = path.join(dir,'dist');
  const index = read(path.join(dist,'checksums.json'));
  if (!/^\d+\.\d+\.\d+$/.test(version) || index.version !== version ||
      !equal(Object.keys(index.files).sort(), [...files].sort())) throw Error('安装包版本或清单不一致');
  const assets = new Map();
  for (const file of files) {
    const bytes = fs.readFileSync(path.join(dist,file));
    if (digest(bytes) !== index.files[file]) throw Error('校验失败 '+file);
    assets.set(file,bytes);
  }
  const main = JSON.parse(assets.get(plugin+'/manifest.json'));
  const style = JSON.parse(assets.get(theme+'/manifest.json'));
  if (main.id!==id || style.name!=='Niflheim' || [main,style].some(m=>m.version!==version))
    throw Error('主题和插件标识或版本不一致');
  return {version, assets, preset:getPreset(path.join(dir,'presets/default.json'))};
}

function registryFile() {
  const home = os.homedir();
  const folder = process.platform === 'win32' ? process.env.APPDATA || path.join(home,'AppData','Roaming')
    : process.platform === 'darwin' ? path.join(home,'Library','Application Support')
    : process.env.XDG_CONFIG_HOME || path.join(home,'.config');
  return path.join(folder,'obsidian','obsidian.json');
}
function unique(paths) {
  const map = new Map();
  for (const p of paths) if (typeof p==='string' && path.isAbsolute(p)) map.set(vaultKey(p),path.resolve(p));
  return [...map.values()];
}
function active(vault) {
  const config = path.join(vault,'.obsidian');
  if (!fs.existsSync(path.join(config,plugin,'manifest.json')) ||
      !fs.existsSync(path.join(config,theme,'manifest.json'))) return false;
  return read(path.join(config,'appearance.json'),{}).cssTheme === 'Niflheim' &&
    read(path.join(config,'community-plugins.json'),[]).includes(id);
}
function discover(home=local,registry=registryFile()) {
  const registered = Object.values(read(registry,{}).vaults || {}).map(v=>v.path);
  const targets = read(path.join(home,'targets.json'),[]);
  return unique([...targets,...registered]).filter(active);
}
function childFile(base, name) {
  let dest=base;
  for (const part of name.split('/')) {
    if (!part || /[\\:]/.test(part) || part==='..' || part==='.') throw Error('非法目标');
    dest=path.join(dest,part);
    if (fs.existsSync(dest) && fs.lstatSync(dest).isSymbolicLink()) throw Error('跳过重定向路径 '+dest);
  }
  return dest;
}

function migrate(data, file) {
  if (!Object.hasOwn(data,'recentDocuments') && !Object.hasOwn(data,'recentDocumentTimes')) return;
  const legacy = {recentDocuments:data.recentDocuments??[],recentDocumentTimes:data.recentDocumentTimes??{}};
  const existing = read(file,null);
  for(const h of [legacy,existing].filter(Boolean)) {
    if (!Array.isArray(h.recentDocuments) || !h.recentDocuments.every(p=>typeof p==='string') ||
        !Object.values(object(h.recentDocumentTimes,'最近访问时间')).every(t=>Number.isFinite(t)&&t>0&&t<=8640000000000000))
      throw Error('最近文档格式异常，原记录保留');
  }
  delete data.recentDocuments;
  delete data.recentDocumentTimes;
  return existing ? undefined : legacy;
}

// A program update never silently resets an independently edited preference.
function mergeSection(current, incoming, previous, force, kept) {
  const merged={...current};
  for (const [key,value] of Object.entries(incoming)) {
    if (equal(current[key],value)) continue;
    if (force || !Object.hasOwn(current,key) || (previous && equal(current[key],previous[key]))) merged[key]=value;
    else kept.push(key);
  }
  return merged;
}
function bytesOrNull(file) {
  try {return fs.readFileSync(file);} catch(e){if(e.code==='ENOENT')return null;throw e;}
}
function planVault(vault, release, options={}) {
  const home=options.home||local, key=vaultKey(vault);
  const config=childFile(vault,'.obsidian');
  if (!fs.existsSync(config)||!fs.statSync(config).isDirectory()) throw Error('请选择已在 Obsidian 打开过的仓库根目录 '+vault);
  if (!options.install && !active(vault)) throw Error('主题或插件未启用，未修改 '+vault);
  const paths={appearance:'appearance.json',enabled:'community-plugins.json',data:plugin+'/data.json'};
  const changes=[], kept=[];
  const add=(dest,sub,after)=>{
    const before=bytesOrNull(dest);
    const bytes=Buffer.isBuffer(after) ? after : Buffer.from(stringify(after));
    if (before && (Buffer.isBuffer(after) ? before.equals(bytes) : equal(JSON.parse(before.toString('utf8').replace(/^\uFEFF/,'')),after))) return;
    changes.push({dest,sub:key+'/'+sub,before,bytes});
  };
  for (const name of Object.values(paths)) childFile(config,name);
  const {appearance,enabled,data}=readConfig(vault);
  const historyFile=childFile(home,'history/'+key+'.json');
  const history=migrate(data,historyFile);
  if (history) add(historyFile,'local/history.json',history);
  const stateFile=childFile(home,'state/'+key+'.json');
  const previous=read(stateFile,{}).preset;
  const preset=release.preset;
  const force=!!options.usePreset;
  const modifiedAppearance=mergeSection(appearance,preset.appearance,previous?.appearance,force,kept);
  // The runtime omits toolbarPrefs when the user clears the last pinned command.
  if (previous?.companion?.toolbarPrefs && !Object.hasOwn(data,'toolbarPrefs'))
    data.toolbarPrefs={pinned:[],nativeSides:[]};
  const modifiedData=mergeSection(data,preset.companion,previous?.companion,force,kept);
  if (!modifiedData.toolbarPrefs?.nativeSides?.length && !modifiedData.toolbarPrefs?.pinned?.length)
    delete modifiedData.toolbarPrefs;
  if (options.install) {
    modifiedAppearance.cssTheme='Niflheim';
    if (!enabled.includes(id)) enabled.push(id);
  }
  for(const [rel,bytes] of release.assets) add(childFile(config,rel),'config/'+rel,bytes);
  add(childFile(config,paths.data),'config/'+paths.data,modifiedData);
  add(childFile(config,paths.appearance),'config/'+paths.appearance,modifiedAppearance);
  add(childFile(config,paths.enabled),'config/'+paths.enabled,enabled);
  add(stateFile,'local/state.json',{version:release.version,preset});
  return {vault,changes,kept};
}

function commitChanges(changes,home,write=writeAtomic) {
  if (!changes.length) return;
  const backup=path.join(home,'backups',new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8));
  fs.mkdirSync(backup,{recursive:true,mode:0o700});
  for (const item of changes) {
    if (item.before) writeAtomic(childFile(backup,item.sub),item.before);
  }
  writeAtomic(path.join(backup,'inventory.json'),stringify(changes.map(c=>({
    file:c.dest,backup:c.before?c.sub:null,previous:c.before?digest(c.before):null,installed:digest(c.bytes)
  }))));
  console.log('本机备份 '+backup);
  const done=[];
  try {
    for (const item of changes) {
      if (!equal(bytesOrNull(item.dest),item.before)) throw Error('检测到并发修改，请重试 '+item.dest);
      write(item.dest,item.bytes); done.push(item);
      if (!item.bytes.equals(fs.readFileSync(item.dest))) throw Error('写入校验失败 '+item.dest);
    }
  } catch (e) {
    const issues=[];
    for(const item of done.reverse()){
      try {
        if(!item.bytes.equals(fs.readFileSync(item.dest))) throw Error('changed');
        if(item.before) writeAtomic(item.dest,item.before); else fs.unlinkSync(item.dest);
      } catch {issues.push(item.dest);}
    }
    if(issues.length) throw Error(e.message+'。请从备份核对 '+issues.join(', '));
    throw e;
  }
  return backup;
}
function deploy(targets, options={}) {
  const home=options.home||local, release=bundle(options.dir);
  const paths=unique(targets);
  if (!paths.length) throw Error('没有启用该主题和插件的库。首次安装请运行 Install.cmd 选择仓库。');
  const plans=paths.map(v=>planVault(v,release,options));
  const changes=plans.flatMap(p=>p.changes);
  const remember=childFile(home,'targets.json');
  const saved=read(remember,[]);
  const list=unique([...saved,...paths]);
  if (!equal(saved,list)) changes.push({dest:remember,sub:'targets.json',before:bytesOrNull(remember),bytes:Buffer.from(stringify(list))});
  for (const plan of plans) {
    console.log('v'+release.version+' '+plan.vault+' · '+plan.changes.length+' 项更新');
    if (plan.kept.length) console.log('保留本地差异 '+plan.kept.join(', '));
  }
  if (!options.dry) commitChanges(changes, home);
  return plans;
}

module.exports={root,local,presetPath,bundle,active,discover,deploy,planVault,commitChanges};
