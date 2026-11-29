/**
 * 写实弹幕贴图：加载 + 按弹色合成运行时 sprite（P0）
 *
 * 素材契约见 tools/bullet-assets/README.md：
 * - `<type>.avif`：灰度弹体（R=G=B）+ alpha 轮廓
 * - `<type>-hi.avif`：白色高光/自发光层 + alpha
 * - `talisman-seal.avif`：唯一保留彩色的叠加层（朱印）
 * - `halo.avif`：通用写实散景光晕（灰度 + alpha）
 *
 * 合成：halo×弹色 → body×弹色（multiply，保留明暗）→ seal（不 tint）→ hi（screen）。
 * 合成结果按 (type, 颜色, 擦弹态) 缓存；每帧每弹仍只有 1 次 drawImage。
 * 贴图未就绪 / `?bulletart=0` 时调用方回退旧程序化绘制，绝不阻塞游戏。
 */
export const BULLET_ART_DIR = 'assets/bullets/';

/** 调试预览用素材目录覆盖（?bulletartdir=.scratch/bullets-preview/），只影响本地自测 */
function readArtDir() {
  if (typeof location === 'undefined' || !location.search) return BULLET_ART_DIR;
  try {
    const dir = new URLSearchParams(location.search).get('bulletartdir');
    if (dir && /^[\w./-]+\/$/.test(dir) && !dir.includes('..')) return dir;
  } catch (_) { /* ignore */ }
  return BULLET_ART_DIR;
}

const ART_DIR = readArtDir();

/** 各弹种在版面逻辑坐标中的显示尺寸（长轴=local Y 的弹种给 w/h） */
export const BULLET_VISUAL = {
  dot: { w: 12, h: 12, halo: 30 },
  rice: { w: 9, h: 18, halo: 32 },
  talisman: { w: 13, h: 24, halo: 34 },
  medium: { w: 22, h: 22, halo: 42 },
  large: { w: 40, h: 40, halo: 76 },
  shot: { w: 12, h: 26, halo: 34 },
  option: { w: 16, h: 16, halo: 32 },
  bomb: { w: 50, h: 50, halo: 96 },
};

/** 内部合成倍率：显示尺寸 × SS 像素（截图/高 DPI 下仍清晰） */
const SS = 3;
/** halo 贴图与层缓存上限 */
const SPRITE_CACHE_MAX = 128;

/** @type {Record<string, {body: HTMLImageElement, hi: HTMLImageElement, seal?: HTMLImageElement}>} */
const layers = {};
let haloImg = null;
let loadPromise = null;
let loaded = false;

function readArtQuery() {
  if (typeof location === 'undefined' || !location.search) return true;
  try {
    return new URLSearchParams(location.search).get('bulletart') !== '0';
  } catch (_) {
    return true;
  }
}

let artEnabled = readArtQuery();

/** 是否用写实贴图（?bulletart=0 强制旧程序化外观，便于对照截图） */
export function bulletArtEnabled() {
  return artEnabled && loaded;
}

/** 有独立贴图文件的弹种（laser 不走圆形 sprite，单独 strip 合成） */
export const BULLET_ART_TYPES = ['dot', 'rice', 'talisman', 'medium', 'large', 'laser', 'shot', 'option', 'bomb'];

/** 所有待预载贴图路径（boot 进度/预热用；对照模式 ?bulletart=0 不请求） */
export function getBulletArtPaths() {
  if (!artEnabled) return [];
  const paths = [
    `${ART_DIR}halo.avif`,
    `${ART_DIR}talisman-seal.avif`,
  ];
  for (const type of BULLET_ART_TYPES) {
    paths.push(`${ART_DIR}${type}.avif`, `${ART_DIR}${type}-hi.avif`);
  }
  return paths;
}

function loadImg(src) {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      resolve(ok ? img : null);
    };
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    img.src = src;
  });
}

/**
 * 预载全部弹幕贴图；任一失败该弹种回退旧绘制。
 * 幂等：重复调用复用同一 Promise。
 */
export function preloadBulletArt() {
  if (!artEnabled) return Promise.resolve({});
  if (loadPromise) return loadPromise;
  const jobs = [];
  for (const type of BULLET_ART_TYPES) {
    layers[type] = {};
    jobs.push(loadImg(`${ART_DIR}${type}.avif`).then((img) => { if (img) layers[type].body = img; }));
    jobs.push(loadImg(`${ART_DIR}${type}-hi.avif`).then((img) => { if (img) layers[type].hi = img; }));
  }
  jobs.push(loadImg(`${ART_DIR}talisman-seal.avif`).then((img) => {
    if (layers.talisman) layers.talisman.seal = img;
  }));
  jobs.push(loadImg(`${ART_DIR}halo.avif`).then((img) => { haloImg = img; }));
  loadPromise = Promise.all(jobs).then(() => {
    loaded = true;
    return layers;
  });
  return loadPromise;
}

