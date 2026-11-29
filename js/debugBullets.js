/**
 * 弹种调试台（BULLET LAB）——仅调试用的运行时章节 + 真实判定可视化。
 *
 * 入口（不进正常关卡列表 / Stage Select / 练习）：
 *   owDebug.showcase()                    控制台
 *   Tweakpane「局内工具 → 弹种调试台」      面板按钮
 *   main.js ?bulletdebug=1                已接入：直接进入调试台
 *
 * 章节 id 9001：kind:'boss' 但没有 bossRef / duration / letterTime，
 * evaluateChapterEnd 的全部结束路径都不命中 → 章节不会自动结束。
 *
 * 判定几何与 collision.js 同源（runCollisions）：
 * - 圆弹：dist² < (player.r + b.r)²；自机判定 BALANCE.playerRadius = 0 → 红圈即 b.r 圆。
 * - 激光：distPointSeg(自机, 线段) < player.r + (b.w||10)*0.5 → 胶囊（collision.js:226-256）。
 * 本模块 import 时只碰常量/纯函数，不触 document（Node 语法/单测安全）。
 */
import { LOGICAL_W, LOGICAL_H } from './config.js';
import { acquireBullet } from './bulletPool.js';

export const SHOWCASE_CHAPTER_ID = 9001;

const TAU = Math.PI * 2;
/** 陈列用圆周弹统一：speed 0 + life Infinity（激光 static 全长的同一个对象语义） */
const STATIC_LIFE = Infinity;

/**
 * 9001 陈列布局表（450×600 逻辑坐标）。
 * items 只描述位置/颜色/几何，真正 spawn 时补 speed/from/life 等弹体字段；
 * 绘制层也读同一份表出标签，保证「标签位置 = 实际弹位置」不会漂。
 */
export const SHOWCASE_LAYOUT = [
  {
    type: 'dot', zh: '点弹', en: 'dot', judge: '判定 r3', label: [78, 137],
    items: [
      { x: 48, y: 100, color: '#f472b6' },
      { x: 78, y: 100, color: '#38bdf8' },
      { x: 108, y: 100, color: '#fbbf24' },
    ],
  },
  {
    type: 'rice', zh: '米弹（黑白）', en: 'rice', judge: '判定 r2', label: [228, 137],
    items: [
      { x: 196, y: 100, color: '#ffffff' },
      { x: 228, y: 100, color: '#ffffff' },
      { x: 260, y: 100, color: '#ffffff' },
    ],
  },
  {
    type: 'talisman', zh: '符弹', en: 'talisman', judge: '判定 r4', label: [378, 137],
    items: [
      { x: 348, y: 100, color: '#f87171' },
      { x: 378, y: 100, color: '#fbbf24' },
      { x: 408, y: 100, color: '#a78bfa' },
    ],
  },
  {
    type: 'medium', zh: '中弹', en: 'medium', judge: '判定 r6', label: [78, 257],
    items: [
      { x: 48, y: 226, color: '#38bdf8' },
      { x: 78, y: 226, color: '#f472b6' },
      { x: 108, y: 226, color: '#86efac' },
    ],
  },
  {
    type: 'large', zh: '大弹', en: 'large', judge: '判定 r12', label: [228, 257],
    items: [
      { x: 196, y: 226, color: '#f472b6' },
      { x: 260, y: 226, color: '#818cf8' },
    ],
  },
  {
    type: 'bomb', zh: '炸弹', en: 'bomb', judge: '判定 r18', label: [378, 281],
    items: [{ x: 378, y: 226, color: '#c4b5fd' }],
  },
  {
    type: 'player', zh: '自机弹', en: 'player', judge: '判定 r5', label: [78, 391],
    items: [
      { x: 48, y: 360, color: '#7dd3fc', color2: '#e0f2fe' },
      { x: 78, y: 360, color: '#f9a8d4', color2: '#fce7f3' },
      { x: 108, y: 360, color: '#a5b4fc', color2: '#e0e7ff' },
    ],
  },
  {
    type: 'option', zh: '子机弹', en: 'option', judge: '判定 r6', label: [228, 391],
    items: [
      { x: 196, y: 360, color: '#7dd3fc', color2: '#e0f2fe' },
      { x: 228, y: 360, color: '#f9a8d4', color2: '#fce7f3' },
      { x: 260, y: 360, color: '#fde68a', color2: '#fffbeb' },
    ],
  },
  {
    type: 'laser', zh: '激光', en: 'laser', judge: '半宽 r5 · L150', label: [378, 505],
    items: [
      { x: 354, y: 486, len: 150, color: '#f87171' },
      { x: 402, y: 486, len: 150, color: '#38bdf8' },
    ],
  },
];

