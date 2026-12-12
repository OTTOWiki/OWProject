import {
  LOGICAL_W, PLAYER_DEFS, BALANCE, REPLAY_VERSION,
  getDifficulty,
} from './config.js';
import { Player } from './entities.js';
import { drawGameFrame } from './gameDraw.js';
import {
  bindOverlayClicks, hideOverlay, openPause, showOverlay, handleOverlayInput,
} from './gameOverlay.js';
import {
  startChapter, advanceCombat, advanceDialogue, finishChapter, cancelAdvance, tickAdvance,
  chooseRoute, setEndingCinematic, gameClear, showDialogueLine,
} from './chapterFlow.js';
import {
  updateStageTransit, addScore, spawnItem,
} from './gameCombat.js';
import { buildChapterList } from './stages/index.js';
import { getDialogues } from './dialogue.js';
import { chapterStageLabel } from './chapterLabel.js';
import { loadHiscore, loadSettings } from './storage.js';
import { withSeededRng, createRng, randomSeed } from './rng.js';
import {
  buildReplay, validateAnyReplay, createPlayer, createReplayInput,
} from './replay.js';
import { REPLAY_CLEAR_COMBAT_EDGES_FLAG } from './replayCodec.js';
import { saveReplay } from './replayStore.js';
import { formatRunStats } from './runStats.js';
import { handleScoreRankingKey, isScoreRankingOpen } from './scoreRanking.js';
import { createPlayfieldBackground } from './playfieldBg.js';
import {
  createHudCache, updateGameHud,
} from './hud.js';
import { getDebugTimeScale, debugTick, debugAffectsGameplay } from './debug.js';
import { applyEnemyDifficulty, applyEnemyBulletDifficulty } from './spawnScale.js';
import { purgeDeadBullets, releaseBulletList } from './bulletPool.js';
import { releaseParticleList, releaseParticle } from './particlePool.js';
import { purgeDeadItems, releaseItemList } from './itemPool.js';
import { createCombatEdges, captureCombatEdges, clearCombatEdges } from './combatEdges.js';

/**
 * Game 门面：构造 / start / stop / 主循环 / spawn API。
 * 章节与战斗逻辑在 chapterFlow / gameCombat；debug 与 main 仍可经本类薄入口调用。
 */
export class Game {
  constructor({ canvas, input, audio, ui, onFatal }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = input;
    this.audio = audio;
    this.ui = ui;
    /** 运行期不可恢复的画面错误：停循环并交给入口显示错误面板（不画降级帧） */
    this.onFatal = onFatal || null;

    this.chapters = buildChapterList();
    /** @type {Map<number, number>} chapter id → chapters 下标 */
    this.chapterIndexById = new Map(this.chapters.map((c, i) => [c.id, i]));
    /** stageKey+kind 快速定位（跳线用） */
    this._chapterIndexByStageMid = new Map();
    this._chapterIndexByStageAny = new Map();
    for (let i = 0; i < this.chapters.length; i++) {
      const c = this.chapters[i];
      const sk = String(c.stageKey);
      if (c.kind === 'mid' && !this._chapterIndexByStageMid.has(sk)) {
        this._chapterIndexByStageMid.set(sk, i);
      }
      if (!this._chapterIndexByStageAny.has(sk)) {
        this._chapterIndexByStageAny.set(sk, i);
      }
    }

    this.running = false;
    this.paused = false;
    this._orientationBlocked = false;
    this._pauseOnStart = false;
    this.mode = 'story'; // story | practice | stage | extra | nomiss
    this.raf = 0;
    this.lastT = 0;
    this.playBg = createPlayfieldBackground(document.getElementById('playfield-bg3d'));
    this._lastBgMode = null;
    const initSettings = loadSettings();
    this.playerBulletOpacity = initSettings.playerBulletOpacity;
    /** 描画帧率上限：0 = 不限制；>0 = 24–240（仅限描画，逻辑固定 60） */
    this.fpsLimit = initSettings.fpsLimit; // loadSettings 已归一为 0（无限制）或 24–240
    /** 逻辑步进银行（ms），累加 rAF 间隔后按固定 60fps 扣款 */
    this._fpsBankMs = 0;
    /** 描画节流：上次实际出帧的 performance.now()；0 表示尚未出过帧 */
    this._lastDrawT = 0;
    this._hudCache = createHudCache();
    this.playerBullets = [];
    this.enemyBullets = [];
    this.items = [];
    this.particles = [];
    this._homeList = null;
    this._homeTarget = null;
    /** 版面左上角：描画帧率（约 0.5s 平滑，仅统计实际 _draw 次数） */
    this._fps = 0;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._fpsLastDrawT = null;

    /** 录像/回放状态 */
    this.replaying = false;       // 回放中
    this.recording = false;       // 录制缓冲中（普通对局常开）
    this.replay = null;           // 当前回放的录像对象
    this._replaySeed = null;
    this._rngNext = null;         // 种子 PRNG 的 next（null=Math.random）
    this._recordFrames = [];      // [{s, i}] 原始帧缓冲
    this._recordClearCombatEdges = false;
    this._startChapterId = null;  // 录像头部：本局起始章节 id
    this._startLives = null;      // 录像头部：起始残机（practice 自定义）
    this.realInput = input;       // 真实输入（回放控制键用）
    this._replayInput = null;     // 回放时注入 game.input 的虚拟输入
    this._replayPlayer = null;
    this._replayFast = false;
    this._replayDone = false;
    this._replayRun = null;       // 异步保存只更新发起对局的状态
    this._replaySaved = false;    // 本局录像已保存（防重复保存）
    this._replaySaving = false;   // 保存进行中（防连点）

    this._bindUI();
  }

