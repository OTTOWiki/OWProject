import { buildReplay, createPlayer, deserializeReplay, serializeReplay, validateAnyReplay } from '../js/replay.js';
import { STORAGE_KEYS } from '../js/config.js';
import { loadReplayIndex } from '../js/replayStore.js';
import { ReplayScreen } from '../js/replayScreen.js';
import { test, assert, assertEqual } from './assert.js';

function sample(overrides = {}) {
  return { ...buildReplay({
    header: { seed: 1, playerId: 'yinquan', difficultyId: 'normal', mode: 'story', startChapter: 1 },
    frames: [{ s: 1, i: [1, 0, 0, 0] }],
    endState: { score: 100, letters: [{ chapterId: 1, name: '第一章', attempts: 1, captures: 1, bestTimeSec: 8 }] },
  }), ...overrides };
}

test('录像导入：无法消费的键位与 Letter 项明确拒绝，不写入索引', () => {
  assert(validateAnyReplay(sample()));
  for (const bad of [
    { keys: null },
    { keys: { shot: 'KeyZ', bomb: [], item: 'KeyC' } },
    { endState: { score: 100, letters: [null] } },
    { endState: { score: 100, letters: [{ chapterId: 1, captures: '1' }] } },
    { endState: { score: 100, letters: { chapterId: 1 } } },
  ]) {
    const invalid = sample(bad);
    assert(!validateAnyReplay(invalid), '校验应拒绝无效字段');
    assert(!deserializeReplay(serializeReplay(invalid)).ok, '导入不得静默修正坏录像');
  }
});

test('旧版 v1 缺省键位仍可读取并逐帧播放', () => {
  const legacy = {
    version: 1, seed: 2, playerId: 'yinquan', difficultyId: 'normal', mode: 'story', startChapter: 1,
    frames: [[1, 1, { d: ['KeyZ'], p: [], m: [], t: null, v: null }]],
  };
  const parsed = deserializeReplay(serializeReplay(legacy));
  assert(parsed.ok);
  const player = createPlayer(parsed.replay.frames, { keys: parsed.replay.keys });
  assertEqual(player.next().snapshot.d[0], 'KeyZ');
  assertEqual(player.next(), null);
});

test('旧录像索引隔离对象标签与坏 Letter，缺省和标量字段仍能显示、播放且读取不写盘', () => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const invalidLabels = ['mode', 'playerId', 'difficultyId', 'score', 'date']
    .flatMap(key => [{}, { toString: null }, [], [{ toString: null }]]
      .map((value, i) => ({ replayId: `damaged-${key}-${i}`, [key]: value })));
  const raw = JSON.stringify([
    null, { date: 1 }, { replayId: 'damaged', letters: [null] }, ...invalidLabels,
    { replayId: 'legacy', date: 1, score: 10 },
    { replayId: 'unknown', mode: '旧模式', playerId: '旧自机', difficultyId: '旧难度' },
    { replayId: 'scalar', mode: false, playerId: 7, difficultyId: null },
    { replayId: 'valid', date: 2, playerId: 'yinquan', difficultyId: 'normal', mode: 'story', letters: [{ chapterId: 1, captures: 1 }] },
  ]);
  const node = () => ({
    textContent: '',
    children: [],
    listeners: {},
    classList: { remove() {}, toggle() {} },
    setAttribute() {},
    addEventListener(type, listener) { this.listeners[type] = listener; },
    append(...children) { this.children.push(...children); },
    appendChild(child) { this.children.push(child); },
  });
  const list = node();
  const status = node();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => key === STORAGE_KEYS.replayIndex ? raw : null, setItem() { throw Error('只读'); } },
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      getElementById(id) {
        if (id === 'replay-list') return list;
        if (id === 'replay-status') return status;
        return null;
      },
      createElement: node,
      querySelectorAll: () => [],
    },
  });
  try {
    const index = loadReplayIndex();
    assertEqual(index.map(entry => entry.replayId).join(','), 'legacy,unknown,scalar,valid');
    const played = [];
    const screen = Object.assign(Object.create(ReplayScreen.prototype), {
      audio: { sfx() {} },
      isActive: () => true,
      _playGeneration: 0,
      onPlay(id, isCurrent) { assert(isCurrent()); played.push(id); },
    });
    screen.load();
    assertEqual(list.children.length, 4, '坏索引不能中断后续有效条目渲染');
    assertEqual(list.children[1].children[0].children[0].textContent, '旧模式 · 旧难度 · 旧自机');
    assertEqual(list.children[2].children[0].children[0].textContent, 'false · null · 7');
    list.children[3].children[0].listeners.click();
    assertEqual(played.join(','), 'valid');
    assertEqual(globalThis.localStorage.getItem(STORAGE_KEYS.replayIndex), raw);
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else delete globalThis.document;
  }
});
