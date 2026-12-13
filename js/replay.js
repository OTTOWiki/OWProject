/**
 * 录像：输入快照 RLE 编解码 + 顺序播放游标 + 录像对象组装。
 * 快照字段与 Input.snapshot() 约定一致：d,p,m,t,v,a,b,i,l,sl,tl（见 input.js snapshot()）。
 * 帧数据结构：{ s: steps(0..3), i: 紧凑帧 }；仅 s>0 帧进入录像。
 */
import { REPLAY_VERSION, PLAYER_DEFS, DIFFICULTIES } from './config.js';
import { moveAxisFromSeq } from './input.js';
import {
  decodeReplayFrame, isCompactReplayFrame, replayKeyTable, sameReplayFrame,
} from './replayCodec.js';

/**
 * 录像 id 生成用真实随机：模块加载时捕获，避免在暂停菜单（键盘 Z 保存）时
 * 于 withSeededRng 作用域内消费种子流，导致后续帧种子错位 → 回放走样。
 */
const ID_RANDOM = Math.random.bind(Math);

/** 原始帧 [{s,i}] → RLE runs [[n,s,i], ...]（连续相同 (s,i) 合并）。 */
export function encodeRuns(frames) {
  const runs = [];
  for (const f of frames) {
    const last = runs[runs.length - 1];
    if (last && last[1] === f.s && sameReplayFrame(last[2], f.i)) last[0]++;
    else runs.push([1, f.s, f.i]);
  }
  return runs;
}

/**
 * RLE runs → 顺序播放游标。不修改传入的 runs（录像对象会被重复校验/重开）。
 * @param {Array} runs
 * @param {{ keys?: object }} [opts] 键位表决定紧凑帧位掩码的解码
 */
export function createPlayer(runs, { keys = {} } = {}) {
  let run = 0;
  let pos = 0;
  const table = replayKeyTable(keys);
  /** run 下标 → 解码快照（同一 run 内输入相同，解一次复用） */
  const decoded = new Map();
  return {
    reset() { run = 0; pos = 0; },
    /** @returns {{steps:number, snapshot:object}|null} */
    next() {
      while (run < runs.length) {
        const r = runs[run];
        if (pos < r[0]) {
          pos++;
          let snap = decoded.get(run);
          if (!snap) {
            snap = decodeReplayFrame(r[2], table);
            decoded.set(run, snap);
          }
          return { steps: r[1], snapshot: snap };
        }
        run++;
        pos = 0;
      }
      return null;
    },
  };
}

export function makeReplayId() {
  return 'r' + Date.now().toString(36) + ID_RANDOM().toString(36).slice(2, 8);
}

export function buildReplay({ header, frames, endState, partial }) {
  return {
    replayId: makeReplayId(),
    version: REPLAY_VERSION,
    date: Date.now(),
    ...header,
    partial: !!partial,
    endState,
    frames: encodeRuns(frames),
  };
}

/** 对局模式白名单（与 Game.mode 一致） */
const REPLAY_MODES = new Set(['story', 'practice', 'stage', 'extra', 'nomiss']);
/** 单条 RLE run 的帧数上限：正常 60fps 录像远小于此，用于拒绝手写的超大 count */
const MAX_FRAME_RUN_COUNT = 1_000_000;

/** 列表与导入共用：Letter 元数据必须能安全显示。 */
export function validReplayLetters(entries) {
  return Array.isArray(entries) && entries.every((entry) => entry && typeof entry === 'object'
    && !Array.isArray(entry) && Number.isSafeInteger(entry.chapterId) && entry.chapterId > 0
    && (entry.name === undefined || typeof entry.name === 'string')
    && (entry.attempts === undefined || (Number.isSafeInteger(entry.attempts) && entry.attempts >= 0))
    && (entry.captures === undefined || (Number.isSafeInteger(entry.captures) && entry.captures >= 0))
    && (entry.bestTimeSec == null || (Number.isFinite(entry.bestTimeSec) && entry.bestTimeSec >= 0)));
}

/**
 * 录像头契约：导入/播放前必须校验，坏文件不得进入回放（playerId/difficultyId
 * 会直接影响玩家与难度创建；startChapter 越界会静默落到第 1 章）。
 * @param {object} data
 */
