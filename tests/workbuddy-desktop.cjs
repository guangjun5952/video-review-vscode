// node --test tests/workbuddy-desktop.cjs
// Compile the adapter exactly as shipped. No system dialogs or real library.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const test = require('node:test');
const source = require('esbuild').buildSync({
  entryPoints: [path.resolve(__dirname, '../workbuddy/desktop.ts')],
  alias: { vscode: path.resolve(__dirname, '../workbuddy/dialogs.ts') },
  platform: 'node', format: 'cjs', bundle: true, write: false,
}).outputFiles[0].text;

async function fixture(t) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'workbuddy-review-')));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const storageDir = path.join(dir, '本机记录');
  const videoPath = path.join(dir, '当前版.mp4');
  const previous = path.join(dir, '上一版 "test".mp4');
  const manual = path.join(dir, '手动选择.srt');
  const root = path.join(dir, "铃声 ' #");
  const inside = path.join(root, '真实音效.WAV');
  const outside = path.join(dir, '未选的目录.mp3');
  const implicit = path.join(dir, 'Desktop', '光郡的账号', '剪映sfx');
  await fs.mkdir(implicit, { recursive: true });
  await fs.mkdir(root);
  for (const f of [inside, outside, videoPath, previous, path.join(implicit, 'default.wav')]) {
    await fs.writeFile(f, 'fixture');
  }
  await fs.symlink(outside, path.join(root, 'link.mp3'));
  const sub = s => '1\n00:00:0' + s + ',000 --> 00:00:0' + (s + 1) + ',000\n同一行';
  await fs.writeFile(videoPath.replace(/\.mp4$/, '.srt'), sub(2));
  await fs.writeFile(previous.replace(/\.mp4$/, '.srt'), sub(5));
  await fs.writeFile(manual, sub(1));

  const native = [], selected = [];
  function execFile() { throw Error('No external commands in tests'); }
  execFile[promisify.custom] = async (bin, argv) => {
    native.push({ bin, argv });
    return { stdout: JSON.stringify(selected) };
  };
  const mod = {};
  new Function('module', 'require', source)(mod, name => {
    if (name === 'node:os') return { homedir: () => dir };
    if (['node:child_process', 'child_process'].includes(name)) return { execFile };
    return require(name);
  });

  function open(dialogs) {
    const files = [];
    const send = mod.exports.createDesktop({
      storageDir, videoPath, dialogs,
      mediaUri(file) { files.push(file); return 'resource/' + files.length; },
    });
    t.after(send.dispose);
    return { send, files };
  }
  return { open, pickVideo: mod.exports.pickVideo, videoPath, previous, manual, inside, outside, root, storageDir, native, selected, dir };
}

test('main video picker validates the native choice and allows cancellation', async t => {
  const { pickVideo, videoPath, selected, native, outside } = await fixture(t);
  assert.equal(await pickVideo(), undefined);
  selected.push(outside);
  await assert.rejects(pickVideo(), /请选择/);
  selected[0] = videoPath;
  assert.equal(await pickVideo(), videoPath);
  const options = JSON.parse(native[0].argv[4]);
  assert.ok(options.extensions.includes('mp4'));
  assert.equal(options.folders, false);
});

test('empty until chosen, only known sounds may be updated or revealed, picks persist', async t => {
  const { open, root, inside, outside, storageDir, native } = await fixture(t);
  const revealed = [], viewed = [];
  const { send, files } = open({
    pick: async kind => { assert.equal(kind, 'folders'); return [root, root]; },
    reveal: async file => revealed.push(file),
    showList: async file => viewed.push(file),
  });
  const payload = { root: path.dirname(outside), path: outside, status: 'keep' };
  for (const type of ['soundsLoad', 'soundsResetRoots']) {
    const [res] = await send({ type, payload });
    assert.deepEqual(res.payload.roots, []);
    assert.deepEqual(res.payload.items, []);
  }
  assert.deepEqual(files, []);
  const [library] = await send({ type: 'soundsAddRoot', payload });
  assert.equal(library.type, 'soundsLibrary');
  assert.deepEqual(library.payload.roots, [root]);
  assert.equal(library.payload.items[0].src, 'resource/1');
  assert.deepEqual(files, [inside]);
  await send({ type: 'soundsReveal', payload });
  assert.deepEqual(revealed, []);
  assert.equal((await send({ type: 'soundsSet', payload }))[0].type, 'soundsError');
  await send({ type: 'soundsReveal', payload: { path: inside } });
  assert.deepEqual(revealed, [inside]);
  const [result] = await send({ type: 'soundsSet', payload: { path: inside, status: 'keep', note: '转场' } });
  assert.equal(result.type, 'soundsChanged');
  assert.equal(result.payload.active, true);
  await send({ type: 'soundsShowList', payload });
  assert.deepEqual(viewed, [path.join(storageDir, 'sounds-allowlist.md')]);
  const markdown = await fs.readFile(viewed[0], 'utf8');
  assert.match(markdown, /转场/);
  assert.ok(!markdown.includes(outside));
  send.dispose();
  assert.deepEqual(await send({ type: 'soundsLoad' }), []);
  const next = open({ pick: async () => [] });
  const [saved] = await next.send({ type: 'soundsLoad' });
  assert.equal(saved.payload.items[0].status, 'keep');
  const [removed] = await next.send({ type: 'soundsRemoveRoot', payload: { root } });
  assert.equal(removed.payload.items.length, 0);
  assert.equal(await fs.readFile(inside, 'utf8'), 'fixture');
  assert.deepEqual(native, []);
});

