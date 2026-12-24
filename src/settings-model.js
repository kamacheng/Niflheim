/* Pure settings schema and safe CSS generation. No DOM, vault or network IO. */
const ThemeSettingsModel = (() => {
  // Built in locally: no preview-file or network dependency.
  const BUILTIN_PALETTES = Object.freeze([
  {
    "id": "mist-pine",
    "name": "雾松",
    "description": "暖白 × 松绿 · 接近原来的暖白底色。",
    "settings": {
      "lightBackground": "#faf9f5",
      "lightText": "#303d35",
      "lightMuted": "#617065",
      "lightAccent": "#426b50",
      "lightSurface": "#edf1e8",
      "lightBorder": "#dce2d8",
      "lightHeading1": "#96536a",
      "lightHeading2": "#806339",
      "lightHeading3": "#426b50",
      "lightHeading4": "#376f72",
      "lightHeading5": "#4f648d",
      "lightHeading6": "#745d85"
    }
  },
  {
    "id": "moon-blue",
    "name": "月白",
    "description": "冷白 × 雾蓝 · 清晰理性，更像一张干净的工作纸。",
    "settings": {
      "lightBackground": "#f4f7fb",
      "lightText": "#2c3848",
      "lightMuted": "#5b6c82",
      "lightAccent": "#3d6491",
      "lightSurface": "#e7edf5",
      "lightBorder": "#d8e0eb",
      "lightHeading1": "#3b557c",
      "lightHeading2": "#4f6686",
      "lightHeading3": "#386d7c",
      "lightHeading4": "#52658e",
      "lightHeading5": "#676287",
      "lightHeading6": "#5b6c82"
    }
  },
  {
    "id": "moss-field",
    "name": "苔原",
    "description": "浅苔 × 橄榄绿 · 整体偏自然，弱化冷暖跳色。",
    "settings": {
      "lightBackground": "#f3f6ef",
      "lightText": "#303e32",
      "lightMuted": "#5c6e5b",
      "lightAccent": "#53713d",
      "lightSurface": "#e5ecdc",
      "lightBorder": "#d8e0d0",
      "lightHeading1": "#516638",
      "lightHeading2": "#6d663c",
      "lightHeading3": "#42704e",
      "lightHeading4": "#3e7069",
      "lightHeading5": "#586c52",
      "lightHeading6": "#726048"
    }
  },
  {
    "id": "old-paper",
    "name": "旧纸",
    "description": "米纸 × 烟棕 · 暖调最明显，偏书页与手稿气质。",
    "settings": {
      "lightBackground": "#f7f0e4",
      "lightText": "#443a30",
      "lightMuted": "#786450",
      "lightAccent": "#875b37",
      "lightSurface": "#eee2d0",
      "lightBorder": "#ded0bc",
      "lightHeading1": "#85553c",
      "lightHeading2": "#816332",
      "lightHeading3": "#6b6a40",
      "lightHeading4": "#4d6d63",
      "lightHeading5": "#66637c",
      "lightHeading6": "#865c62"
    }
  },
  {
    "id": "rose-ash",
    "name": "玫瑰灰",
    "description": "粉白 × 灰玫瑰 · 低饱和暖色，柔和但不甜腻。",
    "settings": {
      "lightBackground": "#faf3f3",
      "lightText": "#47383d",
      "lightMuted": "#7b616a",
      "lightAccent": "#915167",
      "lightSurface": "#f2e4e8",
      "lightBorder": "#e7d6dd",
      "lightHeading1": "#915167",
      "lightHeading2": "#865b58",
      "lightHeading3": "#766344",
      "lightHeading4": "#586f64",
      "lightHeading5": "#656780",
      "lightHeading6": "#7a5c7d"
    }
  },
  {
    "id": "iris-mist",
    "name": "鸢尾",
    "description": "浅紫白 × 灰紫 · 安静而有辨识度，强调细腻层次。",
    "settings": {
      "lightBackground": "#f6f3fa",
      "lightText": "#3d374b",
      "lightMuted": "#706481",
      "lightAccent": "#72558f",
      "lightSurface": "#ebe4f2",
      "lightBorder": "#ded6e7",
      "lightHeading1": "#72558f",
      "lightHeading2": "#875c79",
      "lightHeading3": "#626393",
      "lightHeading4": "#446f78",
      "lightHeading5": "#626e53",
      "lightHeading6": "#7e654c"
    }
  },
  {
    "id": "rain-jade",
    "name": "雨后青",
    "description": "浅青白 × 青玉 · 比松绿更清凉，留白显得轻盈。",
    "settings": {
      "lightBackground": "#f0f7f6",
      "lightText": "#2d4140",
      "lightMuted": "#587473",
      "lightAccent": "#2b7270",
      "lightSurface": "#dfeeeb",
      "lightBorder": "#cfe2df",
      "lightHeading1": "#2b7270",
      "lightHeading2": "#3a6c84",
      "lightHeading3": "#4c7060",
      "lightHeading4": "#5b687f",
      "lightHeading5": "#776078",
      "lightHeading6": "#7c644a"
    }
  },
  {
    "id": "graphite-white",
    "name": "石墨白",
    "description": "中性白 × 石墨 · 减少颜色存在感，依靠明暗和字重区分。",
    "settings": {
      "lightBackground": "#f6f6f4",
      "lightText": "#303233",
      "lightMuted": "#676c6d",
      "lightAccent": "#4f5c65",
      "lightSurface": "#e9ebe9",
      "lightBorder": "#daddda",
      "lightHeading1": "#39454b",
      "lightHeading2": "#4f5c65",
      "lightHeading3": "#4d625b",
      "lightHeading4": "#5c6267",
      "lightHeading5": "#66616c",
      "lightHeading6": "#6c6258"
    }
  }
].map(p => Object.freeze({...p, settings: Object.freeze(p.settings)})));
  const BUILTIN_DARK_PALETTES = Object.freeze([
  {
    "id": "night-slate",
    "name": "夜石",
    "description": "炭石 × 灰蓝 · 石墨白的深色孪生，沉静耐读。",
    "settings": {
      "darkBackground": "#1c1e20",
      "darkText": "#d8dcdf",
      "darkMuted": "#92999e",
      "darkAccent": "#8da6b8",
      "darkSurface": "#24282b",
      "darkBorder": "#33393e",
      "darkHeading1": "#cad6df",
      "darkHeading2": "#9cb4c5",
      "darkHeading3": "#8eb8a6",
      "darkHeading4": "#9ab0c4",
      "darkHeading5": "#b1a6c9",
      "darkHeading6": "#bca892"
    }
  },
  {
    "id": "ink-pine",
    "name": "墨松",
    "description": "深墨 × 松青 · 雾松的深色孪生，温和自然。",
    "settings": {
      "darkBackground": "#191e1b",
      "darkText": "#d6dfd8",
      "darkMuted": "#8e9e93",
      "darkAccent": "#7fb394",
      "darkSurface": "#222924",
      "darkBorder": "#323d36",
      "darkHeading1": "#d796aa",
      "darkHeading2": "#cda974",
      "darkHeading3": "#7fb394",
      "darkHeading4": "#74b5b8",
      "darkHeading5": "#92a7d4",
      "darkHeading6": "#b59cc9"
    }
  },
  {
    "id": "warm-charcoal",
    "name": "暖炭",
    "description": "烟炭 × 琥珀 · 旧纸的深色孪生，偏书房夜读感。",
    "settings": {
      "darkBackground": "#1f1c19",
      "darkText": "#dfd7cc",
      "darkMuted": "#9f9282",
      "darkAccent": "#c89a6b",
      "darkSurface": "#292420",
      "darkBorder": "#3c352e",
      "darkHeading1": "#d49a7e",
      "darkHeading2": "#cfa96e",
      "darkHeading3": "#acb07e",
      "darkHeading4": "#83b0a3",
      "darkHeading5": "#a5a2c2",
      "darkHeading6": "#ca99a0"
    }
  },
  {
    "id": "deep-indigo",
    "name": "深靛",
    "description": "夜靛 × 雾蓝 · 月白的深色孪生，清朗克制。",
    "settings": {
      "darkBackground": "#181c24",
      "darkText": "#d4dce8",
      "darkMuted": "#8d9bb0",
      "darkAccent": "#82a9d6",
      "darkSurface": "#202632",
      "darkBorder": "#303a4c",
      "darkHeading1": "#94b4df",
      "darkHeading2": "#a4b7d6",
      "darkHeading3": "#7ab7c7",
      "darkHeading4": "#9aaad6",
      "darkHeading5": "#b4a6d4",
      "darkHeading6": "#93a4bc"
    }
  }
].map(p => Object.freeze({...p, settings: Object.freeze(p.settings)})));
  const GROUPS = [
    ['typography','正文排版'],['headings','标题'],['colors','配色'],['sidebar','侧栏通用'],['files','文件列表'],['outline','目录'],['tabs','顶栏与标签'],['focus','专注模式']
  ].map(([id,label])=>({id,label}));
  const fields=[];
  const number=(key,group,label,description,min,max,step,unit,suggested,extra={})=>fields.push({key,group,label,description,type:'number',defaultValue:null,min,max,step,unit,suggested,...extra});
  const boolean=(key,group,label,description,defaultValue=true)=>fields.push({key,group,label,description,type:'boolean',defaultValue,suggested:defaultValue});
  const color=(key,group,label,mode,suggested,cssVar,extra={})=>fields.push({key,group,label,description:'只修改这一项。点“自动”可取消单项配色。',type:'color',defaultValue:null,mode,suggested,cssVar,...extra});
  number('contentWidth','typography','阅读列宽','需要开启原生“缩减栏宽”。自动时沿用内置宽度或现有宽度插件。',480,1600,20,'px',900);
  number('lineHeight','typography','正文行高','正文行距倍数。阅读和编辑视图同时生效，不调整标题行高。',1.2,2.6,.05,'倍',1.45);
  number('paragraphSpacing','typography','阅读段落间距','只调整阅读视图的段落；编辑器空行和光标几何保持原样。',0,64,2,'px',18,{advanced:true});
  number('pagePaddingX','typography','页面左右留白','调整正文页面左右留白，不修改侧栏。',8,100,2,'px',40);
  number('pagePaddingY','typography','页面上下留白','调整正文页面上下留白，不修改侧栏。',0,100,2,'px',32,{advanced:true});
  boolean('headingRail','headings','显示标题竖线','仅控制正文标题前的装饰竖线。');
  boolean('headingLabel','headings','显示标题等级角标','保留纯文本 h1–h6 角标，不写入笔记。');
  const sizes=[1.8,1.5,1.278,1.16,1.07,1];
  const headingColors={light:['#a64750','#95794d','#446c58','#287c8e','#5268b0','#8855a1'],dark:['#ee929c','#e3b16b','#8fc79e','#7dc3d3','#a5b5f1','#c5a0dd']};
  for(let level=1;level<=6;level++){
    number('headingSize'+level,'headings','H'+level+' 字号','相对正文字号的倍数。文件名标题不变。',.8,3.5,.05,'em',sizes[level-1],{level});
    number('headingWeight'+level,'headings','H'+level+' 字重','阅读与编辑模式使用同一字重；实际效果取决于字体支持。',300,900,100,'',level===1?700:500,{level,advanced:true});
    number('headingBefore'+level,'headings','H'+level+' 段前留白','阅读模式使用外边距；编辑模式使用行内留白。',0,96,2,'px',18,{level,advanced:true});
    number('headingAfter'+level,'headings','H'+level+' 段后留白','只作用于此级标题，不增加 Markdown 空行。',0,64,2,'px',18,{level,advanced:true});
    for(const mode of ['light','dark'])color(mode+'Heading'+level,'headings','H'+level+' 颜色',mode,headingColors[mode][level-1],'--tp-h'+level,{level});
  }
  const palette={light:['#faf9f5','#303d36','#697367','#456e59'],dark:['#1c1c1c','#dadada','#b3b3b3','#4f7f64']};
  for(const mode of ['light','dark']){
    color(mode+'Background','colors','页面背景',mode,palette[mode][0],'--background-primary');
    color(mode+'Text','colors','正文颜色',mode,palette[mode][1],'--text-normal');
    color(mode+'Muted','colors','弱化文字',mode,palette[mode][2],'--text-muted');
    color(mode+'Accent','colors','强调色',mode,palette[mode][3],'--text-accent');
  }
  number('sidebarFont','sidebar','侧栏界面字号','搜索、链接、标签、属性与 Git 的界面字号。',11,16,.5,'px',12.5,{defaultValue:12.5});
  boolean('collapseRibbon','sidebar','隐藏左侧功能区','隐藏原生左侧功能区，可通过命令面板打开功能面板或所需工具。关闭后沿用原生外观设置。',false);
  number('sidebarPadding','sidebar','侧栏左右留白','用于工具区及普通结果视图；导航树使用单独留白。',8,24,2,'px',12,{defaultValue:12});
  number('navigationPadding','sidebar','导航左右留白','文件列表与目录共用，不改变原生层级缩进。',12,32,2,'px',24,{defaultValue:24});
  number('fileHeight','files','文件列表高度上限','工具区下方居中；滚动只移动内部条目。',65,95,5,'%',85,{defaultValue:85});
  number('fileFade','files','文件列表渐隐范围','只调整透明度，不影响内边距；0为关闭。',0,64,2,'px',18,{defaultValue:18});
  number('fileFont','files','文件列表字号','只调整文件和文件夹文字。',11,16,.5,'px',12.5,{defaultValue:12.5});
  number('outlineHeight','outline','目录高度上限','工具区下方居中；滚动不推动可视区域。',45,85,5,'%',70,{defaultValue:70});
  number('fadeSize','outline','边缘渐隐范围','只调整透明度，不影响内边距；0为关闭。',0,64,2,'px',18,{defaultValue:18});
  number('outlineFont','outline','目录字号','只调整目录文字，不影响正文。',11,16,.5,'px',12.5,{defaultValue:12.5});
  number('tabWidth','tabs','标签页宽度上限','空间不足仍会缩窄；悬停可查看完整标题。',160,320,10,'px',240,{defaultValue:240});
  boolean('alwaysClose','tabs','始终显示关闭按钮','关闭时仅当前标签、悬停或键盘聚焦时显示。',false);
  boolean('topbarPins','tabs','顶栏显示置顶功能','在顶栏右侧展示前 3 个在功能面板中置顶的快捷入口。',false);
  boolean('focusDefaultParagraph','focus','进入专注时默认段落聚焦','开启正文专注后自动淡化非当前段落。',false);
  boolean('focusDefaultTypewriter','focus','进入专注时默认打字机居中','开启正文专注后自动保持编辑光标靠近屏幕中央。',false);
  number('focusDimOpacity','focus','非当前段落亮度','段落聚焦时非当前段落的不透明度。自动时浅色 0.44、深色 0.38。',0.15,0.75,0.02,'',0.42);
  color('lightSurface','colors','浅色衬底','light','#edf1e8','--tp-quote-bg',{advanced:true});
  color('lightBorder','colors','浅色边线','light','#dce2d8','--background-modifier-border',{advanced:true});
  color('darkSurface','colors','深色衬底','dark','#24282b','--tp-quote-bg',{advanced:true});
  color('darkBorder','colors','深色边线','dark','#33393e','--background-modifier-border',{advanced:true});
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
    if(!GROUPS.some(g=>g.id===group))throw new Error('未知设置分组');
    const result=normalizeSettings(input);const initial=initialSettings();
    for(const f of fields)if(f.group===group)result[f.key]=initial[f.key];return result;
  }
  // null is meaningful for previous installations. Apply the new default only
  // on a clean install or explicit reset, never to an existing color scheme.
  const defaultPalette = 'graphite-white';
  const defaultDarkPalette = 'night-slate';
  function initialSettings(data) {
    const existing = data && (Object.hasOwn(data,'settingsVersion') ||
      fields.some(field=>Object.hasOwn(data,field.key)));
    return existing ? normalizeSettings(data) : applyDarkPalette(applyColorPalette({...DEFAULTS,collapseRibbon:true},defaultPalette),defaultDarkPalette);
  }

  // All selectors are precompiled into styles.css. Empty overrides leave
  // Obsidian's own theme variables available for the matching field.
  function appearanceValues(input) {
    const values = new Map();
    const settings = normalizeSettings(input);
    for (const field of fields) {
      if (!['headings','typography','colors','focus'].includes(field.group)) continue;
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
        const unit = ['px','em'].includes(field.unit) ? field.unit : '';
        values.set(field.key, String(value)+unit);
      }
    }
    return values;
  }

  const lightColorFields=fields.filter(f=>f.type==='color'&&f.mode==='light');
  const darkColorFields=fields.filter(f=>f.type==='color'&&f.mode==='dark');
  function applyColorPalette(input,id){
    const palette=BUILTIN_PALETTES.find(p=>p.id===id);
    if(!palette)throw new Error('配色不存在。');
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
    if(!palette)throw new Error('深色配色不存在。');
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
