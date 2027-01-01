// Requires Playwright, Chrome and ffmpeg. Run with node --test tests/browser/review.cjs.
// The standalone bridge serves the same timeline and drawing code as the webview.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { once } = require('node:events');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

let browser, root, clip;
before(async () => {
  root = mkdtempSync(join(tmpdir(), 'review-ui-'));
  clip = join(root, 'fixture.mp4');
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i',
    'color=c=gray:s=640x360:r=30:d=12', '-pix_fmt','yuv420p','-c:v','libx264', clip]);
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => {
  await browser?.close();
  if (root) rmSync(root, { recursive: true, force: true });
});

async function openReview(t) {
  const home = mkdtempSync(join(root, 'profile-'));
  const entry = process.env.WORKBUDDY_REVIEW
    ? [process.env.WORKBUDDY_REVIEW, '--serve'] : [join(__dirname, '../../codex/review.mjs')];
  const server = spawn(process.execPath, [...entry, clip], {
    env: { ...process.env, HOME: home }, stdio: ['ignore','pipe','inherit'],
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) });
  const url = line.toString().split(' ')[0];
  const page = await browser.newPage({ viewport: { width: 1360, height: 880 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  page.setDefaultTimeout(5000);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#video').readyState >= 2);
  const track = await page.locator('#timelineTrack').boundingBox();
  const x = seconds => track.x + track.width * seconds / 12;
  const y = track.y + 3; // Leave the center of the track for markers.
  const time = () => page.locator('#video').evaluate(video => video.currentTime);
  const seek = async seconds => {
    await page.mouse.click(x(seconds), y);
    await page.waitForFunction(() => !document.querySelector('#video').seeking);
    assert.ok(Math.abs(await time() - seconds) < 0.04);
  };
  const ink = () => page.locator('#annotationCanvas').evaluate(c =>
    c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v !== 0));
  const box = await page.locator('#annotationCanvas').boundingBox();
  const mark = async () => {
    await page.click('[data-tool="rect"]');
    await page.mouse.move(box.x + box.width * .2, box.y + box.height * .4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .5, box.y + box.height * .7, { steps: 3 });
    await page.mouse.up();
    assert.equal(await ink(), true);
    await page.click('[data-tool="pin"]');
    await page.mouse.click(box.x + box.width * .7, box.y + box.height * .6);
  };
  const submit = async text => {
    await page.fill('#commentInput', text);
    const saved = page.waitForResponse(r => r.url() === url + 'api' &&
      r.request().postDataJSON().type === 'saveSession' && r.ok());
    await page.click('#btnSubmitComment');
    await saved;
  };
  return { page, x, y, seek, time, ink, mark, submit };
}

for (const interruption of ['blur', 'pointercancel', 'lostpointercapture', 'missing release']) {
  test('scrub ends on ' + interruption, async t => {
    const { page, x, y, time } = await openReview(t);
    await page.mouse.move(x(2), y);
    await page.mouse.down();
    await page.mouse.move(x(4), y - 80);
    const last = await time();
    assert.ok(Math.abs(last - 4) < .04);
    if (interruption === 'missing release') {
      // Simulate a webview that never got any of the release events.
      await page.evaluate(() => {
        for (const type of ['pointerup', 'mouseup', 'lostpointercapture']) {
          window.addEventListener(type, e => e.stopImmediatePropagation(), { capture: true, once: true });
        }
      });
      await page.mouse.up();
    } else {
      await page.evaluate(kind => {
        if (kind === 'blur') window.dispatchEvent(new Event('blur'));
        else document.querySelector('#timelineTrack').dispatchEvent(
          new PointerEvent(kind, { pointerId: 1, bubbles: true }));
      }, interruption);
    }
    await page.mouse.move(x(9), y);
    assert.equal(await time(), last);
    assert.equal(await page.locator('#timelineTrack.dragging').count(), 0);
    await page.mouse.up();
  });
}

test('normal scrubs keep pause or resume playback and ignore other pointers', async t => {
  const { page, x, y, time, seek } = await openReview(t);
  await seek(2);
  await page.mouse.move(x(3), y);
  await page.mouse.down();
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 88 })));
  await page.mouse.move(x(6), y - 50);
  await page.mouse.up();
  await page.mouse.move(x(10), y);
  assert.ok(Math.abs(await time() - 6) < .04);
  await page.click('#btnPlay');
  await page.waitForFunction(() => !document.querySelector('#video').paused);
  await page.mouse.move(x(4), y);
  await page.mouse.down();
  await page.mouse.move(x(5), y);
  assert.equal(await page.locator('#video').evaluate(v => v.paused), true);
  await page.mouse.up();
  await page.waitForFunction(() => !document.querySelector('#video').paused);
});

