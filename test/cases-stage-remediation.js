import { DIFFICULTIES, LOGICAL_W } from '../js/config.js';
import { clearBulletsToItems, spawnAimed } from '../js/patterns.js';
import { withSeededRng } from '../js/rng.js';
import { buildChapterList } from '../js/stages/index.js';
import { installMidWave } from '../js/stages/_shared.js';
import { spawnArch } from '../js/stages/archetypes.js';
import { assert, assertClose, assertEqual, test } from './assert.js';
import { createMockGame } from './mockGame.js';

const chapters = new Map(buildChapterList().map((ch) => [ch.id, ch]));
const dt = 1 / 60;

function build(id, difficulty = 'normal') {
  const diff = DIFFICULTIES[difficulty];
  const g = createMockGame({
    bulletCountMul: diff.bulletCount,
    bulletSpeedMul: diff.bulletSpeed,
    fireIntervalMul: diff.fireInterval,
    spawnMul: diff.spawnMul,
  });
  chapters.get(id).build(g);
  return g;
}

function checkVelocity(bullet, angle, speed) {
  assertClose(bullet.vx, Math.cos(angle) * speed);
  assertClose(bullet.vy, Math.sin(angle) * speed);
}

for (const [difficulty, fiveLanes, sixLanes, sideCount, splitCount] of [
  ['easy', 3, 4, 2, 7],
  ['normal', 5, 6, 2, 10],
  ['hard', 6, 8, 4, 13],
  ['lunatic', 8, 9, 4, 15],
]) {
  test(`十字落 ${difficulty}：#83 五列，其余六列；实弹交错位置、横向与落速`, () => {
    for (const [id, type, speed] of [
      [31, 'dot', 1.6], [45, 'dot', 1.5], [65, 'rice', 1.8],
      [83, 'dot', 1.6], [99, 'dot', 1.5], [117, 'rice', 1.7],
    ]) {
      const g = build(id, difficulty);
      assertEqual(g.waveFn(1.6), false);
      const fall = g.enemyBullets.filter((b) => b.type === type && b.y === -10);
      const count = id === 83 ? fiveLanes : sixLanes;
      assertEqual(fall.length, count, `#${id} ${difficulty}`);
      const step = LOGICAL_W / (count + 1);
      fall.forEach((b, i) => {
        assertClose(b.x, step * (i + 1 + (i % 2 ? 0.25 : 0)));
        assertClose(b.vx, (i % 2 ? 0.4 : -0.4) * g.bulletSpeedMul);
        assertClose(b.vy, speed * g.bulletSpeedMul);
      });
    }
  });

  test(`#6 ${difficulty}：偶数扇左右交替，两路自机狙独立`, () => {
    const g = build(6, difficulty);
    const e = g.bossRef;
    g.player.x = 80;
    const aim = Math.atan2(g.player.y - e.y, g.player.x - e.x);
    for (const side of [-1, 1, -1]) {
      const start = g.enemyBullets.length;
      e.script(e, 0.5, g);
      const volley = g.enemyBullets.slice(start).filter((b) => b.type === 'talisman');
      assertEqual(volley.length, sideCount + 2);
      const base = Math.PI / 2 + side * 0.55;
      for (let i = 0; i < sideCount; i++) {
        checkVelocity(volley[i], base + (i - (sideCount - 1) / 2) * 0.2, 2.8 * g.bulletSpeedMul);
      }
      checkVelocity(volley[sideCount], aim - 0.35, 3 * g.bulletSpeedMul);
      checkVelocity(volley[sideCount + 1], aim + 0.35, 3 * g.bulletSpeedMul);
    }
  });

  test(`#113 ${difficulty}：母弹自然越过 y=400 时定点分裂一次，环弹 ${splitCount} 发`, () => {
    const { g, seed } = midbossSeed(difficulty);
    assertClose(seed.vy, 1.2 * g.bulletSpeedMul);
    const start = g.enemyBullets.length;
    for (let frame = 0; frame < 480 && !seed.dead; frame++) {
      const nextY = seed.y + seed.vy + seed.gravity * dt;
      seed.update(dt, g.player);
      assertEqual(seed.dead, nextY >= 400, `frame=${frame} y=${seed.y}`);
      if (!seed.dead) assertEqual(g.enemyBullets.length, start);
    }
    assert(seed.dead);
    assertEqual(seed.y, 400);
    seed.update(dt, g.player);
    const children = g.enemyBullets.slice(start);
    assertEqual(children.length, splitCount);
    children.forEach((b, i) => {
      assertEqual(b.type, 'dot');
      assertEqual(b.x, seed.x);
      assertEqual(b.y, 400);
      checkVelocity(b, 2 * Math.PI * i / splitCount, 1.8 * g.bulletSpeedMul);
    });
  });
}

function midbossSeed(difficulty) {
  const g = build(113, difficulty);
  for (let frame = 0; frame < 180 && !g.enemyBullets.length; frame++) g.bossRef.update(dt, g);
  const seed = g.enemyBullets.find((b) => b.type === 'large');
  assert(seed, '#113 入场后首轮大玉');
  return { g, seed };
}

