# Niflheim

Niflheim 主题与 Niflheim Companion 插件共用一个版本。一次安装即可启用两者并应用共享外观。适用于 Windows 桌面版 Obsidian 1.14.4 及以上，使用默认配置目录 `.obsidian`。

## 新电脑首次安装

1. 安装 Git for Windows 和 Node.js 24 LTS。先用 Obsidian 打开过目标笔记库，再退出 Obsidian。
2. 用有权限的 GitHub 账号打开[私有发布页](https://github.com/kamacheng/Niflheim/releases/latest)，下载并双击 `Setup.cmd`。按 Git 提示登录，选择包含 `.obsidian` 的笔记库根目录。
3. 重新打开 Obsidian。若第三方插件处于受限模式，确认信任后启用 Niflheim Companion。正文优先使用霞鹜文楷，字体需在系统中另装。
4. 安装目录为 `%USERPROFILE%\Niflheim`。其他笔记库可逐个运行这里的 `Install.cmd`，也可将库文件夹拖到脚本上。已自行克隆的电脑直接用克隆目录里的脚本。

也可以手动执行 `git clone https://github.com/kamacheng/Niflheim.git` 后双击 `Install.cmd`。下载的源码 ZIP 可以离线安装，持续更新需要 Git 克隆目录。

## 日常操作

先退出 Obsidian，操作完成后重新打开，避免旧插件仍在写设置。

| 要做的事 | 双击 | 结果 |
| --- | --- | --- |
| 首次安装或重新套用共享外观 | `Install.cmd` | 仅处理选择的库。使用本地克隆中的版本，覆盖共享字段，保留其他设置。 |
| 更新这台电脑 | `Update.cmd` | 获取私有仓库 main 分支，校验版本和文件，再更新 Obsidian 已登记或本机记住且仍启用主题和插件的库。 |
| 把一套外观分享给自己的其他电脑 | `ShareSettings.cmd` | 选择来源库，核对变化的字段，输入 Y 后提交共享预设并推送，再更新本机各库。其他电脑运行 Update.cmd 接收。 |

日常更新保留单独修改过的本地字段，窗口会列出字段名。未单独修改的字段跟随共享预设。个人方案列表和工具栏偏好各视为一个字段。要让某个库完全跟随仓库，先更新再对该库运行 Install.cmd。停用配套插件或切换主题后，该库会被自动更新跳过。

共享设置前建议先更新，再调整并分享。分享会用来源库的整套共享字段更新预设。普通安装和更新不会上传任何本地设置。若 Git 有未提交的源码变更、未推送的提交或分支不一致，自动更新停止，保留现场。

## 数据分界

- Git 仓库包含源码、构建产物、校验清单和 [共享预设](presets/default.json)。预设按字段提取字体、配色、版式、标题、侧栏、标签宽度、个人方案与工具栏偏好。分享前请留意自定义方案名称及置顶命令。
- 每个笔记库保留自己的插件设置，脚本只合并指定字段。安装时启用主题和插件，保留其他插件与 CSS 片段。脚本不读写笔记正文、附件、窗口布局或当前打开的标签。
- 最近文档及访问时间存入 `%LOCALAPPDATA%\Niflheim\history`，按库的绝对路径区分。首次升级从旧 data.json 迁移。本机已有历史时优先沿用。笔记库换路径后会使用独立的记录文件。
- `%LOCALAPPDATA%\Niflheim` 下的 `targets.json` 记录本机目标，`state` 保存上次同步的预设，`backups` 保存改动前的文件和清单。这些都留在本机。原笔记库自身的 Git 历史由原仓库管理。

## 核对与恢复

在克隆目录运行 `node scripts/manage.cjs plan` 可预览本地版本要改的库和数量，不会写入。更新会先检查全部目标并备份待修改文件，写入失败时尝试回滚，遇到并发变化时保留他人修改。手动恢复前退出 Obsidian，对照对应备份的 `inventory.json`，从每项的 `backup` 复制回 `file`。若备份字段为空，表示该文件是本次新增的。

## 开发

安装 Python 3 并确保 Windows 可运行 `python`，或用环境变量 `PYTHON` 指定解释器。仓库根目录运行 `npm ci` 和 `npm test`。仅安装和更新不需要 Python 或 npm 依赖。

- 修改根目录 `VERSION` 后运行 `npm test`，自动统一两个 manifest、npm 元数据并构建 `dist` 和 SHA-256 清单，再执行回归测试。
- 提交源码和本次生成的 `dist`，确认一致后推送 main，并创建同版本的 Git 标签。只分享设置时无需修改软件版本。
- [主题维护与许可](themes/Niflheim/README.md) · [插件说明](plugins/niflheim-companion/README.md)。主题基于 Hung-Su 的 Typomagical 3.2.5，保留 [GPL-3.0 许可](themes/Niflheim/LICENSE)。
