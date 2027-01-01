// Run with node --test tests/sounds.cjs. No installed VS Code or personal files required.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs/promises');
const path = require('node:path');
const source = require('esbuild').buildSync({
  entryPoints: [path.resolve(__dirname, '../src/sounds.ts')], platform: 'node',
  format: 'cjs', bundle: true, external: ['vscode'], write: false,
}).outputFiles[0].text;

async function setup(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'review-sounds-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const store = path.join(home, 'state');
  const builtin = path.join(home, 'Desktop', '光郡的账号', '剪映sfx');
  const extra = path.join(home, '我的音效');
  await fs.mkdir(path.join(builtin, '弹簧'), { recursive: true });
  await fs.mkdir(extra);
  const first = path.join(builtin, '弹簧', '01 弹簧.WAV');
  const second = path.join(builtin, '弹簧', '02 时钟.mp3');
  const other = path.join(extra, '10.flac');
  for (const f of [first, second, other, path.join(extra, '.hidden.wav'), path.join(extra, 'ignore.txt')]) {
    await fs.writeFile(f, 'untouched');
  }
  const file = fsPath => ({ fsPath, scheme: 'file', toString: () => 'test://' + fsPath });
  const vscode = { Uri: { file }, window: { showOpenDialog: async () => [file(extra), file(extra)] } };
  const instance = {};
  const load = key => key === 'vscode' ? vscode
    : key === 'node:os' ? { homedir: () => home } : require(key);
  new Function('module', 'require', source)(instance, load);
  function open() {
    const messages = [];
    let dispose;
    const panel = {
      onDidDispose: callback => { dispose = callback; },
      webview: { asWebviewUri: uri => uri, postMessage: async m => messages.push(m) },
    };
    const handle = instance.exports.createSounds({ panel, storageDir: store, mediaUri: file });
    t.after(dispose);
    const send = async (type, payload) => {
      await handle({ type, payload });
      return messages.at(-1);
    };
    const read = async () => {
      const m = await send('soundsLoad');
      assert.equal(m.type, 'soundsLibrary');
      return m.payload;
    };
    const mark = (file, status, note) => send('soundsSet', { path: file, status, note });
    return { send, read, mark, dispose, messages };
  }
  return { open, store, first, second, other, extra, builtin };
}

test('persistent picks, auto activation, explicit opt-out and Markdown filtering', async t => {
  const { open, first, second } = await setup(t);
  const a = open();
  const { items, listPath, active } = await a.read();
  const list = () => fs.readFile(listPath, 'utf8');
  assert.equal(active, false);
  assert.deepEqual(items.map(i => i.path), [first, second]);
  assert.equal(items[0].folder, '弹簧');
  assert.match(items[0].src, /^test:/);
  assert.equal((await a.mark(first, 'pending', '按钮进场')).payload.active, false);
  assert.equal((await a.mark(second, 'skip')).payload.active, true);
  assert.match(await list(), /没有保留/);
  await a.mark(first, 'keep');
  assert.ok((await list()).includes(first));
  assert.ok(!(await list()).includes(second));
  assert.match(await list(), /按钮进场/);
  await a.send('soundsActive', { active: false });
  a.dispose();
  const b = open();
  assert.equal((await b.read()).items[0].note, '按钮进场');
  assert.equal((await b.mark(second, 'keep')).payload.active, false);
  await b.mark(first, 'pending');
  assert.ok(!(await list()).includes(first));
  await b.send('soundsActive', { active: true });
  assert.equal((await b.read()).active, true);
  assert.equal(await fs.readFile(first, 'utf8'), 'untouched');
});

test('add, remove and restore roots without deleting picks or originals', async t => {
  const { open, first, other, extra, builtin } = await setup(t);
  const { send, read, mark } = open();
  const { listPath } = await read();
  await mark(first, 'keep');
  assert.deepEqual((await send('soundsAddRoot')).payload.roots, [builtin, extra]);
  assert.equal((await read()).items.length, 3);
  await send('soundsRemoveRoot', { root: builtin });
  assert.ok(!(await fs.readFile(listPath, 'utf8')).includes(first));
  assert.equal((await mark(first, 'keep')).type, 'soundsError');
  assert.equal((await mark(other, 'invalid')).type, 'soundsError');
  const restored = (await send('soundsResetRoots')).payload;
  assert.deepEqual(restored.roots, [builtin]);
  assert.equal(restored.items[0].status, 'keep');
  assert.equal(await fs.readFile(other, 'utf8'), 'untouched');
});

test('rapid selections stay ordered and sync between live panels', async t => {
  const { open, first, second, store } = await setup(t);
  const a = open(), b = open();
  await Promise.all([a.read(), b.read()]);
  const changes = Array.from({ length: 24 }, (_, i) =>
    i % 2 ? a.mark(first, 'keep', String(i)) : b.mark(second, 'skip', String(i)));
  await Promise.all(changes);
  for (const p of [a, b]) {
    assert.equal(p.messages.filter(m => m.type === 'soundsChanged').length, 24);
    assert.deepEqual((await p.read()).items.map(i => i.note), ['23', '22']);
  }
  assert.deepEqual((await fs.readdir(store)).sort(), ['sounds-allowlist.md', 'sounds.json']);
});

test('malformed JSON or a failed allowlist write never overwrites existing picks', async t => {
  const { open, first, store } = await setup(t);
  const { mark, read } = open();
  const { listPath } = await read();
  await mark(first, 'keep');
  const json = path.join(store, 'sounds.json');
  const before = await fs.readFile(json, 'utf8');
  await fs.unlink(listPath);
  await fs.mkdir(listPath);
  assert.equal((await mark(first, 'skip')).type, 'soundsError');
  assert.equal(await fs.readFile(json, 'utf8'), before);
  await fs.writeFile(json, '{');
  assert.equal((await mark(first, 'keep')).type, 'soundsError');
  assert.equal(await fs.readFile(json, 'utf8'), '{');
});
