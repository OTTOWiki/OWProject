/**
 * OWProject — 入口
 */
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { loadThreeModule } from './bg3d/threeLoader.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { getAssetPaths, preloadArtAssets } from './assets.js';
import { getSpritePaths, preloadSprites } from './sprites.js';
import { getPlayfieldBgPaths, preloadPlayfieldBg } from './playfieldBg.js';
import { getStageBackdropPaths, preloadStageBackdrops } from './stageBackdrop.js';
import { getBulletArtPaths, preloadBulletArt } from './draw/bulletArt.js';
import { VERSION_LABEL, applyVersionToDom } from './version.js';
import { installDebug } from './debug.js';
import { startBulletShowcase } from './debugBullets.js';
import { loadReplay } from './replayStore.js';
import { validateAnyReplay } from './replay.js';
import { isReplayPlayRequestCurrent } from './replayScreen.js';
import { bindScoreRanking } from './scoreRanking.js';
import { onStorageError } from './storage.js';
import { initLoadingPetals } from './loadingPetals.js';

const canvas = document.getElementById('playfield');
const itemBtn = document.getElementById('btn-item');
const bombBtn = document.getElementById('btn-bomb');
const pauseBtn = document.getElementById('btn-pause');
const slowBtn = document.getElementById('btn-slow');
const rotateGate = document.getElementById('rotate-gate');

/** 供竖屏门禁读取当前对局（boot 内创建） */
let activeGame = null;

/**
 * 竖屏门禁：仅横屏可玩。进入竖屏就以全屏提示覆盖，
 * 若对局正在进行则先暂停，旋转回横屏后由玩家自行继续。
 */
function installRotationGate(getGame) {
  const portrait = window.matchMedia?.('(orientation: portrait)');
  const app = document.getElementById('app');
  let blocking = false;
  const sync = () => {
    const next = !!portrait?.matches;
    if (next === blocking) return;
    blocking = next;
    rotateGate?.classList.toggle('hidden', !blocking);
    document.documentElement.classList.toggle('rotate-required', blocking);
    if (app) app.inert = blocking;
    if (!blocking) return;
    const game = getGame?.();
    if (game && !game.overlayMode
      && (game.state === 'playing' || game.state === 'dialogue' || game.state === 'stageTransit')) {
      game._openPause?.();
    }
  };
  portrait?.addEventListener?.('change', sync);
  window.addEventListener('resize', sync);
  window.addEventListener('orientationchange', sync);
  sync();
  return { sync, isBlocking: () => blocking };
}

const elLoad = document.getElementById('load-screen');
const elFill = document.getElementById('load-fill');
const elPct = document.getElementById('load-text');
const elStatus = document.getElementById('load-status');
const elProgress = document.getElementById('load-progress');
const btnReload = document.getElementById('load-reload');
const elFatal = document.getElementById('fatal-screen');
const elFatalMsg = document.getElementById('fatal-message');
let loadingPetals = null;

const elSaveToast = document.getElementById('save-toast');
let saveToastTimer = 0;
onStorageError(() => {
  if (!elSaveToast) return;
  elSaveToast.textContent = '本地存档写入失败，本局进度可能无法保存';
  elSaveToast.classList.remove('hidden');
  window.clearTimeout(saveToastTimer);
  saveToastTimer = window.setTimeout(() => {
    elSaveToast.classList.add('hidden');
  }, 4500);
});

function errorText(error, fallback = '未知错误') {
  const text = error?.message || (error == null ? '' : String(error));
  return String(text || fallback).replace(/\s+/g, ' ').trim() || fallback;
}

/**
 * Updates the measurable resource progress indicator.
 * @param {number} pct - Processed-resource percentage, clamped to 0..100.
 */
function setLoadProgress(pct) {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  if (elFill) elFill.style.width = `${p}%`;
  if (elPct) elPct.textContent = `${p}%`;
  if (elProgress) elProgress.setAttribute('aria-valuenow', String(p));
  loadingPetals?.setProgress(p);
}

