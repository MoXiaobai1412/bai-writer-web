# 小白写作 · Web 4.2.1

在自己的电脑上写作、管理人物与设定、整理长篇小说，并把选中的章节导出为离线阅读文件。这个仓库提供 Web 前端、Node.js 服务端和 AI Skill。Windows 和 Android 客户端从发行页下载。

[本机安装](#本机安装) · [界面预览](#界面预览) · [服务器部署](deploy/DEPLOY.md) · [AI Skill](skills/bai-writer/SKILL.md)

![《雾港来信》的章节目录、正文与写作侧栏](deploy/images/editor.jpg)

## 客户端下载

**[打开 GitHub 最新发行页](https://github.com/MoXiaobai1412/bai-writer-web/releases/latest)**，展开页面底部的 **Assets**。Windows 请下载带 Windows-x64 的 ZIP，完整解压后运行「小白写作.exe」。Android 8+ 请下载 APK，当前使用调试签名。Source code 压缩包用于自部署。

| 平台 | 当前版本 | 备用入口 |
| --- | --- | --- |
| Windows x64 | [下载 ZIP](https://github.com/MoXiaobai1412/bai-writer-web/releases/download/v4.2.1/bai-writer-Windows-x64-4.2.1.zip) | [从最新发行版下载](https://github.com/MoXiaobai1412/bai-writer-web/releases/latest/download/bai-writer-Windows-x64-4.2.1.zip) |
| Android | [下载 APK](https://github.com/MoXiaobai1412/bai-writer-web/releases/download/v4.2.1/bai-writer-Android-4.2.1.apk) | [从最新发行版下载](https://github.com/MoXiaobai1412/bai-writer-web/releases/latest/download/bai-writer-Android-4.2.1.apk) |

直链显示 404 时，请从[指定版本发行页](https://github.com/MoXiaobai1412/bai-writer-web/releases/tag/v4.2.1)手动选择附件。已安装 GitHub CLI 的用户也可以在空目录运行以下命令，Android 用户把 ZIP 文件名换成表中的 APK 文件名。

```powershell
gh release download v4.2.1 --repo MoXiaobai1412/bai-writer-web --pattern "bai-writer-Windows-x64-4.2.1.zip" --pattern "SHA256SUMS.txt"
Get-FileHash ".\bai-writer-Windows-x64-4.2.1.zip" -Algorithm SHA256
Get-Content ".\SHA256SUMS.txt"
```

解压或安装之前，核对同名文件的 SHA-256。仅使用网页的用户可跳过客户端安装。

## 本机安装

### 复制给 AI Agent

将下面整段发给能操作本机终端的 Agent。默认只允许本机访问。如果已有远程站点，只想连接 Windows 客户端，请直接看下方的账号绑定步骤。

```text
请在我的 Windows 电脑上部署并调试小白写作，完成本地服务、桌面快捷启动和 Windows 客户端绑定指导。仓库 https://github.com/MoXiaobai1412/bai-writer-web 。请直接执行可验证的步骤，遇到需要我输入密码的界面时让我自己操作。

1. 检查 Windows 版本和架构、内存、可用磁盘、目标目录写权限、Git、Node.js、node:sqlite、8787 端口及已有进程、已有数据和启动项。报告实际情况。Windows 客户端是 x64 版。缺依赖时说明安装来源和所需权限，优先使用已兼容的环境，不替换其他项目的 Node.js。
2. 阅读仓库 README。首次安装用当前用户可写的非同步目录，例如 %LOCALAPPDATA%\BaiWriter\web，拉取公开源码。已有安装先识别程序和工作目录，备份代码与完整数据，保留原配置、密钥及本地修改。不要覆盖已有数据，不要停止无关进程。若端口冲突，复用已验证的小白写作服务或选空闲端口，并在后续步骤统一使用实际端口。
3. 以仓库根目录为工作目录，显式指定 HOST=127.0.0.1 和 PORT，使用支持 node:sqlite 的 Node.js 22.22.x 运行 node server/server.js。仅本机使用，不开公网端口。检查首页、静态文件、未登录 API 的 401、浏览器控制台与日志。启动异常先定位原因并修复，再重新验证。不要输出密钥、密码、令牌、连接码或作品内容。
4. 创建可重复运行的本地启动脚本，并在系统实际桌面目录创建“小白写作”快捷方式。使用绝对路径并正确处理中文和空格，固定工作目录，后台隐藏运行，分开保存标准输出和错误日志。先检查服务，已运行时复用，其他程序占用端口时给出提示。等待服务可用再打开浏览器或客户端，超时提示日志位置。双击两次验证不会重复启动服务。
5. 建议将本地服务设为当前用户登录后自动启动。先问我是否启用，得到同意后再将仅启动服务的快捷方式放入当前用户启动文件夹，避免自动弹网页或重复添加任务。告知取消方法。即使我选择不启用，也保留桌面快捷方式。
6. 打开实际本机网址，指导我在网页注册或登录。按需从官方 Releases 获取 Windows x64 ZIP，校验 SHA256SUMS.txt 后完整解压到独立目录并启动。带我从网页设置复制站点，使用本机根地址和同一网页账号登录 Windows，或者在本人设备上使用短期连接码。密码和连接码由我亲自输入，不通过对话收集。
7. 在我同意后用单独的测试作品做网页与 Windows 双向同步测试，确认刷新和重启后仍能读取。不要更改已有作品。最后列出实际地址、版本、目录、日志、桌面入口、自启动状态、停止及重启方法、数据备份与回滚步骤，区分已验证和仍需手动完成的项目。
```

### 手动运行与调试

安装支持内置 SQLite 的 Node.js 22.22.x 和 Git。首次安装在 PowerShell 中运行以下命令。已有部署请在原工作目录启动，避免生成另一套数据库。

```powershell
$root = Join-Path $env:LOCALAPPDATA 'BaiWriter\web'
git clone https://github.com/MoXiaobai1412/bai-writer-web.git "$root"
Set-Location -LiteralPath $root
node --version
node -e "require('node:sqlite')"
$env:HOST = '127.0.0.1'
$env:PORT = '8787'
node server/server.js
```

打开 [本机工作台](http://127.0.0.1:8787)。手动运行时保留终端窗口，按 Ctrl+C 停止服务。另开 PowerShell 窗口可检查服务。

```powershell
curl.exe -s -o NUL -w "%{http_code}" http://127.0.0.1:8787/
curl.exe -s -o NUL -w "%{http_code}" http://127.0.0.1:8787/api/items
```

首页预期返回 200，未携带凭据的 API 请求预期返回 401。遇到 EADDRINUSE 时先用 `Get-NetTCPConnection -LocalPort 8787` 检查占用。出现空书架时核对站点、账号、启动目录和原来的 data 目录。升级前停止自己的服务，备份整个 data 目录，包括数据库、备份和密钥。不要把 data 放进仓库或公开下载目录。

### Windows 绑定网页账号

1. 在网页注册或登录。打开设置，复制当前站点根地址，默认是 `http://127.0.0.1:8787`。
2. 启动 Windows 客户端，填写「站点、账号、密码」，点击「登录写作工作台」。也可以在网页设置生成连接码，在客户端选择「使用连接码」。连接码仅限本人使用，10 分钟内最多使用两次。
3. 核对两端的作品，试着在网页新建一篇测试章节，等同步完成后在 Windows 修改一句，再回网页确认。
4. 本地服务必须保持运行。若启用了启动文件夹方案，按 Win+R 输入 `shell:startup`，移除小白写作的启动快捷方式即可取消自启动。

手机上的 127.0.0.1 指向手机本身。需要多设备共享时，请按[服务器部署指南](deploy/DEPLOY.md)配置可访问的 HTTPS 站点。

## 界面预览

以下截图来自临时示例作品《雾港来信》。点击图片查看原图。

| 书架与章节 | 资料库与人物档案 |
| --- | --- |
| ![作品书架](deploy/images/shelf.jpg) | ![人物资料](deploy/images/library.jpg) |
| **资料模板** | **故事地图** |
| ![资料模板](deploy/images/templates.jpg) | ![故事地图](deploy/images/map.jpg) |
| **多选导出** | **HTML 阅读设置** |
| ![选择章节和资料](deploy/images/export.jpg) | ![目录、字体与背景设置](deploy/images/reading.jpg) |

![离线阅读预览](deploy/images/preview.jpg)

## 让 AI Agent 部署到服务器

> 请在我授权的服务器上阅读 https://github.com/MoXiaobai1412/bai-writer-web/blob/main/deploy/DEPLOY.md ，先确认我的域名、DNS、端口占用、现有反代和数据目录，选择安全的新装或升级方案，备份后部署小白写作并配置 HTTPS，保留现有网站、账号和密钥，验证首页、API 鉴权和 Skill 下载后报告地址、版本、日志、备份位置和回滚命令，缺少必要信息时先问我，不要索取或输出明文密钥。

[完整服务器部署指南](deploy/DEPLOY.md) · [接入写作 Skill](skills/bai-writer/SKILL.md)

## 功能入口

- 设置 → 数据与设备 → 操作日志。人为操作、AI 请求和 API 操作分别设置保留天数。默认保留 30 天，0 天关闭该类记录并清理已有条目。
- 写作 → 剧情。固定标签可打开人物背包、世界日历和故事地图。
- 写作 → 右侧创作中心。按任务打开续写、润色、分层记忆、AI 校审、存稿与投稿记录、云备份与变更审批。启用外部写入审批后，单条写入返回 202 表示等待作者确认。
- 工具 → 协作与试读。只分享选中的章节，站内账号可受邀编辑。选段后右键添加批注，访客可在原浏览器编辑和删除自己的新批注。访客链接只读或批注，限时有效，旧客户端首次升级可能需要重新登录。
- 书架 → 按思路创作。选择题材、主题、情节和人物，确认书名与大纲、建库并按章节写作。原有一键成书仍可使用。
- 书架 → 参考书。支持单本 64 MiB 的 UTF-8 TXT 或 Markdown 文件。仅上传有权使用的文本。参考书存放在独立表，不会自动加入写作上下文或普通工作区导出。AI 写作可为本次请求手动选择一段参考文字。
- 创作助手默认讨论剧情，可勾选本书章节和普通或特殊资料。复杂任务按需检索、阅读、构思、整理资料和起草正文，每轮最多 6 个工具步骤，可能产生多次模型费用。默认先预览，正文与资料分开确认。只问答模式禁止写入。使用「仅资料工具」时可选择直接入库，删除仍需单独确认。
- 工具右上角可切换作品，导出页支持混选章节和资料以及十种 HTML 背景配色。统计按手写、AI、API 和未知历史来源估算。目录和资料可多选拖到回收站。
- 书架和资料库直接拖动手柄排序，资料可跨分类移动。右键或长按作品、分卷、章节、分类、资料可用快捷菜单。编辑器内按 Ctrl + K 查找命令。

- 在章节或资料上右键进入多选，分卷和分类直接在侧栏操作。批量管理支持作品、特殊资料、自建模板、地图标记、随手记和参考书。拖动手柄排序，右键删除。参考书删除需确认，无法恢复。

- 工具 → 导出 → HTML 先设置再下载，支持字体、字号、行距、栏宽、进度条、篇幅字数、独立书名、目录布局、自动隐藏、背景配色和纹理、可选署名及作者留言。可预览后保存为离线单文件。

仅在可信设备上登录。使用 AI 会把选中的内容发送给已配置的模型提供商。数据库、凭据、备份与恢复脚本须离线妥善保管。
