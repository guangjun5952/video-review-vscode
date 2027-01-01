import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';

export function check(ok, message = '无效的审片数据', status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export function read(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}
export function write(file, data) {
  const tmp = file + '.' + randomUUID();
  try {
    fs.writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally { fs.rmSync(tmp, { force: true }); }
}
const safe = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const fileExists = file => fs.lstatSync(file, { throwIfNoEntry: false })?.isFile();
export function createStore(videoPath) {
  const root = path.join(os.homedir(), 'Library/Application Support/WorkBuddy-Video-Review');
  const storageDir = path.join(root, 'sounds');
  const dir = path.join(root, createHash('sha256').update(videoPath).digest('hex'));
  const file = path.join(dir, 'review.json'), notesPath = path.join(dir, '修改意见.md');
  const frame = id => path.join(dir, id + '.png');
  const source = () => {
    const { size, mtimeMs } = fs.statSync(videoPath);
    return { fileSize: size, mtimeMs };
  };
  const changed = (s, now) => !!s && (s.fileSize !== now.fileSize || s.mtimeMs !== now.mtimeMs);
  let cached;
  function load() {
    const mtime = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs;
    if (cached && mtime === cached.mtime) return cached.session;
    const session = read(file, { videoPath, comments: [], revision: '0' });
    check(session.videoPath === videoPath && Array.isArray(session.comments), '意见文件与原片不匹配', 409);
    cached = { mtime, session };
    return session;
  }
  function verify(revision) {
    const session = load();
    check(revision === session.revision, '其他窗口已修改了这版意见。请备份后刷新。', 409);
    return session;
  }
  function annotated(c) {
    return safe(c.id) && c.annotatedImagePath === frame(c.id) && fileExists(frame(c.id)) ? frame(c.id) : null;
  }
  function normalize(c, seen) {
    check(safe(c?.id) && !seen.has(c.id) && typeof c.text === 'string', '评论缺少内容或编号重复');
    seen.add(c.id);
    const global = c.scope === 'global';
    check(global || (Number.isFinite(c.time) && c.time >= 0 &&
      (c.endTime == null || (Number.isFinite(c.endTime) && c.endTime >= c.time))), '请检查评论时间码');
    const annotations = c.annotations ?? [];
    check(Array.isArray(annotations) && annotations.every(a => Array.isArray(a?.points) &&
      a.points.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y))), '请检查标注坐标');
    const pin = c.pin ?? null;
    check(!pin || (Number.isFinite(pin.x) && Number.isFinite(pin.y)), '请检查标点位置');
    const thumbnail = typeof c.thumbnail === 'string' && /^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/.test(c.thumbnail)
      ? c.thumbnail : null;
    return { id: c.id, scope: global ? 'global' : 'timestamp', time: global ? 0 : c.time,
      endTime: global ? null : c.endTime ?? null, text: c.text, tag: typeof c.tag === 'string' ? c.tag : '',
      pin, annotations, thumbnail, annotatedImagePath: annotated(c), resolved: c.resolved === true,
      createdAt: Number.isFinite(c.createdAt) ? c.createdAt : Date.now() };
  }
  function save({ payload, prompt, revision }) {
    const previous = verify(revision);
    check(payload?.videoPath === videoPath && Array.isArray(payload.comments) && typeof prompt === 'string');
    check(Number.isFinite(payload.fps) && payload.fps > 0 && payload.fps <= 1000, '帧率无效');
    const seen = new Set();
    const comments = payload.comments.map(c => normalize(c, seen));
    const keepingNotes = previous.comments.some(c => seen.has(c.id));
    const session = { videoPath, version: 1, fps: payload.fps, comments, updatedAt: Date.now(),
      revision: randomUUID(), source: keepingNotes ? previous.source : source() };
    // review.json is authoritative. A failed write must leave the old revision usable.
    write(notesPath, comments.some(c => !c.resolved) ? prompt : '未解决 0 条\n');
    write(file, JSON.stringify(session));
    cached = undefined;
    return { revision: session.revision };
  }
  function saveFrame({ payload, revision }) {
    verify(revision);
    const { commentId, dataUrl } = payload ?? {};
    const prefix = 'data:image/png;base64,';
    check(safe(commentId) && typeof dataUrl === 'string' && dataUrl.startsWith(prefix));
    const bytes = Buffer.from(dataUrl.slice(prefix.length), 'base64');
    check(bytes.length >= 33 && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', '截图格式无效');
    const filePath = frame(commentId);
    if (fileExists(filePath)) {
      check(fs.readFileSync(filePath).equals(bytes), '同一编号的截图已存在，请刷新', 409);
    } else write(filePath, bytes);
    return { commentId, filePath, webviewSrc: commentId + '.png' };
  }
  function framePath(name) {
    if (typeof name !== 'string' || !name.endsWith('.png') || !safe(name.slice(0, -4))) return;
    const f = frame(name.slice(0, -4));
    if (fileExists(f)) return f;
  }
  function cleanup(paths, revision) {
    const inUse = new Set(verify(revision).comments.map(c => c.annotatedImagePath));
    for (const f of paths) {
      if (typeof f === 'string' && !inUse.has(f) && framePath(path.basename(f)) === f) fs.unlinkSync(f);
    }
  }
  function notes() {
    const session = load();
    const comments = session.comments.filter(c => !c.resolved)
      .sort((a,b) => Number(b.scope === 'global') - Number(a.scope === 'global') || a.time - b.time || a.createdAt - b.createdAt)
      .map(({ thumbnail, ...c }) => ({ ...c, annotatedImagePath: annotated(c) }));
    const list = path.join(storageDir, 'sounds-allowlist.md');
    const active = read(path.join(storageDir, 'sounds.json'), {})?.active;
    return { videoPath, sourceChanged: changed(session.source, source()), fps: session.fps,
      total: session.comments.length, open: comments.length, comments,
      soundAllowlist: active && fileExists(list) ? list : null };
  }
  return { dir, storageDir, notesPath, source, load, save, saveFrame, cleanup, framePath, annotated, notes, changed };
}