function setLoadProgressVisible(visible) {
  if (elProgress) elProgress.hidden = !visible;
  if (elPct) elPct.hidden = !visible;
}

function setLoadStatus(text) {
  if (elStatus) elStatus.textContent = text;
  else if (elLoad) elLoad.dataset.status = text;
}

/** 限时包装：超时按启动失败上报，避免卡在加载层。 */
function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`${label}超时`));
    }, ms);
    Promise.resolve(promise).then((value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    }, (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
  });
}

function setRecoveryControls() {
  if (btnReload) btnReload.hidden = false;
  elLoad?.setAttribute('aria-busy', 'false');
  loadingPetals?.setPaused(true);
  btnReload?.focus();
}

function bindLoaderControls() {
  if (btnReload && btnReload.dataset.bootReloadBound !== '1') {
    btnReload.addEventListener('click', () => {
      window.location.reload();
    });
    btnReload.dataset.bootReloadBound = '1';
  }
}

/**
 * 加载全部玩家可见的图片资源：任一失败都让启动失败（不再提供带病进入）。
 * 通用 Image 预载负责进度与可用性校验；各模块随后预热自己的渲染缓存（复用浏览器缓存，
 * 保证首帧不缺图）。
 */
async function preloadAll() {
  const imagePaths = [...new Set([
    ...getAssetPaths(),
    ...getSpritePaths(),
    ...getPlayfieldBgPaths(),
    ...getStageBackdropPaths(),
    ...getBulletArtPaths(),
  ])];
  const total = imagePaths.length;
  let processed = 0;
  let loaded = 0;
  const failures = [];

  const note = (result) => {
    processed += 1;
    if (result.status === 'loaded') loaded += 1;
    if (result.issue) failures.push(result);
    setLoadProgress(total ? (processed / total) * 100 : 100);
    const suffix = failures.length ? `（${failures.length} 项失败）` : '';
    setLoadStatus(`正在加载资源 ${processed}/${total}${suffix}`);
  };

  setLoadProgress(0);
  setLoadProgressVisible(true);
  setLoadStatus(total ? `正在加载资源 0/${total}` : '无需加载资源');

  const imageTask = (src) => new Promise((resolve) => {
    const img = new Image();
    let timer = 0;
    let settled = false;
    const finish = (status, error = null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      const result = {
        type: 'image',
        path: src,
        status,
        issue: status === 'failed' || status === 'timeout',
        error,
      };
      note(result);
      resolve(result);
    };
    img.onload = () => finish('loaded');
    img.onerror = () => finish('failed', new Error(`图片加载失败: ${src}`));
    timer = setTimeout(
      () => finish('timeout', new Error(`图片加载超时: ${src}`)),
      8000,
    );
    try {
      img.src = src;
    } catch (error) {
      finish('failed', error);
      return;
    }
    // A cached success/error may not dispatch an event after handlers are set.
    if (img.complete) {
      queueMicrotask(() => {
        if (img.naturalWidth) finish('loaded');
        else if (img.complete) finish('failed', new Error(`图片加载失败: ${src}`));
      });
    }
  });

  await Promise.all(imagePaths.map(imageTask));
  if (total) setLoadProgress(100);
  if (failures.length) {
    const first = failures[0];
    throw new Error(`玩家可见图片资源加载失败：${first.path}（共 ${failures.length} 项失败）`);
  }
  setLoadStatus(`资源处理完成（${loaded}/${total} 成功）`);

  // 渲染侧缓存预热：图片已在浏览器缓存中，这里补齐各模块自己的解码/构建状态，
  // 保证首帧不会以“贴图还没到”为由降级。任一失败仍是启动失败。
  setLoadProgressVisible(false);
  setLoadStatus('正在准备画面素材');
  await withTimeout(Promise.all([
    preloadArtAssets(),
    preloadSprites(),
    preloadBulletArt(),
    preloadPlayfieldBg(),
    preloadStageBackdrops(),
  ]), 30000, '画面素材准备');
}
/**
 * 启动工作全部完成后移除加载层；元素同步移除，调用方随后可直接展示菜单。
 */
