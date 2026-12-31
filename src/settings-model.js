/* Pure settings schema and safe CSS generation. No DOM, vault or network IO. */
const ThemeSettingsModel = (() => {
  const t = (key, values) => (typeof NiflheimI18n !== 'undefined' ? NiflheimI18n.t(key, values) : String(key));
  // Built in locally: two curated monochrome-slate palettes (light & dark).
  const BUILTIN_PALETTES = Object.freeze([
  {
    "id": "graphite-white",
    "name": "石墨白",
    "description": "中性纸白 × 石墨石青 · 无偏色、依靠明暗与字重区分层次。",
    "settings": {
      "lightBackground": "#f7f7f5",
      "lightText": "#2b2d2f",
      "lightMuted": "#5e6266",
      "lightAccent": "#455664",
      "lightSurface": "#eeeeec",
      "lightBorder": "#dfdfdc",
      "lightHeading1": "#26323a",
      "lightHeading2": "#3f515e",
      "lightHeading3": "#445d55",
      "lightHeading4": "#535a61",
      "lightHeading5": "#605b69",
      "lightHeading6": "#675d52"
    }
  }
].map(p => Object.freeze({...p, settings: Object.freeze(p.settings)})));
  const BUILTIN_DARK_PALETTES = Object.freeze([
  {
    "id": "night-slate",
    "name": "夜石",
    "description": "深墨炭石 × 月灰石青 · 沉静低眩光、标题通透耐读。",
    "settings": {
      "darkBackground": "#1a1c1e",
      "darkText": "#dadde0",
      "darkMuted": "#9299a0",
      "darkAccent": "#93aec2",
      "darkSurface": "#222529",
      "darkBorder": "#31363c",
      "darkHeading1": "#e6edf3",
      "darkHeading2": "#a6bfd1",
      "darkHeading3": "#94bda9",
      "darkHeading4": "#9fb3c7",
      "darkHeading5": "#b5aad0",
      "darkHeading6": "#c2ae97"
    }
  }
].map(p => Object.freeze({...p, settings: Object.freeze(p.settings)})));
  const GROUPS = [
    ['typography','正文排版'],['prose','正文元素'],['headings','标题'],['colors','配色'],['sidebar','侧栏通用'],['files','文件列表'],['outline','目录'],['tabs','顶栏与标签'],['focus','专注模式']
  ].map(([id,label])=>({id,label}));
  const fields=[];
  const number=(key,group,label,description,min,max,step,unit,suggested,extra={})=>fields.push({key,group,label,description,type:'number',defaultValue:null,min,max,step,unit,suggested,...extra});
  const boolean=(key,group,label,description,defaultValue=true)=>fields.push({key,group,label,description,type:'boolean',defaultValue,suggested:defaultValue});
  const color=(key,group,label,mode,suggested,cssVar,extra={})=>fields.push({key,group,label,description:'',type:'color',defaultValue:null,mode,suggested,cssVar,...extra});
  number('contentWidth','typography','阅读列宽','需开启原生“缩减栏宽”',480,1800,20,'px',900);
  boolean('statusWidthSlider','typography','状态栏列宽滑块','在底部状态栏快速拖动调整阅读列宽，点击数值恢复默认',true);
  boolean('statusWordCount','typography','状态栏中文精简字数','在状态栏以中文友好规则显示精确字数（选中时显示选中／总字数），并自动隐藏原生字数',true);
  number('lineHeight','typography','正文行高','阅读与编辑视图同步生效',1.2,2.6,.05,'倍',1.6);
  number('paragraphSpacing','typography','阅读段落间距','仅作用于阅读视图',0,64,2,'px',18,{advanced:true});
  number('pagePaddingX','typography','页面左右留白','',8,100,2,'px',40);
  number('pagePaddingY','typography','页面上下留白','',0,100,2,'px',32,{advanced:true});
  boolean('proseCodeBlock','prose','代码块纸感','柔和纸面衬底、完整细边框与轻量化语言角标');
  boolean('proseInlineCode','prose','行内代码胶囊','柔和底色与青灰字色，保持行高稳定');
  boolean('proseLinks','prose','微底轨链接样式','无底色 2px 淡彩底轨内链、点线虚链与暖棕外链，与行内代码清晰区分');
  boolean('proseCallout','prose','Callout 轻竖线','柔和纸面衬底与 3px 低饱和语义竖线，与引用块协同');
  boolean('proseCheckbox','prose','方圆任务复选框','4px 圆角方框与柔和完成态');
  boolean('proseHr','prose','渐隐细分割线','1px 两端渐隐水平分割线');
  boolean('proseMeta','prose','纸感高亮、柔标标签与去框属性区','暖调高亮、淡底柔标标签、顶底细线属性区与细左线嵌入');
  boolean('headingH1Center','headings','H1 居中对齐','关闭后 H1 与其他标题统一左对齐并显示装饰竖线');
  boolean('headingRail','headings','标题装饰竖线','');
  boolean('headingLabel','headings','标题等级角标','显示 h1–h6 轻角标，不写入正文');
  const sizes=[1.8,1.5,1.278,1.16,1.07,1];
  const headingColors={light:['#26323a','#3f515e','#445d55','#535a61','#605b69','#675d52'],dark:['#e6edf3','#a6bfd1','#94bda9','#9fb3c7','#b5aad0','#c2ae97']};
  for(let level=1;level<=6;level++){
    number('headingSize'+level,'headings','H'+level+' 字号','相对正文字号倍数',.8,3.5,.05,'em',sizes[level-1],{level});
    number('headingWeight'+level,'headings','H'+level+' 字重','',300,900,100,'',level===1?700:500,{level,advanced:true});
    number('headingBefore'+level,'headings','H'+level+' 段前留白','',0,96,2,'px',18,{level,advanced:true});
    number('headingAfter'+level,'headings','H'+level+' 段后留白','',0,64,2,'px',18,{level,advanced:true});
    for(const mode of ['light','dark'])color(mode+'Heading'+level,'headings','H'+level+' 颜色',mode,headingColors[mode][level-1],'--tp-h'+level,{level});
  }
  const palette={light:['#f7f7f5','#2b2d2f','#5e6266','#455664'],dark:['#1a1c1e','#dadde0','#9299a0','#93aec2']};
  for(const mode of ['light','dark']){
    color(mode+'Background','colors','页面背景',mode,palette[mode][0],'--background-primary');
    color(mode+'Text','colors','正文颜色',mode,palette[mode][1],'--text-normal');
    color(mode+'Muted','colors','弱化文字',mode,palette[mode][2],'--text-muted');
    color(mode+'Accent','colors','强调色',mode,palette[mode][3],'--text-accent');
  }
  number('sidebarFont','sidebar','侧栏界面字号','',11,16,.5,'px',12.5,{defaultValue:12.5});
  number('sidebarPadding','sidebar','侧栏左右留白','',8,24,2,'px',12,{defaultValue:12});
  number('navigationPadding','sidebar','导航左右留白','文件列表与大纲共用',12,32,2,'px',24,{defaultValue:24});
  number('fileHeight','files','文件列表高度上限','',65,95,5,'%',85,{defaultValue:85});
  number('fileFade','files','文件列表渐隐范围','0 为关闭',0,64,2,'px',18,{defaultValue:18});
  number('fileFont','files','文件列表字号','',11,16,.5,'px',12.5,{defaultValue:12.5});
  number('recentLimit','files','最近文档上限','单库保存的最近文档条数',10,50,5,'篇',20,{defaultValue:20});
  boolean('recentIncludeMedia','files','最近文档包含非笔记文件','同时记录 Canvas、PDF 与 Base 等文件',false);
  number('outlineHeight','outline','大纲高度上限','',45,85,5,'%',70,{defaultValue:70});
  number('fadeSize','outline','大纲渐隐范围','0 为关闭',0,64,2,'px',18,{defaultValue:18});
  number('outlineFont','outline','大纲字号','',11,16,.5,'px',12.5,{defaultValue:12.5});
  number('tabWidth','tabs','标签页宽度上限','',160,320,10,'px',240,{defaultValue:240});
  boolean('topbarPins','tabs','顶栏显示置顶功能','展示前 3 个在功能面板置顶的命令',false);
  boolean('focusDefaultParagraph','focus','专注默认段落聚焦','进入专注后自动淡化非当前段落',false);
  boolean('focusDefaultTypewriter','focus','专注默认打字机居中','编辑光标保持靠近屏幕中央',false);
  boolean('focusShowTitle','focus','专注保留文档标题','进入正文专注时仍显示顶部内联标题',false);
  boolean('focusWordCount','focus','专注显示极简字数','右下角低干扰显示字数与阅读预计时间',false);
  number('focusPaddingX','focus','专注左右留白','按正文宽度百分比留白，默认 8%',0,25,1,'%',8);
  number('focusDimOpacity','focus','非当前段落亮度','自动：浅色 0.44 / 深色 0.38',0.15,0.75,0.02,'',0.42);
  color('lightSurface','colors','浅色衬底','light','#eeeeec','--tp-quote-bg',{advanced:true});
  color('lightBorder','colors','浅色边线','light','#dfdfdc','--background-modifier-border',{advanced:true});
  color('darkSurface','colors','深色衬底','dark','#222529','--tp-quote-bg',{advanced:true});
  color('darkBorder','colors','深色边线','dark','#31363c','--background-modifier-border',{advanced:true});
  const DEFAULTS=Object.freeze(Object.fromEntries(fields.map(f=>[f.key,f.defaultValue])));
  function normalizeColor(value){
    if(typeof value!=='string')return null;
    const text=value.trim().toLowerCase();
    if(/^#[0-9a-f]{6}$/.test(text))return text;
    if(/^#[0-9a-f]{3}$/.test(text))return '#'+[...text.slice(1)].map(c=>c+c).join('');
    return null;
  }
  function normalizeSettings(input){
    const data=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
    const result={...DEFAULTS};
    for(const f of fields){
      const value=data[f.key];
      if(f.type==='number'&&typeof value==='number'&&Number.isFinite(value))result[f.key]=Math.min(f.max,Math.max(f.min,value));
      if(f.type==='boolean'&&typeof value==='boolean')result[f.key]=value;
      if(f.type==='color')result[f.key]=normalizeColor(value);
    }
    return result;
  }
  function normalizePresets(input){
    if(!Array.isArray(input))return [];
    const ids=new Set(),names=new Set(),result=[];
    for(const item of input){
      if(!item||typeof item.id!=='string'||!/^[-\w]{1,80}$/.test(item.id)||typeof item.name!=='string')continue;
      const name=item.name.trim().slice(0,60);if(!name||ids.has(item.id)||names.has(name))continue;
      ids.add(item.id);names.add(name);result.push({id:item.id,name,settings:normalizeSettings(item.settings)});
      if(result.length===30)break;
    }
    return result;
  }
  function resetGroup(input,group){
    if(!GROUPS.some(g=>g.id===group))throw new Error(t('未知设置分组'));
    const result=normalizeSettings(input);const initial=initialSettings();
    for(const f of fields)if(f.group===group)result[f.key]=initial[f.key];return result;
  }
  // null is meaningful for previous installations. Apply the new default only
  // on a clean install or explicit reset, never to an existing custom scheme.
  // Exact unmodified 1.0.2 Graphite White / Night Slate defaults upgrade seamlessly to the tuned palettes.
  const defaultPalette = 'graphite-white';
  const defaultDarkPalette = 'night-slate';
  const LEGACY_LIGHT_DEFAULT = Object.freeze({
    lightBackground: '#f6f6f4', lightText: '#303233', lightMuted: '#606566',
    lightAccent: '#4f5c65', lightSurface: '#e9ebe9', lightBorder: '#daddda',
    lightHeading1: '#39454b', lightHeading2: '#4f5c65', lightHeading3: '#4d625b',
    lightHeading4: '#5c6267', lightHeading5: '#66616c', lightHeading6: '#6c6258'
  });
  const LEGACY_DARK_DEFAULT = Object.freeze({
    darkBackground: '#1c1e20', darkText: '#d8dcdf', darkMuted: '#92999e',
    darkAccent: '#8da6b8', darkSurface: '#24282b', darkBorder: '#33393e',
    darkHeading1: '#cad6df', darkHeading2: '#9cb4c5', darkHeading3: '#8eb8a6',
    darkHeading4: '#9ab0c4', darkHeading5: '#b1a6c9', darkHeading6: '#bca892'
  });
  const matchesLegacy = (settings, legacy) => Object.entries(legacy).every(([k, v]) => settings[k] === v);
  function initialSettings(data) {
    const existing = data && (Object.hasOwn(data,'settingsVersion') ||
      fields.some(field=>Object.hasOwn(data,field.key)));
    if (!existing) return applyDarkPalette(applyColorPalette({...DEFAULTS},defaultPalette),defaultDarkPalette);
    let result = normalizeSettings(data);
    if (matchesLegacy(result, LEGACY_LIGHT_DEFAULT)) result = applyColorPalette(result, defaultPalette);
    if (matchesLegacy(result, LEGACY_DARK_DEFAULT)) result = applyDarkPalette(result, defaultDarkPalette);
    return result;
  }

  // All selectors are precompiled into styles.css. Empty overrides leave
  // Obsidian's own theme variables available for the matching field.
  function appearanceValues(input) {
    const values = new Map();
    const settings = normalizeSettings(input);
    for (const field of fields) {
      if (!['headings','typography','prose','colors','focus'].includes(field.group)) continue;
      if (field.group === 'focus' && field.type === 'boolean') continue;
      const value = settings[field.key];
      if (value === null || value === true) continue;
      if (value === false) {
        values.set(field.key, ''); // presence hides the corresponding decoration
      } else if (field.type === 'color') {
        values.set(field.key, value);
        if (field.key.endsWith('Accent')) {
          const rgb = [1,3,5].map(i=>parseInt(value.slice(i,i+2),16));
          values.set(field.key+'-rgb', rgb.join(','));
        }
      } else {
        const unit = ['px','em','%'].includes(field.unit) ? field.unit : '';
        values.set(field.key, String(value)+unit);
      }
    }
    return values;
  }

  const lightColorFields=fields.filter(f=>f.type==='color'&&f.mode==='light');
  const darkColorFields=fields.filter(f=>f.type==='color'&&f.mode==='dark');
  function applyColorPalette(input,id){
    const palette=BUILTIN_PALETTES.find(p=>p.id===id);
    if(!palette)throw new Error(t('配色不存在。'));
    return {...normalizeSettings(input),...palette.settings};
  }
  function resetColorPalette(input){
    return applyColorPalette(input,defaultPalette);
  }
  function colorPaletteId(input){
    const s=normalizeSettings(input);
    if(lightColorFields.every(f=>s[f.key]===null))return 'default';
    return BUILTIN_PALETTES.find(p=>lightColorFields.every(f=>s[f.key]===p.settings[f.key]))?.id||'custom';
  }
  function applyDarkPalette(input,id){
    const palette=BUILTIN_DARK_PALETTES.find(p=>p.id===id);
    if(!palette)throw new Error(t('深色配色不存在。'));
    return {...normalizeSettings(input),...palette.settings};
  }
  function resetDarkPalette(input){
    return applyDarkPalette(input,defaultDarkPalette);
  }
  function darkPaletteId(input){
    const s=normalizeSettings(input);
    if(darkColorFields.every(f=>s[f.key]===null))return 'default';
    return BUILTIN_DARK_PALETTES.find(p=>darkColorFields.every(f=>s[f.key]===p.settings[f.key]))?.id||'custom';
  }
  return {GROUPS,fields,DEFAULTS,BUILTIN_PALETTES,BUILTIN_DARK_PALETTES,applyColorPalette,resetColorPalette,colorPaletteId,applyDarkPalette,resetDarkPalette,darkPaletteId,normalizeColor,normalizeSettings,normalizePresets,resetGroup,appearanceValues,initialSettings,defaultPalette,defaultDarkPalette};
})();
module.exports = ThemeSettingsModel;