  /** 按章节 id 取下标；未知 id → 0 */
  _indexForChapterId(id) {
    const idx = this.chapterIndexById.get(id);
    return idx != null ? idx : 0;
  }

  /** 从设置同步运行时参数（菜单改设置后 / 开局） */
  applySettings(settings) {
    const s = settings || loadSettings();
    this.playerBulletOpacity = s.playerBulletOpacity;
    this.mobileSpeedLimit = s.mobileSpeedLimit;
    if (s.fpsLimit !== this.fpsLimit) {
      this.fpsLimit = s.fpsLimit;
      this._lastDrawT = 0;
    }
    // 录制中切换“单击发射”会让录像头（全局 shotToggleMode）与已录帧语义错位：
    // 本局保持开录时的输入模式，设置仍持久化、下一局生效（不新增帧字段，录像格式不变）。
    // 回放中同理不应用（回放输入的 shotToggleMode 来自录像头）。
    const freezeShotToggle = (this.recording && !this.replaying && this._recordFrames.length > 0)
      || this.replaying;
    this.realInput.applySettings(freezeShotToggle
      ? { ...s, shotToggle: this.realInput.shotToggleMode }
      : s);
    this.audio.setMusicVolume(s.musicVolume);
  }

  _bindUI() {
    this.el = {
      screenGame: document.getElementById('screen-game'),
      score: document.getElementById('ui-score'),
      scoreCompact: document.getElementById('ui-score-compact'),
      scoreDetails: document.getElementById('ui-score-details'),
      hiscore: document.getElementById('ui-hiscore'),
      lives: document.getElementById('ui-lives'),
      bombs: document.getElementById('ui-bombs'),
      edit: document.getElementById('ui-edit'),
      editValue: document.getElementById('ui-edit-value'),
      editMeter: document.getElementById('ui-edit-meter'),
      unstable: document.getElementById('ui-unstable'),
      tendency: document.getElementById('ui-tendency'),
      chapterTendency: document.getElementById('ui-chapter-tendency'),
      chapter: document.getElementById('ui-chapter'),
      bonus: document.getElementById('ui-bonus'),
      playerName: document.getElementById('ui-player-name'),
      difficulty: document.getElementById('ui-difficulty'),
      combo: document.getElementById('ui-combo'),
      comboRow: document.getElementById('ui-combo-row'),
      mode: document.getElementById('ui-mode'),
      modeReplay: document.getElementById('ui-mode-replay'),
      modeNomiss: document.getElementById('ui-mode-nomiss'),
      modePractice: document.getElementById('ui-mode-practice'),
      modeStage: document.getElementById('ui-mode-stage'),
      stageLabel: document.getElementById('stage-label'),
      dialogueBox: document.getElementById('dialogue-box'),
      dialogueName: document.getElementById('dialogue-name'),
      dialogueText: document.getElementById('dialogue-text'),
      dialoguePortrait: document.getElementById('dialogue-portrait'),
      overlay: document.getElementById('game-overlay'),
      overlayTitle: document.getElementById('overlay-title'),
      overlayBody: document.getElementById('overlay-body'),
      overlayActions: document.getElementById('overlay-actions'),
      overlayHint: document.getElementById('overlay-hint'),

      letterBanner: document.getElementById('letter-banner'),
      letterName: document.getElementById('letter-name'),
      letterRate: document.getElementById('letter-rate'),
      letterRemain: document.getElementById('letter-remain'),
      letterBonus: document.getElementById('letter-bonus'),
      letterTimer: document.getElementById('letter-timer'),
      flash: document.getElementById('flash-msg'),
      bossEnemyMarker: document.getElementById('boss-enemy-marker'),
    };
    const details = document.getElementById('ui-details');
    if (details) {
      const compactHud = window.matchMedia('(orientation: portrait)');
      const syncDetails = () => { details.open = !compactHud.matches; };
      compactHud.addEventListener('change', syncDetails);
      syncDetails();
    }
  }

