import { LOGICAL_W, LOGICAL_H } from '../config.js';
import {
  frameNow, withAlpha, isEnemyInGrazeRange, grazeJitterOffset,
  GRAZE_PURPLE, GRAZE_PURPLE_HI,
} from './drawUtils.js';
import {
  bulletSprite, buildLaserSprite, laserVisualWidth,
} from './bulletArt.js';

/** 弹对象上的绘制缓存袋：对象池复用由 Bullet.reset 置空（#42/#44） */
function drawCache(b) {
  return b._dc || (b._dc = {});
}

/* ========== 写实贴图绘制：合成 sprite 缓存在弹对象 _dc，池复用由 Bullet.reset 清空 ========== */

/** 取（并缓存到弹对象）写实合成 sprite；slot 区分擦弹色（紫）态。
 * 贴图未就绪/合成失败时 bulletSprite 直接 throw（不再回退程序化绘制）。 */
function artSpriteFor(b, type, col, col2, grazeFx) {
  const dc = drawCache(b);
  const slot = grazeFx ? 'artG' : 'artN';
  let entry = dc[slot];
  if (entry === undefined) {
    entry = bulletSprite(type, col, col2);
    dc[slot] = entry;
  }
  return entry;
}

/** 局部坐标绘制：canvas 像素按 SS 合成，这里缩回逻辑尺寸 */
function drawArtLocal(ctx, entry) {
  const pad = entry.pad;
  // canvas 含 pad 边距、弹体在正中：局部左上角需同时退 pad 与半宽高
  ctx.drawImage(
    entry.canvas,
    -pad - entry.w / 2, -pad - entry.h / 2,
    entry.w + pad * 2, entry.h + pad * 2,
  );
}

/** 绝对坐标绘制（dot/medium/large/bomb/option：不旋转、省变换栈） */
function drawArtAt(ctx, entry, x, y) {
  const pad = entry.pad;
  ctx.drawImage(
    entry.canvas,
    x - pad - entry.w / 2, y - pad - entry.h / 2,
    entry.w + pad * 2, entry.h + pad * 2,
  );
}

function artLaserFor(b, col, col2, grazeFx) {
  const dc = drawCache(b);
  const slot = grazeFx ? 'laserArtG' : 'laserArtN';
  let tex = dc[slot];
  if (tex === undefined) {
    tex = buildLaserSprite(col, col2);
    dc[slot] = tex;
  }
  return tex;
}

/** 米弹取消多色变种：常态固定黑白（银白金属）外观；擦弹态仍用紫光反馈 */
const RICE_MONO_COLOR = '#ffffff';
const RICE_MONO_HI = '#ffffff';

function drawRice(ctx, b, col, col2, grazeFx) {
  // 贴图路径：常态强制单色 tint（body×白 = 灰度金属），擦弹保留紫色反馈
  const tint = grazeFx ? col : RICE_MONO_COLOR;
  const tint2 = grazeFx ? col2 : RICE_MONO_HI;
  drawArtLocal(ctx, artSpriteFor(b, 'rice', tint, tint2, grazeFx));
}

function drawTalisman(ctx, b, col, col2, grazeFx) {
  drawArtLocal(ctx, artSpriteFor(b, 'talisman', col, col2, grazeFx));
}

/** 屏外裁剪 margin（与实体 OFF 略小，避免边缘弹突然消失） */
const DRAW_CULL_M = 36;

/**
 * 激光弹绘制：贴图 strip 按 laserLen 拉伸。
 * 局部坐标已旋转，段从 (0,0) 沿 -Y 方向延伸当前 laserLen（生长中可短）
 */
function drawLaserBeam(ctx, b, col, col2, grazeFx) {
  const len = b.laserLen || 0;
  if (len < 1.5) return;
  const tex = artLaserFor(b, col, col2, grazeFx);
  const w = laserVisualWidth(b);
  // 激光是发光体：加色叠到背景上，避免玻璃管式暗边
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(tex, -w / 2, -len, w, len);
  ctx.globalCompositeOperation = 'source-over';
}

