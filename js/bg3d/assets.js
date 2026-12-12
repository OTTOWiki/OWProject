/**
 * 3D 舞台共享素材：版面绘卷 plate 与既有 PD 材质图（金箔/和纸/墨晕/剪影）。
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

/** @type {Map<string, {img: HTMLImageElement|null, promise: Promise<HTMLImageElement>|null}>} */
const materialStates = new Map();

/**
 * 载入单张 mat 素材；无 DOM 或加载失败均 reject（不 resolve null）。
 * @param {string} name
 * @returns {Promise<HTMLImageElement>}
 */
export function loadMaterial(name) {
  const meta = MATERIALS[name];
  if (!meta) return Promise.reject(new Error(`未知背景材质: ${name}`));
  const rec = materialStates.get(name);
  if (rec) return rec.promise;
  const state = { img: null, promise: null };
  if (!canUseDom()) {
    state.promise = Promise.reject(new Error(`背景材质加载需要 DOM 环境: ${meta.path}`));
    materialStates.set(name, state);
    return state.promise;
  }
  state.promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      state.img = img;
      resolve(img);
    };
    img.onerror = () => reject(new Error(`背景材质加载失败: ${meta.path}`));
    img.src = meta.path;
  });
  materialStates.set(name, state);
  return state.promise;
}

/** 预载全部 mat 素材；任一失败即 reject。 */
export function preloadMaterials() {
  return Promise.all(MATERIAL_NAMES.map((n) => loadMaterial(n)));
}

/** 同步取已就绪素材；未就绪返回 null（调用方必须按失败处理）。 */
export function getMaterialImage(name) {
  return materialStates.get(name)?.img || null;
}

/** @type {Map<string, HTMLCanvasElement>} */
const tintCache = new Map();
const TINT_CACHE_MAX = 96;

/** 清空染色缓存（释放/重建时调用） */
export function clearMaterialTintCache() {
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

/** @type {Map<string, {img: HTMLImageElement|null, promise: Promise<HTMLImageElement>|null}>} */
const plateCache = new Map();

/**
 * 取/载入版面绘卷 plate；无 DOM 或加载失败均 reject（不 resolve null）。
 * @param {string} path
 * @returns {Promise<HTMLImageElement>}
 */
export function loadScenePlate(path) {
  if (!path) return Promise.reject(new Error('绘卷 plate 缺少路径'));
  const cached = plateCache.get(path);
  if (cached) return cached.promise;
  const rec = { img: null, promise: null };
  if (!canUseDom()) {
    rec.promise = Promise.reject(new Error(`绘卷 plate 加载需要 DOM 环境: ${path}`));
    plateCache.set(path, rec);
    return rec.promise;
  }
  rec.promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      rec.img = img;
      resolve(img);
    };
    img.onerror = () => reject(new Error(`绘卷 plate 加载失败: ${path}`));
    img.src = path;
  });
  plateCache.set(path, rec);
  return rec.promise;
}

/** 同步取已载入 plate（未就绪 null）；调用方必须按失败处理。 */
export function plateImage(path) {
  return plateCache.get(path)?.img || null;
}
