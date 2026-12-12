/**
 * 弹幕工具 / 瞄准几何
 */
import {
  scaleBulletCount, aimAngle, oddAim, evenAim, ring, fan,
} from '../js/patterns.js';
import { Bullet } from '../js/entities.js';
import { clearBulletsToItems, spawnRingAt } from '../js/patterns.js';
import { BALANCE } from '../js/config.js';
import { test, assert, assertEqual, assertClose } from './assert.js';
import { acquireBullet, purgeDeadBullets, releaseBulletList } from '../js/bulletPool.js';
import { createMockGame } from './mockGame.js';

test('scaleBulletCount：mul=1 原样', () => {
  assertEqual(scaleBulletCount({ bulletCountMul: 1 }, 5), 5);
  assertEqual(scaleBulletCount({}, 3), 3);
});

test('scaleBulletCount：odd/even 保持奇偶', () => {
  const hard = { bulletCountMul: 1.25 };
  const easy = { bulletCountMul: 0.65 };
  const oddH = scaleBulletCount(hard, 3, 'odd');
  const evenH = scaleBulletCount(hard, 4, 'even');
  const oddE = scaleBulletCount(easy, 3, 'odd');
  const evenE = scaleBulletCount(easy, 4, 'even');
  assert(oddH % 2 === 1, `odd hard ${oddH}`);
  assert(evenH % 2 === 0 && evenH >= 2, `even hard ${evenH}`);
  assert(oddE % 2 === 1, `odd easy ${oddE}`);
  assert(evenE % 2 === 0 && evenE >= 2, `even easy ${evenE}`);
});

test('aimAngle / oddAim / evenAim / ring / fan 形状', () => {
  const from = { x: 0, y: 0 };
  const to = { x: 1, y: 0 };
  assertClose(aimAngle(from, to), 0);

  const playerUp = { x: 0, y: -10 };
  const base = aimAngle(from, playerUp);

  const odds = oddAim(from, playerUp, 3, 0.2);
  assertEqual(odds.length, 3);
  assertClose(odds[1], base, 1e-9);
  assertClose(odds[0], base - 0.2, 1e-9);
  assertClose(odds[2], base + 0.2, 1e-9);

  const evens = evenAim(from, playerUp, 4, 0.2);
  assertEqual(evens.length, 4);
  assertClose(evens[0], base - 0.3, 1e-9);
  assertClose(evens[1], base - 0.1, 1e-9);
  assertClose(evens[2], base + 0.1, 1e-9);
  assertClose(evens[3], base + 0.3, 1e-9);
  for (const a of evens) {
    assert(Math.abs(a - base) > 1e-9, 'evenAim must not fire dead-on at player');
  }
  const odds4 = oddAim(from, playerUp, 4, 0.2);
  assertEqual(odds4.length, 4);
  for (let i = 0; i < 4; i++) assertClose(odds4[i], evens[i], 1e-9);

  const r = ring(8, 0);
  assertEqual(r.length, 8);
  assertClose(r[0], 0);
  assertClose(r[4], Math.PI, 1e-9);

  const f = fan(0, 5, 0.1);
  assertEqual(f.length, 5);
  assertClose(f[2], 0);
});


test('屏外宽限：朝场内飞的雨弹不会第一帧被剔除', () => {
  const b = new Bullet({ x: -100, y: 100, vx: 2, vy: 0, type: 'dot', from: 'enemy' });
  for (let i = 0; i < 3; i++) b.update(1 / 60, null);
  assert(!b.dead, '出生宽限内不剔除');
  for (let i = 0; i < 60 && !b.dead; i++) b.update(1 / 60, null);
  assert(!b.dead, '速度仍指向场内时保留');
});

test('屏外宽限：朝场外飞的弹约 5 帧后才剔除', () => {
  const b = new Bullet({ x: -100, y: 100, vx: -2, vy: 0, type: 'dot', from: 'enemy' });
  b.update(1 / 60, null);
  assert(!b.dead, '第一帧不剔除');
  for (let i = 0; i < 8; i++) b.update(1 / 60, null);
  assert(b.dead, '宽限结束后按原规则剔除');
});

