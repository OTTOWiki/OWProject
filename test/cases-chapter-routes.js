/** CLI 章节流程：真实章节表与推进函数；不启动 rAF，不使用宿主存档。 */
import { BALANCE, PLAYER_DEFS, getDifficulty } from '../js/config.js';
import { Player } from '../js/entities.js';
import { buildChapterList } from '../js/stages/index.js';
import { getDialogues } from '../js/dialogue.js';
import {
  afterStage3, chooseRoute, startChapter, finishChapter, tickAdvance, advanceDialogue,
} from '../js/chapterFlow.js';
import { addScore, spawnItem, updateStageTransit } from '../js/gameCombat.js';
import { purgeDeadBullets, releaseBulletList } from '../js/bulletPool.js';
import { purgeDeadItems, releaseItemList } from '../js/itemPool.js';
import { purgeDeadParticles, releaseParticleList } from '../js/particlePool.js';
import { createRng, withSeededRng } from '../js/rng.js';
import { createMockGame } from './mockGame.js';
import { test, assert, assertEqual } from './assert.js';

function makeElement() {
  const classes = new Set();
  return {
    textContent: '', innerHTML: '',
    style: { setProperty(name, value) { this[name] = value; } },
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); },
      toggle(name, on = !classes.has(name)) {
        if (on) classes.add(name);
        else classes.delete(name);
        return on;
      },
    },
  };
}

function makeRouteGame({ playerId = 'yinquan', difficulty = 'normal', mode = 'story' }) {
  const diff = getDifficulty(difficulty);
  const game = createMockGame({
    bulletSpeedMul: diff.bulletSpeed,
    fireIntervalMul: diff.fireInterval,
    bulletCountMul: diff.bulletCount,
    spawnMul: diff.spawnMul,
  });
  const chapters = buildChapterList();
  const axis = { x: 0, y: 0 };
  Object.assign(game, {
    chapters,
    chapterIndex: chapters.findIndex((ch) => ch.onClear === 'routeCheck'),
    chapterIndexById: new Map(chapters.map((ch, i) => [ch.id, i])),
    _chapterIndexByStageMid: new Map(),
    _chapterIndexByStageAny: new Map(),
    player: new Player(PLAYER_DEFS[playerId]),
    playerId, mode, diff, difficultyId: diff.id, diffScoreMul: diff.scoreMul,
    dialogues: getDialogues(playerId),
    input: { slowHeld: () => false, moveAxis: () => axis },
    running: true, replaying: false, routeChoice: null, lastStageKey: null,
    totalTendency: 0, chapterTendency: 0,
    score: 0, chapterScore: 0, baseScore: 0, hiscore: 0, extendCount: 0,
    combo: 0, comboTimer: 0, _hitStop: 0,
    stats: { graze: 0, kills: 0, bombs: 0, deathbombs: 0, misses: 0, nmnb: 0, items: 0, maxCombo: 0, time: 0 },
    audio: { playTrack() {}, stopMusic() {}, sfx() {} },
    playBg: { setMode() {} },
    el: Object.fromEntries([
      'stageLabel', 'letterBanner', 'letterName', 'bonus', 'difficulty',
      'dialogueBox', 'dialogueName', 'dialogueText',
    ].map((name) => [name, makeElement()])),
    addScore(n) { addScore(this, n); },
    spawnItem(x, y, kind) { spawnItem(this, x, y, kind); },
    _purgeDeadBullets() {
      purgeDeadBullets(this.playerBullets);
      purgeDeadBullets(this.enemyBullets);
    },
    _purgeDeadItems() { purgeDeadItems(this.items); },
    _purgeDeadParticles() { purgeDeadParticles(this.particles); },
  });
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    const key = String(ch.stageKey);
    if (!game._chapterIndexByStageAny.has(key)) game._chapterIndexByStageAny.set(key, i);
    if (ch.kind === 'mid' && !game._chapterIndexByStageMid.has(key)) {
      game._chapterIndexByStageMid.set(key, i);
    }
  }
  return game;
}

