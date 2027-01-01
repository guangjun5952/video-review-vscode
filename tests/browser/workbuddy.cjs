// Requires Playwright, Chrome and FFmpeg. Run node --test tests/browser/workbuddy.cjs.
// Set WORKBUDDY_SHOTS to a directory to retain screenshots of the test clip.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { build } = require('../../workbuddy/build.cjs');

let root, entry, clip, browser;
before(async () => {
  root = fs.mkdtempSync(join(tmpdir(), 'workbuddy-review-ui-'));
  entry = join(build(join(root, 'video-review')), 'review.mjs');
  clip = join(root, '审片示例 · 第一版.mp4');
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i',
    'color=c=0x174874:s=800x450:r=30:d=6', '-vf',
    'drawbox=color=0x388951:t=fill:enable=gte(t\\,2),drawbox=x=320:y=180:w=160:h=90:t=fill:color=0xf0aa60',
    '-pix_fmt', 'yuv420p', '-c:v', 'libx264', clip]);
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => {
  await browser?.close();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

async function fixture(t) {
  const env = { ...process.env, HOME: fs.mkdtempSync(join(root, 'profile-')) };
  const proc = spawn(process.execPath, [entry, '--serve', clip], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => proc.kill());
  const [data] = await once(proc.stdout, 'data', { signal: AbortSignal.timeout(8000) });
  const url = data.toString().split(' ')[0];
  async function open() {
    const page = await browser.newPage({ viewport: { width: 600, height: 780 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    page.setDefaultTimeout(5000);
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async value => { window.lastCopy = value; } },
    }));
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector('#video').readyState >= 2);
    return page;
  }
  return {
    page: await open(), open, url,
    notes: () => JSON.parse(execFileSync(process.execPath, [entry, '--notes', clip], { env })),
    init: () => fetch(url + 'init').then(r => r.json()),
  };
}
async function add(page, text) {
  await page.fill('#commentInput', text);
  await page.click('#btnSubmitComment');
}
function status(page, label) {
  return page.waitForFunction(value => document.querySelector('#wbStatus').textContent === value, label);
}
async function screenshot(page, name) {
  if (!process.env.WORKBUDDY_SHOTS) return;
  fs.mkdirSync(process.env.WORKBUDDY_SHOTS, { recursive: true });
  await page.screenshot({ path: join(process.env.WORKBUDDY_SHOTS, name + '.png') });
}

test('range preserves the marked frame and its path through seek, clear, undo and reload', async t => {
  const { page, notes, init } = await fixture(t);
  assert.equal((await init()).revision, '0');
  await page.click('#btnQuickAnnotate');
  await page.click('[data-tool="rect"]');
  const b = await page.locator('#annotationCanvas').boundingBox();
  await page.mouse.move(b.x + b.width * .35, b.y + b.height * .34);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * .65, b.y + b.height * .66, { steps: 5 });
  await page.mouse.up();
  await page.click('#btnExitDraw');
  await page.locator('#video').evaluate(v => new Promise(resolve => {
    v.addEventListener('seeked', () => resolve(), { once: true });
    v.currentTime = 4;
  }));
  await page.click('#btnSetRange');
  await add(page, '橙色块往右移一点，其他部分保留。');
  await status(page, '已保存');
  const original = notes().comments[0];
  assert.deepEqual([original.time, original.endTime], [0, 4]);
  assert.ok(fs.existsSync(original.annotatedImagePath));
  const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', original.annotatedImagePath,
    '-vf', 'crop=1:1:12:12', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1']);
  assert.ok(rgb[2] > rgb[1], 'the frame should be blue at the mark, not green like the out point');
  await page.click('#btnClearAll');
  await status(page, '已保存');
  assert.equal(notes().open, 0);
  await page.click('#btnUndoClear');
  await status(page, '已保存');
  assert.equal(notes().comments[0].annotatedImagePath, original.annotatedImagePath);
  const before = await init();
  await page.reload();
  await page.waitForSelector('.card-thumb');
  assert.equal((await init()).revision, before.revision);
  for (const [width, height] of [[430, 800], [600, 780], [720, 800], [800, 760], [940, 620], [1280, 860]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const clipped = await page.evaluate(() => [...document.querySelectorAll(
      '.topbar,.composer,.comment-list,.review-pane,.export-bar,.controls-dock,.review-header,.comment-card'
    )].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className));
    assert.deepEqual(clipped, [], 'horizontal overflow at width ' + width);
    if (width === 1280) await page.click('#btnToggleLayout');
    await screenshot(page, 'width-' + width);
  }
  await page.check('#optEnglish');
  await page.click('#btnCopyPrompt');
  const prompt = await page.evaluate(() => window.lastCopy);
  for (const value of ['Requested change:', original.text, original.annotatedImagePath]) assert.ok(prompt.includes(value));
});