test('saved marks leave the frame, return on marker click and stay out of a new drawing', async t => {
  const { page, seek, ink, mark, submit, time } = await openReview(t);
  await seek(2);
  await page.click('#btnQuickAnnotate');
  await mark();
  await submit('first');
  assert.equal(await ink(), true);
  await seek(8);
  assert.equal(await ink(), false, 'selected box at another timestamp');
  assert.equal(await page.locator('.stage-pin').count(), 0);
  await page.click('.tl-marker');
  assert.ok(Math.abs(await time() - 2) < .04);
  assert.equal(await ink(), true);
  assert.equal(await page.locator('.stage-pin').count(), 1);
  await page.click('#btnAnnotateMode');
  assert.equal(await ink(), false, 'old box on same-frame draft');
  assert.equal(await page.locator('.stage-pin').count(), 0);
  await page.click('#btnExitDraw');
  assert.equal(await ink(), true);
  await seek(9);
  await page.click('#btnQuickAnnotate');
  await mark();
  await submit('second');
  await page.reload();
  await page.waitForSelector('.tl-marker');
  assert.equal(await page.locator('.card-thumb').count(), 2);
  await page.locator('.comment-card').first().click();
  assert.ok(Math.abs(await time() - 2) < .04);
  assert.equal(await ink(), true);
  assert.equal(await page.locator('.stage-pin').count(), 1);
});

test('a range remains visible inside its interval, except when drawing a new note', async t => {
  const { page, seek, mark, ink, submit, time } = await openReview(t);
  await seek(2);
  await page.click('#btnLockTime');
  await seek(6);
  await page.click('#btnSetRange');
  await seek(2);
  await page.click('#btnAnnotateMode');
  await mark();
  await submit('range');
  await seek(4);
  assert.equal(await ink(), true);
  await page.click('#btnQuickAnnotate');
  assert.equal(await ink(), false);
  assert.equal(await page.locator('.stage-pin').count(), 0);
  await page.click('#btnExitDraw');
  assert.equal(await ink(), true);
  await seek(9);
  assert.equal(await ink(), false);
  await page.click('.tl-range-bar');
  assert.ok(Math.abs(await time() - 2) < .04);
  assert.equal(await ink(), true);
});

test('a draft stays at its own time, preserves multiple strokes and can be re-timed', async t => {
  const { page, seek, mark, ink, submit } = await openReview(t);
  await seek(3);
  await page.click('#btnAnnotateMode');
  await mark();
  await mark();
  assert.match(await page.textContent('#composerDrawText'), /2/);
  await seek(8);
  assert.equal(await ink(), false);
  assert.equal(await page.locator('.stage-pin').count(), 0);
  await page.click('#btnExitDraw');
  await page.click('#btnQuickAnnotate');
  assert.equal(await ink(), false);
  await seek(3);
  assert.equal(await ink(), true);
  assert.equal(await page.locator('.draft-pin').count(), 1);
  await page.click('#btnUndoDraw');
  assert.match(await page.textContent('#composerDrawText'), /1/);
  await seek(8);
  await page.click('#btnLockTime');
  assert.equal(await ink(), true);
  await submit('draft');
  await seek(3);
  assert.equal(await ink(), false);
});

test('timeline clicks release text focus, and dragging from a marker seeks', async t => {
  const { page, x, y, time, seek } = await openReview(t);
  await page.focus('#commentInput');
  await seek(2);
  await page.keyboard.press('d');
  await page.waitForSelector('#videoFrameBox.draw-mode');
  await page.click('#btnExitDraw');
  await page.fill('#commentInput', 'marker');
  await page.click('#btnSubmitComment');
  await page.hover('.tl-marker');
  await page.mouse.down();
  await page.mouse.move(x(8), y, { steps: 6 });
  await page.mouse.up();
  assert.ok(Math.abs(await time() - 8) < .04);
});

test('clearing the last spatial mark frees an otherwise empty note', async t => {
  const { page, seek, mark, ink, submit, time } = await openReview(t);
  await seek(2);
  await page.click('#btnAnnotateMode');
  await mark();
  await seek(7);
  assert.equal(await ink(), false);
  await page.click('#btnClearDraw');
  await mark();
  await submit('new target');
  await page.click('.tl-marker');
  assert.ok(Math.abs(await time() - 7) < .04);
  assert.equal(await page.locator('.card-thumb').count(), 1);
});
