import { buildChapterList, stageIntroFor, stageSelectEntries, practiceChapterGroups } from '../js/stages/index.js';
import { getDialogues } from '../js/dialogue.js';
import {
  bgModeFor, getAllBgModes, isKnownBgMode, resolveBgMode,
  BG_MODE_BY_STAGE, PLAYFIELD_BG_TEX,
} from '../js/bgModes.js';
import { getPlayfieldBgModes } from '../js/playfieldBg.js';
import {
  faceDefaults, midChapter, letterChapter, installMidWave,
} from '../js/stages/_shared.js';
import { MID_PATTERNS, buildExMid } from '../js/stages/ex_mid.js';
import { asStageContext } from '../js/stages/stageContext.js';
import { evaluateChapterEnd, chapterEndSnapFromGame } from '../js/chapterEnd.js';
import { DIFFICULTIES, LOGICAL_W, LOGICAL_H } from '../js/config.js';
import { createRng, withSeededRng } from '../js/rng.js';
import { startChapter } from '../js/chapterFlow.js';
import { test, assert, assertClose, assertEqual, assertThrows } from './assert.js';
import { ARCHETYPES, spawnArch } from '../js/stages/archetypes.js';
import { createMockGame } from './mockGame.js';
import {
  SHOWCASE_CHAPTER, buildShowcase, ensureShowcaseSamples, installBulletShowcase,
} from '../js/debugBullets.js';

const REQUIRED_STAGE_KEYS = ['1', '2', '3', 'patrol', 'A4', 'A5', 'A6', 'B4', 'B5', 'B6', 'EX'];

test('practiceChapterGroups：按关卡分组，不重不漏且组序与选关一致', () => {
  const groups = practiceChapterGroups();
  const flat = buildChapterList();
  const all = groups.flatMap((g) => g.chapters);
  assertEqual(all.length, flat.length, 'chapter count mismatch');
  assertEqual(
    all.map((c) => c.id).join(','),
    flat.map((c) => c.id).join(','),
    'group flatten order != chapter list order',
  );
  assertEqual(
    groups.map((g) => g.label).join(','),
    stageSelectEntries().map((e) => e.label).join(','),
    'group order != stage select order',
  );
  assertEqual(new Set(all.map((c) => c.id)).size, all.length, 'duplicate chapter id');
});

test('章节表：id 唯一且故事节点用 onClear 元数据', () => {
  const list = buildChapterList();
  assert(list.length > 30, `too few chapters: ${list.length}`);

  const ids = list.map((c) => c.id);
  assertEqual(new Set(ids).size, ids.length, 'duplicate chapter id');
  assert(ids.includes(1), 'missing chapter 1');

  const routeChecks = list.filter((c) => c.onClear === 'routeCheck');
  const routeSelects = list.filter((c) => c.onClear === 'routeSelect');
  assertEqual(routeChecks.length, 1, 'exactly one routeCheck chapter');
  assertEqual(routeSelects.length, 1, 'exactly one routeSelect chapter');
  assertEqual(String(routeChecks[0].stageKey), '3', 'routeCheck on stage 3');
  assertEqual(String(routeSelects[0].stageKey), 'patrol', 'routeSelect on patrol');

  const patrolFirst = list.find((c) => String(c.stageKey) === 'patrol');
  assert(patrolFirst, 'patrol stage exists');

  for (const c of list) {
    assert(typeof c.build === 'function', `chapter ${c.id} missing build`);
    assert(c.name && c.kind, `chapter ${c.id} incomplete`);
    assert(['mid', 'midboss', 'boss'].includes(c.kind), `bad kind ${c.kind}`);
  }
});

test('章节 stageKey 覆盖主线与 A/B/EX', () => {
  const keys = new Set(buildChapterList().map((c) => String(c.stageKey)));
  for (const k of REQUIRED_STAGE_KEYS) {
    assert(keys.has(k), `missing stageKey ${k}`);
  }
});

