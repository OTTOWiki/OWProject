/**
 * 版面绘制（从 Game 抽出，行为与原先 _draw* 一致）
 * @param {import('./game.js').Game} game
 */
import { BALANCE, LOGICAL_W, LOGICAL_H } from './config.js';
import {
  drawBullet, drawPlayer, drawEnemy, drawItem, drawCollectLine, setDrawFrameTime,
} from './draw/index.js';
import { loadImage } from './assets.js';

import { drawChapterBanner } from './hud.js';
import { drawShowcaseOverlay } from './debugBullets.js';

/** 倾向条底衬（漆板质感，AVIF；未载入时用纯色圆角板兜底） */
const TENDENCY_PLATE_SRC = 'assets/ui/tendency-plate.avif';
let tendencyPlate = null;

function getTendencyPlate() {
  if (!tendencyPlate) tendencyPlate = loadImage(TENDENCY_PLATE_SRC);
  return tendencyPlate;
}

/** 版面左上角：描画帧率（rAF/设置上限；与固定 60 逻辑步进无关） */
export function drawFps(game, ctx) {
  const fps = game._fps || 0;
  ctx.save();
  ctx.globalAlpha = 0.75;
  ctx.font = 'bold 12px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.fillStyle = fps > 0 && fps < 50 ? '#fbbf24' : '#e2e8f0';
  ctx.strokeText(`${fps} FPS`, 8, 8);
  ctx.fillText(`${fps} FPS`, 8, 8);
  ctx.restore();
}

/** Boss / 道中精英：版面外黑色区域、与 boss 同 x 的 Enemy 标记 */
export function updateBossEnemyMarker(game) {
  const el = game.el?.bossEnemyMarker;
  if (!el) return;

  const boss = game.bossRef;
  const show = !game.endingCinematic
    && boss
    && !boss.dead
    && (game.state === 'playing' || game.state === 'dialogue');

  // #48：只在 pct / 显隐变化时写 DOM（改前每绘制帧都写 style.left + classList）
  const cache = game._bossMarker || (game._bossMarker = { hidden: null, pct: null });
  if (!show) {
    if (cache.hidden !== true) {
      el.classList.add('hidden');
      cache.hidden = true;
      cache.pct = null;
    }
    return;
  }

  const pct = `${(Math.max(0, Math.min(LOGICAL_W, boss.x)) / LOGICAL_W) * 100}%`;
  if (cache.pct !== pct) {
    el.style.left = pct;
    cache.pct = pct;
  }
  if (cache.hidden !== false) {
    el.classList.remove('hidden');
    cache.hidden = false;
  }
}



/**
 * Combo 版面锚点避让（纯函数）：左上→左下→右下→右上 区域中心，
 * 优先避开右上角的 Letter 卡；返回第一个与自机距离 ≥ dist 的锚点。
 */
export function pickComboAnchor(px, py, W, H, dist) {
  const anchors = [
    { x: W * 0.25, y: H * 0.25 },
    { x: W * 0.25, y: H * 0.75 },
    { x: W * 0.75, y: H * 0.75 },
    { x: W * 0.75, y: H * 0.25 },
  ];
  for (const a of anchors) {
    const dx = a.x - px;
    const dy = a.y - py;
    if (dx * dx + dy * dy >= dist * dist) return a;
  }
  return anchors[0];
}

/**
 * Combo 版面内显示：连击数/倍率 + 剩余窗口秒数与进度条。
 * 纯视觉，只读取 game._drawFrameT 以外的状态；HUD 右栏仍保留主读数。
 */