test('#113：越线前主动消弹、同帧出屏剔除、先到寿命均不产生环弹', () => {
  for (const reason of ['clear', 'cull', 'timeout']) {
    const { g, seed } = midbossSeed('normal');
    const count = g.enemyBullets.length;
    for (let i = 0; i < 300 && seed.y + seed.vy + seed.gravity * dt < 400; i++) seed.update(dt, g.player);
    assert(!seed.dead && seed.y < 400 && seed.y > 398);
    if (reason === 'clear') {
      g.addScore = () => {};
      assertEqual(clearBulletsToItems(g, seed.x, seed.y, 1), 1);
    } else if (reason === 'cull') {
      seed.vx = LOGICAL_W * 2;
    } else {
      seed.life = dt;
    }
    seed.update(dt, g.player);
    assert(seed.dead, reason);
    assertEqual(g.enemyBullets.length, count, reason);
  }
});

test('spawnAimed：显式零基角不回落到自机方向，奇数缩放保留中心弹', () => {
  const g = createMockGame({ bulletCountMul: 1.25 });
  spawnAimed(g, { x: 225, y: 50 }, g.player, { baseAngle: 0, parity: 'odd', n: 3, speed: 2, spread: 0.1 });
  assertEqual(g.enemyBullets.length, 5);
  g.enemyBullets.forEach((b, i) => checkVelocity(b, (i - 2) * 0.1, 2));
});

test('#128：风暴每发依次取速、弹种、颜色，五种弹和四色均可达', () => {
  const g = build(128);
  const samples = [0, 0.21, 0.41, 0.61, 0.81, 0.999999];
  let draws = 0;
  withSeededRng(() => g.bossRef.script(g.bossRef, dt, g), () => {
    const i = draws++;
    if (i % 3 === 0) return 0.5;
    const value = samples[Math.floor(i / 3)];
    return i % 3 === 1 ? value : 0.999999 - value;
  });
  assertEqual(draws, 18);
  const storm = g.enemyBullets.slice(0, 6);
  assertEqual(storm.map((b) => b.type).join(','), 'dot,rice,talisman,medium,large,large');
  assertEqual(storm.map((b) => b.color).join(','), '#65a30d,#65a30d,#bef264,#4d7c0f,#a3e635,#a3e635');
  storm.forEach((b, i) => checkVelocity(b, 2 * Math.PI * i / 6, 1.75));
});

test('显式耗尽：空波不提前结束，最后一波后仍执行辅压', () => {
  const g = createMockGame();
  const waves = [];
  const beats = [];
  installMidWave(g, {
    interval: 1, maxWaves: 3,
    onWave: (game, n) => {
      waves.push(n);
      if (n !== 2) spawnArch(game, 'aimGreen', { x: n * 50 });
    },
    continuous: (game, d, beat) => beats.push(beat),
  });
  for (const step of [1, 1, 1, 0.75]) assertEqual(g.waveFn(step), false);
  for (const step of [0.25, 0.1, 1]) assertEqual(g.waveFn(step), true);
  assertEqual(waves.join(','), '1,2,3');
  assertEqual(beats.join(','), '0,1,2,3,3,4,4');
  assertEqual(g.enemies.map((e) => e.enterX).join(','), '50,150');
});

test('开场精英被击破后，#15、EX 末道中仍按时限持续辅压', () => {
  for (const id of [15, 190]) {
    const g = build(id);
    assertEqual(g.enemies.length, id === 15 ? 1 : 2);
    for (const e of g.enemies) e.dead = true;
    for (let i = 0; i < 3; i++) assertEqual(g.waveFn(1), false);
    const rain = g.enemyBullets.filter((b) => b.type === (id === 15 ? 'large' : 'rice') && b.y <= -20);
    assertEqual(rain.length, id === 15 ? 3 : 9);
  }
});

test('#67：同一局重建时计时与相位独立，先狙后横扫', () => {
  const g = build(67);
  const oldWave = g.waveFn;
  oldWave(0.43);
  oldWave(0.4);
  chapters.get(67).build(g);
  const start = g.enemyBullets.length;
  g.waveFn(0.03);
  assertEqual(g.enemyBullets.length, start);
  g.waveFn(0.4);
  oldWave(0.03);
  const lasers = g.enemyBullets.slice(start).filter((b) => b.type === 'laser');
  assertEqual(lasers.map((b) => b.y).join(','), '45,45,150,150');
});

test('EX：普通狙走两层发数缩放，手写扇仍为固定路数，开火间隔独立', () => {
  const g = createMockGame({ bulletCountMul: 1.5, bulletSpeedMul: 1.55, fireIntervalMul: 0.55 });
  const e = spawnArch(g, 'eliteFanGold', { x: 225, y: 100 });
  e.script(e, dt, g);
  // EX 将两路奇狙缩到一路，Lunatic 再放大到三路；五路旋扇不参与发数缩放。
  assertEqual(g.enemyBullets.length, 8);
  g.enemyBullets.slice(0, 5).forEach((b, i) => {
    checkVelocity(b, Math.PI * 0.55 + 0.12 + (i - 2) * 0.15, 2 * 0.8 * 1.55);
  });
  const aim = Math.atan2(g.player.y - e.y, g.player.x - e.x);
  g.enemyBullets.slice(5).forEach((b, i) => checkVelocity(b, aim + (i - 1) * 0.12, 2.3 * 0.8 * 1.55));
  e.script(e, 0.48, g);
  assertEqual(g.enemyBullets.length, 8);
  e.script(e, 0.01, g);
  assertEqual(g.enemyBullets.length, 13);
  checkVelocity(g.enemyBullets[10], Math.PI * 0.55 + 0.24, 2 * 0.8 * 1.55);
});