test('stageSelectEntries 与 stageIntroFor 可用', () => {
  const entries = stageSelectEntries();
  assert(entries.length >= 10, `stage select entries ${entries.length}`);
  for (const e of entries) {
    assert(e.id && e.label && e.startChapter != null, `bad entry ${JSON.stringify(e)}`);
  }
  assert(stageIntroFor('1')?.label);
  assert(stageIntroFor('A4')?.label);
  assertEqual(stageIntroFor('nope'), null);
});

test('stageSelect startChapter 对齐各 stageKey 首章', () => {
  const list = buildChapterList();
  const firstByKey = new Map();
  for (const c of list) {
    const sk = String(c.stageKey);
    if (!firstByKey.has(sk)) firstByKey.set(sk, c.id);
  }
  for (const e of stageSelectEntries()) {
    const expected = firstByKey.get(String(e.id));
    assert(expected != null, `stageSelect id ${e.id} 无对应章节`);
    assertEqual(e.startChapter, expected, `startChapter for ${e.id}`);
  }
  const ex = stageSelectEntries().find((e) => e.id === 'EX');
  assert(ex, 'EX stage select entry');
  assertEqual(ex.startChapter, firstByKey.get('EX'), 'EX start is first EX chapter');
});

test('章节 dialogue / winDialogue / loseDialogue 键均存在于 getDialogues', () => {
  const dialogues = getDialogues('yinquan');
  for (const c of buildChapterList()) {
    for (const field of ['dialogue', 'winDialogue', 'loseDialogue']) {
      const key = c[field];
      if (!key) continue;
      assert(
        Array.isArray(dialogues[key]) && dialogues[key].length > 0,
        `chapter ${c.id} ${field}='${key}' missing or empty`,
      );
    }
  }
});

test('有 letter 的章节必须 letterTime > 0', () => {
  for (const c of buildChapterList()) {
    if (!c.letter) continue;
    assert(
      typeof c.letterTime === 'number' && c.letterTime > 0,
      `chapter ${c.id} has letter but letterTime=${c.letterTime}`,
    );
  }
});

test('bgModes 登记：stageKey 齐全、EX 用 ex_*、未知 mode 严格报错', () => {
  for (const k of REQUIRED_STAGE_KEYS) {
    assert(BG_MODE_BY_STAGE[k] || BG_MODE_BY_STAGE[Number(k)], `missing BG_MODE_BY_STAGE ${k}`);
  }
  assertEqual(bgModeFor('EX', false), 'ex_mid');
  assertEqual(bgModeFor('EX', true), 'ex_boss');
  assertEqual(bgModeFor(1, false), 's1_mid');
  assertEqual(bgModeFor(1, true), 's1_boss');
  assert(isKnownBgMode('ex_mid'));
  assert(!isKnownBgMode('not_a_mode'));
  assertEqual(resolveBgMode('ex_boss'), 'ex_boss');
  assertThrows(() => resolveBgMode('nope'), '未知 mode 不得静默回落');
  assertThrows(() => resolveBgMode(null), '空 mode 不得静默回落');
  // 每个 stageKey 的 mid/boss 都在贴图表内
  for (const [key, pair] of Object.entries(BG_MODE_BY_STAGE)) {
    for (const m of pair) {
      assert(isKnownBgMode(m), `BG_MODE_BY_STAGE[${key}] → ${m} not in PLAYFIELD_BG_TEX`);
    }
  }
  assert(Object.keys(PLAYFIELD_BG_TEX).length >= 20);
});

test('章节 bg 或 bgModeFor 结果在统一 BG mode 表内', () => {
  const modes = new Set(getAllBgModes());
  const playfield = new Set(getPlayfieldBgModes());
  assertEqual(modes.size, playfield.size, 'playfield modes must match bgModes.getAllBgModes');
  for (const m of modes) assert(playfield.has(m), `playfield missing ${m}`);
  assert(modes.size > 10, 'bg modes table empty');
  for (const c of buildChapterList()) {
    const isBoss = c.kind === 'boss';
    const mode = c.bg || bgModeFor(c.stageKey, isBoss);
    assert(modes.has(mode), `chapter ${c.id} bg mode '${mode}' not in PLAYFIELD_BG_TEX`);
  }
});

