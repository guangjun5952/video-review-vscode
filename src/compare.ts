import * as vscode from 'vscode';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { prepareAudioSidecar } from './audioExtractor';
import type { ExtensionConfig } from './types';

type Cue = { start: number; end: number; key: string };
type Track = { file: string; cues: Cue[] };
type Pair = { a: number; b: number; end: number; oldEnd: number };
type Context = {
  videoPath: string;
  panel: vscode.WebviewPanel;
  cacheDir: string;
  getConfig: () => ExtensionConfig;
  mediaUri: (file: string) => vscode.Uri;
};

export function parseSrt(text: string): Cue[] {
  const cues: Cue[] = [];
  const seconds = (parts: string[]) =>
    Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]) + Number('0.' + parts[3]);
  const timing = /(\d+):(\d\d):(\d\d)[,.](\d{1,3})\s*-->\s*(\d+):(\d\d):(\d\d)[,.](\d{1,3})/;
  for (const block of text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/)) {
    const lines = block.trim().split('\n');
    const index = lines.findIndex(line => line.includes('-->'));
    if (index < 0) continue;
    const m = lines[index].match(timing);
    if (!m) continue;
    const start = seconds(m.slice(1, 5)), end = seconds(m.slice(5, 9));
    const key = lines.slice(index + 1).join('').replace(/<[^>]+>/g, '')
      .normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '');
    if (key && end > start && Number.isFinite(end)) cues.push({ start, end, key });
  }
  return cues.sort((a, b) => a.start - b.start);
}

// Keep only unambiguous cues, in the same order in both cuts. Repeated phrases
// or moved sections must not cause a large backward jump.
export function matchCues(current: Cue[], previous: Cue[]): Pair[] {
  function unique(cues: Cue[]) {
    const result = new Map<string, Cue | null>();
    for (const cue of cues) result.set(cue.key, result.has(cue.key) ? null : cue);
    return result;
  }
  const local = unique(current), old = unique(previous);
  const pairs: Pair[] = [];
  const tails: number[] = [], parent: number[] = [];
  for (const c of current) {
    const other = old.get(c.key);
    if (!other || !local.get(c.key)) continue;
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (pairs[tails[mid]].b < other.start) lo = mid + 1;
      else hi = mid;
    }
    parent.push(lo ? tails[lo - 1] : -1);
    tails[lo] = pairs.length;
    pairs.push({ a: c.start, b: other.start, end: c.end, oldEnd: other.end });
  }
  const ordered: Pair[] = [];
  for (let i = tails.at(-1) ?? -1; i >= 0; i = parent[i]) ordered.push(pairs[i]);
  return ordered.reverse();
}

async function readTrack(file: string): Promise<Track> {
  const stat = await fs.stat(file);
  if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw new Error('请使用 4 MB 以内的 SRT 字幕。');
  const cues = parseSrt(await fs.readFile(file, 'utf8'));
  if (!cues.length) throw new Error('未读到有效字幕，请选择 UTF-8 编码的 SRT 文件。');
  return { file, cues };
}

async function autoTrack(file: string): Promise<Track | undefined> {
  const { dir, name } = path.parse(file);
  const base = name.replace(/(?:[._ -](?:审片(?:版)?|预览(?:版)?|review|preview|\d{3,4}p|[248]k))+$/i, '');
  for (const stem of new Set([name, base])) {
    try { return await readTrack(path.join(dir, stem + '.srt')); }
    catch { /* Can be chosen manually, including subtitles kept in another directory. */ }
  }
}

export function createCompare(ctx: Context): (message: any) => Promise<void> {
  let version = 0;
  let selecting = false;
  let previous = '';
  let currentTrack: Track | undefined, previousTrack: Track | undefined;
  let lastSource: object | undefined, lastAudio: object | undefined;
  const post = (type: string, payload: object) => {
    if (type === 'compareSource') { lastSource = payload; lastAudio = undefined; }
    if (type === 'compareAudio') lastAudio = payload;
    return ctx.panel.webview.postMessage({ type, payload });
  };
  const uri = (file: string, mtime: number) =>
    ctx.panel.webview.asWebviewUri(ctx.mediaUri(file)).toString() + '?v=' + mtime;
  const alignment = () => ({
    currentSrt: currentTrack ? path.basename(currentTrack.file) : '',
    previousSrt: previousTrack ? path.basename(previousTrack.file) : '',
    pairs: matchCues(currentTrack?.cues ?? [], previousTrack?.cues ?? []),
  });
  ctx.panel.onDidDispose(() => { version++; });

  return async message => {
    if (message.type === 'compareResume') {
      if (lastSource) ctx.panel.webview.postMessage({type: 'compareSource', payload: {...lastSource, ...alignment()}});
      if (lastAudio) ctx.panel.webview.postMessage({type: 'compareAudio', payload: lastAudio});
      return;
    }
    if (message.type === 'compareClear') {
      lastSource = lastAudio = undefined;
      version++;
      previous = '';
      currentTrack = previousTrack = undefined;
      return;
    }
    const subtitle = message.type === 'comparePickSubtitle';
    if (selecting || (!subtitle && message.type !== 'comparePick') || (subtitle && !previous)) return;
    const oldSide = message.payload?.side === 'previous';
    const token = version;
    selecting = true;
    try {
      const [file] = await vscode.window.showOpenDialog({
        title: subtitle ? (oldSide ? '选择上一版字幕' : '选择当前版字幕') : '选择上一版视频',
        defaultUri: vscode.Uri.file(path.dirname((!subtitle || oldSide) && previous ? previous : ctx.videoPath)),
        filters: subtitle ? { 'SRT 字幕': ['srt'] } : { '视频': ['mp4', 'mov', 'webm', 'm4v', 'mkv', 'ogg'] },
        canSelectFiles: true, canSelectFolders: false, canSelectMany: false,
      }) ?? [];
      if (!file || token !== version) return;
      const source = file.fsPath;
      if (subtitle) {
        const track = await readTrack(source);
        if (token !== version) return;
        if (oldSide) previousTrack = track;
        else currentTrack = track;
        post('compareSubtitles', alignment());
        return;
      }
      const stat = await fs.stat(source);
      const current = await fs.stat(ctx.videoPath);
      if (source === ctx.videoPath || (stat.ino && stat.ino === current.ino && stat.dev === current.dev)) {
        throw new Error('这是当前视频，请选另一个版本。');
      }
      if (!stat.isFile() || !stat.size) throw new Error('上一版视频不可用。');
      const tracks = await Promise.all([autoTrack(ctx.videoPath), autoTrack(source)]);
      if (token !== version) return;
      const mtimeMs = Math.floor(stat.mtimeMs);
      const src = uri(source, mtimeMs);
      previous = source;
      [currentTrack, previousTrack] = tracks;
      const id = ++version;
      post('compareSource', {
        id, file: source, name: path.basename(source), src, ...alignment(),
      });
      const config = ctx.getConfig();
      void prepareAudioSidecar({
        videoPath: source, cacheDir: ctx.cacheDir, mtimeMs, fileSize: stat.size,
        compatMode: config.audioCompatMode, customFfmpegPath: config.ffmpegPath,
      }).then(result => {
        if (id !== version) return;
        const audioSrc = result.audioFilePath ? uri(result.audioFilePath, mtimeMs) : '';
        post('compareAudio', { id, status: result.status, audioSrc });
      }).catch(() => {
        if (id === version) post('compareAudio', { id, status: 'error' });
      });
    } catch (e) {
      if (token === version) post('compareError', { text: e instanceof Error ? e.message : '对照文件读取失败' });
    } finally {
      selecting = false;
    }
  };
}