export function drawComboCounter(game, ctx) {
  if (!(game.combo > 1)) return;
  const display = BALANCE.combo.display;
  const a = pickComboAnchor(
    game.player?.x ?? 0, game.player?.y ?? 0,
    LOGICAL_W, LOGICAL_H, display.evadeDist,
  );
  const remain = Math.max(0, Number(game.comboTimer) || 0);
  const windowSec = Math.max(0.001, Number(BALANCE.combo.window) || 3);
  const ratio = Math.max(0, Math.min(1, remain / windowSec));
  const text = `COMBO ${game.combo} ×${(1 + game.combo * BALANCE.combo.perPercent).toFixed(2)}`;
  const timerText = `${remain.toFixed(1)}s`;

  ctx.save();
  ctx.globalAlpha = display.alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 20px "Songti SC","SimSun",serif';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.fillStyle = '#fbbf24';
  ctx.strokeText(text, a.x, a.y);
  ctx.fillText(text, a.x, a.y);

  ctx.font = 'bold 12px ui-monospace, Consolas, monospace';
  ctx.lineWidth = 3;
  ctx.fillStyle = '#fde68a';
  ctx.strokeText(timerText, a.x, a.y + 19);
  ctx.fillText(timerText, a.x, a.y + 19);

  const barW = 96;
  const barH = 3;
  const barX = a.x - barW / 2;
  const barY = a.y + 29;
  ctx.globalAlpha = 0.42;
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.globalAlpha = 0.95;
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(barX, barY, barW * ratio, barH);
  ctx.restore();
}

/** 板底倾向条：前三面对局中显示 A/B 倾向与本章漂移。 */
export function drawTendencyGauge(game, ctx) {
  const H = LOGICAL_H;
  const W = LOGICAL_W;
  const max = Math.max(1, BALANCE.tendencyMaxPerChapter);
  const barW = 300;
  const barH = 7;
  const barX = (W - barW) / 2;
  const barY = H - 32;
  const centerX = W / 2;
  const val = Number.isFinite(game.chapterTendency) ? game.chapterTendency : 0;
  const clamped = Math.max(-max, Math.min(max, val));
  const pointerX = centerX + (clamped / max) * (barW / 2);

  ctx.save();

  // 底衬：暗漆板 + 金线；图片未就绪时退回纯色板，保证首帧可用。
  const plateW = barW + 64;
  const plateH = 46;
  const plateX = centerX - plateW / 2;
  const plateY = barY + barH / 2 - plateH / 2 + 2;
  const plate = getTendencyPlate();
  if (plate && plate.complete && plate.naturalWidth) {
    ctx.drawImage(plate, plateX, plateY, plateW, plateH);
  } else {
    ctx.fillStyle = 'rgba(8, 11, 16, 0.58)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(plateX, plateY, plateW, plateH, 6);
    else ctx.rect(plateX, plateY, plateW, plateH);
    ctx.fill();
    ctx.strokeStyle = 'rgba(196, 152, 64, 0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.globalAlpha = 0.9;

  const bgGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
  bgGrad.addColorStop(0, 'rgba(56,189,248,0.62)');
  bgGrad.addColorStop(0.5, 'rgba(148,163,184,0.32)');
  bgGrad.addColorStop(1, 'rgba(251,146,60,0.62)');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(barX, barY, barW, barH, 4);
  else ctx.rect(barX, barY, barW, barH);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(centerX, barY - 2);
  ctx.lineTo(centerX, barY + barH + 2);
  ctx.stroke();

  ctx.font = '9px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  for (const pct of [-10, -5, 5, 10]) {
    const tx = centerX + (pct / max) * (barW / 2);
    ctx.fillText(`${pct}%`, tx, barY - 7);
  }

  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = '#38bdf8';
  ctx.textAlign = 'right';
  ctx.fillText('A', barX - 8, barY + barH / 2 + 4);
  ctx.fillStyle = '#fb923c';
  ctx.textAlign = 'left';
  ctx.fillText('B', barX + barW + 8, barY + barH / 2 + 4);

  const pd = 5;
  ctx.fillStyle = val < 0 ? '#38bdf8' : val > 0 ? '#fb923c' : '#e2e8f0';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pointerX, barY + barH + 3);
  ctx.lineTo(pointerX + pd, barY + barH + 3 + pd);
  ctx.lineTo(pointerX, barY + barH + 3 + pd * 2);
  ctx.lineTo(pointerX - pd, barY + barH + 3 + pd);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`${val.toFixed(1)}%`, centerX, barY - 7);
  ctx.restore();
}

