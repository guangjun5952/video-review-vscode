import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import { ExtensionConfig, ReviewSessionData } from './types';
import { createSounds, soundRoots } from './sounds';
import { localMedia } from './localMedia';
import { createCompare } from './compare';
import { prepareAudioSidecar } from './audioExtractor';

const STORAGE_INDEX_KEY = 'videoReview.sessionIndex';
const STORAGE_PREFIX = 'videoReview.session:';
const MAX_STORED_SESSIONS = 120;

class VideoReviewDocument implements vscode.CustomDocument {
  constructor(public readonly uri: vscode.Uri) {}
  dispose(): void {
    // Nothing to dispose
  }
}

export class VideoReviewEditorProvider
  implements vscode.CustomReadonlyEditorProvider<VideoReviewDocument>
{
  public static readonly viewType = 'videoReview.editor';

  constructor(private readonly context: vscode.ExtensionContext) {}

  public static register(context: vscode.ExtensionContext): vscode.Disposable {
    const provider = new VideoReviewEditorProvider(context);
    return vscode.window.registerCustomEditorProvider(
      VideoReviewEditorProvider.viewType,
      provider,
      {
        webviewOptions: {
          retainContextWhenHidden: true,
        },
        supportsMultipleEditorsPerDocument: false,
      }
    );
  }

  private soundPanel?: vscode.WebviewPanel;

  private async mediaOptions(roots: vscode.Uri[]) {
    const storage = this.context.globalStorageUri;
    const folders = await soundRoots(storage.fsPath);
    return localMedia([...roots, ...folders.map(folder => vscode.Uri.file(folder))]);
  }

  async openSoundLibrary() {
    const media = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    const local = await this.mediaOptions([media]);
    if (this.soundPanel) { this.soundPanel.reveal(); return; }
    const panel = this.soundPanel = vscode.window.createWebviewPanel(
      'videoReview.sounds', '筛选音效库', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: local.roots }
    );
    const webview = panel.webview;
    const asset = (name: string) => webview.asWebviewUri(vscode.Uri.joinPath(media, name));
    const handle = createSounds({
      panel, storageDir: this.context.globalStorageUri.fsPath, mediaUri: local.resolve,
    });
    local.attach(panel);
    const listener = webview.onDidReceiveMessage(async msg => {
      if (typeof msg?.type !== 'string') return;
      if (msg.type.startsWith('sounds')) await handle(msg);
      if (msg.type === 'copyText' && typeof msg.payload?.text === 'string') {
        await vscode.env.clipboard.writeText(msg.payload.text);
        vscode.window.setStatusBarMessage('$(check) 已复制', 2200);
      }
    });
    panel.onDidDispose(() => { listener.dispose(); this.soundPanel = undefined; });
    const nonce = getNonce();
    webview.html = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src ${webview.cspSource} blob:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
      <link rel="stylesheet" href="${asset('review.css')}">
      <link rel="stylesheet" href="${asset('sounds.css')}"></head>
      <body class="sound-workspace"><script nonce="${nonce}" src="${asset('sounds.js')}"></script></body></html>`;
  }

  openCustomDocument(
    uri: vscode.Uri,
    _openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken
  ): VideoReviewDocument {
    return new VideoReviewDocument(uri);
  }

  async resolveCustomEditor(
    document: VideoReviewDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    const filePath = document.uri.fsPath;
    const videoDir = path.dirname(filePath);
    const fileName = path.basename(filePath);
    const workspaceRelativePath = this.getRelativePath(document.uri);
    const audioCacheUri = vscode.Uri.joinPath(this.context.globalStorageUri, 'audio-cache');
    const audioCacheDir = audioCacheUri.fsPath;
    const videoHash = crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 12);
    const annotatedFramesUri = vscode.Uri.joinPath(
      this.context.globalStorageUri,
      'annotated-frames',
      videoHash
    );
    const annotatedFramesDir = annotatedFramesUri.fsPath;
    try {
      fs.mkdirSync(audioCacheDir, { recursive: true });
      fs.mkdirSync(annotatedFramesDir, { recursive: true });
    } catch {
      // will retry on demand
    }

    const local = await this.mediaOptions([
      vscode.Uri.joinPath(this.context.extensionUri, 'media'),
      vscode.Uri.file(videoDir), audioCacheUri, annotatedFramesUri,
    ]);
    webviewPanel.webview.options = { enableScripts: true, localResourceRoots: local.roots };
    local.attach(webviewPanel);
    const onSounds = createSounds({
      panel: webviewPanel, storageDir: this.context.globalStorageUri.fsPath, mediaUri: local.resolve,
    });
    const onCompare = createCompare({
      panel: webviewPanel, videoPath: filePath, cacheDir: audioCacheDir, mediaUri: local.resolve,
      getConfig: () => this.getConfig(),
    });

    const buildVideoPayload = (bustCache = false) => {
      let fileSize = 0;
      let mtimeMs = Date.now();
      try {
        const stat = fs.statSync(filePath);
        fileSize = stat.size;
        mtimeMs = Math.floor(stat.mtimeMs);
      } catch {
        // Ignore stat error if file temporarily absent during rewrite
      }
      const baseUri = webviewPanel.webview.asWebviewUri(document.uri).toString();
      const version = bustCache ? `${mtimeMs}-${Date.now()}` : `${mtimeMs}`;
      const videoSrc = `${baseUri}?v=${encodeURIComponent(version)}`;
      return { videoSrc, fileSize, mtimeMs };
    };

    let disposed = false;
    let audioReqSeq = 0;

    const extractAndPushAudio = async (
      mtimeMs: number,
      fileSize: number,
      forceRebuild = false
    ) => {
      const seq = ++audioReqSeq;
      const config = this.getConfig();
      if (config.audioCompatMode !== 'off') {
        webviewPanel.webview.postMessage({
          type: 'audioStatus',
          payload: { status: forceRebuild ? 'retrying' : 'extracting' },
        });
      }

      const result = await prepareAudioSidecar({
        videoPath: filePath,
        cacheDir: audioCacheDir,
        mtimeMs,
        fileSize,
        compatMode: config.audioCompatMode,
        customFfmpegPath: config.ffmpegPath,
        forceRebuild,
      });

      if (disposed || seq !== audioReqSeq) {
        return;
      }

      let audioSrc: string | null = null;
      if (result.status === 'ready' && result.audioFilePath) {
        const audioUri = vscode.Uri.joinPath(audioCacheUri, path.basename(result.audioFilePath));
        const baseAudioUri = webviewPanel.webview.asWebviewUri(audioUri).toString();
        const bust = forceRebuild ? `${mtimeMs}-${Date.now()}` : `${mtimeMs}`;
        audioSrc = `${baseAudioUri}?v=${encodeURIComponent(bust)}`;
      }

      webviewPanel.webview.postMessage({
        type: 'audioStatus',
        payload: {
          status: result.status,
          audioSrc,
          audioCodec: result.audioCodec ?? null,
          detectedFps: result.detectedFps ?? null,
          reason: result.reason ?? null,
        },
      });
    };

    const sendInit = () => {
      const config = this.getConfig();
      const saved = this.loadSession(filePath, config.defaultFps);
      const { videoSrc, fileSize, mtimeMs } = buildVideoPayload(false);

      const annotatedWebviewUrls: Record<string, string> = {};
      for (const c of saved.comments) {
        if (c.annotatedImagePath && fs.existsSync(c.annotatedImagePath)) {
          annotatedWebviewUrls[c.id] = webviewPanel.webview
            .asWebviewUri(vscode.Uri.file(c.annotatedImagePath))
            .toString();
        }
      }

      const extensionVersion =
        typeof this.context.extension?.packageJSON?.version === 'string'
          ? this.context.extension.packageJSON.version
          : '';

      webviewPanel.webview.postMessage({
        type: 'init',
        payload: {
          videoSrc,
          fileName,
          filePath,
          relativePath: workspaceRelativePath,
          fileSize,
          mtimeMs,
          extensionVersion,
          resumeDraft: local.takeSnapshot(),
          session: saved,
          annotatedWebviewUrls,
          config,
          layoutPref: this.context.globalState.get<'side' | 'bottom'>(
            'videoReview.layoutPref',
            config.defaultLayout
          ),
        },
      });

      void extractAndPushAudio(mtimeMs, fileSize);
    };

    // Watch video file changes (e.g. AI re-rendered and overwrote the video)
    let reloadTimer: NodeJS.Timeout | undefined;
    let lastMtime = 0;
    try {
      lastMtime = Math.floor(fs.statSync(filePath).mtimeMs);
    } catch {
      lastMtime = 0;
    }

    const triggerVideoReload = (reason: 'auto' | 'manual') => {
      if (reloadTimer) {
        clearTimeout(reloadTimer);
      }
      reloadTimer = setTimeout(() => {
        try {
          const stat = fs.statSync(filePath);
          const currentMtime = Math.floor(stat.mtimeMs);
          if (reason === 'auto' && (stat.size === 0 || currentMtime === lastMtime)) {
            return;
          }
          lastMtime = currentMtime;
          const payload = buildVideoPayload(true);
          webviewPanel.webview.postMessage({
            type: 'videoUpdated',
            payload: {
              ...payload,
              reason,
            },
          });
          void extractAndPushAudio(payload.mtimeMs, payload.fileSize);
        } catch {
          // File may still be mid-write
        }
      }, reason === 'auto' ? 600 : 0);
    };

    let fsWatcher: fs.FSWatcher | undefined;
    try {
      fsWatcher = fs.watch(videoDir, (_eventType, changedName) => {
        if (changedName && changedName.toString() === fileName) {
          triggerVideoReload('auto');
        }
      });
    } catch {
      // Fallback to VS Code watcher only
    }

    const wsWatcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(videoDir), fileName)
    );
    const onChangeSub = wsWatcher.onDidChange(() => triggerVideoReload('auto'));
    const onCreateSub = wsWatcher.onDidCreate(() => triggerVideoReload('auto'));

    const messageSub = webviewPanel.webview.onDidReceiveMessage(async (message) => {
      if (!message || typeof message.type !== 'string') {
        return;
      }

      if (message.type.startsWith('sounds')) return onSounds(message);
      if (message.type.startsWith('compare')) return onCompare(message);
      switch (message.type) {
        case 'ready': {
          sendInit();
          void onCompare({type: 'compareResume'});
          break;
        }
        case 'saveSession': {
          const session = message.payload as ReviewSessionData;
          if (session) {
            await this.saveSession(filePath, session);
          }
          break;
        }
        case 'saveLayout': {
          const layout = message.payload === 'bottom' ? 'bottom' : 'side';
          await this.context.globalState.update('videoReview.layoutPref', layout);
          break;
        }
        case 'copyPrompt': {
          const text = typeof message.payload?.text === 'string' ? message.payload.text : '';
          const count = typeof message.payload?.count === 'number' ? message.payload.count : 0;
          if (!text.trim()) {
            vscode.window.showWarningMessage('当前没有可复制的修改意见。');
            return;
          }
          await vscode.env.clipboard.writeText(text);
          webviewPanel.webview.postMessage({
            type: 'copied',
            payload: { count },
          });
          vscode.window.setStatusBarMessage(
            `$(check) 已复制 ${count} 条视频修改意见到剪贴板，可直接粘贴给 AI`,
            4000
          );
          break;
        }
        case 'reloadVideo': {
          triggerVideoReload('manual');
          break;
        }
        case 'retryAudio': {
          const { fileSize, mtimeMs } = buildVideoPayload(true);
          void extractAndPushAudio(mtimeMs, fileSize, true);
          break;
        }
        case 'cleanupAnnotatedFrames': {
          const paths = Array.isArray(message.payload?.filePaths)
            ? (message.payload.filePaths as unknown[]).filter(
                (p): p is string => typeof p === 'string' && p.length > 0
              )
            : [];
          for (const targetPath of paths) {
            if (targetPath.startsWith(annotatedFramesDir)) {
              try {
                if (fs.existsSync(targetPath)) {
                  fs.unlinkSync(targetPath);
                }
              } catch {
                // ignore
              }
            }
          }
          break;
        }
        case 'exportMarkdown': {
          const text = typeof message.payload?.text === 'string' ? message.payload.text : '';
          const baseName = path.parse(fileName).name;
          const defaultUri = vscode.Uri.file(
            path.join(videoDir, `${baseName}-修改意见.md`)
          );
          const saveUri = await vscode.window.showSaveDialog({
            defaultUri,
            filters: { Markdown: ['md'] },
            saveLabel: '导出修改意见',
          });
          if (saveUri) {
            await vscode.workspace.fs.writeFile(saveUri, Buffer.from(text, 'utf8'));
            vscode.window.showInformationMessage(`已导出修改意见：${path.basename(saveUri.fsPath)}`);
          }
          break;
        }
        case 'exportJson': {
          const data = message.payload as ReviewSessionData;
          const baseName = path.parse(fileName).name;
          const defaultUri = vscode.Uri.file(
            path.join(videoDir, `${baseName}.review.json`)
          );
          const saveUri = await vscode.window.showSaveDialog({
            defaultUri,
            filters: { JSON: ['json'] },
            saveLabel: '导出审片记录',
          });
          if (saveUri) {
            await vscode.workspace.fs.writeFile(
              saveUri,
              Buffer.from(JSON.stringify(data, null, 2), 'utf8')
            );
            vscode.window.showInformationMessage(`已导出审片记录：${path.basename(saveUri.fsPath)}`);
          }
          break;
        }
        case 'importJson': {
          const picked = await vscode.window.showOpenDialog({
            defaultUri: vscode.Uri.file(videoDir),
            canSelectMany: false,
            filters: { JSON: ['json'] },
            openLabel: '导入审片记录',
          });
          if (picked && picked[0]) {
            try {
              const raw = await vscode.workspace.fs.readFile(picked[0]);
              const parsed = JSON.parse(Buffer.from(raw).toString('utf8')) as ReviewSessionData;
              if (!parsed || !Array.isArray(parsed.comments)) {
                throw new Error('文件格式无效，缺少 comments 字段');
              }
              await this.saveSession(filePath, parsed);
              webviewPanel.webview.postMessage({
                type: 'sessionImported',
                payload: parsed,
              });
              vscode.window.showInformationMessage(
                `已导入 ${parsed.comments.length} 条审片记录`
              );
            } catch (err) {
              vscode.window.showErrorMessage(
                `导入审片记录失败：${err instanceof Error ? err.message : String(err)}`
              );
            }
          }
          break;
        }
        case 'saveAnnotatedFrame': {
          const commentId = typeof message.payload?.commentId === 'string' ? message.payload.commentId : '';
          const dataUrl = typeof message.payload?.dataUrl === 'string' ? message.payload.dataUrl : '';
          const timeSlug = typeof message.payload?.timeSlug === 'string'
            ? message.payload.timeSlug.replace(/[^a-zA-Z0-9_-]/g, '')
            : 'frame';
          if (!commentId || !dataUrl.startsWith('data:image/png;base64,')) {
            return;
          }
          try {
            fs.mkdirSync(annotatedFramesDir, { recursive: true });
            const base64 = dataUrl.slice('data:image/png;base64,'.length);
            const safeBase = path.parse(fileName).name.replace(/[^\w\u4e00-\u9fa5-]/g, '_').slice(0, 32) || 'video';
            const outFile = path.join(annotatedFramesDir, `${safeBase}_${timeSlug}_${commentId}.png`);
            fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
            webviewPanel.webview.postMessage({
              type: 'annotatedFrameSaved',
              payload: {
                commentId,
                filePath: outFile,
                webviewSrc: webviewPanel.webview.asWebviewUri(vscode.Uri.file(outFile)).toString(),
              },
            });
          } catch {
            // Non-fatal: textual coordinate descriptions still work
          }
          break;
        }
        case 'deleteAnnotatedFrame': {
          const targetPath = typeof message.payload?.filePath === 'string' ? message.payload.filePath : '';
          if (targetPath && targetPath.startsWith(annotatedFramesDir)) {
            try {
              if (fs.existsSync(targetPath)) {
                fs.unlinkSync(targetPath);
              }
            } catch {
              // ignore
            }
          }
          break;
        }
        case 'copyText': {
          const text = typeof message.payload?.text === 'string' ? message.payload.text : '';
          if (text) {
            await vscode.env.clipboard.writeText(text);
            vscode.window.setStatusBarMessage('$(check) 已复制到剪贴板', 2500);
          }
          break;
        }
        case 'revealInOS': {
          const customPath = typeof message.payload?.filePath === 'string' ? message.payload.filePath : '';
          const targetUri = customPath ? vscode.Uri.file(customPath) : document.uri;
          await vscode.commands.executeCommand('revealFileInOS', targetUri);
          break;
        }
        case 'confirmClearAll': {
          const answer = await vscode.window.showWarningMessage(
            `确定要清空「${fileName}」的全部审片评论（含全局意见与画面标注）吗？`,
            { modal: true },
            '清空全部'
          );
          if (answer === '清空全部') {
            try {
              if (fs.existsSync(annotatedFramesDir)) {
                for (const f of fs.readdirSync(annotatedFramesDir)) {
                  fs.unlinkSync(path.join(annotatedFramesDir, f));
                }
              }
            } catch {
              // ignore
            }
            webviewPanel.webview.postMessage({ type: 'clearAllConfirmed' });
          }
          break;
        }
      }
    });

    webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview);
    webviewPanel.onDidDispose(() => {
      disposed = true;
      if (reloadTimer) {
        clearTimeout(reloadTimer);
      }
      fsWatcher?.close();
      onChangeSub.dispose();
      onCreateSub.dispose();
      wsWatcher.dispose();
      messageSub.dispose();
    });
  }

  private getConfig(): ExtensionConfig {
    const cfg = vscode.workspace.getConfiguration('videoReview');
    return {
      defaultFps: cfg.get<number>('defaultFps', 30),
      defaultLayout: cfg.get<'side' | 'bottom'>('defaultLayout', 'side'),
      autoPauseOnType: cfg.get<boolean>('autoPauseOnType', true),
      includeFrameNumber: cfg.get<boolean>('includeFrameNumber', true),
      includeAbsolutePath: cfg.get<boolean>('includeAbsolutePath', true),
      includeAnnotatedImage: cfg.get<boolean>('includeAnnotatedImage', true),
      audioCompatMode: cfg.get<'auto' | 'always' | 'off'>('audioCompatMode', 'auto'),
      ffmpegPath: cfg.get<string>('ffmpegPath', ''),
    };
  }

  private getRelativePath(uri: vscode.Uri): string {
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (folder) {
      return path.relative(folder.uri.fsPath, uri.fsPath);
    }
    return path.basename(uri.fsPath);
  }

  private loadSession(filePath: string, defaultFps: number): ReviewSessionData {
    const key = `${STORAGE_PREFIX}${filePath}`;
    const stored = this.context.globalState.get<ReviewSessionData>(key);
    if (stored && Array.isArray(stored.comments)) {
      return stored;
    }
    return {
      version: 1,
      videoPath: filePath,
      fps: defaultFps,
      generalNote: '',
      comments: [],
      updatedAt: Date.now(),
    };
  }

  private async saveSession(filePath: string, session: ReviewSessionData): Promise<void> {
    const key = `${STORAGE_PREFIX}${filePath}`;
    const dataToSave: ReviewSessionData = {
      ...session,
      version: 1,
      videoPath: filePath,
      updatedAt: Date.now(),
    };
    await this.context.globalState.update(key, dataToSave);

    // Maintain bounded LRU index
    const index = this.context.globalState.get<string[]>(STORAGE_INDEX_KEY, []);
    const nextIndex = [filePath, ...index.filter((p) => p !== filePath)];
    if (nextIndex.length > MAX_STORED_SESSIONS) {
      const evicted = nextIndex.splice(MAX_STORED_SESSIONS);
      for (const oldPath of evicted) {
        await this.context.globalState.update(`${STORAGE_PREFIX}${oldPath}`, undefined);
      }
    }
    await this.context.globalState.update(STORAGE_INDEX_KEY, nextIndex);
  }

  private getHtmlForWebview(webview: vscode.Webview): string {
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'review.css')
    );
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'review.js')
    );
    const nonce = getNonce();

    const asset = (name: string) => webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', name));
    const html = /* html */ `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; media-src ${webview.cspSource} blob: data:; img-src ${webview.cspSource} data: blob:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';"
  />
  <title>Video Review</title>
  <link rel="stylesheet" href="${styleUri}" />
</head>
<body>
  <div id="app" class="app layout-side">
    <!-- Top Bar -->
    <header class="topbar">
      <div class="topbar-left">
        <span class="brand-dot" aria-hidden="true"></span>
        <span id="fileName" class="file-name" title="">加载中...</span>
        <span id="videoMeta" class="meta-pill"></span>
        <span id="audioStatusPill" class="audio-pill hidden"></span>
        <span id="updateBadge" class="update-badge hidden">视频已更新</span>
      </div>
      <div class="topbar-right">
        <span id="compareSlot"></span>
        <button class="icon-btn hidden" id="btnSounds" title="音效板 (S)" aria-expanded="false">
          <svg viewBox="0 0 18 18" width="15" height="15" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M2 8v2M5.5 5v8M9 2v14M12.5 6v6M16 8v2"/></svg>音效板
        </button>
        <button id="btnClearAll" class="icon-btn clear-all-btn hidden" title="一键清空全部评论与时间线节点（清空后支持 6 秒内撤销）">
          <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M5.5 1.5h5l.6 1.5H14v1.5H2V3h2.9l.6-1.5zM3.5 5.5h9l-.75 8.15A1.2 1.2 0 0 1 10.56 14.75H5.44a1.2 1.2 0 0 1-1.19-1.1L3.5 5.5z"/></svg>
          <span id="btnClearAllLabel">一键清空</span>
        </button>
        <button id="btnReloadVideo" class="icon-btn" title="重新加载视频文件（AI 重新导出后点此刷新）">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M13.45 2.55A7 7 0 1 0 14.93 9h-1.54a5.5 5.5 0 1 1-1.02-4.61L10 6.75h5v-5l-1.55 1.55z"/></svg>
          <span>刷新视频</span>
        </button>
        <button id="btnToggleLayout" class="icon-btn" title="切换评论栏位置（右侧 / 下方）">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M2 2h12a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zm8 1.5v9h3.5v-9H10zm-7.5 0v9h6v-9h-6z"/></svg>
          <span id="layoutLabel">底部栏</span>
        </button>
        <div class="dropdown-wrap">
          <button id="btnMore" class="icon-btn" title="更多操作与快捷键">
            <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M3 8a1.25 1.25 0 1 1 2.5 0A1.25 1.25 0 0 1 3 8zm3.75 0a1.25 1.25 0 1 1 2.5 0 1.25 1.25 0 0 1-2.5 0zM10.5 8a1.25 1.25 0 1 1 2.5 0 1.25 1.25 0 0 1-2.5 0z"/></svg>
          </button>
          <div id="moreMenu" class="dropdown-menu hidden">
            <button data-action="exportMarkdown">导出修改意见 (.md)</button>
            <button data-action="exportJson">备份审片数据 (.json)</button>
            <button data-action="importJson">导入审片数据 (.json)</button>
            <button data-action="revealInOS">在访达中显示视频</button>
            <div class="menu-divider"></div>
            <button data-action="showShortcuts">快捷键一览 (?)</button>
            <button data-action="clearResolved">仅清空已解决节点</button>
            <button data-action="clearAll" class="danger-item">一键清空全部节点</button>
            <div class="menu-divider"></div>
            <div id="extVersionLabel" class="menu-version">Video Review</div>
          </div>
        </div>
      </div>
    </header>

    <!-- Main Workspace -->
    <div class="workspace">
      <!-- Left / Top: Video Player Stage + Transport + Marker Timeline -->
      <section class="player-pane">
        <div id="stageContainer" class="stage-container">
          <!-- Floating Canvas Annotation Toolbar -->
          <div id="drawToolbar" class="draw-toolbar hidden">
            <div class="draw-tools-group">
              <button class="draw-tool-btn active" data-tool="freehand" title="自由画笔圈画 (1)">
                <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M12.146 1.854a1.5 1.5 0 0 1 2.122 2.122l-8.2 8.2-3.068.946.946-3.068 8.2-8.2zM2.5 13.5h11v1h-11v-1z"/></svg>
                <span>画笔</span>
              </button>
              <button class="draw-tool-btn" data-tool="rect" title="矩形框选 (2)">
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2.5" y="3.5" width="11" height="9" rx="1.2"/></svg>
                <span>方框</span>
              </button>
              <button class="draw-tool-btn" data-tool="ellipse" title="圆圈标注 (3)">
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><ellipse cx="8" cy="8" rx="5.5" ry="4.5"/></svg>
                <span>圆圈</span>
              </button>
              <button class="draw-tool-btn" data-tool="arrow" title="箭头指向 (4)">
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="13" x2="12.5" y2="3.5"/><polyline points="7,3.5 12.5,3.5 12.5,9"/></svg>
                <span>箭头</span>
              </button>
              <button class="draw-tool-btn" data-tool="pin" title="点击打坐标点 (5)">
                <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M8 1.5a4.5 4.5 0 0 0-4.5 4.5c0 3.25 4.5 8.5 4.5 8.5s4.5-5.25 4.5-8.5A4.5 4.5 0 0 0 8 1.5zm0 6.25a1.75 1.75 0 1 1 0-3.5 1.75 1.75 0 0 1 0 3.5z"/></svg>
                <span>标点</span>
              </button>
            </div>
            <div class="draw-divider"></div>
            <div class="draw-colors-group" id="drawColors">
              <button class="color-swatch active" data-color="#ef4444" style="--swatch:#ef4444" title="朱红"></button>
              <button class="color-swatch" data-color="#fbbf24" style="--swatch:#fbbf24" title="亮黄"></button>
              <button class="color-swatch" data-color="#38bdf8" style="--swatch:#38bdf8" title="天蓝"></button>
              <button class="color-swatch" data-color="#22c55e" style="--swatch:#22c55e" title="荧光绿"></button>
              <button class="color-swatch" data-color="#ffffff" style="--swatch:#ffffff" title="纯白"></button>
            </div>
            <div class="draw-divider"></div>
            <div class="draw-actions-group">
              <button id="btnUndoDraw" class="draw-act-btn" title="撤销上一笔 (⌘+Z)">撤销</button>
              <button id="btnClearDraw" class="draw-act-btn" title="清空当前画面标注">清空</button>
              <button id="btnExitDraw" class="draw-act-btn done" title="退出标注模式 (Esc)">完成</button>
            </div>
          </div>

          <div id="videoFrameBox" class="video-frame-box">
            <video id="video" preload="auto" playsinline></video>
            <audio id="audioTrack" preload="auto"></audio>
            <!-- Vector Annotation Canvas -->
            <canvas id="annotationCanvas" class="annotation-canvas"></canvas>
            <!-- Overlay for Spatial Pins -->
            <div id="pinLayer" class="pin-layer"></div>
            <!-- Big Play Feedback Indicator -->
            <div id="centerToast" class="center-toast hidden"></div>
          </div>
          <!-- Error overlay -->
          <div id="videoError" class="video-error hidden">
            <div class="error-title">无法直接播放该视频</div>
            <div id="videoErrorDetail" class="error-detail"></div>
          </div>
        </div>

        <!-- Custom Timeline with Comment Markers -->
        <div class="controls-dock">
          <div class="timeline-row">
            <div id="timelineTrack" class="timeline-track" role="slider" aria-label="视频进度条">
              <div class="timeline-rail"></div>
              <div id="timelineRangePreview" class="timeline-range-preview hidden"></div>
              <div id="timelineProgress" class="timeline-progress"></div>
              <div id="timelineMarkers" class="timeline-markers"></div>
              <div id="timelinePlayhead" class="timeline-playhead"></div>
              <div id="timelineHoverTip" class="timeline-hover-tip hidden"></div>
            </div>
          </div>

          <!-- Transport Bar -->
          <div class="transport-row">
            <div class="transport-left">
              <button id="btnPlay" class="ctrl-btn primary-play" title="播放 / 暂停 (Space)">
                <svg id="iconPlay" viewBox="0 0 16 16" width="15" height="15" fill="currentColor"><path d="M4 2.8v10.4L13 8 4 2.8z"/></svg>
                <svg id="iconPause" class="hidden" viewBox="0 0 16 16" width="15" height="15" fill="currentColor"><path d="M3.5 2.5h3v11h-3v-11zm6 0h3v11h-3v-11z"/></svg>
              </button>
              <button id="btnPrevFrame" class="ctrl-btn" title="上一帧 (←)">-1F</button>
              <button id="btnNextFrame" class="ctrl-btn" title="下一帧 (→)">+1F</button>
              <div class="timecode-box" title="当前时间 / 总时长 / 当前参考帧">
                <span id="currentTimeDisplay" class="tc-main">00:00.00</span>
                <span class="tc-sep">/</span>
                <span id="durationDisplay" class="tc-sub">00:00.00</span>
                <span id="frameDisplay" class="tc-frame">F0</span>
              </div>
            </div>

            <div class="transport-right">
              <button id="btnAnnotateMode" class="ctrl-btn toggle-btn" title="在画面上圈画 / 框选 / 箭头标注 (D)">
                <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M12.146 1.854a1.5 1.5 0 0 1 2.122 2.122l-8.2 8.2-3.068.946.946-3.068 8.2-8.2zM2.5 13.5h11v1h-11v-1z"/></svg>
                <span>画面标注</span>
              </button>
              <button id="btnLoop" class="ctrl-btn toggle-btn" title="循环播放">循环</button>
              <select id="speedSelect" class="ctrl-select" title="播放倍速">
                <option value="0.5">0.5x</option>
                <option value="0.75">0.75x</option>
                <option value="1" selected>1.0x</option>
                <option value="1.25">1.25x</option>
                <option value="1.5">1.5x</option>
                <option value="2">2.0x</option>
              </select>
              <select id="fpsSelect" class="ctrl-select" title="参考帧率（用于逐帧和提示词帧号）">
                <option value="24">24fps</option>
                <option value="25">25fps</option>
                <option value="30" selected>30fps</option>
                <option value="50">50fps</option>
                <option value="60">60fps</option>
              </select>
              <div class="volume-wrap">
                <button id="btnMute" class="ctrl-btn" title="静音 / 取消静音 (M)">
                  <svg id="iconVol" viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M2 5.5v5h3l3.75 3V2.5L5 5.5H2zm9.25-.65l-.85.85a3.2 3.2 0 0 1 0 4.6l.85.85a4.4 4.4 0 0 0 0-6.3z"/></svg>
                  <svg id="iconMuted" class="hidden" viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M2 5.5v5h3l3.75 3V2.5L5 5.5H2zm8.75.4L12.1 7.25l1.35-1.35.85.85-1.35 1.35 1.35 1.35-.85.85-1.35-1.35-1.35 1.35-.85-.85 1.35-1.35-1.35-1.35.85-.85z"/></svg>
                </button>
                <input id="volumeSlider" class="volume-slider" type="range" min="0" max="1" step="0.02" value="1" title="音量" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Resizer Handle -->
      <div id="paneResizer" class="pane-resizer" title="拖动调整评论栏大小"></div>

      <!-- Right / Bottom: Review Panel -->
      <aside id="reviewPane" class="review-pane">
        <!-- Review Header & Filters -->
        <div class="review-header">
          <div class="review-title-group">
            <span class="review-title">修改意见</span>
            <span id="commentCountBadge" class="count-badge">0</span>
          </div>
          <div class="filter-tabs" role="tablist">
            <button class="filter-tab active" data-filter="open">待改</button>
            <button class="filter-tab" data-filter="global">全局</button>
            <button class="filter-tab" data-filter="all">全部</button>
            <button class="filter-tab" data-filter="resolved">已解决</button>
          </div>
        </div>

        <!-- Undo Clear Banner -->
        <div id="undoClearBanner" class="undo-banner hidden">
          <span id="undoClearText">已清空全部评论与时间线节点</span>
          <button id="btnUndoClear" class="undo-btn">撤销</button>
        </div>

        <!-- Comments List -->
        <div id="commentList" class="comment-list"></div>

        <!-- Composer -->
        <div class="composer">
          <!-- Scope Switch: Timestamp vs Global -->
          <div class="composer-scope-row">
            <div class="scope-switch" role="tablist" aria-label="意见类型">
              <button type="button" id="btnScopeTimestamp" class="scope-btn active" data-scope="timestamp" title="绑定当前暂停的时间点 (G 切换)">
                <span>⏱ 当前时间点</span>
              </button>
              <button type="button" id="btnScopeGlobal" class="scope-btn" data-scope="global" title="不绑定时间点，适用于整条视频的全局意见 (G 切换)">
                <span>🌐 全局意见</span>
              </button>
            </div>
            <button type="button" id="btnQuickAnnotate" class="mini-pill-btn draw-trigger-btn" title="在当前画面上画圈/框选/箭头标注 (D)">
              ✏️ 画标注
            </button>
          </div>

          <div id="composerTimeMeta" class="composer-meta">
            <div class="time-pill-group">
              <button id="btnLockTime" class="time-pill" title="点击刷新为当前视频时间点">
                <span class="dot-live"></span>
                <span id="composerTimeLabel">00:00.00</span>
              </button>
              <button id="btnSetRange" class="mini-pill-btn" title="把当前播放点设为区间结束时间 (O)">+ 设区间</button>
              <button id="btnClearRange" class="mini-pill-btn hidden" title="清除区间，恢复单时间点">×</button>
            </div>
            <div class="draft-visual-badges">
              <div id="composerDrawBadge" class="pin-badge draw-badge hidden">
                <span id="composerDrawText">已画 1 处标注</span>
                <button id="btnClearDraftDraw" class="pin-clear" title="清除当前画面标注">×</button>
              </div>
              <div id="composerPinBadge" class="pin-badge hidden">
                <span id="composerPinText">画面标点</span>
                <button id="btnClearPin" class="pin-clear" title="清除画面标点">×</button>
              </div>
            </div>
          </div>

          <!-- Tag Quick Select -->
          <div id="tagChips" class="tag-chips">
            <button type="button" class="tag-chip" data-tag="画面">画面</button>
            <button type="button" class="tag-chip" data-tag="动效">动效</button>
            <button type="button" class="tag-chip" data-tag="字幕">字幕</button>
            <button type="button" class="tag-chip" data-tag="节奏">节奏</button>
            <button type="button" class="tag-chip" data-tag="音效">音效</button>
            <button type="button" class="tag-chip" data-tag="文案">文案</button>
          </div>

          <textarea
            id="commentInput"
            class="comment-input"
            rows="3"
            placeholder="暂停在要修改的地方直接写意见… (⌘+Enter 添加，按 D 在画面上画标注，按 G 切全局意见)"
          ></textarea>

          <div class="composer-actions">
            <span class="composer-hint">C 聚焦 · D 画标注 · G 切全局 · ⌘+Enter 提交</span>
            <button id="btnSubmitComment" class="btn-secondary">添加评论</button>
          </div>
        </div>

        <!-- Bottom Copy Prompt CTA -->
        <div class="export-bar">
          <label class="opt-check language-option" title="将内置指令、标签和标注说明切换为英文，保留意见原文和文件路径">
            <input type="checkbox" id="optEnglish" />
            <span>英文系统提示词</span>
          </label>
          <button id="btnPreviewPrompt" class="btn-ghost" title="预览并自定义复制给 AI 的提示词">预览</button>
          <button id="btnCopyPrompt" class="btn-primary" title="复制修改意见（⌘/Ctrl + Shift + C）" disabled>
            <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M4 2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V2zm2-.5a.5.5 0 0 0-.5.5v8a.5.5 0 0 0 .5.5h6a.5.5 0 0 0 .5-.5V2a.5.5 0 0 0-.5-.5H6zM2 5.5A.5.5 0 0 1 2.5 5H3v1.5h-.5v7a.5.5 0 0 0 .5.5h6v1.5H3a2 2 0 0 1-2-2v-7.5A.5.5 0 0 1 2 5.5z"/></svg>
            <span id="copyBtnText">复制修改意见</span>
            <span id="copyCount"></span>
          </button>
        </div>
      </aside>
    </div>

    <!-- Prompt Preview Modal -->
    <div id="promptModal" class="modal-backdrop hidden">
      <div class="modal-card">
        <div class="modal-header">
          <span>预览发送给 AI 的修改意见提示词</span>
          <button id="btnClosePromptModal" class="modal-close">×</button>
        </div>
        <div class="modal-options">
          <label class="opt-check language-option" title="将内置指令、标签和标注说明切换为英文，保留意见原文和文件路径">
            <input type="checkbox" id="optEnglishPreview" />
            <span>英文系统提示词</span>
          </label>
          <label class="opt-check">
            <input type="checkbox" id="optIncludeResolved" />
            <span>包含已解决项</span>
          </label>
          <label class="opt-check">
            <input type="checkbox" id="optIncludeFrames" checked />
            <span>附带参考帧号</span>
          </label>
          <label class="opt-check">
            <input type="checkbox" id="optIncludePath" checked />
            <span>包含视频绝对路径</span>
          </label>
          <label class="opt-check">
            <input type="checkbox" id="optIncludeImages" checked />
            <span>附带标注截图路径</span>
          </label>
        </div>
        <textarea id="promptPreviewText" class="prompt-preview-textarea" readonly></textarea>
        <div class="modal-footer">
          <button id="btnModalExportMd" class="btn-ghost">导出为 .md</button>
          <button id="btnModalCopy" class="btn-primary">一键复制给 AI</button>
        </div>
      </div>
    </div>

    <!-- Image Lightbox Modal -->
    <div id="imageLightboxModal" class="modal-backdrop hidden">
      <div class="modal-card modal-lightbox">
        <div class="modal-header">
          <span id="lightboxTitle">画面标注预览</span>
          <button id="btnCloseLightbox" class="modal-close">×</button>
        </div>
        <div class="lightbox-body">
          <img id="lightboxImg" src="" alt="标注画面" />
        </div>
        <div class="modal-footer">
          <button id="btnLightboxCopyPath" class="btn-ghost hidden">复制截图路径</button>
          <button id="btnLightboxReveal" class="btn-ghost hidden">在访达中显示</button>
          <button id="btnLightboxClose" class="btn-primary">关闭</button>
        </div>
      </div>
    </div>

    <!-- Shortcuts Help Modal -->
    <div id="shortcutsModal" class="modal-backdrop hidden">
      <div class="modal-card modal-sm">
        <div class="modal-header">
          <span>审片快捷键</span>
          <button id="btnCloseShortcutsModal" class="modal-close">×</button>
        </div>
        <div class="shortcut-grid">
          <div class="sc-row"><kbd>Space</kbd><span>播放 / 暂停</span></div>
          <div class="sc-row"><kbd>←</kbd> / <kbd>→</kbd><span>逐帧后退 / 前进（Shift 为 ±1 秒）</span></div>
          <div class="sc-row"><kbd>J</kbd> / <kbd>K</kbd> / <kbd>L</kbd><span>后退 2 秒 / 暂停 / 播放</span></div>
          <div class="sc-row"><kbd>D</kbd><span>开启 / 退出画面标注（画笔/方框/圆圈/箭头/标点）</span></div>
          <div class="sc-row"><kbd>1</kbd>~<kbd>5</kbd><span>标注模式下切换工具</span></div>
          <div class="sc-row"><kbd>⌘ + Z</kbd><span>标注模式下撤销上一笔</span></div>
          <div class="sc-row desktop-tools hidden"><kbd>S</kbd><span>音效板 · 搜索、配画面、快速筛选</span></div>
          <div class="sc-row desktop-tools hidden"><kbd>B</kbd><span>选择上一版后，按住对照，松开返回</span></div>
          <div class="sc-row"><kbd>G</kbd><span>切换「全局修改意见」/「当前时间点」</span></div>
          <div class="sc-row"><kbd>C</kbd><span>暂停并聚焦评论输入框</span></div>
          <div class="sc-row"><kbd>I</kbd> / <kbd>O</kbd><span>设定评论入点 / 区间出点</span></div>
          <div class="sc-row"><kbd>Shift + 点击画面</kbd><span>快速在画面上打坐标点</span></div>
          <div class="sc-row"><kbd>⌘ + Enter</kbd><span>提交当前评论</span></div>
          <div class="sc-row"><kbd>⌘ + Shift + C</kbd><span>复制原始意见（预览时复制当前版本）</span></div>
          <div class="sc-row"><kbd>R</kbd><span>刷新视频文件（重新渲染后）</span></div>
          <div class="sc-row"><kbd>M</kbd><span>静音切换</span></div>
        </div>
      </div>
    </div>
  </div>

  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
    // The standalone Codex bridge reads the base HTML literal without VS Code's local media tools.
    const extras = ['sounds', 'compare'].map(name =>
      `<link rel="stylesheet" href="${asset(name + '.css')}"><script nonce="${nonce}" src="${asset(name + '.js')}"></script>`
    ).join('\n');
    return html.replace('<script nonce=', extras + '<script nonce=');
  }
}

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < 32; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}
