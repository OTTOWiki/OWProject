/** 以实际 drawImage 的源图、目标矩形及当时的画布状态为准。 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { preloadSprites } from '../js/sprites.js';
import { Bullet } from '../js/entities.js';
import { chapter_rival_last } from '../js/stages/a5/letters.js';
import { preloadBulletArt } from '../js/draw/bulletArt.js';
import { drawBullet } from '../js/draw/bulletDraw.js';
import { drawEnemy } from '../js/draw/enemyDraw.js';
import { drawPlayer } from '../js/draw/playerDraw.js';
import { test, assert, assertClose, assertEqual, assertThrows } from './assert.js';

// 记录主画布和离屏画布；保留源画布的绘制记录，以区分光环、本体及自机两侧子机。
function context2d() {
  const stack = [];
  const state = () => ({
    globalAlpha: ctx.globalAlpha, globalCompositeOperation: ctx.globalCompositeOperation,
    tx: ctx.tx, ty: ctx.ty, angle: ctx.angle,
  });
  const ctx = {
    images: [], globalAlpha: 1, globalCompositeOperation: 'source-over', tx: 0, ty: 0, angle: 0,
    save() { stack.push(state()); },
    restore() {
      assert(stack.length > 0, 'restore 缺少对应的 save');
      Object.assign(this, stack.pop());
    },
    translate(x, y) { this.tx += x; this.ty += y; },
    rotate(angle) { this.angle += angle; },
    drawImage(source, x, y, w = source.width, h = source.height) {
      this.images.push({ source, x, y, w, h, ...state() });
    },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, clip() {},
    fill() {}, stroke() {}, fillRect() {},
    createRadialGradient() { return { addColorStop() {} }; },
  };
  return ctx;
}

let canvases = 0;
function installImages() {
  let failHighlight = true;
  globalThis.Image = class {
    set src(path) {
      this.path = path;
      this.complete = true;
      if (failHighlight && path.endsWith('/large-hi.avif')) {
        failHighlight = false;
        this.naturalWidth = 0;
        this.onerror();
        return;
      }
      this.naturalWidth = this.width = 128;
      this.naturalHeight = this.height = 128;
      this.onload?.();
    }
    get src() { return this.path; }
  };
  globalThis.document = {
    createElement(tag) {
      assertEqual(tag, 'canvas');
      canvases++;
      const ctx = context2d();
      return { width: 300, height: 150, getContext: (type) => (type === '2d' ? ctx : null) };
    },
  };
}

function drawOne(b, alpha = 1) {
  const ctx = context2d();
  drawBullet(ctx, b, alpha);
  const draws = ctx.images.length;
  assert(draws >= 1 && draws <= 2, `${b.type} 每帧贴图数量必须为正且有上限`);
  for (const image of ctx.images) {
    assert(Number.isFinite(image.x) && Number.isFinite(image.y)
      && Number.isFinite(image.w) && Number.isFinite(image.h), `${b.type} drawImage 参数必须有限`);
    assert(image.w > 0 && image.h > 0, `${b.type} drawImage 尺寸必须为正`);
    assert(image.globalAlpha >= 0 && image.globalAlpha <= 1, `${b.type} 绘制透明度必须在 [0,1]`);
  }
  const [image] = ctx.images;
  assertClose(image.globalAlpha, alpha);
  assertEqual(ctx.globalAlpha, 1);
  assertEqual(ctx.globalCompositeOperation, 'source-over');
  return image;
}

function checkRect(image, x, y, w, h) {
  for (const value of [x, y, w, h]) assert(Number.isFinite(value), '期望矩形参数必须有限');
  assert(w > 0 && h > 0, '期望矩形尺寸必须为正');
  assertClose(image.w, w);
  assertClose(image.h, h);
  assertClose(image.x, x);
  assertClose(image.y, y);
}

function checkLarge() {
  const bullets = [];
  const game = {
    player: { x: 225, y: 460, def: { id: 'yinquan' } },
    spawnEnemy() {},
    spawnBullet(b) { bullets.push(b); },
  };
  chapter_rival_last(game);
  game.bossRef.script(game.bossRef, 1 / 60, game);
  const small = bullets.find((b) => b.type === 'large');
  assert(small, 'A5 最后一张 Letter 应生成定制大弹');
  const opts = { x: small.x, y: small.y, type: 'large', color: small.color, color2: small.color2 };
  const normal = new Bullet(opts);
  const full = drawOne(normal);
  const built = canvases;
  const half = drawOne(small);
  assertEqual(normal.r, 12);
  assertEqual(small.r, 6);
  assertEqual(small.w, 16);
  assertEqual(small.h, 16);
  checkRect(full, normal.x - 38, normal.y - 38, 76, 76);
  checkRect(half, small.x - 19, small.y - 19, 38, 38);
  assertEqual(half.source, full.source, '共享同色整图，不能按尺寸重烘');
  const layers = full.source.getContext('2d').images;
  const body = layers.find(({ source }) => source.getContext('2d').images[0].source.src.endsWith('/large.avif'));
  assert(body, '合成图必须包含真实大弹素材层');
  assertClose(half.w, full.w / 2, 1e-9, '半尺寸渲染宽度为全尺寸一半');
  assertClose(half.h, full.h / 2, 1e-9, '半尺寸渲染高度为全尺寸一半');
  const fullBodyW = body.w / full.source.width * full.w;
  assert(fullBodyW > 0 && fullBodyW < full.w, '本体层应小于整张合成图');
  const halfBodyW = body.w / half.source.width * half.w;
  assertClose(halfBodyW, fullBodyW / 2, 1e-9, '半尺寸渲染按整图比例缩放');
  // 分离宽高和 r，避免仅按碰撞半径或单轴缩放也能通过。
  const wide = drawOne(new Bullet({ ...opts, h: 16 }));
  checkRect(wide, normal.x - full.w / 2, normal.y - full.h / 4, full.w, full.h / 2);
  assertEqual(canvases, built);
}

function checkLocalArt() {
  for (const [type, w, h] of [['rice', 23, 32], ['talisman', 23, 34]]) {
    const image = drawOne(new Bullet({ type, x: 140, y: 300 }));
    checkRect(image, -w / 2, -h / 2, w, h);
  }
  const opts = { x: 140, y: 300, type: 'player', from: 'player', angle: -Math.PI / 2 + 0.14 };
  const shot = drawOne(new Bullet(opts), 0.3);
  checkRect(shot, -10, -17, 20, 34);
  const custom = drawOne(new Bullet({ ...opts, w: 5, h: 33 }), 0.3);
  assertEqual(custom.source, shot.source);
  checkRect(custom, -5, -25.5, 10, 51);
  assertClose(custom.tx, 140);
  assertClose(custom.ty, 300);
  assertClose(custom.angle, 0.14);
  const laser = drawOne(new Bullet({
    x: 150, y: 220, type: 'laser', angle: 0, w: 15, laserLen: 150, laserLenCur: 70,
  }));
  checkRect(laser, -13.5, -70, 27, 70);
  assertEqual(laser.globalCompositeOperation, 'lighter');
  assertClose(laser.angle, Math.PI / 2);
}

function spriteImage(ctx, path) {
  const image = ctx.images.find(({ source }) => source.getContext('2d').images.some((op) => op.source.src === path));
  assert(image, `主画布缺少 ${path} 对应的圆形贴图`);
  return image;
}

function checkFade() {
  const ctx = context2d();
  const e = { type: 'mob', x: 114, y: 85, spin: 0.3, color: '#abc123', spawnFxDur: 1 };
  ctx.globalAlpha = 0.8;
  drawEnemy(ctx, { ...e, spawnFxT: 0.8 });
  assertEqual(ctx.images.length, 0, '现身初段只画法阵');
  drawEnemy(ctx, { ...e, spawnFxT: 0.325 });
  const mid = spriteImage(ctx, 'assets/sprites/enemy_mob.avif');
  assertClose(mid.globalAlpha, 0.5);
  assertEqual(ctx.globalAlpha, 0.8);
  ctx.images.length = 0;
  drawEnemy(ctx, { ...e, spawnFxT: 0 });
  const done = spriteImage(ctx, 'assets/sprites/enemy_mob.avif');
  assertEqual(done.source, mid.source, '同一缓存贴图按帧渐显');
  assertEqual(done.globalAlpha, 1);
  assertEqual(ctx.globalAlpha, 0.8);

  const playerCtx = context2d();
  drawPlayer(playerCtx, {
    x: 150, y: 320, invuln: 1, arbitration: 0,
    def: { id: 'yinquan', color: '#7dd3fc', color2: '#e0f2fe' },
  });
  assertClose(spriteImage(playerCtx, 'assets/sprites/player.avif').globalAlpha, 0.35);
  assertEqual(playerCtx.globalAlpha, 1);
}

// 贴图预载和精灵缓存都是模块单例。独立进程保证用例不依赖注册顺序，也不污染素材缺失及重载用例。
const artFlag = process.argv.indexOf('--loaded-art');
const scenario = artFlag >= 0 ? process.argv[artFlag + 1] : null;

if (scenario) {
  installImages();
  let failure;
  try {
    await preloadBulletArt();
  } catch (error) {
    failure = error;
  }
  if (scenario === 'failure') {
    assert(failure?.message.includes('assets/bullets/large-hi.avif'), '缺高光层必须报出失败路径');
    const missing = new Bullet({ type: 'large', x: 100, y: 200 });
    assertThrows(() => drawBullet(context2d(), missing), '贴图未就绪不得绘制程序化弹体');
  } else {
    await Promise.all([preloadBulletArt(), preloadSprites()]);
    if (scenario === 'bullet') {
      checkLarge();
      checkLocalArt();
    } else if (scenario === 'fade') {
      checkFade();
    }
  }
} else {
  const cases = [
    ['failure', '缺图报错：贴图未就绪不得绘制程序化弹体'],
    ['bullet', '大弹比例与缓存、自机弹及激光：按实际 drawImage 矩形校验'],
    ['fade', '入场渐显与无敌闪烁：保留画布基准透明度'],
  ];
  for (const [name, title] of cases) {
    test(title, () => {
      const args = [fileURLToPath(import.meta.url), '--loaded-art', name];
      const run = spawnSync('node', args, { encoding: 'utf8' });
      if (run.error) throw run.error;
      assertEqual(run.status, 0, run.stderr || run.stdout);
    });
  }
}
