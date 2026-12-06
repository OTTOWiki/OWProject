/**
 * 章节表 / 对话键 / 背景 mode 契约
 */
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
import { LOGICAL_W } from '../js/config.js';
import { startChapter } from '../js/chapterFlow.js';
import { test, assert, assertEqual } from './assert.js';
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

test('bgModes 登记：stageKey 齐全、EX 用 ex_*、resolve 回落', () => {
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
  assertEqual(resolveBgMode('nope'), 's1_mid');
  assertEqual(resolveBgMode(null), 's1_mid');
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
  const g = { waveTimer: 0, waveCount: 0, enemies: [] };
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

test('installMidWave：仅 continuous 不推进 waveCount（E03a）', () => {
  const g = { waveTimer: 0, waveCount: 0 };
  let ticks = 0;
  installMidWave(g, {
    continuous: () => { ticks += 1; },
  });
  g.waveFn(1);
  g.waveFn(1);
  assertEqual(ticks, 2);
  assertEqual(g.waveCount, 0); // 勿误触发 wrapWaveFn → wavesExhausted
});

test('installMidWave：chapterTimeMul 按比例放大波次上限', () => {
  const g = { waveTimer: 0, waveCount: 0, chapterTimeMul: 1.5 };
  let waves = 0;
  installMidWave(g, { interval: 0.1, maxWaves: 2, onWave: () => { waves += 1; } });
  for (let i = 0; i < 5; i += 1) g.waveFn(0.11);
  assertEqual(waves, 3); // round(2 * 1.5)
});

test('章节调参：EX #129/#130 弹量×30 发弹频率×2.5 敌弹速度×1.5 章时×1.5，#131 弹量×10，#132 发弹频率×1.5 敌弹速度×0.75', () => {
  const byId = new Map(buildChapterList().map((c) => [c.id, c]));
  for (const id of [129, 130]) {
    assertEqual(byId.get(id)?.bulletMul, 30, `#${id} bulletMul`);
    assertEqual(byId.get(id)?.fireRateMul, 2.5, `#${id} fireRateMul`);
    assertEqual(byId.get(id)?.bulletSpeedMul, 1.5, `#${id} bulletSpeedMul`);
    assertEqual(byId.get(id)?.timeMul, 1.5, `#${id} timeMul`);
  }
  assertEqual(byId.get(131)?.bulletMul, 10, '#131 bulletMul');
  assertEqual(byId.get(131)?.fireRateMul, undefined, '#131 未调发弹频率');
  assertEqual(byId.get(131)?.bulletSpeedMul, undefined, '#131 未调敌弹速度');
  assertEqual(byId.get(131)?.timeMul, undefined, '#131 未调章时');
  assertEqual(byId.get(132)?.fireRateMul, 1.5, '#132 fireRateMul');
  assertEqual(byId.get(132)?.bulletSpeedMul, 0.75, '#132 bulletSpeedMul');
  assertEqual(byId.get(132)?.duration, 24, '#132 时长×2（仅上限）');
});

test('#132：仅一波 10 只同屏、2行×5列布置上半版、不可击破', () => {
  const ch = buildChapterList().find((c) => c.id === 132);
  const g = createMockGame();
  ch.build(g);
  g.tickWaves(110); // 首波 interval = 1.35 * 1.25 ≈ 1.69s
  assertEqual(g.enemies.length, 10);
  g.tickWaves(400); // 越过原 4 波间隔，确认不再追加波次
  assertEqual(g.enemies.length, 10);
  for (const e of g.enemies) {
    assertEqual(e.entering, false, '直接布置在版面上，不从顶部飞入');
    assert(e.y <= 300, `y=${e.y} 应在上半部分`);
    assertEqual(e.hurt(9999), false, '不可击破');
    assertEqual(e.dead, false, '不可击破后仍存活');
  }
  assertEqual(new Set(g.enemies.map((e) => e.y)).size, 2, '两行');
  assertEqual(new Set(g.enemies.map((e) => e.x)).size, 5, '五列');
});

test('#133：小怪无敌，无法击破', () => {
  const ch = buildChapterList().find((c) => c.id === 133);
  const g = createMockGame();
  ch.build(g);
  g.tickWaves(110); // 首波 interval = 1.2 * 1.25 = 1.5s
  assert(g.enemies.length > 0, '首波已刷出小怪');
  for (const e of g.enemies) {
    assertEqual(e.hurt(9999), false, '无敌');
    assertEqual(e.dead, false, '无法击破');
  }
});

test('chapterEndSnapFromGame：timeMul 放大 duration 上限', () => {
  const snap = chapterEndSnapFromGame(createMockGame(), { duration: 12, timeMul: 1.5, kind: 'mid' });
  assertEqual(snap.duration, 18);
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

test('EX mid：MID_PATTERNS 长度 62 且均可调用（E03d1）', () => {
  assertEqual(MID_PATTERNS.length, 62, 'MID_PATTERNS length');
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
    playBg: { setMode() {} }, background: null,
  });
  g.el = new Proxy({}, { get(obj, prop) { if (!(prop in obj)) obj[prop] = makeEl(); return obj[prop]; } });
  g._letterProgressInStage = () => ({ idx: 0, total: 0, remain: 0 });
  return g;
}

test('startChapter：章节倍率叠加难度（发数/频率/弹速/章时）', () => {
  const ch = {
    id: 129, stage: 'EX', stageKey: 'EX', kind: 'mid', name: '调参章',
    music: null, bg: null, build() {},
    bulletMul: 30, fireRateMul: 2.5, bulletSpeedMul: 1.5, timeMul: 1.5,
  };
  const g = makeStartChapterGame(ch);
  g.diff = { bulletCount: 1, fireInterval: 1, bulletSpeed: 1 };
  startChapter(g);
  assertEqual(g.bulletCountMul, 30);
  assertEqual(g.fireIntervalMul, 0.4); // 1 / 2.5
  assertEqual(g.bulletSpeedMul, 1.5);
  assertEqual(g.chapterTimeMul, 1.5);
});

test('startChapter：timeMul 同步放大 Letter 时限', () => {
  const ch = {
    id: 3, stage: '1', stageKey: '1', kind: 'boss', name: 'Letter章',
    music: null, bg: null, letter: 'L', letterTime: 40, timeMul: 1.5, build() {},
  };
  const g = makeStartChapterGame(ch);
  startChapter(g);
  assertEqual(g.letterTimeMax, 60);
});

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

test('startChapter：章内计时器统一归零，跨章不继承（#33）', () => {
  const ch = { id: 2, stage: 1, stageKey: '1', kind: 'mid', name: '计时器章', music: null, bg: null, build() {} };
  const g = makeStartChapterGame(ch);
  Object.assign(g, {
    crossT: 1.4, aimT: 0.58, rainPhase: 2.1, wallT: 1.2, gapTimer: 0.9, aimTimer: 0.5, _a6Alt: 1,
  });
  startChapter(g);
  assertEqual(g.crossT, 0, 'crossT');
  assertEqual(g.aimT, 0, 'aimT');
  assertEqual(g.rainPhase, 0, 'rainPhase');
  assertEqual(g.wallT, 0, 'wallT');
  assertEqual(g.gapTimer, 0, 'gapTimer');
  assertEqual(g.aimTimer, 0, 'aimTimer');
  assertEqual(g._a6Alt, 0, '_a6Alt');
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
