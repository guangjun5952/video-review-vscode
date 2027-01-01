// The WorkBuddy bundle aliases "vscode" to this narrow adapter. Only the host
// supplies picker functions; HTTP messages never provide picker results.
import { AsyncLocalStorage } from 'node:async_hooks';
import { execFile } from 'node:child_process';
import { realpath, stat } from 'node:fs/promises';
import * as path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
type Picker = 'folders' | 'video' | 'subtitle';
export type Dialogs = {
  pick: (kind: Picker, title: string, directory?: string) => Promise<string[] | undefined>;
  reveal?: (file: string) => Promise<void>;
  showList?: (file: string) => Promise<void>;
};
const extensions = {
  folders: [],
  video: ['mp4', 'mov', 'webm', 'm4v', 'mkv', 'ogg'],
  subtitle: ['srt'],
};

// Keep user-supplied filenames outside the script. JSON also preserves commas,
// quotes, Unicode and line breaks in multi-folder selections.
const pickerScript = `
ObjC.import('AppKit')
function run(argv) {
  var options = JSON.parse(argv[0])
  var app = $.NSApplication.sharedApplication
  app.setActivationPolicy(Number($.NSApplicationActivationPolicyAccessory))
  var panel = $.NSOpenPanel.openPanel
  panel.message = options.title
  panel.canChooseFiles = !options.folders
  panel.canChooseDirectories = options.folders
  panel.allowsMultipleSelection = options.folders
  if (options.directory) panel.directoryURL = $.NSURL.fileURLWithPath(options.directory)
  if (options.extensions.length) panel.allowedFileTypes = $(options.extensions)
  app.activateIgnoringOtherApps(true)
  if (Number(panel.runModal) !== Number($.NSModalResponseOK)) return '[]'
  var files = []
  for (var i = 0; i < panel.URLs.count; i++) {
    files.push(ObjC.unwrap(panel.URLs.objectAtIndex(i).path))
  }
  return JSON.stringify(files)
}`;

const mac: Dialogs = {
  async pick(kind, title, directory) {
    const args = { title, directory, folders: kind === 'folders', extensions: extensions[kind] };
    const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', pickerScript, JSON.stringify(args)]);
    return JSON.parse(stdout);
  },
  async reveal(file) { await run('/usr/bin/open', ['-R', file]); },
  async showList(file) { await run('/usr/bin/open', ['-t', file]); },
};

const context = new AsyncLocalStorage<Dialogs>();
export function withDialogs<T>(dialogs: Dialogs | undefined, task: () => Promise<T>) {
  return context.run(dialogs ?? mac, task);
}

type FileUri = { fsPath: string; scheme: 'file' };
export const Uri = { file: (fsPath: string): FileUri => ({ scheme: 'file', fsPath }) };
export const ViewColumn = { Beside: 2 };

export const window = {
  async showOpenDialog(options: {
    canSelectFolders: boolean; title?: string; openLabel?: string;
    defaultUri?: FileUri; filters?: Record<string, string[]>;
  }) {
    const kind: Picker = options.canSelectFolders ? 'folders'
      : Object.values(options.filters ?? {}).flat().includes('srt') ? 'subtitle' : 'video';
    const paths = await context.getStore()!.pick(kind, options.title || options.openLabel || '选择', options.defaultUri?.fsPath);
    if (!paths?.length) return undefined;
    const result = [];
    for (const selected of kind === 'folders' ? paths : paths.slice(0, 1)) {
      if (!path.isAbsolute(selected)) throw new Error('选择的路径无效。');
      const file = await realpath(selected);
      const info = await stat(file);
      if (kind === 'folders' ? !info.isDirectory()
        : !info.isFile() || !extensions[kind].includes(path.extname(file).slice(1).toLowerCase())) {
        throw new Error('请选择与当前操作匹配的文件或目录。');
      }
      result.push(Uri.file(file));
    }
    return result;
  },
  async showTextDocument(uri: FileUri) {
    // The shared sounds controller generates this path, never the web page.
    await context.getStore()!.showList?.(uri.fsPath);
  },
};

export const commands = {
  async executeCommand(command: string, uri: FileUri) {
    // createSounds has already checked membership in the last scanned library.
    if (command === 'revealFileInOS') await context.getStore()!.reveal?.(uri.fsPath);
  },
};
