const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const source = require('esbuild').buildSync({
  entryPoints: [path.resolve(__dirname, '../src/localMedia.ts')], platform:'node', format:'cjs',
  bundle:true, external:['vscode'], write:false,
}).outputFiles[0].text;
const Uri = {
  file: fsPath => ({scheme:'file',fsPath}),
  joinPath: (uri, child) => ({...uri, fsPath:path.join(uri.fsPath, child)}),
};
const lib = {};
new Function('module','require',source)(lib, id => id === 'vscode' ? {Uri} : require(id));

test('keeps the audio-cache scheme and batches picker changes until the draft is captured', () => {
  const root = path.resolve('storage/audio');
  const initial = [{scheme:'vscode-userdata', fsPath:root}];
  const manager = lib.exports.localMedia(initial);
  let handle;
  const events = [];
  const webview = {
    options:{localResourceRoots:initial},postMessage: msg => events.push(msg),
    onDidReceiveMessage:fn => {handle=fn;return {dispose(){}};},
  };
  manager.attach({webview, onDidDispose(){}});
  assert.equal(manager.resolve(path.join(root,'source.wav')).scheme, 'vscode-userdata');
  assert.equal(events.length,0);
  const dir = path.resolve('storage/audio-2');
  for (const name of ['x.wav','y.wav']) manager.resolve(path.join(dir,name));
  assert.deepEqual(events,[{type:'prepareMedia'}]);
  assert.equal(webview.options.localResourceRoots.length,1);
  handle({type:'mediaPrepared',payload:{time:10,text:'my pending note'}});
  assert.deepEqual(manager.takeSnapshot(),{time:10,text:'my pending note'});
  assert.equal(manager.takeSnapshot(),undefined);
  assert.equal(webview.options.localResourceRoots.length,2);
  manager.resolve(path.join(dir,'z.wav'));
  assert.equal(events.length,1);
});
