// node workbuddy/build.cjs <output-directory>/video-review
const esbuild = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');
const {buildUI} = require('./ui.cjs');
const root = path.resolve(__dirname, '..');
function build(target) {
  if (path.basename(target) !== 'video-review') throw Error('输出目录名应为 video-review');
  const dir = path.resolve(target);
  const skill = path.join(dir, 'skills/video-review');
  const scripts = path.join(skill, 'scripts'), web = path.join(scripts, 'web');
  for (const folder of [web, path.join(dir, 'ai.workbuddy/assets'), path.join(dir, '.codebuddy-plugin')]) {
    fs.mkdirSync(folder, {recursive:true});
  }
  const copy = (from, to) => fs.copyFileSync(path.join(root, from), to);
  copy('workbuddy/plugin.json', path.join(dir, '.codebuddy-plugin/plugin.json'));
  copy('workbuddy/SKILL.md', path.join(skill, 'SKILL.md'));
  copy('workbuddy/README.md', path.join(dir, 'README.md'));
  copy('LICENSE', path.join(dir, 'LICENSE'));
  copy('media/icon.png', path.join(dir, 'ai.workbuddy/assets/icon.png'));
  for (const f of ['review.sh', 'review.mjs', 'session.mjs', 'server.mjs']) copy('workbuddy/' + f, path.join(scripts, f));
  for (const f of ['icon.png', 'review.css', 'compare.css', 'sounds.css', 'compare.js']) copy('media/' + f, path.join(web, f));
  copy('workbuddy/bridge.js', path.join(web, 'bridge.js'));
  copy('workbuddy/review.css', path.join(web, 'workbuddy.css'));
  const {html, js} = buildUI(root);
  fs.writeFileSync(path.join(web, 'index.html'), html);
  fs.writeFileSync(path.join(web, 'review.js'), js);
  const sounds = fs.readFileSync(path.join(root, 'media/sounds.js'), 'utf8')
    .replace('这台电脑的 VS Code', '这台电脑的 WorkBuddy')
    .replace('id="sbDefaults"', 'id="sbDefaults" style="display:none"');
  fs.writeFileSync(path.join(web, 'sounds.js'), sounds);
  // The shared host discovers preset directories. Ship no private paths here.
  const bundle = esbuild.buildSync({
    entryPoints: [path.join(__dirname, 'desktop.ts')], platform:'node', format:'cjs',
    target:'node20', bundle:true, alias:{vscode:path.join(__dirname, 'dialogs.ts')}, write:false,
  }).outputFiles[0].text;
  const clean = bundle.replace(/async function defaults\(\) \{[\s\S]*?\n\}/, 'async function defaults() { return []; }');
  if (clean.includes('光郡的账号') || clean.includes('/Users/')) throw Error('请检查音效目录适配和本地路径');
  fs.writeFileSync(path.join(scripts, 'desktop.cjs'), clean);
  return scripts;
}
module.exports = { build };
if (require.main === module) console.log(build(process.argv[2]));
