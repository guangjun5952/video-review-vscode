#!/bin/bash
# This installer travels alongside video-review/ in the macOS distribution.
set -eu
umask 077
here=$(cd "$(dirname "$0")" && pwd -P)
versions="${WORKBUDDY_CONFIG_DIR:-$HOME/.workbuddy}/binaries/python/versions"
bundled=""
if [ -r "$versions/current" ]; then
  version=$(cat "$versions/current")
  if [[ "$version" =~ ^[0-9][a-zA-Z0-9.-]*$ ]]; then bundled="$versions/$version/bin/python3"; fi
fi
python=""
for candidate in "$bundled" /opt/homebrew/bin/python3 /usr/local/bin/python3 "$(command -v python3 || :)"; do
  if [ -x "$candidate" ] && "$candidate" -IB -c 'import sys; sys.exit(sys.version_info < (3, 9))'; then
    python="$candidate"
    break
  fi
done
if [ -z "$python" ]; then
  echo '未找到 Python 3.9 或更新版本。请先打开 WorkBuddy 完成初始化，或安装 Python 3。' >&2
  exit 1
fi

exec "$python" -IB - "$here/video-review" <<'PY'
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

name = 'video-review'
source = Path(sys.argv[1])
config = Path(os.getenv('WORKBUDDY_CONFIG_DIR', '').strip() or (Path.home() / '.workbuddy')).expanduser()
market = config / 'plugins/marketplaces/workbuddy-plugins-local'
target = market / name
index = market / '.codebuddy-plugin/marketplace.json'
manifest = Path('.codebuddy-plugin/plugin.json')
tools = Path('WorkBuddy.app/Contents/Resources/app.asar.unpacked/resources/plugins/workbuddy-builtin/skills/plugin-creator/scripts')
helpers = next((base / tools for base in (Path('/Applications'), Path.home() / 'Applications')
                if all((base / tools / script).is_file() for script in
                       ('validate_plugin.py', 'register_plugin.py', 'plugin_common.py'))), None)


def stop(reason):
    sys.exit('安装未完成。' + reason)


def check_files(directory):
    result = {}
    if directory.is_symlink() or not directory.is_dir():
        stop(f'请检查插件目录 {directory}')
    for path in directory.rglob('*'):
        if path.is_symlink() or not (path.is_file() or path.is_dir()):
            stop(f'发现链接或非常规文件，未复制 {path}')
        if path.is_file() and path.name != '.DS_Store' and not path.name.startswith('._'):
            result[path.relative_to(directory)] = hashlib.sha256(path.read_bytes()).digest()
    return result


def official(script, folder):
    # Keep the helper's sibling plugin_common.py import enabled.
    subprocess.run([sys.executable, '-BEs', str(helpers / script), str(folder)], check=True)


def install():
    if not helpers:
        stop('未找到 WorkBuddy 自带的插件注册工具。请确认已安装支持本地插件的 Mac 版 WorkBuddy。')
    if not config.is_absolute():
        stop('WORKBUDDY_CONFIG_DIR 应填写绝对路径。')
    files = check_files(source)
    if any(path not in files for path in (manifest, Path('skills/video-review/SKILL.md'),
                                         Path('skills/video-review/scripts/review.sh'),
                                         Path('skills/video-review/scripts/review.mjs'))):
        stop('安装包不完整，请重新解压，保留安装器旁边的 video-review 文件夹及隐藏清单。')
    official('validate_plugin.py', source)
    meta = json.loads((source / manifest).read_text(encoding='utf-8-sig'))
    if meta.get('name') != name:
        stop('安装包名称不匹配。')
    if index.parent.is_symlink() or index.is_symlink():
        stop(f'本地市场清单是链接，未做修改。请检查 {index}')
    if index.exists():
        current = json.loads(index.read_text(encoding='utf-8'))
        if not isinstance(current, dict) or not isinstance(current.get('plugins'), list):
            stop(f'已有市场清单格式异常，未做修改。请检查 {index}')
        for entry in current['plugins']:
            if not isinstance(entry, dict):
                continue
            if entry.get('name') == name or entry.get('source') == './' + name:
                if (entry.get('name'), entry.get('source'), entry.get('version')) != (name, './' + name, meta['version']):
                    stop('已有同名或不同版本的市场记录，未覆盖。请先在 WorkBuddy 中确认原插件。')

    if target.exists() or target.is_symlink():
        if check_files(target) != files:
            stop(f'发现内容不同的旧安装，已保留。请先备份并移走原插件目录，再重试。\n{target}')
    else:
        market.mkdir(parents=True, exist_ok=True)
        # Stage on the destination volume. A partial copy is never registered.
        with tempfile.TemporaryDirectory(prefix='.review-install-', dir=market) as temp:
            stage = Path(temp) / name
            stage.mkdir()
            for path in files:
                (stage / path).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source / path, stage / path)
                (stage / path).chmod(0o700 if (source / path).stat().st_mode & 0o111 else 0o600)
            if check_files(stage) != files:
                stop('安装文件校验失败，请重新解压。')
            stage.rename(target)
    official('register_plugin.py', target)
    print(f"审片精灵 {meta['version']} 已注册到 WorkBuddy 本地插件市场。")
    print('打开 WorkBuddy，在插件中确认「审片精灵」已启用。若暂未出现，退出后重新打开 WorkBuddy。')
    print('在新对话里说「打开审片精灵，让我选择视频」。')


try:
    install()
except subprocess.CalledProcessError:
    stop('WorkBuddy 校验或注册失败，请查看上方提示。')
except (OSError, ValueError) as error:
    stop(str(error))
PY
