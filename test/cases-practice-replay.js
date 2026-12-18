/** 仅 CLI：真实练习结算 / 存储 API；始终隔离 localStorage，不访问个人存档。 */
import { test, assert, assertEqual } from './assert.js';
import { createMockGame } from './mockGame.js';
import { finishChapter, tickAdvance } from '../js/chapterFlow.js';
import { Game } from '../js/game.js';
import { getDifficulty, REPLAY_VERSION, STORAGE_KEYS } from '../js/config.js';
import { deserializeReplay } from '../js/replay.js';
import { loadPracticeBest, readStoredString, writeStored } from '../js/storage.js';

function withMemoryStorage(fn) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  const writes = [];
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => { writes.push(key); data.set(key, String(value)); },
      removeItem: (key) => { data.delete(key); },
    },
  });
  try {
    return fn(writes);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
}

function practiceGame({ replay = null, score = 20000, chapterBomb = false } = {}) {
  return Object.assign(createMockGame(), {
    chapters: [{ id: 1, stage: 1, stageKey: '1', kind: 'mid', name: '测试练习章' }],
    chapterIndex: 0,
    mode: 'practice',
    singleChapter: false,
    replaying: !!replay,
    replay,
    _showReplayEnd: Game.prototype._showReplayEnd,
    running: true,
    recording: !replay,
    paused: false,
    chapterDone: false,
    chapterMiss: false,
    chapterBomb,
    score,
    chapterScore: score,
    baseScore: score,
    hiscore: score,
    diffScoreMul: 1,
    extendCount: 0,
    difficultyId: 'normal',
    diff: getDifficulty('normal'),
    unstableFx: null,
    letterTimeMax: 0,
    chapterTendency: 0,
    totalTendency: 0,
    stats: { graze: 0, kills: 0, bombs: 0, deathbombs: 0, misses: 0, nmnb: 0, items: 0, maxCombo: 0, time: 0 },
    audio: { sfx() {} },
    el: {
      bonus: { textContent: '' },
      overlayTitle: { textContent: '' },
      overlayBody: { textContent: '' },
    },
  });
}

function finishPractice(game) {
  finishChapter(game, true);
  tickAdvance(game, 1);
}

function importedPracticeReplay(partial, score) {
  const imported = deserializeReplay(JSON.stringify({
    version: REPLAY_VERSION,
    seed: 1,
    playerId: 'yinquan',
    difficultyId: 'normal',
    startChapter: 1,
    mode: 'practice',
    partial,
    frames: [[1, 1, [1, 0, 0, 0]]],
    endState: { score, stats: { nmnb: 1 } },
  }));
  assert(imported.ok, '练习录像应通过真实导入校验');
  return imported.replay;
}

function seedPracticeBest() {
  assert(writeStored(STORAGE_KEYS.practiceBest, JSON.stringify({
    1: {
      normal: { score: 21000, perfect: false, date: 1700000000000 },
      hard: { score: 777, perfect: true, date: 1700000000001 },
    },
    2: { normal: { score: 333, perfect: true, date: 1700000000002 } },
  })));
  return readStoredString(STORAGE_KEYS.practiceBest);
}

function assertPerfectSettlement(game, score) {
  assertEqual(game.score, score, '回放与实打使用相同的结算得分');
  assertEqual(game.baseScore, score);
  assertEqual(game.chapterScore, score);
  assertEqual(game.stats.nmnb, 1, '对局内 NMNB 统计仍更新');
  assertEqual(game.chapterBanner.score, score);
  assertEqual(game.chapterBanner.perfect, true);
  assertEqual(game.el.bonus.textContent, 'Perfect ×1.05');
  assertEqual(game.state, 'gameover');
  assertEqual(game.paused, true);
}