function withRouteGame(options, run) {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map();
  let game;
  try {
    Object.defineProperty(globalThis, 'document', {
      configurable: true, writable: true, value: { getElementById: () => null },
    });
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true, writable: true,
      value: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key),
      },
    });
    return withSeededRng(() => {
      game = makeRouteGame(options);
      return run(game);
    }, createRng(17));
  } finally {
    if (game) {
      releaseBulletList(game.playerBullets);
      releaseBulletList(game.enemyBullets);
      releaseItemList(game.items);
      releaseParticleList(game.particles);
    }
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else delete globalThis.document;
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;
  }
}

function finishDialogue(game) {
  if (game.state !== 'dialogue') return;
  const remaining = game.dialogueQueue.length - game.dialogueIdx;
  for (let i = 0; i < remaining; i++) advanceDialogue(game);
}

/** 只推进实际转场与对话，不模拟整场战斗或直接调用推进回调。 */
function completePresentation(game) {
  finishDialogue(game);
  if (game.state === 'stageTransit') updateStageTransit(game, game.stageTransit.duration);
  finishDialogue(game);
  assertEqual(game.state, 'playing', '转场/对话后应进入实际章节');
  assertEqual(game._chapterScriptError, null, '真实章节 build 不得失败');
}

function clearChapter(game) {
  finishChapter(game, true);
  tickAdvance(game, 1);
}

for (const [tendency, route, firstId] of [
  [-BALANCE.tendencyThreshold - 1, 'A', 25],
  [-BALANCE.tendencyThreshold, 'A', 25],
  [BALANCE.tendencyThreshold, 'B', 77],
  [BALANCE.tendencyThreshold + 1, 'B', 77],
]) {
  test(`afterStage3：倾向 ${tendency} 直接进入 ${route} 线道中`, () => {
    withRouteGame({}, (game) => {
      game.totalTendency = tendency;
      afterStage3(game);
      assertEqual(game.routeChoice, route);
      assertEqual(game.chapters[game.chapterIndex].id, firstId);
      assertEqual(game.state, 'stageTransit', '分线后仍经过真实换面转场');
      completePresentation(game);
      assertEqual(game.chapters[game.chapterIndex].kind, 'mid');
      assertEqual(typeof game.waveFn, 'function', '落点必须建立真实道中波次');
    });
  });
}

for (const tendency of [-BALANCE.tendencyThreshold + 1, 0, BALANCE.tendencyThreshold - 1]) {
  test(`afterStage3：阈值内倾向 ${tendency} 进入巡查而不提前选线`, () => {
    withRouteGame({}, (game) => {
      game.totalTendency = tendency;
      afterStage3(game);
      completePresentation(game);
      assertEqual(game.routeChoice, null);
      assertEqual(game.chapters[game.chapterIndex].id, 23);
      assertEqual(game.bossRef?.kind, 'patrol', '巡查必须建立真实 Boss');
    });
  });
}

for (const [route, firstId, nextId] of [['A', 25, 26], ['B', 77, 78]]) {
  test(`巡查两章结算后手选 ${route}：进入正确路线并继续下一章`, () => {
    withRouteGame({}, (game) => {
      afterStage3(game);
      completePresentation(game);
      clearChapter(game);
      completePresentation(game);
      assertEqual(game.chapters[game.chapterIndex].id, 24);
      assertEqual(game.routeChoice, null, '巡查首章不能提前决定路线');
      clearChapter(game);
      assertEqual(game.state, 'dialogue', '巡查胜利对话先于选线');
      finishDialogue(game);
      assertEqual(game.state, 'routeSelect');
      assertEqual(game.routeChoice, null);
      chooseRoute(game, route);
      completePresentation(game);
      assertEqual(game.chapters[game.chapterIndex].id, firstId);
      assertEqual(game.routeChoice, route);
      assert(game.el.dialogueBox.classList.contains('hidden'), '选线后关闭对话框');
      clearChapter(game);
      completePresentation(game);
      assertEqual(game.chapters[game.chapterIndex].id, nextId, '选线后仍走真实章节推进');
      assertEqual(game.chapters[game.chapterIndex].stageKey, `${route}4`);
    });
  });
}

