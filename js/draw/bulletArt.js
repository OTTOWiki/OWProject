/**
 * 写实弹幕贴图：加载 + 按弹色合成运行时 sprite。
 *
 * 素材契约见 tools/bullet-assets/README.md：
 * - `<type>.avif`：灰度弹体（R=G=B）+ alpha 轮廓
 * - `<type>-hi.avif`：白色高光/自发光层 + alpha
 * - `talisman-seal.avif`：唯一保留彩色的叠加层（朱印）
 * - `halo.avif`：通用写实散景光晕（灰度 + alpha）
 *
 * 合成：halo×弹色 → body×弹色（multiply，保留明暗）→ seal（不 tint）→ hi（screen）。
 * 合成结果按 (type, 颜色, 擦弹态) 缓存；每帧每弹仍只有 1 次 drawImage。
 *
 * 预载契约：`preloadBulletArt()` 要求全部 20 个贴图成功；任一失败即 reject，
 * 启动流程按「启动失败」处理并可重试。绘制期贴图未就绪直接 throw，
 * 不再回退程序化绘制（无静默降级）。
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

/** w/h 为弹体美术尺寸；baseW/baseH 为默认 Bullet 的局部绘制尺寸（米弹长轴 w 沿 Y）。 */
export const BULLET_VISUAL = {
  dot: { w: 12, h: 12, halo: 30, baseW: 8, baseH: 8 },
  rice: { w: 9, h: 18, halo: 32, baseW: 6, baseH: 12 },
  talisman: { w: 13, h: 24, halo: 34, baseW: 16, baseH: 8 },
  medium: { w: 22, h: 22, halo: 42, baseW: 16, baseH: 16 },
  large: { w: 40, h: 40, halo: 76, baseW: 32, baseH: 32 },
  shot: { w: 12, h: 26, halo: 34, baseW: 10, baseH: 22 },
  option: { w: 16, h: 16, halo: 32, baseW: 12, baseH: 12 },
  bomb: { w: 50, h: 50, halo: 96, baseW: 40, baseH: 40 },
};

/** 内部合成倍率：显示尺寸 × SS 像素（截图/高 DPI 下仍清晰） */
const SS = 3;
/** halo 贴图与层缓存上限 */
const SPRITE_CACHE_MAX = 128;

/** @type {Record<string, {body?: HTMLImageElement, hi?: HTMLImageElement, seal?: HTMLImageElement}>} */
let layers = {};
let haloImg = null;
let loadPromise = null;
let loaded = false;

/** 有独立贴图文件的弹种（laser 不走圆形 sprite，单独 strip 合成） */
export const BULLET_ART_TYPES = ['dot', 'rice', 'talisman', 'medium', 'large', 'laser', 'shot', 'option', 'bomb'];

/** 所有必需贴图路径（固定 20 条；启动预载必须全部成功） */
export function getBulletArtPaths() {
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
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error(`Image API 不可用，无法加载弹幕贴图: ${src}`));
      return;
    }
    const img = new Image();
    let done = false;
    const finish = (ok, error = null) => {
      if (done) return;
      done = true;
      if (ok) resolve(img);
      else reject(error || new Error(`弹幕贴图加载失败: ${src}`));
    };
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    try {
      img.src = src;
    } catch (error) {
      finish(false, error);
    }
  });
}

/** 重置预载状态，使失败后可以重试（下一次 preloadBulletArt 会重新请求全部贴图） */
function resetArtState() {
  layers = {};
  haloImg = null;
  loaded = false;
  loadPromise = null;
  spriteCache.clear();
  laserCache.clear();
}

/** 缺失的必需贴图路径（body/hi/halo/seal 任一缺失都算失败） */
function collectMissing() {
  const missing = [];
  for (const type of BULLET_ART_TYPES) {
    const art = layers[type];
    if (!art?.body) missing.push(`${ART_DIR}${type}.avif`);
    if (!art?.hi) missing.push(`${ART_DIR}${type}-hi.avif`);
  }
  if (!layers.talisman?.seal) missing.push(`${ART_DIR}talisman-seal.avif`);
  if (!haloImg) missing.push(`${ART_DIR}halo.avif`);
  return missing;
}

