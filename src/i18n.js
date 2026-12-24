/* Host-synced bilingual catalog (zh-CN / en). No network I/O or separate language override. */
const NiflheimI18n = (() => {
  const ENGLISH = Object.freeze({
    // Pages & top-level settings
    '外观': 'Appearance',
    '排版': 'Typography',
    '工作区': 'Workspace',
    '方案与同步': 'Presets & sync',
    'Niflheim 外观与工作区': 'Niflheim appearance and workspace',
    '内置双色纸感配色、紧凑顶栏与标签、侧栏页签管理、正文专注与个人方案。': 'Built-in paper-toned palettes, compact header and tabs, sidebar tab visibility, focus mode, and personal presets.',
    '外观与布局设置分类': 'Appearance and layout settings categories',
    'Niflheim 设置：{message}': 'Niflheim settings: {message}',

    // Palettes & live preview
    '预览 · {mode} · {name}': 'Preview · {mode} · {name}',
    '浅色': 'Light',
    '深色': 'Dark',
    '看浅色': 'View light',
    '看深色': 'View dark',
    '文档主标题': 'Document title',
    '粗体强调': 'Bold text',
    '与正文，含 ': ' and body text with ',
    '行内代码': 'inline code',
    ' 与 ': ' and ',
    '内部链接': 'internal link',
    '。': '.',
    '引用块与代码块共用柔和纸面衬底。': 'Quotes and code blocks share a soft paper surface.',
    '基础配色': 'Base theme',
    '自定义': 'Custom',
    ' · 正在保存…': ' · Saving…',
    ' · 保存失败，请重试': ' · Save failed, retry',
    'Niflheim 配色保存失败：{message}': 'Failed to save Niflheim palette: {message}',
    '内置亮色配色': 'Built-in light palettes',
    '浅色配色': 'Light palettes',
    '恢复石墨白': 'Reset to Graphite white',
    '内置深色配色': 'Built-in dark palettes',
    '深色配色': 'Dark palettes',
    '恢复夜石': 'Reset to Night slate',
    '应用{heading}：{name}{desc}': 'Apply {heading}: {name}{desc}',
    '（{text}）': ' ({text})',

    // Built-in palette names & descriptions
    '雾松': 'Mist pine',
    '暖白 × 松绿 · 接近原来的暖白底色。': 'Warm white and pine green, close to the original warm paper tint.',
    '月白': 'Moon blue',
    '冷白 × 雾蓝 · 清晰理性，更像一张干净的工作纸。': 'Cool white and mist blue, crisp like clean desk paper.',
    '苔原': 'Moss field',
    '浅苔 × 橄榄绿 · 整体偏自然，弱化冷暖跳色。': 'Soft moss and olive green with balanced warmth.',
    '旧纸': 'Old paper',
    '米纸 × 烟棕 · 暖调最明显，偏书页与手稿气质。': 'Cream paper and sepia brown with a book-page feel.',
    '玫瑰灰': 'Rose ash',
    '粉白 × 灰玫瑰 · 低饱和暖色，柔和但不甜腻。': 'Blush white and dusty rose with muted warmth.',
    '鸢尾': 'Iris mist',
    '浅紫白 × 灰紫 · 安静而有辨识度，强调细腻层次。': 'Pale lilac and muted violet with subtle contrast.',
    '雨后青': 'Rain jade',
    '浅青白 × 青玉 · 比松绿更清凉，留白显得轻盈。': 'Pale cyan and jade, cooler and airy.',
    '石墨白': 'Graphite white',
    '中性白 × 石墨 · 减少颜色存在感，依靠明暗和字重区分。': 'Neutral white and graphite, relying on tone and weight.',
    '夜石': 'Night slate',
    '炭石 × 灰蓝 · 石墨白的深色孪生，沉静耐读。': 'Charcoal and slate blue, dark twin of Graphite white.',
    '墨松': 'Ink pine',
    '深墨 × 松青 · 雾松的深色孪生，温和自然。': 'Deep ink and pine teal, dark twin of Mist pine.',
    '暖炭': 'Warm charcoal',
    '烟炭 × 琥珀 · 旧纸的深色孪生，偏书房夜读感。': 'Smoky charcoal and amber, dark twin of Old paper.',
    '深靛': 'Deep indigo',
    '夜靛 × 雾蓝 · 月白的深色孪生，清朗克制。': 'Night indigo and mist blue, dark twin of Moon blue.',

    // Settings sections, fields & controls
    '单色微调（浅色／深色）': 'Fine-tune colors (light / dark)',
    '恢复单色微调': 'Reset color overrides',
    '本组恢复石墨白和夜石深色，保留标题颜色。': 'Restores Graphite white and Night slate while keeping heading colors.',
    '恢复本组配色': 'Reset colors',
    '编辑的配色模式': 'Palette mode to edit',
    '选择要微调浅色还是深色，不切换当前应用主题。': 'Choose light or dark values to edit without switching your active theme.',
    '正文': 'Body text',
    '恢复本组': 'Reset group',
    '字体与正文字号': 'Font and base size',
    '未指定时默认霞鹜文楷 · 18 px': 'Defaults to LXGW WenKai at 18 px when unset.',
    '原生外观设置': 'Open Appearance settings',
    '更多排版微调': 'More typography options',
    '标题': 'Headings',
    '恢复 H1–H6 排版与浅／深色颜色，以及标题装饰。': 'Restores H1–H6 typography, light and dark colors, and heading decorations.',
    '自定义 H1–H6 样式': 'Customize H1–H6 styles',
    'H{level} 标题': 'H{level} heading',
    '字重与段距': 'Weight and spacing',
    '高级设置': 'Advanced settings',
    '导航与专注': 'Navigation and focus',
    '专注模式：顶缘悬停或 F6 呼出控制条，Esc 退出': 'Focus mode: hover top edge or press F6 for controls, Esc to exit.',
    '恢复专注默认': 'Reset focus defaults',
    '高级微调（尺寸、渐隐与顶栏）': 'Advanced sizing, fades, and header',
    '恢复下方微调默认值': 'Reset advanced sizing defaults',
    '恢复默认': 'Reset defaults',
    '顶栏与标签': 'Header and tabs',
    '侧栏与导航': 'Sidebar and navigation',
    '文件列表': 'Files',
    '大纲目录': 'Outline',
    '侧栏页签显示': 'Sidebar tab visibility',
    '全部显示': 'Show all',
    '全部显示（已隐藏 {count}）': 'Show all ({count} hidden)',
    '左侧栏': 'Left sidebar',
    '右侧栏': 'Right sidebar',
    '未在侧栏打开（开启即加入）': 'Not in sidebar (toggle to add)',
    '已保存的隐藏项（未启用）': 'Saved hidden tabs (inactive)',
    '未检测到侧栏面板，展开左右侧栏后自动同步。': 'No sidebar panels detected yet. Expand a sidebar to sync.',
    '插件': 'Plugin',
    '内置': 'Built-in',
    '第三方插件': 'Plugin',
    '{source} · 加入左侧栏': '{source} · Add to left sidebar',
    '{source} · 加入右侧栏': '{source} · Add to right sidebar',
    '显示侧栏页签：{title}（{type}）': 'Show sidebar tab: {title} ({type})',
    '自动定位当前文件': 'Auto-reveal active file',
    '跟随当前章节': 'Follow active heading',
    '切换文档时在文件列表自动定位': 'Automatically reveal the active note in the file explorer.',
    '移动光标时大纲跟随当前章节': 'Keep the outline synced with the current heading.',
    '（仅控制第 {index}/{count} 个视图）': ' (controls view {index} of {count})',
    '需先启用并打开文件列表面板': 'Enable and open the Files panel first.',
    '需先启用并打开大纲面板': 'Enable and open the Outline panel first.',
    '滑块': ' slider',
    '精确数值': ' exact value',
    '颜色选择器': ' color picker',
    'HEX 色值': ' HEX color value',
    '请输入有效数字。': 'Enter a valid number.',
    '请输入范围 {min}–{max} 内的有效数字。': 'Enter a number between {min} and {max}.',
    '不限': 'any',
    '默认': 'Default',
    '请输入 #RRGGBB 或 #RGB 格式的颜色。': 'Enter a color in #RRGGBB or #RGB format.',
    '自动': 'Auto',
    '恢复': 'Reset',
    '恢复{label}默认值': 'Reset {label} to default',

    // Field labels, descriptions & units
    '阅读列宽': 'Readable line width',
    '需开启原生“缩减栏宽”': 'Requires Readable line length in Appearance settings.',
    '正文行高': 'Line height',
    '阅读与编辑视图同步生效': 'Applies to both reading and editing views.',
    '倍': '×',
    '阅读段落间距': 'Paragraph spacing',
    '仅作用于阅读视图': 'Applies to reading view only.',
    '页面左右留白': 'Horizontal page padding',
    '页面上下留白': 'Vertical page padding',
    '正文元素样式': 'Prose elements',
    '可按需独立开关 5 类正文纸感元素，关闭后还原 Obsidian 原生样式。': 'Toggle each paper-styled prose element individually; disabling restores native Obsidian styling.',
    '代码块纸感': 'Paper-styled code blocks',
    '柔和纸面衬底、完整细边框与轻量化语言角标': 'Soft paper surface, subtle full border, and quiet language label.',
    '行内代码胶囊': 'Inline code pills',
    '柔和底色与青灰字色，保持行高稳定': 'Soft tinted background and ink color with steady line height.',
    'Callout 轻竖线': 'Callout accent rail',
    '柔和纸面衬底与 3px 低饱和语义竖线，与引用块协同': 'Soft paper surface with a 3px low-saturation semantic rail matching blockquotes.',
    '方圆任务复选框': 'Rounded task checkboxes',
    '4px 圆角方框与柔和完成态': '4px rounded square checkboxes with muted completed items.',
    '渐隐细分割线': 'Subtle faded dividers',
    '1px 两端渐隐水平分割线': '1px horizontal rule that fades softly at both ends.',
    '标题装饰竖线': 'Heading accent bar',
    '标题等级角标': 'Heading level badge',
    '显示 h1–h6 轻角标，不写入正文': 'Show subtle h1–h6 badges without modifying notes.',
    '相对正文字号倍数': 'Relative to base font size.',
    'H1 字号': 'H1 size',
    'H2 字号': 'H2 size',
    'H3 字号': 'H3 size',
    'H4 字号': 'H4 size',
    'H5 字号': 'H5 size',
    'H6 字号': 'H6 size',
    'H1 字重': 'H1 weight',
    'H2 字重': 'H2 weight',
    'H3 字重': 'H3 weight',
    'H4 字重': 'H4 weight',
    'H5 字重': 'H5 weight',
    'H6 字重': 'H6 weight',
    'H1 段前留白': 'H1 space before',
    'H2 段前留白': 'H2 space before',
    'H3 段前留白': 'H3 space before',
    'H4 段前留白': 'H4 space before',
    'H5 段前留白': 'H5 space before',
    'H6 段前留白': 'H6 space before',
    'H1 段后留白': 'H1 space after',
    'H2 段后留白': 'H2 space after',
    'H3 段后留白': 'H3 space after',
    'H4 段后留白': 'H4 space after',
    'H5 段后留白': 'H5 space after',
    'H6 段后留白': 'H6 space after',
    'H1 颜色': 'H1 color',
    'H2 颜色': 'H2 color',
    'H3 颜色': 'H3 color',
    'H4 颜色': 'H4 color',
    'H5 颜色': 'H5 color',
    'H6 颜色': 'H6 color',
    '页面背景': 'Page background',
    '正文颜色': 'Body text color',
    '弱化文字': 'Muted text color',
    '强调色': 'Accent color',
    '浅色衬底': 'Light surface',
    '浅色边线': 'Light border',
    '深色衬底': 'Dark surface',
    '深色边线': 'Dark border',
    '侧栏界面字号': 'Sidebar UI font size',
    '侧栏左右留白': 'Sidebar horizontal padding',
    '导航左右留白': 'Navigation horizontal padding',
    '文件列表与大纲共用': 'Shared by Files and Outline.',
    '文件列表高度上限': 'Files max height',
    '文件列表渐隐范围': 'Files edge fade',
    '0 为关闭': 'Set to 0 to disable.',
    '文件列表字号': 'Files font size',
    '大纲高度上限': 'Outline max height',
    '大纲渐隐范围': 'Outline edge fade',
    '大纲字号': 'Outline font size',
    '标签页宽度上限': 'Tab max width',
    '顶栏显示置顶功能': 'Show pinned commands in header',
    '展示前 3 个在功能面板置顶的命令': 'Display the first 3 commands pinned in the launcher.',
    '专注默认段落聚焦': 'Enable paragraph focus by default',
    '进入专注后自动淡化非当前段落': 'Dim surrounding paragraphs when entering focus mode.',
    '专注默认打字机居中': 'Enable typewriter centering by default',
    '编辑光标保持靠近屏幕中央': 'Keep the active cursor near the vertical center.',
    '非当前段落亮度': 'Dimmed paragraph opacity',
    '自动：浅色 0.44 / 深色 0.38': 'Auto: 0.44 in light mode / 0.38 in dark mode.',

    // Presets, sync & reset all
    '恢复全部外观设置': 'Reset all appearance settings',
    '恢复石墨白和默认布局，保留已保存的个人方案及原生外观设置。': 'Restores Graphite white and default layout while keeping saved presets and native Obsidian appearance.',
    '确定恢复全部插件设置？': 'Reset all plugin settings to defaults?',
    '全部恢复…': 'Reset all…',
    '确认恢复全部': 'Confirm reset all',
    '已恢复插件默认设置，个人方案已保留。': 'Plugin defaults restored. Personal presets were kept.',
    '取消': 'Cancel',
    '跨设备同步': 'Cross-device sync',
    '同步文件（profile.json）': 'Sync file (profile.json)',
    '通过自有 Git 或同步盘同步配色、方案与侧栏显隐': 'Sync palettes, presets, and sidebar visibility through your own Git or sync tool.',
    '将当前设置写入同步文件？已有的同步文件会被替换。': 'Write current settings to profile.json? The existing sync file will be replaced.',
    '应用同步文件？本地外观、个人方案和工具栏偏好会被替换。': 'Apply profile.json? Local appearance, presets, and toolbar preferences will be replaced.',
    '写入同步文件': 'Write sync file',
    '应用同步文件': 'Apply sync file',
    '确认': 'Confirm',
    '已写入 profile.json，等待你的同步工具传递。': 'Saved profile.json. Let your sync tool propagate it.',
    '已应用同步外观。': 'Applied settings from profile.json.',
    '个人方案': 'Personal presets',
    '保存当前设置': 'Save current settings',
    '输入方案名称': 'Enter preset name',
    '新方案名称': 'New preset name',
    '保存方案': 'Save preset',
    '个人方案已保存。': 'Preset saved.',
    '已有方案': 'Saved presets',
    '已保存的个人方案': 'Saved personal presets',
    '应用方案': 'Apply preset',
    '个人方案已应用。': 'Preset applied.',
    '删除方案…': 'Delete preset…',
    '确定永久删除“{name}”？当前已应用的设置不受影响。': 'Permanently delete "{name}"? Active settings will not change.',
    '确认删除': 'Confirm delete',
    '个人方案已删除。': 'Preset deleted.',
    '暂无个人方案': 'No presets saved',

    // Plugin runtime, commands, topbar & menus
    '同步文件与本地外观均有改动。已保留本地设置，可在「个人方案」中选择要使用的版本。': 'Both profile.json and local settings changed. Kept local settings; choose a version in Presets & sync.',
    '无法应用外观同步文件。已保留本地设置，请检查 profile.json。': 'Could not apply profile.json. Kept local settings; please inspect the file.',
    '打开最近文档': 'Open recent documents',
    '清空最近文档': 'Clear recent documents',
    '已清空当前库的最近文档记录。': 'Cleared recent documents for this vault.',
    '打开外观与布局设置': 'Open appearance and layout settings',
    '打开功能面板': 'Open function launcher',
    '切换正文专注（F6 操作／Escape 退出）': 'Toggle focus mode (F6 controls / Esc to exit)',
    '切换专注中的段落聚焦': 'Toggle paragraph focus in focus mode',
    '切换专注中的右侧大纲': 'Toggle right outline in focus mode',
    '切换专注中的打字机居中': 'Toggle typewriter centering in focus mode',
    '最近文档页签未能打开，可从命令面板重试。': 'Could not open Recent documents. Retry from the command palette.',
    '设置页已重新加载，请重新打开后再修改。': 'Settings reloaded. Reopen settings to continue editing.',
    '本机历史未迁移，请检查存储权限后重新加载插件。': 'Local history migration is pending. Check storage permissions and reload the plugin.',
    '最多置顶30个功能，请先取消不需要的置顶。': 'Up to 30 pinned commands allowed. Unpin one first.',
    '最多隐藏 60 个侧栏页签，请先恢复部分页签。': 'Up to 60 hidden sidebar tabs allowed. Restore some first.',
    '未知设置项': 'Unknown setting key.',
    '未知设置分组': 'Unknown settings group.',
    '配色不存在。': 'Palette not found.',
    '深色配色不存在。': 'Dark palette not found.',
    '请输入1–60字的方案名称。': 'Enter a preset name between 1 and 60 characters.',
    '已有同名方案，请使用不同名称。': 'A preset with this name already exists.',
    '最多保存30个方案，请先删除不需要的方案。': 'Up to 30 presets allowed. Delete one first.',
    '方案不存在。': 'Preset not found.',
    '该功能当前不可用，请检查插件启用状态或当前文档。': 'This action is currently unavailable. Check the plugin state or active note.',
    '原生工具带入口': 'Ribbon action',
    '该插件入口已移除。': 'This ribbon action is no longer available.',
    '暂不可用的置顶功能': 'Unavailable pinned action',
    '{id} · 可取消置顶': '{id} · Can be unpinned',
    '全局导航与文档标签': 'Global navigation and document tabs',
    '收起／显示左侧栏': 'Toggle left sidebar',
    '切换知识库': 'Switch vault',
    '正文专注（F6 显示操作／Escape 退出）': 'Focus mode (F6 controls / Esc to exit)',
    'Obsidian 设置': 'Obsidian settings',
    '设置': 'Settings',
    '收起／显示右侧栏': 'Toggle right sidebar',
    '切换文档': 'Switch note',
    '{title} · {count} 个分屏': '{title} · {count} panes',
    '快速切换文档': 'Quick switcher',
    '无法打开该知识库，请从“管理仓库”检查路径。': 'Could not open that vault. Check its path in Manage vaults.',
    '管理仓库…': 'Manage vaults…',

    // Launcher modal
    '搜索功能、命令或快捷键…': 'Search actions, commands, or hotkeys…',
    '搜索功能': 'Search actions',
    '取消置顶': 'Unpin',
    '置顶': 'Pin',
    '{action}：{label}': '{action}: {label}',
    '已置顶': 'Pinned',
    '全部功能': 'All actions',
    '没有匹配的功能': 'No matching actions',
    '功能执行失败：{message}': 'Action failed: {message}',
    '置顶保存失败：{message}': 'Could not save pin: {message}',

    // Focus mode
    '正文专注已开启 · 移至顶缘或按 F6 操作，Esc 退出': 'Focus mode active · Hover top edge or press F6 for controls, Esc to exit',
    '专注工具（F6）': 'Focus controls (F6)',
    '段落聚焦': 'Paragraph focus',
    '打字机居中滚动': 'Typewriter scrolling',
    '显示／隐藏右侧大纲': 'Toggle right outline',
    '退出专注（Escape）': 'Exit focus mode (Esc)',
    '请先在原生右侧栏打开大纲，再使用专注大纲。': 'Open Outline in the right sidebar first to use focus outline.',
    '无法显示原生大纲：{message}': 'Could not show outline: {message}',

    // Sidebar & known view titles
    '搜索': 'Search',
    '书签': 'Bookmarks',
    '标签': 'Tags',
    '大纲': 'Outline',
    '反向链接': 'Backlinks',
    '出链': 'Outgoing links',
    '全部属性': 'All properties',
    '当前笔记属性': 'File properties',
    '局部关系图谱': 'Local graph',
    '最近文档': 'Recent documents',
    'Git 源码管理': 'Git source control',
    'Git 历史记录': 'Git history',
    'Git 差异': 'Git diff',
    '查看当前文档的 Git 差异': 'View Git diff for current note',
    '当前无法自动加入该侧栏面板，请尝试从命令面板打开。': 'Could not add this panel to the sidebar automatically. Open it from the command palette.',
    '该视图依赖特定文档上下文，无法直接加入侧栏。': 'This view requires a note context and cannot be added directly to the sidebar.',
    '筛选最近文档': 'Filter recent documents',
    '刷新最近文档': 'Refresh recent documents',
    '筛选文件列表': 'Filter files',
    '筛选大纲': 'Filter outline',

    // Recent documents
    '时间未记录': 'Time unknown',
    '无法识别本机仓库目录': 'Could not determine local vault directory.',
    '本机存储目录必须为绝对路径': 'Local storage directory must be an absolute path.',
    '最近文档格式无效': 'Invalid recent documents format.',
    '当前版本不支持本机存储接口': 'This Obsidian version does not expose local storage.',
    '最近文档已由其他实例修改': 'Recent documents were modified by another instance.',
    '最近文档未迁移，已保留旧设置。请检查本机历史文件及权限后重新加载插件。': 'Recent documents were not migrated. Kept legacy data; check local history permissions and reload.',
    '本机最近文档无法读取，暂时仅在内存中记录。请检查文件及权限后重新加载插件。': 'Could not read local recent documents; tracking in memory only until reloaded.',
    '最近文档已在本机保存，旧设置中的记录将在下次加载时重试清理。': 'Recent documents saved locally; legacy cleanup will retry on next load.',
    '最近文档未能保存，下次访问时会重试。': 'Could not save recent documents; will retry on next visit.',
    '左侧栏暂不可用': 'Left sidebar is currently unavailable.',
    '筛选最近文档…': 'Filter recent documents…',
    '确定清空当前库的最近文档记录？（不删除任何笔记文件）': 'Clear recent documents for this vault? No notes will be deleted.',
    '确认清空': 'Confirm clear',
    '最近打开的文档，最新在前': 'Recently opened documents, newest first',
    '打开文档后会显示在这里': 'Opened notes will appear here',
    '没有匹配的最近文档': 'No matching recent documents',
    '无法打开文档，请检查文件是否仍然存在。': 'Could not open note. Verify the file still exists.',
    '{path}，上次打开：{time}': '{path}, last opened: {time}',
    '根目录': 'Vault root',

    // Shared profile
    '同步文件格式或版本不匹配，已保留本地设置。': 'Sync file format or schema mismatch. Kept local settings.',
    '无法读取 profile.json。请先检查文件格式或同步冲突。': 'Could not read profile.json. Check file syntax or sync conflicts.',
    '插件已停用。': 'Plugin is unloaded.',
    '读取期间本地设置发生了变化。已保留本地修改，请重新确认。': 'Local settings changed while reading profile.json. Kept local edits; please retry.',
    '应用期间本地设置发生了变化。已保留最新的本地修改。': 'Local settings changed while applying profile.json. Kept latest local edits.',
    '请先检查本机设置和历史记录。': 'Check local settings and history state first.',
    '同步文件写入校验失败，请检查文件。': 'Verification failed after writing profile.json. Please inspect the file.',
    '当前库中没有 profile.json。': 'No profile.json found in this vault.'
  });

  const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let language = 'zh-CN';

  function languageForObsidian(code) {
    return /^zh(?:[-_]|$)/i.test(String(code || '')) ? 'zh-CN' : 'en';
  }

  function getLanguage() {
    return language;
  }

  function setLanguage(next) {
    language = next === 'en' ? 'en' : 'zh-CN';
    return language;
  }

  function syncLanguage(obsidian, doc = typeof document !== 'undefined' ? document : null) {
    if (obsidian?.requireApiVersion?.('1.8.7') && typeof obsidian.getLanguage === 'function') {
      return setLanguage(languageForObsidian(obsidian.getLanguage()));
    }
    const htmlLang = doc?.documentElement?.lang;
    if (typeof htmlLang === 'string' && htmlLang.trim()) {
      return setLanguage(languageForObsidian(htmlLang));
    }
    return language;
  }

  function interpolate(text, values) {
    if (!values) return text;
    return text.replace(/\{(\w+)\}/g, (match, key) => (values[key] === undefined ? match : String(values[key])));
  }

  function t(key, values) {
    const raw = language === 'en' && Object.hasOwn(ENGLISH, key) ? ENGLISH[key] : String(key);
    return interpolate(raw, values);
  }

  function formatRecentTime(value, now = Date.now()) {
    if (!Number.isFinite(value) || value <= 0 || value > 8640000000000000) return t('时间未记录');
    const date = new Date(value), today = new Date(now), yesterday = new Date(now);
    yesterday.setDate(today.getDate() - 1);
    const sameDay = other => date.getFullYear() === other.getFullYear() && date.getMonth() === other.getMonth() && date.getDate() === other.getDate();
    const hm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    if (language === 'en') {
      if (sameDay(today)) return `Today ${hm}`;
      if (sameDay(yesterday)) return `Yesterday ${hm}`;
      const md = `${EN_MONTHS[date.getMonth()]} ${date.getDate()}`;
      return date.getFullYear() === today.getFullYear() ? `${md}, ${hm}` : `${md}, ${date.getFullYear()} ${hm}`;
    }
    const day = sameDay(today) ? '今天' : sameDay(yesterday) ? '昨天' : `${date.getFullYear() === today.getFullYear() ? '' : date.getFullYear() + '年'}${date.getMonth() + 1}月${date.getDate()}日`;
    return `${day} ${hm}`;
  }

  return { ENGLISH, getLanguage, setLanguage, languageForObsidian, syncLanguage, t, formatRecentTime };
})();
module.exports = NiflheimI18n;
