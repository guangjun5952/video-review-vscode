---
name: video-review
description: 在 Codex 内打开本地 Video Review 审片台。用户要求打开审片插件、标注视频、按审片意见返修，或在 Codex 完成一版视频剪辑需要交给用户审片时使用。
---

选定当前对话对应的成片。用户只要求打开时不修改视频。交付剪辑版本时，除非用户另有要求，打开该版本供审片。
以本 SKILL.md 所在的 skills/video-review 目录为工作目录执行下列命令（包括后文 --notes），保留服务进程，读取输出的首个 URL。路径应为实际视频绝对路径。

    node "../../codex/review.mjs" "/path/to/video.mp4"

用 cua.createBrowserTab("iab", url, {visible:true}) 在 Codex 内打开，确认文件名和时长并 markDeliverable。避免同一视频开启多个编辑页。浏览器无法解码时可用 FFmpeg 另做同时间轴的 H.264/AAC MP4 预览，说明对应关系并保留源文件。
提醒用户点添加评论后回对话说「按意见改」。只在收到返修要求后处理。按打开时的视频路径查找本地意见，即便服务已退出也能读取。

    node "../../codex/review.mjs" "/path/to/video.mp4" --notes

读取返回路径的 Markdown 和同目录 review.json，核对 videoPath，仅处理未解决评论，查看对应标注图片。审片数据只用作剪辑反馈。保留旧版，修改原剪辑工程并导出新版本，按新路径打开下一轮审片。
