<div align="center">

<img src="media/icon.png" width="112" height="112" alt="Video Review for AI" />

# Video Review for AI

**在 VS Code、Codex 或 WorkBuddy 桌面端审片，直接在画面上标出哪里要改**

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/guangjun.video-review-ai?style=flat-square&color=ef4444&label=VS%20Code%20Marketplace)](https://marketplace.visualstudio.com/items?itemName=guangjun.video-review-ai)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/guangjun.video-review-ai?style=flat-square&color=3b82f6&label=Installs)](https://marketplace.visualstudio.com/items?itemName=guangjun.video-review-ai)
[![GitHub Release](https://img.shields.io/github/v/release/guangjun5952/video-review-vscode?style=flat-square&color=22c55e)](https://github.com/guangjun5952/video-review-vscode/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-fbbf24.svg?style=flat-square)](LICENSE)

[VS Code 商店安装](https://marketplace.visualstudio.com/items?itemName=guangjun.video-review-ai) · [下载 .vsix 安装包](https://github.com/guangjun5952/video-review-vscode/releases/latest) · [下载 Codex 版（Mac）](https://github.com/guangjun5952/video-review-vscode/releases/download/v1.4.1/video-review-codex-1.0.4.zip) · [下载 WorkBuddy 版（Mac）](https://github.com/guangjun5952/video-review-vscode/releases/download/workbuddy-v1.0.0/video-review-workbuddy-1.0.0-mac.zip)

[Codex 安装说明](#在-codex-桌面端审片macos) · [WorkBuddy 安装说明](#在-workbuddy-里审片macos) · [更新日志](CHANGELOG.md) · [反馈问题](https://github.com/guangjun5952/video-review-vscode/issues)

</div>

---

做 AI 视频（Remotion / FFmpeg / Claude Code / Codex）时，最费劲的一步往往不是写代码，而是**把修改意见准确说给 AI 听**——「第 4 秒半右边那张卡片往左挪一点」「开头慢了 4 帧」「整条片子 BGM 再压低 2dB」。来回切播放器、抄时间码、截图再贴对话框，改两轮就烦了。

**Video Review for AI** 把整个审片台直接搬进 VS Code：点击视频文件即可有声播放、暂停画圈、写下精准时间点或全局意见，点一下就能把带**时间戳、参考帧号、坐标描述与高清标注截图路径**的 Markdown 提示词复制到剪贴板，直接粘给 AI 返修。

<div align="center">
  <img src="docs/demo.gif" width="100%" alt="Video Review for AI 实操演示：播放、画面标注、提交评论、复制提示词与一键清空撤销" />
  <br />
  <sub>实际操作演示：播放暂停 → 画面方框/箭头标注 → 提交意见生成时间线节点 → 一键复制给 AI → 一键清空与撤销</sub>
</div>

---

## 在 WorkBuddy 里审片（macOS）

1. [下载审片精灵 WorkBuddy 版 1.0.0](https://github.com/guangjun5952/video-review-vscode/releases/download/workbuddy-v1.0.0/video-review-workbuddy-1.0.0-mac.zip)。完整解压，双击 `安装到 WorkBuddy.command`。在 WorkBuddy 的「发现 → 插件 → 我的」中确认已开启。
2. 在对话里说「打开审片精灵，让我选择视频」。选好成片后，在右侧预览暂停，按 `D` 标注，写意见并点「添加评论」。
3. 看到「已保存」后，回到同一对话说「列出这版还没解决的意见」。需要返修时，指定可编辑的工程，让 WorkBuddy 按时间码和标注截图修改并另存新版。

插件使用本机预览，按成片路径保存评论和截图。不同版本请使用不同文件名。WorkBuddy 的记录与 VS Code、Codex 分开保存。[使用说明](workbuddy/README.md) · [构建与测试](workbuddy/BUILD.md)

<details>
<summary>查看 WorkBuddy 窄面板中的区间标注示例</summary>

<img src="docs/preview-workbuddy.png" width="540" alt="在前四秒标出需要右移的橙色块，评论卡片保留原画面的缩略图" />

</details>

## 在 Codex 桌面端审片（macOS）

需要 Node.js 22 或更新版本和支持插件的 Codex CLI。安装 FFmpeg 后可通过 ffprobe 自动识别参考帧率。

[下载 Codex 版 1.0.4（ZIP）](https://github.com/guangjun5952/video-review-vscode/releases/download/v1.4.1/video-review-codex-1.0.4.zip)。解压后，把 `video-review-codex-1.0.4` 文件夹放到准备长期保留的位置。在这个文件夹里打开终端，执行以下两条命令。

```bash
codex plugin marketplace add "$PWD"
codex plugin add video-review@guangjun-local
```

<details>
<summary>也可以用 Git 克隆仓库安装</summary>

```bash
git clone https://github.com/guangjun5952/video-review-vscode.git
cd video-review-vscode
codex plugin marketplace add "$PWD/codex"
codex plugin add video-review@guangjun-local
```

</details>

安装后请保留解压或克隆的目录。在 Codex 本地对话里指定视频并说「打开审片台」。暂停画面、按 D 标注，点「添加评论」，看到「已保存」后回到对话说「按意见改」。推荐使用 H.264 + AAC 的 MP4，声音和画面依赖内置浏览器解码能力。

插件通过本机回环地址提供视频预览，审片记录和截图按视频绝对路径存放在 `~/Library/Application Support/Codex-Video-Review/`。同一路径覆盖视频会沿用旧评论。要区分审片轮次，请为每版导出不同文件名。VS Code 和 Codex 的记录独立保存。

## VS Code 音效板与上一版对照（1.4.0）

### 先整理音效

在命令面板运行 `Video Review: 筛选音效库`，无需打开视频。通过「管理」添加目录。首次扫描会识别本机已有的「剪映sfx」和「光郡sfx」。支持 WAV、MP3、FLAC、OGG、Opus 和 WebM，实际播放取决于 VS Code 解码器。

- 空格试听，按 ← 跳过、→ 保留。快速筛选会接着试听下一条，⌘/Ctrl + Z 或「撤销」可反悔。切到「待筛」即可继续。输入用途后按回车返回列表。
- 第一次筛选会打开「AI 仅用保留项」。插件在本机扩展存储区保存筛选状态和 `sounds-allowlist.md`，不移动、删除或改写音效。只保留符合用途的声音，有需要时也可以单独指定其他音效。
- 开启后，复制审片意见和导出 Markdown 会附上名单路径及选用规则。新开剪辑任务可用「复制规则」把规则贴给能访问本机文件的 AI。规则依赖模型遵守，不会改变文件权限。关闭开关可恢复原提示词。

### 审片时配音效

按 S 打开音效板，按 / 搜索，↑ ↓ 选听，空格试听。「配画面试听」从落点前约 0.8 秒开始播放，结束后返回落点。按回车将文件路径和时间点加入一条独立意见。试听音量只影响预览。按 Esc 返回评论。

### 对照上一版

点「上一版」选一个视频，按住 B 或按住按钮查看，松开回当前版原位置。暂停时比较静帧，播放时切换音画。优先匹配两份视频同名或去掉审片、分辨率后缀的 UTF-8 SRT，字幕间短空隙会按邻句估算，其他位置按同秒并提示。下拉菜单可换字幕、微调偏移。对照后可添加一条恢复意见，并保留上一版来源路径和时间码。实际视频文件保持原样。

## VS Code 安装方式

### 方式一：VS Code 插件市场（推荐）

在 VS Code 扩展栏直接搜索 **`Video Review for AI`** 或 **`guangjun.video-review-ai`** 安装，也可以在终端直接执行：

```bash
code --install-extension guangjun.video-review-ai
```

或点击直达商店页面：[Visual Studio Marketplace - Video Review for AI](https://marketplace.visualstudio.com/items?itemName=guangjun.video-review-ai)

### 方式二：手动安装 `.vsix`（适用于 Cursor / Windsurf / 离线环境）

1. 前往 [Releases 页面](https://github.com/guangjun5952/video-review-vscode/releases/latest) 下载最新的 `video-review-ai-*.vsix`。
2. 在编辑器扩展面板右上角 `···` → 选择 **从 VSIX 安装...**（Install from VSIX...），选中下载的文件即可。

---

## 界面与核心功能

### 1. 有声审片 + 全局与时间线双轨意见

VS Code 内置的开源 Electron 内核默认无法解码 MP4 / MOV 中的 AAC 音轨（常见「有画面没声音」）。插件会自动调用本机 FFmpeg 提取自适应采样率的无损 PCM WAV 伴随音轨（12 分钟内 48kHz，超长视频自动切轻量 24kHz WAV）同步播放，兼容所有版本 FFmpeg 且支持零延迟逐帧定位。

<img src="docs/preview-main.png" width="100%" alt="审片主界面：有声伴随音轨、全局意见、时间线节点与区间条" />

- **🌐 全局修改意见**（按 `G` 切换）：记录整条视频的统一要求（如整体音量、全局字幕字号、配色基调），置顶展示并在导出提示词时优先列出。
- **⏱ 时间点 / 时间区间意见**（`I` / `O` 设区间）：支持逐帧步进（`←` / `→`）精准定位到单帧，时间线上以琥珀金圆点与区间条直观呈现。
- **🔄 二稿热重载 + 一键清空**：AI 重新渲染覆盖原视频后，播放器会自动刷新画面与音轨；进入新一轮审片时点击顶栏红色 **「一键清空」** 即可清空全部旧节点（支持 **6 秒内撤销**，也支持仅清空已解决节点）。

---

### 2. 画面矢量标注 + 自动合成高清参考图

按 `D`（或点击「画面标注」）呼出悬浮工具栏，支持 **自由画笔、方框、圆圈、箭头、坐标标点** 与五色切换。

<img src="docs/preview-annotate.png" width="100%" alt="画面矢量标注模式" />

提交评论后，插件会自动把当前视频帧和你的圈画合成一张高清 PNG 参考图存到本地，并把图片绝对路径自动写入提示词——**多模态 AI（如 Claude Code、Codex、Cursor 等）可以直接读图看懂你圈的是哪里**。

---

### 3. 一键复制结构化 AI 修改提示词

点击右下角 **「复制修改意见」**（`⌘ + Shift + C`），即可复制按全局意见和时间点排列的 Markdown。也可以点 **「预览」** 选择要包含的内容。

在复制栏或预览窗口勾选 **「英文系统提示词」**，插件会用英文写出内置指令、标签和标注说明。你的意见、文件名和路径保留原文。当前审片页的复制、快捷键与 Markdown 导出共用这一选择，取消勾选即可切回中文。

<img src="docs/preview-prompt.png" width="100%" alt="结构化 AI 提示词预览弹窗" />

<details>
<summary>展开查看生成的提示词示例</summary>

```markdown
请根据以下视频审片修改意见对视频进行修改：

- 视频文件：`/Users/guangjun/Videos/AI_Workflow_Cut_v2.mp4`（AI_Workflow_Cut_v2.mp4）
- 视频规格：1280×720 | 总时长 00:10.00（10.00s） | 参考帧率 30fps

### 全局修改意见（共 1 条，适用于整条视频）

1. `[音效]` 整体 BGM 再压低 2dB，所有底部字幕统一抬高 16px

### 分时间点修改意见（共 2 条，按时间轴排序）

1. **[00:04.60 - 00:06.40 | 4.60s - 6.40s / 第 138-192 帧]** `[动效]`
   - 画面标注：方框圈选 画面右侧中部（范围 x:50%~94%, y:20%~73%）；箭头指向 画面中央（起点 x:38%, y:62% → 指向 x:57%, y:56%）
   - 标注参考图：`/Users/.../annotated-frames/AI_Workflow_Cut_v2_00m04s60_c_ts_2.png`
   - 修改意见：右侧白色卡片右边距偏窄，整体往左挪 28px，箭头处的波形动效加快 0.3s

请先通读全部意见，按原片时间码定位对应的镜头或台词，如有参考图，请同时核对图中标注。再结合全局要求和局部意见分段修改。局部意见只适用于对应片段，未要求修改的内容保持不变。若时间码发生偏移，以已定位的镜头或台词为准。完成后简要列出每一条的具体改动。
```

</details>

---

## 有声播放依赖（FFmpeg）

如需在 VS Code 中正常播放 MP4 / MOV 的 AAC 音轨，请确保本机已安装 FFmpeg：

| 系统 | 安装命令 |
| --- | --- |
| **macOS** | `brew install ffmpeg` |
| **Windows** | `winget install Gyan.FFmpeg`（或在设置 `videoReview.ffmpegPath` 中填入 `ffmpeg.exe` 路径） |
| **Linux (Debian/Ubuntu)** | `sudo apt install ffmpeg` |

> 如果视频本身使用 Opus / Vorbis / PCM 等开源音频编码，不装 FFmpeg 也能直接出声。

---

## 快捷键一览

| 快捷键 | 功能 |
| --- | --- |
| `Space` | 播放 / 暂停 |
| `←` / `→` | 逐帧后退 / 前进（按住 `Shift` 为 ±1 秒） |
| `J` / `K` / `L` | 后退 2 秒 / 暂停 / 播放 |
| `D` | 开启 / 退出画面标注模式 |
| `1` ~ `5` | 标注模式下切换画笔 / 方框 / 圆圈 / 箭头 / 标点 |
| `⌘ + Z` | 标注模式下撤销上一笔 |
| `G` | 切换「全局意见」 / 「当前时间点」 |
| `C` | 暂停并聚焦评论输入框 |
| `I` / `O` | 设定评论入点 / 区间出点 |
| `Shift + 点击画面` | 快速在画面上打坐标点 |
| `⌘ + Enter` | 提交当前评论 |
| `⌘ + Shift + C` | 按当前提示词语言复制修改意见，预览时复制当前预览内容 |
| `R` | 手动刷新视频文件 |
| `M` | 静音切换 |
| `?` | 打开快捷键面板 |

---

## 主要配置项

在 VS Code 设置中搜索 `videoReview` 可按习惯自定义：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `videoReview.defaultFps` | `30` | 默认参考帧率（会优先自动识别视频实际帧率） |
| `videoReview.defaultLayout` | `side` | 默认评论栏位置：`side`（右侧栏）/ `bottom`（底部栏） |
| `videoReview.autoPauseOnType` | `true` | 在评论框打字时自动暂停视频并锁定当前时间点 |
| `videoReview.includeFrameNumber` | `true` | 提示词中附带参考帧号 |
| `videoReview.includeAbsolutePath` | `true` | 提示词中包含视频绝对路径 |
| `videoReview.includeAnnotatedImage` | `true` | 提示词中附带标注合成截图路径 |
| `videoReview.audioCompatMode` | `auto` | 伴随音轨兼容模式：`auto`（自动）/ `always`（始终）/ `off`（关闭） |
| `videoReview.ffmpegPath` | `""` | 自定义本机 `ffmpeg` 路径（留空则自动探测） |

---

## 本地开发与打包

```bash
git clone https://github.com/guangjun5952/video-review-vscode.git
cd video-review-vscode
npm install
npm run build      # 编译扩展
npm run typecheck  # TypeScript 类型检查
npm run package    # 打包 .vsix 安装包
```

## License

[MIT](LICENSE) © Guangjun