test('屏外宽限：飞出上边界但 vy>0 的追踪弹不剔除', () => {
  const b = new Bullet({
    x: 100, y: -50, vx: 0, vy: 1, type: 'dot', from: 'enemy', homing: 0.2,
  });
  for (let i = 0; i < 30; i++) b.update(1 / 60, { x: 100, y: 100 });
  assert(!b.dead, '回场弹继续存活');
});


test('M1：运动修饰符可带时长，到期自动清除', () => {
  const b = new Bullet({
    x: 100, y: 100, vx: 1, vy: 0, type: 'dot', from: 'enemy',
    accel: 2, tAccel: 0.1, gravity: 0.5, tGravity: 0.05,
  });
  for (let i = 0; i < 4; i++) b.update(1 / 60, null);
  assert(b.accel > 0, '加速未到期');
  for (let i = 0; i < 3; i++) b.update(1 / 60, null);
  assertEqual(b.tAccel, null, '加速计时清除');
  assertEqual(b.accel, 0, '加速字段清零');
  assertEqual(b.tGravity, null, '重力计时清除');
  assertEqual(b.gravity, 0, '重力字段清零');
});

test('M1：不传时长 = 永久（与历史行为一致）', () => {
  const b = new Bullet({
    x: 100, y: 100, vx: 1, vy: 0, type: 'dot', from: 'enemy', gravity: 0.5,
  });
  for (let i = 0; i < 30; i++) b.update(1 / 60, null);
  assertEqual(b.tGravity, null);
  assert(b.gravity > 0, '永久重力保持');
  assert(b.vy > 0, '弹体持续下落');
});


test('A6 消弹配额：每 3 颗掉 1 个道具，得分仍按每颗结算', () => {
  const items = [];
  let score = 0;
  const game = {
    enemyBullets: Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, dead: false })),
    spawnItem(x, y, kind) { items.push(kind); },
    addScore(n) { score += n; },
  };
  const cleared = clearBulletsToItems(game, 0, 0, -1);
  assertEqual(cleared, 6);
  assertEqual(items.length, 2); // 第 3、6 颗
  assertEqual(score, 6 * BALANCE.score.clearBullet);

  // 配额跨多次消弹累计：再消 2 颗不掉，第 3 颗才掉
  game.enemyBullets = [
    { x: 0, y: 0, dead: false }, { x: 1, y: 0, dead: false },
  ];
  clearBulletsToItems(game, 0, 0, 10);
  assertEqual(items.length, 2);
  game.enemyBullets = [{ x: 0, y: 0, dead: false }];
  clearBulletsToItems(game, 0, 0, 10);
  assertEqual(items.length, 3);
});

function createSplitGame() {
  const game = createMockGame();
  game.score = 0;
  game.addScore = (n) => { game.score += n; };
  game.spawnItem = (x, y, kind) => { game.items.push({ x, y, kind }); };
  return game;
}

function spawnSplitSeed(game, opts = {}) {
  return game.spawnBullet(acquireBullet({
    x: 100, y: 100, vx: 2, vy: 0, type: 'large', from: 'enemy', life: 0.25,
    ...opts,
    onSplit: (self) => spawnRingAt(game, self.x, self.y, 4, 1, 'dot', '#fff'),
  }));
}

