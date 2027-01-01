import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import type { Uri, WebviewPanel } from 'vscode';
import { createCompare } from '../src/compare';
import { createSounds } from '../src/sounds';
import { window as picker, withDialogs, type Dialogs } from './dialogs';

type Options = {
  videoPath: string;
  storageDir: string;
  mediaUri: (file: string) => string;
  dialogs?: Dialogs;
};
type Message = { type: string; payload?: unknown };
const soundActions = new Set(['soundsLoad', 'soundsSet', 'soundsActive', 'soundsAddRoot',
  'soundsRemoveRoot', 'soundsShowList', 'soundsReveal']);
const compareActions = new Set(['comparePick', 'comparePickSubtitle', 'compareClear', 'compareResume']);

export async function pickVideo(): Promise<string | undefined> {
  const selected = await withDialogs(undefined, () => picker.showOpenDialog({
    canSelectFolders: false, title: '选择要审片的视频',
  }));
  return selected?.[0].fsPath;
}

// Seed an empty library instead of invoking the VS Code host's automatic desktop
// discovery. The exclusive write leaves existing selections and invalid files intact.
async function ensureLibrary(storageDir: string) {
  await mkdir(storageDir, { recursive: true, mode: 0o700 });
  try {
    await writeFile(path.join(storageDir, 'sounds.json'), '{"version":1,"roots":[],"picks":{}}\n',
      { flag: 'wx', mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
  }
}

export function createDesktop({ videoPath, storageDir, mediaUri, dialogs }: Options) {
  // One controller per review. A sound-library change may notify other panels;
  // never mix those notifications into an unrelated HTTP response.
  const replies = new AsyncLocalStorage<Message[]>();
  const disposers: Array<() => void> = [];
  let disposed = false;
  const panel = {
    onDidDispose(callback: () => void) { disposers.push(callback); },
    webview: {
      asWebviewUri: (uri: Uri) => uri,
      postMessage(message: Message) {
        if (!disposed) replies.getStore()?.push(message);
        return Promise.resolve(!disposed);
      },
    },
  } as unknown as WebviewPanel;
  const resource = (file: string) => ({ toString: () => mediaUri(file) }) as Uri;
  const sounds = createSounds({ panel, storageDir, mediaUri: resource });
  const compare = createCompare({
    panel, videoPath, cacheDir: storageDir, mediaUri: resource,
    getConfig: () => ({
      audioCompatMode: 'off', ffmpegPath: '', defaultFps: 30, defaultLayout: 'side',
      autoPauseOnType: true, includeFrameNumber: true, includeAbsolutePath: true, includeAnnotatedImage: true,
    }),
  });

  async function dispatch(message: Message): Promise<Message[]> {
    if (disposed || typeof message?.type !== 'string') return [];
    // WorkBuddy has no implicit desktop roots, including on a stale client's reset.
    const type = message.type === 'soundsResetRoots' ? 'soundsLoad' : message.type;
    const output: Message[] = [];
    await replies.run(output, () => withDialogs(dialogs, async () => {
      if (soundActions.has(type)) {
        try {
          await ensureLibrary(storageDir);
          if (!disposed) await sounds({ type, payload: message.payload });
        } catch (e) {
          output.push({ type: 'soundsError', payload: { message: e instanceof Error ? e.message : '音效库不可用' } });
        }
      } else if (compareActions.has(type)) {
        await compare({ type, payload: message.payload });
      }
    }));
    return output;
  }

  dispatch.dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const cleanup of disposers) cleanup();
    replies.disable();
  };
  return dispatch;
}
