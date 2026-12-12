/** 3D 舞台：照片 PBR、绘卷表面、程序化水面法线、环境光与共享纹理。 */
import { THREE } from './threeLoader.js';
import { loadImage, loadedImage, plateImage, getMaterialImage, getTintedMaterial } from './assets.js';
import { PLAYFIELD_BG_TEX } from '../bgModes.js';

/** 确定性随机 [0,1) */
export function hash01(n) {
  let x = (Math.imul((n | 0) + 0x9e3779b9, 0x85ebca6b) ^ 0x27d4eb2f) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** 区间随机 */
export function rr(seed, min, max) {
  return min + hash01(seed) * (max - min);
}

// ===========================================================================
// 0. 材质贴图工具（噪声 / 高度场烘焙；仅程序化水面法线使用）
// ===========================================================================

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** 二维值噪声（确定性），返回 Float32Array 0..1 */
function valueNoise(w, h, seed, cells, octaves = 4, persistence = 0.55) {
  const out = new Float32Array(w * h);
  const rand = (ix, iy, s) => hash01((ix * 73856093) ^ (iy * 19349663) ^ (s * 83492791));
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let o = 0; o < octaves; o++) {
    const cell = Math.max(1, Math.floor(cells * Math.pow(2, o)));
    const amp = Math.pow(persistence, o);
    const gw = cell + 1;
    const gy = cell + 1;
    const grid = new Float32Array(gw * gy);
    for (let y = 0; y < gy; y++) {
      for (let x = 0; x < gw; x++) grid[y * gw + x] = rand(x, y, seed + o * 977);
    }
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * cell;
      const y0 = Math.min(cell - 1, fy | 0);
      const y1 = y0 + 1;
      const ty = smooth(fy - y0);
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * cell;
        const x0 = Math.min(cell - 1, fx | 0);
        const x1 = x0 + 1;
        const tx = smooth(fx - x0);
        const a = grid[y0 * gw + x0] * (1 - tx) + grid[y0 * gw + x1] * tx;
        const b = grid[y1 * gw + x0] * (1 - tx) + grid[y1 * gw + x1] * tx;
        out[y * w + x] += (a * (1 - ty) + b * ty) * amp;
      }
    }
  }
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < out.length; i++) {
    if (out[i] < min) min = out[i];
    if (out[i] > max) max = out[i];
  }
  const inv = max > min ? 1 / (max - min) : 1;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - min) * inv;
  return out;
}

/** 高度场 → 切线空间法线贴图（RGBA） */
function heightToNormal(height, w, h, strength = 2.2) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = height[y * w + ((x - 1 + w) % w)];
      const r = height[y * w + ((x + 1) % w)];
      const u = height[((y - 1 + h) % h) * w + x];
      const d = height[((y + 1) % h) * w + x];
      let nx = (l - r) * strength;
      let ny = (u - d) * strength;
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const i = (y * w + x) * 4;
      data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  return data;
}