test('screenshot failure keeps the text and can be retried without duplicating the note', async t => {
  const { page, notes, url } = await fixture(t);
  await page.route(url + 'api', async route => {
    if (route.request().postDataJSON().type === 'saveAnnotatedFrame') {
      return route.fulfill({ status: 500, json: { error: '截图写入失败' } });
    }
    await route.continue();
  });
  await page.click('#btnQuickAnnotate');
  await page.click('[data-tool="pin"]');
  await page.click('#annotationCanvas');
  await add(page, '这个点需要调整');
  await status(page, '重试保存');
  assert.equal(notes().comments[0].text, '这个点需要调整');
  assert.equal(notes().comments[0].annotatedImagePath, null);
  await page.unroute(url + 'api');
  await page.click('#wbStatus');
  await status(page, '已保存');
  const { comments } = notes();
  assert.equal(comments.length, 1);
  const png = comments[0].annotatedImagePath;
  assert.ok(fs.existsSync(png));
  const prompt = join(png, '..', '修改意见.md');
  assert.ok(fs.readFileSync(prompt, 'utf8').includes(png));
  await page.click('[data-act="toggleResolve"]');
  await status(page, '已保存');
  assert.equal(notes().open, 0);
  assert.equal(fs.readFileSync(prompt, 'utf8').trim(), '未解决 0 条');
  await page.click('[data-filter="resolved"]');
  const cleaned = page.waitForResponse(r => r.url() === url + 'api' &&
    r.request().postDataJSON().type === 'cleanupAnnotatedFrames');
  await page.click('[data-act="delete"]');
  await cleaned;
  assert.equal(fs.existsSync(png), false);
});

test('older save responses cannot mark a pending edit saved, or overwrite a newer window', async t => {
  const { page, open, notes, url } = await fixture(t);
  const second = await open();
  let calls = 0, firstRelease, secondRelease;
  const first = new Promise(r => { firstRelease = r; });
  const next = new Promise(r => { secondRelease = r; });
  t.after(() => { firstRelease(); secondRelease(); });
  await page.route(url + 'api', async route => {
    if (route.request().postDataJSON().type === 'saveSession') await (++calls === 1 ? first : next);
    return route.continue();
  });
  await add(page, '第一条');
  await add(page, '第二条');
  await status(page, '保存中…');
  const queued = page.waitForRequest(r => r.url() === url + 'api' && r.postDataJSON().payload?.comments?.length === 2);
  firstRelease();
  await queued;
  assert.equal(await page.textContent('#wbStatus'), '保存中…');
  secondRelease();
  await status(page, '已保存');
  assert.deepEqual(notes().comments.map(c => c.text), ['第一条', '第二条']);
  await add(second, '另一窗口的修改');
  await status(second, '版本冲突');
  assert.equal(await second.isVisible('#wbBackup'), true);
  assert.deepEqual(notes().comments.map(c => c.text), ['第一条', '第二条']);
  await screenshot(second, 'conflict');
});

test('retry keeps unsaved edits and a confirmed import is persisted immediately', async t => {
  const { page, notes, url } = await fixture(t);
  await page.route(url + 'api', route => route.fulfill({ status: 500, json: { error: '写入失败' } }), { times: 1 });
  await add(page, '这段慢一点');
  await status(page, '重试保存');
  assert.equal(notes().open, 0);
  await page.click('#wbStatus');
  await status(page, '已保存');
  const backup = notes().comments;
  backup[0].text = '导入的新意见';
  const file = page.waitForEvent('filechooser');
  await page.click('#btnMore');
  await page.click('[data-action="importJson"]');
  page.once('dialog', dialog => dialog.accept());
  const saved = page.waitForResponse(r => r.url() === url + 'api' && r.request().postDataJSON().type === 'saveSession');
  await (await file).setFiles({ name: 'review.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ comments: backup })) });
  await saved;
  await status(page, '已保存');
  assert.equal(notes().comments[0].text, '导入的新意见');
});