test('练习实打：空记录正常保存结算分与 NMNB，结果展示不变', () => {
  withMemoryStorage((writes) => {
    const game = practiceGame();
    finishPractice(game);

    const best = loadPracticeBest()[1].normal;
    assertEqual(best.score, 21000);
    assertEqual(best.perfect, true);
    assert(Number.isFinite(best.date));
    assertEqual(writes.length, 1);
    assertEqual(writes[0], STORAGE_KEYS.practiceBest);
    assertPerfectSettlement(game, 21000);
    assertEqual(game.el.overlayTitle.textContent, '练习结束');
    assert(game.el.overlayBody.textContent.includes('章节：测试练习章\n得分：21000\nPerfect Clear!'));
    assert(game.el.overlayBody.textContent.includes('NMNB 1 章'));
    assertEqual(game.resultPayload.retryChapter, 1);
    assertEqual(game.resultPayload.difficulty, 'normal');
  });
});

for (const partial of [false, true]) {
  const label = partial ? '部分' : '完整';

  test(`练习${label}回放：空记录不创建个人最佳，仍展示原结算`, () => {
    withMemoryStorage((writes) => {
      const game = practiceGame({ replay: importedPracticeReplay(partial, 21000) });
      finishPractice(game);

      assertEqual(readStoredString(STORAGE_KEYS.practiceBest), '');
      assertEqual(Object.keys(loadPracticeBest()).length, 0);
      assertEqual(writes.length, 0, '回放不能调用存储写入');
      assertPerfectSettlement(game, 21000);
      assertEqual(game.el.overlayTitle.textContent, partial ? '回放结束（部分）' : '回放结束');
      assert(game.el.overlayBody.textContent.startsWith('得分：21000\n'));
      assert(game.el.overlayBody.textContent.includes('NMNB 1 章'));
    });
  });

  for (const { scenario, score, settledScore } of [
    { scenario: '更高分', score: 40000, settledScore: 42000 },
    { scenario: '同分 NMNB', score: 20000, settledScore: 21000 },
  ]) {
    test(`练习${label}回放：导入${scenario}不覆盖已有最佳或追认 NMNB`, () => {
      withMemoryStorage((writes) => {
        const original = seedPracticeBest();
        writes.length = 0;
        const game = practiceGame({ score, replay: importedPracticeReplay(partial, settledScore) });
        finishPractice(game);

        const best = loadPracticeBest()[1].normal;
        assertEqual(best.score, 21000);
        assertEqual(best.perfect, false);
        assertEqual(best.date, 1700000000000);
        assertEqual(readStoredString(STORAGE_KEYS.practiceBest), original, '已有章节、难度及日期逐字保留');
        assertEqual(writes.length, 0, '即使保存后值相同也不能写盘');
        assertPerfectSettlement(game, settledScore);
        assertEqual(game.el.overlayTitle.textContent, partial ? '回放结束（部分）' : '回放结束');
        assert(game.el.overlayBody.textContent.startsWith(`得分：${settledScore}\n`));
      });
    });
  }
}

test('练习实打：同分 NMNB 与更高非 NMNB 仍按既有规则保存', () => {
  withMemoryStorage((writes) => {
    seedPracticeBest();
    writes.length = 0;
    finishPractice(practiceGame());

    const tied = loadPracticeBest()[1].normal;
    assertEqual(tied.score, 21000);
    assertEqual(tied.perfect, true, '实打同分可以补上 NMNB');
    assertEqual(tied.date, 1700000000000);
    assertEqual(writes.length, 1);

    const higher = practiceGame({ score: 40000, chapterBomb: true });
    finishPractice(higher);
    const best = loadPracticeBest();
    assertEqual(best[1].normal.score, 40000);
    assertEqual(best[1].normal.perfect, false, '更高分仍保存该次实际 NMNB 状态');
    assertEqual(best[1].hard.score, 777);
    assertEqual(best[2].normal.score, 333);
    assertEqual(writes.length, 2);
    assertEqual(higher.score, 40000);
    assertEqual(higher.chapterBanner.perfect, false);
    assertEqual(higher.el.bonus.textContent, '—');
    assertEqual(higher.el.overlayTitle.textContent, '练习结束');
  });
});
