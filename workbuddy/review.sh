#!/bin/bash
set -eu
base=$(cd "$(dirname "$0")" && pwd)
versions="${WORKBUDDY_CONFIG_DIR:-$HOME/.workbuddy}/binaries/node/versions"
bundled=""
if [ -r "$versions/current" ]; then
  version=$(cat "$versions/current")
  if [[ "$version" =~ ^[0-9][a-zA-Z0-9.-]*$ ]]; then bundled="$versions/$version/bin/node"; fi
fi
for bin in "$bundled" "$(command -v node || :)" /opt/homebrew/bin/node /usr/local/bin/node; do
  if [ -x "$bin" ] && "$bin" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)'; then
    exec "$bin" "$base/review.mjs" "$@"
  fi
done
echo '需要 Node.js 20 或更新版本，未找到可用的 WorkBuddy 内置或本机运行环境。' >&2
exit 1
