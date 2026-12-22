(() => {
  'use strict';

  const STORAGE_MASHUPS_KEY = 'beydmusic_mashups_v1';
  const CHUNK_FRAMES = 375;

  const mashupToggleBtn = document.getElementById('mashupToggleBtn');
  const metaHeader = document.getElementById('metaHeader');
  const metaFields = document.getElementById('metaFields');
  const mashupHeader = document.getElementById('mashupHeader');
  const mashupPanel = document.getElementById('mashupPanel');

  const mashupPickerBtn = document.getElementById('mashupPickerBtn');
  const mashupPickerLabel = document.getElementById('mashupPickerLabel');
  const mashupPickerMenu = document.getElementById('mashupPickerMenu');
  const mashupPickerList = document.getElementById('mashupPickerList');
  const mashupNewBtn = document.getElementById('mashupNewBtn');
  const mashupPlayAllBtn = document.getElementById('mashupPlayAllBtn');

  const mashupNameInput = document.getElementById('mashupNameInput');
  const mashupTotalDur = document.getElementById('mashupTotalDur');
  const mashupDelBtn = document.getElementById('mashupDelBtn');
  const mashupSegmentsEl = document.getElementById('mashupSegments');

  const bridge = () => window.BeydPlayerBridge;

  let isOpen = false;
  let pickerOpen = false;
  let mashups = loadMashups();
  let activeId = mashups.length > 0 ? mashups[0].id : null;

  // 播放状态
  let sessionId = 0;
  let activeSegToken = 0;
  let playing = false;
  let playMode = 'none'; // 'none' | 'single' | 'all'
  let playingSegId = null;
  let activeSources = [];
  let segGainNode = null;
  let schedulerTimer = null;
  let progressTimer = null;
  let totalPlanDur = 0;
  let planElapsedBeforeSeg = 0;
  let segStartCtxTime = 0;
  let currentQueue = [];
  let currentQueueIdx = 0;

  function genId() {
    return 'm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function loadMashups() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_MASHUPS_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw
        .filter(m => m && typeof m === 'object' && m.id)
        .map(m => ({
          id: String(m.id),
          name: typeof m.name === 'string' && m.name.trim() ? m.name : '未命名拼好歌',
          segments: Array.isArray(m.segments)
            ? m.segments
                .filter(s => s && typeof s === 'object' && Number.isFinite(Number(s.wemId)))
                .map(s => ({
                  id: s.id ? String(s.id) : genId(),
                  wemId: Number(s.wemId),
                  startSec: Math.max(0, Number(s.startSec) || 0),
                  endSec: Math.max(0, Number(s.endSec) || 0),
                  volume: Number.isFinite(Number(s.volume)) ? Number(s.volume) : 100,
                  speed: Number.isFinite(Number(s.speed)) ? Number(s.speed) : 1.0
                }))
            : []
        }));
    } catch (_) {
      return [];
    }
  }

  function saveMashups() {
    try {
      localStorage.setItem(STORAGE_MASHUPS_KEY, JSON.stringify(mashups));
    } catch (_) {}
  }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function fmtInputTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60);
    const r = sec - m * 60;
    const rStr = Math.abs(r - Math.round(r)) < 0.05
      ? String(Math.round(r)).padStart(2, '0')
      : r.toFixed(1).padStart(4, '0');
    return `${String(m).padStart(2, '0')}:${rStr}`;
  }

  function parseTimeInput(str, fallback, maxDur) {
    const s = String(str ?? '').trim();
    let val = NaN;
    if (s.includes(':')) {
      const parts = s.split(':').map(Number);
      if (parts.length === 2 && parts.every(Number.isFinite)) {
        val = parts[0] * 60 + parts[1];
      }
    } else if (s !== '') {
      val = Number(s);
    }
    if (!Number.isFinite(val)) val = fallback;
    if (val < 0) val = 0;
    if (Number.isFinite(maxDur) && maxDur > 0 && val > maxDur) val = maxDur;
    return Math.round(val * 100) / 100;
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function getActiveMashup() {
    return mashups.find(m => m.id === activeId) || null;
  }

  function getTrackMaxDur(wemId) {
    const b = bridge();
    const t = b ? b.getTrackByWemId(wemId) : null;
    if (!t) return 0;
    return (t.stream ? t.stream.duration : t.duration) || 0;
  }

  function getSegPlayDur(seg) {
    const maxDur = getTrackMaxDur(seg.wemId);
    const start = Math.max(0, Math.min(maxDur || 99999, Number(seg.startSec) || 0));
    const end = Math.max(start, Math.min(maxDur || 99999, Number(seg.endSec) || maxDur));
    const speed = Math.max(0.5, Math.min(2.0, Number(seg.speed) || 1));
    return Math.max(0, (end - start) / speed);
  }

  function getMashupTotalDur(m) {
    if (!m || !Array.isArray(m.segments)) return 0;
    return m.segments.reduce((acc, s) => acc + getSegPlayDur(s), 0);
  }

  function setPickerOpen(open) {
    pickerOpen = Boolean(open);
    mashupPickerMenu.hidden = !pickerOpen;
    mashupPickerBtn.setAttribute('aria-expanded', String(pickerOpen));
  }

  function stopMashupPlay(resetPlayerUi = true) {
    sessionId++;
    activeSegToken++;
    if (schedulerTimer) { clearTimeout(schedulerTimer); schedulerTimer = null; }
    if (progressTimer) { clearInterval(progressTimer); progressTimer = null; }
    for (const src of activeSources) {
      try { src.stop(); } catch (_) {}
      try { src.disconnect(); } catch (_) {}
    }
    activeSources = [];
    if (segGainNode) {
      try { segGainNode.disconnect(); } catch (_) {}
      segGainNode = null;
    }

    const wasPlaying = playing;
    playing = false;
    playMode = 'none';
    playingSegId = null;

    const b = bridge();
    if (b) {
      b.setPlayerLocked(false);
      if (resetPlayerUi && wasPlaying) {
        b.setPlayerDisplay({ stateText: '已停止', playing: false, curSec: 0, durSec: totalPlanDur });
      }
    }
    updatePlayingHighlights();
    updateHeaderState();
  }

  function updateHeaderState() {
    const m = getActiveMashup();
    mashupPickerLabel.textContent = m ? m.name : '选择或新建拼好歌';
    const hasSegs = Boolean(m && m.segments.length > 0);
    mashupPlayAllBtn.disabled = !hasSegs;
    const playingAll = playing && playMode === 'all';
    mashupPlayAllBtn.textContent = playingAll ? '⏹' : '▶';
    mashupPlayAllBtn.title = playingAll ? '停止拼好歌' : '播放拼好歌';
    mashupNameInput.disabled = !m;
    mashupDelBtn.disabled = !m;
    mashupTotalDur.textContent = m ? fmtTime(getMashupTotalDur(m)) : '00:00';
  }

  function updatePlayingHighlights() {
    const cards = mashupSegmentsEl.querySelectorAll('.seg-card');
    cards.forEach(card => {
      const hit = playing && card.dataset.segId === playingSegId;
      card.classList.toggle('is-playing', hit);
      const btn = card.querySelector('.seg-play-btn');
      if (btn) {
        btn.textContent = hit ? '⏹' : '▶';
        btn.title = hit ? '停止' : '试听该片段';
      }
    });
  }

  async function startSegmentPlayback(seg, session, onFinished) {
    const b = bridge();
    if (!b) return;
    const t = b.getTrackByWemId(seg.wemId);
    if (!t || !t.stream) {
      b.showToast('请先在顶部「选择原神目录」关联本地音频');
      stopMashupPlay(true);
      return;
    }

    // 取消上一个片段的定时器，避免跨片段并发串流导致读错偏移产生电流声
    if (schedulerTimer) { clearTimeout(schedulerTimer); schedulerTimer = null; }
    const mySegToken = ++activeSegToken;

    const s = t.stream;
    const ctx = b.ensureAudioCtx();
    if (ctx.state === 'suspended') await ctx.resume();
    if (!playing || session !== sessionId || mySegToken !== activeSegToken) return;

    const localRate = Math.max(0.5, Math.min(2.0, Number(seg.speed) || 1));
    const localVol = Math.max(0, Math.min(1.5, (Number(seg.volume) ?? 100) / 100));
    const localStartSec = Math.max(0, Math.min(s.duration, Number(seg.startSec) || 0));
    const localEndSec = Math.max(localStartSec + 0.05, Math.min(s.duration, Number(seg.endSec) || s.duration));

    const frameRate = s.sampleRate / s.samplesPerFrame;
    let localFrameIdx = Math.min(s.totalFrames, Math.floor(localStartSec * frameRate));
    const localEndFrameIdx = Math.min(s.totalFrames, Math.ceil(localEndSec * frameRate));
    if (localEndFrameIdx <= localFrameIdx) {
      onFinished();
      return;
    }

    if (segGainNode) {
      try { segGainNode.disconnect(); } catch (_) {}
    }
    const localGain = ctx.createGain();
    localGain.gain.value = localVol;
    localGain.connect(ctx.destination);
    segGainNode = localGain;

    const localSources = [];
    let localScheduledEnd = ctx.currentTime;
    let finished = false;

    playingSegId = seg.id;
    segStartCtxTime = ctx.currentTime;
    updatePlayingHighlights();

    async function scheduleMore() {
      if (!playing || session !== sessionId || mySegToken !== activeSegToken || finished) return;
      if (localScheduledEnd - ctx.currentTime < 1.5 && localFrameIdx < localEndFrameIdx) {
        const framesToRead = Math.min(CHUNK_FRAMES, localEndFrameIdx - localFrameIdx);
        const startByte = s.dataOff + localFrameIdx * s.blockAlign;
        const rawBuf = await s.file.slice(startByte, startByte + framesToRead * s.blockAlign).arrayBuffer();
        if (!playing || session !== sessionId || mySegToken !== activeSegToken || finished) return;

        const bytes = new Uint8Array(rawBuf);
        const totalSamples = framesToRead * s.samplesPerFrame;
        const audioBuf = ctx.createBuffer(s.channels, totalSamples, s.sampleRate);
        const tmp = new Float32Array(s.samplesPerFrame);
        for (let ch = 0; ch < s.channels; ch++) {
          const chData = audioBuf.getChannelData(ch);
          for (let f = 0; f < framesToRead; f++) {
            b.decodeChannelFrame(bytes, f * s.blockAlign + ch * s.frameSize, s.frameSize, s.samplesPerFrame, tmp);
            chData.set(tmp, f * s.samplesPerFrame);
          }
        }

        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.playbackRate.value = localRate;
        src.connect(localGain);
        const startAt = Math.max(localScheduledEnd, ctx.currentTime + 0.02);
        src.start(startAt);
        activeSources.push(src);
        localSources.push(src);
        src.onended = () => {
          const gIdx = activeSources.indexOf(src);
          if (gIdx >= 0) activeSources.splice(gIdx, 1);
          const lIdx = localSources.indexOf(src);
          if (lIdx >= 0) localSources.splice(lIdx, 1);
          if (
            !finished &&
            playing &&
            session === sessionId &&
            mySegToken === activeSegToken &&
            localFrameIdx >= localEndFrameIdx &&
            localSources.length === 0
          ) {
            finished = true;
            if (schedulerTimer) { clearTimeout(schedulerTimer); schedulerTimer = null; }
            onFinished();
          }
        };
        localScheduledEnd = startAt + (audioBuf.duration / localRate);
        localFrameIdx += framesToRead;
      }
      if (playing && session === sessionId && mySegToken === activeSegToken && !finished && localFrameIdx < localEndFrameIdx) {
        schedulerTimer = setTimeout(scheduleMore, 100);
      }
    }

    scheduleMore();
  }

  function startProgressLoop(ctx) {
    const b = bridge();
    if (progressTimer) clearInterval(progressTimer);
    progressTimer = setInterval(() => {
      if (!playing || !b) return;
      const segElapsed = Math.max(0, ctx.currentTime - segStartCtxTime);
      const curTotal = Math.min(totalPlanDur, planElapsedBeforeSeg + segElapsed);
      b.setPlayerDisplay({ curSec: curTotal, durSec: totalPlanDur });
    }, 120);
  }

  function playSingleSegment(seg) {
    const b = bridge();
    if (!b || !b.isDirLoaded()) {
      b && b.showToast('请先在顶部「选择原神目录」关联本地音频');
      return;
    }
    if (playing && playMode === 'single' && playingSegId === seg.id) {
      stopMashupPlay(true);
      return;
    }
    b.stopMainPlayback();
    stopMashupPlay(false);

    // 单片段试听使用当前播放模块的音量与倍速并同步回记录
    seg.volume = b.getVolumePct();
    seg.speed = b.getPlaybackRate();
    saveMashups();

    const session = sessionId;
    playing = true;
    playMode = 'single';
    totalPlanDur = getSegPlayDur(seg);
    planElapsedBeforeSeg = 0;

    const t = b.getTrackByWemId(seg.wemId);
    b.setPlayerLocked(false);
    b.setPlayerDisplay({
      title: t ? t.name : String(seg.wemId),
      stateText: '片段试听',
      playing: true,
      curSec: 0,
      durSec: totalPlanDur,
      themeColor: '#d9b56c'
    });
    updateHeaderState();
    startProgressLoop(b.ensureAudioCtx());

    startSegmentPlayback(seg, session, () => {
      stopMashupPlay(true);
    });
  }

  function playFullMashup() {
    const b = bridge();
    const m = getActiveMashup();
    if (!b || !m || m.segments.length === 0) return;
    if (!b.isDirLoaded()) {
      b.showToast('请先在顶部「选择原神目录」关联本地音频');
      return;
    }
    if (playing && playMode === 'all') {
      stopMashupPlay(true);
      return;
    }
    b.stopMainPlayback();
    stopMashupPlay(false);

    const session = sessionId;
    playing = true;
    playMode = 'all';
    currentQueue = m.segments.slice();
    currentQueueIdx = 0;
    totalPlanDur = getMashupTotalDur(m);
    planElapsedBeforeSeg = 0;

    // 播放整首拼好歌时，禁止调整播放模块的音量和倍速
    b.setPlayerLocked(true);
    b.setPlayerDisplay({
      title: m.name,
      stateText: '拼好歌播放中',
      playing: true,
      curSec: 0,
      durSec: totalPlanDur,
      themeColor: '#d9b56c'
    });
    updateHeaderState();
    startProgressLoop(b.ensureAudioCtx());

    function playNext() {
      if (!playing || session !== sessionId) return;
      if (currentQueueIdx >= currentQueue.length) {
        stopMashupPlay(true);
        b.showToast(`试听完成：${m.name}`);
        return;
      }
      const seg = currentQueue[currentQueueIdx];
      const t = b.getTrackByWemId(seg.wemId);
      b.setPlayerDisplay({
        title: `${m.name} · ${t ? t.name : seg.wemId}`,
        stateText: `片段 ${currentQueueIdx + 1}/${currentQueue.length}`,
        playing: true
      });
      startSegmentPlayback(seg, session, () => {
        planElapsedBeforeSeg += getSegPlayDur(seg);
        currentQueueIdx++;
        playNext();
      });
    }

    playNext();
  }

  function renderPickerMenu() {
    mashupPickerList.innerHTML = '';
    if (mashups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.style.padding = '16px 10px';
      empty.textContent = '暂无拼好歌，点下方新建';
      mashupPickerList.appendChild(empty);
      return;
    }

    for (const m of mashups) {
      const item = document.createElement('div');
      item.className = 'mashup-picker-item' + (m.id === activeId ? ' is-active' : '');

      const main = document.createElement('div');
      main.className = 'mashup-picker-item-main';
      main.innerHTML = `
        <div class="mashup-picker-item-name">${escapeHtml(m.name)}</div>
        <div class="mashup-picker-item-sub">${m.segments.length} 个片段 · ${fmtTime(getMashupTotalDur(m))}</div>
      `;

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-mini is-danger';
      delBtn.title = '删除';
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteMashupById(m.id);
      });

      item.append(main, delBtn);
      item.addEventListener('click', () => {
        if (activeId !== m.id) {
          stopMashupPlay(true);
          activeId = m.id;
        }
        setPickerOpen(false);
        renderAll();
      });
      mashupPickerList.appendChild(item);
    }
  }

  function deleteMashupById(id) {
    const m = mashups.find(x => x.id === id);
    if (!m) return;
    if (!confirm(`确定删除拼好歌「${m.name}」吗？`)) return;
    if (id === activeId) stopMashupPlay(true);
    mashups = mashups.filter(x => x.id !== id);
    if (activeId === id) {
      activeId = mashups.length > 0 ? mashups[0].id : null;
    }
    saveMashups();
    renderAll();
  }

  function createMashup(defaultName) {
    const name = defaultName || `拼好歌 ${mashups.length + 1}`;
    const item = { id: genId(), name, segments: [] };
    mashups.push(item);
    activeId = item.id;
    saveMashups();
    return item;
  }

  function renderEditor() {
    const b = bridge();
    const m = getActiveMashup();
    mashupSegmentsEl.innerHTML = '';

    if (!m) {
      mashupNameInput.value = '';
      updateHeaderState();
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = '点上方下拉框「+ 新建拼好歌」，或直接点左侧歌曲的 + 按钮开始编排。';
      mashupSegmentsEl.appendChild(empty);
      return;
    }

    mashupNameInput.value = m.name;
    updateHeaderState();

    if (m.segments.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = '当前还没有原曲片段，点击左侧任意歌曲前的 + 按钮即可添加。';
      mashupSegmentsEl.appendChild(empty);
      return;
    }

    m.segments.forEach((seg, idx) => {
      const t = b ? b.getTrackByWemId(seg.wemId) : null;
      const maxDur = getTrackMaxDur(seg.wemId);

      const card = document.createElement('div');
      card.className = 'seg-card' + (playing && playingSegId === seg.id ? ' is-playing' : '');
      card.dataset.segId = seg.id;

      // Top row: #idx, name, duration/vol/speed pill, play, up, down, delete
      const top = document.createElement('div');
      top.className = 'seg-top';

      const idxEl = document.createElement('span');
      idxEl.className = 'seg-index';
      idxEl.textContent = `#${idx + 1}`;

      const nameEl = document.createElement('span');
      nameEl.className = 'seg-name';
      nameEl.textContent = t ? t.name : String(seg.wemId);
      nameEl.title = nameEl.textContent;

      const metaPill = document.createElement('span');
      metaPill.className = 'seg-meta-pill';
      metaPill.textContent = `${fmtTime(getSegPlayDur(seg))} · ${Math.round(seg.volume ?? 100)}% · ${Number(seg.speed ?? 1).toFixed(2)}×`;

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'btn-tri-play seg-play-btn';
      playBtn.textContent = (playing && playingSegId === seg.id) ? '⏹' : '▶';
      playBtn.title = (playing && playingSegId === seg.id) ? '停止' : '试听该片段';
      playBtn.addEventListener('click', () => playSingleSegment(seg));

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'btn-mini';
      upBtn.textContent = '↑';
      upBtn.title = '上移';
      upBtn.disabled = idx === 0;
      upBtn.addEventListener('click', () => {
        if (idx === 0) return;
        [m.segments[idx - 1], m.segments[idx]] = [m.segments[idx], m.segments[idx - 1]];
        saveMashups();
        renderEditor();
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'btn-mini';
      downBtn.textContent = '↓';
      downBtn.title = '下移';
      downBtn.disabled = idx === m.segments.length - 1;
      downBtn.addEventListener('click', () => {
        if (idx >= m.segments.length - 1) return;
        [m.segments[idx], m.segments[idx + 1]] = [m.segments[idx + 1], m.segments[idx]];
        saveMashups();
        renderEditor();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-mini is-danger';
      delBtn.textContent = '✕';
      delBtn.title = '删除片段';
      delBtn.addEventListener('click', () => {
        if (playingSegId === seg.id) stopMashupPlay(true);
        m.segments.splice(idx, 1);
        saveMashups();
        renderAll();
      });

      top.append(idxEl, nameEl, metaPill, playBtn, upBtn, downBtn, delBtn);

      // Range rows: start & end with both input and slider
      const rangeGrid = document.createElement('div');
      rangeGrid.className = 'seg-range-grid';

      const startInput = document.createElement('input');
      startInput.type = 'text';
      startInput.className = 'seg-time-input';
      startInput.value = fmtInputTime(seg.startSec);

      const startSlider = document.createElement('input');
      startSlider.type = 'range';
      startSlider.className = 'seg-slider';
      startSlider.min = '0';
      startSlider.max = String(Math.max(1, maxDur));
      startSlider.step = '0.1';
      startSlider.value = String(seg.startSec);

      const endInput = document.createElement('input');
      endInput.type = 'text';
      endInput.className = 'seg-time-input';
      endInput.value = fmtInputTime(seg.endSec);

      const endSlider = document.createElement('input');
      endSlider.type = 'range';
      endSlider.className = 'seg-slider';
      endSlider.min = '0';
      endSlider.max = String(Math.max(1, maxDur));
      endSlider.step = '0.1';
      endSlider.value = String(seg.endSec);

      const rawDurEl = document.createElement('span');
      rawDurEl.className = 'seg-raw-dur';
      rawDurEl.textContent = `/${fmtTime(maxDur)}`;

      function syncSegRange(newStart, newEnd) {
        const curMax = getTrackMaxDur(seg.wemId);
        let st = Math.max(0, Math.min(curMax || 99999, newStart));
        let ed = Math.max(0, Math.min(curMax || 99999, newEnd));
        if (ed <= st) {
          if (ed < curMax) ed = Math.min(curMax, st + 0.5);
          else st = Math.max(0, ed - 0.5);
        }
        seg.startSec = Math.round(st * 100) / 100;
        seg.endSec = Math.round(ed * 100) / 100;
        startInput.value = fmtInputTime(seg.startSec);
        endInput.value = fmtInputTime(seg.endSec);
        startSlider.value = String(seg.startSec);
        endSlider.value = String(seg.endSec);
        metaPill.textContent = `${fmtTime(getSegPlayDur(seg))} · ${Math.round(seg.volume ?? 100)}% · ${Number(seg.speed ?? 1).toFixed(2)}×`;
        saveMashups();
        updateHeaderState();
        renderPickerMenu();
      }

      startInput.addEventListener('change', () => {
        syncSegRange(parseTimeInput(startInput.value, seg.startSec, getTrackMaxDur(seg.wemId)), seg.endSec);
      });
      endInput.addEventListener('change', () => {
        syncSegRange(seg.startSec, parseTimeInput(endInput.value, seg.endSec, getTrackMaxDur(seg.wemId)));
      });
      startSlider.addEventListener('input', () => {
        syncSegRange(Number(startSlider.value), seg.endSec);
      });
      endSlider.addEventListener('input', () => {
        syncSegRange(seg.startSec, Number(endSlider.value));
      });

      const rStart = document.createElement('div');
      rStart.className = 'seg-range-row';
      const lStart = document.createElement('span');
      lStart.className = 'seg-range-label';
      lStart.textContent = '起';
      rStart.append(lStart, startInput, startSlider);

      const rEnd = document.createElement('div');
      rEnd.className = 'seg-range-row';
      const lEnd = document.createElement('span');
      lEnd.className = 'seg-range-label';
      lEnd.textContent = '止';
      rEnd.append(lEnd, endInput, endSlider, rawDurEl);

      rangeGrid.append(rStart, rEnd);
      card.append(top, rangeGrid);
      mashupSegmentsEl.appendChild(card);
    });
  }

  function renderAll() {
    renderPickerMenu();
    renderEditor();
  }

  function setOpen(open) {
    isOpen = Boolean(open);
    document.body.classList.toggle('is-mashup-mode', isOpen);
    metaHeader.hidden = isOpen;
    metaFields.hidden = isOpen;
    mashupHeader.hidden = !isOpen;
    mashupPanel.hidden = !isOpen;
    mashupToggleBtn.textContent = isOpen ? '返回主界面' : '拼好歌';
    mashupToggleBtn.classList.toggle('is-active', isOpen);
    setPickerOpen(false);

    const b = bridge();
    if (isOpen) {
      renderAll();
    } else {
      stopMashupPlay(true);
      if (b) b.renderMeta();
    }
    if (b) b.renderList();
  }

  function addSegment(track) {
    const b = bridge();
    if (!track) return;
    let m = getActiveMashup();
    if (!m) {
      m = createMashup();
    }
    const maxDur = getTrackMaxDur(track.wemId);
    m.segments.push({
      id: genId(),
      wemId: track.wemId,
      startSec: 0,
      endSec: Math.round(maxDur * 100) / 100,
      volume: b ? b.getVolumePct() : 100,
      speed: b ? b.getPlaybackRate() : 1.0
    });
    saveMashups();
    renderAll();
    mashupSegmentsEl.scrollTop = mashupSegmentsEl.scrollHeight;
    if (b) b.showToast(`已添加到「${m.name}」：${track.name}`);
  }

  // 事件绑定
  mashupToggleBtn.addEventListener('click', () => {
    const b = bridge();
    if (!isOpen && b && b.getPlayMode() === 'cloud') {
      b.showToast('「拼好歌」仅在本地模式下可用');
      return;
    }
    setOpen(!isOpen);
  });

  mashupPickerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setPickerOpen(!pickerOpen);
  });

  mashupPickerMenu.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  document.addEventListener('click', () => {
    if (pickerOpen) setPickerOpen(false);
  });

  mashupNewBtn.addEventListener('click', () => {
    stopMashupPlay(true);
    createMashup();
    setPickerOpen(false);
    renderAll();
    mashupNameInput.focus();
    mashupNameInput.select();
  });

  mashupDelBtn.addEventListener('click', () => {
    const m = getActiveMashup();
    if (m) deleteMashupById(m.id);
  });

  mashupNameInput.addEventListener('input', () => {
    const m = getActiveMashup();
    if (!m) return;
    m.name = mashupNameInput.value;
    mashupPickerLabel.textContent = m.name || '未命名拼好歌';
    saveMashups();
    renderPickerMenu();
  });

  mashupNameInput.addEventListener('change', () => {
    const m = getActiveMashup();
    if (!m) return;
    if (!m.name.trim()) {
      m.name = '未命名拼好歌';
      mashupNameInput.value = m.name;
    }
    saveMashups();
    renderAll();
  });

  mashupPlayAllBtn.addEventListener('click', playFullMashup);

  window.BeydMashup = {
    isOpen: () => isOpen,
    isPlaying: () => playing,
    open: () => setOpen(true),
    close: () => setOpen(false),
    stop: () => stopMashupPlay(true),
    stopIfPlaying: () => { if (playing) stopMashupPlay(false); },
    addSegment,
    refresh: () => { if (isOpen) renderAll(); }
  };
})();