function dismissLoadScreen() {
  if (!elLoad || elLoad.dataset.dismissed) return;
  elLoad.dataset.dismissed = '1';
  loadingPetals?.cancel();
  loadingPetals = null;
  elLoad.classList.add('done');
  elLoad.remove();
}

/** 启动失败：保留加载层与按钮，给出中文原因并允许重新加载。 */
function showBootFailure(error) {
  if (!elLoad) return;
  try { activeGame?.stop(); } catch (err) { console.warn('[boot] stop failed:', err); }
  elLoad.setAttribute('aria-busy', 'false');
  elLoad.dataset.dismissed = '';
  elLoad.classList.remove('done');
  setLoadProgressVisible(false);
  setRecoveryControls();
  setLoadStatus(`启动失败：${errorText(error)}。请点击“重新加载”。`);
}

/** 运行期不可恢复的画面错误：停游戏、显示全屏错误，只允许重新加载（不静默降级）。 */
function showFatalError(error) {
  console.error('[fatal render]', error);
  try { activeGame?.stop(); } catch (err) { console.warn('[fatal] stop failed:', err); }
  if (elFatalMsg) elFatalMsg.textContent = errorText(error, '未知渲染错误');
  // 阻断背后菜单/对局的键盘与指针交互，只留重新加载
  document.getElementById('app')?.setAttribute('inert', '');
  elFatal?.classList.remove('hidden');
  document.getElementById('fatal-reload')?.focus?.();
}

/**
 * 启动：预载全部玩家可见资源（Three、图片、弹幕、精灵、版面背景、外围底材），
 * 任一必需资源失败即显示启动失败与重新加载，不再允许带病进入或降级出画。
 */