export function drawGameChapterBanner(game, ctx, W, H) {
  drawChapterBanner(ctx, game.chapterBanner, W, H);
}

/** 关卡（面）过渡页：诗意文案 + 右下角「少女祈祷中...」 */
export function drawStageTransit(game, ctx, W, H) {
  const st = game.stageTransit;
  if (!st) return;
  const dur = st.duration;
  const t = st.t;
  let alpha = 1;
  const fadeIn = 0.45;
  const fadeOut = 0.7;
  if (t < fadeIn) alpha = t / fadeIn;
  else if (t > dur - fadeOut) alpha = Math.max(0, (dur - t) / fadeOut);

  ctx.save();
  ctx.globalAlpha = 0.72 * alpha;
  ctx.fillStyle = '#06050c';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = alpha;

  const cx = W / 2;
  const cy = H * 0.38;

  if (st.arc) {
    ctx.fillStyle = '#d4b56a';
    ctx.font = '18px "Songti SC","SimSun",serif';
    ctx.textAlign = 'center';
    ctx.fillText(st.arc, cx, cy - 36);
  }

  ctx.strokeStyle = 'rgba(212,181,106,0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 90, cy - 18);
  ctx.lineTo(cx + 90, cy - 18);
  ctx.stroke();

  ctx.fillStyle = '#f1e6c8';
  ctx.font = 'bold 24px "Songti SC","SimSun",serif';
  ctx.textAlign = 'center';
  ctx.fillText(st.label || '', cx, cy + 14);

  ctx.fillStyle = '#b8a888';
  ctx.font = '15px "Songti SC","SimSun",serif';
  const poem = String(st.poem || '');
  const lines = [];
  for (const raw of poem.split('\n')) {
    let remain = raw.trim();
    if (!remain) {
      lines.push('');
      continue;
    }
    const maxChars = 18;
    while (remain.length > maxChars) {
      lines.push(remain.slice(0, maxChars));
      remain = remain.slice(maxChars);
    }
    if (remain) lines.push(remain);
  }
  let lineY = cy + 48;
  for (const line of lines) {
    ctx.fillText(line, cx, lineY);
    lineY += 24;
  }

  const pulse = 0.55 + 0.45 * Math.abs(Math.sin((game._drawFrameT || performance.now()) / 700));
  ctx.globalAlpha = alpha * pulse;
  ctx.fillStyle = '#c9b896';
  ctx.font = '13px "Songti SC","SimSun",serif';
  ctx.textAlign = 'right';
  ctx.fillText('少女祈祷中...', W - 18, H - 22);

  ctx.restore();
}

/**
 * 震屏偏移：由 _shakeT 确定性派生，避免绘制期 Math.random 污染未来确定性截图/回放。
 * 两条高频正弦给 x/y 不同相位，幅度按剩余时间线性衰减。
 * @param {{_shakeT: number, _shakeDur: number, _shakeMag: number}} game
 * @returns {{x: number, y: number}}
 */
export function shakeOffset(game) {
  const mag = game._shakeMag * (game._shakeT / Math.max(1e-4, game._shakeDur));
  return {
    x: Math.sin(game._shakeT * 97.3) * mag,
    y: Math.sin(game._shakeT * 131.7 + 1.7) * mag,
  };
}