/** 自机弹绘制：局部锚点 (0,0)，变换由调用方负责（随 angle 旋转） */
function drawShot(ctx, b) {
  drawArtLocal(ctx, artSpriteFor(b, 'shot', b.color, b.color2 || '#fff', false));
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {*} b
 * @param {number} [alphaMul=1] 整体不透明度倍率（自机弹用）
 */
export function drawBullet(ctx, b, alphaMul = 1, player = null) {
  const a = Math.max(0, Math.min(1, alphaMul));
  // 屏外不画（激光用当前段外包粗略判断）
  if (b.type === 'laser') {
    const len = b.laserLen || 0;
    if (len > 0) {
      const ang = b.angle || 0;
      const hx = b.x + Math.cos(ang) * len;
      const hy = b.y + Math.sin(ang) * len;
      const minX = b.x < hx ? b.x : hx;
      const maxX = b.x > hx ? b.x : hx;
      const minY = b.y < hy ? b.y : hy;
      const maxY = b.y > hy ? b.y : hy;
      if (maxX < -DRAW_CULL_M || minX > LOGICAL_W + DRAW_CULL_M
        || maxY < -DRAW_CULL_M || minY > LOGICAL_H + DRAW_CULL_M) {
        return;
      }
    }
  } else if (
    b.x < -DRAW_CULL_M || b.x > LOGICAL_W + DRAW_CULL_M
    || b.y < -DRAW_CULL_M || b.y > LOGICAL_H + DRAW_CULL_M
  ) {
    return;
  }

  if (b.delay > 0) {
    // 预显环
    ctx.save();
    ctx.globalAlpha = 0.35 * a;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 6 + Math.sin(frameNow() / 80) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // 进入擦弹范围：整弹紫色辉光替换原色辉光 + 小幅高频抖动（不叠加原色 glow）
  const grazeFx = isEnemyInGrazeRange(b, player);
  const col = grazeFx ? GRAZE_PURPLE : b.color;
  const col2 = grazeFx ? GRAZE_PURPLE_HI : (b.color2 || '#fff');
  let drawX = b.x;
  let drawY = b.y;
  if (grazeFx) {
    const { jx, jy } = grazeJitterOffset(b);
    drawX += jx;
    drawY += jy;
  }

  // 旋转弹型（含自机弹：改前也随 angle 旋转）保留变换栈；
  // dot/medium/large/option/bomb 直接绝对坐标绘制，省 save/translate/rotate/restore（#47）
  if (b.type === 'rice' || b.type === 'talisman' || b.type === 'laser' || b.type === 'player') {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(drawX, drawY);
    ctx.rotate(b.angle + Math.PI / 2);
    if (b.type === 'player') drawShot(ctx, b);
    else if (b.type === 'rice') drawRice(ctx, b, col, col2, grazeFx);
    else if (b.type === 'talisman') drawTalisman(ctx, b, col, col2, grazeFx);
    else drawLaserBeam(ctx, b, col, col2, grazeFx);
    ctx.restore();
    return;
  }

  const prevAlpha = ctx.globalAlpha;
  ctx.globalAlpha = a;
  if (b.type === 'dot' || b.type === 'medium' || b.type === 'large') {
    drawArtAt(ctx, artSpriteFor(b, b.type, col, col2, grazeFx), drawX, drawY);
  } else if (b.type === 'bomb') {
    // Bomb 巨型追踪弹：大光球 + 外环（光球走贴图，圆环/十字用绝对坐标）
    const prevStroke = ctx.strokeStyle;
    const prevLineW = ctx.lineWidth;
    const rr = (b.w || 40) / 2;
    drawArtAt(ctx, artSpriteFor(b, 'bomb', col, col2, grazeFx), drawX, drawY);
    ctx.strokeStyle = withAlpha(col2, 0.75);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(drawX, drawY, rr * 1.05, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(col, 0.45);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(drawX, drawY, rr * 1.35, 0, Math.PI * 2);
    ctx.stroke();
    // 旋转十字：手算旋转端点，等价于改前的局部坐标 rotate(frameNow()/280)
    const crot = frameNow() / 280;
    const cr = Math.cos(crot);
    const sr = Math.sin(crot);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      const rx = ux * cr - uy * sr;
      const ry = ux * sr + uy * cr;
      ctx.beginPath();
      ctx.moveTo(drawX + rx * rr * 0.35, drawY + ry * rr * 0.35);
      ctx.lineTo(drawX + rx * rr * 1.15, drawY + ry * rr * 1.15);
      ctx.stroke();
    }
    ctx.strokeStyle = prevStroke;
    ctx.lineWidth = prevLineW;
  } else if (b.type === 'option') {
    const prevStroke = ctx.strokeStyle;
    const prevLineW = ctx.lineWidth;
    const r = (b.w || 12) / 2;
    drawArtAt(ctx, artSpriteFor(b, 'option', b.color, b.color2 || '#fff', false), drawX, drawY);
    // 星形高光（绝对坐标）
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + frameNow() / 400;
      ctx.moveTo(drawX, drawY);
      ctx.lineTo(drawX + Math.cos(ang) * r * 1.1, drawY + Math.sin(ang) * r * 1.1);
    }
    ctx.stroke();
    ctx.strokeStyle = prevStroke;
    ctx.lineWidth = prevLineW;
  }
  ctx.globalAlpha = prevAlpha;
}