async function boot() {
  bindLoaderControls();
  try {
    loadingPetals = initLoadingPetals(elLoad);
  } catch (e) {
    // 落花只是装饰；初始化失败不能阻塞加载。
    console.warn('Loading petals init failed:', e);
  }
  setLoadProgress(0);
  setLoadProgressVisible(true);
  setLoadStatus('正在准备启动资源');

  // Three.js 多 CDN 加载与图片预载并行（首个镜像成功即固化）；失败 = 启动失败。
  const threeReady = loadThreeModule();

  // Audio 先于预载创建：boot 时尝试建立 context，BGM 改为首次 playTrack 按需解码。
  // ensure() 在部分移动端可能保持 suspended；未能开播的曲目在首次手势后重试。
  const audio = new AudioEngine();
  const input = new Input();

  try {
    try {
      await audio.ensure();
    } catch (e) {
      // AudioContext may be blocked until a gesture; this is not a startup failure.
      console.warn('AudioContext init:', e);
      setLoadStatus('音频等待用户手势，继续准备其他资源');
    }

    setLoadStatus('正在加载 Three.js');
    await threeReady;
    await preloadAll();
  } catch (e) {
    console.error('Boot preparation failed:', e);
    showBootFailure(e);
    return;
  }

  // 首次用户手势：resume + 重试未能开播的 BGM（移动端 suspended 时常见）
  let audioUnlocked = false;
  const unlockAudio = () => {
    if (audioUnlocked) return;
    audioUnlocked = true;
    audio.unlock().catch(() => {});
  };
  window.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  try {
    let game = null;
    /** 录像播放请求代际：异步载入返回后丢弃过期/已离开录像屏的结果 */
    let replayPlayToken = 0;
    /** 失败反馈复用录像屏 #replay-status：先重渲染列表（会复位状态行）再写错误 */
    const showReplayReadError = (text) => {
      ui.showReplayScreen();
      ui.replay._setStatus(text, true);
    };
    const ui = new UI({
      audio,
      onStartGame(opts, presentation) {
        unlockAudio();
        input.reloadKeys();
        try {
          return game.start(opts, presentation);
        } catch (error) {
          game.stop();
          throw error;
        }
      },
      onSettingsChange(s) {
        input.reloadKeys(); // 键位重绑后立即同步运行时输入
        if (game) game.applySettings(s);
        else {
          input.applySettings(s);
          audio.setMusicVolume(s.musicVolume);
        }
      },
      onPlayReplay(replayId) {
        const token = ++replayPlayToken;
        const stillOnReplayScreen = () => isReplayPlayRequestCurrent(
          token, replayPlayToken, !!ui.replay.isActive(),
        );
        loadReplay(replayId)
          .then((data) => {
            // 等待 IndexedDB 期间已返回/离开录像屏，或已发起新请求：丢弃结果，不强行切屏
            if (!stillOnReplayScreen()) return;
            if (!data) {
              console.warn('[replay] not found:', replayId);
              showReplayReadError('录像读取失败：本机已找不到这条录像');
              return;
            }
            if (!validateAnyReplay(data)) {
              console.warn('[replay] rejected:', replayId);
              showReplayReadError('录像读取失败：数据损坏或版本不受支持');
              return;
            }
            ui.showGame();
            if (!game.startReplay(data)) {
              console.warn('[replay] start failed:', replayId);
              showReplayReadError('录像读取失败：无法开始回放');
            }
          })
          .catch((e) => {
            console.error('[replay] load failed:', e);
            if (!stillOnReplayScreen()) return;
            showReplayReadError('录像读取失败：本地录像存储不可用');
          });
      },
    });

    game = new Game({ canvas, input, audio, ui, onFatal: showFatalError });
    activeGame = game;
    // 启动时套用本地设置
    game.applySettings();
    installDebug(game);
    bindScoreRanking(game);
    // 首章 3D 舞台在菜单前构建：WebGL/后处理/贴图任一失败立即暴露为启动失败。
    setLoadStatus('正在准备关卡舞台');
    game.playBg.warmup('s1_mid');
    if (game.playBg.failed) throw game.playBg.error || new Error('关卡舞台初始化失败');
    // 菜单之后运行期失败：显示错误面板并停住游戏（不再静默降级）。
    game.playBg.onError = (err) => showFatalError(err);

    // Item / Bomb use Input's one-shot frame flags; Pause owns one pointer press.
    // Pointer events prevent touch compatibility mouse events from toggling twice.
    input.bindTouchButtons(itemBtn, bombBtn);
    input.bindSlowButton(slowBtn);
    if (pauseBtn) {
      let activePointerId = null;
      let legacyActive = false;
      const togglePause = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!game.running) return;
        if (game.overlayMode === 'pause') game._hideOverlay();
        else if (!game.overlayMode) game._openPause();
      };
      const pressVis = () => pauseBtn.classList.add('active');
      const releaseVis = () => {
        activePointerId = null;
        legacyActive = false;
        pauseBtn.classList.remove('active');
      };
      const pointerDown = (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (activePointerId != null) return;
        activePointerId = e.pointerId;
        pressVis();
        togglePause(e);
        try { pauseBtn.setPointerCapture(e.pointerId); } catch (_) { /* detached button */ }
      };
      const pointerRelease = (e) => {
        if (activePointerId != null && e.pointerId !== activePointerId) return;
        releaseVis();
      };
      const keyboardClick = (e) => {
        // Native button activation (Enter/Space) has detail 0; pointer clicks do not.
        if (e.detail !== 0) return;
        input.pressed.delete('Enter');
        input.pressed.delete('Space');
        togglePause(e);
      };
      const clearOnFocusLoss = () => releaseVis();
      if (window.PointerEvent) {
        pauseBtn.addEventListener('pointerdown', pointerDown, { passive: false });
        pauseBtn.addEventListener('pointerup', pointerRelease);
        pauseBtn.addEventListener('pointercancel', pointerRelease);
        pauseBtn.addEventListener('lostpointercapture', pointerRelease);
        pauseBtn.addEventListener('pointerleave', pointerRelease);
      } else {
        const legacyDown = (e) => {
          if (e.type === 'mousedown' && e.button !== 0) return;
          if (legacyActive) return;
          legacyActive = true;
          pressVis();
          togglePause(e);
        };
        const legacyUp = () => {
          if (!legacyActive) return;
          releaseVis();
        };
        pauseBtn.addEventListener('touchstart', legacyDown, { passive: false });
        pauseBtn.addEventListener('touchend', legacyUp, { passive: true });
        pauseBtn.addEventListener('touchcancel', legacyUp, { passive: true });
        pauseBtn.addEventListener('mousedown', legacyDown);
        pauseBtn.addEventListener('mouseup', legacyUp);
        pauseBtn.addEventListener('mouseleave', legacyUp);
      }
      pauseBtn.addEventListener('click', keyboardClick);
      window.addEventListener('blur', clearOnFocusLoss);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') clearOnFocusLoss();
      });
    }

    // 对话/选线的点击改走 input.tap（会进录像快照），不直调 game 方法，
    // 否则点击绕过 withSeededRng + 快照，回放会卡对话/卡选线且种子流偏移。
    const setTap = (x) => { if (game) game.input.tap = { x, y: 0 }; };

    const dialogueBox = document.getElementById('dialogue-box');
    dialogueBox?.addEventListener('click', (e) => {
      if (e.target.closest?.('a')) return; // 链接点击放行（不推进对话）
      if (game.state === 'dialogue') setTap(1);
    });
    // 路线选择：对话层遮挡时也可点左右半区（触屏 pointer 兼容）
    const routePickFromClientX = (clientX) => {
      if (game.state !== 'routeSelect') return;
      const rect = canvas.getBoundingClientRect();
      const x = (clientX - rect.left) * (canvas.width / rect.width);
      setTap(x);
    };
    dialogueBox?.addEventListener('pointerup', (e) => {
      if (game.state !== 'routeSelect') return;
      e.preventDefault();
      routePickFromClientX(e.clientX);
    });
    // 鼠标 / 部分触屏：版面左右点选（touch 主路径走 input.tap）
    canvas.addEventListener('pointerup', (e) => {
      if (game.state !== 'routeSelect') return;
      if (e.pointerType === 'touch') return; // 由 input.tap 处理，避免双触发
      routePickFromClientX(e.clientX);
    });

    const unlockTrackPreload = () => {
      // 首次手势后补预载第一面 BGM（loadAudioBuffer 是现行 API；旧 loadTrackData 已不存在）
      audio.loadAudioBuffer('s1_mid').catch(() => {});
      window.removeEventListener('pointerdown', unlockTrackPreload);
      window.removeEventListener('keydown', unlockTrackPreload);
    };
    window.addEventListener('pointerdown', unlockTrackPreload);
    window.addEventListener('keydown', unlockTrackPreload);

    applyVersionToDom();
    setLoadProgressVisible(false);
    dismissLoadScreen();
    ui.showMenu();

    // 调试入口：?bulletdebug=1 直接进入弹种调试台（本地调试/截图用，正常流程不触发）
    if (/[?&]bulletdebug=1/.test(location.search)) {
      try {
        startBulletShowcase(game);
      } catch (e) {
        console.warn('[bulletdebug] showcase failed:', e);
      }
    }

    console.info(
      '%cOTTOWiki Project',
      'color:#5eead4;font-size:16px;font-weight:bold',
      VERSION_LABEL,
      'loaded.',
    );
  } catch (e) {
    console.error('Boot failed:', e);
    showBootFailure(e);
  }
}

document.getElementById('fatal-reload')?.addEventListener('click', () => window.location.reload());
installRotationGate(() => activeGame);
boot().catch((e) => {
  console.error('Boot crashed:', e);
  showBootFailure(e);
});
