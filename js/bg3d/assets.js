/**
 * 3D 舞台共享素材：版面绘卷 plate、PBR 通道与 PD 材质图（金箔/和纸/墨晕/剪影）。
 *
 * - plate = `assets/bg/scene/<stage>.avif`（900×1200），3D 中作 Billboard 裁片；
 * - mat = `assets/bg/mat/*.avif`，3D 中作雾/云/地面画幅/招牌/壁毯表面。
 * - 顶层不访问 DOM / Image；Node 可 import，加载类函数在无 DOM 时明确 reject。
 * - 加载失败直接 reject（不 resolve null）：素材缺失 = 背景构建失败，由包装层报错+重试。
 *
 * 设计说明：docs/level-backgrounds.md。素材授权见 assets/NOTICE.md。
 */

/** @type {Record<string, {path: string, tile: boolean}>} */
export const MATERIALS = {
  gold: { path: 'assets/bg/mat/gold.avif', tile: true },
  washi: { path: 'assets/bg/mat/washi.avif', tile: true },
  ink: { path: 'assets/bg/mat/ink.avif', tile: true },
  wave: { path: 'assets/bg/mat/wave.avif', tile: false },
  mist: { path: 'assets/bg/mat/mist.avif', tile: false },
  cloud: { path: 'assets/bg/mat/cloud.avif', tile: false },
  grass: { path: 'assets/bg/mat/grass.avif', tile: false },
  plum: { path: 'assets/bg/mat/plum.avif', tile: false },
};

export const MATERIAL_NAMES = Object.keys(MATERIALS);

function canUseDom() {
  return typeof document !== 'undefined' && typeof Image !== 'undefined';
}

/** 等待时共享同一请求，仅成功的图片可读；失败传给调用方，不缓存失败的 Promise。 */
const images = new Map();

export function loadImage(path, label) {
  if (!canUseDom()) return Promise.reject(new Error(`${label}加载需要 DOM 环境: ${path}`));
  const cached = images.get(path);
  if (cached) return cached.promise;
  const state = { image: null, promise: null };
  state.promise = new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`${label}加载失败: ${path}`));
    image.src = path;
  }).then((image) => {
    state.image = image;
    return image;
  }, (error) => {
    if (images.get(path) === state) images.delete(path);
    throw error;
  });
  images.set(path, state);
  return state.promise;
}

export function loadedImage(path) {
  return images.get(path)?.image ?? null;
}

/**
 * 载入单张 mat 素材；无 DOM 或加载失败均 reject（不 resolve null）。
 * @param {string} name
 * @returns {Promise<HTMLImageElement>}
 */
export function loadMaterial(name) {
  const meta = MATERIALS[name];
  if (!meta?.path) return Promise.reject(new Error(`未知背景材质: ${name}`));
  return loadImage(meta.path, '背景材质');
}

/** 预载全部 mat 素材；任一失败即 reject。 */
export function preloadMaterials() {
  return Promise.all(MATERIAL_NAMES.map((n) => loadMaterial(n)));
}

/** 同步取已就绪素材；未就绪返回 null（调用方必须按失败处理）。 */
export function getMaterialImage(name) {
  return loadedImage(MATERIALS[name]?.path);
}

/** @type {Map<string, HTMLCanvasElement>} */
const tintCache = new Map();
const TINT_CACHE_MAX = 96;

/** 释放整批源图和染色缓存。切换模式或重建舞台仍需复用源图，不调用。 */
export function clearBackgroundAssets() {
  images.clear();
  tintCache.clear();
}

/**
 * 取染色后的素材；素材未就绪或无 DOM 时 throw（不再静默返回 null）。
 *
 * @param {string} name
 * @param {string} color CSS 颜色
 * @param {number} [alpha]
 * @returns {HTMLCanvasElement}
 */
export function getTintedMaterial(name, color, alpha = 1) {
  const img = getMaterialImage(name);
  if (!img) throw new Error(`背景材质未预载: ${name}`);
  if (!canUseDom()) throw new Error(`背景材质染色需要 DOM 环境: ${name}`);
  if (typeof color !== 'string') throw new Error(`背景材质染色需要颜色字符串: ${name}`);
  const key = `${name}|${color}|${alpha}`;
  const hit = tintCache.get(key);
  if (hit) return hit;
  if (tintCache.size >= TINT_CACHE_MAX) tintCache.clear();
  const w = Math.max(1, img.naturalWidth || img.width);
  const h = Math.max(1, img.naturalHeight || img.height);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error(`背景材质染色需要 2D canvas: ${name}`);
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = Math.max(0, Math.min(1, alpha));
  g.drawImage(img, 0, 0, w, h);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  tintCache.set(key, c);
  return c;
}

/**
 * 取/载入版面绘卷 plate；无 DOM 或加载失败均 reject（不 resolve null）。
 * @param {string} path
 * @returns {Promise<HTMLImageElement>}
 */
export function loadScenePlate(path) {
  if (!path) return Promise.reject(new Error('绘卷 plate 缺少路径'));
  return loadImage(path, '绘卷 plate');
}

/** 同步取已载入 plate（未就绪 null）；调用方必须按失败处理。 */
export function plateImage(path) {
  return loadedImage(path);
}
