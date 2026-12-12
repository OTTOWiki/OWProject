import { buildReplay, createPlayer, deserializeReplay, serializeReplay, validateAnyReplay } from '../js/replay.js';
import { STORAGE_KEYS } from '../js/config.js';
import { loadReplayIndex } from '../js/replayStore.js';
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

test('旧录像索引逐条隔离损坏条目，不影响正常录像列表且读取不改存档', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const raw = JSON.stringify([
    null, { date: 1 }, { replayId: 'damaged', letters: [null] },
    { replayId: 'valid', date: 2, playerId: 'yinquan', difficultyId: 'normal', mode: 'story', letters: [{ chapterId: 1, captures: 1 }] },
  ]);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => key === STORAGE_KEYS.replayIndex ? raw : null, setItem() { throw Error('只读'); } },
  });
  try {
    const index = loadReplayIndex();
    assertEqual(index.length, 1);
    assertEqual(index[0].replayId, 'valid');
    assertEqual(globalThis.localStorage.getItem(STORAGE_KEYS.replayIndex), raw);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
