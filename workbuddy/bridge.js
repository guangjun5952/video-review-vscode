(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const send = (type, payload) =>
    window.dispatchEvent(new CustomEvent('wb-review', { detail: { type, payload } }));
  const badge = byId('wbStatus');
  const notice = byId('wbNotice');
  const action = byId('wbAction');
  const backup = byId('wbBackup');
  const narrow = matchMedia('(max-width: 739px)');
  const frames = new Map();
  const failedFrames = new Map();
  const obsolete = new Set();
  const tools = { sounds: Promise.resolve(), compare: Promise.resolve() };
  let initialized = false, checking = false, writing = false, conflict = false;
  let revision, stamp, pending, error, saved = false, offline = false, sourceChanged = false;
  let layout = innerWidth < 960 ? 'bottom' : 'side';
  try { layout = localStorage.getItem('wb-review-layout') || layout; } catch { /* private preview */ }
  const currentLayout = () => narrow.matches ? 'bottom' : layout;
  narrow.addEventListener('change', () => { if (initialized) send('wbLayout', currentLayout()); });

  async function request(route, message) {
    const response = await fetch(route, {
      cache: 'no-store',
      ...(message ? {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
      } : {}),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || result.error) {
      const failure = new Error(result?.error || '本机服务响应异常 (' + response.status + ')');
      failure.status = response.status;
      throw failure;
    }
    return result;
  }

  function dirty() {
    return !!(writing || pending || frames.size || failedFrames.size);
  }

  function status() {
    const retry = !!error && !conflict && initialized;
    badge.disabled = !retry;
    badge.onclick = retry ? retrySave : null;
    badge.dataset.state = conflict || error || offline ? 'error' : dirty() ? 'saving' : 'ready';
    badge.textContent = conflict ? '版本冲突' : error ? (retry ? '重试保存' : '加载失败') :
      dirty() ? '保存中…' : offline ? '连接中断' : saved ? '已保存' : '自动保存';
    badge.title = error || (saved ? '回到 WorkBuddy 对话说「按意见改」' : '添加评论后自动保存到本机');
    notice.hidden = !error && !sourceChanged;
    byId('wbReason').textContent = error || '同一路径下的视频已更新，请对照新版核实原有意见和时间码。';
    backup.hidden = !error || !initialized;
    action.hidden = !error || retry;
    action.textContent = '刷新页面';
    action.onclick = () => location.reload();
  }
  backup.onclick = () => document.querySelector('[data-action="exportJson"]').click();
  window.addEventListener('beforeunload', event => {
    if (dirty()) { event.preventDefault(); event.returnValue = ''; }
  });

  function stopOnConflict() {
    conflict = true;
    error = '另一窗口已更新审片意见。已停止写入，请先备份本页意见，再刷新页面。';
    status();
  }

  // Delete only after the session no longer references these frames. The
  // server checks the revision and all live paths again before removing any.
  async function collectFrames() {
    if (!obsolete.size || dirty() || conflict) return;
    const filePaths = [...obsolete];
    obsolete.clear();
    try {
      await request('api', { type: 'cleanupAnnotatedFrames', payload: { filePaths }, revision });
    } catch {
      for (const path of filePaths) obsolete.add(path);
    }
  }

  // A single writer keeps the revision and the on-disk prompt in step. While
  // a request is in flight, edits replace only the next queued snapshot.
  async function save() {
    if (!initialized || conflict || writing) return;
    writing = true;
    error = null;
    status();
    try {
      while (frames.size || pending) {
        if (frames.size) {
          const [id, frame] = frames.entries().next().value;
          frames.delete(id);
          try {
            const result = await request('api', { ...frame, revision });
            if (result.commentId !== id || !result.filePath) throw new Error('截图保存结果不完整');
            // The editor now enqueues a fresh session containing the image path.
            send('annotatedFrameSaved', result);
          } catch (failure) {
            failedFrames.set(id, frame);
            if (failure.status === 409) throw failure;
          }
          continue;
        }
        const snapshot = pending;
        const result = await request('api', { ...snapshot, revision });
        if (result.revision == null) throw new Error('本机服务未返回审片版本');
        revision = result.revision;
        saved = true;
        offline = false;
        if (pending === snapshot) pending = null;
        for (const id of failedFrames.keys()) {
          if (!snapshot.payload.comments.some(c => c.id === id)) failedFrames.delete(id);
        }
      }
      if (failedFrames.size) error = '意见已保存，部分截图未写入。请点击「重试保存」。';
    } catch (failure) {
      if (failure.status === 409) stopOnConflict();
      else error = '意见尚未保存，请重试或先备份。' + failure.message;
    } finally {
      writing = false;
      status();
      collectFrames();
    }
  }

  function retrySave() {
    for (const [id, frame] of failedFrames) frames.set(id, frame);
    failedFrames.clear();
    save();
  }

  async function checkVideo(manual = false) {
    if (checking && !manual) return;
    checking = true;
    const before = revision;
    try {
      const meta = await request('stat');
      offline = false;
      sourceChanged = !!meta.sourceChanged;
      if (!dirty() && before === revision && meta.revision !== revision) stopOnConflict();
      if (manual || meta.videoSrc !== stamp) {
        stamp = meta.videoSrc;
        send('videoUpdated', { ...meta, reason: manual ? 'manual' : 'changed' });
      }
    } catch {
      offline = true;
    } finally {
      checking = false;
      status();
    }
  }

  async function start() {
    const app = byId('app');
    app.inert = true;
    try {
      const data = await request('init');
      if (!data.videoSrc || data.revision == null) throw new Error('审片信息不完整');
      revision = data.revision;
      stamp = data.videoSrc;
      sourceChanged = !!data.sourceChanged;
      initialized = true;
      document.title = data.fileName + ' · 审片精灵 · WorkBuddy';
      send('init', { ...data, layoutPref: currentLayout() });
      send('audioStatus', { status: 'native', detectedFps: data.session?.fps ? null : data.fps });
      setInterval(checkVideo, 4000);
    } catch (failure) {
      initialized = false;
      error = '无法打开审片记录。' + failure.message;
      byId('fileName').textContent = '加载失败';
      document.querySelector('.workspace').inert = true;
      document.querySelector('.topbar-right').inert = true;
    } finally {
      app.inert = false;
      status();
    }
  }

  function runTool(lane, msg) {
    tools[lane] = tools[lane].then(async () => {
      const data = await request('api', msg);
      for (const reply of data.messages) {
        if (reply.type.startsWith(lane)) send(reply.type, reply.payload);
      }
    }).catch(failure => send(lane + 'Error', { message: failure.message, text: failure.message }));
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Some embedded webviews disable the asynchronous Clipboard API.
      const focus = document.activeElement;
      const field = document.createElement('textarea');
      field.value = text;
      field.style.cssText = 'position:fixed;opacity:0;left:0;top:0';
      document.body.append(field);
      field.select();
      try {
        if (!document.execCommand('copy')) throw new Error('复制失败，请从预览中手动复制。');
      } finally {
        field.remove();
        focus?.focus({ preventScroll: true });
      }
    }
  }

  function download(name, text, type) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }

  function readBackup(data) {
    const validPoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
    const ids = new Set();
    if (!Array.isArray(data?.comments) ||
        (data.generalNote != null && typeof data.generalNote !== 'string') ||
        (data.fps != null && !(Number.isFinite(data.fps) && data.fps > 0 && data.fps <= 1000))) throw new Error();
    for (const c of data.comments) {
      if (!c || typeof c.id !== 'string' || !/^[\w-]{1,128}$/.test(c.id) || ids.has(c.id) ||
          typeof c.text !== 'string' || (c.scope !== 'global' && (!Number.isFinite(c.time) || c.time < 0 ||
            (c.endTime != null && (!Number.isFinite(c.endTime) || c.endTime < c.time)))) ||
          (c.tag != null && typeof c.tag !== 'string') ||
          (c.pin && (!validPoint(c.pin) || (c.pin.label != null && typeof c.pin.label !== 'string'))) ||
          (c.annotations != null && (!Array.isArray(c.annotations) ||
            c.annotations.some(s => !Array.isArray(s?.points) || !s.points.length || !s.points.every(validPoint))))) {
        throw new Error();
      }
      ids.add(c.id);
      if (c.scope === 'global') { c.time = 0; c.endTime = null; }
      c.resolved = c.resolved === true;
      if (typeof c.thumbnail !== 'string' ||
          !/^data:image\/(?:png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(c.thumbnail)) c.thumbnail = null;
      c.annotatedImagePath = null;
    }
    return data;
  }

  function importJson() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      if (!input.files[0]) return;
      try {
        const data = readBackup(JSON.parse(await input.files[0].text()));
        if (conflict || dirty()) return alert('请先处理当前未保存的修改，再导入。');
        if (confirm('用导入的审片记录覆盖当前意见？将保留标注和缩略图，不导入外部截图文件。')) {
          send('sessionImported', data);
        }
      } catch { alert('审片记录格式错误，当前意见未更改。'); }
    };
    input.click();
  }

  async function handle(msg) {
    const { type, payload } = msg;
    if (type === 'ready') return start();
    if (!initialized) return;
    if (type.startsWith('sounds')) return runTool('sounds', msg);
    if (type.startsWith('compare')) return runTool('compare', msg);
    switch (type) {
      case 'saveAnnotatedFrame':
        frames.set(payload.commentId, msg);
        return save();
      case 'saveSession':
        pending = structuredClone(msg);
        return save();
      case 'saveLayout':
        layout = payload;
        try { localStorage.setItem('wb-review-layout', layout); } catch { /* private preview */ }
        break;
      case 'reloadVideo': return checkVideo(true);
      case 'retryAudio': return send('audioStatus', { status: 'native' });
      case 'revealInOS': return request('api', msg);
      case 'copyText':
      case 'copyPrompt':
        await copy(payload.text);
        if (type === 'copyPrompt') send('copied', payload);
        break;
      case 'exportJson': return download('review.json', JSON.stringify(payload, null, 2), 'application/json');
      case 'exportMarkdown': return download('修改意见.md', payload.text, 'text/markdown');
      case 'importJson': return importJson();
      case 'cleanupAnnotatedFrames':
      case 'deleteAnnotatedFrame':
        for (const path of payload.filePaths || [payload.filePath]) obsolete.add(path);
        // Deletion is announced just before the editor enqueues its save.
        queueMicrotask(collectFrames);
        break;
    }
  }
  window.acquireVsCodeApi = () => ({
    postMessage(msg) { handle(msg).catch(failure => alert(failure.message)); },
  });
})();
