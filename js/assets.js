/**
 * 东方风格美术资源（原创立绘，非 Team Shanghai Alice 官方素材）
 *
 * 立绘策略（T18）：
 * - PORTRAIT_PATHS：仅登记**已有真实立绘**的说话人；未登记 → 对话不显示立绘（隐藏，不借图）
 * - PORTRAIT_HIDDEN_OK：明确「无立绘也正常」的说话人（系统/旁白/尚无美术的 Boss 等）
 * - 禁止把 A 角色的路径挂到 B 角色名下（缺图就缺，别顶替）
 *
 * 预载契约：`getAssetPaths()` 是玩家可见界面图片的必需清单（立绘 + CSS 底材/装饰 +
 * 倾向条底衬 + 场景转场遮罩）。`preloadArtAssets()` 任一失败即 reject（错误含失败路径），
 * 启动流程按「启动失败」处理；失败后重置状态可重试。不存在「缺图就纯色/隐藏」的静默兜底。
 */

/** 已有立绘文件的说话人 → 路径 */
export const PORTRAIT_PATHS = {
  饮泉思源: 'assets/portraits/yinquan.avif',
  誓约沙玛: 'assets/portraits/shama.avif',
  爱丽丝: 'assets/portraits/alice.avif',
  Icebin: 'assets/portraits/icebin.avif',
  '大宗关不是·互然雏': 'assets/portraits/dazong.avif',
  大宗关: 'assets/portraits/dazong.avif',
  '全域巡查姬·404': 'assets/portraits/patrol.avif',
  巡查姬: 'assets/portraits/patrol.avif',
};

/**
 * 允许无立绘的说话人（对话时隐藏 portrait，不算遗漏）
 * 新增角色对话时：有图 → 进 PORTRAIT_PATHS；暂无图 → 进本表，勿借他人立绘
 */
export const PORTRAIT_HIDDEN_OK = new Set([
  '系统',
  '旁白',
  '门百梁',
  '一美个',
  '赌人时尚',
  '棍电噢哆',
  '拉斯特神炫',
  'van♂',
  'van♂分身',
  'blkf姉貴',
  '壹隻憂鬱臺灣烏龜blkf',
  '骯髒變態囓齒blkf兄',
  '尋釁兄貴',
]);

const IMG_CACHE = new Map();

export function loadImage(src) {
  if (typeof Image === 'undefined') return null;
  if (IMG_CACHE.has(src)) return IMG_CACHE.get(src);
  const img = new Image();
  img.src = src;
  IMG_CACHE.set(src, img);
  return img;
}

let preloadPromise = null;

/**
 * 预载全部玩家可见界面图片；任一失败即 reject（错误信息含失败路径），
 * 失败后重置缓存与状态，可再次调用重试。
 * @returns {Promise<void>}
 */
export function preloadArtAssets() {
  if (preloadPromise) return preloadPromise;
  const jobs = getAssetPaths().map((src) => new Promise((resolve) => {
    const img = loadImage(src);
    if (!img) {
      resolve(src);
      return;
    }
    if (img.complete) {
      // 已 complete：位图看自然尺寸；SVG（player-placeholder）可能无固有尺寸，
      // 用 decode 判定成功/失败（不支持 decode 时按扩展名兜底，404 由第一阶段事件捕获）。
      if (img.naturalWidth) {
        resolve(null);
      } else if (typeof img.decode === 'function') {
        img.decode().then(() => resolve(null), () => resolve(src));
      } else {
        resolve(src.endsWith('.svg') ? null : src);
      }
      return;
    }
    img.addEventListener('load', () => resolve(null), { once: true });
    img.addEventListener('error', () => resolve(src), { once: true });
  }));
  preloadPromise = Promise.all(jobs).then((results) => {
    const failed = [...new Set(results.filter(Boolean))];
    if (failed.length) {
      throw new Error(`界面图片预载失败（${failed.length} 项）：${failed.join('、')}`);
    }
  }).catch((error) => {
    preloadPromise = null;
    IMG_CACHE.clear();
    throw error;
  });
  return preloadPromise;
}

/**
 * @param {string} name 对话说话人
 * @returns {string|null} 立绘路径；无则 null（UI 应隐藏图）
 */
export function portraitFor(name) {
  if (!name) return null;
  return PORTRAIT_PATHS[name] || null;
}

/** 是否已登记立绘（与 portraitFor 真值一致，便于测试） */
export function hasPortrait(name) {
  return Object.prototype.hasOwnProperty.call(PORTRAIT_PATHS, name);
}

/**
 * 说话人是否在「可无立绘」白名单或已有立绘
 * @param {string} name
 */
export function isPortraitPolicyOk(name) {
  if (!name) return true;
  return hasPortrait(name) || PORTRAIT_HIDDEN_OK.has(name);
}

/**
 * 玩家可见界面图片的必需清单（启动预载必须全部成功）。
 * 含：立绘、菜单/难度/设置/战斗外围底材、开屏与加载层材质、暂停装饰、
 * 倾向条底衬、场景转场遮罩、自机剪影遮罩。
 */
export function getAssetPaths() {
  return [
    ...new Set([
      ...Object.values(PORTRAIT_PATHS),
      'assets/ui/tendency-plate.avif',
      'assets/ui/scene-wipe-mask.avif',
      'assets/ui/player-placeholder.svg',
      'assets/ui/loading-bg.avif',
      'assets/ui/loading.avif',
      'assets/ui/petals-scroll.avif',
      'assets/ui/pause-vine.avif',
      'assets/bg/menu-washi.avif',
      'assets/bg/difficulty-cathedral.avif',
      'assets/bg/settings-ink.avif',
      'assets/bg/battle-print.avif',
    ]),
  ];
}
