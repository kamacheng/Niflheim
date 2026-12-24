# Niflheim 2.5.0

适用于 Obsidian 桌面版的独立一体化外观与工作区插件。仅安装单个插件即可获得内置浅/深色外观、紧凑顶栏与分屏切换、侧栏精简工具、功能启动器、本机最近文档、沉浸专注模式与图片单击编辑，无需另装外部主题或辅助脚本。

## 核心特性

- **双色系纸感外观**：内置 **8 套浅色纸感配色**（默认石墨白）与 **4 套深色配色**（默认夜幕石板），统一代码块、无边框柔纸底行内代码（霞鹜文楷中文回退）、柔和无影胶囊链接（区分内部/未创建/外部链接，且不误伤 `[0]`、`[&1]` 等纯方括号占位文本）、左侧彩条 Callout、圆角任务复选框与渐变分隔线。
- **紧凑顶栏与分屏适配**：统一顶部导航栏与文档标签，右侧精简保留专注模式、设置与右侧栏切换（全文搜索与功能面板分别通过左侧栏搜索页签和命令面板呼出，避免入口重复）；兼容 Obsidian 隐藏标题栏（无边框窗口），自动为 Windows/macOS 窗口控制区留出安全间距；多栏分屏时自动切换为精简视图切换胶囊；支持按需在顶栏右侧展示最多 3 个置顶快捷命令。
- **侧栏精简与页签显隐管理**：单行 36px 侧栏头部，带当前页签高亮指示条与工具区垂直分隔线；可在「设置 → Niflheim → 工作区 → 侧栏页签显示」中集中开关左右侧栏的内置与第三方插件页签（非破坏性隐藏、自动切换同栏首个可见页签，支持识别停用重开后未打开的插件面板并一键加回侧栏，同时支持跨设备 `profile.json` 同步与一键全部显示）；文件列表、大纲与最近文档均支持平滑边缘渐隐；最近文档提供筛选、刷新与二次确认清空工具条。
- **升级版功能面板**：按「已置顶 / 全部功能」分组展示，支持 Lucide 图标、只读快捷键徽标显示与按快捷键关键词检索。
- **沉浸专注模式**：顶部全宽热区悬停唤出悬浮工具条，支持段落聚焦（深浅色自适应弱化亮度）、打字机居中、大纲随开随关、同分组换页保持专注，以及 `F6` 键盘操作、`Esc` 退出。
- **四页清爽设置中心**：重组为「外观（含浅/深实时预览、双色卡片与折叠单色微调）」「排版（正文与标题装饰置顶、H1–H6 样式折叠）」「工作区（高频行为、侧栏页签管理、专注模式与折叠尺寸微调）」「方案与同步（个人方案、跨设备同步与全局重置）」，去掉开关旁多余重置按钮与状态噪音，顶部展示版本号徽标。

## 安装与启用

1. 在 Obsidian「设置 → 外观」选择默认主题（插件会自动尊重当前的浅色/深色模式选择）。
2. 关闭目标库，将发布包 `dist/Niflheim-2.5.0.zip` 解压到库的 `.obsidian/plugins/` 下（如使用自定义配置目录，请替换 `.obsidian`）。
3. 确认 `.obsidian/plugins/niflheim/` 下直接包含 `manifest.json`、`main.js`、`styles.css` 三个文件。
4. 重新打开库，在「设置 → 第三方插件」启用 **Niflheim**；停用插件即可完整恢复原有外观。

> 正文默认优先使用 Obsidian 原生字体与字号；未指定时默认采用 18 px 字号与本机霞鹜文楷（缺少时自动回退系统字体）。

## 从旧版 `niflheim-companion` 迁移

自 `2.1.0` 起，插件 ID 由 `niflheim-companion` 正式统一为 `niflheim`。迁移步骤：

1. 关闭目标库，将 `.obsidian/plugins/niflheim-companion/` 中的 `data.json`（及已有的 `profile.json`）复制到 `.obsidian/plugins/niflheim/`。
2. 放入新版本的 `manifest.json`、`main.js`、`styles.css`。
3. 在 `.obsidian/community-plugins.json` 中移除 `niflheim-companion` 并启用 `niflheim`，随后删除旧目录避免重复加载。

## 数据存放与跨设备同步

| 内容 | 存放位置 | 说明 |
| --- | --- | --- |
| 插件程序与内置样式 | `.obsidian/plugins/niflheim/` 三文件 | 整体替换即可更新 |
| 可选跨设备快照 | 插件目录的 `profile.json` | 仅含外观、个人方案、置顶命令与偏好，主动写入才生成 |
| 本机工作设置 | 插件目录的 `data.json` | 建议在 `.gitignore` 中忽略，仅留本地 |
| 最近文档历史 | Windows: `%LOCALAPPDATA%\Niflheim\history\`<br>macOS: `~/Library/Application Support/Niflheim/history/`<br>Linux: `$XDG_STATE_HOME/Niflheim/history/` | 按库路径独立保存，不进入安装包与 `profile.json` |

在「设置 → Niflheim → 方案与同步」中可手动「写入同步文件」或「应用同步文件」，通过自有 Git/同步盘同步 `profile.json` 即可。

## 本地开发与架构

源码位于 `src/` 与 `styles/`，由 `build.cjs` 与 `scripts/overrides.cjs` 零外部构建依赖直接装配为 `dist/niflheim/` 三文件：

- `src/plugin.js`：插件生命周期、设置与快照持久化、顶栏/标签/菜单协调。
- `src/sidebar-controller.js`：侧栏头部、紧凑导航工具条、渐隐滚动、自动定位与图片编辑绑定。
- `src/workspace-helpers.js`：顶栏宽度计算、渐隐状态、可见文件追踪、整标签拖拽重排。
- `src/focus-mode.js`：专注模式状态机、CM6 段落装饰、打字机居中与大纲联动。
- `src/settings-model.js` / `src/settings-ui.js`：设置数据模型、配色预设与四页设置界面。
- `src/launcher-ui.js` / `src/toolbar-model.js`：功能启动器与快捷键格式化/检索模型。
- `src/recent-documents.js` / `src/shared-profile.js`：本机最近文档视图与跨设备快照读写。

常用命令（需要 Node.js 20.19+ / 22.13+ / 24+）：

```powershell
# 安装测试依赖（仅首次）
npm ci

# 构建插件产物到 dist/niflheim/
npm run build

# 运行全量自动化测试（自动先执行构建）
npm test

# 一键同步到指定本地 Obsidian 库（仅更新三文件，不触碰 data.json / profile.json）
node scripts/deploy-local.cjs --vault "D:\_obsidian_vault\Yue_Doc"

# 生成发布 ZIP（dist/Niflheim-<version>.zip）
pwsh -NoProfile -File .\scripts\pack.ps1
```
