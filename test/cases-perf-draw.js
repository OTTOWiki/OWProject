/**
 * 全部用「记录型 fake canvas/ctx」在 Node 跑，不依赖真实 canvas / Three：
 * - withFakeCanvas 注入最小 document.createElement('canvas')，离屏绘制落到 mockCtx
 * - 断言第二次绘制不再新建 canvas / 主画布调用数下降
 * 视觉等价性靠「同参数同烘焙产物 + 主画布仅 drawImage」的调用形状保证；像素级由 e2e 截图另行核对。
 */
import {
  BALANCE, DEFAULT_SETTINGS, FPS_LIMIT_MIN, FPS_LIMIT_CAP, LOGICAL_W,
} from '../js/config.js';
import { loadSettings, normalizeFpsLimit } from '../js/storage.js';
import { Bullet } from '../js/entities.js';
import { runCollisions } from '../js/collision.js';
import { isEnemyInGrazeRange } from '../js/draw/drawUtils.js';
import { drawBullet } from '../js/draw/bulletDraw.js';
import { drawItem } from '../js/draw/itemDraw.js';
import { drawEnemy } from '../js/draw/enemyDraw.js';
import { drawSpriteCirc } from '../js/sprites.js';
import { updateGameHud } from '../js/hud.js';
import { updateBossEnemyMarker } from '../js/gameDraw.js';
import { preloadBulletArt } from '../js/draw/bulletArt.js';
import {
  test, assert, assertEqual, assertClose,
} from './assert.js';

function mockCtx() {
  const calls = [];
  const gradient = { addColorStop() {} };
  const stack = [];
  const rec = (name) => (...args) => {
    const call = [name, ...args];
    call.alpha = ctx.globalAlpha;
    calls.push(call);
  };
  const ctx = {
    calls,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowColor: '',
    shadowBlur: 0,
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    save() {
      calls.push(['save']);
      stack.push({
        globalAlpha: this.globalAlpha, globalCompositeOperation: this.globalCompositeOperation,
        fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, lineWidth: this.lineWidth,
        shadowColor: this.shadowColor, shadowBlur: this.shadowBlur,
      });
    },
    restore() {
      calls.push(['restore']);
      assert(stack.length, 'restore 缺少对应的 save');
      Object.assign(this, stack.pop());
    },
    translate: rec('translate'),
    rotate: rec('rotate'),
    scale: rec('scale'),
    clip: rec('clip'),
    beginPath: rec('beginPath'),
    closePath: rec('closePath'),
    moveTo: rec('moveTo'),
    lineTo: rec('lineTo'),
    arc: rec('arc'),
    ellipse: rec('ellipse'),
    rect: rec('rect'),
    roundRect: rec('roundRect'),
    fill: rec('fill'),
    stroke: rec('stroke'),
    fillRect: rec('fillRect'),
    strokeRect: rec('strokeRect'),
    fillText: rec('fillText'),
    strokeText: rec('strokeText'),
    drawImage: rec('drawImage'),
    setLineDash: rec('setLineDash'),
    clearRect: rec('clearRect'),
    setTransform: rec('setTransform'),
    createRadialGradient: (...args) => {
      calls.push(['createRadialGradient', ...args]);
      return gradient;
    },
    createLinearGradient: (...args) => {
      calls.push(['createLinearGradient', ...args]);
      return gradient;
    },
    measureText: () => ({ width: 0 }),
  };
  return ctx;
}

const count = (ctx, name) => ctx.calls.filter((c) => c[0] === name).length;

