import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, fork } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { createStore, check, read, write } from './session.mjs';
import { serve, proxyPath } from './server.mjs';
import desktop from './desktop.cjs';

const args = process.argv.slice(2);
const json = value => console.log(JSON.stringify(value, null, 2));
function binary(name) {
  return ['/opt/homebrew/bin/', '/usr/local/bin/', '/usr/bin/'].map(p => p + name).find(p => fs.existsSync(p)) || name;
}
function fpsOf(file) {
  try {
    const out = execFileSync(binary('ffprobe'), ['-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=avg_frame_rate', '-of', 'csv=p=0', file],
      { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
    const [n, d] = out.trim().split('/').map(Number);
    if (n > 0 && d > 0) return n / d;
  } catch { /* The player also offers manual FPS selection. */ }
  return 30;
}
function transcode(video, store) {
  const source = store.source();
  const target = proxyPath(store.dir, source);
  if (fs.existsSync(target)) return;
  const tmp = path.join(store.dir, randomUUID() + '.mp4');
  try {
    execFileSync(binary('ffmpeg'), ['-nostdin', '-v', 'error', '-i', video,
      '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'scale=w=min(1920\\,iw):h=min(1920\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      '-movflags', '+faststart', tmp], { stdio: ['ignore', 'ignore', 'inherit'] });
    check(!store.changed(source, store.source()), '生成预览时原片已变化，请重新打开。');
    fs.renameSync(tmp, target);
  } catch (e) {
    if (e.code === 'ENOENT') throw Error('生成兼容预览需要本机 FFmpeg。');
    throw e;
  } finally { fs.rmSync(tmp, { force: true }); }
}
async function active(file, stop) {
  const url = read(file, {})?.url;
  if (typeof url !== 'string' || !/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f-]{36}\/$/.test(url)) return;
  try {
    const res = await fetch(url + (stop ? 'stop' : 'stat'), { redirect: 'error', signal: AbortSignal.timeout(2000),
      ...(stop ? { method: 'POST', headers: { Origin: new URL(url).origin } } : {}) });
    const data = await res.json();
    if (res.ok && (stop ? data.stopped : data.videoSrc)) return url;
  } catch { /* A stopped service leaves no usable URL. */ }
}
function launch(video) {
  return new Promise((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), ['--serve', video], {
      detached: true, execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const timer = setTimeout(() => { child.kill(); reject(Error('预览服务启动超时')); }, 12000);
    child.once('error', reject);
    child.once('exit', () => { clearTimeout(timer); reject(Error('预览服务未能启动')); });
    child.once('message', url => {
      clearTimeout(timer);
      child.disconnect();
      child.unref();
      resolve(url);
    });
  });
}
async function withLaunchLock(dir, task) {
  const lock = path.join(dir, 'launch.lock');
  for (let i = 0; i < 180; i++) {
    try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 }); }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (Date.now() - fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs > 30000) fs.rmSync(lock, { force: true });
      await delay(100);
      continue;
    }
    try { return await task(); }
    finally { fs.rmSync(lock, { force: true }); }
  }
  throw Error('上一条打开请求尚未完成，请稍后再试。');
}
async function main() {
  process.umask(0o077);
  const paths = args.filter(a => !a.startsWith('--'));
  const options = ['--pick', '--notes', '--stop', '--serve', '--proxy'];
  check(args.every(a => !a.startsWith('--') || options.includes(a)) && paths.length + Number(args.includes('--pick')) === 1,
    '用法：review.sh "/完整路径/成片.mp4" [--notes | --proxy | --stop]，或 review.sh --pick');
  const selected = paths[0] || await desktop.pickVideo();
  if (!selected) return json({ cancelled: true });
  const videoPath = fs.realpathSync(selected);
  check(fs.statSync(videoPath).isFile() && /\.(mp4|mov|m4v|webm|mkv|ogg|avi|mxf)$/i.test(videoPath), '请选择本机视频文件。');
  const store = createStore(videoPath);
  if (args.includes('--notes')) return json(store.notes());
  const activeFile = path.join(store.dir, 'active.json');
  if (args.includes('--stop')) {
    const stopped = !!await active(activeFile, true);
    return json({ videoPath, stopped });
  }
  fs.mkdirSync(store.dir, { recursive: true, mode: 0o700 });
  if (args.includes('--proxy')) transcode(videoPath, store);
  if (args.includes('--serve')) {
    return serve(videoPath, store, fpsOf(videoPath), url => {
      if (process.send) {
        write(activeFile, JSON.stringify({ url }));
        process.send(url);
      } else console.log(url, store.notesPath);
    }, url => {
      if (read(activeFile, {})?.url === url) fs.rmSync(activeFile, { force: true });
    });
  }
  const url = await withLaunchLock(store.dir, async () => await active(activeFile) || launch(videoPath));
  json({ url, videoPath, notesPath: store.notesPath, proxy: fs.existsSync(proxyPath(store.dir, store.source())) });
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