test('故事图：routeCheck 后存在 A4/B4/patrol；patrol 后有 A/B 可选章', () => {
  const list = buildChapterList();
  const keys = new Set(list.map((c) => String(c.stageKey)));
  assert(keys.has('A4') && keys.has('B4') && keys.has('patrol'));
  const rc = list.find((c) => c.onClear === 'routeCheck');
  const rs = list.find((c) => c.onClear === 'routeSelect');
  const iRc = list.indexOf(rc);
  const iRs = list.indexOf(rs);
  assert(iRc >= 0 && iRs > iRc, 'routeSelect should appear after routeCheck in chapter list');
});

test('faceDefaults / midChapter / letterChapter 元数据工厂', () => {
  const face = faceDefaults(1);
  assertEqual(face.musicMid, 's1_mid');
  assertEqual(face.musicBoss, 's1_boss');
  assertEqual(face.bgMid, 's1_mid');
  const mid = midChapter(face, {
    id: 1, name: 't', kind: 'mid', duration: 22, unstable: true, build: () => {},
  });
  assertEqual(mid.stageKey, 1);
  assertEqual(mid.music, 's1_mid');
  assertEqual(mid.kind, 'mid');
  assert(mid.unstable === true);
  assertEqual(mid.duration, 22);
  const letter = letterChapter(face, {
    id: 5, name: 'boss', letter: 'L', letterTime: 40, build: () => {}, dialogue: 's1_boss',
  });
  assertEqual(letter.kind, 'boss');
  assertEqual(letter.music, 's1_boss');
  assertEqual(letter.letterTime, 40);
  assertEqual(letter.dialogue, 's1_boss');
});

test('installMidWave：continuous 先于 spawn 门控', () => {
  const g = {};
  const order = [];
  installMidWave(g, {
    interval: 1,
    maxWaves: 2,
    continuous: () => { order.push('c'); },
    onWave: () => { order.push('w'); },
  });
  g.waveFn(0.5);
  assertEqual(order.join(''), 'c'); // 未到 interval，只有 continuous
  g.waveFn(0.6);
  assertEqual(order.join(''), 'ccw'); // continuous + wave
});

test('installMidWave：纯辅压始终不报告刷怪耗尽', () => {
  const g = {};
  let ticks = 0;
  installMidWave(g, {
    continuous: () => { ticks += 1; },
  });
  assertEqual(g.waveFn(1), false);
  assertEqual(g.waveFn(1), false);
  assertEqual(ticks, 2);
});

test('第1–3面章节表经工厂后字段完整（T14）', () => {
  const faces = [
    { key: '1', n: 6, firstId: 1, musicMid: 's1_mid', firstBossIdx: 4, letterTime: 40, lastId: 6 },
    { key: '2', n: 8, firstId: 7, musicMid: 's2_mid', firstBossIdx: 5, letterTime: 42, lastId: 14 },
    { key: '3', n: 8, firstId: 15, musicMid: 's3_mid', firstBossIdx: 6, letterTime: 45, lastId: 22 },
  ];
  for (const f of faces) {
    const list = buildChapterList().filter((c) => String(c.stageKey) === f.key);
    assertEqual(list.length, f.n, `stage ${f.key} count`);
    assertEqual(list[0].id, f.firstId);
    assertEqual(list[0].music, f.musicMid);
    assertEqual(list[f.firstBossIdx].kind, 'boss');
    assertEqual(list[f.firstBossIdx].letterTime, f.letterTime);
    assertEqual(list[list.length - 1].id, f.lastId);
    for (const c of list) {
      assert(typeof c.build === 'function', `s${f.key} #${c.id} build`);
    }
  }
  const s3last = buildChapterList().find((c) => c.id === 22);
  assertEqual(s3last?.onClear, 'routeCheck');
});