/** 测试/调试：当前已载入的弹种贴图 key */
export function getLoadedBulletArtTypes() {
  return Object.keys(layers).filter((t) => !!layers[t].body);
}

function canUse(type) {
  return typeof document !== 'undefined' && !!layers[type]?.body;
}

/* ========== 合成 ========== */

/**
 * 灰度层 → tint 后的离屏层（保留明暗：multiply；再用 alpha 复位轮廓）。
 * @returns {HTMLCanvasElement|null}
 */
function tintedLayer(img, w, h, color) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(img, 0, 0, w, h);
  if (color) {
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(img, 0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
  }
  return c;
}

/**
 * 弹体底衬：用贴图 alpha 作蒙版，填一层「中心亮 → 边缘主色」的发光渐变。
 * 目的：玻璃材质 body 会透出背景（3D 场景亮斑/横梁会从弹体里透出），
 * 底衬让弹幕保持足够不透明、颜色鲜明，同时保留 body 的明暗细节。
 * @returns {HTMLCanvasElement|null}
 */
function emissiveBase(img, w, h, color, color2) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(img, 0, 0, w, h);
  g.globalCompositeOperation = 'source-in';
  const grad = g.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.62);
  grad.addColorStop(0, highlightColor(color2));
  grad.addColorStop(0.32, color2 || '#ffffff');
  grad.addColorStop(0.7, color);
  grad.addColorStop(1, color);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  return c;
}

/**
 * 按弹种微调合成权重：金属类（rice）需要更高材质对比，纸/球类维持默认。
 * base=发光底衬 α；body=材质正常叠加 α；screen=材质 screen 提亮 α。
 */
const COMPOSE_ALPHA = {
  rice: { base: 0.55, body: 0.92, screen: 0.18 },
  talisman: { base: 0.8, body: 0.9, screen: 0.18 },
};
const COMPOSE_DEFAULT = { base: 0.62, body: 0.88, screen: 0.28 };

/** color2 → 高光色：向白偏移，避免高光被弹色染得过重 */
function highlightColor(color2) {
  const c = color2 || '#ffffff';
  if (c.length !== 7 || c[0] !== '#') return '#ffffff';
  const mix = (v) => Math.round(v + (255 - v) * 0.55);
  const r = mix(parseInt(c.slice(1, 3), 16));
  const g = mix(parseInt(c.slice(3, 5), 16));
  const b = mix(parseInt(c.slice(5, 7), 16));
  return `rgb(${r},${g},${b})`;
}

/**
 * 合成一枚弹的运行时贴图（含 halo）。
 * @param {string} type dot|rice|talisman|medium|large|shot|option|bomb
 * @param {string} color 弹体主色
 * @param {string} color2 高光色
 * @returns {{canvas: HTMLCanvasElement, pad: number, w: number, h: number}|null} pad/w/h 为逻辑 px
 */
