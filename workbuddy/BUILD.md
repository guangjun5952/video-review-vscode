# 构建 WorkBuddy 版审片精灵

在仓库根目录运行以下命令。需要 Node.js 20 及以上版本、npm 和 Python 3.9 及以上版本。构建过程从现有界面、上一版对照和音效模块取材，无需启动 VS Code。

```bash
npm ci
python3 workbuddy/package.py dist/workbuddy
```

输出位于 `dist/workbuddy`。

| 包名后缀 | 用途 |
| --- | --- |
| `-mac.zip` | 提供给 Mac 用户，含完整插件目录和本地注册脚本。 |
| `-plugin.zip` | 完整插件，压缩包根目录包含 `.codebuddy-plugin/plugin.json`、`ai.workbuddy` 和 `skills`。 |
| `-skill.zip` | 按[开放平台技能格式](https://open.workbuddy.cn/docs/skill)打包的独立技能，包含中英文展示信息与使用示例，运行时无需访问上级插件目录。 |

开放平台的技能标识为 `guangjun-video-review`，本地插件标识仍为 `video-review`，两者的中文名称都是「审片精灵」。市场包把网页资源和脚本放在同一目录，以满足两级目录限制。

发布 GitHub 版本时使用单独的 `workbuddy-vX.Y.Z` 标签，附上 Mac 用户安装包，保留 VS Code 的默认最新版下载入口。

## 验证

单元测试需要 FFmpeg。浏览器测试还需要 Google Chrome 和可通过 Node.js 解析的 Playwright 模块。

```bash
node workbuddy/build.cjs dist/workbuddy/video-review
node --test tests/workbuddy-desktop.cjs tests/workbuddy-service.cjs
WORKBUDDY_REVIEW="$PWD/dist/workbuddy/video-review/skills/video-review/scripts/review.mjs" \
  node --test tests/browser/review.cjs tests/browser/workbuddy.cjs
```

如需验证独立技能，解压 `-skill.zip` 到另一个空目录，将 `WORKBUDDY_REVIEW` 指向其中的 `guangjun-video-review/scripts/review.mjs` 并重跑浏览器测试。测试使用临时目录和生成的测试片，实际系统选择器需在 Mac 上单独检查。