test('EX mid：MID_PATTERNS 均可调用（E03d1）', () => {
  for (let i = 0; i < MID_PATTERNS.length; i++) {
    assert(typeof MID_PATTERNS[i] === 'function', `pattern ${i}`);
  }
  assert(typeof buildExMid === 'function');
});

test('asStageContext：窄 API 转发 spawn / wave / boss（E07）', () => {
  const spawned = [];
  const game = {
    player: { x: 1, y: 2 },
    bulletCountMul: 1,
    spawnEnemy(e) { spawned.push(['e', e]); return e; },
    spawnBullet(b) { spawned.push(['b', b]); return b; },
  };
  const ctx = asStageContext(game);
  assertEqual(ctx.player, game.player);
  assertEqual(ctx.bulletCountMul, 1);
  assertEqual(ctx.raw, game);
  ctx.spawnEnemy({ id: 'm' });
  ctx.spawnBullet({ id: 'b' });
  assertEqual(spawned.length, 2);
  let waved = 0;
  ctx.installWave({
    interval: 1,
    maxWaves: 2,
    onWave: (c, wave) => {
      assert(c.spawnEnemy === ctx.spawnEnemy || typeof c.spawnEnemy === 'function');
      assertEqual(c.player, game.player);
      waved = wave;
    },
  });
  assert(typeof game.waveFn === 'function');
  game.waveFn(1.1);
  assertEqual(waved, 1);
  // setBoss 走 pushBossRef → 需要 spawnEnemy 接受 Enemy 形；mock 只验 script 包装
  ctx.setBoss({ x: 10, y: 20, hp: 100, label: 't' }, (en, d, c) => {
    assertEqual(c.player, game.player);
  }, 'elite');
  assert(spawned.some((x) => x[0] === 'e'));
  assertEqual(game.bossRef != null || spawned.length >= 3, true);
});

test('evaluateChapterEnd：Letter 超时失败 / 击破成功 / 道中耗尽（E05）', () => {
  assertEqual(evaluateChapterEnd({ chapterDone: true }), null);

  const letterFail = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 40,
    letterTimeLeft: 0,
    hasBossRef: true,
    bossRefDead: false,
  });
  assertEqual(letterFail?.success, false);
  assertEqual(letterFail?.reason, 'letterTimeout');
  assertEqual(letterFail?.killBoss, true);

  const letterLive = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 40,
    letterTimeLeft: 1.5,
    hasBossRef: true,
    bossRefDead: false,
  });
  assertEqual(letterLive, null);

  const bossWin = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 40,
    letterTimeLeft: 10,
    hasBossRef: true,
    bossRefDead: true,
  });
  assertEqual(bossWin?.success, true);
  assertEqual(bossWin?.reason, 'bossDefeated');

  // 同帧边界：boss 已被本帧碰撞击破，letterTimeLeft 恰好减到 0 → 必须按击破成功
  const bossDeadOnTimeout = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 40,
    letterTimeLeft: 0,
    hasBossRef: true,
    bossRefDead: true,
  });
  assertEqual(bossDeadOnTimeout?.success, true, '击破帧不得判 letterTimeout');
  assertEqual(bossDeadOnTimeout?.reason, 'bossDefeated');

  // 脚本异常章：奖励作废，且不得按 wavesClear 假成功
  const scriptErr = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 0,
    chapterTime: 0.5,
    hasBossRef: false,
    kind: 'mid',
    wavesExhausted: true,
    livingEnemies: false,
    scriptError: true,
  });
  assertEqual(scriptErr?.success, false, 'scriptError 不得判成功');
  assertEqual(scriptErr?.reason, 'scriptError');
  const scriptErrBoss = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 40,
    letterTimeLeft: 10,
    hasBossRef: true,
    bossRefDead: true,
    scriptError: true,
  });
  assertEqual(scriptErrBoss?.reason, 'scriptError', '异常章即使 boss 已死也作废奖励');

  const durFail = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 0,
    duration: 30,
    chapterTime: 30,
    hasBossRef: true,
    bossRefDead: false,
  });
  assertEqual(durFail?.success, false);
  assertEqual(durFail?.reason, 'durationBossFail');
  assertEqual(durFail?.killBoss, true);

  const durOk = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 0,
    duration: 24,
    chapterTime: 24,
    hasBossRef: false,
    kind: 'mid',
  });
  assertEqual(durOk?.success, true);
  assertEqual(durOk?.reason, 'durationOk');

  const waves = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 0,
    duration: undefined,
    chapterTime: 1,
    hasBossRef: false,
    kind: 'mid',
    wavesExhausted: true,
    livingEnemies: false,
  });
  assertEqual(waves?.success, true);
  assertEqual(waves?.reason, 'wavesClear');

  const wavesEarly = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 0,
    chapterTime: 0.2,
    hasBossRef: false,
    kind: 'mid',
    wavesExhausted: true,
    livingEnemies: false,
  });
  assertEqual(wavesEarly, null);

  const midBetweenWaves = evaluateChapterEnd({
    chapterDone: false,
    letterTimeMax: 0,
    chapterTime: 5,
    hasBossRef: false,
    kind: 'mid',
    wavesExhausted: false,
    livingEnemies: false,
  });
  assertEqual(midBetweenWaves, null);
});

