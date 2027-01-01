(function () {
  const vscode = acquireVsCodeApi();

  // ---- DOM References ----
  const appEl = document.getElementById('app');
  const fileNameEl = document.getElementById('fileName');
  const videoMetaEl = document.getElementById('videoMeta');
  const audioStatusPill = document.getElementById('audioStatusPill');
  const updateBadgeEl = document.getElementById('updateBadge');

  const stageContainer = document.getElementById('stageContainer');
  const drawToolbar = document.getElementById('drawToolbar');
  const drawToolBtns = document.querySelectorAll('.draw-tool-btn');
  const colorSwatches = document.querySelectorAll('.color-swatch');
  const btnUndoDraw = document.getElementById('btnUndoDraw');
  const btnClearDraw = document.getElementById('btnClearDraw');
  const btnExitDraw = document.getElementById('btnExitDraw');

  const videoFrameBox = document.getElementById('videoFrameBox');
  const video = document.getElementById('video');
  const audioTrack = document.getElementById('audioTrack');
  const annotationCanvas = document.getElementById('annotationCanvas');
  const annotationCtx = annotationCanvas.getContext('2d');
  const pinLayer = document.getElementById('pinLayer');
  const centerToast = document.getElementById('centerToast');
  const videoError = document.getElementById('videoError');
  const videoErrorDetail = document.getElementById('videoErrorDetail');

  const timelineTrack = document.getElementById('timelineTrack');
  const timelineProgress = document.getElementById('timelineProgress');
  const timelineRangePreview = document.getElementById('timelineRangePreview');
  const timelineMarkers = document.getElementById('timelineMarkers');
  const timelinePlayhead = document.getElementById('timelinePlayhead');
  const timelineHoverTip = document.getElementById('timelineHoverTip');

  const btnPlay = document.getElementById('btnPlay');
  const iconPlay = document.getElementById('iconPlay');
  const iconPause = document.getElementById('iconPause');
  const btnPrevFrame = document.getElementById('btnPrevFrame');
  const btnNextFrame = document.getElementById('btnNextFrame');
  const currentTimeDisplay = document.getElementById('currentTimeDisplay');
  const durationDisplay = document.getElementById('durationDisplay');
  const frameDisplay = document.getElementById('frameDisplay');
  const btnAnnotateMode = document.getElementById('btnAnnotateMode');
  const btnLoop = document.getElementById('btnLoop');
  const speedSelect = document.getElementById('speedSelect');
  const fpsSelect = document.getElementById('fpsSelect');
  const btnMute = document.getElementById('btnMute');
  const iconVol = document.getElementById('iconVol');
  const iconMuted = document.getElementById('iconMuted');
  const volumeSlider = document.getElementById('volumeSlider');

  const btnClearAll = document.getElementById('btnClearAll');
  const btnClearAllLabel = document.getElementById('btnClearAllLabel');
  const btnReloadVideo = document.getElementById('btnReloadVideo');
  const btnToggleLayout = document.getElementById('btnToggleLayout');
  const layoutLabel = document.getElementById('layoutLabel');
  const btnMore = document.getElementById('btnMore');
  const moreMenu = document.getElementById('moreMenu');
  const extVersionLabel = document.getElementById('extVersionLabel');

  const paneResizer = document.getElementById('paneResizer');
  const reviewPane = document.getElementById('reviewPane');

  const commentCountBadge = document.getElementById('commentCountBadge');
  const filterTabs = document.querySelectorAll('.filter-tab');
  const undoClearBanner = document.getElementById('undoClearBanner');
  const undoClearText = document.getElementById('undoClearText');
  const btnUndoClear = document.getElementById('btnUndoClear');
  const commentListEl = document.getElementById('commentList');

  const btnScopeTimestamp = document.getElementById('btnScopeTimestamp');
  const btnScopeGlobal = document.getElementById('btnScopeGlobal');
  const btnQuickAnnotate = document.getElementById('btnQuickAnnotate');
  const composerTimeMeta = document.getElementById('composerTimeMeta');
  const btnLockTime = document.getElementById('btnLockTime');
  const composerTimeLabel = document.getElementById('composerTimeLabel');
  const btnSetRange = document.getElementById('btnSetRange');
  const btnClearRange = document.getElementById('btnClearRange');
  const composerDrawBadge = document.getElementById('composerDrawBadge');
  const composerDrawText = document.getElementById('composerDrawText');
  const btnClearDraftDraw = document.getElementById('btnClearDraftDraw');
  const composerPinBadge = document.getElementById('composerPinBadge');
  const composerPinText = document.getElementById('composerPinText');
  const btnClearPin = document.getElementById('btnClearPin');
  const tagChips = document.querySelectorAll('.tag-chip');
  const commentInput = document.getElementById('commentInput');
  const btnSubmitComment = document.getElementById('btnSubmitComment');

  const btnPreviewPrompt = document.getElementById('btnPreviewPrompt');
  const btnCopyPrompt = document.getElementById('btnCopyPrompt');
  const copyBtnText = document.getElementById('copyBtnText');
  const copyCount = document.getElementById('copyCount');
  const optEnglish = document.getElementById('optEnglish');
  const optEnglishPreview = document.getElementById('optEnglishPreview');

  const promptModal = document.getElementById('promptModal');
  const btnClosePromptModal = document.getElementById('btnClosePromptModal');
  const optIncludeResolved = document.getElementById('optIncludeResolved');
  const optIncludeFrames = document.getElementById('optIncludeFrames');
  const optIncludePath = document.getElementById('optIncludePath');
  const optIncludeImages = document.getElementById('optIncludeImages');
  const promptPreviewText = document.getElementById('promptPreviewText');
  const btnModalExportMd = document.getElementById('btnModalExportMd');
  const btnModalCopy = document.getElementById('btnModalCopy');

  const imageLightboxModal = document.getElementById('imageLightboxModal');
  const lightboxTitle = document.getElementById('lightboxTitle');
  const lightboxImg = document.getElementById('lightboxImg');
  const btnCloseLightbox = document.getElementById('btnCloseLightbox');
  const btnLightboxClose = document.getElementById('btnLightboxClose');
  const btnLightboxCopyPath = document.getElementById('btnLightboxCopyPath');
  const btnLightboxReveal = document.getElementById('btnLightboxReveal');

  const shortcutsModal = document.getElementById('shortcutsModal');
  const btnCloseShortcutsModal = document.getElementById('btnCloseShortcutsModal');

  // ---- Application State ----
  const state = {
    fileName: '',
    filePath: '',
    relativePath: '',
    fileSize: 0,
    duration: 0,
    videoWidth: 0,
    videoHeight: 0,
    fps: 30,
    layout: 'side', // 'side' | 'bottom'
    filter: 'open', // 'open' | 'global' | 'all' | 'resolved'
    config: {
      defaultFps: 30,
      defaultLayout: 'side',
      autoPauseOnType: true,
      includeFrameNumber: true,
      includeAbsolutePath: true,
      includeAnnotatedImage: true,
    },
    comments: [],

    // Draft composer state
    draftScope: 'timestamp', // 'timestamp' | 'global'
    draftTime: 0,
    draftEndTime: null,
    isDraftTimeLocked: false,
    draftTag: '',
    draftPin: null,
    draftAnnotations: [],

    // Canvas drawing state
    drawMode: false,
    drawTool: 'freehand', // 'freehand' | 'rect' | 'ellipse' | 'arrow' | 'pin'
    drawColor: '#ef4444',
    isDrawing: false,
    activeStroke: null,

    // Runtime preview cache for saved annotated PNGs (commentId -> webviewSrc)
    annotatedWebviewSrcMap: new Map(),
    lightboxFilePath: '',

    // UI state
    activeCommentId: null,
    editingCommentId: null,
    scrub: null, // { pointerId, wasPlaying, startX }
    pendingRestoreTime: null,
    toastTimer: null,
    copyResetTimer: null,
    updateBadgeTimer: null,

    // Sidecar audio state
    useSidecarAudio: false,
    sidecarAudioLoaded: false,
    audioAutoplayBlocked: false,
    audioError: false,
    audioPlayInFlight: false,
    audioCodecLabel: '',
    muted: false,
    volume: 1,
    hasStoredSession: false,

    // One-click clear undo snapshot
    undoClearSnapshot: null,
    clearBtnAttentionTimer: null,
  };

  // ---- Formatting Helpers ----
  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const totalCs = Math.round(sec * 100);
    const cs = totalCs % 100;
    const totalSec = Math.floor(totalCs / 100);
    const s = totalSec % 60;
    const totalMin = Math.floor(totalSec / 60);
    const m = totalMin % 60;
    const h = Math.floor(totalMin / 60);

    const pad = (n) => String(n).padStart(2, '0');
    if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(cs)}`;
    return `${pad(m)}:${pad(s)}.${pad(cs)}`;
  }

  function formatTimeSlug(sec) {
    return formatTime(sec).replace(/:/g, 'm').replace(/\./g, 's');
  }

  function formatSecondsShort(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0.00s';
    return `${sec.toFixed(2)}s`;
  }

  function timeToFrame(sec, fps) {
    return Math.max(0, Math.round((sec || 0) * (fps || 30)));
  }

  function formatFileSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  const pinPositions = {
    zh: [
      ['画面左上角', '画面正上方', '画面右上角'],
      ['画面左侧中部', '画面中央', '画面右侧中部'],
      ['画面左下角', '画面正下方', '画面右下角'],
    ],
    en: [
      ['top left', 'top center', 'top right'],
      ['middle left', 'center', 'middle right'],
      ['bottom left', 'bottom center', 'bottom right'],
    ],
  };

  function describePinPosition(xPct, yPct, english = false) {
    const col = xPct < 33.3 ? 0 : xPct > 66.7 ? 2 : 1;
    const row = yPct < 33.3 ? 0 : yPct > 66.7 ? 2 : 1;
    return pinPositions[english ? 'en' : 'zh'][row][col];
  }

  function describeAnnotationStroke(stroke, english) {
    if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return '';
    if (stroke.type === 'arrow' && stroke.points.length >= 2) {
      const p0 = stroke.points[0];
      const p1 = stroke.points[stroke.points.length - 1];
      const sx = Math.round(p0.x * 100);
      const sy = Math.round(p0.y * 100);
      const ex = Math.round(p1.x * 100);
      const ey = Math.round(p1.y * 100);
      const targetPos = describePinPosition(ex, ey, english);
      if (english) {
        return `Arrow pointing to the ${targetPos} (from x:${sx}%, y:${sy}% to x:${ex}%, y:${ey}%)`;
      }
      return `箭头指向 ${targetPos}（起点 x:${sx}%, y:${sy}% → 指向 x:${ex}%, y:${ey}%）`;
    }

    let minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (const p of stroke.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const cx = Math.round(((minX + maxX) / 2) * 100);
    const cy = Math.round(((minY + maxY) / 2) * 100);
    const x1 = Math.round(minX * 100);
    const x2 = Math.round(maxX * 100);
    const y1 = Math.round(minY * 100);
    const y2 = Math.round(maxY * 100);
    const pos = describePinPosition(cx, cy, english);
    if (english) {
      const shape = stroke.type === 'rect' ? 'Box' : stroke.type === 'ellipse' ? 'Ellipse' : 'Freehand mark';
      return `${shape} at the ${pos} (x:${x1}%-${x2}%, y:${y1}%-${y2}%)`;
    }
    const kind =
      stroke.type === 'rect'
        ? '方框圈选'
        : stroke.type === 'ellipse'
        ? '圆圈标出'
        : '画笔圈画';
    return `${kind} ${pos}（范围 x:${x1}%~${x2}%, y:${y1}%~${y2}%）`;
  }

  function isGlobalComment(c) {
    return c && c.scope === 'global';
  }

  function generateId() {
    return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showCenterToast(msg) {
    centerToast.textContent = msg;
    centerToast.classList.remove('hidden');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      centerToast.classList.add('hidden');
    }, 1200);
  }

  // ---- Layout & Stage Fitting ----
  function applyLayout(layout) {
    state.layout = layout === 'bottom' ? 'bottom' : 'side';
    appEl.classList.toggle('layout-side', state.layout === 'side');
    appEl.classList.toggle('layout-bottom', state.layout === 'bottom');
    layoutLabel.textContent = state.layout === 'side' ? '底部栏' : '右侧栏';

    reviewPane.style.width = '';
    reviewPane.style.height = '';
    requestAnimationFrame(fitVideoFrameBox);
  }

  function fitVideoFrameBox() {
    const rect = stageContainer.getBoundingClientRect();
    const availW = Math.max(120, rect.width - 28);
    const availH = Math.max(120, rect.height - 28);
    const vw = state.videoWidth || 16;
    const vh = state.videoHeight || 9;
    const videoRatio = vw / vh;
    const stageRatio = availW / availH;

    let boxW, boxH;
    if (stageRatio > videoRatio) {
      boxH = availH;
      boxW = Math.round(availH * videoRatio);
    } else {
      boxW = availW;
      boxH = Math.round(availW / videoRatio);
    }

    videoFrameBox.style.width = `${boxW}px`;
    videoFrameBox.style.height = `${boxH}px`;

    // Keep annotation canvas sharp on Retina screens
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.max(1, Math.round(boxW * dpr));
    const targetH = Math.max(1, Math.round(boxH * dpr));
    if (annotationCanvas.width !== targetW || annotationCanvas.height !== targetH) {
      annotationCanvas.width = targetW;
      annotationCanvas.height = targetH;
    }
    renderAnnotations();
  }

  const stageResizeObserver = new ResizeObserver(() => {
    fitVideoFrameBox();
  });
  stageResizeObserver.observe(stageContainer);

  // ---- Persistence ----
  let saveTimer = null;
  function scheduleSaveSession() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      vscode.postMessage({
        type: 'saveSession',
        payload: {
          version: 1,
          videoPath: state.filePath,
          fps: state.fps,
          generalNote: '',
          comments: state.comments,
          updatedAt: Date.now(),
        },
      });
    }, 180);
  }

  // ---- Sorted & Filtered Comments ----
  function getGlobalComments() {
    return state.comments
      .filter((c) => isGlobalComment(c))
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  function getTimestampComments() {
    return state.comments
      .filter((c) => !isGlobalComment(c))
      .sort((a, b) => {
        if (a.time !== b.time) return a.time - b.time;
        return (a.createdAt || 0) - (b.createdAt || 0);
      });
  }

  function filterByStatus(list) {
    if (state.filter === 'open') return list.filter((c) => !c.resolved);
    if (state.filter === 'resolved') return list.filter((c) => c.resolved);
    return list;
  }

  function getOpenCount() {
    return state.comments.filter((c) => !c.resolved).length;
  }

  // ---- Vector Annotation Drawing Engine ----
  function drawSingleStroke(ctx, stroke, w, h) {
    if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;
    const minDim = Math.min(w, h);
    const lineWidth = Math.max(2, (stroke.size || 4) * (minDim / 720));

    ctx.save();
    ctx.strokeStyle = stroke.color || '#ef4444';
    ctx.fillStyle = stroke.color || '#ef4444';
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = Math.max(3, lineWidth * 1.1);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;

    const pts = stroke.points;

    if (stroke.type === 'freehand') {
      ctx.beginPath();
      if (pts.length === 1) {
        ctx.arc(pts[0].x * w, pts[0].y * h, lineWidth * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.moveTo(pts[0].x * w, pts[0].y * h);
        for (let i = 1; i < pts.length - 1; i++) {
          const midX = ((pts[i].x + pts[i + 1].x) / 2) * w;
          const midY = ((pts[i].y + pts[i + 1].y) / 2) * h;
          ctx.quadraticCurveTo(pts[i].x * w, pts[i].y * h, midX, midY);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x * w, last.y * h);
        ctx.stroke();
      }
    } else if (stroke.type === 'rect' && pts.length >= 2) {
      const p0 = pts[0];
      const p1 = pts[pts.length - 1];
      const x = Math.min(p0.x, p1.x) * w;
      const y = Math.min(p0.y, p1.y) * h;
      const rw = Math.abs(p1.x - p0.x) * w;
      const rh = Math.abs(p1.y - p0.y) * h;
      if (rw > 1 || rh > 1) {
        ctx.save();
        ctx.globalAlpha = 0.1;
        ctx.shadowBlur = 0;
        ctx.fillRect(x, y, rw, rh);
        ctx.restore();
        ctx.strokeRect(x, y, rw, rh);
      }
    } else if (stroke.type === 'ellipse' && pts.length >= 2) {
      const p0 = pts[0];
      const p1 = pts[pts.length - 1];
      const cx = ((p0.x + p1.x) / 2) * w;
      const cy = ((p0.y + p1.y) / 2) * h;
      const rx = (Math.abs(p1.x - p0.x) / 2) * w;
      const ry = (Math.abs(p1.y - p0.y) / 2) * h;
      if (rx > 1 || ry > 1) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.save();
        ctx.globalAlpha = 0.08;
        ctx.shadowBlur = 0;
        ctx.fill();
        ctx.restore();
        ctx.stroke();
      }
    } else if (stroke.type === 'arrow' && pts.length >= 2) {
      const p0 = pts[0];
      const p1 = pts[pts.length - 1];
      const x1 = p0.x * w;
      const y1 = p0.y * h;
      const x2 = p1.x * w;
      const y2 = p1.y * h;
      const dist = Math.hypot(x2 - x1, y2 - y1);
      if (dist > 3) {
        const headLen = Math.max(12, Math.min(28, lineWidth * 4.2));
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const shaftEndX = x2 - Math.cos(angle) * (headLen * 0.65);
        const shaftEndY = y2 - Math.sin(angle) * (headLen * 0.65);

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(shaftEndX, shaftEndY);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - headLen * Math.cos(angle - Math.PI / 6.5),
          y2 - headLen * Math.sin(angle - Math.PI / 6.5)
        );
        ctx.lineTo(
          x2 - headLen * Math.cos(angle + Math.PI / 6.5),
          y2 - headLen * Math.sin(angle + Math.PI / 6.5)
        );
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function drawPinOnCanvas(ctx, pin, w, h, labelText) {
    if (!pin) return;
    const x = (pin.x / 100) * w;
    const y = (pin.y / 100) * h;
    const r = Math.max(10, Math.min(w, h) * 0.018);

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.lineWidth = Math.max(2, r * 0.18);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(r * 1.05)}px -apple-system, BlinkMacSystemFont, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText || '●', x, y + 0.5);
    ctx.restore();
  }

  // Selection highlights the card and marker, never a different video frame.
  function annotationInRange(cur, time, endTime) {
    return endTime != null && endTime > time
      ? cur >= time - 0.3 && cur <= endTime + 0.3
      : Math.abs(cur - time) <= 0.45;
  }

  function showDraftOverlay(cur) {
    return state.draftScope === 'timestamp' &&
      annotationInRange(cur, state.draftTime, state.draftEndTime);
  }

  function canMarkCurrentFrame() {
    if (!state.isDraftTimeLocked || annotationInRange(video.currentTime || 0, state.draftTime, state.draftEndTime)) {
      return true;
    }
    // One comment owns one set of strokes. Never merge a new mark into a hidden draft.
    showCenterToast(`入点已锁定在 ${formatTime(state.draftTime)}，点击评论区时间码可移到当前画面`);
    return false;
  }

  function renderOverlays() {
    renderStagePins();
    renderAnnotations();
  }

  function renderAnnotations() {
    if (!annotationCtx) return;
    const w = annotationCanvas.width;
    const h = annotationCanvas.height;
    annotationCtx.clearRect(0, 0, w, h);

    const cur = video.currentTime || 0;
    // A new drawing has its own canvas, even at the same time as an older note.
    for (const c of state.drawMode ? [] : getTimestampComments()) {
      if (!Array.isArray(c.annotations) || !annotationInRange(cur, c.time, c.endTime)) continue;

      for (const stroke of c.annotations) {
        drawSingleStroke(annotationCtx, stroke, w, h);
      }
    }

    if (!showDraftOverlay(cur)) return;
    for (const stroke of state.draftAnnotations) {
      drawSingleStroke(annotationCtx, stroke, w, h);
    }
    if (state.activeStroke) {
      drawSingleStroke(annotationCtx, state.activeStroke, w, h);
    }
  }

  // ---- Composite Frame Capture (Video Frame + Annotations + Pin) ----
  function captureCompositeFrame(maxWidth, mimeType, quality, strokes, pin) {
    try {
      if (!video.videoWidth || !video.videoHeight || video.readyState < 2) {
        return null;
      }
      const scale = Math.min(1, maxWidth / video.videoWidth);
      const targetW = Math.max(80, Math.round(video.videoWidth * scale));
      const targetH = Math.max(60, Math.round(video.videoHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.drawImage(video, 0, 0, targetW, targetH);
      if (Array.isArray(strokes)) {
        for (const s of strokes) {
          drawSingleStroke(ctx, s, targetW, targetH);
        }
      }
      if (pin) {
        drawPinOnCanvas(ctx, pin, targetW, targetH, '●');
      }
      return mimeType === 'image/png'
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL(mimeType, quality);
    } catch {
      return null;
    }
  }

  // ---- Draw Mode Controls ----
  function setDrawMode(enabled, tool) {
    state.drawMode = Boolean(enabled);
    if (!state.drawMode) {
      state.isDrawing = false;
      state.activeStroke = null;
    }
    if (tool) {
      state.drawTool = tool;
    }
    if (state.drawMode) {
      // Automatically switch composer to timestamp mode when drawing on video
      if (state.draftScope === 'global') {
        setDraftScope('timestamp');
      }
      video.pause();
      updatePlayButtonUI();
    }
    btnAnnotateMode.classList.toggle('active', state.drawMode);
    btnQuickAnnotate.classList.toggle('active', state.drawMode);
    drawToolbar.classList.toggle('hidden', !state.drawMode);
    videoFrameBox.classList.toggle('draw-mode', state.drawMode);
    drawToolBtns.forEach((b) =>
      b.classList.toggle('active', b.dataset.tool === state.drawTool)
    );
    renderOverlays();
  }

  function getNormalizedPointFromEvent(e) {
    const rect = videoFrameBox.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0.5, y: 0.5 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  }

  function unlockEmptyDraft() {
    if (!commentInput.value.trim() && !state.draftPin &&
        !state.draftAnnotations.length && state.draftEndTime === null) {
      state.isDraftTimeLocked = false;
      state.draftTime = video.currentTime || 0;
    }
  }

  function undoLastAnnotation() {
    if (state.draftAnnotations.length) state.draftAnnotations.pop();
    else if (state.draftPin) state.draftPin = null;
    else return;
    unlockEmptyDraft();
    updateComposerMetaUI();
    renderOverlays();
  }

  function clearDraftAnnotations() {
    state.draftAnnotations = [];
    state.activeStroke = null;
    state.isDrawing = false;
    unlockEmptyDraft();
    updateComposerMetaUI();
    renderOverlays();
  }

  annotationCanvas.addEventListener('pointerdown', (e) => {
    if (!state.drawMode || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    video.pause();
    updatePlayButtonUI();
    if (state.drawTool === 'pin') {
      placeDraftPinFromEvent(e, false);
      return;
    }
    if (!canMarkCurrentFrame()) return;

    const pt = getNormalizedPointFromEvent(e);
    state.isDrawing = true;
    annotationCanvas.setPointerCapture(e.pointerId);
    state.activeStroke = {
      type: state.drawTool,
      color: state.drawColor,
      size: 4.5,
      points: [pt],
    };
    renderAnnotations();
  });

  annotationCanvas.addEventListener('pointermove', (e) => {
    if (!state.isDrawing || !state.activeStroke) return;
    e.preventDefault();
    const pt = getNormalizedPointFromEvent(e);
    if (state.activeStroke.type === 'freehand') {
      const pts = state.activeStroke.points;
      const last = pts[pts.length - 1];
      if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.005) {
        pts.push(pt);
      }
    } else {
      state.activeStroke.points = [state.activeStroke.points[0], pt];
    }
    renderAnnotations();
  });

  function finishActiveStroke() {
    if (!state.isDrawing || !state.activeStroke) return;
    state.isDrawing = false;
    const stroke = state.activeStroke;
    state.activeStroke = null;

    // Ignore accidental micro-clicks for shape tools
    let valid = true;
    if (stroke.type !== 'freehand') {
      if (stroke.points.length < 2) {
        valid = false;
      } else {
        const dx = stroke.points[1].x - stroke.points[0].x;
        const dy = stroke.points[1].y - stroke.points[0].y;
        if (Math.hypot(dx, dy) < 0.012) valid = false;
      }
    }

    if (valid) {
      // Lock on the first real stroke, not when an empty toolbar opens.
      if (!state.isDraftTimeLocked) {
        state.draftTime = video.currentTime || 0;
        state.isDraftTimeLocked = true;
      }
      state.draftAnnotations.push(stroke);
      updateComposerMetaUI();
      commentInput.focus();
    }
    renderAnnotations();
  }

  annotationCanvas.addEventListener('pointerup', finishActiveStroke);
  annotationCanvas.addEventListener('pointercancel', finishActiveStroke);

  drawToolBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.drawTool = btn.dataset.tool || 'freehand';
      drawToolBtns.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  colorSwatches.forEach((swatch) => {
    swatch.addEventListener('click', () => {
      state.drawColor = swatch.dataset.color || '#ef4444';
      colorSwatches.forEach((s) => s.classList.toggle('active', s === swatch));
    });
  });

  btnUndoDraw.addEventListener('click', undoLastAnnotation);
  btnClearDraw.addEventListener('click', () => {
    state.draftPin = null;
    clearDraftAnnotations();
  });
  btnExitDraw.addEventListener('click', () => setDrawMode(false));

  // ---- Draft Scope Switch (Timestamp vs Global) ----
  function setDraftScope(scope) {
    state.draftScope = scope === 'global' ? 'global' : 'timestamp';
    const isGlobal = state.draftScope === 'global';

    btnScopeTimestamp.classList.toggle('active', !isGlobal);
    btnScopeGlobal.classList.toggle('active', isGlobal);
    composerTimeMeta.classList.toggle('hidden', isGlobal);
    btnQuickAnnotate.classList.toggle('hidden', isGlobal);

    if (isGlobal) {
      setDrawMode(false);
      commentInput.placeholder =
        '写一条适用于整条视频的全局修改意见…（例如：BGM 再压低 3dB、所有字幕统一换字号，⌘+Enter 提交）';
      btnSubmitComment.textContent = '添加全局意见';
    } else {
      commentInput.placeholder =
        '暂停在要修改的地方直接写意见… (⌘+Enter 添加，按 D 在画面上画标注，按 G 切全局意见)';
      btnSubmitComment.textContent = '添加评论';
      renderOverlays();
    }
  }

  btnScopeTimestamp.addEventListener('click', () => setDraftScope('timestamp'));
  btnScopeGlobal.addEventListener('click', () => {
    setDraftScope('global');
    commentInput.focus();
  });
  btnQuickAnnotate.addEventListener('click', () => setDrawMode(!state.drawMode));

  // ---- Render Functions ----
  function updateMetaHeader() {
    const parts = [];
    if (state.videoWidth && state.videoHeight) {
      parts.push(`${state.videoWidth}×${state.videoHeight}`);
    }
    if (state.duration > 0) {
      parts.push(formatTime(state.duration));
    }
    if (state.fileSize > 0) {
      parts.push(formatFileSize(state.fileSize));
    }
    videoMetaEl.textContent = parts.join(' · ');
  }

  function updatePlayheadUI() {
    const cur = video.currentTime || 0;
    const dur = state.duration || video.duration || 0;
    const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;

    timelineProgress.style.width = `${pct}%`;
    timelinePlayhead.style.left = `${pct}%`;
    currentTimeDisplay.textContent = formatTime(cur);
    durationDisplay.textContent = formatTime(dur);
    frameDisplay.textContent = `F${timeToFrame(cur, state.fps)}`;

    if (!state.isDraftTimeLocked) {
      state.draftTime = cur;
      updateComposerMetaUI();
    }

    renderOverlays();
  }

  function updatePlayButtonUI() {
    const paused = video.paused;
    iconPlay.classList.toggle('hidden', !paused);
    iconPause.classList.toggle('hidden', paused);
  }

  function updateComposerMetaUI() {
    if (state.draftEndTime !== null && state.draftEndTime > state.draftTime + 0.04) {
      composerTimeLabel.textContent = `${formatTime(state.draftTime)} - ${formatTime(state.draftEndTime)}`;
      btnSetRange.textContent = '更新出点';
      btnClearRange.classList.remove('hidden');
    } else {
      composerTimeLabel.textContent = formatTime(state.draftTime);
      btnSetRange.textContent = '+ 设区间';
      btnClearRange.classList.add('hidden');
    }

    if (state.draftAnnotations.length > 0) {
      composerDrawBadge.classList.remove('hidden');
      composerDrawText.textContent = `🎨 已画 ${state.draftAnnotations.length} 处标注`;
    } else {
      composerDrawBadge.classList.add('hidden');
    }

    if (state.draftPin) {
      composerPinBadge.classList.remove('hidden');
      composerPinText.textContent = `📍 ${state.draftPin.label} (${state.draftPin.x}%, ${state.draftPin.y}%)`;
    } else {
      composerPinBadge.classList.add('hidden');
    }

    updateTimelineRangePreview();
  }

  function updateTimelineRangePreview() {
    const dur = state.duration || 0;
    if (
      state.draftScope === 'timestamp' &&
      dur > 0 &&
      state.draftEndTime !== null &&
      state.draftEndTime > state.draftTime + 0.04
    ) {
      const leftPct = (state.draftTime / dur) * 100;
      const widthPct = ((state.draftEndTime - state.draftTime) / dur) * 100;
      timelineRangePreview.style.left = `${leftPct}%`;
      timelineRangePreview.style.width = `${Math.max(0.6, widthPct)}%`;
      timelineRangePreview.classList.remove('hidden');
    } else {
      timelineRangePreview.classList.add('hidden');
    }
  }

  function renderTimelineMarkers() {
    timelineMarkers.innerHTML = '';
    const dur = state.duration || 0;
    if (dur <= 0) return;

    const sorted = getTimestampComments();
    sorted.forEach((c, idx) => {
      const startPct = Math.min(100, Math.max(0, (c.time / dur) * 100));

      if (c.endTime && c.endTime > c.time + 0.04) {
        const endPct = Math.min(100, Math.max(startPct, (c.endTime / dur) * 100));
        const bar = document.createElement('div');
        bar.className = `tl-range-bar${c.resolved ? ' resolved' : ''}${
          state.activeCommentId === c.id ? ' active' : ''
        }`;
        bar.style.left = `${startPct}%`;
        bar.style.width = `${Math.max(0.8, endPct - startPct)}%`;
        bar.title = `#${idx + 1} [${formatTime(c.time)} - ${formatTime(c.endTime)}] ${c.text}`;
        bar.addEventListener('click', (e) => {
          e.stopPropagation();
          jumpToComment(c.id);
        });
        timelineMarkers.appendChild(bar);
      }

      const dot = document.createElement('div');
      dot.className = `tl-marker${c.resolved ? ' resolved' : ''}${
        state.activeCommentId === c.id ? ' active' : ''
      }`;
      dot.style.left = `${startPct}%`;
      dot.title = `#${idx + 1} [${formatTime(c.time)}] ${c.text}`;
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        jumpToComment(c.id);
      });
      timelineMarkers.appendChild(dot);
    });
  }

  function renderStagePins() {
    pinLayer.innerHTML = '';
    const cur = video.currentTime || 0;
    const sorted = state.drawMode ? [] : getTimestampComments();

    sorted.forEach((c, idx) => {
      if (!c.pin || !annotationInRange(cur, c.time, c.endTime)) return;
      const isSelected = state.activeCommentId === c.id;

      const el = document.createElement('div');
      el.className = `stage-pin${isSelected ? ' active-pin' : ''}`;
      el.style.left = `${c.pin.x}%`;
      el.style.top = `${c.pin.y}%`;
      el.textContent = String(idx + 1);
      el.title = `#${idx + 1} ${c.pin.label}：${c.text}`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        jumpToComment(c.id);
      });
      pinLayer.appendChild(el);
    });

    if (state.draftPin && showDraftOverlay(cur)) {
      const draftEl = document.createElement('div');
      draftEl.className = 'stage-pin draft-pin';
      draftEl.style.left = `${state.draftPin.x}%`;
      draftEl.style.top = `${state.draftPin.y}%`;
      draftEl.textContent = '+';
      draftEl.title = `待添加标点：${state.draftPin.label} (${state.draftPin.x}%, ${state.draftPin.y}%)`;
      pinLayer.appendChild(draftEl);
    }
  }

  function createCommentCardElement(c, seqNum) {
    const isGlobal = isGlobalComment(c);
    const card = document.createElement('div');
    card.className = `comment-card${isGlobal ? ' global-card' : ''}${
      c.resolved ? ' resolved' : ''
    }${state.activeCommentId === c.id ? ' active' : ''}`;
    card.dataset.id = c.id;

    const timeStr =
      c.endTime && c.endTime > c.time + 0.04
        ? `${formatTime(c.time)} - ${formatTime(c.endTime)}`
        : formatTime(c.time);

    const isEditing = state.editingCommentId === c.id;
    const drawCount = Array.isArray(c.annotations) ? c.annotations.length : 0;

    card.innerHTML = `
      <div class="card-top">
        <div class="card-badges">
          ${
            isGlobal
              ? `<span class="card-global-pill">🌐 全局 #${seqNum}</span>`
              : `<span class="card-index">${seqNum}</span><span class="card-time">${timeStr}</span>`
          }
          ${c.tag ? `<span class="card-tag">${escapeHtml(c.tag)}</span>` : ''}
          ${
            drawCount > 0
              ? `<span class="card-draw-tag" title="含 ${drawCount} 处画面标注">🎨 ${drawCount}处标注</span>`
              : ''
          }
          ${
            c.pin
              ? `<span class="card-pin-tag" title="画面坐标 (${c.pin.x}%, ${c.pin.y}%)">📍 ${escapeHtml(
                  c.pin.label
                )}</span>`
              : ''
          }
        </div>
        <div class="card-actions">
          <button class="card-act-btn ${c.resolved ? 'checked' : ''}" data-act="toggleResolve" title="${
            c.resolved ? '标为待改' : '标为已解决'
          }">
            <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M13.485 3.929a.75.75 0 0 1 .086 1.057l-6.25 7.25a.75.75 0 0 1-1.106.034L2.465 8.52a.75.75 0 1 1 1.06-1.06l3.182 3.182 5.72-6.627a.75.75 0 0 1 1.058-.086z"/></svg>
          </button>
          <button class="card-act-btn" data-act="edit" title="编辑评论">
            <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor"><path d="M11.7 2.3a1 1 0 0 1 1.4 0l.6.6a1 1 0 0 1 0 1.4l-7.8 7.8-2.6.6.6-2.6 7.8-7.8z"/></svg>
          </button>
          <button class="card-act-btn delete" data-act="delete" title="删除">
            <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor"><path d="M5.5 2h5l.5 1H14v1.5H2V3h3l.5-1zM3.5 5.5h9l-.7 8.1a1 1 0 0 1-1 .9H5.2a1 1 0 0 1-1-.9l-.7-8.1z"/></svg>
          </button>
        </div>
      </div>
      ${
        isEditing
          ? `<div class="card-edit-wrap">
               <textarea class="card-edit-area">${escapeHtml(c.text)}</textarea>
               <div class="card-edit-actions">
                 <button class="mini-pill-btn" data-act="cancelEdit">取消</button>
                 <button class="btn-secondary" data-act="saveEdit">保存</button>
               </div>
             </div>`
          : `<div class="card-body">
               ${
                 c.thumbnail
                   ? `<img class="card-thumb" src="${c.thumbnail}" alt="帧预览" title="点击放大查看标注画面" />`
                   : ''
               }
               <div class="card-text">${escapeHtml(c.text)}</div>
             </div>`
      }
    `;

    const thumbEl = card.querySelector('.card-thumb');
    thumbEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      openImageLightbox(c);
    });

    card.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (btn) {
        e.stopPropagation();
        const act = btn.dataset.act;
        if (act === 'toggleResolve') {
          toggleResolveComment(c.id);
        } else if (act === 'edit') {
          state.editingCommentId = c.id;
          renderComments();
          const area = commentListEl.querySelector(`.comment-card[data-id="${c.id}"] .card-edit-area`);
          if (area) {
            area.focus();
            area.setSelectionRange(area.value.length, area.value.length);
          }
        } else if (act === 'cancelEdit') {
          state.editingCommentId = null;
          renderComments();
        } else if (act === 'saveEdit') {
          const area = card.querySelector('.card-edit-area');
          if (area) updateCommentText(c.id, area.value);
        } else if (act === 'delete') {
          deleteComment(c.id);
        }
        return;
      }
      if (e.target.closest('.card-edit-wrap')) return;
      if (!isGlobal) {
        jumpToComment(c.id);
      } else {
        state.activeCommentId = c.id;
        renderComments();
      }
    });

    if (isEditing) {
      const area = card.querySelector('.card-edit-area');
      area?.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          updateCommentText(c.id, area.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          state.editingCommentId = null;
          renderComments();
        }
      });
    }

    return card;
  }

  function renderComments() {
    const allGlobal = getGlobalComments();
    const allTimestamp = getTimestampComments();

    const globalIndexMap = new Map();
    allGlobal.forEach((c, i) => globalIndexMap.set(c.id, i + 1));

    const tsIndexMap = new Map();
    allTimestamp.forEach((c, i) => tsIndexMap.set(c.id, i + 1));

    const visibleGlobal =
      state.filter === 'global' ? allGlobal : filterByStatus(allGlobal);
    const visibleTimestamp =
      state.filter === 'global' ? [] : filterByStatus(allTimestamp);

    const openCount = getOpenCount();
    const totalCount = state.comments.length;

    commentCountBadge.textContent =
      openCount > 0 ? `${openCount}/${totalCount}` : String(totalCount);

    // Update topbar one-click clear button visibility
    if (totalCount > 0) {
      btnClearAll.classList.remove('hidden');
      btnClearAllLabel.textContent = `一键清空 (${totalCount})`;
      btnClearAll.title = `一键清空全部 ${totalCount} 条评论与时间线节点（支持 6 秒内撤销）`;
    } else {
      btnClearAll.classList.add('hidden');
      btnClearAll.classList.remove('attention');
    }

    btnCopyPrompt.disabled = totalCount === 0;
    copyBtnText.textContent = openCount || !totalCount ? '复制修改意见' : '复制全部意见';
    copyCount.textContent = totalCount ? `(${openCount || totalCount}条)` : '';
    btnCopyPrompt.title = openCount || !totalCount
      ? `复制 ${openCount} 条未解决意见（⌘/Ctrl + Shift + C）`
      : `复制全部 ${totalCount} 条已解决意见`;

    if (visibleGlobal.length === 0 && visibleTimestamp.length === 0) {
      let emptyTitle = '还没有修改意见';
      let emptySub =
        '暂停视频直接写时间点意见（按 D 可在画面上圈画/框选/画箭头），或切到「🌐 全局意见」写整片修改要求。';
      let showClearHistoryBtn = false;
      if (state.filter === 'global') {
        emptyTitle = '还没有全局修改意见';
        emptySub = '点击下方「🌐 全局意见」（或按 G），添加适用于整条视频的统一修改要求。';
      } else if (state.filter === 'open' && totalCount > 0) {
        emptyTitle = '本轮修改意见已全部解决 🎉';
        emptySub = '时间线上仍保留历史节点；开始新一轮审片可直接一键清空，或切到「全部 / 已解决」查看。';
        showClearHistoryBtn = true;
      } else if (state.filter === 'resolved') {
        emptyTitle = '还没有已解决的记录';
        emptySub = 'AI 修改并重新导出视频后，核对完可以点击每条卡片右上角的 ✓ 标记解决。';
      }
      commentListEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">${emptyTitle}</div>
          <div class="empty-state-sub">${emptySub}</div>
          ${
            showClearHistoryBtn
              ? `<button id="btnEmptyClearAll" class="empty-clear-btn">清空这 ${totalCount} 条历史节点，开始新一轮</button>`
              : ''
          }
        </div>
      `;
      const emptyClearBtn = document.getElementById('btnEmptyClearAll');
      emptyClearBtn?.addEventListener('click', () => clearComments('all'));
      renderTimelineMarkers();
      renderOverlays();
      return;
    }

    commentListEl.innerHTML = '';

    if (visibleGlobal.length > 0) {
      const lbl = document.createElement('div');
      lbl.className = 'section-divider-label global-label';
      lbl.innerHTML = `<span>🌐 全局修改意见</span><span>${visibleGlobal.length} 条</span>`;
      commentListEl.appendChild(lbl);
      visibleGlobal.forEach((c) => {
        commentListEl.appendChild(
          createCommentCardElement(c, globalIndexMap.get(c.id) || 1)
        );
      });
    }

    if (visibleTimestamp.length > 0) {
      const lbl = document.createElement('div');
      lbl.className = 'section-divider-label';
      lbl.innerHTML = `<span>⏱ 分时间点意见</span><span>${visibleTimestamp.length} 条</span>`;
      commentListEl.appendChild(lbl);
      visibleTimestamp.forEach((c) => {
        commentListEl.appendChild(
          createCommentCardElement(c, tsIndexMap.get(c.id) || 1)
        );
      });
    }

    renderTimelineMarkers();
    renderOverlays();
  }

  // ---- Lightbox Preview ----
  function openImageLightbox(comment) {
    const hdSrc = state.annotatedWebviewSrcMap.get(comment.id);
    const imgSrc = hdSrc || comment.thumbnail;
    if (!imgSrc) return;

    lightboxImg.src = imgSrc;
    lightboxTitle.textContent = isGlobalComment(comment)
      ? '全局意见参考图'
      : `画面标注预览 · ${formatTime(comment.time)}`;
    state.lightboxFilePath = comment.annotatedImagePath || '';

    const hasFile = Boolean(state.lightboxFilePath);
    btnLightboxCopyPath.classList.toggle('hidden', !hasFile);
    btnLightboxReveal.classList.toggle('hidden', !hasFile);
    imageLightboxModal.classList.remove('hidden');
  }

  btnCloseLightbox.addEventListener('click', () => imageLightboxModal.classList.add('hidden'));
  btnLightboxClose.addEventListener('click', () => imageLightboxModal.classList.add('hidden'));
  imageLightboxModal.addEventListener('click', (e) => {
    if (e.target === imageLightboxModal) imageLightboxModal.classList.add('hidden');
  });
  btnLightboxCopyPath.addEventListener('click', () => {
    if (state.lightboxFilePath) {
      vscode.postMessage({ type: 'copyText', payload: { text: state.lightboxFilePath } });
      showCenterToast('已复制截图路径');
    }
  });
  btnLightboxReveal.addEventListener('click', () => {
    if (state.lightboxFilePath) {
      vscode.postMessage({ type: 'revealInOS', payload: { filePath: state.lightboxFilePath } });
    }
  });

  // ---- Comment Operations ----
  function commitPendingUndoCleanup() {
    const snap = state.undoClearSnapshot;
    if (!snap) return;
    if (snap.timer) clearTimeout(snap.timer);
    if (snap.removedFilePaths.length > 0) {
      vscode.postMessage({
        type: 'cleanupAnnotatedFrames',
        payload: { filePaths: snap.removedFilePaths },
      });
    }
    state.undoClearSnapshot = null;
    undoClearBanner.classList.add('hidden');
  }

  function clearComments(mode = 'all') {
    const targets =
      mode === 'resolved'
        ? state.comments.filter((c) => c.resolved)
        : state.comments;

    if (targets.length === 0) {
      showCenterToast(mode === 'resolved' ? '当前没有已解决的节点' : '当前没有可清空的节点');
      return;
    }

    commitPendingUndoCleanup();

    const removedIds = new Set(targets.map((c) => c.id));
    const removedFilePaths = targets
      .map((c) => c.annotatedImagePath)
      .filter((p) => typeof p === 'string' && p.length > 0);

    const prevComments = state.comments.map((c) => ({ ...c }));
    const prevMap = new Map(state.annotatedWebviewSrcMap);
    const prevActiveId = state.activeCommentId;

    const timer = setTimeout(() => {
      commitPendingUndoCleanup();
    }, 6000);

    state.undoClearSnapshot = {
      comments: prevComments,
      annotatedWebviewSrcMap: prevMap,
      activeCommentId: prevActiveId,
      removedFilePaths,
      timer,
    };

    state.comments =
      mode === 'resolved'
        ? state.comments.filter((c) => !removedIds.has(c.id))
        : [];
    for (const id of removedIds) {
      state.annotatedWebviewSrcMap.delete(id);
    }
    if (state.activeCommentId && removedIds.has(state.activeCommentId)) {
      state.activeCommentId = null;
    }
    if (state.editingCommentId && removedIds.has(state.editingCommentId)) {
      state.editingCommentId = null;
    }

    if (mode === 'all') {
      state.draftEndTime = null;
      state.draftPin = null;
      state.draftAnnotations = [];
      state.activeStroke = null;
      state.isDraftTimeLocked = false;
      setDrawMode(false);
      updateComposerMetaUI();
    }

    const label =
      mode === 'resolved'
        ? `已清空 ${targets.length} 条已解决节点`
        : `已清空 ${targets.length} 条意见与时间线节点`;
    undoClearText.textContent = label;
    undoClearBanner.classList.remove('hidden');

    renderComments();
    scheduleSaveSession();
    showCenterToast(label);
  }

  function undoLastClear() {
    const snap = state.undoClearSnapshot;
    if (!snap) return;
    if (snap.timer) clearTimeout(snap.timer);
    state.comments = snap.comments;
    state.annotatedWebviewSrcMap = snap.annotatedWebviewSrcMap;
    state.activeCommentId = snap.activeCommentId;
    state.undoClearSnapshot = null;
    undoClearBanner.classList.add('hidden');
    renderComments();
    scheduleSaveSession();
    showCenterToast(`已恢复 ${state.comments.length} 条修改意见`);
  }

  btnClearAll.addEventListener('click', () => clearComments('all'));
  btnUndoClear.addEventListener('click', undoLastClear);

  function addComment() {
    const text = commentInput.value.trim();
    if (!text) {
      commentInput.focus();
      return;
    }

    commitPendingUndoCleanup();

    const isGlobal = state.draftScope === 'global';
    const id = generateId();

    let newComment;
    if (isGlobal) {
      newComment = {
        id,
        scope: 'global',
        time: 0,
        endTime: null,
        text,
        tag: state.draftTag || '',
        pin: null,
        annotations: [],
        annotatedImagePath: null,
        thumbnail: null,
        resolved: false,
        createdAt: Date.now(),
      };
    } else {
      const startTime = Number((state.draftTime || 0).toFixed(2));
      let endTime = null;
      if (state.draftEndTime !== null && state.draftEndTime > startTime + 0.04) {
        endTime = Number(state.draftEndTime.toFixed(2));
      }

      const annotations = state.draftAnnotations.map((s) => ({
        ...s,
        points: s.points.map((p) => ({ x: Number(p.x.toFixed(4)), y: Number(p.y.toFixed(4)) })),
      }));
      const pin = state.draftPin ? { ...state.draftPin } : null;
      const nearPlayhead = Math.abs((video.currentTime || 0) - startTime) < 0.85;

      const thumb = nearPlayhead
        ? captureCompositeFrame(180, 'image/jpeg', 0.72, annotations, pin)
        : null;

      newComment = {
        id,
        scope: 'timestamp',
        time: startTime,
        endTime,
        text,
        tag: state.draftTag || '',
        pin,
        annotations,
        annotatedImagePath: null,
        thumbnail: thumb,
        resolved: false,
        createdAt: Date.now(),
      };

      // Export HD annotated PNG to disk so multimodal AI agents can directly inspect it
      if (nearPlayhead && (annotations.length > 0 || pin)) {
        const hdPng = captureCompositeFrame(1280, 'image/png', 1, annotations, pin);
        if (hdPng) {
          vscode.postMessage({
            type: 'saveAnnotatedFrame',
            payload: {
              commentId: id,
              dataUrl: hdPng,
              timeSlug: formatTimeSlug(startTime),
            },
          });
        }
      }
    }

    state.comments.push(newComment);
    state.activeCommentId = newComment.id;

    // Reset draft
    commentInput.value = '';
    state.isDraftTimeLocked = false;
    state.draftTime = video.currentTime || 0;
    state.draftEndTime = null;
    state.draftPin = null;
    state.draftAnnotations = [];
    state.activeStroke = null;
    state.draftTag = '';
    setDrawMode(false);
    tagChips.forEach((chip) => chip.classList.remove('selected'));

    updateComposerMetaUI();
    renderComments();
    scheduleSaveSession();

    const cardEl = commentListEl.querySelector(`.comment-card[data-id="${newComment.id}"]`);
    cardEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function jumpToComment(id) {
    const comment = state.comments.find((c) => c.id === id);
    if (!comment || isGlobalComment(comment)) return;
    if (state.drawMode) setDrawMode(false);
    state.activeCommentId = id;
    video.pause();
    video.currentTime = Math.max(0, Math.min(state.duration || comment.time, comment.time));
    updatePlayButtonUI();
    updatePlayheadUI();
    renderComments();
    const cardEl = commentListEl.querySelector(`.comment-card[data-id="${id}"]`);
    cardEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function toggleResolveComment(id) {
    const c = state.comments.find((item) => item.id === id);
    if (!c) return;
    c.resolved = !c.resolved;
    c.updatedAt = Date.now();
    renderComments();
    scheduleSaveSession();
  }

  function updateCommentText(id, nextText) {
    const trimmed = nextText.trim();
    if (!trimmed) return;
    const c = state.comments.find((item) => item.id === id);
    if (!c) return;
    c.text = trimmed;
    c.updatedAt = Date.now();
    state.editingCommentId = null;
    renderComments();
    scheduleSaveSession();
  }

  function deleteComment(id) {
    const target = state.comments.find((c) => c.id === id);
    if (target?.annotatedImagePath) {
      vscode.postMessage({
        type: 'deleteAnnotatedFrame',
        payload: { filePath: target.annotatedImagePath },
      });
    }
    state.comments = state.comments.filter((c) => c.id !== id);
    state.annotatedWebviewSrcMap.delete(id);
    if (state.activeCommentId === id) state.activeCommentId = null;
    if (state.editingCommentId === id) state.editingCommentId = null;
    renderComments();
    scheduleSaveSession();
  }

  // ---- AI Prompt Generator ----
  // Translate only the built-in labels. Imported tags, review text and paths are user data.
  const englishTags = new Map([
    ['画面', 'Visuals'], ['动效', 'Motion graphics'], ['字幕', 'Subtitles'],
    ['节奏', 'Pacing'], ['音效', 'Sound effects'], ['文案', 'Script'],
  ]);
  const promptText = {
    zh: {
      intro: '请根据以下视频审片修改意见对视频进行修改：',
      file: '视频文件：',
      specs: '视频规格：',
      detail: (value) => `（${value}）`,
      duration: '总时长 ',
      frameRate: (fps) => `参考帧率 ${fps}fps`,
      global: (count) => `全局修改意见（共 ${count} 条，适用于整条视频）`,
      timed: (count) => `分时间点修改意见（共 ${count} 条，按时间轴排序）`,
      resolved: ' （已解决）',
      frames: (numbers) => `第 ${numbers} 帧`,
      pin: '画面标点：',
      annotations: '画面标注：',
      separator: '；',
      image: '标注参考图：',
      note: '修改意见：',
      closing: '请先通读全部意见，按原片时间码定位对应的镜头或台词，如有参考图，请同时核对图中标注。再结合全局要求和局部意见分段修改。局部意见只适用于对应片段，未要求修改的内容保持不变。若时间码发生偏移，以已定位的镜头或台词为准。完成后简要列出每一条的具体改动。',
    },
    en: {
      intro: 'Please edit the video based on the following review notes.',
      file: 'Video file: ',
      specs: 'Video specs: ',
      detail: (value) => ` (${value})`,
      duration: 'Duration: ',
      frameRate: (fps) => `Reference frame rate: ${fps} fps`,
      global: (count) => `Notes for the entire video (${count})`,
      timed: (count) => `Timecoded notes in chronological order (${count})`,
      resolved: ' (resolved)',
      frames: (numbers, range) => `${range ? 'Frames' : 'Frame'} ${numbers}`,
      pin: 'On-screen pin: ',
      annotations: 'Annotations: ',
      separator: ' · ',
      image: 'Annotated image: ',
      note: 'Requested change: ',
      closing: 'Read all the notes first. Use the original timecodes to locate each shot or line of dialogue, and check the annotations on any reference images. Then edit the video section by section, taking both general and timecoded notes into account. Apply each timecoded note only to the section it refers to. Leave all other content unchanged. If the timecodes shift, follow the shots or lines you identified. When you finish, briefly describe what you changed for each note.',
    },
  };

  function buildAiPrompt(options = {}) {
    const english = options.english === true;
    const labels = english ? promptText.en : promptText.zh;
    const tagLabel = (tag) => english ? (englishTags.get(tag) ?? tag) : tag;
    const includeResolved = options.includeResolved ?? false;
    const includeFrames = options.includeFrames ?? state.config.includeFrameNumber;
    const includePath = options.includePath ?? state.config.includeAbsolutePath;
    const includeImages = options.includeImages ?? state.config.includeAnnotatedImage;

    const allGlobal = getGlobalComments();
    const allTimestamp = getTimestampComments();

    let targetGlobal = includeResolved ? allGlobal : allGlobal.filter((c) => !c.resolved);
    let targetTimestamp = includeResolved ? allTimestamp : allTimestamp.filter((c) => !c.resolved);

    // Fallback when all items are marked resolved
    if (!includeResolved && targetGlobal.length === 0 && targetTimestamp.length === 0) {
      targetGlobal = allGlobal;
      targetTimestamp = allTimestamp;
    }

    const lines = [labels.intro, ''];
    const showPath = includePath && state.filePath;
    const videoFile = showPath ? state.filePath : state.fileName;
    lines.push(`- ${labels.file}\`${videoFile}\`${showPath ? labels.detail(state.fileName) : ''}`);

    const specs = [];
    if (state.videoWidth && state.videoHeight) {
      specs.push(`${state.videoWidth}×${state.videoHeight}`);
    }
    if (state.duration > 0) {
      specs.push(labels.duration + formatTime(state.duration) + labels.detail(formatSecondsShort(state.duration)));
    }
    if (includeFrames) {
      specs.push(labels.frameRate(state.fps));
    }
    if (specs.length > 0) {
      lines.push(`- ${labels.specs}${specs.join(' | ')}`);
    }

    const soundRule = sounds?.rule(english);
    if (soundRule) lines.push('', soundRule);

    // 1. Global Comments Section
    if (targetGlobal.length > 0) {
      lines.push('');
      lines.push(`### ${labels.global(targetGlobal.length)}`);
      lines.push('');
      targetGlobal.forEach((c, idx) => {
        const tagPart = c.tag ? `\`[${tagLabel(c.tag)}]\` ` : '';
        const statusPart = c.resolved ? labels.resolved : '';
        const textLines = c.text.split('\n');
        lines.push(`${idx + 1}. ${tagPart}${textLines[0]}${statusPart}`);
        for (let i = 1; i < textLines.length; i++) {
          lines.push(`   ${textLines[i]}`);
        }
      });
    }

    // 2. Timestamped Comments Section
    if (targetTimestamp.length > 0) {
      lines.push('');
      lines.push(`### ${labels.timed(targetTimestamp.length)}`);
      lines.push('');

      targetTimestamp.forEach((c, idx) => {
        const hasRange = c.endTime && c.endTime > c.time + 0.04;
        const times = hasRange ? [c.time, c.endTime] : [c.time];
        const tcPart = times.map(formatTime).join(' - ');
        const secPart = times.map(formatSecondsShort).join(' - ');
        let framePart = '';
        if (includeFrames) {
          const numbers = times.map((time) => timeToFrame(time, state.fps)).join('-');
          framePart = ` / ${labels.frames(numbers, hasRange)}`;
        }
        const timeLabel = `[${tcPart} | ${secPart}${framePart}]`;
        const tagPart = c.tag ? ` \`[${tagLabel(c.tag)}]\`` : '';
        const statusPart = c.resolved ? labels.resolved : '';
        lines.push(`${idx + 1}. **${timeLabel}**${tagPart}${statusPart}`);

        if (c.pin) {
          const { x, y, label } = c.pin;
          const position = english ? describePinPosition(x, y, true) : label;
          lines.push(`   - ${labels.pin}${position}${labels.detail(`x: ${x}%, y: ${y}%`)}`);
        }

        if (Array.isArray(c.annotations) && c.annotations.length > 0) {
          const descs = c.annotations.map((stroke) => describeAnnotationStroke(stroke, english)).filter(Boolean);
          if (descs.length > 0) {
            lines.push(`   - ${labels.annotations}${descs.join(labels.separator)}`);
          }
        }

        if (includeImages && c.annotatedImagePath) {
          lines.push(`   - ${labels.image}\`${c.annotatedImagePath}\``);
        }

        const indentedText = c.text
          .split('\n')
          .map((line, i) => (i === 0 ? `   - ${labels.note}${line}` : `     ${line}`))
          .join('\n');
        lines.push(indentedText);
        lines.push('');
      });
    } else {
      lines.push('');
    }

    lines.push(labels.closing);
    return {
      text: lines.join('\n'),
      count: targetGlobal.length + targetTimestamp.length,
    };
  }

  function triggerCopyPrompt(options) {
    const { text, count } = buildAiPrompt(options);
    vscode.postMessage({
      type: 'copyPrompt',
      payload: { text, count },
    });
  }

  // ---- Spatial Pinning ----
  function placeDraftPinFromEvent(e, exitDrawAfter = true) {
    if (!canMarkCurrentFrame()) return;
    const rect = videoFrameBox.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    const x = Math.round(xPct);
    const y = Math.round(yPct);
    const label = describePinPosition(x, y);

    if (state.draftScope === 'global') {
      setDraftScope('timestamp');
    }
    video.pause();
    updatePlayButtonUI();
    state.draftPin = { x, y, label };
    if (!state.isDraftTimeLocked) {
      state.draftTime = video.currentTime || 0;
      state.isDraftTimeLocked = true;
    }
    if (exitDrawAfter) setDrawMode(false);
    updateComposerMetaUI();
    renderStagePins();
    commentInput.focus();
    showCenterToast(`已标点：${label} (${x}%, ${y}%)`);
  }

  // ---- Sidecar Audio Sync ----
  function applyAudioSettings() {
    if (state.useSidecarAudio) {
      video.muted = true;
      audioTrack.muted = state.muted;
      audioTrack.volume = state.volume;
      audioTrack.playbackRate = video.playbackRate || 1;
      audioTrack.loop = video.loop;
    } else {
      video.muted = state.muted;
      video.volume = state.volume;
    }
    const isEffectivelyMuted = state.muted || state.volume <= 0.001;
    iconVol.classList.toggle('hidden', isEffectivelyMuted);
    iconMuted.classList.toggle('hidden', !isEffectivelyMuted);
    volumeSlider.value = String(state.muted ? 0 : state.volume);
  }

  function syncAudioTime(force = false) {
    if (!state.useSidecarAudio || !state.sidecarAudioLoaded) return;
    const target = Math.max(0, video.currentTime || 0);
    const maxDur = Number.isFinite(audioTrack.duration) ? audioTrack.duration : Infinity;
    const clamped = Math.min(maxDur, target);
    const drift = Math.abs((audioTrack.currentTime || 0) - clamped);
    if ((force && drift > 0.02) || drift > 0.09) {
      try {
        audioTrack.currentTime = clamped;
      } catch {
        // Ignore seek errors before audio readyState
      }
    }
  }

  function restoreReadyAudioBadge() {
    if (!state.useSidecarAudio) return;
    const label = state.audioCodecLabel ? `${state.audioCodecLabel} ` : '';
    setAudioStatusBadge(`🔊 ${label}音轨已接管`, 'ready');
    audioStatusPill.title = '已通过本机 FFmpeg 自动提取伴随音轨，解决 VS Code 无声音问题';
  }

  function syncAudioPlay(forceSeek = false) {
    if (!state.useSidecarAudio || !state.sidecarAudioLoaded || state.audioError) return;
    applyAudioSettings();
    syncAudioTime(forceSeek);

    if (!audioTrack.paused || state.audioPlayInFlight) {
      return;
    }

    state.audioPlayInFlight = true;
    const playPromise = audioTrack.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          state.audioPlayInFlight = false;
          if (state.audioAutoplayBlocked) {
            state.audioAutoplayBlocked = false;
            restoreReadyAudioBadge();
          }
        })
        .catch((err) => {
          state.audioPlayInFlight = false;
          if (err && err.name === 'AbortError') {
            return;
          }
          state.audioAutoplayBlocked = true;
          setAudioStatusBadge('🔇 点击恢复声音', 'warn clickable');
          audioStatusPill.title = `伴随音轨播放被拦截（${err?.message || err?.name || 'Autoplay'}），点击此处恢复声音`;
        });
    } else {
      state.audioPlayInFlight = false;
    }
  }

  function syncAudioPause() {
    if (!state.useSidecarAudio) return;
    state.audioPlayInFlight = false;
    audioTrack.pause();
    syncAudioTime(true);
  }

  function setAudioStatusBadge(text, variant) {
    if (!text) {
      audioStatusPill.classList.add('hidden');
      return;
    }
    audioStatusPill.textContent = text;
    audioStatusPill.className = `audio-pill${variant ? ` ${variant}` : ''}`;
  }

  function markSidecarAudioReady() {
    if (!state.useSidecarAudio) return;
    const wasLoaded = state.sidecarAudioLoaded;
    state.sidecarAudioLoaded = true;
    state.audioError = false;
    applyAudioSettings();
    if (!state.audioAutoplayBlocked) {
      restoreReadyAudioBadge();
    }
    if (!wasLoaded) {
      syncAudioTime(true);
      if (!video.paused) {
        syncAudioPlay(true);
      }
    }
  }

  audioTrack.addEventListener('loadeddata', markSidecarAudioReady);
  audioTrack.addEventListener('canplay', markSidecarAudioReady);

  audioTrack.addEventListener('error', () => {
    if (!state.useSidecarAudio) return;
    state.sidecarAudioLoaded = false;
    state.audioError = true;
    const code = audioTrack.error?.code;
    const codeDesc =
      code === 1
        ? '加载中止'
        : code === 2
        ? '读取错误'
        : code === 3
        ? '解码失败'
        : code === 4
        ? '格式不支持或路径不可读'
        : '未知错误';
    setAudioStatusBadge('⚠️ 音频加载失败 · 点此重试', 'warn clickable');
    audioStatusPill.title = `伴随音轨加载失败（${codeDesc}），点击重新提取音频`;
  });

  audioStatusPill.addEventListener('click', () => {
    if (state.audioAutoplayBlocked) {
      state.audioAutoplayBlocked = false;
      syncAudioPlay(true);
      return;
    }
    if (state.audioError || audioStatusPill.classList.contains('warn')) {
      setAudioStatusBadge('音频重新解码中…', '');
      vscode.postMessage({ type: 'retryAudio' });
    }
  });

  // ---- Video Controls ----
  function playMedia() {
    if (state.drawMode) setDrawMode(false);
    state.audioAutoplayBlocked = false;
    syncAudioPlay(true);
    video.play().catch(() => {});
  }

  function pauseMedia() {
    video.pause();
    syncAudioPause();
  }

  function togglePlay() {
    if (video.paused) {
      playMedia();
    } else {
      pauseMedia();
    }
  }

  function stepFrames(deltaFrames) {
    video.pause();
    const step = deltaFrames / (state.fps || 30);
    const next = Math.max(0, Math.min(state.duration || 0, (video.currentTime || 0) + step));
    video.currentTime = next;
    updatePlayButtonUI();
    updatePlayheadUI();
  }

  function seekRelative(deltaSec) {
    const next = Math.max(0, Math.min(state.duration || 0, (video.currentTime || 0) + deltaSec));
    video.currentTime = next;
    updatePlayheadUI();
  }

  // ---- Video Events ----
  video.addEventListener('loadedmetadata', () => {
    videoError.classList.add('hidden');
    state.duration = video.duration || 0;
    state.videoWidth = video.videoWidth || 0;
    state.videoHeight = video.videoHeight || 0;

    if (state.pendingRestoreTime !== null) {
      const target = Math.min(state.duration, Math.max(0, state.pendingRestoreTime));
      video.currentTime = target;
      state.pendingRestoreTime = null;
    }

    fitVideoFrameBox();
    updateMetaHeader();
    updatePlayheadUI();
    renderTimelineMarkers();
  });

  video.addEventListener('timeupdate', () => {
    if (!state.scrub) {
      updatePlayheadUI();
      if (!video.paused) {
        if (
          state.useSidecarAudio &&
          state.sidecarAudioLoaded &&
          audioTrack.paused &&
          !state.audioAutoplayBlocked &&
          !state.audioPlayInFlight &&
          !state.audioError
        ) {
          syncAudioPlay(false);
        } else {
          syncAudioTime(false);
        }
      }
    }
  });

  video.addEventListener('play', () => {
    updatePlayButtonUI();
    syncAudioPlay(false);
  });

  video.addEventListener('playing', () => {
    syncAudioPlay(false);
  });

  video.addEventListener('pause', () => {
    updatePlayButtonUI();
    syncAudioPause();
  });

  video.addEventListener('waiting', () => {
    if (state.useSidecarAudio) audioTrack.pause();
  });

  video.addEventListener('seeking', () => {
    syncAudioTime(true);
  });

  video.addEventListener('seeked', () => {
    syncAudioTime(true);
    if (!video.paused) {
      syncAudioPlay();
    }
  });

  video.addEventListener('ratechange', () => {
    if (state.useSidecarAudio) {
      audioTrack.playbackRate = video.playbackRate || 1;
    }
  });

  video.addEventListener('ended', () => {
    updatePlayButtonUI();
    syncAudioPause();
  });

  video.addEventListener('error', () => {
    videoError.classList.remove('hidden');
    videoErrorDetail.textContent =
      `当前文件「${state.fileName}」的视频编码暂不被内置播放器直接解码（常见于 ProRes MOV 或特殊 MKV 封装）。建议导出 H.264 / MP4 进行审片。`;
  });

  video.addEventListener('click', (e) => {
    if (e.shiftKey) {
      e.preventDefault();
      placeDraftPinFromEvent(e, true);
      return;
    }
    if (state.drawMode) return;
    togglePlay();
  });

  // ---- Timeline Scrubbing & Hover ----
  function getTimeFromTrackEvent(e) {
    const rect = timelineTrack.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return ratio * (state.duration || 0);
  }

  function endScrub(resume = false) {
    const scrub = state.scrub;
    if (!scrub) return;
    state.scrub = null;
    timelineTrack.classList.remove('dragging');
    if (timelineTrack.hasPointerCapture(scrub.pointerId)) {
      timelineTrack.releasePointerCapture(scrub.pointerId);
    }
    if (resume && scrub.wasPlaying) playMedia();
  }

  timelineTrack.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0 || !state.duration || state.scrub) return;
    // Leave focus changes intact so shortcuts work after clicking out of the editor.
    // Let a plain click reach a comment dot or range. Capture it once it moves.
    if (!timelineMarkers.contains(e.target)) timelineTrack.setPointerCapture(e.pointerId);
    state.scrub = { pointerId: e.pointerId, wasPlaying: !video.paused, startX: e.clientX };
    video.pause();
    timelineTrack.classList.add('dragging');
    video.currentTime = getTimeFromTrackEvent(e);
    updatePlayheadUI();
  });

  window.addEventListener('pointermove', (e) => {
    const scrub = state.scrub;
    if (!scrub || scrub.pointerId !== e.pointerId) return;
    // A webview can miss the release outside the window. Never seek on hover.
    if (!(e.buttons & 1)) return endScrub(true);
    if (!timelineTrack.hasPointerCapture(e.pointerId)) {
      if (Math.abs(e.clientX - scrub.startX) < 3) return;
      timelineTrack.setPointerCapture(e.pointerId);
    }
    video.currentTime = getTimeFromTrackEvent(e);
    updatePlayheadUI();
  });

  window.addEventListener('pointerup', (e) => {
    if (state.scrub?.pointerId === e.pointerId) endScrub(true);
  });
  window.addEventListener('pointercancel', (e) => {
    if (state.scrub?.pointerId === e.pointerId) endScrub();
  });
  timelineTrack.addEventListener('lostpointercapture', (e) => {
    if (e.target === timelineTrack && state.scrub?.pointerId === e.pointerId) endScrub();
  });
  window.addEventListener('blur', () => endScrub());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) endScrub();
  });
  video.addEventListener('emptied', () => endScrub());

  timelineTrack.addEventListener('mousemove', (e) => {
    if (!state.duration) return;
    const rect = timelineTrack.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const t = (x / rect.width) * state.duration;

    const threshold = Math.max(0.4, state.duration * 0.012);
    const nearest = getTimestampComments().find((c) => Math.abs(c.time - t) <= threshold);
    timelineHoverTip.textContent = nearest
      ? `${formatTime(nearest.time)} · ${nearest.text.slice(0, 28)}`
      : `${formatTime(t)} (F${timeToFrame(t, state.fps)})`;
    timelineHoverTip.style.left = `${x}px`;
    timelineHoverTip.classList.remove('hidden');
  });

  timelineTrack.addEventListener('mouseleave', () => {
    timelineHoverTip.classList.add('hidden');
  });

  // ---- Transport Buttons ----
  btnPlay.addEventListener('click', togglePlay);
  btnPrevFrame.addEventListener('click', () => stepFrames(-1));
  btnNextFrame.addEventListener('click', () => stepFrames(1));

  btnAnnotateMode.addEventListener('click', () => {
    setDrawMode(!state.drawMode);
  });

  btnLoop.addEventListener('click', () => {
    video.loop = !video.loop;
    if (state.useSidecarAudio) audioTrack.loop = video.loop;
    btnLoop.classList.toggle('active', video.loop);
  });

  speedSelect.addEventListener('change', () => {
    video.playbackRate = parseFloat(speedSelect.value) || 1;
    if (state.useSidecarAudio) audioTrack.playbackRate = video.playbackRate;
  });

  fpsSelect.addEventListener('change', () => {
    state.fps = parseInt(fpsSelect.value, 10) || 30;
    updatePlayheadUI();
    scheduleSaveSession();
  });

  btnMute.addEventListener('click', () => {
    if (state.muted) {
      state.muted = false;
      if (state.volume <= 0.001) state.volume = 1;
    } else {
      state.muted = true;
    }
    applyAudioSettings();
  });

  volumeSlider.addEventListener('input', () => {
    const val = parseFloat(volumeSlider.value);
    state.volume = Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : 1;
    state.muted = state.volume <= 0.001;
    applyAudioSettings();
  });

  // ---- Top Bar Actions ----
  btnReloadVideo.addEventListener('click', () => {
    vscode.postMessage({ type: 'reloadVideo' });
  });

  btnToggleLayout.addEventListener('click', () => {
    const next = state.layout === 'side' ? 'bottom' : 'side';
    applyLayout(next);
    vscode.postMessage({ type: 'saveLayout', payload: next });
  });

  btnMore.addEventListener('click', (e) => {
    e.stopPropagation();
    moreMenu.classList.toggle('hidden');
  });

  document.addEventListener('click', () => {
    moreMenu.classList.add('hidden');
  });

  moreMenu.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    moreMenu.classList.add('hidden');
    const action = btn.dataset.action;

    if (action === 'exportMarkdown') {
      const { text } = buildAiPrompt(promptOptions());
      vscode.postMessage({ type: 'exportMarkdown', payload: { text } });
    } else if (action === 'exportJson') {
      vscode.postMessage({
        type: 'exportJson',
        payload: {
          version: 1,
          videoPath: state.filePath,
          fps: state.fps,
          generalNote: '',
          comments: state.comments,
          updatedAt: Date.now(),
        },
      });
    } else if (action === 'importJson') {
      vscode.postMessage({ type: 'importJson' });
    } else if (action === 'revealInOS') {
      vscode.postMessage({ type: 'revealInOS' });
    } else if (action === 'showShortcuts') {
      shortcutsModal.classList.remove('hidden');
    } else if (action === 'clearResolved') {
      clearComments('resolved');
    } else if (action === 'clearAll') {
      clearComments('all');
    }
  });

  // ---- Pane Resizer ----
  let isResizingPane = false;
  paneResizer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    isResizingPane = true;
    paneResizer.classList.add('dragging');
  });

  window.addEventListener('mousemove', (e) => {
    if (!isResizingPane) return;
    if (state.layout === 'side') {
      const nextWidth = Math.max(280, Math.min(window.innerWidth - 320, window.innerWidth - e.clientX));
      reviewPane.style.width = `${nextWidth}px`;
    } else {
      const nextHeight = Math.max(220, Math.min(window.innerHeight - 240, window.innerHeight - e.clientY));
      reviewPane.style.height = `${nextHeight}px`;
    }
    fitVideoFrameBox();
  });

  window.addEventListener('mouseup', () => {
    if (!isResizingPane) return;
    isResizingPane = false;
    paneResizer.classList.remove('dragging');
  });

  // ---- Review Panel & Composer Events ----
  filterTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      filterTabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      state.filter = tab.dataset.filter || 'open';
      renderComments();
    });
  });

  btnLockTime.addEventListener('click', () => {
    state.draftTime = video.currentTime || 0;
    state.isDraftTimeLocked = true;
    if (state.draftEndTime !== null && state.draftEndTime <= state.draftTime) {
      state.draftEndTime = null;
    }
    updateComposerMetaUI();
    renderOverlays();
    showCenterToast(`已锁定入点 ${formatTime(state.draftTime)}`);
  });

  btnSetRange.addEventListener('click', setRangeOutPoint);

  function setRangeOutPoint() {
    if (state.draftScope === 'global') setDraftScope('timestamp');
    const cur = video.currentTime || 0;
    if (Math.abs(cur - state.draftTime) < 0.05) {
      showCenterToast('请将进度条移到结束时间点后再点「设区间」');
      return;
    }
    if (cur < state.draftTime) {
      state.draftEndTime = state.draftTime;
      state.draftTime = cur;
    } else {
      state.draftEndTime = cur;
    }
    state.isDraftTimeLocked = true;
    updateComposerMetaUI();
    renderOverlays();
    showCenterToast(`已设区间 ${formatTime(state.draftTime)} - ${formatTime(state.draftEndTime)}`);
  }

  btnClearRange.addEventListener('click', () => {
    state.draftEndTime = null;
    updateComposerMetaUI();
    renderOverlays();
  });

  btnClearDraftDraw.addEventListener('click', clearDraftAnnotations);

  btnClearPin.addEventListener('click', () => {
    state.draftPin = null;
    unlockEmptyDraft();
    updateComposerMetaUI();
    renderStagePins();
  });

  tagChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const tag = chip.dataset.tag || '';
      if (state.draftTag === tag) {
        state.draftTag = '';
        chip.classList.remove('selected');
      } else {
        state.draftTag = tag;
        tagChips.forEach((c) => c.classList.toggle('selected', c === chip));
      }
    });
  });

  commentInput.addEventListener('input', () => {
    if (state.draftScope === 'global') return;
    const hasText = commentInput.value.trim().length > 0;
    if (hasText && !state.isDraftTimeLocked) {
      if (state.config.autoPauseOnType && !video.paused) {
        video.pause();
        updatePlayButtonUI();
      }
      state.draftTime = video.currentTime || 0;
      state.isDraftTimeLocked = true;
      updateComposerMetaUI();
    } else if (!hasText) {
      unlockEmptyDraft();
      updateComposerMetaUI();
    }
  });

  commentInput.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      addComment();
    }
  });

  btnSubmitComment.addEventListener('click', addComment);

  // ---- Copy & Preview Modal ----
  function promptOptions(includeResolved = optIncludeResolved.checked) {
    return {
      english: optEnglish.checked,
      includeResolved,
      includeFrames: optIncludeFrames.checked,
      includePath: optIncludePath.checked,
      includeImages: optIncludeImages.checked,
    };
  }

  btnCopyPrompt.addEventListener('click', () => triggerCopyPrompt(promptOptions(false)));

  function refreshPromptPreview() {
    const { text, count } = buildAiPrompt(promptOptions());
    promptPreviewText.value = text;
    btnModalCopy.disabled = !count;
  }

  btnPreviewPrompt.addEventListener('click', () => {
    optEnglishPreview.checked = optEnglish.checked;
    refreshPromptPreview();
    promptModal.classList.remove('hidden');
  });

  optEnglishPreview.addEventListener('change', () => {
    optEnglish.checked = optEnglishPreview.checked;
    refreshPromptPreview();
  });

  [optIncludeResolved, optIncludeFrames, optIncludePath, optIncludeImages].forEach((el) => {
    el.addEventListener('change', refreshPromptPreview);
  });

  btnClosePromptModal.addEventListener('click', () => promptModal.classList.add('hidden'));
  promptModal.addEventListener('click', (e) => {
    if (e.target === promptModal) promptModal.classList.add('hidden');
  });

  btnModalCopy.addEventListener('click', () => {
    triggerCopyPrompt(promptOptions());
    promptModal.classList.add('hidden');
  });

  btnModalExportMd.addEventListener('click', () => {
    vscode.postMessage({
      type: 'exportMarkdown',
      payload: { text: promptPreviewText.value },
    });
  });

  btnCloseShortcutsModal.addEventListener('click', () => shortcutsModal.classList.add('hidden'));
  shortcutsModal.addEventListener('click', (e) => {
    if (e.target === shortcutsModal) shortcutsModal.classList.add('hidden');
  });

  // Keep auxiliary comments independent of any draft text, range or drawing.
  function addToolNote(text, time, tag = '') {
    if (!text || !Number.isFinite(time)) return;
    commitPendingUndoCleanup();
    const pendingEdit = commentListEl.querySelector('.card-edit-area')?.value;
    const id = generateId();
    state.comments.push({
      id, scope: 'timestamp', time: Number(time.toFixed(2)), endTime: null, text, tag,
      pin: null, annotations: [], annotatedImagePath: null, thumbnail: null,
      resolved: false, createdAt: Date.now(),
    });
    state.activeCommentId = id;
    if (state.filter === 'global' || state.filter === 'resolved') {
      state.filter = 'open';
      filterTabs.forEach(el => el.classList.toggle('active', el.dataset.filter === state.filter));
    }
    renderComments();
    const editor = commentListEl.querySelector('.card-edit-area');
    if (editor && pendingEdit !== undefined) editor.value = pendingEdit;
    scheduleSaveSession();
    requestAnimationFrame(() => commentListEl.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' }));
    showCenterToast(`已添加意见 · ${formatTime(time)}`);
  }
  const modalOpen = () => [imageLightboxModal, promptModal, shortcutsModal].some(el => !el.classList.contains('hidden'));
  const toolContext = {
    video, post: (type, payload) => vscode.postMessage({ type, payload }),
    toast: showCenterToast, pause: pauseMedia, resume: playMedia, addNote: addToolNote, formatTime,
  };
  const sounds = window.createSoundBoard?.({
    ...toolContext, blocked: () => modalOpen() || state.drawMode || !!compare?.isHolding(),
    english: () => optEnglish.checked,
  });
  const compare = window.createCompare?.({
    ...toolContext, blocked: () => modalOpen() || state.drawMode || !!sounds?.isOpen(),
  });
  if (sounds && compare) document.querySelectorAll('.desktop-tools').forEach(el => el.classList.remove('hidden'));

  // ---- Global Keyboard Shortcuts ----
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || compare?.isHolding() || (sounds?.isOpen() && !modalOpen())) return;
    const tag = (e.target && e.target.tagName) || '';
    const isTyping = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT';

    if (e.key === 'Escape') {
      if (!imageLightboxModal.classList.contains('hidden')) {
        imageLightboxModal.classList.add('hidden');
        return;
      }
      if (!promptModal.classList.contains('hidden')) {
        promptModal.classList.add('hidden');
        return;
      }
      if (!shortcutsModal.classList.contains('hidden')) {
        shortcutsModal.classList.add('hidden');
        return;
      }
      if (state.drawMode) {
        setDrawMode(false);
        return;
      }
      if (isTyping) e.target.blur();
      return;
    }

    // Cmd/Ctrl + Z in draw mode (when not typing) => Undo stroke
    if (!isTyping && state.drawMode && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undoLastAnnotation();
      return;
    }

    // Copy the current preview, or the original feedback outside the modal.
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      if (promptModal.classList.contains('hidden')) btnCopyPrompt.click();
      else btnModalCopy.click();
      return;
    }

    if (isTyping) return;

    const key = e.key.toLowerCase();

    // Tool switch shortcuts 1-5 while in draw mode
    if (state.drawMode && ['1', '2', '3', '4', '5'].includes(e.key)) {
      e.preventDefault();
      const map = { '1': 'freehand', '2': 'rect', '3': 'ellipse', '4': 'arrow', '5': 'pin' };
      setDrawMode(true, map[e.key]);
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (e.shiftKey) seekRelative(-1);
      else stepFrames(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (e.shiftKey) seekRelative(1);
      else stepFrames(1);
    } else if (key === 'j') {
      e.preventDefault();
      seekRelative(-2);
    } else if (key === 'k') {
      e.preventDefault();
      pauseMedia();
    } else if (key === 'l') {
      e.preventDefault();
      playMedia();
    } else if (key === 'd' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      setDrawMode(!state.drawMode);
    } else if (key === 'g' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      setDraftScope(state.draftScope === 'global' ? 'timestamp' : 'global');
      commentInput.focus();
    } else if (key === 'c' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      if (state.draftScope === 'timestamp') {
        video.pause();
        state.draftTime = video.currentTime || 0;
        state.isDraftTimeLocked = true;
        updateComposerMetaUI();
        renderOverlays();
      }
      commentInput.focus();
    } else if (key === 'i') {
      e.preventDefault();
      setDraftScope('timestamp');
      state.draftTime = video.currentTime || 0;
      state.isDraftTimeLocked = true;
      if (state.draftEndTime !== null && state.draftEndTime <= state.draftTime) {
        state.draftEndTime = null;
      }
      updateComposerMetaUI();
      renderOverlays();
      showCenterToast(`已设入点 ${formatTime(state.draftTime)}`);
    } else if (key === 'o') {
      e.preventDefault();
      setRangeOutPoint();
    } else if (key === 'p') {
      e.preventDefault();
      setDrawMode(true, 'pin');
    } else if (key === 'm') {
      e.preventDefault();
      btnMute.click();
    } else if (key === 'r' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      vscode.postMessage({ type: 'reloadVideo' });
    } else if (e.key === '?') {
      e.preventDefault();
      shortcutsModal.classList.remove('hidden');
    }
  });

  // ---- Extension Host Messages ----
  function migrateSessionComments(session) {
    const list = Array.isArray(session?.comments) ? [...session.comments] : [];
    // Backward compatibility: migrate legacy single-line generalNote to a global comment
    if (session?.generalNote && session.generalNote.trim()) {
      list.unshift({
        id: generateId(),
        scope: 'global',
        time: 0,
        endTime: null,
        text: session.generalNote.trim(),
        tag: '',
        pin: null,
        annotations: [],
        annotatedImagePath: null,
        thumbnail: null,
        resolved: false,
        createdAt: Date.now() - 1000,
      });
    }
    return list;
  }

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'prepareMedia') {
      const { draftTag, draftScope, draftTime, draftEndTime, draftAnnotations, draftPin, isDraftTimeLocked, volume, muted } = state;
      toolContext.post('mediaPrepared', {
        fields: {draftTag, draftScope, draftTime, draftEndTime, draftAnnotations, draftPin, isDraftTimeLocked, volume, muted},
        time: video.currentTime, text: commentInput.value, english: optEnglish.checked,
        board: sounds?.snapshot(), shift: document.getElementById('compareShift')?.value,
        editId: state.editingCommentId, edit: commentListEl.querySelector('.card-edit-area')?.value,
        filter: state.filter,
      });
      return;
    }
    if (msg.type.startsWith('sounds')) {
      sounds?.handleMessage(msg);
      if (!promptModal.classList.contains('hidden')) refreshPromptPreview();
      return;
    }
    if (msg.type.startsWith('compare')) { compare?.handleMessage(msg); return; }
    switch (msg.type) {
      case 'init': {
        const p = msg.payload;
        if (sounds) toolContext.post('soundsLoad');
        state.fileName = p.fileName || '';
        state.filePath = p.filePath || '';
        state.relativePath = p.relativePath || '';
        state.fileSize = p.fileSize || 0;
        state.config = { ...state.config, ...(p.config || {}) };

        fileNameEl.textContent = state.fileName;
        fileNameEl.title = state.filePath;
        if (extVersionLabel) {
          extVersionLabel.textContent = p.extensionVersion
            ? `Video Review v${p.extensionVersion}`
            : 'Video Review';
        }

        const session = p.session || {};
        state.comments = migrateSessionComments(session);
        state.annotatedWebviewSrcMap.clear();
        if (p.annotatedWebviewUrls && typeof p.annotatedWebviewUrls === 'object') {
          for (const [cid, url] of Object.entries(p.annotatedWebviewUrls)) {
            if (typeof url === 'string') state.annotatedWebviewSrcMap.set(cid, url);
          }
        }
        state.hasStoredSession = state.comments.length > 0;
        state.fps = session.fps || state.config.defaultFps || 30;

        fpsSelect.value = String(state.fps);
        optIncludeFrames.checked = state.config.includeFrameNumber;
        optIncludePath.checked = state.config.includeAbsolutePath;
        optIncludeImages.checked = state.config.includeAnnotatedImage !== false;

        const saved = p.resumeDraft;
        if (saved) {
          Object.assign(state, saved.fields);
          state.editingCommentId = saved.editId;
          state.filter = saved.filter;
          filterTabs.forEach(tab => tab.classList.toggle('active', tab.dataset.filter === state.filter));
          state.pendingRestoreTime = saved.time;
          commentInput.value = saved.text;
          optEnglish.checked = saved.english;
          tagChips.forEach(chip => chip.classList.toggle('selected', chip.dataset.tag === state.draftTag));
          if (saved.board) video.addEventListener('loadedmetadata', () => sounds?.restore(saved.board), {once:true});
          if (saved.shift) compare?.restoreShift(saved.shift);
        }
        setDraftScope(saved?.fields?.draftScope || 'timestamp');
        applyLayout(p.layoutPref || state.config.defaultLayout || 'side');
        applyAudioSettings();

        video.src = p.videoSrc;
        video.load();
        updateMetaHeader();
        updateComposerMetaUI();
        renderComments();
        const editor = commentListEl.querySelector('.card-edit-area');
        if (editor && saved?.edit !== undefined) editor.value = saved.edit;
        if (session?.generalNote && session.generalNote.trim()) {
          scheduleSaveSession();
        }
        break;
      }

      case 'annotatedFrameSaved': {
        const { commentId, filePath, webviewSrc } = msg.payload || {};
        const c = state.comments.find((item) => item.id === commentId);
        if (c && filePath) {
          c.annotatedImagePath = filePath;
          if (webviewSrc) {
            state.annotatedWebviewSrcMap.set(commentId, webviewSrc);
          }
          scheduleSaveSession();
        }
        break;
      }

      case 'audioStatus': {
        const p = msg.payload || {};
        if (p.detectedFps && !state.hasStoredSession) {
          const choices = [24, 25, 30, 50, 60];
          const nearest = choices.reduce((best, cur) =>
            Math.abs(cur - p.detectedFps) < Math.abs(best - p.detectedFps) ? cur : best
          );
          state.fps = nearest;
          fpsSelect.value = String(nearest);
          updatePlayheadUI();
        }

        if (p.status === 'extracting' || p.status === 'retrying') {
          setAudioStatusBadge(p.status === 'retrying' ? '音频重新解码中…' : '音频解码中…', '');
        } else if (p.status === 'ready' && p.audioSrc) {
          state.useSidecarAudio = true;
          state.sidecarAudioLoaded = false;
          state.audioError = false;
          state.audioAutoplayBlocked = false;
          state.audioPlayInFlight = false;
          state.audioCodecLabel = p.audioCodec ? String(p.audioCodec).toUpperCase() : '';
          audioTrack.pause();
          audioTrack.src = p.audioSrc;
          audioTrack.load();
          applyAudioSettings();
          if (audioTrack.readyState >= 2) {
            markSidecarAudioReady();
          } else {
            setAudioStatusBadge('音频加载中…', '');
          }
        } else if (p.status === 'native') {
          state.useSidecarAudio = false;
          state.sidecarAudioLoaded = false;
          state.audioError = false;
          state.audioAutoplayBlocked = false;
          state.audioCodecLabel = '';
          audioTrack.pause();
          audioTrack.removeAttribute('src');
          applyAudioSettings();
          setAudioStatusBadge('', '');
        } else if (p.status === 'no-audio') {
          state.useSidecarAudio = false;
          state.sidecarAudioLoaded = false;
          state.audioError = false;
          state.audioAutoplayBlocked = false;
          state.audioCodecLabel = '';
          audioTrack.pause();
          applyAudioSettings();
          setAudioStatusBadge('无音轨', 'muted-tag');
          audioStatusPill.title = '该视频文件本身不包含音频轨道';
        } else if (p.status === 'unavailable' || p.status === 'error') {
          state.useSidecarAudio = false;
          state.sidecarAudioLoaded = false;
          state.audioError = true;
          state.audioAutoplayBlocked = false;
          state.audioCodecLabel = '';
          applyAudioSettings();
          setAudioStatusBadge('⚠️ 音频解码不可用 · 点此重试', 'warn clickable');
          audioStatusPill.title = p.reason || '伴随音频提取失败，点击重试';
        }
        break;
      }

      case 'videoUpdated': {
        sounds?.close();
        compare?.reset();
        const p = msg.payload;
        state.fileSize = p.fileSize || state.fileSize;
        state.pendingRestoreTime = video.currentTime || 0;
        video.pause();
        audioTrack.pause();
        state.sidecarAudioLoaded = false;
        video.src = p.videoSrc;
        video.load();
        updateMetaHeader();

        updateBadgeEl.textContent =
          p.reason === 'manual' ? '已刷新视频' : '检测到新版视频，已自动加载';
        updateBadgeEl.classList.remove('hidden');
        if (state.updateBadgeTimer) clearTimeout(state.updateBadgeTimer);
        state.updateBadgeTimer = setTimeout(() => {
          updateBadgeEl.classList.add('hidden');
        }, 4000);

        if (state.comments.length > 0) {
          btnClearAll.classList.add('attention');
          if (state.clearBtnAttentionTimer) clearTimeout(state.clearBtnAttentionTimer);
          state.clearBtnAttentionTimer = setTimeout(() => {
            btnClearAll.classList.remove('attention');
          }, 4500);
        }
        break;
      }

      case 'copied': {
        const count = msg.payload?.count || 0;
        btnCopyPrompt.classList.add('copied');
        if (state.copyResetTimer) clearTimeout(state.copyResetTimer);
        state.copyResetTimer = setTimeout(() => {
          btnCopyPrompt.classList.remove('copied');
        }, 2200);
        showCenterToast(`已复制 ${count} 条修改意见`);
        break;
      }

      case 'sessionImported': {
        const imported = msg.payload;
        if (imported) {
          state.comments = migrateSessionComments(imported);
          state.fps = imported.fps || state.fps;
          fpsSelect.value = String(state.fps);
          renderComments();
        }
        break;
      }

      case 'clearAllConfirmed': {
        state.comments = [];
        state.annotatedWebviewSrcMap.clear();
        state.activeCommentId = null;
        state.editingCommentId = null;
        renderComments();
        scheduleSaveSession();
        break;
      }
    }
  });

  // Notify host that webview is ready
  vscode.postMessage({ type: 'ready' });
})();