/** 由布局条目生成真实 Bullet 构造参数（from 与绘制朝向按类型区分） */
function bulletOpts(group, spec) {
  const type = group.type;
  const fromPlayer = type === 'player' || type === 'option';
  const opts = {
    x: spec.x,
    y: spec.y,
    type,
    color: spec.color,
    color2: spec.color2 || '#fff',
    from: fromPlayer ? 'player' : 'enemy',
    speed: 0,
    life: STATIC_LIFE,
    angle: spec.angle ?? 0,
  };
  if (type === 'laser') {
    const len = spec.len || 150;
    const w = spec.w ?? 10;
    opts.angle = spec.angle ?? -Math.PI / 2;
    opts.w = w;
    opts.r = w * 0.5;
    opts.laserLen = len;
    opts.laserLenMax = len;
    // laserLenCur = 全长且不 extending：出生即 static 线段（Bullet.reset 语义）
    opts.laserLenCur = len;
  } else if (type === 'rice' || type === 'talisman' || type === 'player') {
    // 贴图长轴=Y；angle 指向上方时不过度旋转，陈列更整齐
    opts.angle = spec.angle ?? -Math.PI / 2;
  }
  return opts;
}

/** 陈列样本总数（碰撞/清屏后用于补建） */
const SHOWCASE_SAMPLE_TOTAL = SHOWCASE_LAYOUT.reduce((n, g) => n + g.items.length, 0);

/** 生成陈列样本；标记样本，便于只清理/补建调试台自己的弹 */
function spawnShowcaseSamples(g) {
  for (const group of SHOWCASE_LAYOUT) {
    for (const spec of group.items) {
      const b = g.spawnBullet(acquireBullet(bulletOpts(group, spec)));
      if (b) b._showcaseSample = true;
    }
  }
}

/** 存活的陈列样本数 */
function liveShowcaseSamples(game) {
  let n = 0;
  for (const list of [game?.enemyBullets, game?.playerBullets]) {
    if (!list) continue;
    for (const b of list) {
      if (b._showcaseSample && !b.dead) n += 1;
    }
  }
  return n;
}

/**
 * 补建被碰撞/清屏删掉的陈列样本（仅调试台）。
 * 普通对局不会调用；样本被炸弹/Item 清屏或被自机撞击删除后，下一帧恢复。
 */
export function ensureShowcaseSamples(game) {
  if (!isShowcaseChapter(game)) return false;
  if (liveShowcaseSamples(game) >= SHOWCASE_SAMPLE_TOTAL) return false;
  for (const list of [game.enemyBullets, game.playerBullets]) {
    if (!list) continue;
    for (const b of list) {
      if (b._showcaseSample) b.dead = true;
    }
  }
  spawnShowcaseSamples(game);
  return true;
}

/** 章节 build：静态陈列 9 种弹；不刷敌机、不设 waveFn（章结束条件全部不命中） */
export function buildShowcase(g) {
  // 章首横幅会盖在陈列区上；调试台不需要它
  g.chapterBanner = null;
  g._queuedStartTitle = null;
  spawnShowcaseSamples(g);
}

export const SHOWCASE_CHAPTER = {
  id: SHOWCASE_CHAPTER_ID,
  name: '弹种调试台 · BULLET LAB',
  stage: 'DEBUG',
  stageKey: 'DEBUG',
  kind: 'boss',
  // 现有 track / bgModes 已登记的安全值，避免未知 stageKey 触发未定义行为
  music: 's1_mid',
  bg: 's1_mid',
  build: buildShowcase,
};