test('第 15 章（kind:mid）：elite 不挂 bossRef，到时按 durationOk 成功（#28）', () => {
  const ch = buildChapterList().find((c) => c.id === 15);
  assert(ch, 'chapter 15 exists');
  assertEqual(ch.kind, 'mid');
  const g = createMockGame();
  ch.build(g);
  assertEqual(g.bossRef, null, '不挂 bossRef：否则超时=失败、击杀=提前结束');
  assert(g.enemies.some((e) => e.type === 'elite'), '保留 elite 精英敌机');
  g.chapterTime = ch.duration;
  const end = evaluateChapterEnd(chapterEndSnapFromGame(g, ch));
  assertEqual(end?.success, true);
  assertEqual(end?.reason, 'durationOk');
});

test('B5 #97：补位机朝场内、ring 实发 8 发、主敌不上飘（#30/#31/#32）', () => {
  const ch = buildChapterList().find((c) => c.id === 97);
  assert(ch, 'chapter 97 exists');
  const g = createMockGame();
  ch.build(g);
  // 推完 16 波（interval 0.85s）
  g.tickWaves(Math.ceil((16 * 0.85 + 0.1) * 60));
  const mains = g.enemies.filter((e) => e.hp === 30);
  const fillers = g.enemies.filter((e) => e.hp === 12);
  assert(mains.length > 0, '主敌已刷出');
  assert(fillers.length > 0, '补位机已刷出');
  for (const e of mains) assert(e.vy >= 0, `主敌 vy 不得朝上（实际 ${e.vy}）`);
  for (const f of fillers) {
    assert(f.x > LOGICAL_W / 2 ? f.vx < 0 : f.vx > 0, `补位机初速须朝场内（x=${f.x}, vx=${f.vx}）`);
  }
  // ring 攻击：timer 首次调用即触发，推 2 帧应发出 8 发 dot
  const shooter = mains[0];
  const before = g.enemyBullets.length;
  for (let i = 0; i < 2; i += 1) shooter.script(shooter, 1 / 60, g);
  const dots = g.enemyBullets.slice(before).filter((b) => b.type === 'dot');
  assertEqual(dots.length, 8, 'ring 应发 8 发 dot（对象当发数 → NaN → 0 发）');
});