function canvasTexture(canvas, repeat = 1, srgb = false) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (srgb && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const MATERIAL_TEXTURE_CACHE = new Map();

// 真实照片每类必须同时具备三个通道，水面法线独立生成。
const PHOTO_KINDS = {
  wood: { repeat: 2, metal: 0 },
  lacquer: { repeat: 3, metal: 0.15, normalScale: 0.9 },
  stone: { repeat: 2, metal: 0.02 },
  granite: { repeat: 2, metal: 0.02 },
  metal: { repeat: 2, metal: 0.92 },
  rust: { repeat: 3, metal: 0.55 },
  gold: { repeat: 2, metal: 1 },
  asphalt: { repeat: 4, metal: 0.05 },
  paper: { repeat: 2, metal: 0 },
  ceramic: { repeat: 2, metal: 0.05, normalScale: 0.8 },
  glass: { repeat: 3, metal: 0, normalScale: 0.3 },
  fabric: { repeat: 3, metal: 0 },
};

function photoPath(kind, map) {
  return `assets/bg/tex/${kind}-${map}.avif`;
}

/** 启动预载：每张图只请求一次；任一失败直接拒绝，不发布残缺的纹理组。 */
export function preloadMaterialTextures() {
  return Promise.all(Object.keys(PHOTO_KINDS).map(async (kind) => {
    await Promise.all(['albedo', 'normal', 'rough'].map((map) => (
      loadImage(photoPath(kind, map), 'PBR 贴图')
    )));
  }));
}

function imageTexture(img, repeat, srgb) {
  const tex = new THREE.Texture(img);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (srgb && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function photoTextureSet(kind) {
  if (!Object.hasOwn(PHOTO_KINDS, kind)) throw new Error(`未知材质类型: ${kind}`);
  const albedo = loadedImage(photoPath(kind, 'albedo'));
  const normal = loadedImage(photoPath(kind, 'normal'));
  const rough = loadedImage(photoPath(kind, 'rough'));
  if (!albedo || !normal || !rough) throw new Error(`PBR 材质未预载完成: ${kind}`);
  const { repeat, metal, normalScale = 1 } = PHOTO_KINDS[kind];
  return {
    map: imageTexture(albedo, repeat, true),
    normalMap: imageTexture(normal, repeat, false),
    roughnessMap: imageTexture(rough, repeat, false),
    metalness: metal,
    normalScale,
    photo: true,
  };
}

function disposeTextureSet(set) {
  set?.map?.dispose?.();
  set?.normalMap?.dispose?.();
  set?.roughnessMap?.dispose?.();
}

/** 程序化水面法线（动画水面例外：`waterFloor` 逐帧滚动 offset）。 */
function buildWaterTextureSet() {
  const S = 256;
  const height = valueNoise(S, S, 113, 9, 5, 0.58);
  const normal = makeCanvas(S, S);
  const nc = normal.getContext('2d');
  const nData = nc.createImageData(S, S);
  nData.data.set(heightToNormal(height, S, S, 2.2));
  nc.putImageData(nData, 0, 0);
  return {
    map: null,
    normalMap: canvasTexture(normal, 4, false),
    roughnessMap: null,
    metalness: 0.28,
    normalScale: 1,
    photo: false,
  };
}

/**
 * 取某类材质的三张贴图（缓存；同 kind 共享）。
 * 12 类照片 kind 必须已预载，否则 throw；water 走程序化法线（动画水面例外）。
 */
export function materialTextureSet(kind = 'stone') {
  const cached = MATERIAL_TEXTURE_CACHE.get(kind);
  if (cached) return cached;
  const set = kind === 'water' ? buildWaterTextureSet() : photoTextureSet(kind);
  MATERIAL_TEXTURE_CACHE.set(kind, set);
  return set;
}

/** PBR 材质：使用已预载的真实照片 albedo/normal/roughness（未就绪即 throw）；envMapIntensity 打开 IBL 反应 */
export function pbr(color, opts = {}) {
  const kind = opts.kind || 'stone';
  const tex = materialTextureSet(kind);
  const mat = new THREE.MeshStandardMaterial({
    color,
    map: opts.map !== undefined ? opts.map : tex.map,
    normalMap: opts.normalMap !== undefined ? opts.normalMap : tex.normalMap,
    roughnessMap: opts.roughnessMap !== undefined ? opts.roughnessMap : tex.roughnessMap,
    roughness: opts.roughness ?? 1,
    metalness: opts.metalness ?? tex.metalness,
    envMapIntensity: opts.envMapIntensity ?? 0.9,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    flatShading: !!opts.flatShading,
  });
  const normalScale = opts.normalScale ?? tex.normalScale;
  if (normalScale) mat.normalScale = new THREE.Vector2(normalScale, normalScale);
  return mat;
}

/** 发光材质（招牌/霓虹；交给 bloom 处理） */
export function emissive(color, intensity = 1.6) {
  return new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.4,
    metalness: 0,
    toneMapped: false,
  });
}

/** 玻璃/宝瓶（物理材质；transmission 在小屏可接受） */
export function glass(color, opts = {}) {
  const tex = opts.normalMap === undefined && !opts.noMaps ? materialTextureSet('glass') : null;
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: opts.roughness ?? 0.06,
    transmission: opts.transmission ?? 0.82,
    thickness: opts.thickness ?? 0.6,
    ior: opts.ior ?? 1.45,
    transparent: true,
    opacity: 1,
    envMapIntensity: opts.envMapIntensity ?? 1.3,
    clearcoat: opts.clearcoat ?? 0.6,
    clearcoatRoughness: 0.1,
    attenuationColor: opts.attenuationColor,
    attenuationDistance: opts.attenuationDistance ?? 2,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: false,
    normalMap: opts.normalMap !== undefined ? opts.normalMap : tex?.normalMap ?? null,
    normalScale: new THREE.Vector2(opts.normalScale ?? 0.25, opts.normalScale ?? 0.25),
  });
}