for (const [route, stage, nextStage, nextId] of [
  ['A', 'A4', 'A5', 40],
  ['B', 'B4', 'B5', 92],
  ['B', 'B5', 'B6', 109],
]) {
  test(`${stage} 末章结算与胜利对话推进到 ${nextStage}`, () => {
    withRouteGame({}, (game) => {
      game.totalTendency = route === 'A' ? -BALANCE.tendencyThreshold : BALANCE.tendencyThreshold;
      afterStage3(game);
      game.chapterIndex = game.chapters.findLastIndex((ch) => ch.stageKey === stage);
      startChapter(game);
      completePresentation(game);
      clearChapter(game);
      completePresentation(game);
      assertEqual(game.chapters[game.chapterIndex].id, nextId);
      assertEqual(game.chapters[game.chapterIndex].stageKey, nextStage);
      assertEqual(game.routeChoice, route);
    });
  });
}

for (const [playerId, opponent] of [['yinquan', '誓约沙玛'], ['shama', '饮泉思源']]) {
  test(`A5：${playerId} 推进八张 Letter 时始终面对 ${opponent}，末卡进入 A6`, () => {
    withRouteGame({ playerId }, (game) => {
      game.totalTendency = -BALANCE.tendencyThreshold;
      afterStage3(game);
      game.chapterIndex = game.chapterIndexById.get(48);
      startChapter(game);
      completePresentation(game);
      clearChapter(game);
      for (const chapterId of [49, 50, 51, 52, 53, 54, 55, 56]) {
        completePresentation(game);
        assertEqual(game.chapters[game.chapterIndex].id, chapterId);
        assertEqual(game.bossRef?.kind, 'rival');
        assertEqual(game.bossRef?.label, opponent, `第 ${chapterId} 章应由另一自机担任对手`);
        clearChapter(game);
      }
      completePresentation(game);
      assertEqual(game.chapters[game.chapterIndex].id, 57);
      assertEqual(game.chapters[game.chapterIndex].stageKey, 'A6');
    });
  });
}

for (const [route, stage, finalId, title, mode, difficulty] of [
  ['A', 'A6', 76, '结局A · 不倒闭的真理', 'story', 'normal'],
  ['B', 'B6', 128, '结局B · 散去的幻影', 'story', 'normal'],
  ['EX', 'EX', 202, 'Extra 结局 · 清出键政', 'extra', 'extra'],
]) {
  test(`${stage}：倒数第二章推进末卡后进入对应结局，不串入另一线或 EX`, () => {
    withRouteGame({ mode, difficulty }, (game) => {
      if (route !== 'EX') {
        game.totalTendency = route === 'A' ? -BALANCE.tendencyThreshold : BALANCE.tendencyThreshold;
        afterStage3(game);
      }
      const lastIndex = game.chapters.findLastIndex((ch) => ch.stageKey === stage);
      game.chapterIndex = lastIndex - 1;
      startChapter(game);
      completePresentation(game);
      clearChapter(game);
      completePresentation(game);
      assertEqual(game.chapters[game.chapterIndex].id, finalId, '必须经真实推进到末卡');
      if (route === 'EX') assert(game.el.difficulty.textContent.startsWith('EXTRA '), 'EX 使用专属难度 HUD');
      clearChapter(game);
      assertEqual(game.endingCinematic, true);
      assertEqual(game.state, 'dialogue');
      assertEqual(game.el.dialogueText.innerHTML, title, '由真实末卡元数据选择结局');
      assertEqual(game.chapters[game.chapterIndex].id, finalId, '结局不能落入另一线或后续 EX');
      assertEqual(game._rankingResult.entry.route, route);
      assertEqual(game._rankingResult.entry.difficultyId, difficulty);
      assertEqual(game._rankingResult.entry.cleared, true);
    });
  });
}

test('镜头阶段跟随实际进章，练习直达后半段和 EX 中 Boss 也生效', () => withRouteGame({ mode: 'practice' }, (game) => {
  const phases = [];
  game.playBg.setMode = (mode, opts) => phases.push([mode, opts.phase]);
  for (const [id, phase] of [[19, 'pursuit'], [15, 'mid'], [18, 'midboss'], [20, 'approach'],
    [21, 'boss'], [23, 'boss'], [190, 'mid'], [191, 'midboss'], [192, 'boss']]) {
    game.chapterIndex = game.chapterIndexById.get(id);
    startChapter(game);
    const [mode, actual] = phases.at(-1);
    assertEqual(mode, game.chapters[game.chapterIndex].bg);
    assertEqual(actual, phase, '章节 ' + id);
  }
}));
