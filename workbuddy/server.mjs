import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { check } from './session.mjs';
import desktop from './desktop.cjs';

const mime = {
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.webm': 'video/webm',
  '.mkv': 'video/x-matroska', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.flac': 'audio/flac', '.opus': 'audio/ogg', '.weba': 'audio/webm', '.m4a': 'audio/mp4',
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.png': 'image/png',
};
const assets = new Set(['index.html', 'icon.png', 'review.css', 'sounds.css', 'compare.css', 'workbuddy.css',
  'bridge.js', 'review.js', 'sounds.js', 'compare.js']);
const version = JSON.parse(fs.readFileSync(new URL('../../../.codebuddy-plugin/plugin.json', import.meta.url))).version;

function stream(req, res, file) {
  const { size } = fs.statSync(file);
  res.setHeader('Accept-Ranges', 'bytes');
  const range = req.headers.range;
  let start = 0, end = size - 1;
  if (range !== undefined) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m && (m[1] || m[2])) {
      if (!m[1]) start = Math.max(0, size - Number(m[2]));
      else {
        start = Number(m[1]);
        if (m[2]) end = Math.min(end, Number(m[2]));
      }
    } else start = size;
    if (start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size });
      return res.end();
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  }
  res.setHeader('Content-Type', mime[path.extname(file).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Content-Length', end - start + 1);
  if (req.method === 'HEAD' || !size) return res.end();
  const input = fs.createReadStream(file, { start, end });
  res.on('close', () => input.destroy());
  input.on('error', () => res.destroy()).pipe(res);
}
async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    check(size <= 64 * 1024 * 1024, '本次数据超过 64 MB，请先备份意见', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { check(false, '请求格式错误'); }
}
export const proxyPath = (dir, s) => path.join(dir, 'preview-' + s.fileSize + '-' + s.mtimeMs + '.mp4');

export function serve(videoPath, store, fps, ready, onExit) {
  const key = '/' + randomUUID() + '/';
  const ids = new Map(), files = new Map();
  function mediaUri(file) {
    if (!ids.has(file)) {
      const resource = 'resource/' + randomUUID();
      files.set(resource, file);
      ids.set(file, resource);
    }
    return ids.get(file);
  }
  const dispatch = desktop.createDesktop({ videoPath, storageDir: store.storageDir, mediaUri });
  let origin, last = Date.now();
  const media = s => {
    const proxy = proxyPath(store.dir, s);
    return fs.existsSync(proxy) ? proxy : videoPath;
  };
  async function api(msg) {
    const { type, payload: p, revision } = msg || {};
    if (type === 'saveSession') return store.save(msg);
    if (type === 'saveAnnotatedFrame') return store.saveFrame(msg);
    if (type === 'cleanupAnnotatedFrames' || type === 'deleteAnnotatedFrame') {
      const paths = type === 'deleteAnnotatedFrame' ? [p?.filePath] : p?.filePaths;
      check(Array.isArray(paths));
      store.cleanup(paths, revision);
      return {};
    }
    if (type === 'revealInOS') {
      const target = p?.filePath || videoPath;
      check(target === videoPath || store.load().comments.some(c => store.annotated(c) === target));
      await promisify(execFile)('/usr/bin/open', ['-R', target]);
      return {};
    }
    if (typeof type === 'string' && /^(sounds|compare)/.test(type)) return { messages: await dispatch(msg) };
    check(false, '操作不受支持');
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const json = (value, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value));
    };
    try {
      check('http://' + req.headers.host === origin && req.url.startsWith(key), '找不到该审片页', 404);
      const name = req.url.slice(key.length).split('?')[0];
      last = Date.now();
      if (req.method === 'POST') {
        check(req.headers.origin === origin, '仅限当前审片页操作', 403);
        if (name === 'stop') {
          res.once('finish', shutdown);
          return json({ stopped: true });
        }
        check(name === 'api', '操作不受支持', 404);
        return json(await api(await body(req)));
      }
      check(req.method === 'GET' || req.method === 'HEAD', '请求方法不受支持', 405);
      if (assets.has(name || 'index.html')) {
        return stream(req, res, fileURLToPath(new URL('./web/' + (name || 'index.html'), import.meta.url)));
      }
      if (files.has(name)) return stream(req, res, files.get(name));
      const image = store.framePath(name);
      if (image) return stream(req, res, image);
      if (name === 'video') return stream(req, res, media(store.source()));
      check(name === 'init' || name === 'stat', '找不到资源', 404);
      const source = store.source(), saved = store.load();
      const proxy = media(source) !== videoPath;
      const meta = { ...source, proxy, videoSrc: 'video?v=' + source.mtimeMs + (proxy ? '-proxy' : ''),
        revision: saved.revision, sourceChanged: store.changed(saved.source, source) };
      if (name === 'stat') return json(meta);
      const session = structuredClone(saved);
      const annotatedWebviewUrls = Object.create(null);
      for (const c of session.comments) {
        if (store.annotated(c)) annotatedWebviewUrls[c.id] = c.id + '.png';
        else c.annotatedImagePath = null;
      }
      return json({ ...meta, filePath: videoPath, fileName: path.basename(videoPath), fps, session,
        annotatedWebviewUrls, extensionVersion: version, config: { defaultFps: 30, autoPauseOnType: true,
          includeFrameNumber: true, includeAbsolutePath: true, includeAnnotatedImage: true } });
    } catch (e) {
      if (res.headersSent) return res.destroy();
      json({ error: e.status ? e.message : e.code === 'ENOENT' ? '原片或资源已移动' : '无法处理请求，请检查文件或磁盘空间' },
        e.status || (e.code === 'ENOENT' ? 404 : 500));
    }
  });
  function shutdown() {
    server.close();
    server.closeAllConnections();
    dispatch.dispose();
    onExit?.(origin + key);
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  server.listen(0, '127.0.0.1', () => {
    origin = 'http://127.0.0.1:' + server.address().port;
    ready(origin + key);
  });
  setInterval(() => { if (Date.now() - last > 8 * 3600000) shutdown(); }, 60000).unref();
}