/**
 * 预载全部弹幕贴图；任一失败该次预载 reject（错误信息含缺失路径），
 * 失败后重置状态，可再次调用重试。
 * @returns {Promise<void>}
 */
export function preloadBulletArt() {
  if (loadPromise) return loadPromise;
  resetArtState();
  const failed = [];
  const jobs = [];
  const track = (src, assign) => jobs.push(loadImg(src).then(assign, (error) => {
    failed.push({ src, error });
  }));
  for (const type of BULLET_ART_TYPES) {
    layers[type] = {};
    track(`${ART_DIR}${type}.avif`, (img) => { layers[type].body = img; });
    track(`${ART_DIR}${type}-hi.avif`, (img) => { layers[type].hi = img; });
  }
  track(`${ART_DIR}talisman-seal.avif`, (img) => { layers.talisman.seal = img; });
  track(`${ART_DIR}halo.avif`, (img) => { haloImg = img; });
  loadPromise = Promise.all(jobs).then(() => {
    const missing = collectMissing();
    const failedPaths = failed.map((item) => item.src);
    const list = [...new Set([...failedPaths, ...missing])];
    if (list.length) {
      throw new Error(`弹幕贴图预载失败（${list.length} 项）：${list.join('、')}`);
    }
    loaded = true;
  }).catch((error) => {
    resetArtState();
    throw error;
  });
  return loadPromise;
}

/** 取弹种贴图；未就绪直接 throw（启动预载必须成功） */
function requireArt(type) {
  const art = loaded ? layers[type] : null;
  if (!art?.body) {
    throw new Error(`弹幕贴图未就绪: ${type}（${ART_DIR}${type}.avif）；启动预载必须成功`);
  }
  return art;
}

/** 创建离屏 canvas；无 canvas/2d 环境直接 throw（不降级） */
function createCanvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) {
    throw new Error('弹幕贴图合成需要 canvas/document 环境');
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('弹幕贴图合成失败：canvas 2d 上下文不可用');
  return { c, g };
}

/* ========== 合成 ========== */

/**
 * 灰度层 → tint 后的离屏层（保留明暗：multiply；再用 alpha 复位轮廓）。
 * @returns {HTMLCanvasElement}
 */
