// node --test tests/compare.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const source = require('esbuild').buildSync({
  entryPoints: [path.resolve(__dirname, '../src/compare.ts')],
  platform: 'node', format: 'cjs', bundle: true, external: ['vscode'], write: false,
}).outputFiles[0].text;
function setup(pick) {
  const mod = {};
  const vscode = {
    Uri: { file: fsPath => ({ fsPath, toString: () => 'local://' + fsPath }) },
    window: { showOpenDialog: async () => [vscode.Uri.file(pick())] },
  };
  new Function('module', 'require', source)(mod, key => key === 'vscode' ? vscode : require(key));
  return mod.exports;
}

test('UTF-8 BOM, CRLF, multiline, punctuation and invalid timestamps', () => {
  const { parseSrt } = setup();
  assert.deepEqual(parseSrt('\ufeff1\r\n00:00:03,210 --> 00:00:05.5\r\n<i>第一句</i>\r\n AI！\r\n\r\n2\r\n00:00:09,500 --> 00:00:09,100\r\nreverse'), [
    { start: 3.21, end: 5.5, key: '第一句ai' },
  ]);
});

test('repeated and out-of-order dialogue does not introduce a backward jump', () => {
  const { matchCues } = setup();
  const cues = names => [...names].map((key, index) => ({ key, start: index * 2, end: index * 2 + 1 }));
  const pairs = matchCues(cues('abcdbef'), cues('abebcdf'));
  assert.deepEqual(pairs.map(p => [p.a, p.b]), [[0, 0], [4, 8], [6, 10], [12, 12]]);
  assert.deepEqual(matchCues([], cues('abc')), []);
});

test('only explicitly selected videos are loaded, with automatic and manual subtitles', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'video-compare-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const current = path.join(dir, 'demo_v3_审片_1080p.mp4');
  const old = path.join(dir, 'demo_v2_4K.mp4');
  const sub = '1\n00:00:01,000 --> 00:00:03,000\n你好';
  for (const file of [current, old]) await fs.writeFile(file, 'fixture');
  await fs.writeFile(path.join(dir, 'demo_v3.srt'), sub);
  await fs.writeFile(path.join(dir, 'demo_v2.srt'), sub.replace('01,000', '02,000'));
  let picked = current;
  const messages = [], roots = [];
  const { createCompare } = setup(() => picked);
  const send = createCompare({
    videoPath: current, cacheDir: dir,
    getConfig: () => ({ audioCompatMode: 'off' }),
    panel: {
      onDidDispose: () => {},
      webview: { postMessage: msg => messages.push(msg), asWebviewUri: file => file },
    },
    mediaUri: file => { roots.push(path.dirname(file)); return { toString: () => 'local://' + file }; },
  });
  await send({ type: 'comparePick' });
  assert.equal(messages.pop().type, 'compareError');
  assert.deepEqual(roots, []);
  picked = old;
  await send({ type: 'comparePick' });
  assert.deepEqual(roots, [dir]);
  assert.deepEqual(messages[0].payload.pairs, [{ a: 1, b: 2, end: 3, oldEnd: 3 }]);
  assert.equal(messages[1].payload.status, 'native');
  picked = path.join(dir, 'manual.srt');
  await fs.writeFile(picked, sub);
  await send({ type: 'comparePickSubtitle', payload: { side: 'previous' } });
  assert.deepEqual(messages.at(-1).payload.pairs, [{ a: 1, b: 1, end: 3, oldEnd: 3 }]);
  await send({ type: 'compareClear' });
  const count = messages.length;
  await send({ type: 'comparePickSubtitle', payload: { side: 'previous' } });
  assert.equal(messages.length, count);
});
