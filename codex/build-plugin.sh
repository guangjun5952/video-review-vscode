#!/bin/sh
set -eu
cd "$(dirname "$0")"
dest=plugins/video-review
mkdir -p "$dest"/skills/video-review "$dest"/media "$dest"/src "$dest"/codex
cp ../media/review.css ../media/review.js icon.png "$dest"/media/
cp ../src/videoReviewProvider.ts "$dest"/src/
cp review.mjs bridge.js "$dest"/codex/
cp ../LICENSE "$dest/"
sed 's|$HOME/video-review-vscode/codex/review.mjs|../../codex/review.mjs|g; s|在本机运行以下命令|以本 SKILL.md 所在的 skills/video-review 目录为工作目录执行下列命令（包括后文 --notes）|' video-review/SKILL.md > "$dest"/skills/video-review/SKILL.md