/** 把调试章节挂到 game 实例（幂等；不改 stages/index.js 的 buildChapterList） */
export function installBulletShowcase(game) {
  if (!game?.chapters || !game.chapterIndexById) return false;
  if (game.chapterIndexById.has(SHOWCASE_CHAPTER_ID)) return false;
  const idx = game.chapters.push(SHOWCASE_CHAPTER) - 1;
  game.chapterIndexById.set(SHOWCASE_CHAPTER_ID, idx);
  return true;
}

/** 当前章节是否调试台 */
export function isShowcaseChapter(game) {
  return game?.chapters?.[game.chapterIndex]?.id === SHOWCASE_CHAPTER_ID;
}

/** 关闭调试台的画面状态（离开展示章后由绘制层自愈调用，也供外部手动清理） */
export function clearBulletShowcase(game) {
  if (game) {
    game.showBulletHitboxes = false;
    game.showFps = true;
  }
  if (typeof document !== 'undefined') document.body.classList.remove('bullet-showcase');
}

/**
 * 入口：装载调试章节并直接开局（菜单/局内均可调用）。
 * @param {import('./game.js').Game} game
 * @returns {boolean}
 */
export function startBulletShowcase(game) {
  if (!game) return false;
  installBulletShowcase(game);
  game.showBulletHitboxes = true;
  game.showFps = false;
  if (typeof document !== 'undefined') document.body.classList.add('bullet-showcase');
  game.ui?.showGame?.();
  game.start({
    playerId: 'yinquan',
    startChapter: SHOWCASE_CHAPTER_ID,
    mode: 'stage',
    difficulty: 'normal',
    singleChapter: false,
    unstable: false,
  });
  // 自机弹/子机弹正常对局按玩家设置调透明度（默认 0.3），陈列要看清：
  // 必须在 start() 之后设置——start 内部的 applySettings() 会用存档值覆写。
  game.playerBulletOpacity = 1;
  // 调试章节 id 9001 不在正常章节表里，若允许录像会生成刷新后无法恢复的回放：
  // 调试台禁用本局录制，并隐藏暂停/结算里的「保存录像」入口（见 gameOverlay）。
  game.recording = false;
  game._recordFrames.length = 0;
  // 调试台不需要 Bomb 清屏；避免一键清空陈列（被清也会由 ensureShowcaseSamples 补建）
  game.noBomb = true;
  return true;
}

/* ========== 绘制：真实判定几何 + 标签（gameDraw 在弹幕之后调用） ========== */

const TITLE = '弹种调试台 BULLET LAB';
const SUBTITLE = '红圈 = 真实判定，非贴图大小（仅调试用）';
const FOOTER = '判定 = collision.js：圆弹 b.r · 激光半宽 w/2（自机判定 r0）';
const LABEL_FONT = 'bold 11px "Songti SC","SimSun",serif';
const JUDGE_FONT = '10px ui-monospace, Consolas, monospace';

/**
 * 圆环：外圈深色 3px → 红圈 2px → 内侧 1px 白描边 + 圆心亮点/十字。
 * 判定半径即真实 b.r；高对比保证亮/暗背景与高 DPI 截图下都清晰。
 */
function drawJudgmentRing(ctx, x, y, r) {
  if (!(r > 0)) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = 'rgba(239,68,68,0.30)';
  ctx.fill();

  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.92)';
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ff3b30';
  ctx.stroke();

  // 内侧 1px 白描边（r 很小时退化为小圆，仍可分辨）
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.6, r - 2), 0, TAU);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.stroke();

  // 圆心：1.5px 亮白点 + 小十字，标出判定中心
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, 1.5, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - 3, y);
  ctx.lineTo(x + 3, y);
  ctx.moveTo(x, y - 3);
  ctx.lineTo(x, y + 3);
  ctx.stroke();
  ctx.restore();
}

