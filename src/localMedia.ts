import * as vscode from 'vscode';
import * as path from 'node:path';

// VS Code may recreate a webview when localResourceRoots changes. Batch any
// additional picker-approved folders and let the page hand off its draft first.
export function localMedia(roots: vscode.Uri[]) {
  let panel: vscode.WebviewPanel | undefined;
  let requested = false;
  let snapshot: unknown;
  const extra = new Set<string>();
  const contains = (dir: vscode.Uri, file: string) => {
    const relative = path.relative(dir.fsPath, file);
    return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
  };
  function resolve(file: string, folder = path.dirname(file)) {
    const dir = roots.find(candidate => contains(candidate, file));
    // Keep the original scheme for VS Code's userdata audio cache.
    if (dir) return vscode.Uri.joinPath(dir, path.relative(dir.fsPath, file));
    extra.add(folder);
    if (panel && !requested) {
      requested = true;
      void panel.webview.postMessage({type: 'prepareMedia'});
    }
    return vscode.Uri.file(file);
  }
  function attach(target: vscode.WebviewPanel) {
    panel = target;
    const listener = target.webview.onDidReceiveMessage(msg => {
      if (msg?.type !== 'mediaPrepared' || !requested || !panel) return;
      snapshot = msg.payload;
      requested = false;
      roots = [...roots, ...Array.from(extra, folder => vscode.Uri.file(folder))];
      extra.clear();
      panel.webview.options = { ...panel.webview.options, localResourceRoots: roots };
    });
    target.onDidDispose(() => { listener.dispose(); panel = undefined; });
  }
  function takeSnapshot() {
    const value = snapshot;
    snapshot = undefined;
    return value;
  }
  return {roots, resolve, attach, takeSnapshot};
}
