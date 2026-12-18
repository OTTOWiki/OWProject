import { buildChapterList } from '../js/stages/index.js';
import { letterProgressFor } from '../js/chapterProgress.js';
import { updateGameHud } from '../js/hud.js';
import { startChapter } from '../js/chapterFlow.js';
import { combatGame, withMemoryStorage } from './combat-fixture.js';
import { test, assertEqual } from './assert.js';

test('进章静态 Letter 进度支持 EX 首末卡和普通练习章', () => {
  const chapters = buildChapterList();
  for (const [id, idx, total, remain] of [[192, 1, 11, 11], [202, 11, 11, 1], [1, 0, 0, 0]]) {
    const actual = letterProgressFor(chapters, chapters.findIndex((ch) => ch.id === id));
    assertEqual(JSON.stringify(actual), JSON.stringify({ idx, total, remain }));
  }
});

test('Letter 帧内只更新倒计时；不重读章节种类或调用 Game 私有入口', () => withMemoryStorage(() => {
  const game = combatGame();
  assertEqual(game.letterProgress.idx, 1);
  assertEqual(game.letterProgress.total, 1);
  assertEqual(game.letterProgress.remain, 1);
  const chapter = game.chapters[0];
  Object.defineProperty(chapter, 'kind', { configurable: true, get() { throw Error('不应重扫静态章节'); } });
  for (let frame = 0; frame < 60; frame++) {
    game.letterTimeLeft = 10 - frame / 60;
    updateGameHud(game);
  }
  assertEqual(game.el.letterRemain.textContent, 'LETTER 1/1 · 剩余 1');
  assertEqual(game.el.letterTimer.textContent, 'TIME 9.0');
  Object.defineProperty(chapter, 'kind', { configurable: true, value: 'boss' });
  startChapter(game);
  assertEqual(game.letterProgress.idx, 1, '重新进入章节仍计算正确进度');
}));