  /** 竖屏门禁是运行许可；已完成的首次揭示也不能绕过它。 */
  setOrientationBlocked(blocked) {
    const wasBlocked = this._orientationBlocked;
    this._orientationBlocked = !!blocked;
    if (!this._orientationBlocked) {
      if (wasBlocked) this.realInput._releaseTransientInput?.();
      return;
    }
    this.realInput._releaseTransientInput?.();
    // 回放只冻结时钟，战斗边沿的消费或取消完全由录像决定。
    if (this.replaying) return;
    if (this._combatEdges) {
      if (this.recording && (this._combatEdges.bomb || this._combatEdges.item)) {
        this._recordClearCombatEdges = true;
      }
      clearCombatEdges(this._combatEdges);
    }
    if (!this.el?.screenGame?.classList.contains('active')) return;
    // 幕布已激活游戏页但尚未开局；即使等待期间回到横屏，也需要手动继续。
    if (!this.running) this._pauseOnStart = true;
    if (!this.overlayMode && ['playing', 'dialogue', 'stageTransit'].includes(this.state)) {
      openPause(this);
    }
  }

  start(opts, { deferLoop = false } = {}) {
    const {
      playerId = 'yinquan',
      startChapter: startId = 1,
      mode = 'story',
      lives = null,
      unstable = true,
      singleChapter = false,
      difficulty = 'normal',
      replay = null,
    } = opts || {};

    this.replaying = !!replay;
    this.replay = replay || null;
    this.recording = !this.replaying && mode !== 'nomiss' && !debugAffectsGameplay();
    this._recordFrames = [];
    this._recordClearCombatEdges = false;
    /** A6 消弹掉道具配额计数（每局重置） */
    this._clearDropAcc = 0;
    /** 本局是否在关闭移动端限速后实际触屏拖动过（作弊标记） */
    this._mobileCheat = false;
    this.realInput.resetMobileCheat();
    /** H8：本局 Letter 记录（回放携带；回放本身不追加） */
    this.letterLog = [];
    this._letterLogEntry = null;
    this._replayDone = false;
    this._replayFast = false;
    this._replayRun = {};
    this._replaySaved = false;
    this._replaySaving = false;
    this._startChapterId = startId;
    this._startLives = lives;
    /** Nomiss：被弹重开时的 BGM 回带位置（chapterFlow.startChapter 章首记录，null=未开播/换曲时兜底 0） */
    this._nomissBgmPos = null;
    /** Nomiss：本章开头的状态快照（Unstable 异常还原用） */
    this._nomissSnapshot = null;

    this._replaySeed = replay && replay.seed != null ? replay.seed : randomSeed();
    this._rngNext = createRng(this._replaySeed);

    // 回放：game.input 换成虚拟输入（读录像快照）；真实输入留给回放控制键
    if (this.replaying) {
      if (!this._replayInput) this._replayInput = createReplayInput();
      this._replayInput.keys = replay.keys ? { ...replay.keys } : { shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' };
      this._replayInput.shotToggleMode = !!replay.shotToggleMode;
      this.input = this._replayInput;
      this._replayPlayer = createPlayer(replay.frames, { keys: this._replayInput.keys });
    } else {
      this.input = this.realInput;
    }

    this.diff = getDifficulty(difficulty);
    this.difficultyId = this.diff.id;
    this.mode = mode;
    this.singleChapter = singleChapter;
    this.practiceUnstable = unstable;
    this.playerId = playerId;
    this.dialogues = getDialogues(playerId);

    this.player = new Player(PLAYER_DEFS[playerId]);
    this.player.lives = lives != null ? lives : BALANCE.startLives;
    this.player.bombs = BALANCE.startBombs;
    this.deathBombWindow = BALANCE.deathBombWindow;
    this.playerAtkMul = 1;
    this.diffScoreMul = this.diff.scoreMul;
    this.grazeMul = this.diff.grazeMul;
    this.enemyHpMul = 1;
    this.bulletSpeedMul = this.diff.bulletSpeed;
    this.fireIntervalMul = this.diff.fireInterval;
    this.spawnMul = this.diff.spawnMul;
    this.bulletCountMul = this.diff.bulletCount ?? 1;

    this.score = 0;
    this.baseScore = 0;
    this.extendCount = 0;
    this.hiscore = loadHiscore();
    this.totalTendency = 0;
    this.chapterTendency = 0;
    this._flashTimer = 0;

    // 对局统计 / 连击 / 续关
    this.stats = {
      graze: 0, kills: 0, bombs: 0, deathbombs: 0, misses: 0,
      nmnb: 0, items: 0, maxCombo: 0, time: 0,
    };
    this.combo = 0;
    this.comboTimer = 0;
    this.continuesLeft = BALANCE.continue.max;
    this.continuesUsed = 0;

    // 打击反馈（纯视觉；不影响判定/回放）
    this._hitStop = 0;
    // 停帧块不跑 updateCombat，X/C 边沿先缓冲，解冻块再消费
    this._combatEdges = createCombatEdges();
    this._shakeT = 0;
    this._shakeDur = 0;
    this._shakeMag = 0;
    this._shockwaves = [];

    releaseItemList(this.items);
    releaseParticleList(this.particles);
    this.enemies = [];
    this._grazeParticleCount = 0;

    this.bossRef = null;
    this.waveFn = null;

    this.chapterIndex = this._indexForChapterId(startId);
    this.furthestChapterId = 0;
    this._hudCache = createHudCache();
    releaseBulletList(this.playerBullets);
    releaseBulletList(this.enemyBullets);
    this._homeList = null;
    this._homeTarget = null;
    this._colEvents = [];

    this.chapterTime = 0;
    this.chapterScore = 0;
    this.chapterMiss = false;
    this.chapterBomb = false;
    this.chapterDone = false;
    this.letterTimeLeft = 0;
    this.letterTimeMax = 0;
    this.atkMul = 1;
    this.scoreMul = 1;
    this.unstableFx = null;
    this.fog = false;
    this.noBomb = false;
    this.bombCost = 1;

    this.state = 'playing'; // playing | dialogue | routeSelect | stageTransit | gameover（暂停 paused / 结局演出 endingCinematic 是独立标志）
    this.dialogueQueue = [];
    this.dialogueIdx = 0;
    this.pendingAfterDialogue = null;
    this.routeChoice = null;
    this.resultPayload = null;
    this._rankingResult = null; // 结算入榜暂存（排行榜，与录像独立）
    this._endCleared = false;
    this.chapterBanner = null; // 非阻塞章标题/结算条
    this._queuedStartTitle = null; // 结束条播完后显示的新章标题
    this.nextUnstableFx = null;
    this.stageTransit = null; // 关卡（面）间过渡页
    this._pendingChapterBegin = null;
    this._chapterScriptError = null;
    cancelAdvance(this);
    this.lastStageKey = null;

    this.running = true;
    this.paused = false;
    this.endingCinematic = false;
    this.overlayMode = null; // pause | result
    this.overlayActionIndex = 0;
    this.applySettings();
    this.input.resetShotLatch();
    // 清真实输入的残留边沿（菜单 Esc/R 等），避免开局即暂停/误触发
    this.realInput.endFrame();
    updateGameHud(this);
    setEndingCinematic(this, false);
    hideOverlay(this);
    this._bossMarker = null; // 新版开局清 #48 标记缓存（stop/旧局可能已直接写过 DOM）
    this.el.flash.classList.add('hidden');
    this.el.dialogueBox.classList.add('hidden');

    bindOverlayClicks(this);
    this.input.bindCanvas(
      this.canvas,
      () => ({ x: this.player.x, y: this.player.y }),
      this.replaying ? this.canvas : this.el.screenGame,
    );
    this.audio.ensure();
    withSeededRng(() => startChapter(this), this._rngNext);
    this.setOrientationBlocked(this._orientationBlocked);
    if (this._pauseOnStart) openPause(this);
    this._pauseOnStart = false;
    this.lastT = performance.now();
    this._fpsBankMs = 0;
    this._lastDrawT = 0;
    this._fpsLastDrawT = null;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._fps = 0;
    cancelAnimationFrame(this.raf);
    if (deferLoop) {
      this.running = false;
      drawGameFrame(this);
      return () => {
        // 揭幕期间舞台失败已经触发 stop，不能从延迟回调重启循环。
        if (this.playBg.failed) return;
        this._pauseOnStart = false;
        this.input.resetShotLatch();
        this.realInput.endFrame();
        this.lastT = performance.now();
        this.running = true;
        this.raf = requestAnimationFrame((t) => this._loop(t));
      };
    }
    this.raf = requestAnimationFrame((t) => this._loop(t));
  }

  /**
   * 敌机入场（难度 HP / 开火间隔 + 刷怪记账）。
   * 关卡与 patterns 应走此 API，勿直接 enemies.push。
   */
  spawnEnemy(e) {
    applyEnemyDifficulty(e, this.enemyHpMul, this.fireIntervalMul);
    if (this.state === 'playing') this.wavesExhausted = false;
    this.enemies.push(e);
    return e;
  }

  /**
   * 子弹入场：敌弹乘 bulletSpeedMul；自机弹原样。
   * 写入 playerBullets / enemyBullets 分表（权威）；勿直接 push 数组。
   */
  spawnBullet(b) {
    applyEnemyBulletDifficulty(b, this.bulletSpeedMul);
    if (b.from === 'player') {
      this.playerBullets.push(b);
    } else {
      this.enemyBullets.push(b);
      // 敌机开火提示（A/B/C 分档 + 内部 110 ms 节流；纯装饰音，不影响逻辑）
      this.audio?.enemyShot?.(b.type);
    }
    return b;
  }

  addScore(n) {
    addScore(this, n);
  }

  spawnItem(x, y, kind = 'score') {
    spawnItem(this, x, y, kind);
  }

  /** 续关以一次对局动作重置记分游标及资源，不让弹层直接推进章节。 */
  continueRun() {
    if (this.replaying || this.overlayMode !== 'result' || this.continuesLeft <= 0
      || this.mode === 'practice' || this.mode === 'nomiss') return;
    this.score = 0;
    this.baseScore = 0;
    this.extendCount = 0;
    this.continuesLeft--;
    this.continuesUsed++;
    this.disableRecording();
    hideOverlay(this);
    this.player.lives = BALANCE.continue.lives;
    this.player.bombs = BALANCE.continue.bombs;
    this.player.resetPos();
    this.state = 'playing';
    startChapter(this);
  }

  togglePause() {
    if (!this.running || this.replaying || this._orientationBlocked) return;
    if (this.overlayMode === 'pause') handleOverlayInput(this, true);
    else if (!this.overlayMode) openPause(this);
  }

  /** 改变模拟后，该局永远不再进入普通录像保存路径。 */
  disableRecording() {
    this.recording = false;
    this._recordFrames.length = 0;
    this._replayRun = null;
    this.el?.overlayActions?.querySelector('[data-overlay="save-replay"]')?.classList.add('hidden');
  }

  jumpChapter(id, { restart = false } = {}) {
    if (this.replaying || !this.chapterIndexById.has(id)) return false;
    if (restart || !this.running) {
      const route = this.routeChoice;
      this.ui?.showGame?.();
      this.start({ playerId: this.playerId || 'yinquan', startChapter: id,
        mode: this.mode || 'stage', difficulty: this.difficultyId || 'normal',
        unstable: this.practiceUnstable !== false });
      if (route) this.routeChoice = route;
    } else {
      cancelAdvance(this);
      this.chapterIndex = this.chapterIndexById.get(id);
      startChapter(this);
    }
    this.disableRecording();
    return true;
  }

  completeChapter() {
    if (!this.running || this.replaying || this.chapterDone) return;
    this.disableRecording();
    finishChapter(this, true);
  }

  nextChapter() {
    if (!this.running || this.replaying) return false;
    this.disableRecording();
    cancelAdvance(this);
    this.chapterIndex++;
    if (this.chapterIndex >= this.chapters.length) gameClear(this);
    else startChapter(this);
    return true;
  }

  selectRoute(route) {
    if (this.replaying) return false;
    this.disableRecording();
    if (this.state === 'routeSelect') chooseRoute(this, route);
    else this.routeChoice = route;
    return true;
  }

  skipDialogue() {
    if (this.replaying || this.state !== 'dialogue') return false;
    this.disableRecording();
    this.dialogueIdx = this.dialogueQueue.length;
    showDialogueLine(this);
    return true;
  }

  /** 敌机等：swap-remove 删 dead（O(n)，无中间 splice） */
  _purgeDead(arr) {
    let w = 0;
    for (let i = 0; i < arr.length; i++) {
      if (!arr[i].dead) arr[w++] = arr[i];
    }
    arr.length = w;
  }

  /** 子弹分表：dead → 归还对象池 */
  _purgeDeadBullets() {
    purgeDeadBullets(this.playerBullets);
    purgeDeadBullets(this.enemyBullets);
  }

  /** 道具：dead → 归还对象池 */
  _purgeDeadItems() {
    purgeDeadItems(this.items);
  }

  /** 粒子：dead → 归还对象池；同步擦弹粒子计数 */
  _purgeDeadParticles() {
    const arr = this.particles;
    if (!arr) return;
    let grazeN = 0;
    let w = 0;
    for (let i = 0; i < arr.length; i++) {
      const pt = arr[i];
      if (pt.dead) {
        releaseParticle(pt);
      } else {
        if (pt.grazeFade) grazeN++;
        arr[w++] = pt;
      }
    }
    arr.length = w;
    this._grazeParticleCount = grazeN;
  }

  stop() {
    this.running = false;
    this._pauseOnStart = false;
    this._replayRun = null;
    this._recordClearCombatEdges = false;
    this._replaySaved = false;
    this._replaySaving = false;
    this.input.resetShotLatch();
    this.input = this.realInput;
    this.replaying = false;
    this.recording = false;
    this.realInput._releaseTransientInput?.();
    cancelAdvance(this);
    setEndingCinematic(this, false);
    hideOverlay(this);
    this.el.bossEnemyMarker?.classList.add('hidden');
    cancelAnimationFrame(this.raf);
    this.audio.stopMusic(0.5);
    // 释放录制/回放缓冲（回菜单后不再占用；_exitReplay/_restartReplay 已先取走所需数据）
    this._recordFrames = [];
    this._replayPlayer = null;
    this.replay = null;
  }

  _loop(t) {
    if (!this.running) return;
    // 先挂下一帧，避免中途 return 断链
    this.raf = requestAnimationFrame((nt) => this._loop(nt));

    if (!this.lastT) this.lastT = t;
    const elapsedMs = Math.max(0, t - this.lastT);
    this.lastT = t;
    if (this._orientationBlocked) {
      this._fpsBankMs = 0;
      this.realInput.endFrame();
      return;
    }

    // ---- 逻辑：固定 60Hz 步进（与显示器刷新无关）----
    const LOGIC_FRAME_MS = 1000 / 60;

    try {
      if (this.replaying) {
        const handled = this._handleReplayControl();
        if (!handled && !this._replayDone) {
          // 按真实时间推进：累加 real time，消费录像帧覆盖对应游戏时间（steps），
          // 使回放速度与录制一致（1x；快进 3x），不依赖回放机的刷新率。
          this._fpsBankMs += elapsedMs * (this._replayFast ? 3 : 1);
          if (this._fpsBankMs > LOGIC_FRAME_MS * 8) this._fpsBankMs = LOGIC_FRAME_MS * 8;
          while (this._fpsBankMs >= LOGIC_FRAME_MS * 0.92 && !this._replayDone) {
            const frame = this._replayPlayer.next();
            if (!frame) {
              this._replayDone = true;
              this._showReplayEnd();
              break;
            }
            // 防御手写录像：steps 非正会让 while 不退出/倒退，直接结束本次回放
            if (!(frame.steps > 0)) {
              this._replayDone = true;
              this._showReplayEnd();
              break;
            }
            this._runLogicBlock(frame.steps, frame.snapshot);
            this._fpsBankMs -= frame.steps * LOGIC_FRAME_MS;
          }
        }
      } else {
        this._fpsBankMs += elapsedMs;
        if (this._fpsBankMs > LOGIC_FRAME_MS * 4) this._fpsBankMs = LOGIC_FRAME_MS * 4;

        let steps = 0;
        while (this._fpsBankMs >= LOGIC_FRAME_MS * 0.92 && steps < 3) {
          this._fpsBankMs -= LOGIC_FRAME_MS;
          steps++;
        }
        if (steps > 0) this._runLogicBlock(steps, null);
      }

      // ---- 描画：跟 rAF / 设置上限，与逻辑 60 完全独立 ----
      let shouldDraw = true;
      const cap = this.fpsLimit;
      if (cap > 0) {
        const minDrawMs = 1000 / cap;
        if (this._lastDrawT > 0 && (t - this._lastDrawT) < minDrawMs * 0.92) {
          shouldDraw = false;
        }
      }
      if (shouldDraw) {
        drawGameFrame(this);
        if (this._fpsLastDrawT != null) {
          const rawDt = Math.max(1e-4, (t - this._fpsLastDrawT) / 1000);
          this._fpsFrames += 1;
          this._fpsAccum += rawDt;
          if (this._fpsAccum >= 0.5) {
            this._fps = Math.round(this._fpsFrames / this._fpsAccum);
            this._fpsFrames = 0;
            this._fpsAccum = 0;
          }
        }
        this._fpsLastDrawT = t;
        this._lastDrawT = t;
      }
    } catch (err) {
      console.error('[game loop]', err);
      // 不画降级帧：一次性停循环并上报，由入口显示错误+重新加载
      this.running = false;
      cancelAnimationFrame(this.raf);
      try { this.input.endFrame(); } catch (_) { /* ignore */ }
      this.onFatal?.(err);
    }
  }

  /**
   * 单次逻辑块：回放按录像 steps 原样重放；普通对局按 bank 追赶合并后的 steps 前进。
   * @param {number} steps 0..3 合并步数
   * @param {object|null} snap 回放快照（普通对局为 null，现场采样）
   */
  _runLogicBlock(steps, snap) {
    let dt = (1 / 60) * steps;
    if (!this.replaying) {
      const dbgScale = getDebugTimeScale(this);
      if (dbgScale !== 1) {
        dt *= dbgScale;
        const capDt = 0.05 * Math.max(1, dbgScale);
        if (dt > capDt) dt = capDt;
      }
    }

    let recSnap = null;
    if (this.replaying) {
      this.input.set(snap);
      if (this.replay?.version === REPLAY_VERSION && snap?.clearCombatEdges) {
        clearCombatEdges(this._combatEdges);
      }
    } else {
      recSnap = this.input.recordSnapshot();
    }

    let wasPlaying = false;
    // 种子作用域只包玩法：debug / 背景更新 / 边沿清理都留在外面，
    // 避免将来它们消费 Math.random 时污染录像种子流。
    try {
      withSeededRng(() => {
        this._handleGlobalInput();
        wasPlaying = !this.paused; // 在 tickAdvance/updateCombat 前判定：对话/选线/死帧/取消暂停都要录
        // 对局计时：仅正常游玩帧累计（暂停/对话/选线/过渡不计）
        if (!this.paused && this.state === 'playing') this.stats.time += dt;
        // 震屏按游戏钟衰减：停帧时也衰减，观感更好（纯视觉）
        if (!this.paused) this._shakeT = Math.max(0, this._shakeT - dt);
        if (!this.paused && this._hitStop > 0) {
          // 停帧：本轮跳过战斗推进，只扣 hitStop 计时
          this._hitStop -= dt;
        } else {
          if (!this.paused) tickAdvance(this, dt);
          if (this.state === 'stageTransit' && !this.paused) {
            updateStageTransit(this, dt);
          } else if (this.state === 'playing' && !this.paused) {
            advanceCombat(this, dt);
          }
        }
      }, this._rngNext);

      debugTick(this);
      const bgMul = this.paused ? 0
        : this.state === 'dialogue' || this.state === 'stageTransit' ? 0.35
          : 1;
      this.playBg?.update(dt * bgMul);
    } finally {
      // 仅逻辑块清边沿；失败也必须清，否则 justPressed 卡死 → 暂停连闪
      this.input.endFrame();
    }

    // 限速关闭时只要真实触屏拖动过，整局即带作弊标记（回放/排行展示）
    if (!this.replaying && this.realInput.mobileCheat) this._mobileCheat = true;

    // 暂停期间会丢弃停帧边沿；v3 在下一有效逻辑块记录这一语义，而不推进暂停时间。
    if (this.recording && !this.replaying && wasPlaying) {
      if (Array.isArray(recSnap)) {
        recSnap[0] = steps;
        if (this._recordClearCombatEdges) recSnap[3] |= REPLAY_CLEAR_COMBAT_EDGES_FLAG;
      }
      this._recordClearCombatEdges = false;
      this._recordFrames.push({ s: steps, i: recSnap });
    }
  }

  /**
   * 回放控制（真实按键）：Esc 退出、R 重开、F/Shift 快进。
   * @returns {boolean} 是否已触发退出/重开（调用方应跳过本 rAF 的逻辑，避免重入/多消费帧）
   */
  _handleReplayControl() {
    const ri = this.realInput;
    if (ri.justPressed('Escape')) {
      ri.endFrame();
      this._exitReplay();
      return true;
    }
    if (this._replayDone) {
      if (ri.justPressed('Enter') || ri.justPressed('KeyZ') || ri.justPressed('Space')) {
        this._exitReplay();
        return true;
      }
      ri.endFrame();
      return false;
    }
    if (ri.justPressed('KeyR')) {
      ri.endFrame();
      this._restartReplay();
      return true;
    }
    this._replayFast = ri.isDown('KeyF') || ri.isDown('ShiftLeft') || ri.isDown('ShiftRight');
    ri.endFrame();
    return false;
  }

  _exitReplay() {
    const toReplayScreen = !!this.replay;
    this.stop();
    if (toReplayScreen && this.ui?.showReplayScreen) this.ui.showReplayScreen();
    else this.ui?.showMenu?.();
  }

  _restartReplay() {
    const r = this.replay;
    if (!r) return;
    this.stop();
    this.startReplay(r);
  }

  _showReplayEnd() {
    this._replayDone = true;
    const es = this.replay?.endState || {};
    this.paused = true;
    this.state = 'gameover';
    let body = `得分：${es.score ?? this.score}\n难度：${this.diff?.rank} ${this.diff?.name}`;
    if (this.replay?.cheat) {
      body += '\n标记：作弊（关闭了移动端相对移动限速）';
    }
    if (es.stats) {
      body += '\n' + formatRunStats(es.stats).join('\n');
    }
    showOverlay(this, {
      mode: 'result',
      title: this.replay?.partial ? '回放结束（部分）' : '回放结束',
      body,
      actions: ['menu'],
      hint: '',
    });
  }

  /** 从录像数据启动回放 */
  startReplay(replay) {
    // validateAnyReplay 已校验录像头（playerId/difficultyId/mode/startChapter）与帧契约
    if (!validateAnyReplay(replay)) return false;
    this.start({
      playerId: replay.playerId,
      startChapter: replay.startChapter,
      mode: replay.mode,
      lives: replay.lives,
      unstable: replay.unstable,
      singleChapter: replay.singleChapter,
      difficulty: replay.difficultyId,
      replay,
    });
    return true;
  }

  /** 保存录像（暂停=部分 / 结算=整局）。异步写 IndexedDB，返回 {ok, replayId?}。 */
  async _saveReplay({ partial = false, cleared = false } = {}) {
    if (!this.recording || this.replaying) return { ok: false, reason: 'unavailable' };
    // 防重复保存：成功后本局不再写第二份（失败会清 _replaySaving，允许重试）
    if (this._replaySaved) return { ok: false, reason: 'saved' };
    if (this._replaySaving) return { ok: false, reason: 'saving' };
    if (!this._recordFrames.length) return { ok: false, reason: 'empty' };
    const replayRun = this._replayRun;
    const ch = this.chapters[this.chapterIndex];
    const mobileCheat = !!this._mobileCheat || !!this.realInput.mobileCheat;
    const replay = buildReplay({
      header: {
        seed: this._replaySeed,
        shotToggleMode: !!this.realInput.shotToggleMode,
        keys: { ...this.realInput.keys },
        playerId: this.playerId,
        difficultyId: this.difficultyId,
        mode: this.mode,
        route: this.routeChoice || (this.mode === 'extra' ? 'EX' : null),
        startChapter: this._startChapterId,
        lives: this._startLives,
        singleChapter: !!this.singleChapter,
        unstable: !!this.practiceUnstable,
        mobileSpeedLimit: this.mobileSpeedLimit !== false,
        cheat: mobileCheat,
      },
      frames: this._recordFrames,
      endState: {
        score: this.score,
        cleared: !!cleared,
        stageReached: chapterStageLabel(ch),
        chapterIndex: this.chapterIndex,
        stats: this.stats,
        letters: this.letterLog || [],
      },
      partial: !!partial,
    });
    this._replaySaving = true;
    try {
      await saveReplay(replay);
      if (this._replayRun === replayRun) this._replaySaved = true;
      return { ok: true, replayId: replay.replayId };
    } catch (e) {
      console.error('[replay save]', e);
      return { ok: false, reason: 'store' };
    } finally {
      if (this._replayRun === replayRun) this._replaySaving = false;
    }
  }

  _handleGlobalInput() {
    // 非对局态丢弃未消费的停帧边沿，避免暂停/离开后恢复时误触发
    if (this.state !== 'playing' || this.paused) {
      if (this.paused && this.recording && (this._combatEdges.bomb || this._combatEdges.item)) {
        this._recordClearCombatEdges = true;
      }
      clearCombatEdges(this._combatEdges);
    }

    // 设置页等非游戏屏时不吃输入（避免 Esc 误开暂停）
    if (!this.el.screenGame.classList.contains('active')) {
      clearCombatEdges(this._combatEdges);
      this.input.consumePause();
      return;
    }

    // 成绩排行弹层：优先处理其键盘导航
    if (isScoreRankingOpen()) {
      clearCombatEdges(this._combatEdges);
      handleScoreRankingKey(this);
      return;
    }

    if (!this.replaying) {
      const wantPause = this.input.consumePause();

      // 叠加层（暂停 / 结束）优先
      if (handleOverlayInput(this, wantPause)) return;

      // 暂停：playing / dialogue / 关卡过渡 均可
      if (wantPause && (this.state === 'playing' || this.state === 'dialogue' || this.state === 'stageTransit')) {
        // 暂停菜单打开时对齐真实分数，避免留下滚动中间值
        this._scoreShown = this.score;
        this._scoreSpeed = 0;
        updateGameHud(this);
        openPause(this);
        return;
      }
    }

    // 停帧块同样记录 X/C 边沿；updateCombat 解冻时再消费。
    // 章结算期 shot 锁存不翻转（与原 updateCombat 的 !settling 守卫一致）。
    if (this.state === 'playing' && !this.paused && !this.chapterDone) {
      captureCombatEdges(this._combatEdges, this.input);
    } else {
      clearCombatEdges(this._combatEdges);
    }

    if (this.state === 'dialogue') {
      // Shot 默认即 KeyZ：只走一条确认路径，避免同帧连跳两句；tap 由点击/触屏写入快照
      if (
        this.input.shotPressed()
        || this.input.justPressed('Enter')
        || this.input.justPressed('Space')
        || this.input.tap
      ) {
        advanceDialogue(this);
      }
      return;
    }

    if (this.state === 'routeSelect') {
      if (this.input.justPressed('ArrowLeft') || this.input.justPressed('KeyA')) {
        chooseRoute(this, 'A');
      } else if (this.input.justPressed('ArrowRight') || this.input.justPressed('KeyD')) {
        chooseRoute(this, 'B');
      } else if (this.input.tap) {
        chooseRoute(this, this.input.tap.x < LOGICAL_W * 0.5 ? 'A' : 'B');
      }
    }
  }

}
