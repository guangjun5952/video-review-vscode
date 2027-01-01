// node --test tests/workbuddy-service.cjs  (requires ffmpeg, Node 20+)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { execFile, execFileSync } = require('node:child_process');
const { promisify } = require('node:util');
const { build } = require('../workbuddy/build.cjs');

let root, script, fixture;
before(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'review-wb-')));
  script = path.join(build(path.join(root, 'video-review')), 'review.sh');
  fixture = path.join(root, '片子 #1.mp4');
  execFileSync('ffmpeg', ['-nostdin','-v','error','-f','lavfi','-i','color=c=red:s=320x180:r=25:d=1',
    '-pix_fmt','yuv420p','-c:v','libx264', fixture]);
});
after(() => { if (root) fs.rmSync(root, { recursive:true, force:true }); });

async function start(t) {
  const home = fs.mkdtempSync(path.join(root, 'home-'));
  const videoPath = path.join(home, path.basename(fixture));
  fs.copyFileSync(fixture, videoPath);
  const run = async (...args) => JSON.parse((await promisify(execFile)('/bin/bash', [script, videoPath, ...args], {
    timeout: 15000, env: { HOME:home, PATH:path.dirname(process.execPath) + ':' + process.env.PATH },
  })).stdout);
  t.after(() => run('--stop'));
  const [a,b] = await Promise.all([run(),run()]);
  assert.equal(a.url,b.url);
  assert.equal(a.videoPath,videoPath);
  const url = a.url, origin = new URL(url).origin;
  const post = (msg, from = origin) => fetch(url+'api', {
    method:'POST', headers:{Origin:from,'Content-Type':'application/json'}, body:JSON.stringify(msg),
  });
  return { ...a, run, post, origin, home };
}

test('packaged CLI reuses one loopback server, supports byte ranges and local proxy', async t => {
  const { url, run, post, origin, videoPath } = await start(t);
  const init = await (await fetch(url+'init')).json();
  assert.equal(init.fps,25);
  assert.equal(init.filePath,videoPath);
  const bytes = fs.readFileSync(videoPath);
  for (const [range,start,end] of [['0-31',0,32],['-8',bytes.length-8,bytes.length],['5-',5,bytes.length]]) {
    const r = await fetch(url+'video', {headers:{Range:'bytes='+range}});
    assert.equal(r.status,206);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(start,end));
  }
  assert.equal((await fetch(url+'video',{headers:{Range:'bytes=999999-'}})).status,416);
  assert.equal((await fetch(url+'video',{method:'HEAD'})).headers.get('content-length'),String(bytes.length));
  assert.equal((await fetch(origin+'/init')).status,404);
  assert.equal((await fetch(url+'session.mjs')).status,404);
  assert.equal((await post({type:'soundsLoad'},'https://invalid.example')).status,403);
  assert.equal((await post({type:'saveAnnotatedFrame',revision:'0',payload:{commentId:'../outside'}})).status,400);
  const { messages } = await (await post({ type:'soundsLoad' })).json();
  assert.deepEqual(messages[0].payload.roots,[]);
  assert.equal((await run('--proxy')).url,url);
  assert.equal((await (await fetch(url+'stat')).json()).proxy,true);
  assert.deepEqual(fs.readFileSync(videoPath),bytes);
});

test('save, snapshot, conflicting windows, version check, stop and reopen', async t => {
  const { url, run, post, videoPath, notesPath } = await start(t);
  const png = fs.readFileSync(path.join(root,'video-review/ai.workbuddy/assets/icon.png'));
  const shot = await (await post({ type:'saveAnnotatedFrame', revision:'0',
    payload:{commentId:'c_1', dataUrl:'data:image/png;base64,'+png.toString('base64')} })).json();
  assert.deepEqual(Buffer.from(await (await fetch(url+shot.webviewSrc)).arrayBuffer()),png);
  const comments = [
    { id:'c_1',time:0.2,endTime:0.8,text:'移动 🚀，别改其他画面',annotatedImagePath:shot.filePath },
    { id:'c_2',time:0,text:'已解决',resolved:true },
    { id:'c_3',scope:'global',text:'全局',annotatedImagePath:videoPath },
  ];
  const msg = {type:'saveSession', revision:'0', payload:{comments,videoPath,fps:25},prompt:'修改意见'};
  const { revision } = await (await post(msg)).json();
  assert.ok(revision && revision !== '0');
  assert.equal((await post(msg)).status,409);
  const cleanup = {type:'cleanupAnnotatedFrames', revision, payload:{filePaths:[shot.filePath,videoPath]}};
  assert.ok((await post(cleanup)).ok);
  const first = await run('--notes');
  assert.equal(first.open,2);
  assert.equal(first.total,3);
  assert.deepEqual(first.comments.map(c=>c.id),['c_3','c_1']);
  assert.equal(first.comments[1].text,comments[0].text);
  assert.equal(first.comments[0].annotatedImagePath,null);
  assert.equal(first.comments[1].annotatedImagePath,shot.filePath);
  assert.equal(first.sourceChanged,false);
  assert.equal((await run('--stop')).stopped,true);
  assert.deepEqual(await run('--notes'),first);
  fs.appendFileSync(videoPath,'new');
  assert.equal((await run('--notes')).sourceChanged,true);
  const next = await run();
  assert.notEqual(next.url,url);
  const init = await (await fetch(next.url+'init')).json();
  assert.equal(init.revision,revision);
  assert.equal(init.annotatedWebviewUrls.c_1,shot.webviewSrc);
  assert.equal(init.sourceChanged,true);
  const api = body => fetch(next.url+'api',{method:'POST', headers:{Origin:new URL(next.url).origin},body:JSON.stringify(body)});
  const updated = await (await api({...msg,revision,payload:{...msg.payload,comments:[comments[1]]}})).json();
  assert.equal((await run('--notes')).open,0);
  assert.match(fs.readFileSync(notesPath,'utf8'),/未解决 0/);
  assert.equal((await api(cleanup)).status,409);
  assert.ok((await api({...cleanup,revision:updated.revision})).ok);
  assert.ok(!fs.existsSync(shot.filePath) && fs.existsSync(videoPath));
});
