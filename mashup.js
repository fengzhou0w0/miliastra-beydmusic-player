(() => {
  'use strict';

  const STORAGE_MASHUPS_KEY = 'beydmusic_mashups_v1';
  const CHUNK_FRAMES = 375;

  const mainWorkspace = document.querySelector('main.workspace');
  const mashupWorkspace = document.getElementById('mashupWorkspace');
  const mashupToggleBtn = document.getElementById('mashupToggleBtn');
  const mashupNewBtn = document.getElementById('mashupNewBtn');
  const mashupListEl = document.getElementById('mashupList');
  const mashupEditorTitle = document.getElementById('mashupEditorTitle');
  const mashupTotalDur = document.getElementById('mashupTotalDur');
  const mashupRenameBtn = document.getElementById('mashupRenameBtn');
  const mashupPlayAllBtn = document.getElementById('mashupPlayAllBtn');
  const mashupStopBtn = document.getElementById('mashupStopBtn');
  const mashupSegmentsEl = document.getElementById('mashupSegments');
  const mashupAddSegBtn = document.getElementById('mashupAddSegBtn');
  const mashupPlayStatus = document.getElementById('mashupPlayStatus');
  const mashupProgressFill = document.getElementById('mashupProgressFill');
  const mashupTimeText = document.getElementById('mashupTimeText');

  const bridge = () => window.BeydPlayerBridge;

  let isOpen = false;
  let mashups = loadMashups();
  let activeId = mashups.length > 0 ? mashups[0].id : null;

  // 试听播放状态
  let sessionId = 0;
  let isPlaying = false;
  let playMode = 'none'; // 'none' | 'single' | 'all'
  let playingSegId = null;
  let activeSources = [];
  let segGainNode = null;
  let schedulerTimer = null;
  let progressTimer = null;
  let totalPlanDur = 0;
  let planElapsedBeforeSeg = 0;
  let segStartCtxTime = 0;
  let segStartSec = 0;
  let segEndSec = 0;
  let segRate = 1;
  let segFrameIdx = 0;
  let segEndFrameIdx = 0;
  let scheduledEndTime = 0;
  let currentQueue = [];
  let currentQueueIdx = 0;

  function genId() {
    return 'm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function loadMashups() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_MASHUPS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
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

  function stopMashupPlay(resetUi = true) {
    sessionId++;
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
    isPlaying = false;
    playMode = 'none';
    playingSegId = null;
    if (resetUi) {
      mashupPlayStatus.textContent = '就绪';
      mashupProgressFill.style.width = '0%';
      const m = getActiveMashup();
      mashupTimeText.textContent = `00:00 / ${fmtTime(getMashupTotalDur(m))}`;
    }
    updatePlayingHighlights();
    updateHeadButtons();
  }

  function updateHeadButtons() {
    const m = getActiveMashup();
    mashupRenameBtn.disabled = !m;
    mashupAddSegBtn.disabled = !m;
    const hasSegs = Boolean(m && m.segments.length > 0);
    mashupPlayAllBtn.disabled = !hasSegs;
    mashupStopBtn.disabled = !isPlaying;
    mashupPlayAllBtn.textContent = (isPlaying && playMode === 'all') ? '■ 停止试听' : '▶ 试听拼好歌';
  }

  function updatePlayingHighlights() {
    const cards = mashupSegmentsEl.querySelectorAll('.seg-card');
    cards.forEach(card => {
      const hit = isPlaying && card.dataset.segId === playingSegId;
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

    const s = t.stream;
    const ctx = b.ensureAudioCtx();
    if (ctx.state === 'suspended') await ctx.resume();
    if (session !== sessionId) return;

    segRate = Math.max(0.5, Math.min(2.0, Number(seg.speed) || 1));
    const vol = Math.max(0, Math.min(1.5, (Number(seg.volume) ?? 100) / 100));
    segStartSec = Math.max(0, Math.min(s.duration, Number(seg.startSec) || 0));
    segEndSec = Math.max(segStartSec + 0.05, Math.min(s.duration, Number(seg.endSec) || s.duration));

    const frameRate = s.sampleRate / s.samplesPerFrame;
    segFrameIdx = Math.min(s.totalFrames, Math.floor(segStartSec * frameRate));
    segEndFrameIdx = Math.min(s.totalFrames, Math.ceil(segEndSec * frameRate));
    if (segEndFrameIdx <= segFrameIdx) {
      onFinished();
      return;
    }

    if (segGainNode) {
      try { segGainNode.disconnect(); } catch (_) {}
    }
    segGainNode = ctx.createGain();
    segGainNode.gain.value = vol;
    segGainNode.connect(ctx.destination);

    playingSegId = seg.id;
    segStartCtxTime = ctx.currentTime;
    scheduledEndTime = ctx.currentTime;
    updatePlayingHighlights();

    async function scheduleMore() {
      if (!isPlaying || session !== sessionId) return;
      if (scheduledEndTime - ctx.currentTime < 1.5 && segFrameIdx < segEndFrameIdx) {
        const framesToRead = Math.min(CHUNK_FRAMES, segEndFrameIdx - segFrameIdx);
        const startByte = s.dataOff + segFrameIdx * s.blockAlign;
        const rawBuf = await s.file.slice(startByte, startByte + framesToRead * s.blockAlign).arrayBuffer();
        if (!isPlaying || session !== sessionId) return;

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
        src.playbackRate.value = segRate;
        src.connect(segGainNode);
        const startAt = Math.max(scheduledEndTime, ctx.currentTime + 0.02);
        src.start(startAt);
        activeSources.push(src);
        src.onended = () => {
          const idx = activeSources.indexOf(src);
          if (idx >= 0) activeSources.splice(idx, 1);
          if (session === sessionId && segFrameIdx >= segEndFrameIdx && activeSources.length === 0) {
            onFinished();
          }
        };
        scheduledEndTime = startAt + (audioBuf.duration / segRate);
        segFrameIdx += framesToRead;
      }
      schedulerTimer = setTimeout(scheduleMore, 100);
    }

    scheduleMore();
  }

  function startProgressLoop(ctx) {
    if (progressTimer) clearInterval(progressTimer);
    progressTimer = setInterval(() => {
      if (!isPlaying) return;
      const segElapsed = Math.max(0, ctx.currentTime - segStartCtxTime);
      const curTotal = Math.min(totalPlanDur, planElapsedBeforeSeg + segElapsed);
      const pct = totalPlanDur > 0 ? Math.min(100, (curTotal / totalPlanDur) * 100) : 0;
      mashupProgressFill.style.width = `${pct.toFixed(1)}%`;
      mashupTimeText.textContent = `${fmtTime(curTotal)} / ${fmtTime(totalPlanDur)}`;
    }, 120);
  }

  function playSingleSegment(seg) {
    const b = bridge();
    if (!b || !b.isDirLoaded()) {
      b && b.showToast('请先在顶部「选择原神目录」关联本地音频');
      return;
    }
    if (isPlaying && playMode === 'single' && playingSegId === seg.id) {
      stopMashupPlay(true);
      return;
    }
    b.stopMainPlayback();
    stopMashupPlay(false);

    const session = sessionId;
    isPlaying = true;
    playMode = 'single';
    totalPlanDur = getSegPlayDur(seg);
    planElapsedBeforeSeg = 0;
    const t = b.getTrackByWemId(seg.wemId);
    mashupPlayStatus.textContent = `试听片段：${t ? t.name : seg.wemId}`;
    updateHeadButtons();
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
    if (isPlaying && playMode === 'all') {
      stopMashupPlay(true);
      return;
    }
    b.stopMainPlayback();
    stopMashupPlay(false);

    const session = sessionId;
    isPlaying = true;
    playMode = 'all';
    currentQueue = m.segments.slice();
    currentQueueIdx = 0;
    totalPlanDur = getMashupTotalDur(m);
    planElapsedBeforeSeg = 0;
    updateHeadButtons();
    startProgressLoop(b.ensureAudioCtx());

    function playNext() {
      if (!isPlaying || session !== sessionId) return;
      if (currentQueueIdx >= currentQueue.length) {
        stopMashupPlay(true);
        b.showToast(`试听完成：${m.name}`);
        return;
      }
      const seg = currentQueue[currentQueueIdx];
      const t = b.getTrackByWemId(seg.wemId);
      mashupPlayStatus.textContent = `正在播放 #${currentQueueIdx + 1}/${currentQueue.length}：${t ? t.name : seg.wemId}`;
      startSegmentPlayback(seg, session, () => {
        planElapsedBeforeSeg += getSegPlayDur(seg);
        currentQueueIdx++;
        playNext();
      });
    }

    playNext();
  }

  function renderMashupList() {
    mashupListEl.innerHTML = '';
    if (mashups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = '还没有「拼好歌」，点击上方「+ 新建拼好歌」开始编排吧。';
      mashupListEl.appendChild(empty);
      return;
    }

    for (const m of mashups) {
      const item = document.createElement('div');
      item.className = 'mashup-item' + (m.id === activeId ? ' is-active' : '');

      const main = document.createElement('div');
      main.className = 'mashup-item-main';
      main.innerHTML = `
        <div class="mashup-item-name" title="${escapeAttr(m.name)}">${escapeHtml(m.name)}</div>
        <div class="mashup-item-meta">${m.segments.length} 个片段 · ${fmtTime(getMashupTotalDur(m))}</div>
      `;

      const actions = document.createElement('div');
      actions.className = 'mashup-item-actions';

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'btn-mini';
      renameBtn.title = '重命名';
      renameBtn.textContent = '✎';
      renameBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        renameMashup(m);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-mini is-danger';
      delBtn.title = '删除';
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!confirm(`确定删除拼好歌「${m.name}」吗？`)) return;
        if (m.id === activeId) stopMashupPlay(true);
        mashups = mashups.filter(x => x.id !== m.id);
        if (activeId === m.id) {
          activeId = mashups.length > 0 ? mashups[0].id : null;
        }
        saveMashups();
        renderAll();
      });

      actions.appendChild(renameBtn);
      actions.appendChild(delBtn);
      item.appendChild(main);
      item.appendChild(actions);

      item.addEventListener('click', () => {
        if (activeId === m.id) return;
        stopMashupPlay(true);
        activeId = m.id;
        renderAll();
      });

      mashupListEl.appendChild(item);
    }
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, '&quot;');
  }

  function updateSummaryNumbers() {
    const m = getActiveMashup();
    const total = getMashupTotalDur(m);
    mashupTotalDur.textContent = `总时长 ${fmtTime(total)}`;
    if (!isPlaying) {
      mashupTimeText.textContent = `00:00 / ${fmtTime(total)}`;
    }
    renderMashupList();
  }

  function renderEditor() {
    const b = bridge();
    const m = getActiveMashup();
    mashupSegmentsEl.innerHTML = '';

    if (!m) {
      mashupEditorTitle.textContent = '请选择或新建拼好歌';
      mashupTotalDur.textContent = '总时长 00:00';
      mashupTimeText.textContent = '00:00 / 00:00';
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = '在左侧新建一首「拼好歌」后，即可自由添加和裁剪多个原曲片段。';
      mashupSegmentsEl.appendChild(empty);
      updateHeadButtons();
      return;
    }

    mashupEditorTitle.textContent = m.name;
    const total = getMashupTotalDur(m);
    mashupTotalDur.textContent = `总时长 ${fmtTime(total)}`;
    if (!isPlaying) {
      mashupTimeText.textContent = `00:00 / ${fmtTime(total)}`;
    }

    if (m.segments.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = '当前还没有原曲片段，点击下方「+ 添加原曲片段」开始编排。';
      mashupSegmentsEl.appendChild(empty);
      updateHeadButtons();
      return;
    }

    const allTracks = b ? b.getAllTracks() : [];

    m.segments.forEach((seg, idx) => {
      const card = document.createElement('div');
      card.className = 'seg-card' + (isPlaying && playingSegId === seg.id ? ' is-playing' : '');
      card.dataset.segId = seg.id;

      // Top row: #idx, track select, segment duration, controls
      const top = document.createElement('div');
      top.className = 'seg-top';

      const idxEl = document.createElement('span');
      idxEl.className = 'seg-index';
      idxEl.textContent = `#${idx + 1}`;

      const select = document.createElement('select');
      select.className = 'seg-select';
      for (const t of allTracks) {
        const opt = document.createElement('option');
        opt.value = String(t.wemId);
        const prefix = t.bgmId != null ? `${t.bgmId} · ` : '';
        opt.textContent = `${prefix}${t.name} (${fmtTime(t.duration)})`;
        if (Number(seg.wemId) === t.wemId) opt.selected = true;
        select.appendChild(opt);
      }

      const segDurBadge = document.createElement('span');
      segDurBadge.className = 'seg-dur-badge';
      segDurBadge.textContent = `片段 ${fmtTime(getSegPlayDur(seg))}`;

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'btn-mini seg-play-btn';
      playBtn.textContent = (isPlaying && playingSegId === seg.id) ? '⏹' : '▶';
      playBtn.title = (isPlaying && playingSegId === seg.id) ? '停止' : '试听该片段';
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

      top.append(idxEl, select, segDurBadge, playBtn, upBtn, downBtn, delBtn);

      // Controls row: start, end, raw duration, volume, speed
      const controls = document.createElement('div');
      controls.className = 'seg-controls';

      const maxDur = getTrackMaxDur(seg.wemId);

      const startInput = document.createElement('input');
      startInput.type = 'text';
      startInput.className = 'seg-time-input';
      startInput.value = fmtInputTime(seg.startSec);
      startInput.title = '支持 mm:ss 或秒数';

      const endInput = document.createElement('input');
      endInput.type = 'text';
      endInput.className = 'seg-time-input';
      endInput.value = fmtInputTime(seg.endSec);
      endInput.title = '支持 mm:ss 或秒数';

      const rawDurEl = document.createElement('span');
      rawDurEl.className = 'seg-raw-dur';
      rawDurEl.textContent = `/ ${fmtTime(maxDur)}`;

      const volSlider = document.createElement('input');
      volSlider.type = 'range';
      volSlider.className = 'seg-slider';
      volSlider.min = '0';
      volSlider.max = '150';
      volSlider.step = '1';
      volSlider.value = String(seg.volume ?? 100);

      const volVal = document.createElement('span');
      volVal.className = 'seg-val';
      volVal.textContent = `${Math.round(seg.volume ?? 100)}%`;

      const spdSlider = document.createElement('input');
      spdSlider.type = 'range';
      spdSlider.className = 'seg-slider';
      spdSlider.min = '0.5';
      spdSlider.max = '2';
      spdSlider.step = '0.01';
      spdSlider.value = Number(seg.speed ?? 1).toFixed(2);

      const spdVal = document.createElement('span');
      spdVal.className = 'seg-val';
      spdVal.textContent = `${Number(seg.speed ?? 1).toFixed(2)}×`;

      function commitTimes() {
        const curMax = getTrackMaxDur(seg.wemId);
        let st = parseTimeInput(startInput.value, seg.startSec, curMax);
        let ed = parseTimeInput(endInput.value, seg.endSec, curMax);
        if (ed <= st) {
          ed = curMax > 0 ? Math.min(curMax, st + 1) : st + 1;
        }
        seg.startSec = st;
        seg.endSec = ed;
        startInput.value = fmtInputTime(st);
        endInput.value = fmtInputTime(ed);
        segDurBadge.textContent = `片段 ${fmtTime(getSegPlayDur(seg))}`;
        saveMashups();
        updateSummaryNumbers();
      }

      startInput.addEventListener('change', commitTimes);
      endInput.addEventListener('change', commitTimes);

      select.addEventListener('change', () => {
        if (playingSegId === seg.id) stopMashupPlay(true);
        seg.wemId = Number(select.value);
        const newMax = getTrackMaxDur(seg.wemId);
        seg.startSec = 0;
        seg.endSec = Math.round(newMax * 100) / 100;
        saveMashups();
        renderEditor();
        renderMashupList();
      });

      volSlider.addEventListener('input', () => {
        seg.volume = Number(volSlider.value);
        volVal.textContent = `${Math.round(seg.volume)}%`;
        if (isPlaying && playingSegId === seg.id && segGainNode) {
          segGainNode.gain.value = seg.volume / 100;
        }
        saveMashups();
      });

      spdSlider.addEventListener('input', () => {
        seg.speed = Math.round(Number(spdSlider.value) * 100) / 100;
        spdVal.textContent = `${seg.speed.toFixed(2)}×`;
        segDurBadge.textContent = `片段 ${fmtTime(getSegPlayDur(seg))}`;
        saveMashups();
        updateSummaryNumbers();
      });

      const fStart = document.createElement('label');
      fStart.className = 'seg-field';
      fStart.append('起 ', startInput);

      const fEnd = document.createElement('label');
      fEnd.className = 'seg-field';
      fEnd.append('止 ', endInput, ' ', rawDurEl);

      const fVol = document.createElement('label');
      fVol.className = 'seg-field';
      fVol.append('音量 ', volSlider, volVal);

      const fSpd = document.createElement('label');
      fSpd.className = 'seg-field';
      fSpd.append('倍速 ', spdSlider, spdVal);

      controls.append(fStart, fEnd, fVol, fSpd);
      card.append(top, controls);
      mashupSegmentsEl.appendChild(card);
    });

    updateHeadButtons();
  }

  function renderAll() {
    renderMashupList();
    renderEditor();
  }

  function renameMashup(m) {
    const next = prompt('请输入新的拼好歌名称：', m.name);
    if (next === null) return;
    const trimmed = next.trim();
    if (!trimmed) return;
    m.name = trimmed;
    saveMashups();
    renderAll();
  }

  function setOpen(open) {
    isOpen = Boolean(open);
    mainWorkspace.hidden = isOpen;
    mashupWorkspace.hidden = !isOpen;
    mashupToggleBtn.textContent = isOpen ? '返回主界面' : '拼好歌';
    mashupToggleBtn.classList.toggle('is-active', isOpen);
    if (isOpen) {
      const b = bridge();
      if (b) b.stopMainPlayback();
      renderAll();
    } else {
      stopMashupPlay(true);
    }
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

  mashupNewBtn.addEventListener('click', () => {
    const name = prompt('请输入拼好歌名称：', `拼好歌 ${mashups.length + 1}`);
    if (name === null) return;
    const trimmed = name.trim() || `拼好歌 ${mashups.length + 1}`;
    const item = { id: genId(), name: trimmed, segments: [] };
    mashups.push(item);
    activeId = item.id;
    saveMashups();
    renderAll();
  });

  mashupRenameBtn.addEventListener('click', () => {
    const m = getActiveMashup();
    if (m) renameMashup(m);
  });

  mashupAddSegBtn.addEventListener('click', () => {
    const b = bridge();
    const m = getActiveMashup();
    if (!b || !m) return;
    const allTracks = b.getAllTracks();
    if (allTracks.length === 0) return;
    const first = allTracks[0];
    const maxDur = getTrackMaxDur(first.wemId);
    m.segments.push({
      id: genId(),
      wemId: first.wemId,
      startSec: 0,
      endSec: Math.round(maxDur * 100) / 100,
      volume: 100,
      speed: 1.0
    });
    saveMashups();
    renderAll();
    mashupSegmentsEl.scrollTop = mashupSegmentsEl.scrollHeight;
  });

  mashupPlayAllBtn.addEventListener('click', playFullMashup);
  mashupStopBtn.addEventListener('click', () => stopMashupPlay(true));

  window.BeydMashup = {
    isOpen: () => isOpen,
    open: () => setOpen(true),
    close: () => setOpen(false),
    refresh: () => { if (isOpen) renderAll(); }
  };
})();