export function basic(color, opts = {}) {
  const { fog = true, transparent = false, opacity = 1, ...rest } = opts;
  return new THREE.MeshBasicMaterial({ color, fog, transparent, opacity, ...rest });
}

// ===========================================================================
// 1. 素材（既有 PD 绘卷/材质）与纹理
// ===========================================================================

const plateTexCache = new Map();
const matTexCache = new Map();

function texFromImage(img) {
  const tex = new THREE.CanvasTexture(img);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

/** 版面绘卷 plate 纹理（共享缓存，不要 dispose） */
export function plateTexture(mode) {
  const path = PLAYFIELD_BG_TEX[mode];
  if (!path) throw new Error(`未知背景 mode: ${String(mode)}`);
  if (plateTexCache.has(path)) return plateTexCache.get(path);
  const img = plateImage(path);
  if (!img) throw new Error(`绘卷 plate 未预载: ${path}`);
  const tex = texFromImage(img);
  plateTexCache.set(path, tex);
  return tex;
}

/** 材质纹理（共享缓存，不要 dispose）；color 传入时取染色版 */
export function matTexture(name, color = null) {
  const key = color ? `${name}|${color}` : name;
  if (matTexCache.has(key)) return matTexCache.get(key);
  const img = color ? getTintedMaterial(name, color, 0.85) : getMaterialImage(name);
  if (!img) throw new Error(`背景材质未预载: ${name}`);
  const tex = texFromImage(img);
  matTexCache.set(key, tex);
  return tex;
}

/** 裁切一份贴图（超现实拼贴用；返回的克隆纹理由调用方负责释放） */
export function cropTexture(texture, sx, sy, sw, sh) {
  if (!texture) throw new Error('绘卷裁片缺少源纹理');
  const t = texture.clone();
  t.needsUpdate = true;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.repeat.set(sw, sh);
  t.offset.set(sx, sy);
  return t;
}

/** 悬浮尘埃 / 花瓣 / 雨（Points，带软圆贴图，参与 bloom） */
let POINT_TEXTURE = null;
export function pointTexture() {
  if (POINT_TEXTURE) return POINT_TEXTURE;
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  POINT_TEXTURE = new THREE.CanvasTexture(c);
  return POINT_TEXTURE;
}

export function disposeTextureCache() {
  POINT_TEXTURE?.dispose();
  POINT_TEXTURE = null;
  for (const tex of plateTexCache.values()) tex?.dispose?.();
  for (const tex of matTexCache.values()) tex?.dispose?.();
  plateTexCache.clear();
  matTexCache.clear();
  for (const set of MATERIAL_TEXTURE_CACHE.values()) disposeTextureSet(set);
  MATERIAL_TEXTURE_CACHE.clear();
}

/** 释放某 renderer 的 PMREM 生成器与全局 IBL 环境缓存（Stage3D dispose 时调用） */
export function disposeEnvironment(renderer) {
  try {
    const pm = pmremGeneratorCache.get(renderer);
    pm?.dispose?.();
    pmremGeneratorCache.delete(renderer);
  } catch (err) {
    /* ignore */
  }
  for (const rec of ENV_CACHE.values()) {
    try {
      rec.rt?.dispose?.();
      rec.background?.dispose?.();
    } catch (err) {
      /* ignore */
    }
  }
  ENV_CACHE.clear();
}

// ===========================================================================
// 2. 环境光照（IBL）与超现实天空
// ===========================================================================

const ENV_CACHE = new Map();
const pmremGeneratorCache = new WeakMap();

function envCanvas(palette, opts = {}) {
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const top = '#' + (palette.skyTop >>> 0).toString(16).padStart(6, '0');
  const bot = '#' + (palette.skyBot >>> 0).toString(16).padStart(6, '0');
  const glow = '#' + (palette.glow >>> 0).toString(16).padStart(6, '0');
  const fog = '#' + (palette.fog >>> 0).toString(16).padStart(6, '0');
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, top);
  grad.addColorStop(0.45, bot);
  grad.addColorStop(0.52, fog);
  grad.addColorStop(0.58, '#050506');
  grad.addColorStop(1, '#030304');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // 天体（超现实：巨大月亮/多重月）
  const moonCount = opts.moons === undefined ? 2 : opts.moons;
  for (let i = 0; i < moonCount; i++) {
    const mx = (0.16 + i * 0.33 + (hash01(i * 11 + 3) - 0.5) * 0.1) * W;
    const my = (0.16 + (hash01(i * 13 + 5) - 0.5) * 0.08) * H;
    const mr = (opts.moonR ?? 0.1) * W * (0.7 + hash01(i * 17) * 0.7);
    const mg = g.createRadialGradient(mx, my, mr * 0.2, mx, my, mr * 3.6);
    mg.addColorStop(0, glow);
    mg.addColorStop(0.25, fog);
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.55;
    g.fillStyle = mg;
    g.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    g.globalAlpha = 0.9;
    g.fillStyle = glow;
    g.beginPath();
    g.arc(mx, my, mr, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 0.25;
    g.fillStyle = '#000';
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.arc(mx + (hash01(i * 31 + k) - 0.5) * mr * 1.2, my + (hash01(i * 37 + k) - 0.5) * mr * 1.2, mr * (0.1 + hash01(i * 41 + k) * 0.14), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  // 云带（多层值噪声）
  const noise = valueNoise(256, 128, 991 + (opts.cloudSeed || 0), 5, 4, 0.6);
  const img = g.getImageData(0, 0, W, H);
  for (let y = 0; y < H * 0.3; y++) {
    for (let x = 0; x < W; x++) {
      const ny = (y / H) * 128;
      const nx = (x / W) * 256;
      const n = noise[((ny | 0) % 128) * 256 + ((nx | 0) % 256)];
      if (n > 0.6) {
        const i = (y * W + x) * 4;
        const a = (n - 0.6) * 1.6;
        img.data[i] = Math.min(255, img.data[i] + a * 40);
        img.data[i + 1] = Math.min(255, img.data[i + 1] + a * 36);
        img.data[i + 2] = Math.min(255, img.data[i + 2] + a * 34);
      }
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/**
 * 每 mode 生成/复用 IBL 环境（PMREM）与背景 equirect。
 * @param {THREE.WebGLRenderer} renderer
 * @param {string} key 唯一 key（通常 mode，可加质量后缀）
 * @param {object} palette
 */
export function environment(renderer, key, palette) {
  if (ENV_CACHE.has(key)) return ENV_CACHE.get(key);
  if (!pmremGeneratorCache.has(renderer)) pmremGeneratorCache.set(renderer, new THREE.PMREMGenerator(renderer));
  const pmrem = pmremGeneratorCache.get(renderer);
  const canvas = envCanvas(palette);
  const equirect = canvasTexture(canvas, 1, true);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.generateMipmaps = false;
  equirect.minFilter = THREE.LinearFilter;
  // PMREM 输出是 WebGLRenderTarget：真正分配显存的是 RT（envMap 只是它的 texture，
  // 单独 dispose 该 texture 对 RT 是 no-op），所以缓存里必须同时保存 RT 才能释放。
  let rt;
  try {
    rt = pmrem.fromEquirectangular(equirect);
  } catch (err) {
    equirect.dispose();
    throw err;
  }
  const rec = { envMap: rt.texture, background: equirect, rt };
  // 缓存上限：保留最近 3 个（场景切换不频繁，且切换时可释放旧的）
  if (ENV_CACHE.size >= 3) {
    const first = ENV_CACHE.keys().next().value;
    const old = ENV_CACHE.get(first);
    ENV_CACHE.delete(first);
    old?.rt?.dispose?.();
    old?.background?.dispose?.();
  }
  ENV_CACHE.set(key, rec);
  return rec;
}
