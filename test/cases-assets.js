/**
 * 立绘 / Boss 贴图策略（T18）
 */
import {
  PORTRAIT_PATHS, PORTRAIT_HIDDEN_OK, portraitFor, hasPortrait, isPortraitPolicyOk,
} from '../js/assets.js';
import {
  DEDICATED_BOSS_BY_KIND, PLACEHOLDER_BOSS_SPRITES,
  spriteKeyForEnemy, isPlaceholderBossKind, isGeometryBossKind,
} from '../js/sprites.js';
import { getDialogues } from '../js/dialogue.js';
import { SPEAKER_COLORS } from '../js/config.js';
import {
  BULLET_VISUAL, BULLET_ART_TYPES, getBulletArtPaths, preloadBulletArt,
} from '../js/draw/bulletArt.js';
import { test, assert, assertEqual } from './assert.js';

const DYNAMIC_SPEAKERS = new Set(['饮泉思源', '誓约沙玛']); // me / partner 随自机

function collectDialogueSpeakers() {
  const names = new Set();
  for (const pid of ['yinquan', 'shama']) {
    const bag = getDialogues(pid);
    for (const lines of Object.values(bag)) {
      if (!Array.isArray(lines)) continue;
      for (const line of lines) {
        if (line?.name) names.add(line.name);
      }
    }
  }
  return names;
}

test('PORTRAIT_PATHS 与 HIDDEN_OK 无重叠；portraitFor 无借图', () => {
  for (const name of Object.keys(PORTRAIT_PATHS)) {
    assert(!PORTRAIT_HIDDEN_OK.has(name), `${name} cannot be both path and hidden-ok`);
    assert(hasPortrait(name));
    assert(portraitFor(name)?.startsWith('assets/portraits/'));
  }
  assertEqual(portraitFor('门百梁'), null);
  assertEqual(portraitFor('系统'), null);
  assertEqual(portraitFor('不存在角色'), null);
  assert(isPortraitPolicyOk('门百梁'));
  assert(isPortraitPolicyOk('爱丽丝'));
  assert(!isPortraitPolicyOk('未登记新角色XYZ'));
});

test('对话说话人满足立绘策略（有图或 HIDDEN_OK 或自机动态名）', () => {
  const speakers = collectDialogueSpeakers();
  assert(speakers.size > 10, 'too few speakers');
  for (const name of speakers) {
    if (DYNAMIC_SPEAKERS.has(name)) {
      assert(hasPortrait(name), `player speaker ${name} should have portrait`);
      continue;
    }
    assert(
      isPortraitPolicyOk(name),
      `speaker '${name}' needs PORTRAIT_PATHS or PORTRAIT_HIDDEN_OK`,
    );
  }
  // SPEAKER_COLORS 覆盖对话角色（系统/旁白也在）
  for (const name of speakers) {
    if (DYNAMIC_SPEAKERS.has(name)) continue;
    assert(
      SPEAKER_COLORS[name] || DYNAMIC_SPEAKERS.has(name),
      `speaker '${name}' missing SPEAKER_COLORS (optional warn-level)`,
    );
  }
});

test('Boss kind：专用 / 占位 / 几何 互斥且无静默爱丽丝回落', () => {
  assertEqual(spriteKeyForEnemy({ type: 'boss', kind: 'alice' }), 'boss_alice');
  assertEqual(spriteKeyForEnemy({ type: 'boss', kind: 'patrol' }), 'boss_patrol');
  assertEqual(spriteKeyForEnemy({ type: 'boss', kind: 'menbailiang' }), 'boss_menbailiang');
  assert(isPlaceholderBossKind('menbailiang'));
  assert(!isPlaceholderBossKind('alice'));

  // EX van：显式几何
  assertEqual(spriteKeyForEnemy({ type: 'boss', kind: 'van' }), null);
  assert(isGeometryBossKind('van'));
  assertEqual(spriteKeyForEnemy({ type: 'boss', kind: 'ex_mid' }), null);

  // 未知 kind：几何，禁止默认 alice
  assertEqual(spriteKeyForEnemy({ type: 'boss', kind: 'unknown_future' }), null);
  assert(isGeometryBossKind('unknown_future'));

  // 专用与占位表不交叉
  for (const k of Object.keys(DEDICATED_BOSS_BY_KIND)) {
    assert(
      !Object.prototype.hasOwnProperty.call(PLACEHOLDER_BOSS_SPRITES, k),
      `kind ${k} in both dedicated and placeholder`,
    );
  }

  // 杂兵
  assertEqual(spriteKeyForEnemy({ type: 'mob', kind: 'generic' }), 'enemy_mob');
  assertEqual(spriteKeyForEnemy({ type: 'elite', kind: 'mid1' }), 'enemy_mid1');
});

test('PLACEHOLDER 路径复用有注释可查的 key', () => {
  for (const [kind, key] of Object.entries(PLACEHOLDER_BOSS_SPRITES)) {
    if (key == null) continue;
    assert(typeof key === 'string' && key.startsWith('boss_'), `placeholder ${kind}`);
    assertEqual(spriteKeyForEnemy({ type: 'boss', kind }), key);
  }
});

/* ========== 写实弹幕贴图契约 ========== */

test('写实弹幕贴图路径与显示尺寸契约', () => {
  const paths = getBulletArtPaths();
  assertEqual(paths.length, 20, '9 种 body/hi + talisman-seal + halo');
  assertEqual(new Set(paths).size, paths.length, '路径不得重复');
  for (const p of paths) {
    assert(p.startsWith('assets/bullets/'), `asset path ${p}`);
    assert(p.endsWith('.avif'), `asset path ${p}`);
  }
  const types = ['dot', 'rice', 'talisman', 'medium', 'large', 'laser', 'shot', 'option', 'bomb'];
  assertEqual(BULLET_ART_TYPES.length, types.length, '9 种弹都有贴图');
  assertEqual(Object.keys(BULLET_VISUAL).length, types.length - 1, 'laser 用 strip，不进圆形 sprite 表');
  for (const t of types) {
    if (t === 'laser') continue;
    const d = BULLET_VISUAL[t];
    assert(d && d.w > 0 && d.h > 0, `${t} display size`);
  }
});

// Node 无 Image：预载必须 reject（启动按失败处理），且失败后可重试。
// 浏览器 /test/ 页有真实 Image（此项跳过）；Node 用例注册顺序在 cases-perf-draw 之前，
// 因此此处模块尚未被假 Image 预载成功。
if (typeof Image === 'undefined') {
  test('弹幕贴图预载：Node 无 Image 时 reject（不静默回退）', async () => {
    let error = null;
    try {
      await preloadBulletArt();
    } catch (e) {
      error = e;
    }
    assert(error instanceof Error, 'preloadBulletArt 应 reject');
    assert(/弹幕贴图预载失败/.test(error.message), `错误信息应说明失败：${error?.message}`);
    assert(/assets\/bullets\//.test(error.message), '错误信息应含失败路径');
  });
}
