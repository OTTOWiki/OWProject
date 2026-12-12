/**
 * 背景 mode 单一登记（纯数据，无 Three / DOM）
 *
 * - stageKey → 默认 mid/boss mode
 * - mode → stage（3D 场景/调色板按 stage 取）
 * - 版面绘卷 plate 路径：`assets/bg/scene/<stage>.avif`（3D 中作 Billboard 裁片）
 * - 外围舞台底材路径：`assets/bg/backdrop/<stage>.avif`
 * - 已知 mode 列表（测试 / playfield 校验）
 *
 * 未知 mode / stageKey 一律 throw（不静默回落 s1）：背景是 3D 唯一实现，
 * 配置错误必须暴露并由包装层报错+重试。
 *
 * 新增一面：本文件补 mode 与两张路径 + `js/bg3d/scenes/<stage>.js`（唯一 3D 场景实现）。
 */

/** stageKey → [midMode, bossMode] */
export const BG_MODE_BY_STAGE = {
  1: ['s1_mid', 's1_boss'],
  2: ['s2_mid', 's2_boss'],
  3: ['s3_mid', 's3_boss'],
  patrol: ['patrol', 'patrol'],
  A4: ['a4_mid', 'a4_boss'],
  A5: ['a5_mid', 'a5_boss'],
  A6: ['a6_mid', 'a6_boss'],
  B4: ['b4_mid', 'b4_boss'],
  B5: ['b5_mid', 'b5_boss'],
  B6: ['b6_mid', 'b6_boss'],
  // EX 正式 mode 为 ex_*（与 A 线共用章节结构，素材独立）
  EX: ['ex_mid', 'ex_boss'],
};

/** stage → 版面绘卷 plate（900×1200 AVIF，见 docs/level-backgrounds.md） */
const SCENE_PLATE = {
  s1: 'assets/bg/scene/s1.avif',
  s2: 'assets/bg/scene/s2.avif',
  s3: 'assets/bg/scene/s3.avif',
  patrol: 'assets/bg/scene/patrol.avif',
  a4: 'assets/bg/scene/a4.avif',
  a5: 'assets/bg/scene/a5.avif',
  a6: 'assets/bg/scene/a6.avif',
  b4: 'assets/bg/scene/b4.avif',
  b5: 'assets/bg/scene/b5.avif',
  b6: 'assets/bg/scene/b6.avif',
  ex: 'assets/bg/scene/ex.avif',
};

/** stage → 外围舞台底材（1600×1000 AVIF） */
const STAGE_PLATE = {
  s1: 'assets/bg/backdrop/s1.avif',
  s2: 'assets/bg/backdrop/s2.avif',
  s3: 'assets/bg/backdrop/s3.avif',
  patrol: 'assets/bg/backdrop/patrol.avif',
  a4: 'assets/bg/backdrop/a4.avif',
  a5: 'assets/bg/backdrop/a5.avif',
  a6: 'assets/bg/backdrop/a6.avif',
  b4: 'assets/bg/backdrop/b4.avif',
  b5: 'assets/bg/backdrop/b5.avif',
  b6: 'assets/bg/backdrop/b6.avif',
  ex: 'assets/bg/backdrop/ex.avif',
};

/** mode → 版面 plate 路径（mid/boss 同图，观感差异由场景数据升级） */
export const PLAYFIELD_BG_TEX = {
  s1_mid: SCENE_PLATE.s1,
  s1_boss: SCENE_PLATE.s1,
  s2_mid: SCENE_PLATE.s2,
  s2_boss: SCENE_PLATE.s2,
  s3_mid: SCENE_PLATE.s3,
  s3_boss: SCENE_PLATE.s3,
  patrol: SCENE_PLATE.patrol,
  a4_mid: SCENE_PLATE.a4,
  a4_boss: SCENE_PLATE.a4,
  a5_mid: SCENE_PLATE.a5,
  a5_boss: SCENE_PLATE.a5,
  a6_mid: SCENE_PLATE.a6,
  a6_boss: SCENE_PLATE.a6,
  b4_mid: SCENE_PLATE.b4,
  b4_boss: SCENE_PLATE.b4,
  b5_mid: SCENE_PLATE.b5,
  b5_boss: SCENE_PLATE.b5,
  b6_mid: SCENE_PLATE.b6,
  b6_boss: SCENE_PLATE.b6,
  ex_mid: SCENE_PLATE.ex,
  ex_boss: SCENE_PLATE.ex,
};

/** mode → 外围舞台底材路径 */
export const STAGE_BACKDROP = {
  s1_mid: STAGE_PLATE.s1,
  s1_boss: STAGE_PLATE.s1,
  s2_mid: STAGE_PLATE.s2,
  s2_boss: STAGE_PLATE.s2,
  s3_mid: STAGE_PLATE.s3,
  s3_boss: STAGE_PLATE.s3,
  patrol: STAGE_PLATE.patrol,
  a4_mid: STAGE_PLATE.a4,
  a4_boss: STAGE_PLATE.a4,
  a5_mid: STAGE_PLATE.a5,
  a5_boss: STAGE_PLATE.a5,
  a6_mid: STAGE_PLATE.a6,
  a6_boss: STAGE_PLATE.a6,
  b4_mid: STAGE_PLATE.b4,
  b4_boss: STAGE_PLATE.b4,
  b5_mid: STAGE_PLATE.b5,
  b5_boss: STAGE_PLATE.b5,
  b6_mid: STAGE_PLATE.b6,
  b6_boss: STAGE_PLATE.b6,
  ex_mid: STAGE_PLATE.ex,
  ex_boss: STAGE_PLATE.ex,
};

/** mode → stage（由 plate 路径唯一派生，避免第二份 stage 登记） @type {Record<string, string>} */
const MODE_STAGE = {};
for (const [mode, path] of Object.entries(PLAYFIELD_BG_TEX)) {
  const m = /assets\/bg\/scene\/([a-z0-9]+)\.avif$/.exec(path);
  if (!m) throw new Error(`背景 plate 路径无法解析 stage: ${path}`);
  MODE_STAGE[mode] = m[1];
}

/** 全部已知 mode id（含 EX 专用） */
export function getAllBgModes() {
  return Object.keys(PLAYFIELD_BG_TEX);
}

export function isKnownBgMode(mode) {
  return Object.prototype.hasOwnProperty.call(PLAYFIELD_BG_TEX, mode);
}

/**
 * stageKey + 是否 boss → mode；未知 stageKey throw。
 * @param {string|number} stageKey
 * @param {boolean} isBoss
 */
export function bgModeFor(stageKey, isBoss) {
  const pair = BG_MODE_BY_STAGE[stageKey];
  if (!pair) throw new Error(`未知 stageKey: ${String(stageKey)}`);
  return isBoss ? pair[1] : pair[0];
}

/**
 * mode → stage；未知 mode throw。
 * @param {string} mode
 */
export function stageForMode(mode) {
  const stage = MODE_STAGE[mode];
  if (!stage) throw new Error(`未知背景 mode: ${String(mode)}`);
  return stage;
}

/**
 * 校验并返回 mode；未知值 throw（不静默回落 s1_mid）。
 * @param {string} mode
 */
export function resolveBgMode(mode) {
  if (isKnownBgMode(mode)) return mode;
  throw new Error(`未知背景 mode: ${String(mode)}`);
}

/** mode → 外围底材路径；未知 mode throw。 */
export function backdropFor(mode) {
  const path = STAGE_BACKDROP[mode];
  if (!path) throw new Error(`未知背景 mode: ${String(mode)}`);
  return path;
}