/** 临时注入离屏 canvas 工厂；返回本次新建的 canvas 列表（用于断言「只建一次」） */
function withFakeCanvas(fn) {
  const prevDoc = globalThis.document;
  const made = [];
  globalThis.document = {
    createElement(tag) {
      made.push(tag);
      const canvas = {
        width: 0,
        height: 0,
        _ctx: null,
        getContext() {
          if (!this._ctx) this._ctx = mockCtx();
          return this._ctx;
        },
      };
      return canvas;
    },
  };
  try {
    return fn(made);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
}

let bulletArtPreloaded = false;

/**
 * 注入最小假 Image 并预载全部弹幕贴图；之后绘制只走贴图 sprite 路径
 * （合成落到 withFakeCanvas 的 mock ctx，不需要真实解码）。
 */
async function ensureBulletArt() {
  if (bulletArtPreloaded) return;
  const prevImage = globalThis.Image;
  globalThis.Image = class FakeImage {
    constructor() {
      this.complete = false;
      this.naturalWidth = 0;
    }

    set src(value) {
      this._src = value;
      this.complete = true;
      this.naturalWidth = 4;
      this.onload?.();
    }

    get src() { return this._src; }
  };
  try {
    await preloadBulletArt();
    bulletArtPreloaded = true;
  } finally {
    if (prevImage === undefined) delete globalThis.Image;
    else globalThis.Image = prevImage;
  }
}

test('#45 DEFAULT_SETTINGS.fpsLimit 默认值合法，手动无限制仍可用', () => {
  assert(
    DEFAULT_SETTINGS.fpsLimit === 0
    || (DEFAULT_SETTINGS.fpsLimit >= FPS_LIMIT_MIN && DEFAULT_SETTINGS.fpsLimit <= FPS_LIMIT_CAP),
    '默认值必须是无限制 0 或滑条有限区间内的值',
  );
  assertEqual(normalizeFpsLimit(0), 0, '0 仍是手动无限制');
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => null, setItem() {}, removeItem() {},
  };
  try {
    assertEqual(loadSettings().fpsLimit, DEFAULT_SETTINGS.fpsLimit, '无存档时 loadSettings 套用默认');
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
});

test('#46 Bullet.reset 缓存擦弹视觉外包半径，并清空绘制缓存/距离', () => {
  const talisman = new Bullet({
    x: 0, y: 0, type: 'talisman', from: 'enemy', w: 10, h: 14,
  });
  assertClose(talisman._grazeReach, Math.hypot(5, 7), 1e-9, 'talisman reach = hypot(w/2,h/2)');
  const rice = new Bullet({
    x: 0, y: 0, type: 'rice', from: 'enemy', w: 12, h: 6,
  });
  assertClose(rice._grazeReach, 12 * 0.55, 1e-9, 'rice reach = max(w,h)*0.55');
  const dot = new Bullet({ x: 0, y: 0, type: 'dot', from: 'enemy', r: 3 });
  assertEqual(dot._grazeReach, 3, 'dot reach = 判定半径');
  const laser = new Bullet({
    x: 0, y: 0, type: 'laser', from: 'enemy', w: 10, laserLen: 100,
  });
  assertEqual(laser._grazeReach, 5, 'laser reach = w/2');

  // 对象池复用：旧绘制缓存与旧碰撞距离必须清掉（防脏缓存）
  talisman._dc = { riceN: { pad: 1 } };
  talisman._dist2 = 123;
  talisman._grazeNear = true;
  talisman.reset({ x: 0, y: 0, type: 'talisman', from: 'enemy' });
  assertEqual(talisman._dc, null, 'reset 清绘制缓存');
  assertEqual(talisman._dist2, null, 'reset 清碰撞距离');
  assertEqual(talisman._grazeNear, false);
});

test('#46 runCollisions 保存同帧自机中心距离²（圆弹/激光）', () => {
  const p = { x: 100, y: 100, r: 3, edit: 0 };
  const round = new Bullet({ x: 140, y: 100, type: 'rice', from: 'enemy' });
  const laser = new Bullet({
    x: 0, y: 160, type: 'laser', from: 'enemy', angle: 0, laserLen: 200, laserLenCur: 200, w: 10,
  });
  runCollisions({
    player: p, enemies: [], playerBullets: [], enemyBullets: [round, laser], _colEvents: [],
  });
  assertClose(round._dist2, 40 * 40, 1e-9, '圆弹存中心距离²');
  assertEqual(round._distPx, p.x);
  assertEqual(round._distPy, p.y);
  assertClose(laser._dist2, 100 * 100 + 60 * 60, 1e-9, '激光绘制口径也是中心距离²');
});

test('#46 isEnemyInGrazeRange 平方比较与改前 hypot 口径一致（含 stale 保护）', () => {
  const grazeR = BALANCE.grazeRadius;
  const player = { x: 100, y: 100 };
  for (const type of ['rice', 'talisman']) {
    for (const off of [0, 5, grazeR - 1, grazeR + 1, 20, 60]) {
      const b = new Bullet({
        x: player.x + off, y: player.y, type, from: 'enemy',
      });
      b._grazeNear = false;
      b._dist2 = off * off;
      b._distPx = player.x;
      b._distPy = player.y;
      const expected = Math.hypot(off, 0) < grazeR + b._grazeReach;
      assertEqual(isEnemyInGrazeRange(b, player), expected, `${type} off=${off}`);
    }
  }
  // 自机被传送后，旧距离²不能复用（坐标不匹配 → 重算实际位置）
  const far = new Bullet({ x: 300, y: 100, type: 'rice', from: 'enemy' });
  far._grazeNear = false;
  far._dist2 = 0;
  far._distPx = 0;
  far._distPy = 0;
  assertEqual(isEnemyInGrazeRange(far, player), false, '过期 _dist2 不得复用');
});

test('#46 激光绘制擦弹仍按「中心距」口径（不复用撞线段距）', () => {
  const p = { x: 100, y: 100, r: 3, edit: 0 };
  // 线段从 (100,400) 向上穿过自机 → 碰撞线段距 0，但中心距 300
  const laser = new Bullet({
    x: 100, y: 400, type: 'laser', from: 'enemy', angle: -Math.PI / 2, laserLen: 400, laserLenCur: 400, w: 10,
  });
  runCollisions({
    player: p, enemies: [], playerBullets: [], enemyBullets: [laser], _colEvents: [],
  });
  assertClose(laser._dist2, 300 * 300, 1e-9, '激光存中心距²');
  laser._grazeNear = false; // 走精算分支（碰撞近邻快捷路径也会返回 true）
  assertEqual(isEnemyInGrazeRange(laser, p), false, '中心距 300 > 33+200，不应亮紫光');
});

test('#42 rice/talisman/laser 贴图 sprite entry 缓存在弹对象：只建一次、翻转 graze 只多一份', async () => {
  await ensureBulletArt();
  withFakeCanvas((made) => {
    const cases = [
      { type: 'rice', color: '#411122', color2: '#423344' },
      { type: 'talisman', color: '#512233', color2: '#524455' },
      {
        type: 'laser', color: '#613344', color2: '#635566', laserLen: 120, angle: 0.3,
      },
    ];
    for (const c of cases) {
      const b = new Bullet({
        x: 200, y: 260, type: c.type, from: 'enemy',
        color: c.color, color2: c.color2, laserLen: c.laserLen, laserLenCur: c.laserLen, angle: c.angle,
      });
      const ctx = mockCtx();
      drawBullet(ctx, b, 1, null);
      const built = made.length;
      assert(built >= 1, `${c.type} 首帧应烘一份贴图 sprite`);
      const bag = b._dc;
      assert(bag && Object.keys(bag).length >= 1, `${c.type} 缓存挂在弹对象上`);
      const firstDraws = count(ctx, 'drawImage');
      assert(firstDraws >= 1 && firstDraws <= 2, `${c.type} 单帧贴图绘制有上限`);

      drawBullet(ctx, b, 1, null);
      assertEqual(made.length, built, `${c.type} 第二帧不得重建 canvas`);
      assert(b._dc === bag, `${c.type} 缓存袋身份不变`);
      const secondDraws = count(ctx, 'drawImage') - firstDraws;
      assert(secondDraws >= 1 && secondDraws <= 2, `${c.type} 第二帧贴图绘制有上限`);

      // 进入擦弹态：紫色两态各烘一份；再切回原色复用旧 entry
      b._grazeNear = true;
      drawBullet(ctx, b, 1, { x: b.x, y: b.y });
      const grazeBuilt = made.length;
      assert(grazeBuilt > built, `${c.type} 擦弹态应烘第二份 sprite`);
      drawBullet(ctx, b, 1, { x: b.x, y: b.y });
      assertEqual(made.length, grazeBuilt, `${c.type} 擦弹态复用`);
      b._grazeNear = false;
      drawBullet(ctx, b, 1, { x: b.x, y: b.y });
      assertEqual(made.length, grazeBuilt, `${c.type} 切回原色复用原 entry`);
    }
  });
});

test('#43 5 种道具 × attract 两态预渲染：主画布只 drawImage', () => {
  withFakeCanvas((made) => {
    const ctx = mockCtx();
    const kinds = ['score', 'scoreL', 'life', 'bomb', 'power'];
    for (const kind of kinds) {
      for (const attract of [false, true]) {
        const before = count(ctx, 'drawImage');
        drawItem(ctx, {
          x: 40, y: 50, kind, attract,
        });
        const delta = count(ctx, 'drawImage') - before;
        assert(delta >= 1 && delta <= 2, `${kind}/${attract} 每次绘制只画贴图且有上限`);
      }
    }
    assertEqual(made.length, 10, '5 种 × 2 态各一张离屏 canvas');
    assertEqual(count(ctx, 'fillText'), 0, '主画布不再每道具 fillText');
    assertEqual(count(ctx, 'createRadialGradient'), 0);

    for (const kind of kinds) {
      for (const attract of [false, true]) {
        drawItem(ctx, {
          x: 60, y: 70, kind, attract,
        });
      }
    }
    assertEqual(made.length, 10, '第二轮不得新建 canvas');
    const total = count(ctx, 'drawImage');
    assert(total >= 10 && total <= 20, `两轮贴图绘制应有上限，实际 ${total}`);
  });
});

test('#44 自机弹走 shot 贴图 sprite：主画布无渐变/椭圆/模糊，缓存按色复用', async () => {
  await ensureBulletArt();
  withFakeCanvas((made) => {
    const ctx = mockCtx();
    const makeShot = (angle) => new Bullet({
      x: 200, y: 400, type: 'player', from: 'player', angle,
      color: '#7a8b9c', color2: '#adbecf', r: 5, w: 10, h: 22, life: 2,
    });
    const b1 = makeShot(-Math.PI / 2);
    drawBullet(ctx, b1, 0.3);
    const built = made.length;
    assert(built >= 1, '首帧烘贴图 sprite');
    assert(b1._dc && b1._dc.artN, '贴图 entry 挂弹对象');
    assertEqual(count(ctx, 'createLinearGradient'), 0, '主画布不再建线性渐变');
    assertEqual(count(ctx, 'ellipse'), 0, '主画布不再画椭圆');
    const firstDraws = count(ctx, 'drawImage');
    assert(firstDraws >= 1 && firstDraws <= 2, '单发自机弹贴图绘制有上限');
    assertClose(ctx.calls.find(([name]) => name === 'drawImage').alpha, 0.3);
    assertEqual(ctx.globalAlpha, 1, '自机弹不得影响下一次绘制');
    const rot = ctx.calls.find((c) => c[0] === 'rotate');
    assert(rot, '自机弹仍按 angle 旋转（视觉等价）');
    assertClose(rot[1], -Math.PI / 2 + Math.PI / 2, 1e-9);

    const b2 = makeShot(-Math.PI / 2 + 0.14);
    drawBullet(ctx, b2, 0.3);
    assertEqual(made.length, built, '同色第二发复用同一贴图 sprite（不新建 canvas）');
    const secondDraws = count(ctx, 'drawImage') - firstDraws;
    assert(secondDraws >= 1 && secondDraws <= 2, '双发贴图绘制有上限');
  });
});

test('#47 dot/medium/large/option/bomb 绝对坐标绘制', async () => {
  await ensureBulletArt();
  withFakeCanvas(() => {
    for (const type of ['dot', 'medium', 'large', 'option', 'bomb']) {
      const ctx = mockCtx();
      const b = new Bullet({
        x: 220, y: 300, type, from: 'enemy',
      });
      drawBullet(ctx, b, 1, null);
      const draws = count(ctx, 'drawImage');
      assert(draws >= 1 && draws <= 2, `${type} 应有光晕 drawImage 且有上限`);
      // 绝对坐标锚点：sprite 绘制位置为 (中心 - pad)，应在版面附近而非本地 (0,0)
      const img = ctx.calls.find((c) => c[0] === 'drawImage');
      assert(Number.isFinite(img[2]) && Number.isFinite(img[3]), `${type} drawImage 使用绝对坐标`);
      assert(img[2] < 220 && img[3] < 300, `${type} drawImage 锚点以弹中心为基准`);
      assertEqual(count(ctx, 'createRadialGradient'), 0, `${type} 光晕已 sprite 化`);
    }
  });
});

test('#47 rice/talisman/laser 锚点 = 弹中心，旋转 = angle+π/2', async () => {
  await ensureBulletArt();
  withFakeCanvas(() => {
    const cases = [
      { type: 'rice', color: '#714253', color2: '#726374' },
      { type: 'talisman', color: '#814364', color2: '#826385' },
      {
        type: 'laser', color: '#914475', color2: '#927396', laserLen: 90,
      },
    ];
    for (const c of cases) {
      const ctx = mockCtx();
      const b = new Bullet({
        x: 150, y: 260, type: c.type, from: 'enemy', angle: 0.5,
        color: c.color, color2: c.color2, laserLen: c.laserLen, laserLenCur: c.laserLen,
      });
      drawBullet(ctx, b, 1, null);
      const t = ctx.calls.find((x) => x[0] === 'translate');
      assert(t, `${c.type} 应以弹中心为锚点`);
      assertClose(t[1], 150);
      assertClose(t[2], 260);
      const r = ctx.calls.find((x) => x[0] === 'rotate');
      assert(r, `${c.type} 应施加旋转`);
      assertClose(r[1], 0.5 + Math.PI / 2, 1e-9, `${c.type} 旋转角不变`);
    }
  });
});

function mockMarker() {
  const el = {
    style: {},
    hidden: false,
    classList: {
      add(name) { if (name === 'hidden') el.hidden = true; },
      remove(name) { if (name === 'hidden') el.hidden = false; },
    },
  };
  return el;
}

test('#48 Boss 标记跟随 Boss 位置并按对局状态显隐', () => {
  const el = mockMarker();
  const game = {
    el: { bossEnemyMarker: el },
    bossRef: { x: 100, dead: false },
    endingCinematic: false,
    state: 'playing',
  };
  updateBossEnemyMarker(game);
  assertEqual(el.hidden, false, '对局中应显示标记');
  const left = parseFloat(el.style.left);
  assert(Number.isFinite(left) && left >= 0 && left <= 100, '标记位置应为版面内百分比');
  assertClose(left, (100 / LOGICAL_W) * 100, 0.01);

  game.bossRef.x = 140;
  updateBossEnemyMarker(game);
  const moved = parseFloat(el.style.left);
  assert(moved > left, '标记应随 Boss 右移');
  assertClose(moved, (140 / LOGICAL_W) * 100, 0.01);

  game.bossRef.dead = true;
  updateBossEnemyMarker(game);
  assertEqual(el.hidden, true, 'Boss 死亡后隐藏标记');
});

function scoreTextNode() {
  const node = { _text: '', title: '', writes: 0 };
  Object.defineProperty(node, 'textContent', {
    get() { return this._text; },
    set(v) {
      this.writes += 1;
      this._text = v;
    },
  });
  return node;
}

test('#48 HUD 分数文本节流写入，落定/非对局立即对齐真值', () => {
  const el = {
    score: scoreTextNode(),
    hiscore: scoreTextNode(),
  };
  const game = {
    player: {
      lives: 4, bombs: 4, edit: 0, def: { name: '饮泉思源' },
    },
    el,
    state: 'playing',
    paused: false,
    score: 1e9,
    hiscore: 0,
    _scoreShown: 0,
    _scoreSpeed: 0,
    chapters: [],
    chapterIndex: 0,
    chapterTendency: 0,
    totalTendency: 0,
    combo: 0,
    comboTimer: 0,
    mode: 'story',
    diff: null,
    unstableFx: null,
    letterTimeMax: 0,
  };
  const runs = 60;
  for (let i = 0; i < runs; i++) updateGameHud(game);
  // 60 个逻辑帧 → 最多约 30 次分数写入（30Hz 节流）
  const scoreWrites = el.score.writes;
  assert(scoreWrites > 0, '滚动期应有写入');
  assert(scoreWrites <= runs / 2 + 1, `30Hz 节流生效，实际 ${scoreWrites}/${runs}`);
  // 跑到落定：显示最终值必须等于完整真值
  for (let i = 0; i < 4000; i++) updateGameHud(game);
  assertEqual(el.score.textContent, '1000000000');
  game.state = 'dialogue';
  game.score = 1.2e9;
  updateGameHud(game);
  assertEqual(el.score.textContent, '1200000000', '非对局态立即写最终完整值');
});

function mockTouchButton() {
  const classes = new Set();
  const attrs = new Map();
  const styles = new Map();
  const btn = {
    dataset: {},
    writes: 0,
    classList: {
      toggle(name, force) {
        const had = classes.has(name);
        const next = force === undefined ? !had : !!force;
        if (next) classes.add(name);
        else classes.delete(name);
        if (had !== next) btn.writes += 1;
        return next;
      },
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) {
      btn.writes += 1;
      attrs.set(name, value);
    },
    getAttribute: (name) => attrs.get(name),
    style: {
      setProperty(name, value) {
        btn.writes += 1;
        styles.set(name, value);
      },
      getPropertyValue: (name) => styles.get(name) || '',
    },
  };
  return btn;
}

test('触屏按键实时状态与脏缓存：Item 满槽、Bomb 余量/禁用/决死窗紧急态', () => {
  const el = {
    score: scoreTextNode(),
    hiscore: scoreTextNode(),
    btnBomb: mockTouchButton(),
    btnBombMeta: scoreTextNode(),
    btnItem: mockTouchButton(),
    btnItemMeta: scoreTextNode(),
  };
  const game = {
    player: {
      lives: 4, bombs: 3, edit: 45, arbitration: 0, def: { name: '饮泉思源' },
    },
    el,
    state: 'playing',
    paused: false,
    score: 0,
    hiscore: 0,
    bombCost: 1,
    noBomb: false,
    chapters: [],
    chapterIndex: 0,
    combo: 0,
    comboTimer: 0,
    mode: 'story',
    diff: null,
    unstableFx: null,
    letterTimeMax: 0,
  };
  updateGameHud(game);
  assertEqual(el.btnBombMeta.textContent, '×3');
  assertEqual(el.btnBomb.dataset.state, 'ready');
  assertEqual(el.btnBomb.getAttribute('aria-disabled'), 'false');
  assertEqual(el.btnItemMeta.textContent, '45%');
  assertEqual(el.btnItem.style.getPropertyValue('--edit-fill'), '45%');
  assert(el.btnItem.classList.contains('is-charging'));

  const stableWrites = el.btnBomb.writes + el.btnBombMeta.writes + el.btnItem.writes + el.btnItemMeta.writes;
  updateGameHud(game);
  assertEqual(
    el.btnBomb.writes + el.btnBombMeta.writes + el.btnItem.writes + el.btnItemMeta.writes,
    stableWrites,
    '状态未变化时不重复写入按钮 DOM',
  );

  game.noBomb = true;
  game.player.edit = 100;
  updateGameHud(game);
  assertEqual(el.btnBombMeta.textContent, '禁用');
  assertEqual(el.btnBomb.dataset.state, 'blocked');
  assert(el.btnBomb.classList.contains('is-disabled'));
  assertEqual(el.btnItemMeta.textContent, '满槽');
  assert(el.btnItem.classList.contains('is-ready'));

  game.player.arbitration = 0.2;
  updateGameHud(game);
  assertEqual(el.btnBomb.dataset.state, 'ready', '决死窗允许突破 noBomb 异常');
  assert(el.btnBomb.classList.contains('is-urgent'));
  assert(!el.btnBomb.classList.contains('is-disabled'));
  assert(!el.btnItem.classList.contains('is-ready'), '审核中禁用 Item 满槽高亮');

  game.bombCost = 2;
  game.player.bombs = 1;
  game.player.arbitration = 0;
  game.noBomb = false;
  updateGameHud(game);
  assertEqual(el.btnBombMeta.textContent, '×1 (-2)');
  assertEqual(el.btnBomb.dataset.state, 'empty');
  assert(el.btnBomb.classList.contains('is-disabled'));
});

test('#49 敌机底层光环按 size/color 预渲染，主画布不再每帧建径向渐变', () => {
  withFakeCanvas((made) => {
    const ctx = mockCtx();
    const boss = {
      id: 1,
      x: 200,
      y: 150,
      r: 24,
      type: 'boss',
      kind: 'boss', // 未登记贴图 → 几何分支，不影响光环路径
      hp: 100,
      maxHp: 0,
      dead: false,
      isSpawning: false,
      spin: 0.3,
      color: '#0a1b2c',
      color2: '#fff',
      label: null,
      spawnFxT: 0,
      hurtT: 0,
    };
    drawEnemy(ctx, boss);
    assertEqual(made.length, 1, '光环 sprite 烘一张');
    assertEqual(count(ctx, 'createRadialGradient'), 0, '主画布不再建径向渐变');
    const firstDraws = count(ctx, 'drawImage');
    assert(firstDraws >= 1 && firstDraws <= 2, '首帧贴图绘制有上限');
    drawEnemy(ctx, boss);
    assertEqual(made.length, 1, '第二帧复用光环 sprite');
    const secondDraws = count(ctx, 'drawImage') - firstDraws;
    assert(secondDraws >= 1 && secondDraws <= 3, '第二帧仍有贴图绘制且有上限');
  });
});

test('#49 drawSpriteCirc 圆形裁剪+外圈光晕预渲染：主画布不再 clip/shadowBlur', () => {
  withFakeCanvas((made) => {
    const fakeImg = {
      complete: true, naturalWidth: 64, src: 'fake://perf-circ-a',
    };
    const ctx = mockCtx();
    const opts = { glow: '#0badf0', rot: 0.2 };
    assertEqual(drawSpriteCirc(ctx, fakeImg, 100, 120, 32, opts), true);
    assertEqual(made.length, 1, '裁剪贴图烘一张');
    assertEqual(count(ctx, 'clip'), 0, '主画布不再 clip');
    const firstDraws = count(ctx, 'drawImage');
    assert(firstDraws >= 1 && firstDraws <= 2, '圆形贴图绘制有上限');
    const rot = ctx.calls.find((c) => c[0] === 'rotate');
    assert(rot, '旋转仍由调用方施加');
    assertClose(rot[1], 0.2, 1e-9);
    drawSpriteCirc(ctx, fakeImg, 50, 60, 32, opts);
    assertEqual(made.length, 1, '第二帧复用烘焙 sprite');
    const secondDraws = count(ctx, 'drawImage') - firstDraws;
    assert(secondDraws >= 1 && secondDraws <= 2, '第二帧绘制有上限');
  });
});

test('#49 无离屏 canvas 时在主画布裁剪已就绪贴图，透明度只施加一次', () => {
  if (typeof document !== 'undefined') return; // 浏览器始终有 canvas，跳过回退用例
  const fakeImg = {
    complete: true, naturalWidth: 64, src: 'fake://perf-circ-fallback',
  };
  const ctx = mockCtx();
  ctx.globalAlpha = 0.35;
  assertEqual(drawSpriteCirc(ctx, fakeImg, 10, 10, 32, { glow: '#0badf0', alpha: 0.35 }), true);
  assert(count(ctx, 'clip') >= 1, '回退走原 clip 路径');
  const draws = count(ctx, 'drawImage');
  assert(draws >= 1 && draws <= 2, '回退路径贴图绘制有上限');
  assertClose(ctx.calls.find(([name]) => name === 'drawImage').alpha, 0.35);
  assertClose(ctx.calls.find(([name]) => name === 'stroke').alpha, 0.45 * 0.35);
  assertClose(ctx.globalAlpha, 0.35);
});

test('显式无图 Boss（van）：设计内几何本体入场渐显，完成后不透明', () => {
  const e = {
    type: 'boss', kind: 'van', color: '#5a6b7c', x: 200, y: 100, spin: 0, spawnFxDur: 1,
  };
  withFakeCanvas(() => {
    const ctx = mockCtx();
    ctx.globalAlpha = 0.8;
    for (const [remaining, alpha] of [[0.325, 0.5], [0, 1]]) {
      ctx.calls.length = 0;
      e.spawnFxT = remaining;
      drawEnemy(ctx, e);
      const draws = count(ctx, 'drawImage');
      assert(draws >= 1 && draws <= 2, '只有底层光环用贴图');
      assertClose(ctx.calls.find(([name]) => name === 'drawImage').alpha, alpha);
      // 法阵也有 fill/stroke，取六边形闭合后的本体绘制。
      const polygon = ctx.calls.findIndex(([name]) => name === 'closePath');
      assert(polygon >= 0, '没有画出本体几何');
      assertClose(ctx.calls.find(([name], i) => i > polygon && name === 'fill').alpha, alpha);
      assertClose(ctx.calls.find(([name], i) => i > polygon && name === 'stroke').alpha, alpha);
      assertEqual(ctx.globalAlpha, 0.8);
    }
  });
});
