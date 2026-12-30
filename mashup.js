(() => {
  'use strict';

  const STORAGE_MASHUPS_KEY = 'beydmusic_mashups_v1';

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

  // 单一 AudioBuffer 播放引擎状态（彻底杜绝跨段串流与噪音）
  let buildToken = 0;
  let isActiveSession = false; // 是否处于拼好歌/片段会话（含暂停态）
  let isPlaying = false;
  let isPaused = false;
  let isSeeking = false;
  let playMode = 'none'; // 'none' | 'single' | 'all'
  let activeMashupTitle = '';
  let currentBuffer = null; // AudioBuffer | null（释放时置 null 回收内存）
  let currentSource = null; // AudioBufferSourceNode | null
  let currentGain = null; // GainNode | null
  let timeline = []; // [{ segId, name, startOut, endOut, index, total }]
  let totalDur = 0;
  let offsetSec = 0; // 当前已播放偏移（暂停/seek 时锚点）
  let startedCtxTime = 0;
  let progressTimer = null;
  let playingSegId = null;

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
                  volume: Number.isFinite(Number(s.volume)) ? Math.max(0, Math.min(100, Number(s.volume))) : 100,
                  speed: Number.isFinite(Number(s.speed)) ? Math.max(0.5, Math.min(2.0, Number(s.speed))) : 1.0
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
    } catch (_) {
      const b = bridge();
      if (b && b.showToast) b.showToast('拼好歌保存失败：浏览器存储空间不足或已禁用');
    }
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
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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

  function resolveSegBounds(seg, maxDur) {
    if (!(maxDur > 0)) return { start: 0, end: 0 };
    const rawStart = Number(seg.startSec);
    const start = Math.max(0, Math.min(maxDur, Number.isFinite(rawStart) ? rawStart : 0));
    const rawEnd = Number(seg.endSec);
    const hasEnd = seg.endSec !== '' && seg.endSec != null && Number.isFinite(rawEnd);
    const end = Math.max(Math.min(maxDur, start + 0.05), Math.min(maxDur, hasEnd ? rawEnd : maxDur));
    return { start, end };
  }

  function getSegPlayDur(seg) {
    const maxDur = getTrackMaxDur(seg.wemId);
    const { start, end } = resolveSegBounds(seg, maxDur);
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

  // ===== 内存回收辅助 =====
  function detachSourceNode() {
    if (currentSource) {
      try { currentSource.onended = null; } catch (_) {}
      try { currentSource.stop(); } catch (_) {}
      try { currentSource.disconnect(); } catch (_) {}
      currentSource = null;
    }
    if (currentGain) {
      try { currentGain.disconnect(); } catch (_) {}
      currentGain = null;
    }
  }

  function stopProgressLoop() {
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
  }

  function releaseAllAudio() {
    buildToken++;
    stopProgressLoop();
    detachSourceNode();
    currentBuffer = null;
    timeline = [];
    totalDur = 0;
    offsetSec = 0;
    isPlaying = false;
    isPaused = false;
    isActiveSession = false;
    isSeeking = false;
    playMode = 'none';
    playingSegId = null;
  }

  function stopMashupPlay(resetPlayerUi = true) {
    const prevDur = totalDur;
    const hadSession = isActiveSession || isPlaying;
    releaseAllAudio();

    const b = bridge();
    if (b) {
      b.setPlayerLocked(false);
      if (resetPlayerUi && hadSession) {
        b.setPlayerDisplay({ stateText: '已停止', playing: false, curSec: 0, durSec: prevDur });
      }
    }
    updatePlayingHighlights();
    updateHeaderState();
  }

  function invalidateActiveBuffer() {
    if (isActiveSession) stopMashupPlay(true);
  }

  function computeSegmentPlan(track, startSec, endSec, speed, targetSr) {
    const s = track.stream;
    const frameRate = s.sampleRate / s.samplesPerFrame;
    const startFrame = Math.max(0, Math.min(s.totalFrames - 1, Math.floor(startSec * frameRate)));
    const endFrame = Math.max(startFrame + 1, Math.min(s.totalFrames, Math.ceil(endSec * frameRate)));
    const frameCount = endFrame - startFrame;
    const rawSampleCount = frameCount * s.samplesPerFrame;
    const exactStartSample = Math.max(0, Math.min(rawSampleCount - 1, Math.floor((startSec - startFrame / frameRate) * s.sampleRate)));
    const exactEndSample = Math.max(exactStartSample + 1, Math.min(rawSampleCount, Math.ceil((endSec - startFrame / frameRate) * s.sampleRate)));
    const srcLen = exactEndSample - exactStartSample;
    const rate = Math.max(0.5, Math.min(2.0, Number(speed) || 1));
    const outSr = (Number.isFinite(targetSr) && targetSr > 0) ? targetSr : s.sampleRate;
    const step = rate * (s.sampleRate / outSr);
    const outLen = Math.max(1, Math.round(srcLen / step));
    return { startFrame, endFrame, frameCount, rawSampleCount, exactStartSample, exactEndSample, step, outLen, outSr };
  }

  // ===== 预解码并拼接成单一 AudioBuffer（不做淡入淡出） =====
  async function decodeSegmentToPCM(track, startSec, endSec, speed, volumePct, token, targetSr) {
    const b = bridge();
    const s = track.stream;
    const plan = computeSegmentPlan(track, startSec, endSec, speed, targetSr);
    const { startFrame, frameCount, rawSampleCount, exactStartSample, exactEndSample, step, outLen, outSr } = plan;

    // 一次性读取本片段原始字节（临时 Uint8Array，解码完立即释放）
    const startByte = s.dataOff + startFrame * s.blockAlign;
    const byteLen = frameCount * s.blockAlign;
    const rawBuf = await s.file.slice(startByte, startByte + byteLen).arrayBuffer();
    if (token !== buildToken) return null;

    const bytes = new Uint8Array(rawBuf);
    const decL = new Float32Array(rawSampleCount);
    const decR = s.channels > 1 ? new Float32Array(rawSampleCount) : decL;
    const tmp = new Float32Array(s.samplesPerFrame);

    for (let f = 0; f < frameCount; f++) {
      const baseOff = f * s.blockAlign;
      const dstOff = f * s.samplesPerFrame;
      b.decodeChannelFrame(bytes, baseOff, s.frameSize, s.samplesPerFrame, tmp);
      decL.set(tmp, dstOff);
      if (s.channels > 1) {
        b.decodeChannelFrame(bytes, baseOff + s.frameSize, s.frameSize, s.samplesPerFrame, tmp);
        decR.set(tmp, dstOff);
      }
    }

    const volNum = Number(volumePct);
    const gain = Math.max(0, Math.min(1.0, (Number.isFinite(volNum) ? volNum : 100) / 100));

    const outL = new Float32Array(outLen);
    const outR = new Float32Array(outLen);
    const maxIdx = exactEndSample - 1;

    // 线性重采样 + 音量缩放 + 限幅 [-1, 1]（无淡入淡出）
    for (let i = 0; i < outLen; i++) {
      const srcPos = exactStartSample + i * step;
      const idx0 = Math.min(maxIdx, Math.floor(srcPos));
      const idx1 = Math.min(maxIdx, idx0 + 1);
      const frac = Math.max(0, Math.min(1, srcPos - idx0));

      let l = (decL[idx0] + (decL[idx1] - decL[idx0]) * frac) * gain;
      let r = (decR[idx0] + (decR[idx1] - decR[idx0]) * frac) * gain;
      if (l > 1) l = 1; else if (l < -1) l = -1;
      if (r > 1) r = 1; else if (r < -1) r = -1;
      outL[i] = l;
      outR[i] = r;
    }

    return { outL, outR, sampleRate: outSr };
  }

  async function buildMergedBuffer(segs, token) {
    const b = bridge();
    const ctx = b.ensureAudioCtx();
    const plans = [];
    let totalSamples = 0;
    let targetSr = 48000;

    // 第一遍仅基于元数据计算精确采样数，避免全量缓存 pieces 导致峰值内存翻倍
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      const t = b.getTrackByWemId(seg.wemId);
      if (!t || !t.stream) {
        throw new Error('请先在顶部「选择原神目录」关联本地音频');
      }
      if (i === 0) targetSr = t.stream.sampleRate;

      const sDur = t.stream.duration;
      const { start: st, end: ed } = resolveSegBounds(seg, sDur);
      const plan = computeSegmentPlan(t, st, ed, seg.speed, targetSr);
      plans.push({ seg, track: t, st, ed, outLen: plan.outLen });
      totalSamples += plan.outLen;
    }

    if (totalSamples <= 0 || token !== buildToken) return null;

    // 限制单次拼好歌合并缓冲的峰值采样数（48kHz 双声道约 15 分钟 ≈ 345MB）
    const MAX_MERGED_SAMPLES = 48000 * 60 * 15;
    if (totalSamples > MAX_MERGED_SAMPLES) {
      throw new Error('拼好歌总时长过长（上限 15 分钟），请拆分或缩短片段后重试');
    }

    // 预分配单一 AudioBuffer，逐段解码写入后立即丢弃临时 PCM 数组
    const merged = ctx.createBuffer(2, totalSamples, targetSr);
    const chL = merged.getChannelData(0);
    const chR = merged.getChannelData(1);
    const newTimeline = [];
    let writePos = 0;

    for (let i = 0; i < plans.length; i++) {
      const { seg, track: t, st, ed } = plans[i];
      const pcm = await decodeSegmentToPCM(t, st, ed, seg.speed, seg.volume, token, targetSr);
      if (!pcm || token !== buildToken) return null;

      const copyLen = Math.min(pcm.outL.length, totalSamples - writePos);
      const startOut = writePos / targetSr;
      if (copyLen > 0) {
        chL.set(copyLen === pcm.outL.length ? pcm.outL : pcm.outL.subarray(0, copyLen), writePos);
        chR.set(copyLen === pcm.outR.length ? pcm.outR : pcm.outR.subarray(0, copyLen), writePos);
        writePos += copyLen;
      }
      const endOut = writePos / targetSr;

      newTimeline.push({
        segId: seg.id,
        name: t.name,
        segIndex: i + 1,
        startOut,
        endOut,
        index: i + 1,
        total: segs.length
      });
    }

    if (writePos <= 0 || token !== buildToken) return null;
    return { buffer: merged, timeline: newTimeline, duration: writePos / targetSr };
  }

  function findTimelineEntry(sec) {
    for (let i = 0; i < timeline.length; i++) {
      const e = timeline[i];
      if (sec >= e.startOut && sec < e.endOut) return e;
    }
    return timeline.length > 0 ? timeline[timeline.length - 1] : null;
  }

  function getCurrentSec() {
    if (!isActiveSession) return 0;
    if (!isPlaying) return offsetSec;
    const b = bridge();
    if (!b) return offsetSec;
    const ctx = b.ensureAudioCtx();
    return Math.max(0, Math.min(totalDur, offsetSec + (ctx.currentTime - startedCtxTime)));
  }

  function startSourceAt(sec) {
    const b = bridge();
    if (!b || !currentBuffer) return;
    const ctx = b.ensureAudioCtx();
    const myToken = buildToken;

    detachSourceNode();
    const clamped = Math.max(0, Math.min(totalDur, sec));
    offsetSec = clamped;
    startedCtxTime = ctx.currentTime;

    const gain = ctx.createGain();
    gain.gain.value = 1.0; // 音量已在合并 AudioBuffer 时按片段精确烘焙
    gain.connect(ctx.destination);
    currentGain = gain;

    const src = ctx.createBufferSource();
    src.buffer = currentBuffer;
    src.connect(gain);
    currentSource = src;

    src.onended = () => {
      if (myToken !== buildToken || currentSource !== src) return;
      // 固定列表循环：单片段播完切下一片段，拼好歌播完切下一首拼好歌
      if (playMode === 'single') {
        playAdjacentSegment(1);
        return;
      }
      if (playMode === 'all') {
        playAdjacentMashup(1);
        return;
      }
      stopMashupPlay(true);
    };

    isPlaying = true;
    isPaused = false;
    src.start(0, clamped);
    startProgressLoop();
    syncDisplayAt(clamped);
    updateHeaderState();
  }

  function syncDisplayAt(cur) {
    const b = bridge();
    if (!b) return;
    const entry = findTimelineEntry(cur);
    if (entry) {
      const changedSeg = playingSegId !== entry.segId;
      playingSegId = entry.segId;
      if (changedSeg) updatePlayingHighlights();
      if (playMode === 'all') {
        b.setPlayerDisplay({
          title: `${activeMashupTitle} · ${entry.name}`,
          stateText: `片段 ${entry.index}/${entry.total}`,
          playing: isPlaying,
          curSec: cur,
          durSec: totalDur,
          themeColor: '#5ec29d'
        });
      } else {
        const m = getActiveMashup();
        const segIdx = m ? m.segments.findIndex(s => s.id === entry.segId) + 1 : entry.index;
        b.setPlayerDisplay({
          title: `#${segIdx > 0 ? segIdx : entry.index} ${entry.name}`,
          stateText: isPlaying ? '片段试听' : '已暂停',
          playing: isPlaying,
          curSec: cur,
          durSec: totalDur,
          themeColor: '#5ec29d'
        });
      }
    } else {
      b.setPlayerDisplay({ curSec: cur, durSec: totalDur });
    }
  }

  function startProgressLoop() {
    stopProgressLoop();
    progressTimer = setInterval(() => {
      if (!isPlaying || isSeeking) return;
      syncDisplayAt(getCurrentSec());
    }, 100);
  }

  function updateHeaderState() {
    const m = getActiveMashup();
    mashupPickerLabel.textContent = m ? m.name : '选择或新建拼好歌';
    const hasSegs = Boolean(m && m.segments.length > 0);
    mashupPlayAllBtn.disabled = !hasSegs;
    const playingAll = isPlaying && playMode === 'all';
    mashupPlayAllBtn.textContent = playingAll ? '⏹' : '▶';
    mashupPlayAllBtn.title = playingAll ? '停止拼好歌' : '播放拼好歌';
    mashupNameInput.disabled = !m;
    mashupDelBtn.disabled = !m;
    mashupTotalDur.textContent = m ? fmtTime(getMashupTotalDur(m)) : '00:00';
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

  // ===== 对外播放操作 =====
  async function playSingleSegment(seg, forceStart = false) {
    const b = bridge();
    if (!b || !b.isDirLoaded()) {
      b && b.showToast('请先在顶部「选择原神目录」关联本地音频');
      return;
    }
    if (!forceStart && isPlaying && playMode === 'single' && playingSegId === seg.id) {
      stopMashupPlay(true);
      return;
    }

    b.stopMainPlayback();
    releaseAllAudio();

    const myToken = buildToken;
    playMode = 'single';
    isActiveSession = true;
    activeMashupTitle = '';
    playingSegId = seg.id;
    const t = b.getTrackByWemId(seg.wemId);
    const activeM = getActiveMashup();
    const segNum = activeM ? activeM.segments.findIndex(s => s.id === seg.id) + 1 : 0;
    // 试听原曲片段时也禁用播放模块的音量、倍速和循环模式（固定列表循环）
    b.setPlayerLocked(true);
    b.setPlayerDisplay({
      title: `${segNum > 0 ? `#${segNum} ` : ''}${t ? t.name : String(seg.wemId)}`,
      stateText: '正在解码…',
      playing: false,
      curSec: 0,
      durSec: getSegPlayDur(seg),
      themeColor: '#5ec29d'
    });
    updatePlayingHighlights();
    updateHeaderState();

    try {
      const ctx = b.ensureAudioCtx();
      if (ctx.state === 'suspended') await ctx.resume();
      const built = await buildMergedBuffer([seg], myToken);
      if (!built || myToken !== buildToken) return;
      currentBuffer = built.buffer;
      timeline = built.timeline;
      totalDur = built.duration;
      startSourceAt(0);
    } catch (err) {
      if (myToken !== buildToken) return;
      stopMashupPlay(true);
      b.showToast(err ? err.message : '片段解码失败');
    }
  }

  function playAdjacentSegment(step) {
    const m = getActiveMashup();
    if (!m || m.segments.length === 0) {
      stopMashupPlay(true);
      return;
    }
    const idx = m.segments.findIndex(s => s.id === playingSegId);
    const len = m.segments.length;
    const nextIdx = idx < 0 ? 0 : (idx + step + len) % len;
    playSingleSegment(m.segments[nextIdx], true);
  }

  function playAdjacentMashup(step) {
    const playable = mashups.filter(m => m.segments && m.segments.length > 0);
    if (playable.length === 0) {
      stopMashupPlay(true);
      return;
    }
    const idx = playable.findIndex(m => m.id === activeId);
    const len = playable.length;
    const nextIdx = idx < 0 ? 0 : (idx + step + len) % len;
    const target = playable[nextIdx];
    activeId = target.id;
    renderAll();
    playFullMashup(true);
  }

  async function playFullMashup(forceStart = false) {
    const b = bridge();
    const m = getActiveMashup();
    if (!b || !m || m.segments.length === 0) return;
    if (!b.isDirLoaded()) {
      b.showToast('请先在顶部「选择原神目录」关联本地音频');
      return;
    }
    if (!forceStart && isPlaying && playMode === 'all') {
      stopMashupPlay(true);
      return;
    }

    b.stopMainPlayback();
    releaseAllAudio();

    const myToken = buildToken;
    playMode = 'all';
    isActiveSession = true;
    activeMashupTitle = m.name;
    b.setPlayerLocked(true);
    b.setPlayerDisplay({
      title: m.name,
      stateText: '正在合并音频…',
      playing: false,
      curSec: 0,
      durSec: getMashupTotalDur(m),
      themeColor: '#5ec29d'
    });
    updateHeaderState();

    try {
      const ctx = b.ensureAudioCtx();
      if (ctx.state === 'suspended') await ctx.resume();
      const built = await buildMergedBuffer(m.segments.slice(), myToken);
      if (!built || myToken !== buildToken) return;
      currentBuffer = built.buffer;
      timeline = built.timeline;
      totalDur = built.duration;
      startSourceAt(0);
    } catch (err) {
      if (myToken !== buildToken) return;
      stopMashupPlay(true);
      b.showToast(err ? err.message : '拼好歌合并失败');
    }
  }

  function togglePlayPause() {
    if (!isActiveSession || !currentBuffer) return false;
    const b = bridge();
    if (isPlaying) {
      offsetSec = getCurrentSec();
      detachSourceNode();
      stopProgressLoop();
      isPlaying = false;
      isPaused = true;
      if (b) {
        b.setPlayerDisplay({ stateText: '已暂停', playing: false, curSec: offsetSec, durSec: totalDur });
      }
      updatePlayingHighlights();
      updateHeaderState();
    } else {
      startSourceAt(offsetSec);
    }
    return true;
  }

  function onSeekInput(ratio) {
    if (!isActiveSession) return false;
    isSeeking = true;
    const target = Math.max(0, Math.min(totalDur, ratio * totalDur));
    const b = bridge();
    if (b) b.setPlayerDisplay({ curSec: target, durSec: totalDur });
    return true;
  }

  function onSeekCommit(ratio) {
    if (!isActiveSession) return false;
    isSeeking = false;
    const target = Math.max(0, Math.min(totalDur, ratio * totalDur));
    if (!currentBuffer) return true;
    if (isPlaying) {
      startSourceAt(target);
    } else {
      offsetSec = target;
      isPaused = true;
      syncDisplayAt(target);
      const b = bridge();
      if (b) b.setPlayerDisplay({ stateText: '已暂停', playing: false, curSec: target, durSec: totalDur });
    }
    return true;
  }

  // ===== UI 渲染 =====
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
      card.className = 'seg-card' + (isPlaying && playingSegId === seg.id ? ' is-playing' : '');
      card.dataset.segId = seg.id;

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
        stopMashupPlay(true);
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
        stopMashupPlay(true);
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
        stopMashupPlay(true);
        m.segments.splice(idx, 1);
        saveMashups();
        renderAll();
      });

      top.append(idxEl, nameEl, metaPill, playBtn, upBtn, downBtn, delBtn);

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
        invalidateActiveBuffer();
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

      // 片段独立音量与倍速滑条
      const tuneRow = document.createElement('div');
      tuneRow.className = 'seg-tune-row';

      const volSlider = document.createElement('input');
      volSlider.type = 'range';
      volSlider.className = 'seg-slider';
      volSlider.min = '0';
      volSlider.max = '100';
      volSlider.step = '1';
      volSlider.value = String(Math.max(0, Math.min(100, Number(seg.volume ?? 100))));

      const volVal = document.createElement('span');
      volVal.className = 'seg-tune-val';
      volVal.textContent = `${Math.round(Math.max(0, Math.min(100, Number(seg.volume ?? 100))))}%`;

      const spdSlider = document.createElement('input');
      spdSlider.type = 'range';
      spdSlider.className = 'seg-slider';
      spdSlider.min = '0.5';
      spdSlider.max = '2';
      spdSlider.step = '0.01';
      spdSlider.value = Number(seg.speed ?? 1).toFixed(2);

      const spdVal = document.createElement('span');
      spdVal.className = 'seg-tune-val';
      spdVal.textContent = `${Number(seg.speed ?? 1).toFixed(2)}×`;

      const spdPresetBtn = document.createElement('button');
      spdPresetBtn.type = 'button';
      spdPresetBtn.className = 'btn-speed-preset';
      spdPresetBtn.title = '按顺序切换倍速：0.5 / 1 / 1.5 / 2';
      spdPresetBtn.textContent = '倍速';

      const SEG_SPEED_PRESETS = [0.5, 1.0, 1.5, 2.0];

      function applySegSpeed(val) {
        invalidateActiveBuffer();
        seg.speed = Math.max(0.5, Math.min(2.0, Math.round(Number(val) * 100) / 100));
        spdSlider.value = seg.speed.toFixed(2);
        spdVal.textContent = `${seg.speed.toFixed(2)}×`;
        metaPill.textContent = `${fmtTime(getSegPlayDur(seg))} · ${Math.round(seg.volume ?? 100)}% · ${seg.speed.toFixed(2)}×`;
        saveMashups();
        updateHeaderState();
        renderPickerMenu();
      }

      volSlider.addEventListener('input', () => {
        invalidateActiveBuffer();
        seg.volume = Math.max(0, Math.min(100, Number(volSlider.value)));
        volVal.textContent = `${Math.round(seg.volume)}%`;
        metaPill.textContent = `${fmtTime(getSegPlayDur(seg))} · ${Math.round(seg.volume)}% · ${Number(seg.speed ?? 1).toFixed(2)}×`;
        saveMashups();
      });

      spdSlider.addEventListener('input', () => {
        applySegSpeed(spdSlider.value);
      });

      spdPresetBtn.addEventListener('click', () => {
        const curIdx = SEG_SPEED_PRESETS.findIndex(p => Math.abs(p - (Number(seg.speed) || 1)) < 0.01);
        const nextRate = SEG_SPEED_PRESETS[(curIdx + 1) % SEG_SPEED_PRESETS.length];
        applySegSpeed(nextRate);
      });

      const volField = document.createElement('label');
      volField.className = 'seg-tune-field';
      volField.append('音量', volSlider, volVal);

      const spdField = document.createElement('div');
      spdField.className = 'seg-tune-field';
      spdField.append('倍速', spdSlider, spdVal, spdPresetBtn);

      tuneRow.append(volField, spdField);

      rangeGrid.append(rStart, rEnd);
      card.append(top, rangeGrid, tuneRow);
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
    invalidateActiveBuffer();
    let m = getActiveMashup();
    if (!m) m = createMashup();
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

  let nameInputTimer = null;
  mashupNameInput.addEventListener('input', () => {
    const m = getActiveMashup();
    if (!m) return;
    m.name = mashupNameInput.value;
    mashupPickerLabel.textContent = m.name || '未命名拼好歌';
    if (nameInputTimer) clearTimeout(nameInputTimer);
    nameInputTimer = setTimeout(() => {
      nameInputTimer = null;
      saveMashups();
      renderPickerMenu();
    }, 180);
  });

  mashupNameInput.addEventListener('change', () => {
    if (nameInputTimer) {
      clearTimeout(nameInputTimer);
      nameInputTimer = null;
    }
    const m = getActiveMashup();
    if (!m) return;
    if (!m.name.trim()) {
      m.name = '未命名拼好歌';
      mashupNameInput.value = m.name;
    }
    saveMashups();
    renderAll();
  });

  mashupPlayAllBtn.addEventListener('click', () => playFullMashup(false));

  function stepAdjacent(step) {
    if (!isActiveSession) return false;
    if (playMode === 'single') {
      playAdjacentSegment(step);
      return true;
    }
    if (playMode === 'all') {
      playAdjacentMashup(step);
      return true;
    }
    return false;
  }

  window.BeydMashup = {
    isOpen: () => isOpen,
    isPlaying: () => isPlaying,
    hasActiveSession: () => isActiveSession,
    togglePlayPause,
    playPrev: () => stepAdjacent(-1),
    playNext: () => stepAdjacent(1),
    onSeekInput,
    onSeekCommit,
    open: () => setOpen(true),
    close: () => setOpen(false),
    stop: () => stopMashupPlay(true),
    stopIfPlaying: () => { if (isActiveSession) stopMashupPlay(false); },
    addSegment,
    refresh: () => { if (isOpen) renderAll(); }
  };

  if (bridge() && bridge().getActiveView && bridge().getActiveView() === 'mashup') {
    setOpen(true);
  }
})();
