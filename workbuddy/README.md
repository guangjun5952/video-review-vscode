# 审片精灵 · WorkBuddy 版

在 WorkBuddy 对话里说「打开审片精灵，让我选择视频」。选好成片后，在预览里边看边写意见。审完回到同一对话，说「按这版尚未解决的意见改，另存新版」。

## 第一次安装（Mac）

1. 安装并打开一次 WorkBuddy。完整解压安装包，让 `安装到 WorkBuddy.command` 和 `video-review` 文件夹保持在同一层。
2. 双击 `安装到 WorkBuddy.command`。安装器会调用 WorkBuddy 自带的校验和注册工具，成功后会显示「审片精灵已注册到 WorkBuddy 本地插件市场」和版本号。
3. 在 WorkBuddy 的插件列表里找到「审片精灵」（Video Review for AI），按界面提示安装或启用。若列表尚未更新，退出并重新打开 WorkBuddy，再开一个新对话。

安装器优先使用 WorkBuddy 自带的 Python，也可以用本机 Python 3.9 及以上版本。审片需要 Node.js 20 或更新版本，启动脚本会查找本机和 WorkBuddy 内置的 Node.js。无需配置 API 密钥。

默认安装目录为 `~/.workbuddy/plugins/marketplaces/workbuddy-plugins-local/video-review/`。如设有 `WORKBUDDY_CONFIG_DIR`，安装器会使用该目录代替 `~/.workbuddy`。重复安装相同内容不会产生第二份插件。若提示已有不同内容，安装器会停止并保留原文件。

## 从第一条意见开始

1. **打开视频。** 可以说「打开刚导出的第二版，给我审片」，也可以直接提供文件路径。审片页会在 WorkBuddy 右侧预览中打开。如果当前模式没有预览面板，点击对话中的本机链接即可。
2. **标出要改的位置。** 在画面上暂停，按 `D` 打开画板，按 `2` 选择方框，框住要改的地方。比如框住一行字幕，写「这行往上挪一点，别挡住手」。先按 `I` 设入点，再移到结束位置按 `O`，可把意见绑定到一段视频。
3. **提交并确认保存。** 点击「添加评论」或按 `⌘ + Enter`。看到顶部显示「已保存」再关页面。画框会随评论保存，回看时点评论卡片就能重新定位。适用于整条视频的意见可按 `G` 切换到全局意见后再写。
4. **回到对话。** 只想检查记录时说「列出这版没解决的意见，先不要改」。需要返修时说「按意见改，保留原片，导出第三版」。实际改片需要 WorkBuddy 能访问相应的剪辑工程和素材。

快捷键在光标离开文字输入框后生效。按空格播放或暂停，按 `←`、`→` 逐帧查看。按 `S` 打开音效板，首次使用在「管理」中添加自己的音效目录。点击「上一版」选择参考视频后，按住 `B` 对照，松开返回当前版本。

## 保存位置与常见问题

- **视频和意见。** 审片服务只在本机运行。记录、标注截图和音效筛选数据保存在 `~/Library/Application Support/WorkBuddy-Video-Review/`，与 VS Code 和 Codex 版分开。记录按原片路径区分，建议每版使用不同文件名，例如 `成片_v2.mp4` 和 `成片_v3.mp4`。
- **打不开或没有声音。** 推荐 H.264 视频和 AAC 音频的 MP4。若原片无法解码，可安装 FFmpeg 后告诉 WorkBuddy「用兼容预览打开这版」。生成兼容预览不会覆盖原片。
- **提示版本冲突。** 先备份未保存的意见，再刷新页面核对。尽量只在一个窗口编辑同一版。
- **旧链接失效。** 本机服务连续 8 小时无人访问会自动关闭。让 WorkBuddy 再次打开同一路径的视频即可，已保存的意见会保留。

## 可选的终端用法

正常审片无需使用终端。排查问题时，可把下面的示例路径换成原片的完整路径，按需单独运行对应命令。

```bash
script="${WORKBUDDY_CONFIG_DIR:-$HOME/.workbuddy}/plugins/marketplaces/workbuddy-plugins-local/video-review/skills/video-review/scripts/review.sh"
video="$HOME/Movies/成片_v2.mp4"

# 用系统文件选择器打开视频
bash "$script" --pick

# 按路径打开，复制返回的 url 到本机浏览器
bash "$script" "$video"

# 读取这版尚未解决的意见
bash "$script" "$video" --notes

# 生成兼容预览
bash "$script" "$video" --proxy

# 先确认意见已保存，再停止这版的本机服务
bash "$script" "$video" --stop
```