test('comparison ignores web-supplied paths, returns native audio and supports manual SRT', async t => {
  const { open, previous, videoPath, manual, outside, native } = await fixture(t);
  let choice;
  const { send, files } = open({
    pick: async kind => kind === 'subtitle' ? [manual] : choice,
  });
  const pick = () => send({ type: 'comparePick', payload: { path: outside, file: outside } });
  assert.deepEqual(await pick(), []);
  for (const bad of [videoPath, outside]) {
    choice = [bad];
    assert.equal((await pick())[0].type, 'compareError');
  }
  assert.deepEqual(files, []);
  choice = [previous];
  const response = await pick();
  assert.deepEqual(response.map(m => m.type), ['compareSource', 'compareAudio']);
  const [{ payload: info }, { payload: audio }] = response;
  assert.deepEqual(files, [previous]);
  assert.match(info.src, /^resource\/1\?v=\d+$/);
  assert.deepEqual(info.pairs, [{ a: 2, b: 5, end: 3, oldEnd: 6 }]);
  assert.deepEqual(audio, { id: info.id, status: 'native', audioSrc: '' });
  const [aligned] = await send({ type: 'comparePickSubtitle', payload: { side: 'previous', path: videoPath } });
  assert.equal(aligned.type, 'compareSubtitles');
  assert.deepEqual(aligned.payload.pairs, [{ a: 2, b: 1, end: 3, oldEnd: 2 }]);
  assert.deepEqual((await send({ type: 'compareResume' }))[1].payload, audio);
  await send({ type: 'compareClear' });
  assert.deepEqual(await send({ type: 'compareResume' }), []);
  assert.deepEqual(native, []);
});

test('unrelated requests cannot inject paths, override dialogs or intercept concurrent responses', async t => {
  const { open, previous, root, outside } = await fixture(t);
  let resolve;
  const wait = new Promise(done => { resolve = done; });
  const a = open({ pick: async () => wait });
  const b = open({ pick: async () => [root] });
  const delayed = a.send({ type: 'comparePick' });
  const [sounds] = await b.send({ type: 'soundsAddRoot' });
  assert.deepEqual(sounds.payload.roots, [root]);
  resolve([previous]);
  assert.deepEqual((await delayed).map(m => m.type), ['compareSource', 'compareAudio']);
  assert.deepEqual(a.files, [previous]);
  for (const type of ['open', 'revealFileInOS', 'soundsSomething', 'compareSource', '__proto__']) {
    assert.deepEqual(await a.send({ type, payload: { path: outside, dialogs: {} } }), []);
  }
});

test('macOS dialog arguments are data, not script source, and cancellation is harmless', async t => {
  const { open, selected, native, previous, dir, outside } = await fixture(t);
  const { send } = open();
  const message = { type: 'comparePick', payload: { path: outside, dialogs: {} } };
  assert.deepEqual(await send(message), []);
  selected.push(previous);
  assert.equal((await send(message))[0].payload.file, previous);
  assert.equal(native.length, 2);
  const { bin, argv } = native[0];
  assert.equal(bin, '/usr/bin/osascript');
  assert.deepEqual(argv.slice(0, 3), ['-l', 'JavaScript', '-e']);
  assert.ok(!argv[3].includes(dir));
  assert.equal(JSON.parse(argv[4]).directory, dir);
  assert.ok(!JSON.stringify(native).includes(outside));
});

test('malformed saved selections are left intact', async t => {
  const { open, storageDir } = await fixture(t);
  await fs.mkdir(storageDir);
  const file = path.join(storageDir, 'sounds.json');
  await fs.writeFile(file, '{');
  const { send } = open();
  const [res] = await send({ type: 'soundsLoad' });
  assert.equal(res.type, 'soundsError');
  assert.equal(await fs.readFile(file, 'utf8'), '{');
});
