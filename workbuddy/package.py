"""Build the Mac download and WorkBuddy upload archives with the same editor.

Usage: python3 workbuddy/package.py dist/workbuddy
Skill metadata follows https://open.workbuddy.cn/docs/skill .
"""
import json
from pathlib import Path
import shutil
from subprocess import run
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
PLUGIN = json.loads((HERE / "plugin.json").read_text(encoding="utf-8"))
NAME, VERSION = PLUGIN["name"], PLUGIN["version"]
# The open platform uses a global namespace, separate from local plugin IDs.
MARKET_NAME = "guangjun-video-review"
PREFIX = f"{NAME}-workbuddy-{VERSION}"
INSTALLER = "安装到 WorkBuddy.command"


def archive(folder, target, prefix=""):
    # Normalize timestamps and permissions. Never include other workspace files.
    with ZipFile(target, "w") as dest:
        for f in sorted(folder.rglob("*")):
            if not f.is_file() or f.name == ".DS_Store":
                continue
            entry = ZipInfo(prefix + f.relative_to(folder).as_posix())
            entry.create_system = 3
            entry.external_attr = (0o100755 if f.suffix in (".sh", ".command") else 0o100644) << 16
            dest.writestr(entry, f.read_bytes(), compress_type=ZIP_DEFLATED)
    print(target)


def standalone(skill):
    """The public Skill uploader only receives the skill folder, without its plugin parent."""
    display = PLUGIN["extensions"]["ai.workbuddy"]["display"]
    extra = {
        "display_name": display["displayName"]["zh"],
        "display_name_en": display["displayName"]["en"],
        "description_zh": "在 Mac 上" + display["description"]["zh"],
        "description_en": "For macOS. " + display["description"]["en"],
        "author": PLUGIN["author"]["name"],
        "version": VERSION,
        "examples_zh": ["打开审片精灵，让我选择本地视频。", "列出这版还没解决的意见，先不要改。", "按我的标注修改原剪辑工程，保留成片并另存新版。"],
        "examples_en": ["Let me pick a local video to review.", "List unresolved notes for this cut without changing it.", "Apply my notes to the editing project and export a separate cut."],
    }
    fields = []
    quote = lambda v: json.dumps(v, ensure_ascii=False)
    for key, value in extra.items():
        if isinstance(value, list):
            fields.append(key + ":")
            fields.extend("  - " + quote(item) for item in value)
        else:
            fields.append(key + ": " + quote(value))
    instructions = skill / "SKILL.md"
    header, body = instructions.read_text(encoding="utf-8").split("\n---\n", 1)
    if f"\nname: {NAME}\n" not in header or "\ndescription: " not in header:
        raise ValueError("Check the skill frontmatter")
    header = header.replace(f"\nname: {NAME}\n", f"\nname: {MARKET_NAME}\n", 1)
    requirements = ("适用于 macOS 桌面端，使用本机或 WorkBuddy 内置的 Node.js 20 及以上版本。"
                    "仅在需要兼容预览时使用 FFmpeg。请勿在云端或远程环境启动本机审片。")
    instructions.write_text(header + "\n" + "\n".join(fields) + "\n---\n\n" + requirements + "\n" + body,
                            encoding="utf-8")
    server = skill / "scripts/server.mjs"
    js = server.read_text(encoding="utf-8")
    manifest = "const version = JSON.parse(fs.readFileSync(new URL('../../../.codebuddy-plugin/plugin.json', import.meta.url))).version;"
    if js.count(manifest) != 1:
        raise ValueError("Check the standalone skill's version source")
    # The marketplace accepts only <skill>/<folder>/<file>. Keep the server's
    # asset allowlist intact and move its static files up next to the scripts.
    web = server.parent / "web"
    if js.count("new URL('./web/' +") != 1:
        raise ValueError("Check the standalone skill's static asset path")
    for asset in web.iterdir():
        target = server.parent / asset.name
        if not asset.is_file() or target.exists():
            raise ValueError(f"Unexpected skill asset: {asset.name}")
        asset.rename(target)
    web.rmdir()
    js = js.replace("new URL('./web/' +", "new URL('./' +")
    server.write_text(js.replace(manifest, "const version = " + quote(VERSION) + ";"), encoding="utf-8")
    shutil.copyfile(HERE.parent / "LICENSE", skill / "LICENSE")
    if any(len(f.relative_to(skill).parts) > 2 for f in skill.rglob("*")):
        raise ValueError("WorkBuddy skills allow only one subdirectory level")


def package(out):
    out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as tmp:
        stage = Path(tmp)
        plugin = stage / NAME
        run(["node", "workbuddy/build.cjs", str(plugin)], cwd=HERE.parent, check=True)
        archive(plugin, out / f"{PREFIX}-plugin.zip")
        shutil.copyfile(HERE / INSTALLER, stage / INSTALLER)
        archive(stage, out / f"{PREFIX}-mac.zip", f"审片精灵 WorkBuddy {VERSION}/")
        skill = plugin / "skills" / NAME
        standalone(skill)
        archive(skill, out / f"{PREFIX}-skill.zip", MARKET_NAME + "/")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    package(Path(sys.argv[1]).resolve())
