import * as vscode from 'vscode';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';


interface SoundContext {
  panel: vscode.WebviewPanel;
  storageDir: string;
  mediaUri: (file: string, folder: string) => vscode.Uri;
}
type Status = 'pending' | 'keep' | 'skip';
type Pick = { status: Status; note: string };
// Absent until the first selection. An explicit false survives later selections.
type State = { version: 1; roots: string[]; active?: boolean; picks: Record<string, Pick> };
type Sound = { root: string; folder: string; name: string; path: string };
type Client = { panel: vscode.WebviewPanel; mediaUri: SoundContext['mediaUri']; known: Map<string, Sound> };

const supported = /\.(mp3|wav|flac|ogg|opus|weba|webm)$/i;
const sortByName = new Intl.Collator('zh-CN', { numeric: true }).compare;
const validStatus = (s: unknown): s is Status => s === 'keep' || s === 'skip' || s === 'pending';
const clients = new Map<string, Set<Client>>();
let pending: Promise<void> = Promise.resolve();

async function defaults(): Promise<string[]> {
  const roots: string[] = [];
  for (const name of ['剪映sfx', '光郡sfx']) {
    const dir = path.join(os.homedir(), 'Desktop', '光郡的账号', name);
    if ((await fs.stat(dir).catch(() => null))?.isDirectory()) roots.push(dir);
  }
  return roots;
}

async function loadState(file: string): Promise<State> {
  try {
    const data: State = JSON.parse(await fs.readFile(file, 'utf8'));
    if (data?.version !== 1 || !Array.isArray(data.roots)
      || (data.active !== undefined && typeof data.active !== 'boolean')
      || !data.roots.every(r => typeof r === 'string' && path.isAbsolute(r))
      || !data.picks || typeof data.picks !== 'object' || Array.isArray(data.picks)
      || Object.values(data.picks).some(p => !validStatus(p?.status) || typeof p?.note !== 'string')) {
      throw new Error('音效筛选记录格式异常，未覆盖原记录');
    }
    return data;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    return { version: 1, roots: await defaults(), picks: {} };
  }
}

export async function soundRoots(storageDir: string) {
  try { return (await loadState(path.join(storageDir, 'sounds.json'))).roots; }
  catch { return []; } // The soundsLoad response will surface any read error.
}

async function scan(roots: string[]) {
  const files = new Map<string, Sound>();
  const failed: string[] = [];
  async function walk(root: string, dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      failed.push(dir);
      return;
    }
    entries.sort((a, b) => sortByName(a.name, b.name));
    for (const item of entries) {
      if (item.name.startsWith('.') || item.isSymbolicLink()) continue;
      const file = path.join(dir, item.name);
      if (item.isDirectory()) await walk(root, file);
      else if (item.isFile() && supported.test(item.name) && !files.has(file)) {
        files.set(file, { name: item.name, path: file, root, folder: path.relative(root, dir) });
      }
    }
  }
  for (const root of roots) await walk(root, root);
  return { files, failed };
}

function markdown(state: State, files: Map<string, Sound>) {
  const lines = ['# 审片音效白名单', '',
    '只在明确需要音效且用途匹配时，才可使用下列文件。未列出的音效不要自行选用。没有合适的就留白。',
    '同类动作用同一种声音，避免频繁叠加。保留的音效无需全部使用。', ''];
  let count = 0;
  for (const file of files.keys()) {
    const pick = state.picks[file];
    if (pick?.status !== 'keep') continue;
    count++;
    lines.push('    ' + JSON.stringify({ 路径: file, 用途: pick.note }));
  }
  if (!count) lines.push('当前没有保留的音效，请勿自行添加音效。');
  return lines.join('\n') + '\n';
}

async function replace(file: string, data: string) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(tmp, data, { mode: 0o600, flag: 'wx' });
    await fs.rename(tmp, file);
  } finally {
    await fs.unlink(tmp).catch(() => {});
  }
}

// Queue clicks in the same host. Lock edits across separate VS Code windows, too.
async function serialize(storageDir: string, task: () => Promise<void>) {
  const run = pending.then(async () => {
    await fs.mkdir(storageDir, { recursive: true });
    const lock = path.join(storageDir, 'sounds.lock');
    for (let tries = 0; ; tries++) {
      try {
        await fs.mkdir(lock);
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
        const stat = await fs.stat(lock).catch(() => null);
        if (stat && Date.now() - stat.mtimeMs > 60000) await fs.rmdir(lock).catch(() => {});
        if (tries >= 100) throw new Error('另一窗口正在保存音效，请稍后重试');
        await delay(30);
      }
    }
    try { await task(); }
    finally { await fs.rmdir(lock); }
  });
  pending = run.catch(() => {});
  return run;
}