/** 供「章节脚本异常」用例使用的最小 startChapter 环境（无 DOM / Audio） */
function makeStartChapterGame(ch) {
  const mkChild = () => ({
    className: '', textContent: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    remove() {}, setAttribute() {}, style: { setProperty() {} },
  });
  const makeEl = () => {
    const kids = Array.from({ length: 8 }, mkChild);
    return {
      textContent: '', className: '', hidden: false, title: '',
      style: { setProperty() {}, removeProperty() {} },
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      children: kids, lastElementChild: kids[kids.length - 1] || null,
      appendChild() {}, removeChild() {}, setAttribute() {}, getAttribute() { return null; },
      querySelector() { return makeEl(); }, querySelectorAll() { return []; },
      addEventListener() {}, removeEventListener() {}, focus() {}, blur() {},
      offsetParent: null, dataset: {}, inert: false,
    };
  };
  const g = createMockGame();
  Object.assign(g, {
    chapters: [ch], chapterIndex: 0, replaying: false, mode: 'story', dialogues: {},
    lastStageKey: '1', furthestChapterId: 0, chapterBanner: null,
    _queuedStartTitle: null, _pendingChapterBegin: null, stageTransit: null,
    practiceUnstable: true, letterLog: [], _nomissBgmPos: null,
    totalTendency: 0, chapterTendency: 0, _chapterScriptError: null,
    spawnMul: 1, fireIntervalMul: 1, _lastBgMode: null,
    audio: { playTrack() {}, sfx() {}, stopMusic() {}, seekMusic() {}, currentId: null, musicPosition() { return 0; } },
    playBg: { setMode() {} },
  });
  g.el = new Proxy({}, { get(obj, prop) { if (!(prop in obj)) obj[prop] = makeEl(); return obj[prop]; } });
  g._letterProgressInStage = () => ({ idx: 0, total: 0, remain: 0 });
  return g;
}

test('章节脚本异常：build 抛错不按 wavesClear 假成功，改为失败推进且不作废其它章节', () => {
  const ch = {
    id: 1, stage: 1, stageKey: '1', kind: 'mid', name: '脚本异常章',
    music: null, bg: null,
    build() { throw new Error('模拟章节 build 编程错误'); },
  };
  const g = makeStartChapterGame(ch);
  const errSpy = console.error;
  console.error = () => {};
  try {
    startChapter(g);
  } finally {
    console.error = errSpy;
  }
  assert(g._chapterScriptError, 'build 抛错应记录 _chapterScriptError');
  assertEqual(g.wavesExhausted, true);
  const snap = chapterEndSnapFromGame(g, ch);
  assertEqual(snap.scriptError, true);
  const end = evaluateChapterEnd(snap);
  assertEqual(end?.success, false, '异常章不得按 wavesClear 成功');
  assertEqual(end?.reason, 'scriptError');

  // 下一章重置标记（不把异常带到正常章节）
  g.chapters = [ch, { id: 2, stage: 1, stageKey: '1', kind: 'mid', name: '正常章', music: null, bg: null, build() {} }];
  g.chapterIndex = 1;
  startChapter(g);
  assertEqual(g._chapterScriptError, null, '新章应重置脚本异常标记');
});

test('startChapter：末波后完整间隔才耗尽；刷怪和开火时钟独立，重开从零计时', () => {
  const ch = { ...buildChapterList().find((c) => c.id === 1), unstable: false, duration: 30 };
  const g = makeStartChapterGame(ch);
  g.spawnMul = 2;
  g.diff = { fireInterval: 0.5 };
  startChapter(g);
  assertEqual(g.waveFn(0.9), false);
  assertEqual(g.enemies.length, 0);
  assertEqual(g.waveFn(0.9), false);
  const enemy = g.enemies[0];
  enemy.script(enemy, 0.01, g);
  enemy.script(enemy, 0.41, g);
  assertEqual(g.enemyBullets.length, 1);
  enemy.script(enemy, 0.02, g);
  assertEqual(g.enemyBullets.length, 2);
  for (let i = 1; i < 12; i++) assertEqual(g.waveFn(1.8), false);
  assertEqual(g.enemies.length, 12);
  for (const e of g.enemies) e.dead = true;
  g.chapterTime = 13 * 1.8;
  assertEqual(g.waveFn(0.9), false);
  assertEqual(evaluateChapterEnd(chapterEndSnapFromGame(g, ch)), null);
  assertEqual(g.waveFn(0.9), true);
  assertEqual(evaluateChapterEnd(chapterEndSnapFromGame(g, ch))?.reason, 'wavesClear');
  startChapter(g);
  assertEqual(g.wavesExhausted, false);
  assertEqual(g.waveFn(0.9), false);
  assertEqual(g.enemies.length, 0);
});

