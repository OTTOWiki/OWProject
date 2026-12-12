import { test, assert, assertEqual } from './assert.js';
import { Bullet } from '../js/entities.js';
import { addScore } from '../js/gameCombat.js';
import { finishChapter, advanceCombat } from '../js/chapterFlow.js';
import { loadLetterRate } from '../js/storage.js';
import { combatGame, fireMutualHit, withMemoryStorage } from './combat-fixture.js';

test('Boss 互中：先等决死窗口，再 Miss 并结算非 Perfect', () => withMemoryStorage(() => {
  const game = combatGame();
  fireMutualHit(game);
  assert(game.player.arbitration > 0);
  assertEqual(game.chapterDone, false);
  assertEqual(game.stats.nmnb, 0);
  const chapterTime = game.chapterTime;
  const letterTimeLeft = game.letterTimeLeft;
  advanceCombat(game, 0.15);
  assertEqual(game.chapterDone, false);
  assertEqual(game.chapterTime, chapterTime, '审核期间冻结章钟');
  assertEqual(game.letterTimeLeft, letterTimeLeft, '审核期间冻结符卡时限');
  advanceCombat(game, 0.15);
  assertEqual(game.chapterDone, true);
  assertEqual(game.chapterBanner.perfect, false);
  assertEqual(game.player.lives, 1);
  assertEqual(game.stats.misses, 1);
  assertEqual(game.stats.nmnb, 0);
  assertEqual(loadLetterRate()[1]?.captures ?? 0, 0);
  advanceCombat(game, 0.1);
  assertEqual(game.stats.misses, 1, '审核结束后不能再次判 Miss');
}));

test('Boss 互中：决死 Bomb 救回但不算 Perfect', () => withMemoryStorage(() => {
  const game = combatGame();
  fireMutualHit(game);
  game._combatEdges.bomb = true;
  advanceCombat(game, 1 / 60);
  assertEqual(game.player.arbitration, 0);
  assertEqual(game.player.bombs, 1);
  assertEqual(game.stats.deathbombs, 1);
  assertEqual(game.chapterDone, true);
  assertEqual(game.chapterBanner.perfect, false);
  assertEqual(game.stats.nmnb, 0);
  assertEqual(loadLetterRate()[1]?.captures ?? 0, 0);
}));

test('Boss 互中：Nomiss 回滚并重开本章而非发奖', () => withMemoryStorage(() => {
  const game = combatGame('nomiss');
  const lives = game.player.lives;
  fireMutualHit(game);
  assertEqual(game.chapterDone, false);
  advanceCombat(game, 0.3);
  assertEqual(game.chapters[game.chapterIndex].id, 1);
  assertEqual(game.player.lives, lives);
  assertEqual(game.score, 0);
  assertEqual(game.chapterDone, false);
  assertEqual(game._pendingChapterEnd, null);
  assertEqual(game.stats.nmnb, 0);
  assertEqual(loadLetterRate()[1]?.captures ?? 0, 0);
}));

test('Nomiss：重开后旧帧 Bomb 边沿不扣新尝试资源', () => withMemoryStorage(() => {
  const game = combatGame('nomiss', { letter: false });
  const initialBombs = game.player.bombs;
  game.player.bombs = 0;
  game.spawnBullet(new Bullet({ x: game.player.x, y: game.player.y, vx: 0, vy: 0, from: 'enemy', type: 'dot' }));
  advanceCombat(game, 1 / 60);
  assert(game.player.arbitration > 0);
  game._combatEdges.bomb = true;
  advanceCombat(game, 0.3);
  assertEqual(game.player.bombs, initialBombs);
  assertEqual(game.chapterBomb, false);
  assertEqual(game._pendingChapterEnd, null);
}));

test('Boss 单方击破：最后一帧命中优先于超时，仍可 Perfect', () => withMemoryStorage(() => {
  const game = combatGame();
  game.letterTimeLeft = 1 / 60;
  game.spawnBullet(new Bullet({ x: 225, y: 120, vx: 0, vy: 0, damage: 10, from: 'player', type: 'dot' }));
  advanceCombat(game, 1 / 60);
  assertEqual(game.chapterDone, true);
  assertEqual(game.chapterBanner.perfect, true);
  assertEqual(game.stats.nmnb, 1);
}));

test('Perfect 章末基础分不带 Combo，但显示分保持原倍率', () => withMemoryStorage(() => {
  const game = combatGame('practice', { letter: false });
  game.combo = 100;
  game.score = 798900;
  game.hiscore = 798900;
  game.baseScore = 798900;
  game._chapterBaseScoreStart = game.baseScore;
  game.player.lives = 1;
  addScore(game, 1000);
  assertEqual(game.score, 800900);
  assertEqual(game.baseScore, 799900);
  finishChapter(game, true);
  assertEqual(game.score, 801000);
  assertEqual(game.baseScore, 799950);
  assertEqual(game.chapterBanner.perfect, true);
  assertEqual(game.extendCount, 0, 'Combo 奖励不应提前触发 Extend');
  assertEqual(game.player.lives, 1);
}));

test('Boss 互中：最后残机未决死则 Game Over，不补发章奖或推进', () => withMemoryStorage(() => {
  const game = combatGame();
  game.player.lives = 0;
  fireMutualHit(game);
  assertEqual(game.chapterDone, false);
  advanceCombat(game, 0.3);
  assertEqual(game.player.lives, -1);
  assertEqual(game.state, 'gameover');
  assertEqual(game.el.overlayTitle.textContent, 'Game Over');
  assertEqual(game.stats.nmnb, 0);
  assertEqual(game.stats.misses, 1);
  assertEqual(loadLetterRate()[1]?.captures ?? 0, 0);
  assertEqual(game._advanceWait, undefined, '不排入下一章');
}));
