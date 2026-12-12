/**
 * 外围舞台底材（`#stage-bg` + `#stage-bg-next` 双层交叉淡入）。
 * 每面一张 1600×1000 暗色印刷底材（`assets/bg/backdrop/<stage>.avif`），
 * 与版面 3D 舞台独立叠放：底材是屏幕外围印刷层，3D 舞台是版面唯一背景。
 *
 * 失败语义：`preloadStageBackdrops()` 必须成功（任一失败 reject）；
 * `applyStageBackdrop()` 假定预载已完成，直接 reveal，不做「保留旧层/纯色底材」兜底。
 *
 * 设计说明：docs/level-backgrounds.md。
 */
import { STAGE_BACKDROP, backdropFor } from './bgModes.js';

/** @type {Map<string, Promise<void>>} path → 预载 promise */
const cache = new Map();

/** 当前在前层的元素（交叉淡入时另一块成为目标层） */
let frontEl = null;
/** 防止快速切面时旧定时器把新底材关掉 */
let switchToken = 0;

/** @param {string} path */
function loadBackdrop(path) {
  const hit = cache.get(path);
  if (hit) return hit;
  let promise;
  if (typeof Image === 'undefined') {
    promise = Promise.reject(new Error(`外围底材加载需要 DOM 环境: ${path}`));
  } else {
    promise = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(`外围底材加载失败: ${path}`));
      img.src = path;
    });
  }
  cache.set(path, promise);
  return promise;
}

/** 全部外围底材路径（去重，按 mode 全表；每 stage 一张共 11 张）。 */
export function getStageBackdropPaths() {
  return [...new Set(Object.values(STAGE_BACKDROP))];
}

/** 预载全部外围底材；任一失败即 reject。启动期调用，成功后才允许切场。 */
export function preloadStageBackdrops() {
  return Promise.all(getStageBackdropPaths().map((path) => loadBackdrop(path)));
}

function layers() {
  if (typeof document === 'undefined') return null;
  const a = document.getElementById('stage-bg');
  const b = document.getElementById('stage-bg-next');
  if (!a) return null;
  return b ? [a, b] : [a];
}

function reducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * 切换外围底材（双层交叉淡入）。调用前必须已完成 `preloadStageBackdrops()`。
 * @param {string} mode
 * @param {{boss?: boolean}} [opts]
 */
export function applyStageBackdrop(mode, { boss = false } = {}) {
  const els = layers();
  if (!els) return;
  const path = backdropFor(mode);

  // 相同底材：只更新 boss 滤镜，不重播淡入
  if (frontEl && frontEl.dataset.bgPath === path && frontEl.classList.contains('has-bg')) {
    frontEl.dataset.boss = boss ? '1' : '0';
    return;
  }

  // 目标层：若还没有前层则用 #stage-bg，否则用另一层（交叉淡入）
  let target;
  if (!frontEl || els.length === 1) target = els[0];
  else target = frontEl === els[0] ? els[1] : els[0];
  const prev = frontEl;
  frontEl = target;
  const token = ++switchToken;
  target.dataset.bgPath = path;
  target.dataset.boss = boss ? '1' : '0';
  target.classList.remove('has-bg');

  if (reducedMotion()) {
    if (prev && prev !== target) prev.classList.remove('has-bg');
    target.style.backgroundImage = `url("${path}")`;
    target.classList.add('has-bg');
    return;
  }

  target.style.backgroundImage = `url("${path}")`;
  // 强制 reflow，确保 opacity 0 → 1 的过渡从下一帧开始（而不是被同帧合并）
  void target.offsetWidth;
  target.classList.add('has-bg');
  if (prev && prev !== target) {
    // 两层同时过渡：旧层淡出（略慢），新层淡入
    prev.classList.remove('has-bg');
    const stale = prev;
    const t = setTimeout(() => {
      if (token !== switchToken) return;
      stale.style.backgroundImage = '';
      stale.dataset.bgPath = '';
    }, 800);
    if (t?.unref) t.unref();
  }
}
