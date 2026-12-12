/**
 * 录像：RNG 确定性、快照 RLE 往返、回放输入语义。
 */
import { createRng, withSeededRng, withRealRandom } from '../js/rng.js';
import {
  encodeRuns, createPlayer, buildReplay, validateReplay, validateLegacyReplay, validateAnyReplay,
  createReplayInput, makeReplayId, serializeReplay, deserializeReplay, replayVersionOf,
} from '../js/replay.js';
import {
  encodeReplayFrame, decodeReplayFrame, replayKeyTable, sameReplayFrame, isCompactReplayFrame,
} from '../js/replayCodec.js';
import { REPLAY_VERSION, STORAGE_KEYS } from '../js/config.js';
import { moveAxisFromSeq } from '../js/input.js';
import { test, assert, assertEqual } from './assert.js';

const EMPTY_SNAP = { d: [], p: [], m: [], t: null, v: null, a: 0, b: 0, i: 0, l: 0, sl: 0, tl: 0 };

test('createRng：同种子序列一致且 ∈[0,1)', () => {
  const a = createRng(123);
  const b = createRng(123);
  for (let i = 0; i < 100; i++) {
    const x = a();
    const y = b();
    assertEqual(x, y);
    assert(x >= 0 && x < 1);
  }
});

test('withSeededRng：作用域内替换并恢复', () => {
  const orig = Math.random;
  const next = createRng(42);
  let inside = null;
  withSeededRng(() => { inside = Math.random; }, next);
  assertEqual(Math.random, orig);
  assert(inside === next);
});

test('withRealRandom：种子块内换回真实随机（不消费种子流）', () => {
  const next = createRng(7);
  let seededFn = null;
  let realFn = null;
  withSeededRng(() => {
    seededFn = Math.random;
    withRealRandom(() => { realFn = Math.random; });
  }, next);
  assert(seededFn === next);
  assert(realFn !== next);
  assert(typeof realFn() === 'number');
});

test('async 随机：await 后的 Math.random 用真实随机、不消费种子流', async () => {
  const real = Math.random;
  const next = createRng(5);
  let syncFn = null;
  let afterAwait = null;
  await withSeededRng(async () => {
    syncFn = Math.random;
    await Promise.resolve();
    afterAwait = Math.random;
  }, next);
  assert(syncFn === next);
  assert(afterAwait === real);
});

test('makeReplayId：用真实随机、不消费种子流', () => {
  const baseline = (() => {
    const next = createRng(31);
    return [next(), next(), next()].join(',');
  })();
  const next2 = createRng(31);
  const withId = [];
  withSeededRng(() => {
    makeReplayId();
    withId.push(next2(), next2(), next2());
  }, next2);
  assertEqual(withId.join(','), baseline);
});

test('serializeReplay / deserializeReplay 往返', () => {
  const r = buildReplay({
    header: {
      seed: 7, playerId: 'shama', difficultyId: 'hard', mode: 'story',
      route: 'A', startChapter: 1, lives: null, singleChapter: false,
      unstable: true, shotToggleMode: true,
      keys: { shot: 'KeyJ', bomb: 'KeyX', item: 'KeyC' },
    },
    frames: [(() => {
      const table = replayKeyTable({ shot: 'KeyJ', bomb: 'KeyX', item: 'KeyC' });
      const frame = encodeReplayFrame(
        { d: ['KeyJ'], p: [], m: ['ArrowLeft'], t: [3, 4], v: null, a: 1, b: 0, i: 0, l: 0 },
        table,
        { x: -1, y: 0 },
      );
      frame[0] = 2;
      return { s: 2, i: frame };
    })()],
    endState: { score: 12345, cleared: true, stageReached: 'Stage 3', chapterIndex: 20 },
    partial: true,
  });
  const text = serializeReplay(r);
  const res = deserializeReplay(text);
  assert(res.ok);
  assert(validateReplay(res.replay));
  assertEqual(res.replay.seed, 7);
  assertEqual(res.replay.shotToggleMode, true);
  assertEqual(res.replay.endState.score, 12345);
  assertEqual(res.replay.frames.length, r.frames.length);
  // 反序列化后再序列化应一致
  assertEqual(serializeReplay(res.replay), text);
  // 坏输入
  assert(!deserializeReplay('not json').ok);
  assert(!deserializeReplay('{"version":999,"frames":[],"seed":1}').ok);
});

test('encodeRuns / createPlayer 往返（含 RLE 合并）', () => {
  const snap = { ...EMPTY_SNAP, d: ['KeyZ'] };
  const left = { ...EMPTY_SNAP, m: ['ArrowLeft'] };
  const frames = [
    { s: 1, i: snap },
    { s: 1, i: snap },
    { s: 2, i: left },
    { s: 1, i: snap },
  ];
  const runs = encodeRuns(frames);
  assertEqual(runs.length, 3);
  assertEqual(runs[0][0], 2);
  assertEqual(runs[0][1], 1);
  assertEqual(runs[1][0], 1);
  assertEqual(runs[1][1], 2);
  assertEqual(runs[2][0], 1);

  const p = createPlayer(runs);
  const out = [];
  let f;
  while ((f = p.next())) out.push({ s: f.steps, m: f.snapshot.m });
  assertEqual(out.length, 4);
  assertEqual(out[0].s, 1);
  assertEqual(out[2].s, 2);
  assertEqual(out[2].m[0], 'ArrowLeft');
});