export function createSounds(ctx: SoundContext): (message: any) => Promise<void> {
  const { storageDir, panel } = ctx;
  const stateFile = path.join(storageDir, 'sounds.json');
  const listPath = path.join(storageDir, 'sounds-allowlist.md');
  const client: Client = { panel, mediaUri: ctx.mediaUri, known: new Map() };
  let disposed = false;
  panel.onDidDispose(() => {
    disposed = true;
    const group = clients.get(storageDir);
    group?.delete(client);
    if (!group?.size) clients.delete(storageDir);
  });

  function post(target: Client, type: string, payload: unknown) {
    void target.panel.webview.postMessage({ type, payload });
  }

  return async ({ type, payload }) => {
    try {
      if (type === 'soundsReveal') {
        if (client.known.has(payload?.path)) {
          await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(payload.path));
        }
        return;
      }
      if (type === 'soundsShowList') {
        await pending;
        await vscode.window.showTextDocument(vscode.Uri.file(listPath), { viewColumn: vscode.ViewColumn.Beside, preview: true });
        return;
      }
      if (!['soundsLoad', 'soundsSet', 'soundsActive', 'soundsAddRoot', 'soundsRemoveRoot', 'soundsResetRoots'].includes(type)) return;
      const add = type === 'soundsAddRoot' ? await vscode.window.showOpenDialog({
        canSelectMany: true, canSelectFiles: false, canSelectFolders: true, openLabel: '添加音效目录'
      }) : undefined;
      if (disposed) return;
      if (!clients.has(storageDir)) clients.set(storageDir, new Set());
      clients.get(storageDir)!.add(client);
      await serialize(storageDir, async () => {
        const state = await loadState(stateFile);
        const previous = JSON.stringify(state, null, 2) + '\n';
        if (type === 'soundsActive' && typeof payload?.active === 'boolean') state.active = payload.active;
        if (type === 'soundsResetRoots') state.roots = await defaults();
        if (type === 'soundsRemoveRoot') state.roots = state.roots.filter(r => r !== payload?.root);
        for (const uri of add ?? []) {
          if (uri.scheme === 'file' && !state.roots.includes(uri.fsPath)) state.roots.push(uri.fsPath);
        }
        const { files, failed } = await scan(state.roots);
        const changed = type === 'soundsSet';
        const file = payload?.path;
        if (changed) {
          if (!files.has(file) || !validStatus(payload.status)) throw new Error('请刷新音效库后重试');
          const note = typeof payload.note === 'string' ? payload.note.trim() : state.picks[file]?.note ?? '';
          state.picks[file] = { status: payload.status, note };
          if (payload.status !== 'pending') state.active ??= true;
        }
        const active = !!state.active;
        const next = JSON.stringify(state, null, 2) + '\n';
        const list = markdown(state, files);
        const lastList = await fs.readFile(listPath, 'utf8').catch(() => null);
        if (previous !== next) await replace(stateFile, next);
        try {
          if (lastList !== list) await replace(listPath, list);
        } catch (e) {
          if (previous !== next) await replace(stateFile, previous);
          throw e;
        }
        const targets = type === 'soundsLoad' ? [client] : clients.get(storageDir) ?? [];
        for (const target of targets) {
          if (target === client && disposed) continue;
          target.known = files;
          if (changed) {
            post(target, 'soundsChanged', { path: file, ...state.picks[file], active });
          } else {
            const items = Array.from(files.values(), item => ({
              ...item, ...(state.picks[item.path] ?? { status: 'pending', note: '' }),
              src: target.panel.webview.asWebviewUri(target.mediaUri(item.path, item.root)).toString()
            }));
            post(target, 'soundsLibrary', { roots: state.roots, items, listPath, active });
          }
        }
        if (!changed && failed.length && !disposed) {
          post(client, 'soundsError', { message: '无法读取音效目录，已跳过 ' + failed[0] });
        }
      });
    } catch (e) {
      if (!disposed) post(client, 'soundsError', { message: e instanceof Error ? e.message : String(e) });
    }
  };
}
