(() => {
  'use strict';

  const STORAGE_FAV_KEY = 'beydmusic_favorites_v1';
  const STORAGE_VOL_KEY = 'beydmusic_volume_v1';
  const STORAGE_LOOP_KEY = 'beydmusic_loop_v1';
  const STORAGE_MODE_KEY = 'beydmusic_playmode_v1';
  const STORAGE_SPEED_KEY = 'beydmusic_speed_v1';
  const STORAGE_VIEW_KEY = 'beydmusic_active_view_v1';
  const IDB_NAME = 'beydmusic_handles_db';
  const IDB_STORE = 'handles';
  const IDB_DIR_KEY = 'genshin_root_dir';

  // Wwise PTADPCM (0x8311) 系数表
  const PTADPCM_TABLE = [
    [[-14,2],[-10,2],[-7,1],[-5,1],[-3,0],[-2,0],[-1,0],[0,0],[0,0],[1,0],[2,0],[3,0],[5,1],[7,1],[10,2],[14,2]],
    [[-28,3],[-20,3],[-14,2],[-10,2],[-7,1],[-5,1],[-3,1],[-1,0],[1,0],[3,1],[5,1],[7,1],[10,2],[14,2],[20,3],[28,3]],
    [[-56,4],[-40,4],[-28,3],[-20,3],[-14,2],[-10,2],[-6,2],[-2,1],[2,1],[6,2],[10,2],[14,2],[20,3],[28,3],[40,4],[56,4]],
    [[-112,5],[-80,5],[-56,4],[-40,4],[-28,3],[-20,3],[-12,3],[-4,2],[4,2],[12,3],[20,3],[28,3],[40,4],[56,4],[80,5],[112,5]],
    [[-224,6],[-160,6],[-112,5],[-80,5],[-56,4],[-40,4],[-24,4],[-8,3],[8,3],[24,4],[40,4],[56,4],[80,5],[112,5],[160,6],[224,6]],
    [[-448,7],[-320,7],[-224,6],[-160,6],[-112,5],[-80,5],[-48,5],[-16,4],[16,4],[48,5],[80,5],[112,5],[160,6],[224,6],[320,7],[448,7]],
    [[-896,8],[-640,8],[-448,7],[-320,7],[-224,6],[-160,6],[-96,6],[-32,5],[32,5],[96,6],[160,6],[224,6],[320,7],[448,7],[640,8],[896,8]],
    [[-1792,9],[-1280,9],[-896,8],[-640,8],[-448,7],[-320,7],[-192,7],[-64,6],[64,6],[192,7],[320,7],[448,7],[640,8],[896,8],[1280,9],[1792,9]],
    [[-3584,10],[-2560,10],[-1792,9],[-1280,9],[-896,8],[-640,8],[-384,8],[-128,7],[128,7],[384,8],[640,8],[896,8],[1280,9],[1792,9],[2560,10],[3584,10]],
    [[-7168,11],[-5120,11],[-3584,10],[-2560,10],[-1792,9],[-1280,9],[-768,9],[-256,8],[256,8],[768,9],[1280,9],[1792,9],[2560,10],[3584,10],[5120,11],[7168,11]],
    [[-14336,11],[-10240,11],[-7168,11],[-5120,11],[-3584,10],[-2560,10],[-1536,10],[-512,9],[512,9],[1536,10],[2560,10],[3584,10],[5120,11],[7168,11],[10240,11],[14336,11]],
    [[-28672,11],[-20480,11],[-14336,11],[-10240,11],[-7168,11],[-5120,11],[-3072,11],[-1024,10],[1024,10],[3072,11],[5120,11],[7168,11],[10240,11],[14336,11],[20480,11],[28672,11]],
    [[0,0],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0]]
  ];

  const TABS = [
    { key: 'all', name: '全部音乐', color: '#d9b56c' },
    { key: '101', name: '探索音乐', color: '#5eb8a6' },
    { key: '102', name: '战斗音乐', color: '#de7d6b' },
    { key: '103', name: '任务音乐', color: '#9e8fd8' },
    { key: '104', name: '其他需求', color: '#78a4d8' },
    { key: 'fav', name: '音乐收藏', color: '#e5b869' }
  ];
  const CAT_COLOR = { 101: '#5eb8a6', 102: '#de7d6b', 103: '#9e8fd8', 104: '#78a4d8' };

  const CHUNK_FRAMES = 375;
  const LOOP_MODES = ['list', 'shuffle', 'single', 'none'];
  const LOOP_LABELS = { list: '列表循环 ↻', shuffle: '乱序循环 ⇄', single: '单曲循环 ↺', none: '播完停止 →' };
  const LOOP_TITLES = { list: '循环模式：列表循环', shuffle: '循环模式：乱序循环', single: '循环模式：单曲循环', none: '循环模式：播完停止' };

  // DOM 引用
  const sidebarToggleBtn = document.getElementById('sidebarToggleBtn');
  const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');
  const appSidebar = document.getElementById('appSidebar');
  const sidebarItems = Array.from(document.querySelectorAll('.sidebar-item[data-view]'));
  const brandTitle = document.getElementById('brandTitle');
  const bgmWorkspace = document.getElementById('bgmWorkspace');
  const genshinWorkspace = document.getElementById('genshinWorkspace');
  const sfxWorkspace = document.getElementById('sfxWorkspace');
  const pickDirBtn = document.getElementById('pickDirBtn');
  const modeToggleBtn = document.getElementById('modeToggleBtn');
  const restoreDirBtn = document.getElementById('restoreDirBtn');
  const helpAnchor = document.getElementById('helpAnchor');
  const helpToggleBtn = document.getElementById('helpToggleBtn');
  const helpPopover = document.getElementById('helpPopover');
  const helpContentBgm = document.getElementById('helpContentBgm');
  const helpContentGenshin = document.getElementById('helpContentGenshin');
  const helpContentMashup = document.getElementById('helpContentMashup');
  const helpContentSfx = document.getElementById('helpContentSfx');
  const initAppBtn = document.getElementById('initAppBtn');
  const resetDirBtn = document.getElementById('resetDirBtn');
  const dirStatus = document.getElementById('dirStatus');
  const totalBadge = document.getElementById('totalBadge');
  const searchInput = document.getElementById('searchInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  const tabBar = document.getElementById('tabBar');
  const filterAnchor = document.getElementById('filterAnchor');
  const filterToggleBtn = document.getElementById('filterToggleBtn');
  const filterBtnText = document.getElementById('filterBtnText');
  const filterPopover = document.getElementById('filterPopover');
  const resetFilterBtn = document.getElementById('resetFilterBtn');
  const filterGroupsEl = document.getElementById('filterGroups');
  const trackListScroll = document.getElementById('trackListScroll');
  const metaFields = document.getElementById('metaFields');
  const neteaseBtn = document.getElementById('neteaseBtn');
  const playerCard = document.querySelector('.player-card');
  const playerTitle = document.getElementById('playerTitle');
  const playerState = document.getElementById('playerState');
  const playPauseBtn = document.getElementById('playPauseBtn');
  const prevBtn = document.getElementById('prevBtn');
  const stopBtn = document.getElementById('stopBtn');
  const nextBtn = document.getElementById('nextBtn');
  const loopBtn = document.getElementById('loopBtn');
  const seekBar = document.getElementById('seekBar');
  const curTimeEl = document.getElementById('curTime');
  const durTimeEl = document.getElementById('durTime');
  const volumeBar = document.getElementById('volumeBar');
  const volumeValEl = document.getElementById('volumeVal');
  const speedBar = document.getElementById('speedBar');
  const speedValEl = document.getElementById('speedVal');
  const speedPresetBtn = document.getElementById('speedPresetBtn');
  const toastEl = document.getElementById('toast');

  // 持久化读写（收藏、音量、循环模式）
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
      showToast('收藏保存失败：浏览器存储空间不足或已禁用');
    }
  }

  // IndexedDB 记住上次选择的原神目录句柄
  function openHandleDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('No IndexedDB'));
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveDirHandle(handle) {
    let db = null;
    try {
      db = await openHandleDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(handle, IDB_DIR_KEY);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
    } finally {
      if (db) db.close();
    }
  }

  async function loadDirHandle() {
    let db = null;
    try {
      db = await openHandleDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(IDB_DIR_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return null;
    } finally {
      if (db) db.close();
    }
  }

  async function clearDirHandle() {
    let db = null;
    try {
      db = await openHandleDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(IDB_DIR_KEY);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
    } finally {
      if (db) db.close();
    }
  }

  // 状态
  const rawMeta = window.BEYD_META || {};
  const allTracks = Object.values(rawMeta)
    .map(m => ({
      wemId: m.wemId,
      bgmId: m.bgmId ?? null,
      order: m.order ?? 9999,
      name: m.name || m.bankName || ('ID ' + m.wemId),
      category: m.category || '其他需求',
      categoryId: m.categoryId || 104,
      eventName: m.eventName || '',
      eventId: m.eventId ?? null,
      bankId: m.bankId ?? null,
      bankName: m.bankName || '',
      segmentId: m.segmentId ?? null,
      trackId: m.trackId ?? null,
      busId: m.busId ?? null,
      bpm: m.bpm ?? null,
      timeSig: m.timeSig || '',
      durationMs: m.durationMs ?? 0,
      duration: (m.durationMs ?? 0) / 1000,
      songId: m.songId ?? null,
      songUrl: m.songUrl || '',
      album: m.album || '',
      composer: m.composer || '',
      arranger: m.arranger || '',
      orchestra: m.orchestra || '',
      stream: null
    }))
    .sort((a, b) => a.order - b.order);

  const trackByWemId = new Map(allTracks.map(t => [t.wemId, t]));
  const favorites = loadFavorites();
  const FILTER_OTHER = '其他';
  const FILTER_DEFS = [
    { key: 'album', title: '专辑', split: false },
    { key: 'composer', title: '作曲', split: true },
    { key: 'arranger', title: '编曲', split: true },
    { key: 'orchestra', title: '乐队', split: true }
  ];
  const selectedFilters = {
    album: new Set(),
    composer: new Set(),
    arranger: new Set(),
    orchestra: new Set()
  };
  const openFilterGroups = new Set(FILTER_DEFS.map(d => d.key));
  let filterOpen = false;
  let helpOpen = false;
  let activeTab = 'all';
  let searchQuery = '';
  let filteredOrder = [];
  let selectedWemId = allTracks.length > 0 ? allTracks[0].wemId : null;
  let dirLoaded = false;
  let savedHandle = null;
  let playMode = 'local'; // 'local' | 'cloud'
  let activeView = 'bgm'; // 'bgm' | 'genshin' | 'mashup' | 'sfx'
  let sidebarOpen = false;
  try {
    const sv = localStorage.getItem(STORAGE_VIEW_KEY);
    if (sv === 'sfx' || sv === 'mashup' || sv === 'genshin' || sv === 'bgm') activeView = sv;
  } catch (_) {}
  let cloudAudio = new Audio();
  cloudAudio.preload = 'metadata';
  cloudAudio.referrerPolicy = 'no-referrer';
  if ('preservesPitch' in cloudAudio) cloudAudio.preservesPitch = false;
  let cloudTrackDuration = 0;
  let pendingCloudSeekSec = null;
  let indexToken = 0;
  let playbackRate = 1.0;
  const SPEED_PRESETS = [0.5, 1.0, 1.5, 2.0];

  try {
    const ss = Number(localStorage.getItem(STORAGE_SPEED_KEY));
    if (Number.isFinite(ss) && ss >= 0.5 && ss <= 2.0) {
      playbackRate = Math.round(ss * 100) / 100;
    }
  } catch (_) {}

  try {
    const sm = localStorage.getItem(STORAGE_MODE_KEY);
    if (sm === 'cloud' || sm === 'local') playMode = sm;
  } catch (_) {}

  // 播放器状态
  let audioCtx = null;
  let gainNode = null;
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
  let toastTimer = null;

  // 读取偏好（音量、循环、倍速）
  try {
    const sv = localStorage.getItem(STORAGE_VOL_KEY);
    if (sv !== null && sv !== '') {
      const v = Number(sv);
      if (Number.isFinite(v)) volumeBar.value = String(Math.max(0, Math.min(100, v)));
    }
  } catch (_) {}
  volumeValEl.textContent = `${Math.round(Number(volumeBar.value))}%`;
  cloudAudio.volume = Number(volumeBar.value) / 100;
  speedBar.value = playbackRate.toFixed(2);
  speedValEl.textContent = `${playbackRate.toFixed(2)}×`;
  cloudAudio.playbackRate = playbackRate;
  let loopModeIdx = 0;
  try {
    const sl = localStorage.getItem(STORAGE_LOOP_KEY);
    const idx = LOOP_MODES.indexOf(sl);
    if (idx >= 0) loopModeIdx = idx;
  } catch (_) {}

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function shortEventCode(ev) {
    if (!ev) return '—';
    return ev.replace(/^Play_Music_Beyond_UGC_/i, '');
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

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-show'), 1800);
  }

  async function copyText(label, text) {
    const val = String(text ?? '');
    if (!val || val === '—') return;
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(val);
        copied = true;
      }
    } catch (_) {}
    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        copied = Boolean(document.execCommand('copy'));
      } catch (_) {
        copied = false;
      }
      ta.remove();
    }
    showToast(copied ? `已复制${label}：${val}` : `复制${label}失败，请手动复制`);
  }

  function getSelectedTrack() {
    return selectedWemId != null ? (trackByWemId.get(selectedWemId) || null) : null;
  }

  function getEffectiveDuration(t) {
    if (!t) return 0;
    if (playMode === 'cloud' && t.wemId === selectedWemId && Number.isFinite(cloudTrackDuration) && cloudTrackDuration > 0) {
      return cloudTrackDuration;
    }
    return t.duration || 0;
  }

  function getCloudAudioUrl(t) {
    if (!t || !t.songId) return '';
    return `https://music.163.com/song/media/outer/url?id=${t.songId}.mp3`;
  }

  function applyPlayModeUi() {
    const isSfx = activeView === 'sfx';
    const isMashup = activeView === 'mashup';
    const isGenshin = activeView === 'genshin';
    const isCloud = (activeView === 'bgm' || activeView === 'genshin') && playMode === 'cloud';
    document.body.classList.toggle('is-sfx-view', isSfx);
    document.body.classList.toggle('is-genshin-view', isGenshin && !isCloud);
    document.body.classList.toggle('is-cloud-mode', isCloud);
    if (isSfx) {
      modeToggleBtn.textContent = '云端暂不可用';
      modeToggleBtn.disabled = true;
      modeToggleBtn.title = '云端音效库暂不可用，请使用本地原神目录播放';
    } else if (isMashup) {
      modeToggleBtn.textContent = '仅支持本地';
      modeToggleBtn.disabled = true;
      modeToggleBtn.title = '拼好歌工作台仅支持本地原神目录离线裁剪拼接';
    } else {
      modeToggleBtn.textContent = isCloud ? '切换本地播放' : '切换云端播放';
      modeToggleBtn.disabled = false;
      modeToggleBtn.title = '';
    }
    // 使用教程按钮常驻显示
    helpAnchor.hidden = false;

    if (isCloud) {
      dirStatus.textContent = '云端模式 · 网易云音源';
      dirStatus.classList.remove('is-ready');
      dirStatus.classList.add('is-cloud');
      pickDirBtn.hidden = true;
      restoreDirBtn.hidden = true;
      resetDirBtn.hidden = true;
    } else {
      dirStatus.classList.remove('is-cloud');
      pickDirBtn.hidden = false;
      if (dirLoaded) {
        if (isSfx) {
          const cnt = window.BeydSfxApp ? window.BeydSfxApp.getIndexedCount() : 0;
          dirStatus.textContent = `已就绪 · ${cnt} 条`;
        } else if (isGenshin) {
          const cnt = window.GenshinBgmApp ? window.GenshinBgmApp.getIndexedCount() : 0;
          dirStatus.textContent = cnt > 0 ? `已就绪 · ${cnt} 首` : '需选择含 AudioAssets 的目录';
        } else {
          const count = allTracks.filter(t => t.stream).length;
          dirStatus.textContent = `已就绪 · ${count} 首`;
        }
        dirStatus.classList.toggle('is-ready', isGenshin ? (window.GenshinBgmApp && window.GenshinBgmApp.getIndexedCount() > 0) : true);
        restoreDirBtn.hidden = true;
        resetDirBtn.hidden = false;
        pickDirBtn.textContent = '更换目录';
      } else if (savedHandle) {
        dirStatus.textContent = `上次目录：${savedHandle.name}`;
        dirStatus.classList.remove('is-ready');
        restoreDirBtn.hidden = false;
        resetDirBtn.hidden = false;
        pickDirBtn.textContent = '选择原神目录';
      } else {
        dirStatus.textContent = '未关联游戏目录';
        dirStatus.classList.remove('is-ready');
        restoreDirBtn.hidden = true;
        resetDirBtn.hidden = true;
        pickDirBtn.textContent = '选择原神目录';
      }
    }
  }

  function setSidebarOpen(open) {
    sidebarOpen = Boolean(open);
    if (!appSidebar || !sidebarBackdrop || !sidebarToggleBtn) return;
    if (sidebarOpen) {
      sidebarBackdrop.hidden = false;
      requestAnimationFrame(() => {
        sidebarBackdrop.classList.add('is-open');
        appSidebar.classList.add('is-open');
      });
    } else {
      sidebarBackdrop.classList.remove('is-open');
      appSidebar.classList.remove('is-open');
      setTimeout(() => {
        if (!sidebarOpen) sidebarBackdrop.hidden = true;
      }, 210);
    }
    appSidebar.setAttribute('aria-hidden', String(!sidebarOpen));
    sidebarToggleBtn.setAttribute('aria-expanded', String(sidebarOpen));
  }

  function applyActiveView(view, persist) {
    const next = (view === 'sfx' || view === 'mashup' || view === 'genshin') ? view : 'bgm';
    const prev = activeView;
    activeView = next;
    if (persist) {
      try { localStorage.setItem(STORAGE_VIEW_KEY, activeView); } catch (_) {}
    }

    if (prev !== next) {
      if (prev === 'bgm') {
        stopPlayback(false);
      } else if (prev === 'genshin' && window.GenshinBgmApp) {
        window.GenshinBgmApp.onViewDeactivated();
      } else if (prev === 'mashup') {
        if (window.BeydMashup && window.BeydMashup.close) window.BeydMashup.close();
      } else if (prev === 'sfx' && window.BeydSfxApp) {
        window.BeydSfxApp.onViewDeactivated();
      }
    }

    const isSfx = activeView === 'sfx';
    const isMashup = activeView === 'mashup';
    const isGenshin = activeView === 'genshin';
    if (bgmWorkspace) bgmWorkspace.hidden = (isSfx || isGenshin);
    if (genshinWorkspace) genshinWorkspace.hidden = !isGenshin;
    if (sfxWorkspace) sfxWorkspace.hidden = !isSfx;
    if (helpContentBgm) helpContentBgm.hidden = activeView !== 'bgm';
    if (helpContentGenshin) helpContentGenshin.hidden = !isGenshin;
    if (helpContentMashup) helpContentMashup.hidden = !isMashup;
    if (helpContentSfx) helpContentSfx.hidden = !isSfx;

    if (window.BeydMashup) {
      if (isMashup) {
        if (!window.BeydMashup.isOpen()) window.BeydMashup.open();
      } else if (window.BeydMashup.isOpen()) {
        window.BeydMashup.close();
      }
    }

    const titleMap = {
      bgm: '千星奇域背景音乐播放站',
      genshin: '原神背景音乐播放站',
      mashup: '千星奇域拼好歌工作台',
      sfx: '千星奇域音效试听站'
    };
    const titleText = titleMap[activeView] || titleMap.bgm;
    if (brandTitle) brandTitle.textContent = titleText;
    document.title = titleText;

    for (const item of sidebarItems) {
      const matched = item.dataset.view === activeView;
      item.classList.toggle('is-active', matched);
      if (matched) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }

    applyPlayModeUi();
    if (isSfx && window.BeydSfxApp) window.BeydSfxApp.onViewActivated();
    if (isGenshin && window.GenshinBgmApp) window.GenshinBgmApp.onViewActivated();
  }

  function setPlayerState(text, playingFlag) {
    playerState.textContent = text;
    playerState.classList.toggle('is-playing', Boolean(playingFlag));
  }

  // 解析单个 .pck 的 AKPK 索引与 WEM 头部（零写盘）
  async function parsePckFile(file) {
    const hdrBuf = await file.slice(0, 28).arrayBuffer();
    if (hdrBuf.byteLength < 28) return 0;
    const hdr = new DataView(hdrBuf);
    if (readAscii(hdr, 0, 4) !== 'AKPK') return 0;

    const hdrSize = hdr.getUint32(4, true);
    const langSz = hdr.getUint32(12, true);
    const bnkSz = hdr.getUint32(16, true);
    const strmTableOff = 0x1c + langSz + bnkSz;

    const fullHdrBuf = await file.slice(0, hdrSize + 8).arrayBuffer();
    const dv = new DataView(fullHdrBuf);
    if (strmTableOff + 4 > dv.byteLength) return 0;
    const strmCnt = dv.getUint32(strmTableOff, true);

    let matched = 0;
    for (let i = 0; i < strmCnt; i++) {
      const base = strmTableOff + 4 + i * 20;
      if (base + 20 > dv.byteLength) break;
      const id = dv.getUint32(base, true);
      const blk = dv.getUint32(base + 4, true);
      const entrySize = dv.getUint32(base + 8, true);
      const off = dv.getUint32(base + 12, true);
      const fileOff = off * blk;

      if (fileOff < 0 || fileOff >= file.size) continue;
      const hdrReadLen = Math.min(1024, entrySize || 1024, file.size - fileOff);
      if (hdrReadLen < 44) continue;
      const wemHdrBuf = await file.slice(fileOff, fileOff + hdrReadLen).arrayBuffer();
      const wv = new DataView(wemHdrBuf);
      if (wv.byteLength < 44 || readAscii(wv, 0, 4) !== 'RIFF' || readAscii(wv, 8, 4) !== 'WAVE') continue;

      let pos = 12;
      let formatTag = 0, channels = 0, sampleRate = 0, blockAlign = 0, bps = 0;
      let dataOff = -1, dataSize = 0;

      while (pos + 8 <= wv.byteLength) {
        const cid = readAscii(wv, pos, 4);
        const csz = wv.getUint32(pos + 4, true);
        if (cid === 'fmt ' && pos + 8 + 16 <= wv.byteLength) {
          formatTag = wv.getUint16(pos + 8, true);
          channels = wv.getUint16(pos + 10, true);
          sampleRate = wv.getUint32(pos + 12, true);
          blockAlign = wv.getUint16(pos + 20, true);
          bps = wv.getUint16(pos + 22, true);
        } else if (cid === 'data') {
          dataOff = fileOff + pos + 8;
          dataSize = csz;
          break;
        }
        pos += 8 + csz + (csz & 1);
      }

      if (formatTag === 0x8311 && bps === 4 && channels > 0 && blockAlign > 0 && sampleRate > 0 && dataOff >= 0) {
        const frameSize = blockAlign / channels;
        if (!Number.isInteger(frameSize) || frameSize < 5) continue;
        const samplesPerFrame = 2 + (frameSize - 5) * 2;
        const totalFrames = Math.floor(dataSize / blockAlign);
        if (totalFrames <= 0) continue;
        const duration = (totalFrames * samplesPerFrame) / sampleRate;
        const streamInfo = {
          file,
          fileName: file.name,
          indexInFile: i + 1,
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

        let track = trackByWemId.get(id);
        if (!track) {
          track = {
            wemId: id,
            bgmId: null,
            order: 90000 + allTracks.length,
            name: '未知曲目 ' + id,
            category: '其他需求',
            categoryId: 104,
            eventName: '',
            eventId: null,
            bankId: null,
            bankName: '',
            segmentId: null,
            trackId: null,
            busId: null,
            bpm: null,
            timeSig: '',
            durationMs: duration * 1000,
            duration,
            stream: streamInfo,
            isUnknown: true
          };
          allTracks.push(track);
          trackByWemId.set(id, track);
        } else {
          track.stream = streamInfo;
          track.duration = duration;
        }
        matched++;
      }
    }
    return matched;
  }

  async function resolveAudioAssetsDir(rootHandle) {
    const candidates = [
      ['YuanShen_Data', 'StreamingAssets', 'AudioAssets'],
      ['StreamingAssets', 'AudioAssets'],
      ['AudioAssets'],
      []
    ];
    for (const chain of candidates) {
      let cur = rootHandle;
      let ok = true;
      for (const seg of chain) {
        try {
          cur = await cur.getDirectoryHandle(seg);
        } catch (_) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      for await (const [name, handle] of cur.entries()) {
        if (handle.kind === 'file' && /^music\d+\.pck$/i.test(name)) {
          return cur;
        }
      }
    }
    return null;
  }

  async function resolveBeyondUgcDir(rootHandle) {
    const candidates = [
      ['YuanShen_Data', 'StreamingAssets', 'AudioAssets', 'BeyondUGC'],
      ['StreamingAssets', 'AudioAssets', 'BeyondUGC'],
      ['AudioAssets', 'BeyondUGC'],
      ['BeyondUGC'],
      []
    ];
    for (const chain of candidates) {
      let cur = rootHandle;
      let ok = true;
      for (const seg of chain) {
        try {
          cur = await cur.getDirectoryHandle(seg);
        } catch (_) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      for await (const [name, handle] of cur.entries()) {
        if (handle.kind === 'file' && /^(beydmusic|beydstreamed|beydbanks)\d+\.pck$/i.test(name)) {
          return cur;
        }
      }
    }
    return null;
  }

  function clearLocalStreams() {
    for (let i = allTracks.length - 1; i >= 0; i--) {
      const t = allTracks[i];
      if (t.isUnknown) {
        trackByWemId.delete(t.wemId);
        allTracks.splice(i, 1);
      } else {
        t.stream = null;
        if (t.durationMs > 0) t.duration = t.durationMs / 1000;
      }
    }
    if (selectedWemId != null && !trackByWemId.has(selectedWemId)) {
      selectedWemId = allTracks.length > 0 ? allTracks[0].wemId : null;
    }
  }

  async function indexFromRootHandle(rootHandle, persist) {
    const myIndexToken = ++indexToken;
    if (playMode === 'local') {
      dirStatus.textContent = '正在读取…';
      dirStatus.classList.remove('is-ready');
    }

    const ugcDir = await resolveBeyondUgcDir(rootHandle);
    const audioDir = await resolveAudioAssetsDir(rootHandle);
    if (myIndexToken !== indexToken) return false;
    if (!ugcDir && !audioDir) {
      if (playMode === 'local') dirStatus.textContent = '目录不匹配';
      showToast('未找到 AudioAssets 或 BeyondUGC 目录下的音频包');
      return false;
    }

    const pckFiles = [];
    if (ugcDir) {
      for await (const [name, handle] of ugcDir.entries()) {
        if (handle.kind === 'file' && /^beydmusic\d+\.pck$/i.test(name)) {
          pckFiles.push(await handle.getFile());
        }
      }
      if (myIndexToken !== indexToken) return false;
      pckFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }

    if (window.BeydMashup && window.BeydMashup.stopIfPlaying) {
      window.BeydMashup.stopIfPlaying();
    }
    if (playMode === 'local') {
      stopPlayback(true);
    }
    clearLocalStreams();

    let totalMatched = 0;
    for (const f of pckFiles) {
      totalMatched += await parsePckFile(f);
      if (myIndexToken !== indexToken) return false;
    }

    let sfxMatched = 0;
    if (ugcDir && window.BeydSfxApp && window.BeydSfxApp.onUgcDirReady) {
      sfxMatched = await window.BeydSfxApp.onUgcDirReady(ugcDir);
      if (myIndexToken !== indexToken) return false;
    }

    let giMatched = 0;
    if (audioDir && window.GenshinBgmApp && window.GenshinBgmApp.onAudioAssetsDirReady) {
      giMatched = await window.GenshinBgmApp.onAudioAssetsDirReady(audioDir);
      if (myIndexToken !== indexToken) return false;
    }

    dirLoaded = true;
    savedHandle = rootHandle;
    if (persist) {
      await saveDirHandle(rootHandle);
      if (myIndexToken !== indexToken) return false;
    }

    if (playMode === 'local') {
      applyPlayModeUi();
      setPlayerState(isPlaying ? '播放中' : (isPaused ? '已暂停' : '已就绪'), isPlaying);
    }
    if (activeView === 'sfx') {
      showToast(`已关联音效库，共 ${sfxMatched} 条音效`);
    } else if (activeView === 'genshin') {
      showToast(giMatched > 0 ? `已关联原神本体音乐，共 ${giMatched} 首` : '未找到 AudioAssets/Music*.pck，请选择 Genshin Impact Game');
    } else {
      showToast(`已关联 ${pckFiles.length} 个包，共 ${totalMatched} 首音频`);
    }

    renderList();
    renderMeta();
    if (window.BeydPlayerBridge && window.BeydPlayerBridge.onDirChanged) {
      window.BeydPlayerBridge.onDirChanged();
    }
    return true;
  }

  // 启动时尝试从 IndexedDB 恢复上次的原神目录句柄
  async function tryRestoreSavedDir() {
    if (!window.showDirectoryPicker) return;
    const handle = await loadDirHandle();
    if (!handle) return;
    savedHandle = handle;

    try {
      const perm = await handle.queryPermission({ mode: 'read' });
      if (perm === 'granted') {
        await indexFromRootHandle(handle, false);
        return;
      }
    } catch (_) {}
    applyPlayModeUi();
  }

  // 实时解码 PTADPCM 单声道帧
  function decodeChannelFrame(bytes, frameOff, frameSize, samplesPerFrame, out) {
    let hist2 = (bytes[frameOff] | (bytes[frameOff + 1] << 8));
    if (hist2 & 0x8000) hist2 -= 0x10000;
    let hist1 = (bytes[frameOff + 2] | (bytes[frameOff + 3] << 8));
    if (hist1 & 0x8000) hist1 -= 0x10000;
    let index = bytes[frameOff + 4];
    if (index > 12) index = 12;

    let o = 0;
    out[o++] = hist2 / 32768;
    out[o++] = hist1 / 32768;

    const nibbleCount = samplesPerFrame - 2;
    for (let i = 0; i < nibbleCount; i++) {
      const b = bytes[frameOff + 5 + (i >> 1)];
      const nibble = (i & 1) ? (b >> 4) & 0xf : b & 0xf;
      const pair = PTADPCM_TABLE[index][nibble];
      let sample = pair[0] + (hist1 << 1) - hist2;
      index = pair[1];
      if (sample > 32767) sample = 32767;
      else if (sample < -32768) sample = -32768;
      out[o++] = sample / 32768;
      hist2 = hist1;
      hist1 = sample;
    }
  }

  function ensureAudioCtx() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      gainNode = audioCtx.createGain();
      gainNode.gain.value = Number(volumeBar.value) / 100;
      gainNode.connect(audioCtx.destination);
    }
    return audioCtx;
  }

  function stopPlayback(resetPos) {
    playSession++;
    pendingCloudSeekSec = null;
    if (schedulerTimer) {
      clearTimeout(schedulerTimer);
      schedulerTimer = null;
    }
    for (const src of activeSources) {
      try { src.stop(); } catch (_) {}
      try { src.disconnect(); } catch (_) {}
    }
    activeSources = [];
    try {
      cloudAudio.pause();
    } catch (_) {}
    isPlaying = false;
    isPaused = false;
    if (resetPos) {
      try { cloudAudio.currentTime = 0; } catch (_) {}
      nextFrameIdx = 0;
      playbackStartSec = 0;
      seekBar.value = '0';
      curTimeEl.textContent = '00:00';
      const readyText = playMode === 'cloud' ? '已停止' : (dirLoaded ? '已停止' : '未关联目录');
      setPlayerState(readyText, false);
    }
    updatePlayBtnState();
  }

  function getCurrentPlaySec() {
    const t = getSelectedTrack();
    if (!t) return 0;
    if (playMode === 'cloud') {
      return Number.isFinite(cloudAudio.currentTime) ? cloudAudio.currentTime : 0;
    }
    if (!isPlaying || !audioCtx) return playbackStartSec;
    return Math.max(0, Math.min(t.duration, playbackStartSec + (audioCtx.currentTime - playbackStartCtxTime) * playbackRate));
  }

  function updatePlayBtnState() {
    playPauseBtn.textContent = isPlaying ? '⏸' : '▶';
    playPauseBtn.title = isPlaying ? '暂停' : '播放';
  }

  function pickShuffleNextId() {
    if (filteredOrder.length === 0) return null;
    if (filteredOrder.length === 1) return filteredOrder[0];
    const candidates = filteredOrder.filter(id => id !== selectedWemId);
    const pool = candidates.length > 0 ? candidates : filteredOrder;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function handleTrackEnded() {
    const mode = LOOP_MODES[loopModeIdx];
    const t = getSelectedTrack();
    if (mode === 'single' && t && (playMode === 'cloud' ? Boolean(t.songId) : Boolean(t.stream))) {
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

  async function scheduleNextChunk(session) {
    const t = getSelectedTrack();
    if (!isPlaying || session !== playSession || !t || !t.stream) return;
    const s = t.stream;

    try {
      if (scheduledEndTime - audioCtx.currentTime < 1.5 && nextFrameIdx < s.totalFrames) {
        const framesToRead = Math.min(CHUNK_FRAMES, s.totalFrames - nextFrameIdx);
        const startByte = s.dataOff + nextFrameIdx * s.blockAlign;
        const byteLen = framesToRead * s.blockAlign;

        const rawBuf = await s.file.slice(startByte, startByte + byteLen).arrayBuffer();
        if (!isPlaying || session !== playSession) return;

        const bytes = new Uint8Array(rawBuf);
        const totalSamples = framesToRead * s.samplesPerFrame;
        const audioBuf = audioCtx.createBuffer(s.channels, totalSamples, s.sampleRate);
        const tmp = new Float32Array(s.samplesPerFrame);

        for (let ch = 0; ch < s.channels; ch++) {
          const chData = audioBuf.getChannelData(ch);
          for (let f = 0; f < framesToRead; f++) {
            decodeChannelFrame(bytes, f * s.blockAlign + ch * s.frameSize, s.frameSize, s.samplesPerFrame, tmp);
            chData.set(tmp, f * s.samplesPerFrame);
          }
        }

        const src = audioCtx.createBufferSource();
        src.buffer = audioBuf;
        src.playbackRate.value = playbackRate;
        src.connect(gainNode);
        const startAt = Math.max(scheduledEndTime, audioCtx.currentTime + 0.02);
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
    } catch (err) {
      if (session !== playSession) return;
      stopPlayback(false);
      setPlayerState('读取失败', false);
      showToast('本地音频读取失败，请重新选择游戏目录');
      return;
    }

    const cur = getCurrentPlaySec();
    if (!isSeeking && t.duration > 0) {
      seekBar.value = String(Math.round((cur / t.duration) * 1000));
    }
    curTimeEl.textContent = fmtTime(cur);
    schedulerTimer = setTimeout(() => scheduleNextChunk(session), 100);
  }

  async function startCloudFromSec(sec) {
    const t = getSelectedTrack();
    if (!t) return;
    const url = getCloudAudioUrl(t);
    if (!url) {
      setPlayerState('无云端音源', false);
      showToast('该曲目暂无网易云链接');
      return;
    }

    stopPlayback(false);
    const mySession = playSession;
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
        pendingCloudSeekSec = targetSec;
      } else {
        pendingCloudSeekSec = null;
        try { cloudAudio.currentTime = targetSec; } catch (_) {}
      }
    } else {
      pendingCloudSeekSec = null;
    }

    try {
      await cloudAudio.play();
      if (mySession !== playSession || playMode !== 'cloud') {
        try { cloudAudio.pause(); } catch (_) {}
        return;
      }
      if (targetSec > 0 && cloudAudio.readyState >= 1 && Math.abs(cloudAudio.currentTime - targetSec) > 0.5) {
        try { cloudAudio.currentTime = targetSec; } catch (_) {}
      }
      isPlaying = true;
      isPaused = false;
      updatePlayBtnState();
      setPlayerState('播放中', true);
    } catch (err) {
      if (mySession !== playSession || playMode !== 'cloud') return;
      if (err && err.name === 'AbortError') return;
      isPlaying = false;
      isPaused = false;
      updatePlayBtnState();
      setPlayerState('加载失败', false);
      showToast('云端音源无法播放，可点右侧「打开网易云发布页」试听');
    }
  }

  async function startFromSec(sec) {
    if (playMode === 'cloud') {
      await startCloudFromSec(sec);
      return;
    }
    const t = getSelectedTrack();
    if (!t) return;
    if (!t.stream) {
      setPlayerState('未关联目录', false);
      showToast('请先选择原神游戏目录');
      return;
    }

    const ctx = ensureAudioCtx();
    stopPlayback(false);
    const mySession = playSession;
    if (ctx.state === 'suspended') {
      await ctx.resume();
      if (mySession !== playSession || playMode !== 'local') return;
    }

    const s = t.stream;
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
    setPlayerState('播放中', true);
    scheduleNextChunk(mySession);
  }

  function getTrackFilterValues(t, def) {
    const raw = (t[def.key] || '').trim();
    if (!raw) return [FILTER_OTHER];
    if (!def.split) return [raw];
    const parts = raw.split(/\s*\/\s*/).map(s => s.trim()).filter(Boolean);
    return parts.length > 0 ? parts : [FILTER_OTHER];
  }

  function buildFilterOptions() {
    const opts = {};
    for (const def of FILTER_DEFS) {
      const counter = new Map();
      for (const t of allTracks) {
        for (const val of getTrackFilterValues(t, def)) {
          counter.set(val, (counter.get(val) || 0) + 1);
        }
      }
      const list = Array.from(counter.entries())
        .sort((a, b) => {
          if (a[0] === FILTER_OTHER) return 1;
          if (b[0] === FILTER_OTHER) return -1;
          if (b[1] !== a[1]) return b[1] - a[1];
          return a[0].localeCompare(b[0], 'zh-CN');
        })
        .map(([val]) => val);
      opts[def.key] = list;
    }
    return opts;
  }

  function getActiveFilterCount() {
    return (
      selectedFilters.album.size +
      selectedFilters.composer.size +
      selectedFilters.arranger.size +
      selectedFilters.orchestra.size
    );
  }

  function matchFilters(t) {
    for (const def of FILTER_DEFS) {
      const sel = selectedFilters[def.key];
      if (sel.size === 0) continue;
      const vals = getTrackFilterValues(t, def);
      let ok = false;
      for (const v of vals) {
        if (sel.has(v)) { ok = true; break; }
      }
      if (!ok) return false;
    }
    return true;
  }

  function setHelpOpen(open) {
    helpOpen = Boolean(open);
    helpPopover.hidden = !helpOpen;
    helpToggleBtn.setAttribute('aria-expanded', String(helpOpen));
    helpToggleBtn.classList.toggle('is-active', helpOpen);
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
    filterAnchor.hidden = false;

    const options = buildFilterOptions();
    filterGroupsEl.innerHTML = '';

    for (const def of FILTER_DEFS) {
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
      for (const val of options[def.key]) {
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
    return String(t.categoryId) === tabKey;
  }

  function matchQuery(t, q) {
    if (!q) return true;
    const low = q.toLowerCase();
    return (
      t.name.toLowerCase().includes(low) ||
      String(t.bgmId ?? '').includes(low) ||
      String(t.wemId).includes(low) ||
      t.eventName.toLowerCase().includes(low) ||
      t.bankName.toLowerCase().includes(low) ||
      t.category.toLowerCase().includes(low)
    );
  }

  function renderTabs() {
    const q = searchQuery.trim();
    const counts = {
      all: allTracks.length,
      101: 0,
      102: 0,
      103: 0,
      104: 0,
      fav: 0
    };
    for (const t of allTracks) {
      if (counts[t.categoryId] != null) counts[t.categoryId]++;
      if (favorites.has(t.wemId)) counts.fav++;
    }

    tabBar.innerHTML = '';
    for (const tab of TABS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.setAttribute('aria-selected', String(activeTab === tab.key));
      btn.className = 'tab-btn' + (activeTab === tab.key ? ' is-active' : '');
      btn.style.setProperty('--tab-color', tab.color);
      btn.innerHTML = `<span>${tab.name}</span><span class="tab-count">${counts[tab.key] || 0}</span>`;
      btn.addEventListener('click', () => {
        activeTab = tab.key;
        renderFilterPanel();
        renderList();
      });
      tabBar.appendChild(btn);
    }

    // 徽章提示
    if (q || getActiveFilterCount() > 0) {
      totalBadge.textContent = `匹配 ${filteredOrder.length} 首`;
    } else {
      totalBadge.textContent = `共 ${filteredOrder.length} 首`;
    }
  }

  function renderList() {
    const q = searchQuery.trim();
    const list = allTracks.filter(t => matchTab(t, activeTab) && matchFilters(t) && matchQuery(t, q));
    filteredOrder = list.map(t => t.wemId);

    renderTabs();
    filterAnchor.hidden = false;
    trackListScroll.innerHTML = '';

    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = activeTab === 'fav'
        ? '还没有收藏的音乐，点击任意歌曲左侧的 ☆ 即可收藏。'
        : '没有找到匹配的曲目，换个关键词试试。';
      trackListScroll.appendChild(empty);
      return;
    }

    for (const t of list) {
      const isFav = favorites.has(t.wemId);
      const catColor = CAT_COLOR[t.categoryId] || '#78a4d8';
      const row = document.createElement('div');
      row.className = 'track-row' + (t.wemId === selectedWemId ? ' is-active' : '');
      row.dataset.wemId = String(t.wemId);
      row.style.setProperty('--row-color', catColor);

      const inMashup = Boolean(window.BeydMashup && window.BeydMashup.isOpen());
      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      if (inMashup) {
        favBtn.className = 'fav-btn is-add';
        favBtn.title = '添加到当前拼好歌';
        favBtn.textContent = '+';
        favBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (window.BeydMashup && window.BeydMashup.addSegment) {
            window.BeydMashup.addSegment(t);
          }
        });
      } else {
        favBtn.className = 'fav-btn' + (isFav ? ' is-fav' : '');
        favBtn.title = isFav ? '取消收藏' : '收藏这首音乐';
        favBtn.textContent = isFav ? '★' : '☆';
        favBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (favorites.has(t.wemId)) {
            favorites.delete(t.wemId);
            showToast(`已取消收藏：${t.name}`);
          } else {
            favorites.add(t.wemId);
            showToast(`已收藏：${t.name}`);
          }
          saveFavorites();
          renderList();
        });
      }

      const idText = t.bgmId != null ? String(t.bgmId) : String(t.wemId);
      const orderText = t.order < 90000 ? `#${t.order}` : '—';
      const albumHtml = t.album ? `<span class="track-album" title="${escapeHtml(t.album)}">${escapeHtml(t.album)}</span>` : '';
      const main = document.createElement('div');
      main.className = 'track-main';
      main.innerHTML = `<span class="track-name" title="${escapeHtml(t.name)}">${escapeHtml(t.name)}</span>${albumHtml}`;

      const metaInline = document.createElement('div');
      metaInline.className = 'track-inline';
      metaInline.innerHTML = `
        <span class="track-id">${escapeHtml(idText)}</span>
        <span class="track-dur">${escapeHtml(fmtTime(t.duration))}</span>
        <span class="track-cat-pill" style="--cat-color: ${catColor}">${escapeHtml(t.category)}</span>
        <span class="track-event-tag">${escapeHtml(shortEventCode(t.eventName))}</span>
        <span class="track-order">${escapeHtml(orderText)}</span>
      `;

      row.appendChild(favBtn);
      row.appendChild(main);
      row.appendChild(metaInline);

      row.addEventListener('click', () => {
        selectAndPlay(t.wemId, playMode === 'cloud' ? Boolean(t.songId) : Boolean(t.stream));
      });
      trackListScroll.appendChild(row);
    }
  }

  function renderMeta() {
    const t = getSelectedTrack();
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

    const effDur = getEffectiveDuration(t);
    const fields = [
      { label: '歌曲名称', value: t.name, mono: false },
      { label: '曲库 ID', value: t.bgmId != null ? String(t.bgmId) : '—', mono: true },
      { label: '分类', value: t.category, mono: false },
      { label: '时长', value: fmtTime(effDur), mono: true, fieldKey: 'duration' },
      { label: '排序号', value: t.order < 90000 ? `#${t.order}` : '—', mono: true },
      { label: '专辑', value: t.album || '—', mono: false },
      { label: '作曲', value: t.composer || '—', mono: false },
      { label: '编曲', value: t.arranger || '—', mono: false },
      { label: '乐队', value: t.orchestra || '—', mono: false },
      { label: '音频格式', value: playMode === 'cloud' ? '网易云公开云端音源 (MP3)' : (t.stream ? `0x8311 · ${t.stream.channels}ch · ${t.stream.sampleRate} Hz` : '0x8311 · 2ch · 48000 Hz'), mono: playMode !== 'cloud' },
      { label: '音乐包文件名', value: t.stream ? t.stream.fileName : '未关联游戏目录', mono: true }
    ];

    for (const f of fields) {
      const row = document.createElement('div');
      row.className = 'meta-row';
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
      playerCard.style.setProperty('--theme-color', CAT_COLOR[t.categoryId] || '#d9b56c');
    }
    playerTitle.textContent = t.name;
    durTimeEl.textContent = fmtTime(effDur);
    seekBar.disabled = playMode === 'cloud' ? !t.songId : !t.stream;
  }

  function highlightActiveRow() {
    const prev = trackListScroll.querySelector('.track-row.is-active');
    if (prev) prev.classList.remove('is-active');
    const cur = trackListScroll.querySelector(`.track-row[data-wem-id="${selectedWemId}"]`);
    if (cur) {
      cur.classList.add('is-active');
      return cur;
    }
    return null;
  }

  function selectAndPlay(wemId, autoPlay) {
    if (window.BeydMashup && window.BeydMashup.stopIfPlaying) {
      window.BeydMashup.stopIfPlaying();
    }
    selectedWemId = wemId;
    cloudTrackDuration = 0;
    const row = highlightActiveRow();
    if (row) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    renderMeta();
    stopPlayback(true);
    if (autoPlay) {
      startFromSec(0);
    }
  }

  modeToggleBtn.addEventListener('click', () => {
    if (activeView !== 'bgm' && activeView !== 'genshin') return;
    stopPlayback(true);
    cloudTrackDuration = 0;
    cloudAudio.dataset.wemId = '';
    playMode = playMode === 'local' ? 'cloud' : 'local';
    try { localStorage.setItem(STORAGE_MODE_KEY, playMode); } catch (_) {}
    applyPlayModeUi();
    renderList();
    renderMeta();
    if (window.BeydSfxApp && window.BeydSfxApp.onPlayModeChanged) {
      window.BeydSfxApp.onPlayModeChanged(playMode);
    }
    if (window.GenshinBgmApp && window.GenshinBgmApp.onPlayModeChanged) {
      window.GenshinBgmApp.onPlayModeChanged(playMode);
    }
    setPlayerState(playMode === 'cloud' ? '云端就绪' : (dirLoaded ? '已就绪' : '未关联目录'), false);
    if (playMode === 'cloud') {
      showToast(activeView === 'genshin'
        ? '已切换至云端播放（网易云音源，已过滤无云端曲目）'
        : '已切换至云端播放（网易云音源）');
    } else {
      showToast('已切换至本地播放');
    }
  });

  // 事件绑定
  pickDirBtn.addEventListener('click', async () => {
    if (!window.showDirectoryPicker) {
      showToast('请使用新版 Chrome 或 Edge 打开');
      return;
    }
    let rootHandle;
    try {
      rootHandle = await window.showDirectoryPicker({ mode: 'read' });
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      showToast('打开目录失败：' + (err ? err.message : String(err)));
      return;
    }
    try {
      await indexFromRootHandle(rootHandle, true);
    } catch (err) {
      dirStatus.textContent = '读取失败';
      showToast('读取失败：' + (err ? err.message : String(err)));
    }
  });

  restoreDirBtn.addEventListener('click', async () => {
    if (!savedHandle) return;
    try {
      const perm = await savedHandle.requestPermission({ mode: 'read' });
      if (perm !== 'granted') {
        showToast('未授予读取权限');
        return;
      }
      await indexFromRootHandle(savedHandle, true);
    } catch (err) {
      showToast('恢复失败，请重新选择目录');
      restoreDirBtn.hidden = true;
    }
  });

  resetDirBtn.addEventListener('click', async () => {
    if (window.BeydMashup && window.BeydMashup.stop) {
      window.BeydMashup.stop();
    }
    if (window.BeydSfxApp && window.BeydSfxApp.onDirReset) {
      window.BeydSfxApp.onDirReset();
    }
    if (window.GenshinBgmApp && window.GenshinBgmApp.onDirReset) {
      window.GenshinBgmApp.onDirReset();
    }
    stopPlayback(true);
    clearLocalStreams();
    dirLoaded = false;
    savedHandle = null;
    await clearDirHandle();
    applyPlayModeUi();
    setPlayerState(playMode === 'cloud' ? '云端就绪' : '未关联目录', false);
    renderList();
    renderMeta();
    if (window.BeydPlayerBridge && window.BeydPlayerBridge.onDirChanged) {
      window.BeydPlayerBridge.onDirChanged();
    }
    showToast('已重置游戏目录');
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
      selectAndPlay(filteredOrder[0], playMode === 'cloud' ? true : dirLoaded);
    }
  });

  playPauseBtn.addEventListener('click', () => {
    if (window.BeydMashup && window.BeydMashup.hasActiveSession()) {
      window.BeydMashup.togglePlayPause();
      return;
    }
    const t = getSelectedTrack();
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

  stopBtn.addEventListener('click', () => {
    if (window.BeydMashup && window.BeydMashup.hasActiveSession()) {
      window.BeydMashup.stop();
      return;
    }
    stopPlayback(true);
  });

  prevBtn.addEventListener('click', () => {
    if (window.BeydMashup && window.BeydMashup.hasActiveSession()) {
      window.BeydMashup.playPrev();
      return;
    }
    if (filteredOrder.length === 0) return;
    const canPlay = playMode === 'cloud' ? true : dirLoaded;
    if (LOOP_MODES[loopModeIdx] === 'shuffle') {
      const nextId = pickShuffleNextId();
      if (nextId != null) selectAndPlay(nextId, canPlay);
      return;
    }
    const idx = filteredOrder.indexOf(selectedWemId);
    const prevIdx = idx <= 0 ? filteredOrder.length - 1 : idx - 1;
    selectAndPlay(filteredOrder[prevIdx], canPlay);
  });

  nextBtn.addEventListener('click', () => {
    if (window.BeydMashup && window.BeydMashup.hasActiveSession()) {
      window.BeydMashup.playNext();
      return;
    }
    if (filteredOrder.length === 0) return;
    const canPlay = playMode === 'cloud' ? true : dirLoaded;
    if (LOOP_MODES[loopModeIdx] === 'shuffle') {
      const nextId = pickShuffleNextId();
      if (nextId != null) selectAndPlay(nextId, canPlay);
      return;
    }
    const idx = filteredOrder.indexOf(selectedWemId);
    const nextIdx = (idx + 1) % filteredOrder.length;
    selectAndPlay(filteredOrder[nextIdx], canPlay);
  });

  function applyLoopBtn() {
    const mode = LOOP_MODES[loopModeIdx];
    loopBtn.textContent = LOOP_LABELS[mode];
    loopBtn.title = LOOP_TITLES[mode];
    loopBtn.classList.toggle('is-active', mode !== 'none');
  }

  loopBtn.addEventListener('click', () => {
    loopModeIdx = (loopModeIdx + 1) % LOOP_MODES.length;
    applyLoopBtn();
    try { localStorage.setItem(STORAGE_LOOP_KEY, LOOP_MODES[loopModeIdx]); } catch (_) {}
    showToast(LOOP_TITLES[LOOP_MODES[loopModeIdx]]);
  });

  volumeBar.addEventListener('input', () => {
    const vol = Number(volumeBar.value) / 100;
    volumeValEl.textContent = `${Math.round(Number(volumeBar.value))}%`;
    if (gainNode) gainNode.gain.value = vol;
    cloudAudio.volume = vol;
    try { localStorage.setItem(STORAGE_VOL_KEY, volumeBar.value); } catch (_) {}
  });

  function applyPlaybackRate(rate, reanchorLocal) {
    const clamped = Math.max(0.5, Math.min(2.0, Math.round(Number(rate) * 100) / 100));
    const curPos = (isPlaying && playMode === 'local') ? getCurrentPlaySec() : null;
    playbackRate = clamped;
    speedBar.value = clamped.toFixed(2);
    speedValEl.textContent = `${clamped.toFixed(2)}×`;
    cloudAudio.playbackRate = clamped;
    try { localStorage.setItem(STORAGE_SPEED_KEY, String(clamped)); } catch (_) {}
    if (reanchorLocal && curPos !== null && isPlaying && playMode === 'local') {
      startFromSec(curPos);
    }
  }

  speedBar.addEventListener('input', () => {
    const clamped = Math.max(0.5, Math.min(2.0, Math.round(Number(speedBar.value) * 100) / 100));
    if (isPlaying && playMode === 'local') {
      speedValEl.textContent = `${clamped.toFixed(2)}×`;
    } else {
      applyPlaybackRate(clamped, false);
    }
  });

  speedBar.addEventListener('change', () => {
    applyPlaybackRate(speedBar.value, true);
  });

  speedPresetBtn.addEventListener('click', () => {
    const curIdx = SPEED_PRESETS.findIndex(p => Math.abs(p - playbackRate) < 0.01);
    const nextRate = SPEED_PRESETS[(curIdx + 1) % SPEED_PRESETS.length];
    applyPlaybackRate(nextRate, true);
    showToast(`播放倍速：${nextRate.toFixed(2)}×`);
  });

  seekBar.addEventListener('input', () => {
    if (window.BeydMashup && window.BeydMashup.hasActiveSession()) {
      window.BeydMashup.onSeekInput(Number(seekBar.value) / 1000);
      return;
    }
    isSeeking = true;
    const t = getSelectedTrack();
    if (!t) return;
    curTimeEl.textContent = fmtTime((Number(seekBar.value) / 1000) * getEffectiveDuration(t));
  });

  seekBar.addEventListener('change', () => {
    if (window.BeydMashup && window.BeydMashup.hasActiveSession()) {
      window.BeydMashup.onSeekCommit(Number(seekBar.value) / 1000);
      return;
    }
    isSeeking = false;
    const t = getSelectedTrack();
    if (!t) return;
    if (playMode === 'cloud' ? !t.songId : !t.stream) return;
    const target = (Number(seekBar.value) / 1000) * getEffectiveDuration(t);
    if (isPlaying) {
      startFromSec(target);
    } else {
      playbackStartSec = target;
      if (playMode === 'cloud') {
        try { cloudAudio.currentTime = target; } catch (_) {}
      }
      isPaused = true;
      curTimeEl.textContent = fmtTime(target);
      setPlayerState('已暂停', false);
    }
  });

  // 云端 <audio> 事件同步
  function syncCloudDuration() {
    if (playMode !== 'cloud') return;
    const t = getSelectedTrack();
    if (!t || cloudAudio.dataset.wemId !== String(t.wemId)) return;
    if (pendingCloudSeekSec != null && cloudAudio.readyState >= 1) {
      const seekTo = pendingCloudSeekSec;
      pendingCloudSeekSec = null;
      try { cloudAudio.currentTime = seekTo; } catch (_) {}
    }
    if (Number.isFinite(cloudAudio.duration) && cloudAudio.duration > 0) {
      cloudTrackDuration = cloudAudio.duration;
      durTimeEl.textContent = fmtTime(cloudTrackDuration);
      const durRow = metaFields.querySelector('.meta-row[data-field="duration"]');
      if (durRow) {
        const valEl = durRow.querySelector('.meta-value');
        if (valEl) valEl.textContent = fmtTime(cloudTrackDuration);
      }
    }
  }
  cloudAudio.addEventListener('loadedmetadata', syncCloudDuration);
  cloudAudio.addEventListener('durationchange', syncCloudDuration);
  cloudAudio.addEventListener('timeupdate', () => {
    if (playMode !== 'cloud' || isSeeking) return;
    const t = getSelectedTrack();
    if (!t || cloudAudio.dataset.wemId !== String(t.wemId)) return;
    const cur = cloudAudio.currentTime || 0;
    const dur = cloudTrackDuration || getEffectiveDuration(t);
    curTimeEl.textContent = fmtTime(cur);
    if (dur > 0) seekBar.value = String(Math.round((cur / dur) * 1000));
  });
  cloudAudio.addEventListener('waiting', () => {
    if (playMode === 'cloud' && isPlaying) setPlayerState('缓冲中…', false);
  });
  cloudAudio.addEventListener('playing', () => {
    if (playMode === 'cloud') {
      isPlaying = true;
      isPaused = false;
      updatePlayBtnState();
      setPlayerState('播放中', true);
    }
  });
  cloudAudio.addEventListener('ended', () => {
    if (playMode === 'cloud') handleTrackEnded();
  });
  cloudAudio.addEventListener('error', () => {
    if (playMode !== 'cloud' || !isPlaying) return;
    isPlaying = false;
    isPaused = false;
    updatePlayBtnState();
    setPlayerState('加载失败', false);
    showToast('云端音源加载失败，可点右侧「打开网易云发布页」试听');
  });

  filterToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setFilterOpen(!filterOpen);
  });

  filterPopover.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  resetFilterBtn.addEventListener('click', () => {
    for (const def of FILTER_DEFS) selectedFilters[def.key].clear();
    renderFilterPanel();
    renderList();
  });

  helpToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setFilterOpen(false);
    setHelpOpen(!helpOpen);
  });

  helpPopover.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  initAppBtn.addEventListener('click', async () => {
    const ok = confirm('确定要初始化网页吗？这将清空所有收藏、拼好歌、音量/倍速/模式偏好以及记住的原神目录，并刷新页面。');
    if (!ok) return;
    try {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('beydmusic_') || k.startsWith('beydsfx_') || k.startsWith('genshinbgm_'))) keysToRemove.push(k);
      }
      keysToRemove.forEach(k => localStorage.removeItem(k));
    } catch (_) {}
    try {
      await clearDirHandle();
      if (window.indexedDB) {
        await new Promise((resolve) => {
          const req = indexedDB.deleteDatabase(IDB_NAME);
          req.onsuccess = resolve;
          req.onerror = resolve;
          req.onblocked = resolve;
        });
      }
    } catch (_) {}
    location.reload();
  });

  document.addEventListener('click', () => {
    if (filterOpen) setFilterOpen(false);
    if (helpOpen) setHelpOpen(false);
  });

  if (sidebarToggleBtn) {
    sidebarToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setFilterOpen(false);
      setHelpOpen(false);
      setSidebarOpen(!sidebarOpen);
    });
  }
  if (sidebarCloseBtn) {
    sidebarCloseBtn.addEventListener('click', () => setSidebarOpen(false));
  }
  if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));
  }
  for (const item of sidebarItems) {
    item.addEventListener('click', () => {
      const target = item.dataset.view;
      if (target) applyActiveView(target, true);
      setSidebarOpen(false);
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebarOpen) setSidebarOpen(false);
  });

  // 向「拼好歌」工作台暴露桥接接口
  window.BeydPlayerBridge = {
    getAllTracks: () => allTracks,
    getTrackByWemId: (id) => trackByWemId.get(Number(id)) || null,
    isDirLoaded: () => dirLoaded,
    getPlayMode: () => playMode,
    getActiveView: () => activeView,
    getVolumePct: () => Math.round(Number(volumeBar.value)),
    getPlaybackRate: () => playbackRate,
    decodeChannelFrame,
    ensureAudioCtx,
    stopMainPlayback: () => stopPlayback(false),
    renderList,
    renderMeta,
    setPlayerLocked: (locked) => {
      const flag = Boolean(locked);
      volumeBar.disabled = flag;
      speedBar.disabled = flag;
      speedPresetBtn.disabled = flag;
      loopBtn.disabled = flag;
      if (flag) {
        loopBtn.textContent = '列表循环↻';
        loopBtn.title = '试听拼好歌/原曲片段时固定为列表循环';
        loopBtn.classList.add('is-active');
      } else {
        applyLoopBtn();
      }
    },
    setPlayerDisplay: ({ title, stateText, playing, curSec, durSec, themeColor }) => {
      if (title != null) playerTitle.textContent = title;
      if (stateText != null) setPlayerState(stateText, playing);
      if (playing != null) {
        playPauseBtn.textContent = playing ? '⏸' : '▶';
        playPauseBtn.title = playing ? '暂停' : '播放';
      }
      if (durSec != null) durTimeEl.textContent = fmtTime(durSec);
      if (curSec != null) {
        curTimeEl.textContent = fmtTime(curSec);
        if (durSec && durSec > 0) {
          seekBar.value = String(Math.round(Math.min(1, curSec / durSec) * 1000));
        } else {
          seekBar.value = '0';
        }
      }
      if (themeColor && playerCard) {
        playerCard.style.setProperty('--theme-color', themeColor);
      }
    },
    showToast,
    copyText,
    fmtTime,
    onDirChanged: () => {
      if (window.BeydMashup && window.BeydMashup.refresh) window.BeydMashup.refresh();
    }
  };

  // 初始化
  applyLoopBtn();
  applyActiveView(activeView, false);
  renderFilterPanel();
  renderList();
  renderMeta();
  setPlayerState(playMode === 'cloud' ? '云端就绪' : '未关联目录', false);
  tryRestoreSavedDir();
})();