test('createPlayer：不修改传入 runs（消费后录像仍可通过校验/可重开）', () => {
  const snap = { ...EMPTY_SNAP, d: ['KeyZ'] };
  const runs = encodeRuns([
    { s: 1, i: snap },
    { s: 2, i: { ...EMPTY_SNAP, m: ['ArrowLeft'] } },
  ]);
  const before = runs.map((r) => r.length);
  const p = createPlayer(runs, { keys: { shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' } });
  while (p.next()) { /* 消费全部帧 */ }
  assertEqual(runs.map((r) => r.length).join(','), before.join(','), 'runs 长度不被解码缓存改写');
  const keys = { shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' };
  const compact = encodeReplayFrame(snap, replayKeyTable(keys));
  const replay = buildReplay({
    header: {
      seed: 5, playerId: 'yinquan', difficultyId: 'normal', mode: 'story',
      route: null, startChapter: 1, lives: null, singleChapter: false,
      unstable: true, shotToggleMode: false, keys,
    },
    frames: [{ s: 1, i: compact }],
    endState: { score: 1 },
    partial: true,
  });
  const player = createPlayer(replay.frames, { keys: replay.keys });
  player.next();
  assert(validateAnyReplay(replay), '消费过快照缓存后仍应通过 validateAnyReplay（R 重开依赖）');
});

test('buildReplay / validateReplay', () => {
  const r = buildReplay({
    header: {
      seed: 5, playerId: 'yinquan', difficultyId: 'normal', mode: 'story',
      route: null, startChapter: 1, lives: null, singleChapter: false,
      unstable: true, shotToggleMode: false,
      keys: { shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' },
    },
    frames: [(() => {
      const table = replayKeyTable({ shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' });
      const frame = encodeReplayFrame({ ...EMPTY_SNAP }, table, { x: 0, y: 0 });
      frame[0] = 1;
      return { s: 1, i: frame };
    })()],
    endState: { score: 100, cleared: false, stageReached: 'Stage 1', chapterIndex: 0 },
    partial: false,
  });
  assert(validateReplay(r));
  assertEqual(r.seed, 5);
  assert(!r.partial);
  assert(Array.isArray(r.frames));
  assert(!validateReplay({ version: 999, frames: [], seed: 1 }));
});

test('moveAxisFromSeq：对向取后者 + 对角归一化', () => {
  assertEqual(moveAxisFromSeq(['ArrowLeft']).x, -1);
  assertEqual(moveAxisFromSeq(['ArrowLeft', 'ArrowRight']).x, 1);
  const diag = moveAxisFromSeq(['ArrowLeft', 'ArrowUp']);
  assertEqual(diag.x, -1 / Math.SQRT2);
  assertEqual(diag.y, -1 / Math.SQRT2);
});

test('createReplayInput：快照语义（moveAxis / 单击发射 / bombTap）', () => {
  const ri = createReplayInput();
  ri.keys = { shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' };
  ri.shotToggleMode = true;
  ri.set({ d: ['KeyZ', 'ArrowLeft'], p: ['KeyZ'], m: ['ArrowLeft'], t: null, v: null, a: 0, b: 1, i: 0, l: 0 });
  assert(ri.bombPressed());
  assertEqual(ri.moveAxis().x, -1);
  assertEqual(ri.slowHeld(), false);
  assert(!ri.shotHeld());
  ri.updateShotToggle();
  assert(ri.shotHeld());
});


test('H7 紧凑帧：掩码 / flags / 轴 / tap / virtual 往返', () => {
  const keys = { shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' };
  const table = replayKeyTable(keys);
  assert(table.includes('KeyZ') && table.includes('ShiftLeft'));

  const snap = {
    ...EMPTY_SNAP, d: ['ArrowLeft', 'KeyZ'], p: ['KeyZ'], a: true, l: true,
    t: [12.5, 34.25],
  };
  const frame = encodeReplayFrame(snap, table, { x: -1, y: 0 });
  assert(isCompactReplayFrame(frame));
  const back = decodeReplayFrame(frame, table);
  assertEqual(back.d.join(','), 'ArrowLeft,KeyZ');
  assertEqual(back.p.join(','), 'KeyZ');
  assertEqual(back.m.join(','), 'ArrowLeft');
  assertEqual(back.t.join(','), '12.5,34.25');
  assert(back.a && back.l && !back.b && !back.i);

  const virtual = encodeReplayFrame({ ...EMPTY_SNAP, b: true, v: [100.5, 200.25] }, table, { x: 0, y: 1 });
  const vb = decodeReplayFrame(virtual, table);
  assertEqual(vb.v.join(','), '100.5,200.25');
  assertEqual(vb.m.join(','), 'ArrowDown');
  assert(vb.b);

  // 移动端低速/限速标志：新帧写入 flags 位 8/9；旧帧缺位时解码为 false。
  const mobile = encodeReplayFrame({ ...EMPTY_SNAP, sl: true, tl: true }, table, { x: 0, y: 0 });
  const mb = decodeReplayFrame(mobile, table);
  assert(mb.sl && mb.tl);
  const old = decodeReplayFrame([1, 0, 0, 0], table);
  assert(!old.sl && !old.tl);
});

test('H7 紧凑帧：对角线移动轴按符号往返（moveAxis 返回 ±1/√2）', () => {
  const keys = { shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' };
  const table = replayKeyTable(keys);
  for (const pair of [
    ['ArrowLeft', 'ArrowUp'], ['ArrowLeft', 'ArrowDown'],
    ['ArrowRight', 'ArrowUp'], ['ArrowRight', 'ArrowDown'],
  ]) {
    const axis = moveAxisFromSeq(pair);
    const back = decodeReplayFrame(encodeReplayFrame({ ...EMPTY_SNAP }, table, axis), table);
    const again = moveAxisFromSeq(back.m);
    assertEqual(again.x, axis.x, `${pair.join('+')} x`);
    assertEqual(again.y, axis.y, `${pair.join('+')} y`);
  }
});

test('回放输入：触屏低速与逐帧限速语义', () => {
  const ri = createReplayInput();
  ri.set({ ...EMPTY_SNAP, sl: true, tl: true });
  assert(ri.slowHeld());
  assertEqual(ri.touchSpeedLimit, true);
  ri.set({ ...EMPTY_SNAP, sl: false, tl: false });
  assert(!ri.slowHeld());
  assertEqual(ri.touchSpeedLimit, false);
});

test('H7 紧凑帧参与 RLE 合并', () => {
  const table = replayKeyTable({ shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' });
  const a = encodeReplayFrame({ ...EMPTY_SNAP }, table, { x: 0, y: 0 });
  a[0] = 1;
  const b = encodeReplayFrame({ ...EMPTY_SNAP, a: true }, table, { x: 0, y: 0 });
  b[0] = 1;
  const runs = encodeRuns([{ s: 1, i: a }, { s: 1, i: a }, { s: 1, i: b }]);
  assertEqual(runs.length, 2);
  assertEqual(runs[0][0], 2);
  assert(sameReplayFrame(runs[0][2], a));
});

test('H7 紧凑格式校验：steps 与帧内 steps 必须一致', () => {
  const table = replayKeyTable({ shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' });
  const frame = encodeReplayFrame({ ...EMPTY_SNAP }, table, { x: 0, y: 0 });
  frame[0] = 1;
  const base = {
    version: REPLAY_VERSION, seed: 1, playerId: 'yinquan', mode: 'story',
    difficultyId: 'normal', startChapter: 1,
    frames: [[1, 1, frame]],
  };
  assert(validateReplay(base));
  const bad = { ...base, frames: [[1, 2, frame]] };
  assert(!validateReplay(bad));
});

test('H7/H8 旧 v1 格式仍可读，新字段随紧凑格式携带', () => {
  const legacy = {
    version: 1, seed: 2, playerId: 'shama', mode: 'story',
    difficultyId: 'hard', startChapter: 1,
    frames: [[1, 1, { ...EMPTY_SNAP }]],
    endState: { score: 10 },
  };
  assertEqual(replayVersionOf(legacy), 1);
  assert(validateLegacyReplay(legacy));
  assert(validateAnyReplay(legacy));
  assert(!validateReplay(legacy), '旧格式不算新格式');

  const table = replayKeyTable({ shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' });
  const frame = encodeReplayFrame({ ...EMPTY_SNAP }, table, { x: 0, y: 0 });
  frame[0] = 1;
  const letters = [{ chapterId: 3, name: '三章', attempts: 1, captures: 1, bestTimeSec: 12 }];
  const r = buildReplay({
    header: {
      seed: 3, playerId: 'yinquan', mode: 'story', difficultyId: 'normal',
      startChapter: 1, keys: { shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' },
    },
    frames: [{ s: 1, i: frame }],
    endState: { score: 1, letters },
  });
  assertEqual(r.version, REPLAY_VERSION);
  assertEqual(r.endState.letters[0].bestTimeSec, 12);
  assert(validateAnyReplay(JSON.parse(serializeReplay(r))));
});

/* ========== 审计修复回归（#2 / #35 / #36 / #40） ========== */

const KEY_TABLE_DEFAULT = replayKeyTable({ shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' });
const V2_HEADER = {
  version: REPLAY_VERSION,
  seed: 1,
  playerId: 'yinquan',
  difficultyId: 'normal',
  mode: 'story',
  startChapter: 1,
};

/** 构造一条通过头/帧校验的当前录像（可覆盖头字段/帧 runs 做坏样本） */
function v2Replay(overrides = {}) {
  const frame = encodeReplayFrame({ ...EMPTY_SNAP }, KEY_TABLE_DEFAULT, { x: 0, y: 0 });
  frame[0] = 1;
  return { ...V2_HEADER, frames: [[1, 1, frame]], ...overrides };
}

/** 动态载入 game.js（Node 无 DOM：构造器需要页面元素，测试只用原型方法） */
async function loadGameClass() {
  const hadWindow = typeof globalThis.window !== 'undefined';
  const prevWindow = globalThis.window;
  if (!hadWindow) globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const hadDocument = typeof globalThis.document !== 'undefined';
  const prevDocument = globalThis.document;
  if (!hadDocument) globalThis.document = { getElementById: () => null, querySelector: () => null, addEventListener() {} };
  try {
    return (await import('../js/game.js')).Game;
  } finally {
    if (hadWindow) globalThis.window = prevWindow; else delete globalThis.window;
    if (hadDocument) globalThis.document = prevDocument; else delete globalThis.document;
  }
}

test('#2 录像头契约：未知 playerId / difficultyId、非法 mode、startChapter 一律拒绝', () => {
  assert(validateReplay(v2Replay()));
  for (const bad of [
    { playerId: 'nobody' },
    { playerId: '' },
    { playerId: null },
    { difficultyId: 'hell' },
    { difficultyId: null },
    { mode: 'debug' },
    { mode: undefined },
    { startChapter: 0 },
    { startChapter: -3 },
    { startChapter: 1.5 },
    { startChapter: '1' },
  ]) {
    const tag = JSON.stringify(bad);
    assert(!validateReplay(v2Replay(bad)), 'validateReplay 应拒 ' + tag);
    assert(!validateAnyReplay(v2Replay(bad)), 'validateAnyReplay 应拒 ' + tag);
  }
  // 导入坏录像必须落在失败分支（录像屏/主流程报错），不能静默播放
  assert(!deserializeReplay(serializeReplay(v2Replay({ playerId: 'nobody' }))).ok);
  // 合法的 extra 难度（EX 录像）仍应通过
  assert(validateReplay(v2Replay({ difficultyId: 'extra', startChapter: 129 })));
});

test('#2 帧契约：steps/count 非正数与超大 count 被拒', () => {
  const make = (count, steps) => ({
    ...V2_HEADER,
    frames: [[count, steps, [steps, 0, 0, 0]]],
  });
  assert(validateReplay(make(1, 1)));
  assert(!validateReplay(make(1, 0)), 'steps:0 会空转回放循环');
  assert(!validateReplay(make(1, -1)), '负数 steps');
  assert(!validateReplay(make(0, 1)), 'count 必须 ≥1');
  assert(!validateReplay(make(-1, 1)), '负数 count');
  assert(!validateReplay(make(1_000_000_001, 1)), '超大 count');
});

test('#2 v1 旧格式只补防御校验：header 合法 + count/steps ≥1', () => {
  const snap = { ...EMPTY_SNAP };
  const base = {
    version: 1, seed: 2, playerId: 'shama', difficultyId: 'hard', mode: 'story',
    startChapter: 1, frames: [[1, 1, snap]],
  };
  assert(validateLegacyReplay(base));
  assert(!validateLegacyReplay({ ...base, frames: [[1, 0, snap]] }));
  assert(!validateLegacyReplay({ ...base, frames: [[1, -1, snap]] }));
  assert(!validateLegacyReplay({ ...base, frames: [[0, 1, snap]] }));
  assert(!validateLegacyReplay({ ...base, frames: [[-2, 1, snap]] }));
  assert(!validateLegacyReplay({ ...base, playerId: 'nobody' }));
  assert(!validateLegacyReplay({ ...base, difficultyId: 'hell' }));
  assert(!validateAnyReplay({ ...base, frames: [[1, -1, snap]] }));
});

test('#35 录制中切换“单击发射”不改变本局输入模式；回放期间不应用', async () => {
  const Game = await loadGameClass();
  const settings = {
    shotToggle: true, musicVolume: 0.5, playerBulletOpacity: 0.3,
    mobileSpeedLimit: true, fpsLimit: 0,
  };
  const makeGame = (over = {}) => {
    const g = Object.create(Game.prototype);
    g.recording = true;
    g.replaying = false;
    g._recordFrames = [{ s: 1, i: [] }];
    g.realInput = {
      shotToggleMode: false,
      applied: null,
      applySettings(s) { this.applied = s; },
    };
    g.audio = { setMusicVolume() {} };
    Object.assign(g, over);
    return g;
  };

  // 已开始录制：忽略切换，本局保持开录时的模式（录像头与帧语义一致）
  const recording = makeGame();
  Game.prototype.applySettings.call(recording, settings);
  assertEqual(recording.realInput.applied.shotToggle, false, '录制中应保持原输入模式');

  // 新局开局（尚无录制帧）：应用保存的设置
  const fresh = makeGame({ _recordFrames: [] });
  Game.prototype.applySettings.call(fresh, settings);
  assertEqual(fresh.realInput.applied.shotToggle, true, '新局应应用保存的设置');

  // 回放期间：不应用该设置（回放输入模式来自录像头）
  const replaying = makeGame({ recording: false, replaying: true });
  Game.prototype.applySettings.call(replaying, settings);
  assertEqual(replaying.realInput.applied.shotToggle, false, '回放中不应切换输入模式');
});

/** 请求成功与事务提交分开驱动；只有提交才改变帧数据。 */
async function withReplayStorage(run) {
  const Game = await loadGameClass();
  const store = await import('../js/replayStore.js');
  const overlay = await import('../js/gameOverlay.js');
  const descriptors = new Map(['localStorage', 'indexedDB', 'document', 'requestAnimationFrame', 'cancelAnimationFrame']
    .map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const pending = [];
  const waiters = [];
  const storage = {
    mem: new Map(),
    frames: new Map(),
    puts: 0,
    failOpen: false,
    failIndex: false,
    async take(kind) {
      const tx = pending.length ? pending.shift() : await new Promise(resolve => waiters.push(resolve));
      assertEqual(tx.kind, kind, '应发起预期的帧操作');
      return tx;
    },
  };
  const globals = {
    localStorage: {
      getItem: key => storage.mem.get(key) ?? null,
      setItem(key, value) {
        if (storage.failIndex && key === STORAGE_KEYS.replayIndex) throw new Error('index disabled');
        storage.mem.set(key, String(value));
      },
      removeItem: key => { storage.mem.delete(key); },
    },
    indexedDB: {
      open(name, version) {
        assertEqual(name, 'owproject-replays');
        assertEqual(version, 1);
        if (storage.failOpen) throw new Error('storage disabled');
        const opening = {
          result: {
            objectStoreNames: { contains: name => name === 'replays' },
            transaction(name, mode) {
              assertEqual(name, 'replays');
              const tx = { error: null };
              const request = { error: null };
              const requestFor = (kind, value) => {
                assertEqual(mode, kind === 'get' ? 'readonly' : 'readwrite');
                if (kind === 'put') {
                  storage.puts++;
                  value = structuredClone(value);
                }
                let succeeded = false;
                const controlled = {
                  kind,
                  async succeed() {
                    if (kind === 'get') request.result = structuredClone(storage.frames.get(value));
                    else if (kind === 'put') request.result = value.replayId;
                    else request.result = undefined;
                    succeeded = true;
                    request.onsuccess?.();
                    await drainReplayTasks();
                  },
                  complete() {
                    assert(succeeded, '事务提交前请求必须成功');
                    if (kind === 'put') storage.frames.set(value.replayId, value);
                    if (kind === 'delete') storage.frames.delete(value);
                    tx.oncomplete?.();
                  },
                  abort(error = new Error('transaction aborted')) {
                    tx.error = error;
                    tx.onabort?.();
                  },
                  error(error) {
                    tx.error = error;
                    tx.onerror?.();
                  },
                  requestError(error) {
                    request.error = error;
                    request.onerror?.();
                    tx.onerror?.();
                    tx.onabort?.();
                  },
                };
                const waiter = waiters.shift();
                if (waiter) waiter(controlled); else pending.push(controlled);
                return request;
              };
              tx.objectStore = name => {
                assertEqual(name, 'replays');
                return {
                  put: value => requestFor('put', value),
                  get: id => requestFor('get', id),
                  delete: id => requestFor('delete', id),
                };
              };
              return tx;
            },
            close() {},
          },
        };
        queueMicrotask(() => opening.onsuccess?.());
        return opening;
      },
    },
    document: { getElementById: () => null, querySelector: () => null },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
  };
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  try {
    await run({ storage, Game, ...store, ...overlay });
  } finally {
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

function drainReplayTasks() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

function watchReplay(promise) {
  const state = { settled: false };
  state.done = promise.then(value => {
    state.settled = true;
    state.value = value;
  }, error => {
    state.settled = true;
    state.error = error;
  });
  return state;
}

function makeReplayGame(Game) {
  const node = () => ({ textContent: '', classList: { add() {}, remove() {}, toggle() {}, contains: () => true } });
  const input = {
    shotToggleMode: false,
    keys: { shot: 'KeyZ', bomb: 'KeyX', item: 'KeyC' },
    applySettings() {}, resetMobileCheat() {}, resetShotLatch() {}, endFrame() {}, bindCanvas() {},
  };
  const game = Object.assign(Object.create(Game.prototype), {
    realInput: input,
    input,
    audio: { setMusicVolume() {}, ensure() {}, playTrack() {}, stopMusic() {} },
    playBg: { setMode() {} },
    canvas: {},
    chapters: [{ id: 1, stage: 1, stageKey: '1', kind: 'mid', name: '一章', build() {} }],
    chapterIndexById: new Map([[1, 0]]),
    playerBullets: [], enemyBullets: [], items: [], particles: [],
    el: { flash: node(), dialogueBox: node(), stageLabel: node(), letterBanner: node(), overlayHint: node() },
  });
  game.start({ mode: 'practice' });
  recordReplayFrame(game);
  return game;
}

function recordReplayFrame(game) {
  game._recordFrames.push({ s: 1, i: [1, 0, 0, 0] });
}

function seedStoredReplay(storage) {
  const replay = v2Replay({ replayId: 'existing-replay', date: 100, endState: { score: 42 } });
  const index = JSON.stringify([{ replayId: replay.replayId, date: replay.date, score: 42 }]);
  storage.frames.set(replay.replayId, replay);
  storage.mem.set(STORAGE_KEYS.replayIndex, index);
  return { replay, index };
}

test('录像保存：在途更新不改变点击保存时的统计、Letter、帧与索引', async () => {
  await withReplayStorage(async ({ storage, Game, loadReplay, loadReplayIndex }) => {
    const game = makeReplayGame(Game);
    game.score = 100;
    game.stats.time = 8;
    game.stats.kills = 2;
    game.letterLog.push({ chapterId: 1, name: '第一章', attempts: 1, captures: 0, bestTimeSec: null });
    const expectedStats = JSON.stringify(game.stats);
    const expectedLetters = JSON.stringify(game.letterLog);
    const saving = game._saveReplay({ partial: true });

    // IndexedDB 打开前恢复游戏，原有对象和数组继续被本局更新。
    game.stats.time = 9;
    game.letterLog[0].attempts = 2;
    const tx = await storage.take('put');
    await tx.succeed();
    // put 已克隆帧记录，但事务尚未完成，索引仍未写入。
    game.score = 200;
    game.stats.time = 10;
    game.stats.kills = 3;
    game.letterLog[0].captures = 1;
    game.letterLog[0].bestTimeSec = 5;
    game.letterLog.push({ chapterId: 2, attempts: 1, captures: 0 });
    recordReplayFrame(game);
    tx.complete();
    const result = await saving;
    assert(result.ok);

    const loading = loadReplay(result.replayId);
    const read = await storage.take('get');
    await read.succeed();
    read.complete();
    const replay = await loading;
    const meta = loadReplayIndex()[0];
    assertEqual(replay.endState.score, 100);
    assertEqual(JSON.stringify(replay.endState.stats), expectedStats);
    assertEqual(JSON.stringify(replay.endState.letters), expectedLetters);
    assertEqual(JSON.stringify(replay.frames), '[[1,1,[1,0,0,0]]]');
    assertEqual(meta.replayId, result.replayId);
    assertEqual(meta.score, replay.endState.score);
    assertEqual(JSON.stringify(meta.letters), expectedLetters);
    assertEqual(meta.partial, true);
  });
});

test('录像保存：请求成功后仍等待事务提交，再发布索引与成功', async () => {
  await withReplayStorage(async ({ storage, saveReplay, loadReplayIndex }) => {
    const { index } = seedStoredReplay(storage);
    const replay = v2Replay({ replayId: 'new-replay', date: 200 });
    const saving = watchReplay(saveReplay(replay));
    const tx = await storage.take('put');
    await tx.succeed();
    assertEqual(saving.settled, false, '请求成功不是事务成功');
    assertEqual(storage.mem.get(STORAGE_KEYS.replayIndex), index);
    assertEqual(storage.frames.has(replay.replayId), false);
    tx.complete();
    await saving.done;
    assertEqual(saving.error, undefined);
    assertEqual(saving.value.replayId, replay.replayId);
    assertEqual(loadReplayIndex()[0].replayId, replay.replayId);
    assertEqual(serializeReplay(storage.frames.get(replay.replayId)), serializeReplay(replay));
  });
});

for (const failure of ['abort', 'error', 'requestError']) {
  test(`录像保存：${failure} 拒绝保存，保留已有帧与索引`, async () => {
    await withReplayStorage(async ({ storage, saveReplay }) => {
      const { replay: existing, index } = seedStoredReplay(storage);
      const replay = v2Replay({ replayId: 'failed-replay', date: 200 });
      const saving = watchReplay(saveReplay(replay));
      const tx = await storage.take('put');
      if (failure !== 'requestError') await tx.succeed();
      const error = new Error(`save ${failure}`);
      tx[failure](error);
      await saving.done;
      assertEqual(saving.error, error);
      assertEqual(storage.mem.get(STORAGE_KEYS.replayIndex), index);
      assertEqual(storage.frames.has(replay.replayId), false);
      assertEqual(serializeReplay(storage.frames.get(existing.replayId)), serializeReplay(existing));
    });
  });
}

test('录像删除：帧事务完成前保留索引，完成后才报告成功', async () => {
  await withReplayStorage(async ({ storage, deleteReplay, loadReplayIndex }) => {
    const { replay, index } = seedStoredReplay(storage);
    const deleting = watchReplay(deleteReplay(replay.replayId));
    const read = await storage.take('get');
    await read.succeed();
    read.complete();
    const tx = await storage.take('delete');
    await tx.succeed();
    assertEqual(deleting.settled, false);
    assertEqual(storage.mem.get(STORAGE_KEYS.replayIndex), index);
    assertEqual(serializeReplay(storage.frames.get(replay.replayId)), serializeReplay(replay));
    tx.complete();
    await deleting.done;
    assertEqual(deleting.error, undefined);
    assertEqual(storage.frames.has(replay.replayId), false);
    assertEqual(loadReplayIndex().length, 0);
  });
});

for (const failure of ['abort', 'error', 'requestError']) {
  test(`录像删除：${failure} 不改已有帧与索引`, async () => {
    await withReplayStorage(async ({ storage, deleteReplay }) => {
      const { replay, index } = seedStoredReplay(storage);
      const deleting = watchReplay(deleteReplay(replay.replayId));
      const read = await storage.take('get');
      await read.succeed();
      read.complete();
      const tx = await storage.take('delete');
      if (failure !== 'requestError') await tx.succeed();
      const error = new Error(`delete ${failure}`);
      tx[failure](error);
      await deleting.done;
      assertEqual(deleting.error, error);
      assertEqual(storage.mem.get(STORAGE_KEYS.replayIndex), index);
      assertEqual(serializeReplay(storage.frames.get(replay.replayId)), serializeReplay(replay));
    });
  });
}

for (const operation of ['save', 'delete']) {
  for (const abortRollback of [false, true]) {
    test(`录像${operation}：索引失败等待反向事务${abortRollback ? '中止并报错' : '提交后报错'}`, async () => {
      await withReplayStorage(async ({ storage, saveReplay, deleteReplay }) => {
        const { replay, index } = seedStoredReplay(storage);
        storage.failIndex = true;
        const operationReplay = operation === 'save'
          ? v2Replay({ replayId: 'rollback-replay', date: 200 }) : replay;
        const result = watchReplay(operation === 'save'
          ? saveReplay(operationReplay) : deleteReplay(replay.replayId));
        if (operation === 'delete') {
          const read = await storage.take('get');
          await read.succeed();
          read.complete();
        }
        const tx = await storage.take(operation === 'save' ? 'put' : 'delete');
        await tx.succeed();
        tx.complete();
        const rollback = await storage.take(operation === 'save' ? 'delete' : 'put');
        await rollback.succeed();
        assertEqual(result.settled, false, '补偿请求成功也不能提前结束操作');
        assertEqual(storage.frames.has(operationReplay.replayId), operation === 'save');
        const error = new Error('rollback aborted');
        if (abortRollback) rollback.abort(error); else rollback.complete();
        await result.done;
        assert(result.error, '索引失败或补偿失败必须拒绝 Promise');
        assertEqual(result.error.message, abortRollback ? error.message : 'replay index write failed');
        assertEqual(storage.mem.get(STORAGE_KEYS.replayIndex), index);
        assertEqual(storage.frames.has(operationReplay.replayId), abortRollback ? operation === 'save' : operation === 'delete');
        const expectedReplay = operation === 'delete' && abortRollback ? undefined : replay;
        assertEqual(serializeReplay(storage.frames.get(replay.replayId)), serializeReplay(expectedReplay));
      });
    });
  }
}

test('#36 保存录像防重：事务完成后锁定本局，打开失败与中止均可重试', async () => {
  await withReplayStorage(async ({ storage, Game }) => {
    const game = makeReplayGame(Game);
    const first = game._saveReplay({ partial: true });
    const tx = await storage.take('put');
    assertEqual((await game._saveReplay({ partial: true })).reason, 'saving');
    await tx.succeed();
    assertEqual(game._replaySaved, false);
    assertEqual(game._replaySaving, true);
    tx.complete();
    assert((await first).ok, '首次保存成功');
    assertEqual(game._replaySaving, false);
    assertEqual((await game._saveReplay({ partial: true })).reason, 'saved');
    assertEqual(storage.puts, 1, 'IndexedDB 只写入一份帧数据');

    game.start({ mode: 'practice' });
    recordReplayFrame(game);
    storage.failOpen = true;
    assertEqual((await game._saveReplay()).reason, 'store');
    assertEqual(game._replaySaving, false);
    storage.failOpen = false;
    const failed = game._saveReplay();
    const aborted = await storage.take('put');
    await aborted.succeed();
    aborted.abort(null);
    assertEqual((await failed).reason, 'store');
    assertEqual(game._replaySaved, false);
    assertEqual(game._replaySaving, false);
    const retry = game._saveReplay();
    const retried = await storage.take('put');
    await retried.succeed();
    retried.complete();
    assert((await retry).ok, '事务中止后仍允许重试');
  });
});

for (const scenario of [
  { order: 'AB', a: true, b: true },
  { order: 'AB', a: false, b: true },
  { order: 'BA', a: true, b: false },
  { order: 'BA', a: false, b: true },
  { order: 'BA', a: true, b: true },
]) {
  test(`录像跨局：${scenario.order} 完成，A ${scenario.a ? '成功' : '失败'} / B ${scenario.b ? '成功' : '失败'} 不串保存状态`, async () => {
    await withReplayStorage(async ({ storage, Game }) => {
      const game = makeReplayGame(Game);
      const saveA = game._saveReplay();
      const txA = await storage.take('put');
      await txA.succeed();
      game.start({ mode: 'practice' });
      recordReplayFrame(game);
      const saveB = game._saveReplay();
      const txB = await storage.take('put');
      await txB.succeed();
      const finishA = async () => {
        if (scenario.a) txA.complete(); else txA.abort();
        assertEqual((await saveA).ok, scenario.a);
      };
      const finishB = async () => {
        if (scenario.b) txB.complete(); else txB.abort();
        assertEqual((await saveB).ok, scenario.b);
      };
      if (scenario.order === 'AB') {
        await finishA();
        assertEqual(game._replaySaved, false, '旧局完成不能把保存中的新局标成已保存');
        assertEqual(game._replaySaving, true, '旧局 finally 不能清除新局保存锁');
        assertEqual((await game._saveReplay()).reason, 'saving');
        await finishB();
      } else {
        await finishB();
        await finishA();
      }
      assertEqual(game._replaySaved, scenario.b);
      assertEqual(game._replaySaving, false);
      if (!scenario.b) {
        const retry = game._saveReplay();
        const tx = await storage.take('put');
        await tx.succeed();
        tx.complete();
        assert((await retry).ok, '新局失败后仍可重试');
      }
    });
  });
}

test('录像弹层：重试开 B 局后，A 局迟到成功不覆盖 B 局失败与重试提示', async () => {
  await withReplayStorage(async ({ storage, Game, showOverlay, runOverlayAction }) => {
    const game = makeReplayGame(Game);
    const showResult = () => showOverlay(game, { mode: 'result', title: '结算', actions: ['save-replay', 'retry'], hint: '' });
    showResult();
    runOverlayAction(game, 'save-replay');
    const txA = await storage.take('put');
    await txA.succeed();
    runOverlayAction(game, 'retry');
    await drainReplayTasks();
    recordReplayFrame(game);
    showResult();
    runOverlayAction(game, 'save-replay');
    const txB = await storage.take('put');
    await txB.succeed();
    txB.abort();
    await drainReplayTasks();
    assertEqual(game.el.overlayHint.textContent, '录像保存失败');
    txA.complete();
    await drainReplayTasks();
    assertEqual(game.el.overlayHint.textContent, '录像保存失败', '旧局成功提示不得写入新局弹层');
    runOverlayAction(game, 'save-replay');
    const retry = await storage.take('put');
    await retry.succeed();
    runOverlayAction(game, 'save-replay');
    await drainReplayTasks();
    assertEqual(game.el.overlayHint.textContent, '正在保存…');
    retry.complete();
    await drainReplayTasks();
    assertEqual(game.el.overlayHint.textContent, '录像已保存', '同局保存完成仍更新提示');
  });
});

test('录像弹层：同局 Promise 拒绝显示失败，stop 后迟到拒绝不写新局提示', async () => {
  await withReplayStorage(async ({ Game, showOverlay, runOverlayAction }) => {
    const game = makeReplayGame(Game);
    const showPause = hint => showOverlay(game, { mode: 'pause', title: '暂停', actions: ['save-replay'], hint });
    let rejectSave;
    game._saveReplay = () => new Promise((resolve, reject) => { rejectSave = reject; });
    showPause('当前局');
    runOverlayAction(game, 'save-replay');
    rejectSave(new Error('current save rejected'));
    await drainReplayTasks();
    assertEqual(game.el.overlayHint.textContent, '录像保存失败');
    runOverlayAction(game, 'save-replay');
    const rejectOld = rejectSave;
    game.stop();
    game.start({ mode: 'practice' });
    showPause('B 局原提示');
    rejectOld(new Error('old save rejected'));
    await drainReplayTasks();
    assertEqual(game.el.overlayHint.textContent, 'B 局原提示');
  });
});

test('录像保存：stop 后迟到提交不恢复保存标志', async () => {
  await withReplayStorage(async ({ storage, Game }) => {
    const game = makeReplayGame(Game);
    const saving = game._saveReplay();
    const tx = await storage.take('put');
    await tx.succeed();
    game.stop();
    tx.complete();
    assert((await saving).ok, '退出不取消已经发起的持久化');
    assertEqual(game._replaySaved, false);
    assertEqual(game._replaySaving, false);
    assertEqual(game._recordFrames.length, 0);
  });
});

test('#40 stop() 释放录制/回放缓冲', async () => {
  const Game = await loadGameClass();
  const hadDoc = 'document' in globalThis;
  const prevDoc = globalThis.document;
  const hadRaf = 'cancelAnimationFrame' in globalThis;
  const prevRaf = globalThis.cancelAnimationFrame;
  globalThis.document = { getElementById: () => null };
  globalThis.cancelAnimationFrame = () => {};
  try {
    const g = Object.create(Game.prototype);
    g.running = true;
    g.raf = 1;
    g.input = { resetShotLatch() {} };
    g.realInput = { _releaseTransientInput() {} };
    g.audio = { stopMusic() {} };
    g.el = { bossEnemyMarker: null };
    g._recordFrames = [{ s: 1 }, { s: 2 }];
    g._replayPlayer = { next() {} };
    g.replay = { replayId: 'r1' };
    Game.prototype.stop.call(g);
    assertEqual(g.running, false);
    assertEqual(g._recordFrames.length, 0, '录制帧缓冲释放');
    assertEqual(g._replayPlayer, null, '回放游标释放');
    assertEqual(g.replay, null, '录像对象释放');
  } finally {
    if (hadDoc) globalThis.document = prevDoc; else delete globalThis.document;
    if (hadRaf) globalThis.cancelAnimationFrame = prevRaf; else delete globalThis.cancelAnimationFrame;
  }
});
