(() => {
  function atTime(pairs, time, offset) {
    let left = 0, right = pairs.length;
    while (left < right) {
      const mid = (left + right) >>> 1;
      if (pairs[mid].a <= time) left = mid + 1;
      else right = mid;
    }
    const cue = pairs[left - 1], next = pairs[left];
    const shifted = offset ? ' · 已微调' : '';
    // Scale only within a matched phrase. Never stretch through long sections
    // missing from one of the two cuts.
    if (cue && time <= cue.end) {
      const progress = (time - cue.a) / (cue.end - cue.a);
      return { time: cue.b + (cue.oldEnd - cue.b) * progress + offset, mode: '同句' + shifted };
    }
    if (cue && next && next.a - cue.end <= 3 && next.b >= cue.oldEnd && next.b - cue.oldEnd <= 3) {
      const progress = (time - cue.end) / (next.a - cue.end);
      return { time: cue.oldEnd + (next.b - cue.oldEnd) * progress + offset, mode: '句间估算' + shifted };
    }
    return { time: time + offset, mode: offset ? '手动偏移' : '同秒 · 未匹配字幕' };
  }

  function stamp(seconds) {
    const cs = Math.round(seconds * 100);
    return [Math.floor(cs / 6000), Math.floor(cs / 100) % 60].map(n => String(n).padStart(2, '0')).join(':')
      + '.' + String(cs % 100).padStart(2, '0');
  }

  window.createCompare = function ({ video, post, toast, blocked, pause, resume, addNote }) {
    const slot = document.getElementById('compareSlot');
    slot.innerHTML = `
      <button type="button" class="icon-btn" id="compareHold" title="选择上一版视频，按住 B 对照">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4">
          <path d="M8 1v14M6 3H2v10h4M10 3h4v10h-4"/>
        </svg><span>上一版</span><kbd>B</kbd>
      </button>
      <button type="button" class="icon-btn" id="compareMenuButton" aria-label="对照设置" aria-expanded="false" title="对照设置">
        <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" stroke-width="1.4" fill="none"><path d="M2 4l4 4 4-4"/></svg>
      </button>
      <div id="compareMenu" class="hidden">
        <div class="ab-head"><strong>上一版对照</strong><button id="comparePick">选视频</button></div>
        <div id="compareName"></div>
        <div id="compareOptions" class="hidden">
          <div class="ab-track"><span>当前版</span><button id="compareCurrentSrt"></button></div>
          <div class="ab-track"><span>上一版</span><button id="comparePreviousSrt"></button></div>
          <div id="compareStatus"></div>
          <label class="ab-shift">上一版偏移（秒）<input id="compareShift" type="number" step="0.1" value="0"><button id="compareZero">归零</button></label>
          <div class="ab-footer"><button id="compareAdopt">添加「此处恢复上一版」意见</button><button id="compareClear">移除对照</button></div>
        </div>
        <small>按住 B 或「上一版」对照，松开回到原位。暂停时对比静帧。</small>
      </div>`;
    const layer = document.createElement('div');
    layer.className = 'ab-layer hidden';
    layer.innerHTML = '<video playsinline preload="auto"></video><audio preload="auto"></audio><span></span>';
    document.getElementById('videoFrameBox').append(layer);
    const reference = layer.querySelector('video'), audio = layer.querySelector('audio');
    const badge = layer.querySelector('span');
    const el = name => slot.querySelector('#compare' + name);
    const hold = el('Hold'), menu = el('Menu'), shift = el('Shift'), toggle = el('MenuButton');
    let active = null, alignment = [], holding = null, savedShift;
    let audioStatus = '', lastCheck = null;

    function menuOpen(open) {
      menu.classList.toggle('hidden', !open);
      toggle.setAttribute('aria-expanded', String(open));
      if (open) {
        const left = toggle.getBoundingClientRect().right - menu.offsetWidth;
        menu.style.left = Math.max(6, Math.min(innerWidth - menu.offsetWidth - 6, left)) + 'px';
        const checked = Boolean(lastCheck);
        el('Adopt').textContent = checked ? '添加恢复意见 · ' + stamp(lastCheck.current) : '添加「此处恢复上一版」意见';
        el('Adopt').disabled = !checked;
        el('Adopt').title = checked ? '记录在当前版 ' + stamp(lastCheck.current) : '请先按住 B 看过此处';
      }
    }
    function syncInfo(payload) {
      alignment = payload.pairs;
      for (const [key, name] of [['CurrentSrt', payload.currentSrt], ['PreviousSrt', payload.previousSrt]]) {
        el(key).textContent = name || '选择 SRT…';
        el(key).title = name || '手动选择字幕文件';
      }
      el('Status').textContent = alignment.length ? '已对齐 ' + alignment.length + ' 句 · 无匹配时按同秒或邻句估算'
        : '未匹配字幕，按同秒对照，可调整偏移';
      shift.value = '0';
      lastCheck = null;
    }
    function paint() {
      if (!holding) return;
      const tip = { pending: ' · 音轨准备中', error: ' · 音轨不可用', 'no-audio': ' · 无音轨', unavailable: ' · 原生音轨' };
      badge.textContent = '上一版  ' + stamp(reference.currentTime) + '  ·  ' + holding.mode + (tip[audioStatus] || '');
    }
    function stop(continuePlaying = true) {
      if (!holding) return;
      const { playing } = holding;
      holding = null;
      audio.pause();
      reference.pause();
      layer.classList.add('hidden');
      hold.classList.remove('ab-on');
      if (playing && continuePlaying) resume();
    }
    function clear() {
      stop(false);
      menuOpen(false);
      lastCheck = active = null;
      alignment = [];
      audioStatus = '';
      slot.classList.remove('ab-ready');
      hold.title = '选择上一版视频，按住 B 对照';
      el('Name').textContent = '选择同一条视频的上个版本。';
      el('Name').removeAttribute('title');
      el('Pick').textContent = '选视频';
      el('Options').classList.add('hidden');
      for (const media of [reference, audio]) {
        media.pause();
        media.removeAttribute('src');
        media.load();
      }
    }
    function reset() {
      if (active) post('compareClear', {});
      clear();
    }
    function syncAudio() {
      if (!holding || !holding.playing || audioStatus !== 'ready' || !audio.readyState ||
          reference.paused || reference.seeking || reference.readyState < 3 || reference.ended) return;
      if (Math.abs(audio.currentTime - reference.currentTime) > 0.09) audio.currentTime = reference.currentTime;
      if (audio.paused) {
        audio.play().catch(e => {
          if (e.name !== 'AbortError' && holding) { audioStatus = 'error'; paint(); }
        });
      }
    }
    function begin(source) {
      if (holding || blocked()) return;
      menuOpen(false);
      if (!active) { post('comparePick', {}); return; }
      if (reference.error) { toast('上一版无法解码，请更换视频'); return; }
      if (!reference.readyState || !video.readyState) { toast('画面还在加载，请稍后重试'); return; }
      const current = video.currentTime;
      const mapped = atTime(alignment, current, Number(shift.value) || 0);
      if (mapped.time < 0 || mapped.time >= reference.duration || !Number.isFinite(mapped.time)) {
        toast('超出上一版时长，请更换位置或微调偏移'); return;
      }
      const state = holding = { source, current, playing: !video.paused, ...mapped };
      lastCheck = null;
      pause();
      hold.classList.add('ab-on');
      const slider = document.getElementById('volumeSlider');
      reference.volume = audio.volume = slider ? Number(slider.value) : (video.muted ? 0 : video.volume);
      reference.playbackRate = audio.playbackRate = video.playbackRate;
      reference.currentTime = mapped.time;
      if (audioStatus === 'ready' && audio.readyState) audio.currentTime = mapped.time;
      // Keep the current frame on screen until the requested reference frame is ready.
      paint();
      if (state.playing) reference.play().catch(e => {
        if (holding === state && e.name !== 'AbortError') { stop(); toast('上一版无法播放'); }
      });
    }
    function handleMessage(message) {
      const p = message.payload;
      switch (message.type) {
        case 'compareError': toast(p.text); break;
        case 'compareSubtitles':
          if (!active) return;
          stop();
          syncInfo(p);
          menuOpen(true);
          break;
        case 'compareSource':
          clear();
          active = p;
          audioStatus = 'pending';
          syncInfo(p);
          if (savedShift) { shift.value = savedShift; savedShift = undefined; }
          slot.classList.add('ab-ready');
          el('Options').classList.remove('hidden');
          el('Pick').textContent = '换视频';
          el('Name').textContent = p.name;
          el('Name').title = p.file;
          hold.title = '按住 B 对照 ' + p.name + '，松开回原位';
          reference.muted = false;
          reference.src = p.src;
          toast((alignment.length ? '字幕已匹配 ' + alignment.length + ' 句' : '同秒对照，可在 ▾ 选择字幕') + ' · 按住 B 查看');
          break;
        case 'compareAudio':
          if (!active || p.id !== active.id) return;
          audioStatus = p.status;
          if (p.audioSrc) {
            reference.muted = true;
            audio.src = p.audioSrc;
          }
          paint();
          break;
      }
    }

    for (const event of ['seeked', 'loadeddata', 'playing', 'timeupdate']) {
      reference.addEventListener(event, () => {
        if (holding && !reference.seeking && reference.readyState >= 2) {
          layer.classList.remove('hidden');
          if (Math.abs(reference.currentTime - holding.time) < 0.5) lastCheck = holding;
        }
        paint(); syncAudio();
      });
    }
    for (const event of ['waiting', 'pause', 'ended', 'seeking']) reference.addEventListener(event, () => audio.pause());
    audio.addEventListener('canplay', syncAudio);
    audio.addEventListener('error', () => {
      if (active && audio.hasAttribute('src')) { reference.muted = false; audioStatus = 'error'; paint(); }
    });
    reference.addEventListener('error', () => {
      if (active && reference.hasAttribute('src')) { stop(); toast('上版无法解码，请改选 H.264 审片视频'); }
    });
    // Never apply a restore comment to a different spot than the one just checked.
    video.addEventListener('seeking', () => { lastCheck = null; stop(false); });
    video.addEventListener('play', () => stop(false));
    hold.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !active) return;
      e.preventDefault();
      hold.setPointerCapture(e.pointerId);
      begin('pointer');
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      hold.addEventListener(event, () => { if (holding?.source === 'pointer') stop(); });
    }
    hold.addEventListener('click', e => {
      if (!active) begin('button');
      else if (e.detail === 0) menuOpen(true);
    });
    toggle.addEventListener('click', () => menuOpen(menu.classList.contains('hidden')));
    document.addEventListener('pointerdown', e => {
      if (!slot.contains(e.target)) { menuOpen(false); stop(false); }
    }, true);
    window.addEventListener('resize', () => menuOpen(false));
    window.addEventListener('blur', () => { stop(false); menuOpen(false); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(false); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && (holding || !menu.classList.contains('hidden'))) {
        e.preventDefault(); e.stopImmediatePropagation(); stop(); menuOpen(false); return;
      }
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey ||
          e.target.closest?.('input,textarea,select,[contenteditable]')) return;
      if (e.code === 'KeyB' || e.key === 'b') {
        if (blocked()) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) begin('key');
      } else if (holding) {
        e.preventDefault(); e.stopImmediatePropagation();
      }
    }, true);
    window.addEventListener('keyup', e => {
      if ((e.code === 'KeyB' || e.key === 'b') && holding?.source === 'key') stop();
    }, true);
    el('Pick').onclick = () => { menuOpen(false); post('comparePick', {}); };
    el('Clear').onclick = reset;
    el('CurrentSrt').onclick = () => post('comparePickSubtitle', { side: 'current' });
    el('PreviousSrt').onclick = () => post('comparePickSubtitle', { side: 'previous' });
    shift.oninput = () => { lastCheck = null; el('Adopt').disabled = true; };
    el('Zero').onclick = () => { shift.value = '0'; shift.oninput(); };
    el('Adopt').onclick = () => {
      if (!lastCheck || !active) return;
      const { current, time, mode } = lastCheck;
      addNote('仅此处恢复上一版效果。参考「' + active.file + '」的 ' + stamp(time) + '（' + mode + '），请核对画面和台词，保留其他修改。', current);
      lastCheck = null;
      menuOpen(false);
    };
    clear();
    return { handleMessage, reset, restoreShift: value => { savedShift = value; }, isHolding: () => Boolean(holding) };
  };
})();
