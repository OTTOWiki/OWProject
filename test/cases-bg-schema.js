/**
 * 背景素材契约（3D 唯一背景）。
 *
 * 覆盖：
 * - mode/stage/plate/backdrop/mat 登记唯一且路径合法；
 * - 严格模式解析：未知 mode / stageKey 一律 throw（不再静默回落 s1）；
 * - 3D 调色板 11 stage 齐全；
 * - Node（无 DOM/Image/Three）可 import 全部背景模块，预载类函数明确 reject；
 * - 材质系统不接受未预载的照片 kind。
 *
 * 设计说明：docs/level-backgrounds.md。
 */
import {
  getAllBgModes, PLAYFIELD_BG_TEX, STAGE_BACKDROP,
  backdropFor, bgModeFor, isKnownBgMode, resolveBgMode, stageForMode,
} from '../js/bgModes.js';
import { getPlayfieldBgPaths, getPlayfieldBgModes, preloadPlayfieldBg } from '../js/playfieldBg.js';
import { getStageBackdropPaths, preloadStageBackdrops } from '../js/stageBackdrop.js';
import {
  MATERIALS, MATERIAL_NAMES, loadScenePlate, preloadMaterials,
} from '../js/bg3d/assets.js';
import { STAGE_PALETTES } from '../js/bg3d/palettes.js';
import { materialTextureSet, preloadMaterialTextures } from '../js/bg3d/materials.js';
import { test, assert, assertEqual, assertThrows } from './assert.js';

const MODES = getAllBgModes();
const STAGES = ['s1', 's2', 's3', 'patrol', 'a4', 'a5', 'a6', 'b4', 'b5', 'b6', 'ex'];

function isNode() {
  return typeof process !== 'undefined' && !!process.versions?.node;
}

test('背景登记：21 mode、11 stage，plate/backdrop 路径与 stage 一致', () => {
  assertEqual(MODES.length, 21, '应有 21 个 mode（11 stage × mid/boss，patrol 单 mode）');
  assertEqual(new Set(MODES.map((m) => stageForMode(m))).size, 11, 'mode→stage 应覆盖 11 面');
  for (const stage of STAGES) {
    assert(MODES.some((m) => stageForMode(m) === stage), `stage ${stage} 无对应 mode`);
  }
  for (const mode of MODES) {
    const stage = stageForMode(mode);
    const plate = PLAYFIELD_BG_TEX[mode];
    const backdrop = STAGE_BACKDROP[mode];
    assert(plate === `assets/bg/scene/${stage}.avif`, `${mode}: plate 与 stage 不一致: ${plate}`);
    assert(backdrop === `assets/bg/backdrop/${stage}.avif`, `${mode}: backdrop 与 stage 不一致: ${backdrop}`);
    assertEqual(backdropFor(mode), backdrop);
    assertEqual(resolveBgMode(mode), mode);
  }
  assertEqual(new Set(Object.values(PLAYFIELD_BG_TEX)).size, 11, 'plate 应每 stage 一张（11 张）');
  assertEqual(new Set(Object.values(STAGE_BACKDROP)).size, 11, 'backdrop 应每 stage 一张（11 张）');
});

test('背景登记：兼容层导出与 bgModes 同源', () => {
  assertEqual(getPlayfieldBgPaths().length, 11, '兼容层 plate 路径数');
  const modes = getPlayfieldBgModes();
  assertEqual(modes.length, MODES.length, '兼容层 mode 数');
  for (const mode of MODES) assert(modes.includes(mode), `兼容层缺少 mode ${mode}`);
  assertEqual(getStageBackdropPaths().length, 11, '外围底材路径数');
  assertEqual(bgModeFor(1, false), 's1_mid');
  assertEqual(bgModeFor(1, true), 's1_boss');
  assertEqual(bgModeFor('EX', false), 'ex_mid');
  assertEqual(bgModeFor('EX', true), 'ex_boss');
  assert(isKnownBgMode('ex_boss'));
  assert(!isKnownBgMode('nope'));
});

test('严格模式解析：未知 mode / stageKey 一律 throw', () => {
  assertThrows(() => resolveBgMode('nope'), '未知 mode 必须 throw');
  assertThrows(() => resolveBgMode(null), '空 mode 必须 throw');
  assertThrows(() => resolveBgMode(undefined), 'undefined mode 必须 throw');
  assertThrows(() => stageForMode('__no_such_mode__'), '未知 mode 的 stage 必须 throw');
  assertThrows(() => bgModeFor('__no_such_stage__', false), '未知 stageKey 必须 throw');
  assertThrows(() => backdropFor('__no_such_mode__'), '未知 mode 的 backdrop 必须 throw');
});

test('3D 调色板：11 stage 齐全，boss 可区分', () => {
  for (const stage of STAGES) {
    const p = STAGE_PALETTES[stage];
    assert(p, `缺少 STAGE_PALETTES.${stage}`);
    assert(Array.isArray(p.sky) && p.sky.length === 2, `${stage}: sky 必须 2 色`);
    for (const key of ['ink', 'accent', 'accent2', 'seal', 'glow', 'fog']) {
      assert(typeof p[key] === 'string' && p[key].startsWith('#'), `${stage}.${key} 非法`);
    }
    if (stage !== 'patrol') {
      assert(p.boss && Array.isArray(p.boss.sky), `${stage}: boss 调色缺失`);
      assert(p.boss.sky[1] !== p.sky[1], `${stage}: boss 应与 mid 可区分`);
    }
  }
});

test('背景材质：8 个 mat 注册路径合法', () => {
  assertEqual(MATERIAL_NAMES.length, 8, '应有 8 个 mat 素材');
  for (const name of MATERIAL_NAMES) {
    const meta = MATERIALS[name];
    assert(meta.path.startsWith('assets/bg/mat/'), `${name}: 路径非法`);
    assert(meta.path.endsWith('.avif'), `${name}: 必须 AVIF`);
    assertEqual(typeof meta.tile, 'boolean');
  }
});

test('材质系统：未预载的照片 kind 直接 throw，未知 kind 直接 throw', () => {
  assertThrows(() => materialTextureSet('wood'), 'PBR 未预载必须 throw');
  assertThrows(() => materialTextureSet('__no_such_kind__'), '未知材质必须 throw');
});

test('Node 环境：背景模块可 import，预载类函数明确 reject（不 resolve null）', async () => {
  if (!isNode()) return;
  assertEqual(typeof preloadPlayfieldBg, 'function');
  assertEqual(typeof preloadStageBackdrops, 'function');
  assertEqual(typeof preloadMaterials, 'function');
  assertEqual(typeof preloadMaterialTextures, 'function');
  await assertRejects(preloadMaterials(), 'mat 预载');
  await assertRejects(preloadStageBackdrops(), '外围底材预载');
  await assertRejects(loadScenePlate('assets/bg/scene/s1.avif'), 'plate 预载');
  await assertRejects(preloadMaterialTextures(), 'PBR 贴图预载');
  await assertRejects(preloadPlayfieldBg(), '背景总预载');
});

async function assertRejects(promise, label) {
  let rejected = false;
  try {
    await promise;
  } catch {
    rejected = true;
  }
  assert(rejected, `${label} 在 Node 下必须 reject（不得 resolve null）`);
}