for (const [label, gravity] of [['直飞', 0], ['重力', 0.5]]) {
  test(`消弹与分裂（${label}）：范围内到期弹停止，范围外自然分裂仅一次`, () => {
    const game = createSplitGame();
    try {
      const expiring = spawnSplitSeed(game, { x: 106, y: 108, gravity });
      const moving = spawnSplitSeed(game, { life: 1, gravity });
      const outside = spawnSplitSeed(game, { x: 111, life: 0.5, gravity });

      assertEqual(clearBulletsToItems(game, 100, 100, 10), 2);
      assert(expiring.dead, '圆周上的到期种子被清除');
      assert(moving.dead, '圆内仍有寿命的种子被清除');
      assert(!outside.dead, '半径外的种子继续存活');
      assertEqual(outside.x, 111);
      assertEqual(outside.y, 100);
      assertEqual(outside.life, 0.5);
      assertEqual(game.score, 2 * BALANCE.score.clearBullet);

      expiring.update(0.25, game.player);
      moving.update(0.25, game.player);
      outside.update(0.25, game.player);
      assertEqual(game.enemyBullets.length, 3, '被清种子不能生成子弹');
      assertEqual(expiring.x, 106);
      assertEqual(expiring.y, 108);
      assertEqual(expiring.age, 0);
      assertEqual(expiring.life, 0.25);
      assertEqual(moving.x, 100, '被清种子不能继续移动');
      assertEqual(moving.y, 100);
      assertEqual(moving.life, 1);
      assertEqual(outside.x, 141, '半径外种子仍按原速度移动');
      assert(!outside.dead);
      assertEqual(outside.life, 0.25);
      const splitX = outside.x;
      const splitY = outside.y;

      outside.update(0.25, game.player);
      assert(outside.dead, '自然到期种子结束生命');
      assertEqual(game.enemyBullets.length, 7, '自然到期生成一组四向子弹');
      for (let i = 3; i < game.enemyBullets.length; i++) {
        const child = game.enemyBullets[i];
        assertEqual(child.type, 'dot');
        assertEqual(child.x, splitX);
        assertEqual(child.y, splitY);
        assert(!child.dead);
      }

      outside.update(0.25, game.player);
      expiring.update(1, game.player);
      moving.update(1, game.player);
      assertEqual(game.enemyBullets.length, 7, '已结束的种子不重复分裂');
      assertEqual(outside.x, splitX);
      assertEqual(outside.y, splitY);
      assertEqual(clearBulletsToItems(game, 100, 100, 10), 0);
      assertEqual(game.score, 2 * BALANCE.score.clearBullet, '消弹只结算一次得分');
    } finally {
      releaseBulletList(game.enemyBullets);
    }
  });
}

for (const [label, opts] of [
  ['延迟弹', { delay: 0.25 }],
  ['延伸激光', { type: 'laser', laserLen: 80, laserLenCur: 10, speed: 3 }],
]) {
  test(`消弹后${label}不再推进或分裂`, () => {
    const game = createSplitGame();
    try {
      const seed = spawnSplitSeed(game, opts);
      const delay = seed.delay;
      const laserLen = seed.laserLen;
      assertEqual(clearBulletsToItems(game, 100, 100, 10), 1);
      seed.update(1, game.player);
      seed.update(0.25, game.player);
      assertEqual(game.enemyBullets.length, 1);
      assertEqual(seed.x, 100);
      assertEqual(seed.y, 100);
      assertEqual(seed.age, 0);
      assertEqual(seed.life, 0.25);
      assertEqual(seed.delay, delay);
      assertEqual(seed.laserLen, laserLen, '被清激光不能继续伸长');
    } finally {
      releaseBulletList(game.enemyBullets);
    }
  });
}

test('消弹后的种子归池复用后恢复移动与一次自然分裂', () => {
  const game = createSplitGame();
  try {
    const seed = spawnSplitSeed(game);
    assertEqual(clearBulletsToItems(game, 100, 100, 10), 1);
    seed.update(0.25, game.player);
    assertEqual(game.enemyBullets.length, 1);
    purgeDeadBullets(game.enemyBullets);
    assertEqual(game.enemyBullets.length, 0);

    const reused = spawnSplitSeed(game, { x: 200, life: 0.5 });
    assert(reused === seed, '复用被消除的同一颗 Bullet');
    reused.update(0.25, game.player);
    assert(!reused.dead);
    assertEqual(reused.x, 230);
    assertEqual(reused.y, 100);
    assertEqual(reused.age, 0.25);
    reused.update(0.25, game.player);
    reused.update(0.25, game.player);
    assert(reused.dead);
    assertEqual(game.enemyBullets.length, 5, '复用后自然分裂仍只生成四颗子弹');
    for (let i = 1; i < game.enemyBullets.length; i++) {
      assertEqual(game.enemyBullets[i].x, 230);
      assertEqual(game.enemyBullets[i].y, 100);
    }
  } finally {
    releaseBulletList(game.enemyBullets);
  }
});