export function buildBulletSprite(type, color, color2) {
  if (!canUse(type)) return null;
  const art = layers[type];
  const dims = BULLET_VISUAL[type];
  if (!dims) return null;
  const halo = dims.halo || 0;
  const pad = Math.max(0, (halo - Math.max(dims.w, dims.h)) / 2);
  const w = Math.ceil((dims.w + pad * 2) * SS);
  const h = Math.ceil((dims.h + pad * 2) * SS);
  if (w <= 0 || h <= 0 || w > 2048 || h > 2048) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;

  const bodyX = pad * SS;
  const bodyY = pad * SS;
  const bodyW = dims.w * SS;
  const bodyH = dims.h * SS;

  // 1) 写实光环（散景纹理 × 弹色）
  const haloImgSrc = haloImg;
  if (haloImgSrc && halo > 0) {
    const haloPx = Math.ceil(halo * SS);
    const layer = tintedLayer(haloImgSrc, haloPx, haloPx, color);
    if (layer) {
      // 光晕用加色，避免带 alpha 的暗部把背景压暗（贴图底片/杂色会显脏）
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.85;
      g.drawImage(layer, Math.round((w - haloPx) / 2), Math.round((h - haloPx) / 2));
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  }

  // 2) 弹体：不透明发光底衬 + 灰度材质（× 弹色）
  const bodyLayer = tintedLayer(art.body, Math.round(bodyW), Math.round(bodyH), color);
  if (!bodyLayer) return null;
  const baseLayer = emissiveBase(art.body, Math.round(bodyW), Math.round(bodyH), color, color2);
  const comp = COMPOSE_ALPHA[type] || COMPOSE_DEFAULT;
  if (baseLayer) {
    g.globalAlpha = comp.base;
    g.drawImage(baseLayer, bodyX, bodyY);
    g.globalAlpha = 1;
  }
  // 材质细节：正常叠加保留暗部层次，再用 screen 提亮，避免“平涂高光”
  g.globalAlpha = comp.body;
  g.drawImage(bodyLayer, bodyX, bodyY);
  g.globalAlpha = comp.screen;
  g.globalCompositeOperation = 'screen';
  g.drawImage(bodyLayer, bodyX, bodyY);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  // 3) 纸符朱印（唯一不 tint 的彩色层）
  if (type === 'talisman' && art.seal) {
    g.drawImage(art.seal, bodyX, bodyY, bodyW, bodyH);
  }

  // 4) 高光/自发光（screen 叠加）
  if (art.hi) {
    const hiLayer = tintedLayer(art.hi, Math.round(bodyW), Math.round(bodyH), highlightColor(color2));
    if (hiLayer) {
      g.globalCompositeOperation = 'screen';
      g.drawImage(hiLayer, bodyX, bodyY);
      g.globalCompositeOperation = 'source-over';
    }
  }
  return { canvas: c, pad, w: dims.w, h: dims.h };
}

/* ========== 激光（纵向 strip，绘制时按 laserLen 拉伸） ========== */

const LASER_VISUAL_W = 20;
const LASER_TEX_H = 640;
const laserCache = new Map();
const LASER_CACHE_MAX = 32;

/**
 * 合成激光 strip（body×弹色 + hi screen），高度固定，宽度按显示宽。
 * @returns {HTMLCanvasElement|null}
 */
export function buildLaserSprite(color, color2) {
  if (!canUse('laser')) return null;
  const art = layers.laser;
  const w = LASER_VISUAL_W * SS;
  const h = LASER_TEX_H;
  const key = `${color}|${color2}`;
  const hit = laserCache.get(key);
  if (hit) return hit;
  const bodyLayer = tintedLayer(art.body, w, h, color);
  if (!bodyLayer) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  const baseLayer = emissiveBase(art.body, w, h, color, color2);
  if (baseLayer) g.drawImage(baseLayer, 0, 0);
  // 激光只允许加色：透明画布上叠暗像素会在 3D 背景上形成“玻璃管黑边”
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = 0.85;
  g.drawImage(bodyLayer, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  if (art.hi) {
    const hiLayer = tintedLayer(art.hi, w, h, highlightColor(color2));
    if (hiLayer) {
      g.globalCompositeOperation = 'screen';
      g.drawImage(hiLayer, 0, 0);
      g.globalCompositeOperation = 'source-over';
    }
  }
  if (laserCache.size >= LASER_CACHE_MAX) laserCache.delete(laserCache.keys().next().value);
  laserCache.set(key, c);
  return c;
}

/** 激光绘制宽度（逻辑 px） */
export function laserVisualWidth(b) {
  // 光束读感：核心保持细，外沿 haze 需要比原程序化光束更宽
  return Math.max(20, (b.w || 10) * 1.8);
}

/* ========== 缓存（按 type|color|color2|graze；与旧 sprite 缓存同法） ========== */

const spriteCache = new Map();

/** 取（并缓存）合成 sprite；未载入/禁用时返回 null 由调用方回退 */
export function bulletSprite(type, color, color2) {
  if (!bulletArtEnabled() || !canUse(type)) return null;
  const key = `${type}|${color}|${color2 || '#fff'}`;
  let entry = spriteCache.get(key);
  if (entry === undefined) {
    entry = buildBulletSprite(type, color, color2) || null;
    if (entry) {
      if (spriteCache.size >= SPRITE_CACHE_MAX) spriteCache.delete(spriteCache.keys().next().value);
      spriteCache.set(key, entry);
    }
  }
  return entry;
}

/** 清空合成缓存（热更新/测试用；正常游戏无需调用） */
export function clearBulletArtCache() {
  spriteCache.clear();
  laserCache.clear();
}

/** 调试：sprite 缓存条目数 */
export function bulletArtCacheSize() {
  return spriteCache.size + laserCache.size;
}