test('进章按难度叠加章节倍率，重开不累乘，换章恢复难度值', () => {
  const chapters = buildChapterList();
  for (const id of [129, 130, 131]) {
    const tuned = chapters.find((c) => c.id === id);
    const { bulletMul: _count, fireRateMul: _rate, bulletSpeedMul: _speed, timeMul: _time, ...base } = tuned;
    const g = makeStartChapterGame(tuned);
    g.lastStageKey = 'EX';
    g.diff = DIFFICULTIES.hard;
    g.spawnMul = g.diff.spawnMul;
    function run(ch) {
      g.chapters[0] = ch;
      startChapter(g);
      for (let i = 0; i < 100 && !g.wavesExhausted; i++) g.waveFn(1);
      assert(g.wavesExhausted);
      const enemy = g.enemies[0];
      enemy.script(enemy, 1 / 60, g);
      return {
        enemies: g.enemies.length, interval: enemy.timers.s, count: g.enemyBullets.length,
        speed: g.enemyBullets[0].speed, duration: chapterEndSnapFromGame(g, ch).duration,
      };
    }
    const normal = run(base);
    const scaled = run(tuned);
    assert(scaled.count > normal.count);
    assertEqual(g.bulletCountMul, g.diff.bulletCount * tuned.bulletMul);
    if (id !== 131) {
      assertClose(scaled.speed, normal.speed * tuned.bulletSpeedMul);
      assertClose(scaled.interval, normal.interval / tuned.fireRateMul);
      assertEqual(scaled.enemies, Math.round(normal.enemies * tuned.timeMul));
      assertClose(scaled.duration, normal.duration * tuned.timeMul);
    }
    assertEqual(JSON.stringify(run(tuned)), JSON.stringify(scaled));
    assertEqual(JSON.stringify(run(base)), JSON.stringify(normal));
    assertEqual(g.fireIntervalMul, g.diff.fireInterval);
    assertEqual(g.bulletSpeedMul, g.diff.bulletSpeed);
    assertEqual(g.bulletCountMul, g.diff.bulletCount);
    assertEqual(g.chapterTimeMul, 1);
  }
});

test('Letter 进章按章时倍率取整，重开时限完整恢复', () => {
  const letter = buildChapterList().find((c) => c.letterTime > 0);
  const ch = { ...letter, timeMul: 1.37 };
  const g = makeStartChapterGame(ch);
  g.replaying = true;
  startChapter(g);
  assertEqual(g.letterTimeMax, Math.round(ch.letterTime * ch.timeMul));
  g.letterTimeLeft = 0;
  startChapter(g);
  assertEqual(g.letterTimeLeft, g.letterTimeMax);
});