/** 主绘制入口（原 Game._draw） */
export function drawGameFrame(game) {
  const ctx = game.ctx;
  const W = LOGICAL_W;
  const H = LOGICAL_H;
  const frameT = performance.now();
  game._drawFrameT = frameT;
  setDrawFrameTime(frameT);

  if (game.endingCinematic) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);
    if (game.showFps !== false) drawFps(game, ctx);
    return;
  }

  // 先清除整个逻辑画布（未平移坐标系），避免震屏留下边缘残影；
  // 必须位于版面背景绘制之前，否则每帧会把刚画好的背景擦成黑屏
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.restore();

  game.playBg.draw(ctx);

  // 震屏：整场绘制统一平移（纯视觉；帧末 restore 配对）
  const shakeActive = game._shakeT > 0;
  if (shakeActive) {
    ctx.save();
    const { x, y } = shakeOffset(game);
    ctx.translate(x, y);
  }

  drawCollectLine(ctx, W);

  for (const it of game.items) drawItem(ctx, it);
  for (const e of game.enemies) drawEnemy(ctx, e);

  // 粒子在敌弹之下，避免遮挡弹幕
  for (const pt of game.particles) {
    const t = pt.max > 0 ? Math.max(0, Math.min(1, pt.life / pt.max)) : 0;
    if (pt.grazeFade) {
      // 出生 100% 不透明；ease-out 三次方淡出
      ctx.globalAlpha = 1 - (1 - t) ** 3;
    } else {
      const mul = pt.alphaMul != null ? pt.alphaMul : 1;
      ctx.globalAlpha = Math.min(1, t * mul);
    }
    ctx.fillStyle = pt.color;
    const rr = Math.max(0.5, pt.r);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (game.player) drawPlayer(ctx, game.player);

  for (const b of game.enemyBullets) drawBullet(ctx, b, 1, game.player);

  const pAlpha = game.playerBulletOpacity;
  for (const b of game.playerBullets) drawBullet(ctx, b, pAlpha);

  // 冲击波：扩张淡出圆环（alpha = life/maxLife）
  for (const sw of game._shockwaves) {
    if (sw.dead) continue;
    const a = Math.max(0, Math.min(1, sw.life / Math.max(1e-4, sw.maxLife)));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, Math.max(0, sw.r), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (game.fog && game.player) {
    const g = ctx.createRadialGradient(
      game.player.x, game.player.y, 60,
      game.player.x, game.player.y, 220,
    );
    g.addColorStop(0, 'transparent');
    g.addColorStop(1, 'rgba(5,8,14,0.88)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  if (game.player?.bombTimer > 0) {
    ctx.fillStyle = `rgba(196,181,253,${0.15 * (game.player.bombTimer / BALANCE.bombDuration)})`;
    ctx.fillRect(0, 0, W, H);
  }

  // 弹种调试台：每颗弹的真实判定几何 + 标签，压在弹幕之上、横幅/FPS 之下
  if (game.showBulletHitboxes && game.running) drawShowcaseOverlay(ctx, game);

  // Combo/倾向是版面内战斗信息：只在进行中的对局绘制，不进入暂停/结算/转场。
  if (game.combo > 1 && !game.chapterDone && game.state === 'playing') {
    drawComboCounter(game, ctx);
  }
  if (game.state === 'playing' && !game.chapterDone) {
    const ch = game.chapters[game.chapterIndex];
    if (ch && typeof ch.stage === 'number' && ch.stage <= 3) {
      drawTendencyGauge(game, ctx);
    }
  }

  updateBossEnemyMarker(game);

  if (game.state === 'routeSelect') {
    ctx.fillStyle = 'rgba(125,211,252,0.25)';
    ctx.beginPath();
    ctx.arc(W * 0.25, H * 0.45, 50, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(251,146,60,0.25)';
    ctx.beginPath();
    ctx.arc(W * 0.75, H * 0.45, 50, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('A 门构皮蒂娅', W * 0.25, H * 0.45 + 5);
    ctx.fillStyle = '#fb923c';
    ctx.fillText('B 善雅乡', W * 0.75, H * 0.45 + 5);
  }

  if (game.stageTransit) {
    drawStageTransit(game, ctx, W, H);
  }

  if (game.chapterBanner && !game.stageTransit) {
    drawGameChapterBanner(game, ctx, W, H);
  }

  // 震屏恢复（先于 FPS 计数器，保持其稳定）
  if (shakeActive) ctx.restore();

  if (game.showFps !== false) drawFps(game, ctx);
}
