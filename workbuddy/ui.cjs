'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// Keep the published editor's controls, prompt builder and pointer handling in
// one place. Fail the build if a host-specific adaptation no longer applies.
function replace(source, pattern, replacement) {
  const result = source.replace(pattern, () => replacement);
  if (source === result) throw new Error('审片界面模板已变化，请检查 ' + pattern);
  return result;
}

function buildUI(root) {
  const provider = readFileSync(join(root, 'src/videoReviewProvider.ts'), 'utf8');
  const template = provider.match(/\/\* html \*\/\s*`(<!DOCTYPE html>[\s\S]*?<\/html>)`/);
  if (!template) throw new Error('找不到审片界面模板');
  let html = template[1];
  html = replace(html, /\$\{webview\.cspSource\}/g, "'self'");
  html = replace(html, "script-src 'nonce-${nonce}';",
    "script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none';");
  html = replace(html, '<title>Video Review</title>', `<title>审片精灵 · WorkBuddy</title>
  <meta name="referrer" content="no-referrer" />
  <link rel="icon" href="icon.png" />`);
  html = replace(html, '<link rel="stylesheet" href="${styleUri}" />',
    ['review', 'compare', 'sounds', 'workbuddy'].map(name =>
      `<link rel="stylesheet" href="${name}.css" />`).join('\n  '));
  html = replace(html, '<script nonce="${nonce}" src="${scriptUri}"></script>',
    ['bridge', 'sounds', 'compare', 'review'].map(name =>
      `<script src="${name}.js"></script>`).join('\n  '));
  html = replace(html, '<span class="brand-dot" aria-hidden="true"></span>',
    '<img src="icon.png" class="wb-icon" alt="审片精灵" title="审片精灵 · WorkBuddy" />');
  html = replace(html, '<div class="topbar-right">', `<button type="button" id="wbStatus" aria-live="polite" disabled>连接中</button>
      <div class="topbar-right">`);
  html = replace(html, '<div class="workspace">', `<div id="wbNotice" role="alert" hidden>
      <span id="wbReason"></span>
      <button type="button" id="wbBackup" hidden>备份意见</button>
      <button type="button" id="wbAction" hidden></button>
    </div>
    <div class="workspace">`);
  html = replace(html, 'C 聚焦 · D 画标注 · G 切全局 · ⌘+Enter 提交',
    '⌘+Enter 提交 · 回 WorkBuddy 说「按意见改」');
  if (html.includes('${') || /\b(?:href|src)="(?:https?:)?\/\//.test(html)) {
    throw new Error('审片界面存在未替换的资源引用');
  }

  let js = readFileSync(join(root, 'media/review.js'), 'utf8');
  const patch = (from, to) => { js = replace(js, from, to); };
  patch('解决 VS Code 无声音问题', '解决预览无声音问题');
  patch('建议导出 H.264 / MP4 进行审片。', '回 WorkBuddy 说「用兼容预览打开这版」，或导出 H.264 / MP4。');
  patch(/Video Review/g, '审片精灵 · WorkBuddy');
  // Only the local bridge dispatches synthetic messages. Ignore messages
  // posted by the embedding page or another tab.
  patch("window.addEventListener('message', (event) => {",
    "window.addEventListener('wb-review', (event) => {");
  patch('const msg = event.data;', 'const msg = event.detail;');
  patch("case 'init': {", `case 'wbLayout': applyLayout(msg.payload); break;
      case 'init': {`);
  patch(/  let saveTimer = null;[\s\S]*?\n  \}\n/, `  function scheduleSaveSession() {
    const prompt = getOpenCount() ? buildAiPrompt(promptOptions(false)).text : '未解决 0 条';
    vscode.postMessage({
      type: 'saveSession', prompt,
      payload: {
        version: 1, videoPath: state.filePath, fps: state.fps, generalNote: '',
        comments: state.comments, updatedAt: Date.now(),
      },
    });
  }
`);
  // A read-only visit must not rewrite a migrated legacy session.
  patch(/        if \(session\?\.generalNote && session\.generalNote\.trim\(\)\) \{\s+scheduleSaveSession\(\);\s+\}/, '');
  patch('state.comments = migrateSessionComments(imported);', `commitPendingUndoCleanup();
          state.activeCommentId = state.editingCommentId = null;
          state.annotatedWebviewSrcMap.clear();
          state.comments = migrateSessionComments(imported);`);
  patch('state.fps = imported.fps || state.fps;', `state.fps = imported.fps || state.fps;
          scheduleSaveSession();`);
  // A screenshot can complete while its comment is in the 6-second undo buffer.
  patch('const c = state.comments.find((item) => item.id === commentId);', `const undo = state.undoClearSnapshot;
        const removed = undo?.comments.find(item => item.id === commentId);
        if (removed && filePath) {
          removed.annotatedImagePath = filePath;
          if (webviewSrc) undo.annotatedWebviewSrcMap.set(commentId, webviewSrc);
        }
        const c = state.comments.find((item) => item.id === commentId);`);
  patch('src="${c.thumbnail}"', 'src="${escapeHtml(c.thumbnail)}"');
  patch('title="画面坐标 (${c.pin.x}%, ${c.pin.y}%)"',
    'title="画面坐标 (${escapeHtml(c.pin.x)}%, ${escapeHtml(c.pin.y)}%)"');

  // Keep one *unmarked* frame so undo/clear still affect the final composite
  // after the reviewer seeks to the end of a range.
  patch('  function captureCompositeFrame(maxWidth, mimeType, quality, strokes, pin) {', `  let draftFrame = null;
  function rememberDraftFrame() {
    if (draftFrame && (state.draftPin || state.draftAnnotations.length) &&
        annotationInRange(draftFrame.time, state.draftTime, state.draftEndTime)) return;
    draftFrame = null;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / video.videoWidth, 2560 / video.videoHeight);
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    try {
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      draftFrame = { canvas, time: video.currentTime };
    } catch { /* Fall back to the player if the current frame is available. */ }
  }

  function captureCompositeFrame(maxWidth, mimeType, quality, strokes, pin, frame) {`);
  patch('state.draftAnnotations.push(stroke);', 'rememberDraftFrame();\n      state.draftAnnotations.push(stroke);');
  patch('state.draftPin = { x, y, label };', 'rememberDraftFrame();\n    state.draftPin = { x, y, label };');
  patch(/      if \(!video\.videoWidth \|\| !video\.videoHeight \|\| video\.readyState < 2\)[\s\S]*?const targetH = .*?;/,
    `      if (!frame && (!video.videoWidth || !video.videoHeight || video.readyState < 2)) return null;
      const width = frame?.width || video.videoWidth;
      const height = frame?.height || video.videoHeight;
      const scale = Math.min(1, maxWidth / width);
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));`);
  patch('ctx.drawImage(video, 0, 0, targetW, targetH);', 'ctx.drawImage(frame || video, 0, 0, targetW, targetH);');
  patch('const nearPlayhead = Math.abs((video.currentTime || 0) - startTime) < 0.85;',
    `const frame = (annotations.length || pin) && draftFrame &&
        annotationInRange(draftFrame.time, startTime, endTime) ? draftFrame.canvas : null;
      const nearPlayhead = frame || Math.abs((video.currentTime || 0) - startTime) < 0.85;`);
  patch(/, annotations, pin\)/g, ', annotations, pin, frame)');
  patch('    // Reset draft', '    draftFrame = null;\n    // Reset draft');
  return { html, js };
}

module.exports = { buildUI };