function tintedLayer(img, w, h, color) {
  const { c, g } = createCanvas(w, h);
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
 * @returns {HTMLCanvasElement}
 */
function emissiveBase(img, w, h, color, color2) {
  const { c, g } = createCanvas(w, h);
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
 * @returns {{canvas: HTMLCanvasElement, pad: number, w: number, h: number, scaleX: number, scaleY: number}}
 * pad/w/h 为默认美术逻辑 px，scaleX/Y 为含光晕的整图相对实例局部尺寸的倍率。
 */
function buildBulletSprite(type, color, color2) {
  const art = requireArt(type);
  const dims = BULLET_VISUAL[type];
  if (!dims) throw new Error(`未登记弹种视觉尺寸: ${type}`);
  const halo = dims.halo || 0;
  const pad = Math.max(0, (halo - Math.max(dims.w, dims.h)) / 2);
  const w = Math.ceil((dims.w + pad * 2) * SS);
  const h = Math.ceil((dims.h + pad * 2) * SS);
  if (w <= 0 || h <= 0 || w > 2048 || h > 2048) {
    throw new Error(`弹幕贴图尺寸非法: ${type} ${w}x${h}`);
  }
  const { c, g } = createCanvas(w, h);

  const bodyX = pad * SS;
  const bodyY = pad * SS;
  const bodyW = dims.w * SS;
  const bodyH = dims.h * SS;

  // 1) 写实光环（散景纹理 × 弹色）
  if (halo > 0) {
    if (!haloImg) throw new Error(`弹幕 halo 贴图未就绪: ${ART_DIR}halo.avif`);
    const haloPx = Math.ceil(halo * SS);
    const layer = tintedLayer(haloImg, haloPx, haloPx, color);
    // 光晕用加色，避免带 alpha 的暗部把背景压暗（贴图底片/杂色会显脏）
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.85;
    g.drawImage(layer, Math.round((w - haloPx) / 2), Math.round((h - haloPx) / 2));
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  // 2) 弹体：不透明发光底衬 + 灰度材质（× 弹色）
  const bodyLayer = tintedLayer(art.body, Math.round(bodyW), Math.round(bodyH), color);
  const baseLayer = emissiveBase(art.body, Math.round(bodyW), Math.round(bodyH), color, color2);
  const comp = COMPOSE_ALPHA[type] || COMPOSE_DEFAULT;
  g.globalAlpha = comp.base;
  g.drawImage(baseLayer, bodyX, bodyY);
  g.globalAlpha = 1;
  // 材质细节：正常叠加保留暗部层次，再用 screen 提亮，避免“平涂高光”
  g.globalAlpha = comp.body;
  g.drawImage(bodyLayer, bodyX, bodyY);
  g.globalAlpha = comp.screen;
  g.globalCompositeOperation = 'screen';
  g.drawImage(bodyLayer, bodyX, bodyY);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  // 3) 纸符朱印（唯一不 tint 的彩色层）
  if (type === 'talisman') {
    if (!art.seal) throw new Error(`符弹朱印贴图未就绪: ${ART_DIR}talisman-seal.avif`);
    g.drawImage(art.seal, bodyX, bodyY, bodyW, bodyH);
  }

  // 4) 高光/自发光（screen 叠加）
  if (art.hi) {
    const hiLayer = tintedLayer(art.hi, Math.round(bodyW), Math.round(bodyH), highlightColor(color2));
    g.globalCompositeOperation = 'screen';
    g.drawImage(hiLayer, bodyX, bodyY);
    g.globalCompositeOperation = 'source-over';
  }
  // 缓存默认贴图及其倍率，不按实例宽高重复合成。
  return {
    canvas: c, pad, w: dims.w, h: dims.h,
    scaleX: (dims.w + pad * 2) / dims.baseW,
    scaleY: (dims.h + pad * 2) / dims.baseH,
  };
}

/* ========== 激光（纵向 strip，绘制时按 laserLen 拉伸） ========== */

const LASER_VISUAL_W = 20;
const LASER_TEX_H = 640;
const laserCache = new Map();
const LASER_CACHE_MAX = 32;

/**
 * 合成激光 strip（body×弹色 + hi screen），高度固定，宽度按显示宽。
 * @returns {HTMLCanvasElement}
 */
export function buildLaserSprite(color, color2) {
  const art = requireArt('laser');
  const w = LASER_VISUAL_W * SS;
  const h = LASER_TEX_H;
  const key = `${color}|${color2}`;
  const hit = laserCache.get(key);
  if (hit) return hit;
  const bodyLayer = tintedLayer(art.body, w, h, color);
  const { c, g } = createCanvas(w, h);
  const baseLayer = emissiveBase(art.body, w, h, color, color2);
  g.drawImage(baseLayer, 0, 0);
  // 激光只允许加色：透明画布上叠暗像素会在 3D 背景上形成“玻璃管黑边”
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = 0.85;
  g.drawImage(bodyLayer, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  if (art.hi) {
    const hiLayer = tintedLayer(art.hi, w, h, highlightColor(color2));
    g.globalCompositeOperation = 'screen';
    g.drawImage(hiLayer, 0, 0);
    g.globalCompositeOperation = 'source-over';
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

/* ========== 缓存（按 type|color|color2；与合成逻辑同法） ========== */

const spriteCache = new Map();

/** 取（并缓存）合成 sprite；贴图未就绪/合成失败直接 throw */
export function bulletSprite(type, color, color2) {
  const key = `${type}|${color}|${color2 || '#fff'}`;
  let entry = spriteCache.get(key);
  if (entry === undefined) {
    entry = buildBulletSprite(type, color, color2);
    if (spriteCache.size >= SPRITE_CACHE_MAX) spriteCache.delete(spriteCache.keys().next().value);
    spriteCache.set(key, entry);
  }
  return entry;
}
