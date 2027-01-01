(() => {
  const leaf = path => path.split(/[\\/]/).pop();
  const cleanName = item => item.name.replace(/\.[^.]+$/, '').replace(/^\d+[_ -]+/, '').replace(/_+/g, ' ');
  const labels = { pending: '待筛', keep: '保留', skip: '跳过', all: '全部' };

  window.createSoundBoard = ({ video, post, blocked, pause, resume, addNote, formatTime, english }) => {
    const standalone = !video;
    const trigger = document.getElementById('btnSounds');
    const panel = document.createElement('aside');
    panel.id = 'soundBoard';
    panel.className = 'sb hidden';
    panel.tabIndex = -1;
    panel.setAttribute('aria-label', '音效板');
    panel.innerHTML = `
      <header class="sb-head">
        <div class="sb-row"><strong>${standalone ? '筛选音效库' : '音效板'}</strong>
          <span id="sbCount"></span>
          <button id="sbDirs" title="管理目录和白名单" aria-expanded="false">管理</button>
          <button id="sbClose" title="返回评论 (Esc)" aria-label="关闭音效板">×</button>
        </div>
        <div class="sb-modes"><button id="sbChoose">配音效</button><button id="sbSort">快速筛选</button></div>
        <div class="sb-progress" aria-hidden="true"><div></div></div>
      </header>
      <section class="sb-library">
        <div class="sb-search">
          <input type="search" id="sbQuery" placeholder="搜名字、文件夹、用途  /" aria-label="搜索音效" autocomplete="off">
          <select id="sbRoot" aria-label="音效目录"></select>
        </div>
        <div id="sbTabs" class="sb-row"></div>
        <div id="sbList" aria-label="音效列表"></div>
      </section>
      <section class="sb-inspector">
        <div id="sbSelected">
          <div class="sb-row sb-now"><button id="sbPlay" title="试听或停止 (空格)" aria-label="试听"></button>
            <div class="sb-name"><strong id="sbName"></strong><div id="sbPath"></div></div>
            <button id="sbReveal" title="在文件夹中显示">定位</button>
          </div>
          <div class="sb-row sb-scrub">
            <span id="sbClock">0.00</span>
            <input id="sbSeek" type="range" min="0" max="1000" value="0" aria-label="试听进度">
            <span id="sbDuration">–</span>
          </div>
          <div class="sb-row sb-volume">
            <label for="sbVolume">试听音量</label><input id="sbVolume" type="range" min="0" max="100" value="55">
            <span id="sbLevel">55%</span>
            <button id="sbMix">配画面试听</button>
          </div>
          <input id="sbNote" type="text" maxlength="100" placeholder="用途（可选），如「只用于小光出场」" aria-label="音效用途">
        </div>
        <div class="sb-row sb-vote"><button id="sbSkip">← 跳过</button><button id="sbKeep">保留 →</button>
          <button id="sbUndo" title="撤销上一次筛选 (⌘ Z)">撤销</button></div>
        <button id="sbAdd"></button>
        <div id="sbGuide"></div>
        <div id="sbStatus" role="status"></div>
      </section>
      <footer class="sb-row sb-footer">
        <label title="首次保留或跳过时自动开启。关闭后复制审片意见不再附加规则。"><input type="checkbox" id="sbActive"> AI 仅用保留项</label>
        <button id="sbCopy" title="复制一条可直接贴给剪辑 AI 的使用规则">复制规则</button>
        <button id="sbShow">看名单</button>
      </footer>
      <section id="sbSettings" class="hidden">
        <div class="sb-row"><strong>音效目录</strong><button id="sbDone">完成</button></div>
        <div id="sbRoots"></div>
        <div class="sb-row"><button id="sbImport">添加目录</button><button id="sbReload">重新扫描</button><button id="sbDefaults">恢复默认</button></div>
        <p>移除目录和跳过音效都不会删除原文件。筛选记录在这台电脑的 VS Code 中共享。</p>
        <p>第一次保留或跳过后，复制审片意见会附上名单规则。未保留的声音只能由你逐条指定。可以随时关闭。</p>
      </section>`;
    (standalone ? document.body : document.querySelector('.workspace')).append(panel);
    const el = id => panel.querySelector('#sb' + id);
    const list = el('List'), query = el('Query'), note = el('Note'), root = el('Root');
    const player = new Audio();
    player.preload = 'metadata';
    player.volume = 0.55;
    let items = [], selected, visible = [], listPath = '', active = false, loaded = false;
    let quick = standalone, filter = quick ? 'pending' : 'all', anchor = 0, statusTimer;
    let mixing = false, previewId = 0, request = 0, oldLoop = false;
    const undo = [], rows = new Map(), tabs = new Map(), pending = new Map();
    const isOpen = () => !panel.classList.contains('hidden');
    const settingsOpen = () => !el('Settings').classList.contains('hidden');
    const mark = (node, on) => node.classList.toggle('on', on);
    const notice = (msg, error = false) => {
      clearTimeout(statusTimer);
      el('Status').textContent = msg;
      el('Status').classList.toggle('error', error);
      if (!error) statusTimer = setTimeout(() => el('Status').textContent = '', 2300);
    };
    function rule(en, force = false) {
      if ((!active && !force) || !listPath) return '';
      return en
        ? 'For SFX you choose, use only the files and purposes in `' + listPath + '`. If unavailable or unsuitable, add nothing. Use explicitly requested files only where specified. Keep existing audio elsewhere.'
        : '自行选音效时只用 `' + listPath + '` 中的保留项，并遵守标注的用途。读不到名单或没有合适的就不加。单独指定的音效仅用于指定位置。其余原声和配乐保持不变。';
    }
    function settings(on) {
      el('Settings').classList.toggle('hidden', !on);
      el('Dirs').setAttribute('aria-expanded', String(on));
      if (on) stop();
    }
    function syncStats() {
      const counts = {all: 0, keep: 0, pending: 0, skip: 0};
      for (const item of items) {
        if (root.value && item.root !== root.value) continue;
        counts.all++; counts[item.status]++;
      }
      el('Count').textContent = loaded ? `已筛 ${counts.all - counts.pending} / ${counts.all}` : '读取中…';
      panel.querySelector('.sb-progress div').style.width = (counts.all ? (1 - counts.pending / counts.all) * 100 : 0) + '%';
      for (const [key, tab] of tabs) {
        tab.textContent = labels[key] + ' ' + counts[key];
        mark(tab, filter === key);
      }
      el('Active').checked = active;
      el('Undo').disabled = !undo.length;
      for (const id of ['Copy', 'Show','Active']) el(id).disabled = !listPath;
      if (trigger) trigger.title = active ? '音效板 (S) · 已开启 AI 白名单' : '音效板 (S)';
    }
    function highlight(row, item) {
      row.dataset.status = item.status;
      row.lastChild.textContent = item.status === 'pending' ? '' : labels[item.status];
      row.title = item.path + (item.note ? '\n' + item.note : '');
      row.setAttribute('aria-pressed', String(item === selected));
    }
    function syncSelection() {
      const disabled = !selected;
      for (const id of ['Keep','Skip','Add','Mix']) el(id).disabled = disabled;
      el('Selected').classList.toggle('hidden', disabled);
      mark(el('Keep'), selected?.status === 'keep');
      mark(el('Skip'), selected?.status === 'skip');
      if (!selected) return;
      el('Name').textContent = cleanName(selected);
      el('Name').title = selected.name;
      el('Path').textContent = [leaf(selected.root), selected.folder].filter(Boolean).join(' / ');
      el('Path').title = selected.path;
      if (document.activeElement !== note) note.value = selected.note;
      el('Add').textContent = standalone ? '复制文件路径' : '添加到 ' + formatTime(anchor) + '  ↵';
      if (rows.has(selected.path)) highlight(rows.get(selected.path), selected);
    }
    function draw(prefer = selected?.path, start = 0) {
      const words = query.value.toLowerCase().trim().split(/\s+/);
      visible = items.filter(item => (!root.value || root.value === item.root)
        && (filter === 'all' || item.status === filter)
        && words.every(w => (item.name + ' ' + item.folder + ' ' + item.note).toLowerCase().includes(w)));
      const fragment = document.createDocumentFragment();
      rows.clear();
      for (const item of visible) {
        const row = document.createElement('button');
        row.className = 'sb-item';
        row.innerHTML = '<span class="sb-triangle"></span><span class="sb-item-title"></span><small></small>';
        row.children[1].textContent = cleanName(item);
        row.onclick = () => { select(item); listen(false); };
        highlight(row, item);
        rows.set(item.path, row);
        fragment.append(row);
      }
      if (!visible.length) {
        const empty = document.createElement('div');
        empty.className = 'sb-empty';
        empty.textContent = !loaded ? '正在读取…' : !items.length ? '在「管理」中添加音效目录' :
          query.value ? '没找到匹配项' : filter === 'pending' ? '这一组筛完了，切到「保留」复听。' : '这里还没有音效';
        fragment.append(empty);
      }
      list.replaceChildren(fragment);
      syncStats();
      select(visible.find(i => i.path === prefer) ?? visible[Math.min(start, visible.length - 1)]);
    }
    function stop() {
      request++;
      player.pause();
      if (player.readyState) player.currentTime = 0;
      cancelAnimationFrame(previewId);
      if (mixing) {
        mixing = false;
        pause();
        video.loop = oldLoop;
        if (video.readyState) video.currentTime = anchor;
      }
      mark(el('Mix'), false);
      el('Mix').textContent = '配画面试听';
      progress();
    }
    function select(item) {
      if (selected?.path && selected.path === item?.path && selected.src === item.src) {
        selected = item;
      } else if (selected !== item) {
        stop();
        if (selected) rows.get(selected.path)?.setAttribute('aria-pressed', 'false');
        selected = item;
        if (selected) player.src = selected.src;
        else player.removeAttribute('src');
        progress();
      }
      syncSelection();
      rows.get(item?.path)?.scrollIntoView({ block: 'nearest' });
    }
    function progress() {
      const t = player.currentTime || 0, len = player.duration;
      el('Seek').value = len ? String(t / len * 1000) : '0';
      el('Duration').textContent = Number.isFinite(len) ? len.toFixed(2) + 's' : '–';
      el('Clock').textContent = t.toFixed(2);
      el('Play').classList.toggle('playing', !player.paused);
      el('Play').setAttribute('aria-label', player.paused ? '试听' : '停止');
    }
    for (const name of ['loadedmetadata','timeupdate','play','pause','ended']) player.addEventListener(name, progress);
    function playSound() {
      const seq = request;
      player.play().catch(err => {
        if (seq === request && err.name !== 'AbortError') { stop(); notice('无法播放，请检查文件或换一条', true); }
      });
    }
    function listen(withPicture) {
      if (!selected) return;
      const repeat = !player.paused && !withPicture && !mixing;
      stop();
      if (repeat) return;
      if (!withPicture) { if (video && !video.paused) pause(); playSound(); return; }
      if (!video?.readyState) return notice('请等待视频加载', true);
      mixing = true;
      oldLoop = video.loop;
      video.loop = false;
      mark(el('Mix'), true);
      el('Mix').textContent = '停止并返回';
      video.currentTime = Math.max(0, anchor - 0.8 * video.playbackRate);
      const seq = request;
      const begin = performance.now();
      let started = false;
      const tick = () => {
        if (!mixing || seq !== request) return;
        if (!video.seeking && video.currentTime >= anchor - 0.012 && !started) {
          started = true;
          playSound();
        }
        const end = anchor + Math.min(8, Math.max(1.6, (player.duration || 2) + 0.45)) * video.playbackRate;
        if (video.ended || video.currentTime >= end || performance.now() - begin > 12000) return stop();
        previewId = requestAnimationFrame(tick);
      };
      resume();
      previewId = requestAnimationFrame(tick);
    }
    function chooseMode(sort) {
      stop();
      quick = sort;
      mark(el('Choose'), !quick);
      mark(el('Sort'), quick);
      el('Add').classList.toggle('hidden', quick && !standalone);
      el('Guide').textContent = quick ? '空格试听 · ← 跳过 · → 保留并试听下一条 · ⌘Z 撤销'
        : '↑ ↓ 选听 · 空格试听 · 回车添加 · Esc 返回';
      filter = quick ? 'pending' : items.some(i => i.status === 'keep') ? 'keep' : 'all';
      draw();
      panel.focus();
    }
    function open() {
      if (!standalone && blocked()) return;
      if (!standalone) {
        pause();
        anchor = video.currentTime || 0;
        document.getElementById('app').classList.add('with-sounds');
        trigger.setAttribute('aria-expanded', 'true');
      }
      panel.classList.remove('hidden');
      chooseMode(quick);
      if (!standalone) post('soundsLoad');
    }
    function close() {
      if (!isOpen() || standalone) return;
      stop();
      settings(false);
      panel.classList.add('hidden');
      trigger.setAttribute('aria-expanded', 'false');
      document.getElementById('app').classList.remove('with-sounds');
      trigger.focus();
    }
    function move(dir) {
      if (!visible.length) return;
      const next = Math.max(0, Math.min(visible.length - 1, visible.indexOf(selected) + dir));
      select(visible[next]);
      stop(); listen(false);
    }
    function update(item, status, text) {
      item.status = status;
      item.note = text.trim();
      const entry = {path:item.path, status, note:item.note};
      pending.set(item.path, entry);
      post('soundsSet', entry);
    }
    function vote(status) {
      if (!selected) return;
      const index = visible.indexOf(selected);
      const next = visible[index + 1];
      undo.push({ path: selected.path, status: selected.status, note: selected.note });
      if (undo.length > 300) undo.shift();
      update(selected, status, note.value);
      stop();
      const nextPath = quick ? next?.path : selected.path;
      draw(nextPath, index);
      notice(status === 'keep' ? '已保留' : '已跳过，原文件保留');
      panel.focus();
      if (quick && selected && (next || filter === 'pending')) listen(false);
    }
    function undoVote() {
      const entry = undo.pop();
      if (!entry) return;
      const item = items.find(i => i.path === entry.path);
      if (!item) { syncStats(); return; }
      stop();
      update(item, entry.status, entry.note);
      if (filter !== 'all' && filter !== entry.status) filter = entry.status;
      root.value = ''; query.value = '';
      draw(entry.path);
      notice('已撤销上一次筛选');
      panel.focus();
    }
    function apply() {
      if (!selected) return;
      const path = selected.path;
      if (standalone) {
        post('copyText', {text:path}); notice('已复制文件路径'); return;
      }
      close();
      const txt = english() ? 'Use this sound effect here only' : '仅在这里使用这个音效';
      addNote(txt + ' `' + path + '`', anchor, '音效');
    }
    function changeFilter(key) {
      stop();
      filter = key;
      draw();
      panel.focus();
    }
    for (const key of ['all','pending','keep','skip']) {
      const tab = document.createElement('button');
      tabs.set(key, tab); tab.onclick = () => changeFilter(key);
      el('Tabs').append(tab);
    }
    if (trigger) {
      trigger.classList.remove('hidden');
      trigger.onclick = () => isOpen() ? close() : open();
    }
    el('Choose').onclick = () => chooseMode(false);
    el('Sort').onclick = () => chooseMode(true);
    el('Close').onclick = close;
    el('Dirs').onclick = () => settings(!settingsOpen());
    el('Done').onclick = () => settings(false);
    el('Import').onclick = () => post('soundsAddRoot');
    el('Defaults').onclick = () => post('soundsResetRoots');
    el('Reload').onclick = () => { post('soundsLoad'); settings(false); };
    el('Show').onclick = () => post('soundsShowList');
    el('Copy').onclick = () => {
      post('copyText', {text:rule(english(), true)});
      notice('已复制，贴给剪辑 AI 即可');
    };
    el('Active').onchange = () => post('soundsActive', {active:el('Active').checked});
    el('Play').onclick = () => listen(false);
    el('Mix').onclick = () => mixing ? stop() : listen(true);
    el('Reveal').onclick = () => selected && post('soundsReveal', {path:selected.path});
    el('Keep').onclick = () => vote('keep');
    el('Skip').onclick = () => vote('skip');
    el('Undo').onclick = undoVote;
    el('Add').onclick = apply;
    el('Volume').oninput = e => {
      player.volume = e.target.value / 100;
      el('Level').textContent = e.target.value + '%';
    };
    el('Seek').oninput = e => {
      if (mixing) stop();
      if (Number.isFinite(player.duration)) player.currentTime = player.duration * Number(e.target.value) / 1000;
    };
    note.onchange = () => {
      if (selected && selected.note !== note.value.trim()) update(selected, selected.status, note.value);
    };
    query.oninput = () => { stop(); draw(); };
    root.onchange = () => { stop(); draw(); panel.focus(); };
    document.addEventListener('keydown', e => {
      if (e.defaultPrevented || e.isComposing || blocked()) return;
      const typing = e.target.matches('input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable=true]');
      const key = e.key.toLowerCase(), cmd = e.metaKey || e.ctrlKey;
      if (!isOpen()) {
        if (!typing && key === 's' && !cmd && !e.altKey && !e.repeat) { e.preventDefault(); open(); }
        return;
      }
      if (key === 'escape') {
        e.preventDefault();
        if (settingsOpen()) settings(false);
        else if (typing && e.target !== query) panel.focus();
        else if (standalone) stop();
        else close();
        return;
      }
      if (settingsOpen() || e.altKey) return;
      if (e.target.type === 'range' && key.startsWith('arrow')) return;
      if (typing && e.target !== query) {
        if (key === 'enter' && e.target === note) { e.preventDefault(); panel.focus(); }
        return;
      }
      if (cmd && key === 'z' && !typing) { e.preventDefault(); if (!e.repeat) undoVote(); return; }
      if (cmd) return;
      let action;
      if (key === 'arrowdown' || key === 'arrowup') action = () => move(key === 'arrowdown' ? 1 : -1);
      else if (key === 'enter') action = quick ? () => {panel.focus(); listen(false);} : apply;
      else if (typing) return;
      else if (key === 'arrowleft' || key === 'arrowright') action = () => vote(key === 'arrowleft' ? 'skip' : 'keep');
      else if (key === ' ') action = () => listen(false);
      else if (key === '/') action = () => query.focus();
      else if (key === 's' && !standalone) action = close;
      if (action) { e.preventDefault(); if (!e.repeat) action(); }
    });
    window.addEventListener('blur', () => { if (isOpen()) stop(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
    if (video) {
      // A fresh manual seek in pairing mode defines a new attachment point.
      video.addEventListener('seeked', () => {
        if (isOpen() && !mixing && video.paused) { anchor = video.currentTime; syncSelection(); }
      });
      video.addEventListener('pause', () => {
        if (isOpen() && !mixing) { anchor = video.currentTime; syncSelection(); }
      });
    }

    function handleMessage({type, payload:p}) {
      if (type === 'soundsError') {
        if (pending.size) { pending.clear(); post('soundsLoad'); }
        notice(p.message, true);
      } else if (type === 'soundsChanged') {
        active = p.active;
        const item = items.find(i => i.path === p.path), expected = pending.get(p.path);
        if (expected && (expected.note !== p.note || expected.status !== p.status)) return;
        pending.delete(p.path);
        if (!item) { syncStats(); return; }
        const changed = item.status !== p.status || item.note !== p.note;
        Object.assign(item, {status:p.status, note:p.note});
        if (changed && isOpen()) draw(); else syncStats();
      } else if (type === 'soundsLibrary') {
        loaded = true; active = p.active; listPath = p.listPath;
        items = p.items.map(item => Object.assign(item, pending.get(item.path)));
        const prev = root.value;
        root.replaceChildren(new Option('所有目录', ''));
        el('Roots').replaceChildren();
        for (const folder of p.roots) {
          root.append(new Option(leaf(folder),folder));
          const row = document.createElement('div'), label = document.createElement('span'), remove = document.createElement('button');
          label.textContent = folder; remove.textContent = '移除';
          remove.onclick = () => post('soundsRemoveRoot', {root:folder});
          row.append(label, remove); el('Roots').append(row);
        }
        if (p.roots.includes(prev)) root.value = prev;
        if (isOpen()) draw(); else syncStats();
      }
    }
    if (standalone) open();
    const snapshot = () => isOpen() ? {quick, filter, query:query.value, path:selected?.path, undo} : null;
    const restore = saved => {
      quick = saved.quick;
      query.value = saved.query;
      undo.push(...saved.undo);
      open();
      filter = saved.filter;
      draw(saved.path);
    };
    return {isOpen, close, handleMessage, rule, snapshot, restore};
  };
  if (document.body.classList.contains('sound-workspace')) {
    const vscode = acquireVsCodeApi();
    const board = window.createSoundBoard({
      post: (type, payload) => vscode.postMessage({type, payload}),
      blocked: () => false, english: () => false,
    });
    window.addEventListener('message', event => {
      if (event.data.type === 'prepareMedia') vscode.postMessage({type:'mediaPrepared'});
      else board.handleMessage(event.data);
    });
    vscode.postMessage({type:'soundsLoad'});
  }
})();