test('EX 环阵与竖落敌机结束入场后仍不可击破；环阵同屏驻留到时限', () => {
  for (const id of [132, 133]) {
    const ch = buildChapterList().find((c) => c.id === id);
    const g = makeStartChapterGame(ch);
    g.lastStageKey = 'EX';
    startChapter(g);
    g.tickWaves(120);
    assert(g.enemies.length > 0);
    const positions = g.enemies.map((e) => [e.x, e.y]);
    for (const e of g.enemies) {
      if (id === 132) assert(!e.isSpawning && e.y > 0 && e.y < LOGICAL_H / 2);
      for (let i = 0; i < 60; i++) e.update(1 / 60, g);
      assert(!e.isSpawning);
      e.hurt(e.maxHp * 2);
      assert(!e.dead && e.hp === e.maxHp);
    }
    if (id === 132) {
      const rows = new Set(g.enemies.map((e) => e.y));
      const cols = new Set(g.enemies.map((e) => e.x));
      assert(rows.size > 1 && cols.size > 1 && rows.size * cols.size === g.enemies.length);
      const angles = new Set(g.enemyBullets.map((b) => b.angle));
      assert(angles.size > g.enemyBullets.length / g.enemies.length, '各环不能同步起射');
      g.tickWaves(360);
      assert(g.wavesExhausted);
      assertEqual(JSON.stringify(g.enemies.map((e) => [e.x, e.y])), JSON.stringify(positions));
      assertEqual(evaluateChapterEnd(chapterEndSnapFromGame(g, ch)), null);
      g.chapterTime = ch.duration;
      assertEqual(evaluateChapterEnd(chapterEndSnapFromGame(g, ch))?.reason, 'durationOk');
    }
  }
});

test('EX 通道标签：相邻两波十字落不共用固定列或等距平移，纯辅压不提前耗尽', () => {
  const g = createMockGame();
  buildChapterList().find((ch) => ch.id === 134).build(g);
  withSeededRng(() => {
    assertEqual(g.waveFn(1), false);
    const n = g.enemyBullets.length;
    assert(n > 1);
    assertEqual(g.waveFn(1), false);
    const offsets = g.enemyBullets.slice(n).map((b, i) => b.x - g.enemyBullets[i].x);
    assertEqual(offsets.length, n);
    assert(offsets.some((x) => Math.abs(x - offsets[0]) > 1e-6));
  }, createRng(134));
});

test('archetypes：spawnArch 生成 mob、挂 script 并按 timer 开火', () => {
  const g = createMockGame();
  const e = spawnArch(g, 'aimGreen', { x: 120 });
  assertEqual(g.enemies.length, 1);
  assertEqual(e, g.enemies[0]);
  assertEqual(typeof e.script, 'function');
  for (let i = 0; i < 70; i += 1) e.script(e, 1 / 60, g);
  assert(g.bullets.length > 0, 'timer 到期后应生成子弹');
});

test('archetypes：未知原型立即抛错', () => {
  let threw = false;
  try {
    spawnArch(createMockGame(), 'nope', { x: 1 });
  } catch {
    threw = true;
  }
  assert(threw);
  assert(Object.keys(ARCHETYPES).length >= 2);
});

test('弹种调试台：章节登记 + 23 样本 + 被删后下一帧补建', () => {
  const g = {
    chapters: [],
    chapterIndexById: new Map(),
    chapterIndex: 0,
    enemyBullets: [],
    playerBullets: [],
    spawnBullet(b) {
      (b.from === 'player' ? this.playerBullets : this.enemyBullets).push(b);
      return b;
    },
  };
  assert(installBulletShowcase(g), '首次安装应返回 true');
  assertEqual(g.chapters.length, 1);
  assertEqual(g.chapterIndexById.get(SHOWCASE_CHAPTER.id), 0);
  assertEqual(installBulletShowcase(g), false, '重复安装应幂等');

  buildShowcase(g);
  const count = () => [...g.enemyBullets, ...g.playerBullets]
    .filter((b) => b._showcaseSample && !b.dead).length;
  assertEqual(count(), 23, '9 类弹共 23 个样本');

  // 模拟碰撞/清屏删掉一颗：下一帧 ensure 应清理并补建全部样本
  g.enemyBullets[0].dead = true;
  assert(ensureShowcaseSamples(g));
  assertEqual(count(), 23, '被删样本应补建');
  assertEqual(ensureShowcaseSamples(g), false, '样本齐全时不得重复补建');
});
