(() => {
  'use strict';

  const STORAGE_FAV_KEY = 'beydsfx_favorites_v1';
  const STORAGE_VOL_KEY = 'beydsfx_volume_v1';
  const STORAGE_LOOP_KEY = 'beydsfx_loop_v1';
  const STORAGE_SPEED_KEY = 'beydsfx_speed_v1';
  const CHUNK_FRAMES = 375;
  const PAGE_SIZE = 150;
  const LOOP_MODES = ['list', 'shuffle', 'single', 'none'];
  const LOOP_LABELS = { list: '列表循环 ↻', shuffle: '乱序循环 ⇄', single: '单条循环 ↺', none: '播完停止 →' };
  const LOOP_TITLES = { list: '循环模式：列表循环', shuffle: '循环模式：乱序循环', single: '循环模式：单条循环', none: '循环模式：播完停止' };
  const SPEED_PRESETS = [0.5, 1.0, 1.5, 2.0];

  const CAT_COLOR = {
    1: '#5eb8a6', // 环境
    2: '#de9a6b', // 生物敌人叫声
    3: '#78a4d8', // 角色动作
    4: '#de7d6b', // 战斗
    5: '#9e8fd8', // 物件
    6: '#6ebcc8', // 界面音效
    7: '#c795b8'  // 操控对象
  };

  // DOM 引用
  const totalBadge = document.getElementById('sfxTotalBadge');
  const searchInput = document.getElementById('sfxSearchInput');
  const clearSearchBtn = document.getElementById('sfxClearSearchBtn');
  const tabBar = document.getElementById('sfxTabBar');
  const filterAnchor = document.getElementById('sfxFilterAnchor');
  const filterToggleBtn = document.getElementById('sfxFilterToggleBtn');
  const filterBtnText = document.getElementById('sfxFilterBtnText');
  const filterPopover = document.getElementById('sfxFilterPopover');
  const resetFilterBtn = document.getElementById('sfxResetFilterBtn');
  const filterGroupsEl = document.getElementById('sfxFilterGroups');
  const trackListScroll = document.getElementById('sfxTrackListScroll');
  const metaFields = document.getElementById('sfxMetaFields');
  const playerCard = document.getElementById('sfxPlayerCard');
  const playerTitle = document.getElementById('sfxPlayerTitle');
  const playerState = document.getElementById('sfxPlayerState');
  const playPauseBtn = document.getElementById('sfxPlayPauseBtn');
  const prevBtn = document.getElementById('sfxPrevBtn');
  const stopBtn = document.getElementById('sfxStopBtn');
  const nextBtn = document.getElementById('sfxNextBtn');
  const loopBtn = document.getElementById('sfxLoopBtn');
  const seekBar = document.getElementById('sfxSeekBar');
  const curTimeEl = document.getElementById('sfxCurTime');
  const durTimeEl = document.getElementById('sfxDurTime');
  const volumeBar = document.getElementById('sfxVolumeBar');
  const volumeValEl = document.getElementById('sfxVolumeVal');
  const speedBar = document.getElementById('sfxSpeedBar');
  const speedValEl = document.getElementById('sfxSpeedVal');
  const speedPresetBtn = document.getElementById('sfxSpeedPresetBtn');

  if (!trackListScroll || !metaFields) return;

  const rawMeta = window.BEYD_SFX_META || { categories: [], items: [] };
  const catNameById = new Map((rawMeta.categories || []).map(c => [c.id, c.name]));

  const TABS = [
    ...(rawMeta.categories || []).map(c => ({
      key: String(c.id),
      name: c.name,
      color: CAT_COLOR[c.id] || '#78a4d8'
    })),
    { key: 'fav', name: '音效收藏', color: '#e5b869' }
  ];

  // 从音效名称拆解语义分词（去除纯数字编号、单字母变体及单值固定前缀）
  function parseNameTokens(name, categoryId) {
    const raw = String(name || '')
      .split('_')
      .map(t => t.trim())
      .filter(t => t && !/^\d+$/.test(t) && !/^[A-Z]$/i.test(t));
    const dropPrefix = (categoryId === 1 || categoryId === 4 || categoryId === 5) && raw.length > 1;
    return dropPrefix ? raw.slice(1) : raw;
  }

  // 每个分类按真实命名层级定义严格分层的级联筛选维度（上游选中自动收窄下游）
  const TAB_FILTER_SCHEMAS = {
    '1': [
      { key: 'g0', title: '环境主题' },
      { key: 'g1', title: '细分特征' },
      { key: 'g2', title: '具体表现' }
    ],
    '2': [
      { key: 'g0', title: '生物类别' },
      { key: 'g1', title: '物种' },
      { key: 'g2', title: '行为状态' }
    ],
    '3': [
      { key: 'g0', title: '动作归属' },
      { key: 'g1', title: '动作类型' },
      { key: 'g2', title: '材质 / 体型' },
      { key: 'g3', title: '细节表现' }
    ],
    '4': [
      { key: 'g0', title: '战斗行为' },
      { key: 'g1', title: '对象 / 元素' },
      { key: 'g2', title: '攻击形态 / 武器' },
      { key: 'g3', title: '细分属性 / 力度' }
    ],
    '5': [
      { key: 'g0', title: '物件类型' },
      { key: 'g1', title: '子对象 / 元素' },
      { key: 'g2', title: '材质 / 细分' }
    ],
    '6': [
      { key: 'g0', title: '交互类型' },
      { key: 'g1', title: '触发力度' },
      { key: 'g2', title: '风格 / 场景' }
    ],
    '7': [
      { key: 'g0', title: '载具 / 对象' },
      { key: 'g1', title: '行驶动作 / 材质' },
      { key: 'g2', title: '触发力度' }
    ],
    'fav': [
      { key: 'cat', title: '所属分类' },
      { key: 'g0', title: '一级特征' },
      { key: 'g1', title: '二级特征' },
      { key: 'g2', title: '三级特征' }
    ]
  };

  const allSfx = (rawMeta.items || [])
    .map(m => ({
      sfxId: m.sfxId,
      order: m.order ?? 99999,
      name: m.name || ('音效 ' + m.sfxId),
      categoryId: m.categoryId || 5,
      category: catNameById.get(m.categoryId) || '其他',
      durationMs: m.durationMs ?? 0,
      duration: (m.durationMs ?? 0) / 1000,
      eventName: m.eventName || '',
      wemId: m.wemId,
      bankId: m.bankId ?? null,
      storage: m.storage || 'bank',
      storageLabel: m.storage === 'streamed' ? '流式库 (Streamed)' : '内嵌库 (Banks)',
      channels: m.channels || 1,
      sampleRate: m.sampleRate || 48000,
      shortDesc: m.shortDesc || '',
      keywords: m.keywords || '',
      nameTokens: parseNameTokens(m.name || ('音效 ' + m.sfxId), m.categoryId || 5),
      rawLoc: null,
      stream: null
    }))
    .sort((a, b) => a.order - b.order);

  const sfxById = new Map(allSfx.map(s => [s.sfxId, s]));
  const sfxByWemId = new Map(allSfx.map(s => [s.wemId, s]));
  const sfxByBankId = new Map();
  for (const s of allSfx) {
    if (s.storage === 'bank' && s.bankId) {
      if (!sfxByBankId.has(s.bankId)) sfxByBankId.set(s.bankId, []);
      sfxByBankId.get(s.bankId).push(s);
    }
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

  function bridge() {
    return window.BeydPlayerBridge || null;
  }
  function toast(msg) {
    const b = bridge();
    if (b && b.showToast) b.showToast(msg);
  }
  function copyText(label, val) {
    const b = bridge();
    if (b && b.copyText) b.copyText(label, val);
  }

  function fmtSfxTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    if (sec < 10) return `${sec.toFixed(2)}s`;
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function readAscii(view, offset, len) {
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(offset + i));
    return s;
  }

  // 状态
  const favorites = loadFavorites();
  const selectedFilters = {
    cat: new Set(),
    g0: new Set(),
    g1: new Set(),
    g2: new Set(),
    g3: new Set()
  };
  const openFilterGroups = new Set(['cat', 'g0', 'g1', 'g2', 'g3']);
  let filterOpen = false;
  let activeTab = (rawMeta.categories && rawMeta.categories.length > 0)
    ? String(rawMeta.categories[0].id)
    : '1';
  let searchQuery = '';
  let filteredItems = [];
  let filteredOrder = [];
  let renderedCount = 0;
  let selectedSfxId = allSfx.length > 0 ? allSfx[0].sfxId : null;
  let dirLoaded = false;
  let indexedCount = 0;

  // 本地播放器状态（云端音效暂不可用）
  let sfxGainNode = null;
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
  speedBar.value = playbackRate.toFixed(2);
  speedValEl.textContent = `${playbackRate.toFixed(2)}×`;

  // 默认「播完停止」，避免点短音效时连续自动播放
  let loopModeIdx = LOOP_MODES.indexOf('none');
  try {
    const sl = localStorage.getItem(STORAGE_LOOP_KEY);
    const idx = LOOP_MODES.indexOf(sl);
    if (idx >= 0) loopModeIdx = idx;
  } catch (_) {}

  function getSelected() {
    return selectedSfxId != null ? (sfxById.get(selectedSfxId) || null) : null;
  }

  function setPlayerState(text, playingFlag) {
    playerState.textContent = text;
    playerState.classList.toggle('is-playing', Boolean(playingFlag));
  }

  function updatePlayBtnState() {
    playPauseBtn.textContent = isPlaying ? '⏸' : '▶';
    playPauseBtn.title = isPlaying ? '暂停' : '播放';
  }

  function ensureSfxGain(ctx) {
    if (!sfxGainNode || sfxGainNode.context !== ctx) {
      sfxGainNode = ctx.createGain();
      sfxGainNode.gain.value = Number(volumeBar.value) / 100;
      sfxGainNode.connect(ctx.destination);
    }
    return sfxGainNode;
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
    isPlaying = false;
    isPaused = false;
    if (resetPos) {
      nextFrameIdx = 0;
      playbackStartSec = 0;
      seekBar.value = '0';
      curTimeEl.textContent = '0.00s';
      setPlayerState(dirLoaded ? '已停止' : '未关联目录', false);
    }
    updatePlayBtnState();
  }

  function getCurrentPlaySec() {
    const s = getSelected();
    if (!s) return 0;
    const ctx = bridge() && bridge().ensureAudioCtx ? bridge().ensureAudioCtx() : null;
    if (!isPlaying || !ctx) return playbackStartSec;
    return Math.max(0, Math.min(s.duration, playbackStartSec + (ctx.currentTime - playbackStartCtxTime) * playbackRate));
  }

  // 解析 RIFF/WAVE 头 -> PTADPCM streamInfo
  function parseWemHeader(dv, fileOff, file, fileName) {
    if (dv.byteLength < 44 || readAscii(dv, 0, 4) !== 'RIFF' || readAscii(dv, 8, 4) !== 'WAVE') return null;
    let pos = 12;
    let formatTag = 0, channels = 0, sampleRate = 0, blockAlign = 0, bps = 0;
    let dataOff = -1, dataSize = 0;
    while (pos + 8 <= dv.byteLength) {
      const cid = readAscii(dv, pos, 4);
      const csz = dv.getUint32(pos + 4, true);
      if (cid === 'fmt ' && pos + 8 + 16 <= dv.byteLength) {
        formatTag = dv.getUint16(pos + 8, true);
        channels = dv.getUint16(pos + 10, true);
        sampleRate = dv.getUint32(pos + 12, true);
        blockAlign = dv.getUint16(pos + 20, true);
        bps = dv.getUint16(pos + 22, true);
      } else if (cid === 'data') {
        dataOff = fileOff + pos + 8;
        dataSize = csz;
        break;
      }
      pos += 8 + csz + (csz & 1);
    }
    if (formatTag !== 0x8311 || bps !== 4 || channels <= 0 || blockAlign <= 0 || sampleRate <= 0 || dataOff < 0) return null;
    const frameSize = blockAlign / channels;
    if (!Number.isInteger(frameSize) || frameSize < 5) return null;
    const samplesPerFrame = 2 + (frameSize - 5) * 2;
    const totalFrames = Math.floor(dataSize / blockAlign);
    if (totalFrames <= 0) return null;
    const duration = (totalFrames * samplesPerFrame) / sampleRate;
    return {
      file,
      fileName,
      channels,
      sampleRate,
      blockAlign,
      frameSize,
      samplesPerFrame,
      dataOff,
      dataSize,
      totalFrames,
      duration
    };
  }

  // 按需懒解析单个音效（流式直接读 WEM 头；内嵌先读 BNK 头定位 DIDX/DATA）
  async function resolveSfxStream(item) {
    if (!item || !item.rawLoc) return null;
    if (item.stream) return item.stream;

    const loc = item.rawLoc;
    if (loc.type === 'streamed') {
      const readLen = Math.min(1024, loc.size || 1024, loc.file.size - loc.offset);
      if (readLen < 44) return null;
      const buf = await loc.file.slice(loc.offset, loc.offset + readLen).arrayBuffer();
      const streamInfo = parseWemHeader(new DataView(buf), loc.offset, loc.file, loc.fileName);
      if (streamInfo) {
        item.stream = streamInfo;
        item.duration = streamInfo.duration;
      }
      return streamInfo;
    }

    let probeLen = Math.min(4096, loc.bnkSize);
    let bnkDv = new DataView(await loc.file.slice(loc.bnkOff, loc.bnkOff + probeLen).arrayBuffer());

    const scanBank = (dv) => {
      if (dv.byteLength < 12) return { foundDidx: null, foundData: -1 };
      let pos = 0;
      let foundDidx = null;
      let foundData = -1;
      while (pos + 8 <= dv.byteLength) {
        const cid = readAscii(dv, pos, 4);
        const csz = dv.getUint32(pos + 4, true);
        const bodyOff = pos + 8;
        if (csz > dv.byteLength - bodyOff) break;
        if (cid === 'DIDX') {
          for (let k = 0; k + 12 <= csz; k += 12) {
            if (dv.getUint32(bodyOff + k, true) === item.wemId) {
              foundDidx = {
                relOff: dv.getUint32(bodyOff + k + 4, true),
                size: dv.getUint32(bodyOff + k + 8, true)
              };
            }
          }
        } else if (cid === 'DATA') {
          foundData = bodyOff;
          break;
        }
        pos = bodyOff + csz;
      }
      return { foundDidx, foundData };
    };

    let res = scanBank(bnkDv);
    if ((res.foundData < 0 || !res.foundDidx) && loc.bnkSize > probeLen) {
      bnkDv = new DataView(await loc.file.slice(loc.bnkOff, loc.bnkOff + loc.bnkSize).arrayBuffer());
      res = scanBank(bnkDv);
    }
    if (!res.foundDidx || res.foundData < 0) return null;

    const wemFileOff = loc.bnkOff + res.foundData + res.foundDidx.relOff;
    const maxWemBytes = Math.max(0, loc.bnkOff + loc.bnkSize - wemFileOff);
    const readLen = Math.min(1024, res.foundDidx.size || 1024, maxWemBytes, loc.file.size - wemFileOff);
    if (readLen < 44) return null;
    const wemBuf = await loc.file.slice(wemFileOff, wemFileOff + readLen).arrayBuffer();
    const streamInfo = parseWemHeader(new DataView(wemBuf), wemFileOff, loc.file, loc.fileName);
    if (streamInfo) {
      item.stream = streamInfo;
      item.duration = streamInfo.duration;
    }
    return streamInfo;
  }

  function clearLocalStreams() {
    for (const s of allSfx) {
      s.rawLoc = null;
      s.stream = null;
      if (s.durationMs > 0) s.duration = s.durationMs / 1000;
    }
    dirLoaded = false;
    indexedCount = 0;
  }

  // 快速建立 BeydStreamed 与 BeydBanks 的 AKPK 文件头索引（仅读头）
  async function indexFromUgcDir(ugcDir) {
    stopPlayback(true);
    clearLocalStreams();

    const streamedFiles = [];
    const bankFiles = [];
    for await (const [name, handle] of ugcDir.entries()) {
      if (handle.kind !== 'file') continue;
      if (/^beydstreamed\d+\.pck$/i.test(name)) streamedFiles.push(await handle.getFile());
      else if (/^beydbanks\d+\.pck$/i.test(name)) bankFiles.push(await handle.getFile());
    }
    streamedFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    bankFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    let matched = 0;
    for (const file of streamedFiles) {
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
        const item = sfxByWemId.get(id);
        if (!item) continue;
        const blk = dv.getUint32(base + 4, true);
        const sz = dv.getUint32(base + 8, true);
        const off = dv.getUint32(base + 12, true);
        if (!item.rawLoc) {
          item.rawLoc = { type: 'streamed', file, fileName: file.name, offset: off * blk, size: sz };
          matched++;
        }
      }
    }

    for (const file of bankFiles) {
      const hdrBuf = await file.slice(0, 28).arrayBuffer();
      if (hdrBuf.byteLength < 28) continue;
      const hdr = new DataView(hdrBuf);
      if (readAscii(hdr, 0, 4) !== 'AKPK') continue;
      const hdrSize = hdr.getUint32(4, true);
      const langSz = hdr.getUint32(12, true);
      const bnkOff = 0x1c + langSz;
      const dv = new DataView(await file.slice(0, hdrSize + 8).arrayBuffer());
      if (bnkOff + 4 > dv.byteLength) continue;
      const cnt = dv.getUint32(bnkOff, true);
      for (let i = 0; i < cnt; i++) {
        const base = bnkOff + 4 + i * 20;
        if (base + 20 > dv.byteLength) break;
        const bankId = dv.getUint32(base, true);
        const targets = sfxByBankId.get(bankId);
        if (!targets) continue;
        const blk = dv.getUint32(base + 4, true);
        const sz = dv.getUint32(base + 8, true);
        const off = dv.getUint32(base + 12, true);
        for (const item of targets) {
          if (!item.rawLoc) {
            item.rawLoc = { type: 'bank', file, fileName: file.name, bankId, bnkOff: off * blk, bnkSize: sz };
            matched++;
          }
        }
      }
    }

    dirLoaded = matched > 0;
    indexedCount = matched;
    renderList();
    renderMeta();
    setPlayerState(dirLoaded ? '已就绪' : '未关联目录', false);
    return matched;
  }

  function pickShuffleNextId() {
    if (filteredOrder.length === 0) return null;
    if (filteredOrder.length === 1) return filteredOrder[0];
    const pool = filteredOrder.filter(id => id !== selectedSfxId);
    const list = pool.length > 0 ? pool : filteredOrder;
    return list[Math.floor(Math.random() * list.length)];
  }

  function handleTrackEnded() {
    const mode = LOOP_MODES[loopModeIdx];
    const s = getSelected();
    if (mode === 'single' && s && s.rawLoc) {
      startFromSec(0);
      return;
    }
    if (mode === 'shuffle' && filteredOrder.length > 0) {
      const nextId = pickShuffleNextId();
      if (nextId != null) selectAndPlay(nextId, true);
      return;
    }
    if (mode === 'list' && filteredOrder.length > 0) {
      const idx = filteredOrder.indexOf(selectedSfxId);
      const nextId = filteredOrder[(idx + 1) % filteredOrder.length];
      selectAndPlay(nextId, true);
      return;
    }
    stopPlayback(true);
  }

  async function scheduleNextChunk(session) {
    const item = getSelected();
    const b = bridge();
    if (!isPlaying || session !== playSession || !item || !item.stream || !b) return;
    const s = item.stream;
    const ctx = b.ensureAudioCtx();
    const gain = ensureSfxGain(ctx);

    try {
      if (scheduledEndTime - ctx.currentTime < 1.5 && nextFrameIdx < s.totalFrames) {
        const framesToRead = Math.min(CHUNK_FRAMES, s.totalFrames - nextFrameIdx);
        const startByte = s.dataOff + nextFrameIdx * s.blockAlign;
        const byteLen = framesToRead * s.blockAlign;
        const rawBuf = await s.file.slice(startByte, startByte + byteLen).arrayBuffer();
        if (!isPlaying || session !== playSession) return;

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
      toast('本地音效读取失败，请重新选择游戏目录');
      return;
    }

    const cur = getCurrentPlaySec();
    if (!isSeeking && item.duration > 0) {
      seekBar.value = String(Math.round((cur / item.duration) * 1000));
    }
    curTimeEl.textContent = fmtSfxTime(cur);
    schedulerTimer = setTimeout(() => scheduleNextChunk(session), 80);
  }

  async function startFromSec(sec) {
    const item = getSelected();
    if (!item) return;
    if (!item.rawLoc) {
      setPlayerState('未关联目录', false);
      toast('请先选择原神游戏目录（云端音效暂不可用）');
      return;
    }
    const b = bridge();
    if (!b) return;
    const ctx = b.ensureAudioCtx();
    stopPlayback(false);
    const mySession = playSession;
    if (ctx.state === 'suspended') {
      await ctx.resume();
      if (mySession !== playSession) return;
    }
    setPlayerState('解析中…', false);

    let s = null;
    try {
      s = await resolveSfxStream(item);
    } catch (_) {
      s = null;
    }
    if (mySession !== playSession) return;
    if (!s) {
      setPlayerState('解析失败', false);
      toast('无法解析该音效的本地音频数据');
      return;
    }

    const durRow = metaFields.querySelector('.meta-row[data-field="duration"] .meta-value');
    if (durRow) durRow.textContent = fmtSfxTime(s.duration);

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
    durTimeEl.textContent = fmtSfxTime(s.duration);
    setPlayerState('播放中', true);
    scheduleNextChunk(mySession);
  }

  // 严格分层级联名称筛选（不混杂不同层级，上游选中自动收窄并清理失效下游）
  function getActiveFilterDefs() {
    return TAB_FILTER_SCHEMAS[activeTab] || TAB_FILTER_SCHEMAS['1'];
  }

  function getItemFilterValues(s, tabKey, groupKey) {
    if (groupKey === 'cat') return [s.category];
    const schema = TAB_FILTER_SCHEMAS[tabKey] || TAB_FILTER_SCHEMAS['1'];
    const isLast = schema[schema.length - 1].key === groupKey;
    const tokens = s.nameTokens || [];
    if (groupKey === 'g0') return tokens[0] ? [tokens[0]] : [];
    if (groupKey === 'g1') return tokens[1] ? [tokens[1]] : [];
    if (groupKey === 'g2') return isLast ? tokens.slice(2) : (tokens[2] ? [tokens[2]] : []);
    if (groupKey === 'g3') return tokens.slice(3);
    return [];
  }

  function clearAllFilters() {
    selectedFilters.cat.clear();
    selectedFilters.g0.clear();
    selectedFilters.g1.clear();
    selectedFilters.g2.clear();
    selectedFilters.g3.clear();
  }

  function getActiveFilterCount() {
    let total = 0;
    for (const def of getActiveFilterDefs()) {
      total += selectedFilters[def.key].size;
    }
    return total;
  }

  function matchFilters(s) {
    for (const def of getActiveFilterDefs()) {
      const sel = selectedFilters[def.key];
      if (sel.size === 0) continue;
      const vals = getItemFilterValues(s, activeTab, def.key);
      if (!vals.some(v => sel.has(v))) return false;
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
    const defs = getActiveFilterDefs();
    let candidates = allSfx.filter(s => matchTab(s, activeTab));
    const options = {};

    // 逐级计算候选集合，并清理上游变化后失效的下游勾选项
    for (const def of defs) {
      const counter = new Map();
      for (const s of candidates) {
        for (const v of getItemFilterValues(s, activeTab, def.key)) {
          if (!v) continue;
          counter.set(v, (counter.get(v) || 0) + 1);
        }
      }
      const list = Array.from(counter.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
        .map(([val]) => val);
      options[def.key] = list;

      const sel = selectedFilters[def.key];
      if (sel.size > 0) {
        const validSet = new Set(list);
        for (const v of Array.from(sel)) {
          if (!validSet.has(v)) sel.delete(v);
        }
      }
      if (sel.size > 0) {
        candidates = candidates.filter(s => getItemFilterValues(s, activeTab, def.key).some(v => sel.has(v)));
      }
    }

    const count = getActiveFilterCount();
    filterBtnText.textContent = count > 0 ? `筛选 · ${count}` : '筛选';
    filterToggleBtn.classList.toggle('is-active', filterOpen || count > 0);
    resetFilterBtn.disabled = count === 0;

    filterGroupsEl.innerHTML = '';
    let renderedGroups = 0;
    for (const def of defs) {
      const vals = options[def.key] || [];
      if (vals.length === 0) continue;
      renderedGroups++;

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
        if (openFilterGroups.has(def.key)) openFilterGroups.delete(def.key);
        else openFilterGroups.add(def.key);
        renderFilterPanel();
      });

      const chips = document.createElement('div');
      chips.className = 'filter-chips';
      for (const val of vals) {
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

    if (renderedGroups === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = '当前标签页暂无可筛选的音效名称特征。';
      filterGroupsEl.appendChild(empty);
    }
  }

  function matchTab(s, tabKey) {
    if (tabKey === 'fav') return favorites.has(s.sfxId);
    return String(s.categoryId) === tabKey;
  }

  function matchQuery(s, q) {
    if (!q) return true;
    const low = q.toLowerCase();
    return (
      s.name.toLowerCase().includes(low) ||
      String(s.sfxId).includes(low) ||
      String(s.wemId).includes(low) ||
      s.eventName.toLowerCase().includes(low) ||
      s.category.toLowerCase().includes(low) ||
      s.shortDesc.toLowerCase().includes(low) ||
      s.keywords.toLowerCase().includes(low)
    );
  }

  function renderTabs() {
    const q = searchQuery.trim();
    const counts = { fav: 0 };
    for (const s of allSfx) {
      counts[s.categoryId] = (counts[s.categoryId] || 0) + 1;
      if (favorites.has(s.sfxId)) counts.fav++;
    }

    tabBar.innerHTML = '';
    for (const tab of TABS) {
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
        if (activeTab === tab.key) return;
        activeTab = tab.key;
        clearAllFilters();
        renderFilterPanel();
        if (filterGroupsEl) filterGroupsEl.scrollTop = 0;
        renderList();
      });
      tabBar.appendChild(btn);
    }

    totalBadge.textContent = (q || getActiveFilterCount() > 0)
      ? `匹配 ${filteredItems.length} 条`
      : `共 ${filteredItems.length} 条`;
  }

  function createSfxRow(s) {
    const isFav = favorites.has(s.sfxId);
    const catColor = CAT_COLOR[s.categoryId] || '#78a4d8';
    const row = document.createElement('div');
    row.className = 'track-row sfx-grid-cell' + (s.sfxId === selectedSfxId ? ' is-active' : '');
    row.dataset.sfxId = String(s.sfxId);
    row.style.setProperty('--row-color', catColor);

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'fav-btn' + (isFav ? ' is-fav' : '');
    favBtn.title = isFav ? '取消收藏' : '收藏这条音效';
    favBtn.textContent = isFav ? '★' : '☆';
    favBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const added = !favorites.has(s.sfxId);
      if (added) {
        favorites.add(s.sfxId);
        toast(`已收藏：${s.name}`);
      } else {
        favorites.delete(s.sfxId);
        toast(`已取消收藏：${s.name}`);
      }
      saveFavorites();
      favBtn.classList.toggle('is-fav', added);
      favBtn.title = added ? '取消收藏' : '收藏这条音效';
      favBtn.textContent = added ? '★' : '☆';
      const favCountEl = tabBar.querySelector('.tab-count[data-tab-key="fav"]');
      if (favCountEl) favCountEl.textContent = String(favorites.size);
      if (activeTab === 'fav') {
        renderFilterPanel();
        renderList();
      }
    });

    const nameEl = document.createElement('span');
    nameEl.className = 'sfx-cell-name';
    nameEl.title = s.name;
    nameEl.textContent = s.name;

    const idEl = document.createElement('span');
    idEl.className = 'sfx-cell-id';
    idEl.textContent = String(s.sfxId);

    row.appendChild(favBtn);
    row.appendChild(nameEl);
    row.appendChild(idEl);
    row.addEventListener('click', () => {
      selectAndPlay(s.sfxId, Boolean(s.rawLoc));
    });
    return row;
  }

  function appendMoreRows(targetCount) {
    const oldSentinel = trackListScroll.querySelector('.sfx-load-more');
    if (oldSentinel) oldSentinel.remove();
    const limit = Math.min(filteredItems.length, targetCount);
    const frag = document.createDocumentFragment();
    while (renderedCount < limit) {
      frag.appendChild(createSfxRow(filteredItems[renderedCount]));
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
    filteredItems = allSfx.filter(s => matchTab(s, activeTab) && matchFilters(s) && matchQuery(s, q));
    filteredOrder = filteredItems.map(s => s.sfxId);
    renderTabs();

    trackListScroll.innerHTML = '';
    renderedCount = 0;

    if (filteredItems.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = activeTab === 'fav'
        ? '还没有收藏的音效，点击任意音效左侧的 ☆ 即可收藏。'
        : '没有找到匹配的音效，换个关键词或筛选条件试试。';
      trackListScroll.appendChild(empty);
      return;
    }

    appendMoreRows(PAGE_SIZE);
  }

  function renderMeta() {
    const s = getSelected();
    metaFields.innerHTML = '';
    if (!s) {
      playerTitle.textContent = '请选择音效';
      durTimeEl.textContent = '0.00s';
      return;
    }

    const pkgFile = s.rawLoc ? s.rawLoc.fileName : (dirLoaded ? '未匹配' : '未关联游戏目录');
    const fields = [
      { label: '音效名称', value: s.name, mono: false },
      { label: '音效 ID', value: String(s.sfxId), mono: true },
      { label: '分类', value: s.category, mono: false },
      { label: '时长', value: fmtSfxTime(s.duration), mono: true, fieldKey: 'duration' },
      { label: '听感简述', value: s.shortDesc || '—', mono: false, multiline: true },
      { label: '关键词', value: s.keywords || '—', mono: false, multiline: true },
      { label: 'WEM ID', value: String(s.wemId), mono: true },
      { label: '来源类型', value: s.storageLabel, mono: false },
      { label: '音频格式', value: `0x8311 · ${s.channels}ch · ${s.sampleRate} Hz`, mono: true },
      { label: '所属包文件', value: pkgFile, mono: true },
      { label: 'Event 名', value: s.eventName || '—', mono: true }
    ];

    for (const f of fields) {
      const row = document.createElement('div');
      row.className = 'meta-row' + (f.multiline ? ' is-multiline' : '');
      if (f.fieldKey) row.dataset.field = f.fieldKey;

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
      playerCard.style.setProperty('--theme-color', CAT_COLOR[s.categoryId] || '#5eb8a6');
    }
    playerTitle.textContent = s.name;
    durTimeEl.textContent = fmtSfxTime(s.duration);
    seekBar.disabled = !s.rawLoc;
  }

  function highlightActiveRow() {
    const prev = trackListScroll.querySelector('.track-row.is-active');
    if (prev) prev.classList.remove('is-active');
    const idx = filteredOrder.indexOf(selectedSfxId);
    if (idx >= renderedCount) appendMoreRows(idx + 30);
    const cur = trackListScroll.querySelector(`.track-row[data-sfx-id="${selectedSfxId}"]`);
    if (cur) {
      cur.classList.add('is-active');
      return cur;
    }
    return null;
  }

  function selectAndPlay(sfxId, autoPlay) {
    selectedSfxId = sfxId;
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

  function applyPlaybackRate(rate, reanchorLocal) {
    const clamped = Math.max(0.5, Math.min(2.0, Math.round(Number(rate) * 100) / 100));
    const curPos = isPlaying ? getCurrentPlaySec() : null;
    playbackRate = clamped;
    speedBar.value = clamped.toFixed(2);
    speedValEl.textContent = `${clamped.toFixed(2)}×`;
    try { localStorage.setItem(STORAGE_SPEED_KEY, String(clamped)); } catch (_) {}
    if (reanchorLocal && curPos !== null && isPlaying) {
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
      selectAndPlay(filteredOrder[0], dirLoaded);
    }
  });

  filterToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setFilterOpen(!filterOpen);
  });
  filterPopover.addEventListener('click', (e) => e.stopPropagation());
  resetFilterBtn.addEventListener('click', () => {
    clearAllFilters();
    renderFilterPanel();
    renderList();
  });
  document.addEventListener('click', () => {
    if (filterOpen) setFilterOpen(false);
  });

  playPauseBtn.addEventListener('click', () => {
    const s = getSelected();
    if (!s) return;
    if (isPlaying) {
      const cur = getCurrentPlaySec();
      stopPlayback(false);
      playbackStartSec = cur;
      isPaused = true;
      curTimeEl.textContent = fmtSfxTime(cur);
      setPlayerState('已暂停', false);
    } else {
      startFromSec(isPaused ? playbackStartSec : 0);
    }
  });

  stopBtn.addEventListener('click', () => stopPlayback(true));

  prevBtn.addEventListener('click', () => {
    if (filteredOrder.length === 0) return;
    if (LOOP_MODES[loopModeIdx] === 'shuffle') {
      const nextId = pickShuffleNextId();
      if (nextId != null) selectAndPlay(nextId, dirLoaded);
      return;
    }
    const idx = filteredOrder.indexOf(selectedSfxId);
    const prevIdx = idx <= 0 ? filteredOrder.length - 1 : idx - 1;
    selectAndPlay(filteredOrder[prevIdx], dirLoaded);
  });

  nextBtn.addEventListener('click', () => {
    if (filteredOrder.length === 0) return;
    if (LOOP_MODES[loopModeIdx] === 'shuffle') {
      const nextId = pickShuffleNextId();
      if (nextId != null) selectAndPlay(nextId, dirLoaded);
      return;
    }
    const idx = filteredOrder.indexOf(selectedSfxId);
    const nextIdx = (idx + 1) % filteredOrder.length;
    selectAndPlay(filteredOrder[nextIdx], dirLoaded);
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
    if (sfxGainNode) sfxGainNode.gain.value = vol;
    try { localStorage.setItem(STORAGE_VOL_KEY, volumeBar.value); } catch (_) {}
  });

  speedBar.addEventListener('input', () => {
    const clamped = Math.max(0.5, Math.min(2.0, Math.round(Number(speedBar.value) * 100) / 100));
    if (isPlaying) speedValEl.textContent = `${clamped.toFixed(2)}×`;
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
    const s = getSelected();
    if (!s) return;
    curTimeEl.textContent = fmtSfxTime((Number(seekBar.value) / 1000) * s.duration);
  });
  seekBar.addEventListener('change', () => {
    isSeeking = false;
    const s = getSelected();
    if (!s || !s.rawLoc) return;
    const target = (Number(seekBar.value) / 1000) * s.duration;
    if (isPlaying) {
      startFromSec(target);
    } else {
      playbackStartSec = target;
      isPaused = true;
      curTimeEl.textContent = fmtSfxTime(target);
      setPlayerState('已暂停', false);
    }
  });

  // 对外桥接接口（供 app.js 侧栏与共享目录调度）
  window.BeydSfxApp = {
    onUgcDirReady: indexFromUgcDir,
    onDirReset: () => {
      stopPlayback(true);
      clearLocalStreams();
      renderList();
      renderMeta();
      setPlayerState('未关联目录', false);
    },
    onPlayModeChanged: () => {
      renderMeta();
      if (!isPlaying && !isPaused) {
        setPlayerState(dirLoaded ? '已就绪' : '未关联目录', false);
      }
    },
    onViewActivated: () => {
      renderMeta();
      if (!isPlaying && !isPaused) {
        setPlayerState(dirLoaded ? '已就绪' : '未关联目录', false);
      }
    },
    onViewDeactivated: () => {
      stopPlayback(false);
    },
    getIndexedCount: () => indexedCount,
    isDirLoaded: () => dirLoaded
  };

  // 初始化
  applyLoopBtn();
  renderFilterPanel();
  renderList();
  renderMeta();
  setPlayerState('未关联目录', false);
})();
