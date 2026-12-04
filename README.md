# Video Review for AI

在 VS Code 里直接审片：按时间点、时间区间或画面涂鸦标注记录修改意见，一键复制结构化提示词（含时间戳、帧号与合成标注截图路径）直接发给 AI 改片。

适合搭配 Claude Code、Codex、Cursor、Remotion、FFmpeg 等 AI 视频工作流进行多轮审片与返修。

## 核心功能

- **VS Code 有声审片**：VS Code 使用开源 Electron 内核，默认无法解码 MP4/MOV 中的 AAC 音轨。插件会自动调用本机 FFmpeg 提取伴随音轨（3 分钟内用无损 PCM WAV，超 3 分钟自动切轻量 Opus WebM）同步播放。
- **全局意见 + 分时间点意见**：支持给整条视频写多条「🌐 全局意见」（快捷键 `G`），也支持精确到单帧或时间区间（`I` / `O`）的修改意见，复制提示词时自动分组排序。
- **画面矢量标注 + 合成截图**：按 `D` 呼出悬浮标注栏，直接在视频画面上画圈、拉框、画箭头或打坐标点。提交后自动合成带标注的高清 PNG 截图并把路径写入提示词，多模态 AI 可直接看图定位修改。
- **多轮改片无缝衔接**：AI 重新导出覆盖原视频后自动刷新画面与音轨；改完一轮点击顶栏「一键清空」（支持 6 秒内撤销）即可清掉旧节点，直接开启下一轮审片。
- **灵活布局与持久化**：支持右侧栏 / 底部栏自由切换，支持导出 Markdown、导入导出 JSON 备份。

## 快速上手

1. 在 VS Code 资源管理器中直接点击 `.mp4` / `.mov` / `.webm` / `.m4v` / `.mkv` 文件（或右键选择 **用 Video Review 审片**）。
2. 播放到需要修改的位置暂停，直接写修改意见，或按 `D` 在画面上画标注。
3. 审完后点击右下角 **复制修改意见**（`⌘ + Shift + C`），直接粘贴给你的 AI 助手。
4. AI 导出新版视频后，播放器会自动刷新；确认无误后点顶栏 **一键清空** 开始下一轮。

## 有声播放说明（FFmpeg）

如需在 VS Code 里正常听到 MP4 / MOV（AAC 音轨）的声音，请确保本机已安装 FFmpeg：

- **macOS**：`brew install ffmpeg`
- **Windows**：`winget install Gyan.FFmpeg`（或在设置项 `videoReview.ffmpegPath` 中指定 `ffmpeg.exe` 路径）
- **Linux**：`sudo apt install ffmpeg`

如果视频本身是 WebM (Opus/Vorbis) 或已使用开源音频编码，无需额外解码即可直接出声。

## 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Space` | 播放 / 暂停 |
| `←` / `→` | 逐帧后退 / 前进（加 `Shift` 为 ±1 秒） |
| `J` / `K` / `L` | 后退 2 秒 / 暂停 / 播放 |
| `D` | 开启 / 退出画面标注模式 |
| `1` ~ `5` | 标注模式下切换画笔 / 方框 / 圆圈 / 箭头 / 标点 |
| `⌘ + Z` | 标注模式下撤销上一笔 |
| `G` | 切换「全局意见」 / 「当前时间点」 |
| `C` | 暂停并聚焦评论框 |
| `I` / `O` | 设定入点 / 区间出点 |
| `Shift + 点击画面` | 快速打坐标点 |
| `⌘ + Enter` | 提交评论 |
| `⌘ + Shift + C` | 一键复制全部修改意见 |
| `R` | 手动刷新视频文件 |
| `M` | 静音切换 |
| `?` | 查看快捷键一览 |

## 主要配置项

- `videoReview.defaultFps`：默认参考帧率（24 / 25 / 30 / 50 / 60），会自动优先识别视频实际帧率。
- `videoReview.defaultLayout`：默认评论栏位置（`side` 右侧栏 / `bottom` 底部栏）。
- `videoReview.autoPauseOnType`：输入评论时自动暂停视频并锁定当前时间点。
- `videoReview.includeFrameNumber`：复制给 AI 的提示词中是否附带参考帧号。
- `videoReview.includeAnnotatedImage`：提示词中是否附带合成标注截图路径。
- `videoReview.audioCompatMode`：伴随音轨兼容模式（`auto` 自动 / `always` 始终 / `off` 关闭）。
- `videoReview.ffmpegPath`：自定义本机 `ffmpeg` 可执行文件路径（留空则自动探测）。