/** 激光判定胶囊：线段两端 + r 的 Minkowski 和，r = (b.w||10)*0.5（同 collision.js） */
function drawLaserCapsule(ctx, x1, y1, x2, y2, r) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const nx = Math.cos(ang + Math.PI / 2);
  const ny = Math.sin(ang + Math.PI / 2);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x1 + nx * r, y1 + ny * r);
  ctx.lineTo(x2 + nx * r, y2 + ny * r);
  ctx.arc(x2, y2, r, ang + Math.PI / 2, ang - Math.PI / 2, true);
  ctx.lineTo(x1 - nx * r, y1 - ny * r);
  ctx.arc(x1, y1, r, ang - Math.PI / 2, ang + Math.PI / 2, true);
  ctx.closePath();
  ctx.fillStyle = 'rgba(239,68,68,0.30)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.92)';
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#ff3b30';
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.stroke();

  // 真实判定线段（虚线中心线）
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = 'rgba(254,202,202,0.8)';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

/** 逐弹画真实判定：激光按 collision 线段规则，其余按 b.r 圆 */
function drawBulletJudgment(ctx, b) {
  if (b.type === 'laser') {
    const len = b.laserLen || 0;
    if (!(len > 0)) return;
    // collision.js:232 激光判定半径 = (b.w || 10) * 0.5
    const half = (b.w || 10) * 0.5;
    const ang = b.angle || 0;
    drawLaserCapsule(
      ctx, b.x, b.y,
      b.x + Math.cos(ang) * len, b.y + Math.sin(ang) * len,
      half,
    );
    return;
  }
  drawJudgmentRing(ctx, b.x, b.y, b.r);
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/** 每类一处标签：中文名 + English / 判定数值；自动量宽做底板，保证深/浅底都可读 */
function drawGroupLabel(ctx, group) {
  const [x, y1] = group.label;
  const y2 = y1 + 13;
  const line1 = `${group.zh} ${group.en}`;
  const line2 = group.judge;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = LABEL_FONT;
  const w1 = ctx.measureText(line1).width;
  ctx.font = JUDGE_FONT;
  const w2 = ctx.measureText(line2).width;
  const plateW = Math.max(w1, w2) + 12;
  const plateX = x - plateW / 2;
  const plateY = y1 - 8;
  ctx.fillStyle = 'rgba(6,9,14,0.62)';
  roundRectPath(ctx, plateX, plateY, plateW, 30, 4);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(248,113,113,0.3)';
  ctx.stroke();

  ctx.font = LABEL_FONT;
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.strokeText(line1, x, y1);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(line1, x, y1);

  ctx.font = JUDGE_FONT;
  ctx.strokeText(line2, x, y2);
  ctx.fillStyle = '#fca5a5';
  ctx.fillText(line2, x, y2);
  ctx.restore();
}

function drawHeader(ctx) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = 'bold 18px "Songti SC","SimSun",serif';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.strokeText(TITLE, LOGICAL_W / 2, 26);
  ctx.fillStyle = '#fde68a';
  ctx.fillText(TITLE, LOGICAL_W / 2, 26);

  ctx.font = '10px sans-serif';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.strokeText(SUBTITLE, LOGICAL_W / 2, 45);
  ctx.fillStyle = '#fca5a5';
  ctx.fillText(SUBTITLE, LOGICAL_W / 2, 45);

  ctx.strokeStyle = 'rgba(253,230,138,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(60, 57);
  ctx.lineTo(LOGICAL_W - 60, 57);
  ctx.stroke();

  ctx.font = '9px sans-serif';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.strokeText(FOOTER, LOGICAL_W / 2, LOGICAL_H - 20);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(FOOTER, LOGICAL_W / 2, LOGICAL_H - 20);
  ctx.restore();
}

/**
 * 调试台判定叠加层：由 gameDraw 在弹幕绘制之后、FPS/横幅之前调用
 * （game.showBulletHitboxes && game.running 时）。
 * 离开展示章后自愈复位 debug 画面状态，避免影响后续正常对局。
 */
export function drawShowcaseOverlay(ctx, game) {
  if (!isShowcaseChapter(game)) {
    clearBulletShowcase(game);
    return;
  }
  // 样本被炸弹/Item 清屏或撞自机删除后补建（确保截图里始终是完整 9 类陈列）
  ensureShowcaseSamples(game);
  for (const b of game.enemyBullets) if (!b.dead) drawBulletJudgment(ctx, b);
  for (const b of game.playerBullets) if (!b.dead) drawBulletJudgment(ctx, b);
  drawHeader(ctx);
  for (const group of SHOWCASE_LAYOUT) drawGroupLabel(ctx, group);
}