function hasValidReplayHeader(data) {
  if (!data || typeof data !== 'object') return false;
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  if (data.keys !== undefined && (!data.keys || typeof data.keys !== 'object'
    || Array.isArray(data.keys) || !['shot', 'bomb', 'item'].every(
      key => typeof data.keys[key] === 'string' && data.keys[key].length > 0))) return false;
  if (data.endState != null && (typeof data.endState !== 'object' || Array.isArray(data.endState))) return false;
  if (data.endState?.letters !== undefined && !validReplayLetters(data.endState.letters)) return false;
  return typeof data.playerId === 'string' && has(PLAYER_DEFS, data.playerId)
    && typeof data.difficultyId === 'string' && has(DIFFICULTIES, data.difficultyId)
    && REPLAY_MODES.has(data.mode)
    && Number.isSafeInteger(data.startChapter) && data.startChapter > 0;
}

/**
 * 当前格式（v3）校验：版本、头字段、RLE run 与紧凑帧结构。
 * @param {object} data
 */
export function validateReplay(data) {
  if (!(data && data.version === REPLAY_VERSION && Array.isArray(data.frames)
    && data.seed != null && hasValidReplayHeader(data))) {
    return false;
  }
  for (const run of data.frames) {
    if (!Array.isArray(run) || run.length !== 3) return false;
    const [count, steps, frame] = run;
    if (!Number.isSafeInteger(count) || count < 1 || count > MAX_FRAME_RUN_COUNT) return false;
    // steps 必须为正：0/负数会让回放循环空转或倒退，手写录像可借此冻结标签页
    if (!Number.isSafeInteger(steps) || steps < 1) return false;
    if (!isCompactReplayFrame(frame)) return false;
    if (frame[0] !== steps) return false;
  }
  return true;
}

export function serializeReplay(replay) {
  return JSON.stringify(replay);
}

/** JSON 文本 → 录像对象（导入）；解析/校验失败返回 { ok:false, error } */
export function deserializeReplay(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: '不是有效的 JSON 文件' };
  }
  if (!data || typeof data !== 'object' || data.version !== REPLAY_VERSION) {
    return { ok: false, error: '不支持的录像版本' };
  }
  if (!validateReplay(data)) return { ok: false, error: '录像数据损坏' };
  return { ok: true, replay: data };
}

/**
 * 回放输入：实现与 Input 相同的查询语义，但从「当前快照」读取。
 * 键位（shot/bomb/item）与 shotToggleMode 来自录像头部；shotLatched 由 updateShotToggle 维护。
 * 覆盖游戏逻辑（gameCombat / _handleGlobalInput / Player.update）所读的全部接口。
 */
export function createReplayInput() {
  return {
    keys: { shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' },
    shotToggleMode: false,
    shotLatched: false,
    autoShot: false,
    bombTap: false,
    itemTap: false,
    virtualMove: null,
    tap: null,
    slowTouch: false,
    /** 每帧由 flags.tl 覆盖 */
    touchSpeedLimit: false,
    _snap: null,

    set(snap) {
      this._snap = snap || {};
      this.autoShot = !!this._snap.a;
      this.bombTap = !!this._snap.b;
      this.itemTap = !!this._snap.i;
      this.shotLatched = !!this._snap.l;
      this.slowTouch = !!this._snap.sl;
      this.touchSpeedLimit = !!this._snap.tl;
      this.virtualMove = this._snap.v ? { x: this._snap.v[0], y: this._snap.v[1] } : null;
      this.tap = this._snap.t ? { x: this._snap.t[0], y: this._snap.t[1] } : null;
    },

    isDown(code) { return (this._snap.d || []).includes(code); },
    justPressed(code) { return (this._snap.p || []).includes(code); },
    moveAxis() { return moveAxisFromSeq(this._snap.m || []); },
    slowHeld() {
      return this.slowTouch
        || this.isDown('ShiftLeft') || this.isDown('ShiftRight');
    },
    shotHeld() {
      if (this.shotToggleMode) return this.autoShot || this.shotLatched;
      return this.autoShot || this.isDown(this.keys.shot);
    },
    shotPressed() { return this.justPressed(this.keys.shot); },
    bombPressed() { return this.justPressed(this.keys.bomb) || this.bombTap; },
    itemPressed() { return this.justPressed(this.keys.item) || this.itemTap; },
    consumePause() { return this.justPressed('Escape'); },
    updateShotToggle() {
      if (!this.shotToggleMode) return;
      if (this.justPressed(this.keys.shot)) this.shotLatched = !this.shotLatched;
    },
    endFrame() {},
    resetShotLatch() { this.shotLatched = false; },
    applySettings() {},
    bindCanvas() {},
    bindTouchButtons() {},
  };
}
