(() => {
  'use strict';

  const STORAGE_FAV_KEY = 'genshinbgm_favorites_v1';
  const STORAGE_VOL_KEY = 'genshinbgm_volume_v1';
  const STORAGE_LOOP_KEY = 'genshinbgm_loop_v1';
  const STORAGE_SPEED_KEY = 'genshinbgm_speed_v1';
  const CHUNK_FRAMES = 375;
  const PAGE_SIZE = 150;
  const LOOP_MODES = ['list', 'shuffle', 'single', 'none'];
  const LOOP_LABELS = { list: '列表循环 ↻', shuffle: '乱序循环 ⇄', single: '单曲循环 ↺', none: '播完停止 →' };
  const LOOP_TITLES = { list: '循环模式：列表循环', shuffle: '循环模式：乱序循环', single: '循环模式：单曲循环', none: '循环模式：播完停止' };
  const SPEED_PRESETS = [0.5, 1.0, 1.5, 2.0];

  const TABS = [
    { key: 'all', name: '全部音乐', color: '#78b7f0' },
    { key: '探索音乐', name: '探索音乐', color: '#5eb8a6' },
    { key: '战斗音乐', name: '战斗音乐', color: '#de7d6b' },
    { key: '秘境音乐', name: '秘境音乐', color: '#9e8fd8' },
    { key: '剧情与过场', name: '剧情与过场', color: '#e5b869' },
    { key: '其他音乐', name: '其他音乐', color: '#78a4d8' },
    { key: '角色PV与演示', name: '角色PV与演示', color: '#d995c4' },
    { key: 'EP与单曲', name: 'EP与单曲', color: '#e2b07e' },
    { key: '未归类', name: '未归类', color: '#8f9cb2' },
    { key: '无专辑', name: '无专辑', color: '#9ab0a6' },
    { key: '重复音频', name: '重复音频', color: '#9c92b8' },
    { key: 'fav', name: '音乐收藏', color: '#e5b869' }
  ];

  const CAT_COLOR = {
    '探索音乐': '#5eb8a6',
    '战斗音乐': '#de7d6b',
    '秘境音乐': '#9e8fd8',
    '剧情与过场': '#e5b869',
    '其他音乐': '#78a4d8',
    '角色PV与演示': '#d995c4',
    'EP与单曲': '#e2b07e',
    '未归类': '#8f9cb2',
    '无专辑': '#9ab0a6',
    '重复音频': '#9c92b8'
  };

  // DOM 引用
  const totalBadge = document.getElementById('giTotalBadge');
  const searchInput = document.getElementById('giSearchInput');
  const clearSearchBtn = document.getElementById('giClearSearchBtn');
  const tabBar = document.getElementById('giTabBar');
  const filterAnchor = document.getElementById('giFilterAnchor');
  const filterToggleBtn = document.getElementById('giFilterToggleBtn');
  const filterBtnText = document.getElementById('giFilterBtnText');
  const filterPopover = document.getElementById('giFilterPopover');
  const resetFilterBtn = document.getElementById('giResetFilterBtn');
  const filterGroupsEl = document.getElementById('giFilterGroups');
  const trackListScroll = document.getElementById('giTrackListScroll');
  const neteaseBtn = document.getElementById('giNeteaseBtn');
  const metaFields = document.getElementById('giMetaFields');
  const playerCard = document.getElementById('giPlayerCard');
  const playerTitle = document.getElementById('giPlayerTitle');
  const playerState = document.getElementById('giPlayerState');
  const playPauseBtn = document.getElementById('giPlayPauseBtn');
  const prevBtn = document.getElementById('giPrevBtn');
  const stopBtn = document.getElementById('giStopBtn');
  const nextBtn = document.getElementById('giNextBtn');
  const loopBtn = document.getElementById('giLoopBtn');
  const seekBar = document.getElementById('giSeekBar');
  const curTimeEl = document.getElementById('giCurTime');
  const durTimeEl = document.getElementById('giDurTime');
  const volumeBar = document.getElementById('giVolumeBar');
  const volumeValEl = document.getElementById('giVolumeVal');
  const speedBar = document.getElementById('giSpeedBar');
  const speedValEl = document.getElementById('giSpeedVal');
  const speedPresetBtn = document.getElementById('giSpeedPresetBtn');

  if (!trackListScroll || !metaFields) return;

  const rawMeta = window.GENSHIN_BGM_META || { items: [] };
  const allTracks = (rawMeta.items || []).map(m => ({
    wemId: m.wemId,
    name: m.name || ('未命名曲目 ' + m.wemId),
    category: m.category || '未归类',
    region: m.region || '其他地区',
    durationMs: m.durationMs ?? 0,
    duration: (m.durationMs ?? 0) / 1000,
    codec: m.codec || '0xffff',
    codecLabel: m.codec === '0x8311' ? 'PTADPCM (0x8311)' : 'Wwise Vorbis (0xFFFF)',
    channels: m.channels || 2,
    sampleRate: m.sampleRate || 48000,
    internalName: m.internalName || '',
    album: m.album || '',
    composer: m.composer || '',
    arranger: m.arranger || '',
    orchestra: m.orchestra || '',
    songId: m.songId || null,
    songUrl: m.songUrl || '',
    description: m.description || '',
    maps: m.maps || '',
    cloudOnly: Boolean(m.cloudOnly),
    rawLoc: null,
    stream: null
  }));
  const trackByWemId = new Map(allTracks.map(t => [t.wemId, t]));

  function bridge() { return window.BeydPlayerBridge || null; }
  function isCloudMode() { const b = bridge(); return Boolean(b && b.getPlayMode && b.getPlayMode() === 'cloud'); }
  function getVisiblePool() {
    return isCloudMode()
      ? allTracks.filter(t => Boolean(t.songId))
      : allTracks.filter(t => !t.cloudOnly);
  }
  function toast(msg) { const b = bridge(); if (b && b.showToast) b.showToast(msg); }
  function copyText(label, val) { const b = bridge(); if (b && b.copyText) b.copyText(label, val); }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function readAscii(view, offset, len) {
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(offset + i));
    return s;
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function loadFavorites() {
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_FAV_KEY) || '[]');
      return new Set(Array.isArray(arr) ? arr.map(Number).filter(Number.isFinite) : []);
    } catch (_) {
      return new Set();
    }
  }
  function saveFavorites() {
    try {
      localStorage.setItem(STORAGE_FAV_KEY, JSON.stringify(Array.from(favorites)));
    } catch (_) {
      toast('收藏保存失败：浏览器存储空间不足或已禁用');
    }
  }

  const favorites = loadFavorites();
  const FILTER_OTHER = '未标注';
  const REGION_ORDER = ['蒙德', '璃月', '稻妻', '须弥', '枫丹', '纳塔', '挪德卡莱', '至冬', '其他地区'];
  const FILTER_DEFS = [
    { key: 'region', title: '地区', split: false },
    { key: 'album', title: '专辑', split: false },
    { key: 'composer', title: '作曲', split: true },
    { key: 'arranger', title: '编曲', split: true },
    { key: 'codecLabel', title: '编码格式', split: false }
  ];
  const selectedFilters = {
    region: new Set(),
    album: new Set(),
    composer: new Set(),
    arranger: new Set(),
    codecLabel: new Set()
  };
  const openFilterGroups = new Set(['region', 'codecLabel', 'album']);
  let filterOpen = false;
  let activeTab = 'all';
  let searchQuery = '';
  let filteredItems = [];
  let filteredOrder = [];
  let renderedCount = 0;
  let selectedWemId = allTracks.length > 0 ? allTracks[0].wemId : null;
  let dirLoaded = false;
  let indexedCount = 0;

  // 双引擎播放器（本地: Vorbis -> Ogg Blob <audio>, PTADPCM -> Web Audio; 云端: 网易云 MP3 <audio>）
  const oggAudio = new Audio();
  oggAudio.preload = 'metadata';
  if ('preservesPitch' in oggAudio) oggAudio.preservesPitch = false;
  const cloudAudio = new Audio();
  cloudAudio.preload = 'metadata';
  cloudAudio.referrerPolicy = 'no-referrer';
  if ('preservesPitch' in cloudAudio) cloudAudio.preservesPitch = false;
  let cloudTrackDuration = 0;
  let oggTrackDuration = 0;
  let currentObjectUrl = '';
  let activeEngine = 'none'; // 'none' | 'ogg' | 'ptadpcm' | 'cloud'
  let giGainNode = null;
  let activeSources = [];
  let isPlaying = false;
  let isPaused = false;
  let isSeeking = false;
  let playSession = 0;
  let nextFrameIdx = 0;
  let scheduledEndTime = 0;
  let playbackStartCtxTime = 0;
  let playbackStartSec = 0;
  let schedulerTimer = null;

  let playbackRate = 1.0;
  try {
    const ss = Number(localStorage.getItem(STORAGE_SPEED_KEY));
    if (Number.isFinite(ss) && ss >= 0.5 && ss <= 2.0) playbackRate = Math.round(ss * 100) / 100;
  } catch (_) {}

  try {
    const sv = localStorage.getItem(STORAGE_VOL_KEY);
    if (sv !== null && sv !== '') {
      const v = Number(sv);
      if (Number.isFinite(v)) volumeBar.value = String(Math.max(0, Math.min(100, v)));
    }
  } catch (_) {}
  volumeValEl.textContent = `${Math.round(Number(volumeBar.value))}%`;
  oggAudio.volume = Number(volumeBar.value) / 100;
  cloudAudio.volume = Number(volumeBar.value) / 100;
  speedBar.value = playbackRate.toFixed(2);
  speedValEl.textContent = `${playbackRate.toFixed(2)}×`;
  oggAudio.playbackRate = playbackRate;
  cloudAudio.playbackRate = playbackRate;

  let loopModeIdx = 0;
  try {
    const sl = localStorage.getItem(STORAGE_LOOP_KEY);
    const idx = LOOP_MODES.indexOf(sl);
    if (idx >= 0) loopModeIdx = idx;
  } catch (_) {}

  function getSelected() {
    return selectedWemId != null ? (trackByWemId.get(selectedWemId) || null) : null;
  }

  function getEffectiveDuration(t) {
    if (!t) return 0;
    if (activeEngine === 'cloud' && cloudAudio.dataset.wemId === String(t.wemId) && cloudTrackDuration > 0) {
      return cloudTrackDuration;
    }
    if (activeEngine === 'ogg' && oggAudio.dataset.wemId === String(t.wemId) && oggTrackDuration > 0) {
      return oggTrackDuration;
    }
    return t.duration || 0;
  }

  function setPlayerState(text, playingFlag) {
    playerState.textContent = text;
    playerState.classList.toggle('is-playing', Boolean(playingFlag));
  }

  function updatePlayBtnState() {
    playPauseBtn.textContent = isPlaying ? '⏸' : '▶';
    playPauseBtn.title = isPlaying ? '暂停' : '播放';
  }

  function revokeOggUrl() {
    if (currentObjectUrl) {
      try { URL.revokeObjectURL(currentObjectUrl); } catch (_) {}
      currentObjectUrl = '';
    }
  }

  function ensureGiGain(ctx) {
    if (!giGainNode || giGainNode.context !== ctx) {
      giGainNode = ctx.createGain();
      giGainNode.gain.value = Number(volumeBar.value) / 100;
      giGainNode.connect(ctx.destination);
    }
    return giGainNode;
  }

  function stopPlayback(resetPos) {
    playSession++;
    if (schedulerTimer) {
      clearTimeout(schedulerTimer);
      schedulerTimer = null;
    }
    for (const src of activeSources) {
      try { src.stop(); } catch (_) {}
      try { src.disconnect(); } catch (_) {}
    }
    activeSources = [];
    try { oggAudio.pause(); } catch (_) {}
    try { cloudAudio.pause(); } catch (_) {}
    isPlaying = false;
    isPaused = false;
    if (resetPos) {
      try { oggAudio.currentTime = 0; } catch (_) {}
      try { cloudAudio.currentTime = 0; } catch (_) {}
      nextFrameIdx = 0;
      playbackStartSec = 0;
      seekBar.value = '0';
      curTimeEl.textContent = '00:00';
      setPlayerState(isCloudMode() ? '已停止' : (dirLoaded ? '已停止' : '未关联目录'), false);
    }
    updatePlayBtnState();
  }

  function getCurrentPlaySec() {
    const t = getSelected();
    if (!t) return 0;
    if (activeEngine === 'cloud') {
      return Number.isFinite(cloudAudio.currentTime) ? cloudAudio.currentTime : 0;
    }
    if (activeEngine === 'ogg') {
      return Number.isFinite(oggAudio.currentTime) ? oggAudio.currentTime : 0;
    }
    const ctx = bridge() && bridge().ensureAudioCtx ? bridge().ensureAudioCtx() : null;
    if (!isPlaying || !ctx) return playbackStartSec;
    return Math.max(0, Math.min(t.duration, playbackStartSec + (ctx.currentTime - playbackStartCtxTime) * playbackRate));
  }

  function pickShuffleNextId() {
    if (filteredOrder.length === 0) return null;
    if (filteredOrder.length === 1) return filteredOrder[0];
    const pool = filteredOrder.filter(id => id !== selectedWemId);
    const list = pool.length > 0 ? pool : filteredOrder;
    return list[Math.floor(Math.random() * list.length)];
  }

  function handleTrackEnded() {
    const mode = LOOP_MODES[loopModeIdx];
    const t = getSelected();
    const canPlay = isCloudMode() ? Boolean(t && t.songId) : Boolean(t && t.rawLoc);
    if (mode === 'single' && canPlay) {
      startFromSec(0);
      return;
    }
    if (mode === 'shuffle' && filteredOrder.length > 0) {
      const nextId = pickShuffleNextId();
      if (nextId != null) selectAndPlay(nextId, true);
      return;
    }
    if (mode === 'list' && filteredOrder.length > 0) {
      const idx = filteredOrder.indexOf(selectedWemId);
      const nextId = filteredOrder[(idx + 1) % filteredOrder.length];
      selectAndPlay(nextId, true);
      return;
    }
    stopPlayback(true);
  }

  // 读取 AudioAssets/Music0..31.pck AKPK 索引（仅读文件头）
  async function indexFromAudioAssetsDir(audioDir) {
    stopPlayback(true);
    revokeOggUrl();
    oggAudio.removeAttribute('src');
    activeEngine = 'none';
    clearLocalStreams();

    const pckFiles = [];
    for await (const [name, handle] of audioDir.entries()) {
      if (handle.kind === 'file' && /^music\d+\.pck$/i.test(name)) {
        pckFiles.push(await handle.getFile());
      }
    }
    pckFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    let matched = 0;
    for (const file of pckFiles) {
      const hdrBuf = await file.slice(0, 28).arrayBuffer();
      if (hdrBuf.byteLength < 28) continue;
      const hdr = new DataView(hdrBuf);
      if (readAscii(hdr, 0, 4) !== 'AKPK') continue;
      const hdrSize = hdr.getUint32(4, true);
      const langSz = hdr.getUint32(12, true);
      const bnkSz = hdr.getUint32(16, true);
      const strmOff = 0x1c + langSz + bnkSz;
      const dv = new DataView(await file.slice(0, hdrSize + 8).arrayBuffer());
      if (strmOff + 4 > dv.byteLength) continue;
      const cnt = dv.getUint32(strmOff, true);
      for (let i = 0; i < cnt; i++) {
        const base = strmOff + 4 + i * 20;
        if (base + 20 > dv.byteLength) break;
        const id = dv.getUint32(base, true);
        const blk = dv.getUint32(base + 4, true);
        const sz = dv.getUint32(base + 8, true);
        const off = dv.getUint32(base + 12, true);
        const loc = { file, fileName: file.name, offset: off * blk, size: sz };
        let t = trackByWemId.get(id);
        if (!t) {
          t = {
            wemId: id,
            name: '未命名曲目 ' + id,
            category: '未归类',
            region: '其他地区',
            durationMs: 0,
            duration: 0,
            codec: '0xffff',
            codecLabel: 'Wwise Vorbis (0xFFFF)',
            channels: 2,
            sampleRate: 48000,
            internalName: '',
            album: '',
            composer: '',
            arranger: '',
            orchestra: '',
            songUrl: '',
            description: '',
            maps: '',
            rawLoc: loc,
            stream: null,
            songId: null,
            cloudOnly: false,
            isDynamic: true
          };
          allTracks.push(t);
          trackByWemId.set(id, t);
          matched++;
        } else if (!t.rawLoc) {
          t.rawLoc = loc;
          matched++;
        }
      }
    }

    dirLoaded = matched > 0;
    indexedCount = matched;
    renderFilterPanel();
    renderList();
    renderMeta();
    setPlayerState(dirLoaded ? '已就绪' : '未关联目录', false);
    return matched;
  }

  function clearLocalStreams() {
    for (let i = allTracks.length - 1; i >= 0; i--) {
      const t = allTracks[i];
      if (t.isDynamic) {
        trackByWemId.delete(t.wemId);
        allTracks.splice(i, 1);
      } else {
        t.rawLoc = null;
        t.stream = null;
        if (t.durationMs > 0) t.duration = t.durationMs / 1000;
      }
    }
    dirLoaded = false;
    indexedCount = 0;
  }

  async function resolvePtadpcmStream(t) {
    if (t.stream) return t.stream;
    const loc = t.rawLoc;
    const readLen = Math.min(1024, loc.size || 1024, loc.file.size - loc.offset);
    if (readLen < 44) return null;
    const dv = new DataView(await loc.file.slice(loc.offset, loc.offset + readLen).arrayBuffer());
    if (readAscii(dv, 0, 4) !== 'RIFF' || readAscii(dv, 8, 4) !== 'WAVE') return null;
    let pos = 12, formatTag = 0, channels = 0, sampleRate = 0, blockAlign = 0, bps = 0, dataOff = -1, dataSize = 0;
    while (pos + 8 <= dv.byteLength) {
      const cid = readAscii(dv, pos, 4);
      const csz = dv.getUint32(pos + 4, true);
      if (cid === 'fmt ' && pos + 24 <= dv.byteLength) {
        formatTag = dv.getUint16(pos + 8, true);
        channels = dv.getUint16(pos + 10, true);
        sampleRate = dv.getUint32(pos + 12, true);
        blockAlign = dv.getUint16(pos + 20, true);
        bps = dv.getUint16(pos + 22, true);
      } else if (cid === 'data') {
        dataOff = loc.offset + pos + 8;
        dataSize = csz;
        break;
      }
      pos += 8 + csz + (csz & 1);
    }
    if (formatTag !== 0x8311 || bps !== 4 || channels <= 0 || blockAlign <= 0 || sampleRate <= 0 || dataOff < 0) return null;
    const frameSize = blockAlign / channels;
    const samplesPerFrame = 2 + (frameSize - 5) * 2;
    const totalFrames = Math.floor(dataSize / blockAlign);
    if (totalFrames <= 0) return null;
    const duration = (totalFrames * samplesPerFrame) / sampleRate;
    t.stream = { file: loc.file, fileName: loc.fileName, channels, sampleRate, blockAlign, frameSize, samplesPerFrame, dataOff, dataSize, totalFrames, duration };
    t.duration = duration;
    return t.stream;
  }

  async function schedulePtadpcmChunk(session) {
    const t = getSelected();
    const b = bridge();
    if (!isPlaying || session !== playSession || !t || !t.stream || !b) return;
    const s = t.stream;
    const ctx = b.ensureAudioCtx();
    const gain = ensureGiGain(ctx);

    try {
      if (scheduledEndTime - ctx.currentTime < 1.5 && nextFrameIdx < s.totalFrames) {
        const framesToRead = Math.min(CHUNK_FRAMES, s.totalFrames - nextFrameIdx);
        const startByte = s.dataOff + nextFrameIdx * s.blockAlign;
        const rawBuf = await s.file.slice(startByte, startByte + framesToRead * s.blockAlign).arrayBuffer();
        if (!isPlaying || session !== playSession) return;
        const bytes = new Uint8Array(rawBuf);
        const audioBuf = ctx.createBuffer(s.channels, framesToRead * s.samplesPerFrame, s.sampleRate);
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
        src.playbackRate.value = playbackRate;
        src.connect(gain);
        const startAt = Math.max(scheduledEndTime, ctx.currentTime + 0.02);
        src.start(startAt);
        activeSources.push(src);
        src.onended = () => {
          try { src.disconnect(); } catch (_) {}
          const idx = activeSources.indexOf(src);
          if (idx >= 0) activeSources.splice(idx, 1);
          if (session === playSession && nextFrameIdx >= s.totalFrames && activeSources.length === 0) {
            handleTrackEnded();
          }
        };
        scheduledEndTime = startAt + (audioBuf.duration / playbackRate);
        nextFrameIdx += framesToRead;
      }
    } catch (_) {
      if (session !== playSession) return;
      stopPlayback(false);
      setPlayerState('读取失败', false);
      toast('本地音频读取失败，请重新选择游戏目录');
      return;
    }

    const cur = getCurrentPlaySec();
    if (!isSeeking && t.duration > 0) {
      seekBar.value = String(Math.round((cur / t.duration) * 1000));
    }
    curTimeEl.textContent = fmtTime(cur);
    schedulerTimer = setTimeout(() => schedulePtadpcmChunk(session), 100);
  }

  async function startCloudFromSec(sec) {
    const t = getSelected();
    if (!t || !t.songId) {
      setPlayerState('无云端音源', false);
      toast('该曲目暂无网易云链接');
      return;
    }
    stopPlayback(false);
    activeEngine = 'cloud';
    const mySession = playSession;
    const url = `https://music.163.com/song/media/outer/url?id=${t.songId}.mp3`;
    const sameSrc = cloudAudio.dataset.wemId === String(t.wemId) && cloudAudio.src;
    const targetSec = Number.isFinite(sec) && sec > 0 ? sec : 0;
    if (!sameSrc) {
      cloudTrackDuration = 0;
      durTimeEl.textContent = fmtTime(t.duration);
      cloudAudio.dataset.wemId = String(t.wemId);
      cloudAudio.src = url;
      cloudAudio.load();
    }
    cloudAudio.volume = Number(volumeBar.value) / 100;
    cloudAudio.playbackRate = playbackRate;
    seekBar.disabled = false;
    setPlayerState('加载中…', false);
    if (targetSec > 0) {
      if (!sameSrc && cloudAudio.readyState < 1) {
        cloudAudio.addEventListener('loadedmetadata', () => {
          if (mySession === playSession && isCloudMode()) {
            try { cloudAudio.currentTime = targetSec; } catch (_) {}
          }
        }, { once: true });
      } else {
        try { cloudAudio.currentTime = targetSec; } catch (_) {}
      }
    }
    try {
      await cloudAudio.play();
      if (mySession !== playSession || !isCloudMode()) { try { cloudAudio.pause(); } catch (_) {} return; }
      isPlaying = true;
      isPaused = false;
      updatePlayBtnState();
      setPlayerState('播放中', true);
    } catch (err) {
      if (mySession !== playSession || !isCloudMode() || (err && err.name === 'AbortError')) return;
      isPlaying = false;
      isPaused = false;
      updatePlayBtnState();
      setPlayerState('加载失败', false);
      toast('云端音源无法播放，可点右侧「打开网易云发布页」试听');
    }
  }

  async function startFromSec(sec) {
    if (isCloudMode()) {
      await startCloudFromSec(sec);
      return;
    }
    const t = getSelected();
    if (!t) return;
    if (!t.rawLoc) {
      setPlayerState('未关联目录', false);
      toast('请先选择原神游戏目录（含 AudioAssets）');
      return;
    }

    stopPlayback(false);
    const mySession = playSession;

    // 探测真实编码（以文件头为准）
    let codecTag = t.codec === '0x8311' ? 0x8311 : 0xffff;
    try {
      const probe = new DataView(await t.rawLoc.file.slice(t.rawLoc.offset, t.rawLoc.offset + 32).arrayBuffer());
      if (probe.byteLength >= 22 && readAscii(probe, 12, 4) === 'fmt ') {
        codecTag = probe.getUint16(20, true);
        t.codec = codecTag === 0x8311 ? '0x8311' : '0xffff';
        t.codecLabel = codecTag === 0x8311 ? 'PTADPCM (0x8311)' : 'Wwise Vorbis (0xFFFF)';
      }
    } catch (_) {}

    if (mySession !== playSession) return;

    if (codecTag === 0xffff) {
      activeEngine = 'ogg';
      const sameTrack = oggAudio.dataset.wemId === String(t.wemId) && currentObjectUrl;
      if (!sameTrack) {
        if (!window.Ww2Ogg) {
          setPlayerState('缺少解码器', false);
          toast('未加载 Vorbis 重封装模块');
          return;
        }
        setPlayerState('正在转码…', false);
        try {
          const wemBuf = await t.rawLoc.file.slice(t.rawLoc.offset, t.rawLoc.offset + t.rawLoc.size).arrayBuffer();
          if (mySession !== playSession) return;
          const oggBytes = window.Ww2Ogg.convertWemToOgg(new Uint8Array(wemBuf));
          revokeOggUrl();
          oggTrackDuration = 0;
          currentObjectUrl = URL.createObjectURL(new Blob([oggBytes], { type: 'audio/ogg' }));
          oggAudio.dataset.wemId = String(t.wemId);
          oggAudio.src = currentObjectUrl;
          oggAudio.load();
        } catch (err) {
          if (mySession !== playSession) return;
          setPlayerState('解析失败', false);
          toast('Wwise Vorbis 解析失败：' + (err ? err.message : String(err)));
          return;
        }
      }

      oggAudio.volume = Number(volumeBar.value) / 100;
      oggAudio.playbackRate = playbackRate;
      seekBar.disabled = false;
      const targetSec = Number.isFinite(sec) && sec > 0 ? sec : 0;
      if (targetSec > 0) {
        if (!sameTrack && oggAudio.readyState < 1) {
          oggAudio.addEventListener('loadedmetadata', () => {
            if (mySession === playSession && activeEngine === 'ogg') {
              try { oggAudio.currentTime = targetSec; } catch (_) {}
            }
          }, { once: true });
        } else {
          try { oggAudio.currentTime = targetSec; } catch (_) {}
        }
      }

      try {
        await oggAudio.play();
        if (mySession !== playSession) { try { oggAudio.pause(); } catch (_) {} return; }
        isPlaying = true;
        isPaused = false;
        updatePlayBtnState();
        setPlayerState('播放中', true);
      } catch (err) {
        if (mySession !== playSession || (err && err.name === 'AbortError')) return;
        setPlayerState('播放失败', false);
        toast('浏览器无法解码该音频：' + (err ? err.message : String(err)));
      }
      return;
    }

    // PTADPCM (0x8311)
    activeEngine = 'ptadpcm';
    const b = bridge();
    if (!b) return;
    const ctx = b.ensureAudioCtx();
    if (ctx.state === 'suspended') await ctx.resume();
    const s = await resolvePtadpcmStream(t);
    if (mySession !== playSession) return;
    if (!s) {
      setPlayerState('解析失败', false);
      toast('无法解析该 PTADPCM 音频');
      return;
    }

    const clamped = Math.max(0, Math.min(s.duration, sec));
    const frameRate = s.sampleRate / s.samplesPerFrame;
    nextFrameIdx = Math.min(s.totalFrames, Math.floor(clamped * frameRate));
    playbackStartSec = nextFrameIdx / frameRate;
    playbackStartCtxTime = ctx.currentTime;
    scheduledEndTime = ctx.currentTime;
    isPlaying = true;
    isPaused = false;
    updatePlayBtnState();
    seekBar.disabled = false;
    durTimeEl.textContent = fmtTime(s.duration);
    setPlayerState('播放中', true);
    schedulePtadpcmChunk(mySession);
  }

  // 筛选
  function getTrackFilterValues(t, def) {
    const raw = (t[def.key] || '').trim();
    if (!raw) return [FILTER_OTHER];
    if (!def.split) return [raw];
    const parts = raw.split(/\s*\/\s*/).map(s => s.trim()).filter(Boolean);
    return parts.length > 0 ? parts : [FILTER_OTHER];
  }

  function getActiveFilterCount() {
    let total = 0;
    for (const def of FILTER_DEFS) total += selectedFilters[def.key].size;
    return total;
  }

  function matchFilters(t) {
    for (const def of FILTER_DEFS) {
      const sel = selectedFilters[def.key];
      if (sel.size === 0) continue;
      if (!getTrackFilterValues(t, def).some(v => sel.has(v))) return false;
    }
    return true;
  }

  function setFilterOpen(open) {
    filterOpen = Boolean(open);
    filterPopover.hidden = !filterOpen;
    filterToggleBtn.setAttribute('aria-expanded', String(filterOpen));
    filterToggleBtn.classList.toggle('is-active', filterOpen || getActiveFilterCount() > 0);
  }

  function renderFilterPanel() {
    const count = getActiveFilterCount();
    filterBtnText.textContent = count > 0 ? `筛选 · ${count}` : '筛选';
    filterToggleBtn.classList.toggle('is-active', filterOpen || count > 0);
    resetFilterBtn.disabled = count === 0;

    filterGroupsEl.innerHTML = '';
    const pool = getVisiblePool();
    for (const def of FILTER_DEFS) {
      if (isCloudMode() && def.key === 'codecLabel') continue;
      const counter = new Map();
      for (const t of pool) {
        for (const val of getTrackFilterValues(t, def)) {
          counter.set(val, (counter.get(val) || 0) + 1);
        }
      }
      const list = Array.from(counter.entries())
        .sort((a, b) => {
          if (def.key === 'region') {
            const ia = REGION_ORDER.indexOf(a[0]);
            const ib = REGION_ORDER.indexOf(b[0]);
            if (ia !== -1 || ib !== -1) {
              return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
            }
          }
          if (a[0] === FILTER_OTHER) return 1;
          if (b[0] === FILTER_OTHER) return -1;
          return b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN');
        })
        .map(([val]) => val);
      if (def.key === 'region' && !list.includes('至冬')) {
        const otherIdx = list.indexOf('其他地区');
        if (otherIdx !== -1) list.splice(otherIdx, 0, '至冬');
        else list.push('至冬');
      }

      const group = document.createElement('div');
      const isOpen = openFilterGroups.has(def.key);
      group.className = 'filter-group' + (isOpen ? '' : ' is-collapsed');
      const sel = selectedFilters[def.key];

      const headBtn = document.createElement('button');
      headBtn.type = 'button';
      headBtn.className = 'filter-group-head';
      headBtn.innerHTML = `
        <span class="filter-group-caret">${isOpen ? '▾' : '▸'}</span>
        <span>${def.title}</span>
        ${sel.size > 0 ? `<span class="filter-group-count">已选 ${sel.size}</span>` : ''}
      `;
      headBtn.addEventListener('click', () => {
        const collapsed = openFilterGroups.has(def.key);
        if (collapsed) openFilterGroups.delete(def.key);
        else openFilterGroups.add(def.key);
        group.classList.toggle('is-collapsed', collapsed);
        const caret = headBtn.querySelector('.filter-group-caret');
        if (caret) caret.textContent = collapsed ? '▸' : '▾';
      });

      const chips = document.createElement('div');
      chips.className = 'filter-chips';
      for (const val of list) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'filter-chip' + (sel.has(val) ? ' is-selected' : '');
        chip.textContent = val;
        chip.title = val;
        chip.addEventListener('click', () => {
          if (sel.has(val)) sel.delete(val);
          else sel.add(val);
          renderFilterPanel();
          renderList();
        });
        chips.appendChild(chip);
      }

      group.appendChild(headBtn);
      group.appendChild(chips);
      filterGroupsEl.appendChild(group);
    }
  }

  function matchTab(t, tabKey) {
    if (tabKey === 'all') return true;
    if (tabKey === 'fav') return favorites.has(t.wemId);
    return t.category === tabKey;
  }

  function matchQuery(t, q) {
    if (!q) return true;
    const low = q.toLowerCase();
    return (
      t.name.toLowerCase().includes(low) ||
      t.internalName.toLowerCase().includes(low) ||
      String(t.wemId).includes(low) ||
      t.album.toLowerCase().includes(low) ||
      t.region.toLowerCase().includes(low) ||
      t.category.toLowerCase().includes(low) ||
      t.description.toLowerCase().includes(low) ||
      t.maps.toLowerCase().includes(low) ||
      t.composer.toLowerCase().includes(low) ||
      t.arranger.toLowerCase().includes(low)
    );
  }

  function renderTabs() {
    const q = searchQuery.trim();
    const pool = getVisiblePool();
    const counts = { all: pool.length, fav: 0 };
    for (const t of pool) {
      counts[t.category] = (counts[t.category] || 0) + 1;
      if (favorites.has(t.wemId)) counts.fav++;
    }

    tabBar.innerHTML = '';
    for (const tab of TABS) {
      if (tab.key !== 'all' && tab.key !== 'fav' && !counts[tab.key]) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.setAttribute('aria-selected', String(activeTab === tab.key));
      btn.className = 'tab-btn' + (activeTab === tab.key ? ' is-active' : '');
      btn.style.setProperty('--tab-color', tab.color);
      const nameSpan = document.createElement('span');
      nameSpan.textContent = tab.name;
      const countSpan = document.createElement('span');
      countSpan.className = 'tab-count';
      countSpan.dataset.tabKey = tab.key;
      countSpan.textContent = String(counts[tab.key] || 0);
      btn.appendChild(nameSpan);
      btn.appendChild(countSpan);
      btn.addEventListener('click', () => {
        activeTab = tab.key;
        renderList();
      });
      tabBar.appendChild(btn);
    }

    totalBadge.textContent = (q || getActiveFilterCount() > 0)
      ? `匹配 ${filteredItems.length} 首`
      : `共 ${filteredItems.length} 首`;
  }

  function createRow(t) {
    const isFav = favorites.has(t.wemId);
    const catColor = CAT_COLOR[t.category] || '#78a4d8';
    const row = document.createElement('div');
    row.className = 'track-row' + (t.wemId === selectedWemId ? ' is-active' : '');
    row.dataset.wemId = String(t.wemId);
    row.style.setProperty('--row-color', catColor);

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'fav-btn' + (isFav ? ' is-fav' : '');
    favBtn.title = isFav ? '取消收藏' : '收藏这首音乐';
    favBtn.textContent = isFav ? '★' : '☆';
    favBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const added = !favorites.has(t.wemId);
      if (added) {
        favorites.add(t.wemId);
        toast(`已收藏：${t.name}`);
      } else {
        favorites.delete(t.wemId);
        toast(`已取消收藏：${t.name}`);
      }
      saveFavorites();
      favBtn.classList.toggle('is-fav', added);
      favBtn.title = added ? '取消收藏' : '收藏这首音乐';
      favBtn.textContent = added ? '★' : '☆';
      const favCountEl = tabBar.querySelector('.tab-count[data-tab-key="fav"]');
      if (favCountEl) favCountEl.textContent = String(favorites.size);
      if (activeTab === 'fav') {
        renderList();
      }
    });

    const subText = t.album || (t.region !== '其他地区' ? t.region : '');
    const subHtml = subText ? `<span class="track-album" title="${escapeHtml(subText)}">${escapeHtml(subText)}</span>` : '';
    const main = document.createElement('div');
    main.className = 'track-main';
    main.innerHTML = `<span class="track-name" title="${escapeHtml(t.name)}">${escapeHtml(t.name)}</span>${subHtml}`;

    const metaInline = document.createElement('div');
    metaInline.className = 'track-inline';
    metaInline.innerHTML = `
      <span class="track-id">${escapeHtml(t.cloudOnly ? '仅云端' : String(t.wemId))}</span>
      <span class="track-dur">${escapeHtml(fmtTime(t.duration))}</span>
      <span class="track-cat-pill" style="--cat-color: ${catColor}">${escapeHtml(t.category)}</span>
      <span class="track-order">${escapeHtml(t.region === '其他地区' ? '—' : t.region)}</span>
    `;

    row.appendChild(favBtn);
    row.appendChild(main);
    row.appendChild(metaInline);
    row.addEventListener('click', () => {
      selectAndPlay(t.wemId, isCloudMode() ? Boolean(t.songId) : Boolean(t.rawLoc));
    });
    return row;
  }

  function appendMoreRows(targetCount) {
    const oldSentinel = trackListScroll.querySelector('.sfx-load-more');
    if (oldSentinel) oldSentinel.remove();
    const limit = Math.min(filteredItems.length, targetCount);
    const frag = document.createDocumentFragment();
    while (renderedCount < limit) {
      frag.appendChild(createRow(filteredItems[renderedCount]));
      renderedCount++;
    }
    trackListScroll.appendChild(frag);
    if (renderedCount < filteredItems.length) {
      const more = document.createElement('div');
      more.className = 'sfx-load-more';
      more.textContent = `向下滚动加载更多（已显示 ${renderedCount} / ${filteredItems.length}）`;
      trackListScroll.appendChild(more);
    }
  }

  function renderList() {
    const q = searchQuery.trim();
    const pool = getVisiblePool();
    filteredItems = pool.filter(t => matchTab(t, activeTab) && matchFilters(t) && matchQuery(t, q));
    filteredOrder = filteredItems.map(t => t.wemId);
    renderTabs();

    trackListScroll.innerHTML = '';
    renderedCount = 0;

    if (filteredItems.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = activeTab === 'fav'
        ? '还没有收藏的本体音乐，点击任意曲目左侧的 ☆ 即可收藏。'
        : '没有找到匹配的曲目，换个关键词或筛选条件试试。';
      trackListScroll.appendChild(empty);
      return;
    }

    appendMoreRows(PAGE_SIZE);
  }

  function renderMeta() {
    const t = getSelected();
    metaFields.innerHTML = '';
    if (!t) {
      neteaseBtn.hidden = true;
      playerTitle.textContent = '请选择曲目';
      durTimeEl.textContent = '00:00';
      return;
    }

    if (t.songUrl && /^https:\/\//i.test(t.songUrl)) {
      neteaseBtn.href = t.songUrl;
      neteaseBtn.hidden = false;
    } else {
      neteaseBtn.removeAttribute('href');
      neteaseBtn.hidden = true;
    }

    const isCloud = isCloudMode();
    const pkgFile = t.cloudOnly ? '仅云端（无本地音频）' : (t.rawLoc ? t.rawLoc.fileName : (dirLoaded ? '未匹配' : '未关联游戏目录'));
    const effDur = getEffectiveDuration(t);
    const fields = [
      { label: '曲目名称', value: t.name, mono: false },
      { label: 'WEM ID', value: t.cloudOnly ? '仅云端' : String(t.wemId), mono: !t.cloudOnly },
      { label: '分类', value: t.category, mono: false },
      { label: '所属地区', value: t.region || '—', mono: false },
      { label: '时长', value: fmtTime(effDur), mono: true },
      { label: '专辑', value: t.album || '—', mono: false },
      { label: '场景说明', value: t.description || '—', mono: false, multiline: true },
      { label: '相关地图', value: t.maps || '—', mono: false, multiline: true },
      { label: '作曲', value: t.composer || '—', mono: false },
      { label: '编曲', value: t.arranger || '—', mono: false },
      { label: '乐队', value: t.orchestra || '—', mono: false },
      { label: '音频格式', value: isCloud ? '网易云公开云端音源 (MP3)' : `${t.codecLabel} · ${t.channels}ch · ${t.sampleRate} Hz`, mono: !isCloud },
      { label: '音乐包文件名', value: pkgFile, mono: true },
      { label: '内部名称', value: t.internalName || '—', mono: true }
    ];

    for (const f of fields) {
      const row = document.createElement('div');
      row.className = 'meta-row' + (f.multiline ? ' is-multiline' : '');

      const left = document.createElement('div');
      left.className = 'meta-left';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'copy-btn';
      copyBtn.title = '复制' + f.label;
      copyBtn.textContent = '⧉';
      copyBtn.addEventListener('click', () => copyText(f.label, f.value));

      const labelEl = document.createElement('span');
      labelEl.className = 'meta-label';
      labelEl.textContent = f.label;

      left.appendChild(copyBtn);
      left.appendChild(labelEl);

      const valueEl = document.createElement('span');
      valueEl.className = 'meta-value' + (f.mono ? ' is-mono' : '');
      valueEl.title = f.value;
      valueEl.textContent = f.value;

      row.appendChild(left);
      row.appendChild(valueEl);
      metaFields.appendChild(row);
    }

    if (playerCard) {
      playerCard.style.setProperty('--theme-color', CAT_COLOR[t.category] || '#78b7f0');
    }
    playerTitle.textContent = t.name;
    durTimeEl.textContent = fmtTime(effDur);
    seekBar.disabled = isCloud ? !t.songId : !t.rawLoc;
  }

  function highlightActiveRow() {
    const prev = trackListScroll.querySelector('.track-row.is-active');
    if (prev) prev.classList.remove('is-active');
    const idx = filteredOrder.indexOf(selectedWemId);
    if (idx >= renderedCount) appendMoreRows(idx + 30);
    const cur = trackListScroll.querySelector(`.track-row[data-wem-id="${selectedWemId}"]`);
    if (cur) {
      cur.classList.add('is-active');
      return cur;
    }
    return null;
  }

  function selectAndPlay(wemId, autoPlay) {
    selectedWemId = wemId;
    const row = highlightActiveRow();
    if (row) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    renderMeta();
    stopPlayback(true);
    if (autoPlay) startFromSec(0);
  }

  function applyLoopBtn() {
    const mode = LOOP_MODES[loopModeIdx];
    loopBtn.textContent = LOOP_LABELS[mode];
    loopBtn.title = LOOP_TITLES[mode];
    loopBtn.classList.toggle('is-active', mode !== 'none');
  }

  function applyPlaybackRate(rate, reanchor) {
    const clamped = Math.max(0.5, Math.min(2.0, Math.round(Number(rate) * 100) / 100));
    const curPos = (isPlaying && activeEngine === 'ptadpcm') ? getCurrentPlaySec() : null;
    playbackRate = clamped;
    speedBar.value = clamped.toFixed(2);
    speedValEl.textContent = `${clamped.toFixed(2)}×`;
    oggAudio.playbackRate = clamped;
    cloudAudio.playbackRate = clamped;
    try { localStorage.setItem(STORAGE_SPEED_KEY, String(clamped)); } catch (_) {}
    if (reanchor && curPos !== null && isPlaying && activeEngine === 'ptadpcm') {
      startFromSec(curPos);
    }
  }

  // 事件绑定
  trackListScroll.addEventListener('scroll', () => {
    if (renderedCount >= filteredItems.length) return;
    if (trackListScroll.scrollTop + trackListScroll.clientHeight >= trackListScroll.scrollHeight - 240) {
      appendMoreRows(renderedCount + PAGE_SIZE);
    }
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    clearSearchBtn.hidden = searchQuery.length === 0;
    renderList();
  });

  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    clearSearchBtn.hidden = true;
    renderList();
    searchInput.focus();
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && filteredOrder.length > 0) {
      e.preventDefault();
      const target = trackByWemId.get(filteredOrder[0]);
      selectAndPlay(filteredOrder[0], target ? (isCloudMode() ? Boolean(target.songId) : Boolean(target.rawLoc)) : false);
    }
  });

  filterToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setFilterOpen(!filterOpen);
  });
  filterPopover.addEventListener('click', (e) => e.stopPropagation());
  resetFilterBtn.addEventListener('click', () => {
    for (const def of FILTER_DEFS) selectedFilters[def.key].clear();
    renderFilterPanel();
    renderList();
  });
  document.addEventListener('click', () => {
    if (filterOpen) setFilterOpen(false);
  });

  playPauseBtn.addEventListener('click', () => {
    const t = getSelected();
    if (!t) return;
    if (isPlaying) {
      const cur = getCurrentPlaySec();
      stopPlayback(false);
      playbackStartSec = cur;
      isPaused = true;
      curTimeEl.textContent = fmtTime(cur);
      setPlayerState('已暂停', false);
    } else {
      startFromSec(isPaused ? playbackStartSec : 0);
    }
  });

  stopBtn.addEventListener('click', () => stopPlayback(true));

  prevBtn.addEventListener('click', () => {
    if (filteredOrder.length === 0) return;
    let nextId;
    if (LOOP_MODES[loopModeIdx] === 'shuffle') {
      nextId = pickShuffleNextId();
      if (nextId == null) return;
    } else {
      const idx = filteredOrder.indexOf(selectedWemId);
      const prevIdx = idx <= 0 ? filteredOrder.length - 1 : idx - 1;
      nextId = filteredOrder[prevIdx];
    }
    const target = trackByWemId.get(nextId);
    selectAndPlay(nextId, target ? (isCloudMode() ? Boolean(target.songId) : Boolean(target.rawLoc)) : false);
  });

  nextBtn.addEventListener('click', () => {
    if (filteredOrder.length === 0) return;
    let nextId;
    if (LOOP_MODES[loopModeIdx] === 'shuffle') {
      nextId = pickShuffleNextId();
      if (nextId == null) return;
    } else {
      const idx = filteredOrder.indexOf(selectedWemId);
      const nextIdx = (idx + 1) % filteredOrder.length;
      nextId = filteredOrder[nextIdx];
    }
    const target = trackByWemId.get(nextId);
    selectAndPlay(nextId, target ? (isCloudMode() ? Boolean(target.songId) : Boolean(target.rawLoc)) : false);
  });

  loopBtn.addEventListener('click', () => {
    loopModeIdx = (loopModeIdx + 1) % LOOP_MODES.length;
    applyLoopBtn();
    try { localStorage.setItem(STORAGE_LOOP_KEY, LOOP_MODES[loopModeIdx]); } catch (_) {}
    toast(LOOP_TITLES[LOOP_MODES[loopModeIdx]]);
  });

  volumeBar.addEventListener('input', () => {
    const vol = Number(volumeBar.value) / 100;
    volumeValEl.textContent = `${Math.round(Number(volumeBar.value))}%`;
    if (giGainNode) giGainNode.gain.value = vol;
    oggAudio.volume = vol;
    cloudAudio.volume = vol;
    try { localStorage.setItem(STORAGE_VOL_KEY, volumeBar.value); } catch (_) {}
  });

  speedBar.addEventListener('input', () => {
    const clamped = Math.max(0.5, Math.min(2.0, Math.round(Number(speedBar.value) * 100) / 100));
    if (isPlaying && activeEngine === 'ptadpcm') speedValEl.textContent = `${clamped.toFixed(2)}×`;
    else applyPlaybackRate(clamped, false);
  });
  speedBar.addEventListener('change', () => applyPlaybackRate(speedBar.value, true));
  speedPresetBtn.addEventListener('click', () => {
    const curIdx = SPEED_PRESETS.findIndex(p => Math.abs(p - playbackRate) < 0.01);
    const nextRate = SPEED_PRESETS[(curIdx + 1) % SPEED_PRESETS.length];
    applyPlaybackRate(nextRate, true);
    toast(`播放倍速：${nextRate.toFixed(2)}×`);
  });

  seekBar.addEventListener('input', () => {
    isSeeking = true;
    const t = getSelected();
    if (!t) return;
    curTimeEl.textContent = fmtTime((Number(seekBar.value) / 1000) * getEffectiveDuration(t));
  });
  seekBar.addEventListener('change', () => {
    isSeeking = false;
    const t = getSelected();
    if (!t || (isCloudMode() ? !t.songId : !t.rawLoc)) return;
    const dur = getEffectiveDuration(t);
    const target = (Number(seekBar.value) / 1000) * dur;
    if (isPlaying) {
      startFromSec(target);
    } else {
      playbackStartSec = target;
      if (activeEngine === 'ogg') { try { oggAudio.currentTime = target; } catch (_) {} }
      if (activeEngine === 'cloud') { try { cloudAudio.currentTime = target; } catch (_) {} }
      isPaused = true;
      curTimeEl.textContent = fmtTime(target);
      setPlayerState('已暂停', false);
    }
  });

  // Ogg <audio> 事件
  oggAudio.addEventListener('loadedmetadata', () => {
    if (activeEngine !== 'ogg') return;
    const t = getSelected();
    if (!t || oggAudio.dataset.wemId !== String(t.wemId)) return;
    if (Number.isFinite(oggAudio.duration) && oggAudio.duration > 0) {
      oggTrackDuration = oggAudio.duration;
      durTimeEl.textContent = fmtTime(oggTrackDuration);
    }
  });
  oggAudio.addEventListener('timeupdate', () => {
    if (activeEngine !== 'ogg' || isSeeking) return;
    const t = getSelected();
    if (!t || oggAudio.dataset.wemId !== String(t.wemId)) return;
    const cur = oggAudio.currentTime || 0;
    const dur = getEffectiveDuration(t);
    curTimeEl.textContent = fmtTime(cur);
    if (dur > 0) seekBar.value = String(Math.round((cur / dur) * 1000));
  });
  oggAudio.addEventListener('playing', () => {
    if (activeEngine === 'ogg') {
      isPlaying = true;
      isPaused = false;
      updatePlayBtnState();
      setPlayerState('播放中', true);
    }
  });
  oggAudio.addEventListener('ended', () => {
    if (activeEngine === 'ogg') handleTrackEnded();
  });
  oggAudio.addEventListener('error', () => {
    if (activeEngine !== 'ogg') return;
    const t = getSelected();
    if (!t || oggAudio.dataset.wemId !== String(t.wemId)) return;
    isPlaying = false;
    isPaused = false;
    updatePlayBtnState();
    setPlayerState('解码失败', false);
    toast('本地 Ogg Vorbis 播放失败');
  });

  // 云端 <audio> 事件
  cloudAudio.addEventListener('loadedmetadata', () => {
    if (activeEngine !== 'cloud') return;
    const t = getSelected();
    if (!t || cloudAudio.dataset.wemId !== String(t.wemId)) return;
    if (Number.isFinite(cloudAudio.duration) && cloudAudio.duration > 0) {
      cloudTrackDuration = cloudAudio.duration;
      durTimeEl.textContent = fmtTime(cloudTrackDuration);
    }
  });
  cloudAudio.addEventListener('timeupdate', () => {
    if (activeEngine !== 'cloud' || isSeeking) return;
    const t = getSelected();
    if (!t || cloudAudio.dataset.wemId !== String(t.wemId)) return;
    const cur = cloudAudio.currentTime || 0;
    const dur = getEffectiveDuration(t);
    curTimeEl.textContent = fmtTime(cur);
    if (dur > 0) seekBar.value = String(Math.round((cur / dur) * 1000));
  });
  cloudAudio.addEventListener('waiting', () => {
    if (activeEngine === 'cloud' && isPlaying) setPlayerState('缓冲中…', false);
  });
  cloudAudio.addEventListener('playing', () => {
    if (activeEngine === 'cloud') {
      isPlaying = true;
      isPaused = false;
      updatePlayBtnState();
      setPlayerState('播放中', true);
    }
  });
  cloudAudio.addEventListener('ended', () => {
    if (activeEngine === 'cloud') handleTrackEnded();
  });
  cloudAudio.addEventListener('error', () => {
    if (activeEngine !== 'cloud') return;
    const t = getSelected();
    if (!t || cloudAudio.dataset.wemId !== String(t.wemId)) return;
    isPlaying = false;
    isPaused = false;
    updatePlayBtnState();
    setPlayerState('加载失败', false);
    toast('云端音源加载失败，可点右侧「打开网易云发布页」试听');
  });

  function ensureValidSelection() {
    const pool = getVisiblePool();
    if (pool.length === 0) return;
    const cur = getSelected();
    if (!cur || (isCloudMode() ? !cur.songId : cur.cloudOnly)) {
      selectedWemId = pool[0].wemId;
    }
  }

  window.GenshinBgmApp = {
    onAudioAssetsDirReady: indexFromAudioAssetsDir,
    onDirReset: () => {
      stopPlayback(true);
      revokeOggUrl();
      oggTrackDuration = 0;
      oggAudio.dataset.wemId = '';
      oggAudio.removeAttribute('src');
      activeEngine = 'none';
      clearLocalStreams();
      ensureValidSelection();
      renderFilterPanel();
      renderList();
      renderMeta();
      setPlayerState(isCloudMode() ? '云端就绪' : '未关联目录', false);
    },
    onPlayModeChanged: (mode) => {
      stopPlayback(true);
      cloudTrackDuration = 0;
      oggTrackDuration = 0;
      oggAudio.dataset.wemId = '';
      cloudAudio.dataset.wemId = '';
      if (mode === 'cloud') {
        selectedFilters.codecLabel.clear();
      }
      const pool = getVisiblePool();
      if (activeTab !== 'all' && activeTab !== 'fav' && !pool.some(t => t.category === activeTab)) {
        activeTab = 'all';
      }
      ensureValidSelection();
      renderFilterPanel();
      renderList();
      renderMeta();
      setPlayerState(mode === 'cloud' ? '云端就绪' : (dirLoaded ? '已就绪' : '未关联目录'), false);
    },
    onViewActivated: () => {
      ensureValidSelection();
      renderFilterPanel();
      renderList();
      renderMeta();
      if (!isPlaying && !isPaused) {
        setPlayerState(isCloudMode() ? '云端就绪' : (dirLoaded ? '已就绪' : '未关联目录'), false);
      }
    },
    onViewDeactivated: () => {
      stopPlayback(false);
    },
    getIndexedCount: () => indexedCount,
    isDirLoaded: () => dirLoaded
  };

  applyLoopBtn();
  renderFilterPanel();
  renderList();
  renderMeta();
  setPlayerState('未关联目录', false);
})();
