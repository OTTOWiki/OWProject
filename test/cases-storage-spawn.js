import { FPS_LIMIT_MIN, FPS_LIMIT_CAP, FPS_SLIDER_UNLIMITED, STORAGE_KEYS } from '../js/config.js';
import {
  normalizeFpsLimit, fpsLimitToSlider, sliderToFpsLimit,
  normalizeTouchHand, normalizeTouchSize,
  writeStored, onStorageError, loadSettings, saveSettings, saveNomissProgress, loadHiscore,
  loadUnlocked, unlockStage, unlockRoute, loadNomissProgress,
} from '../js/storage.js';
import { applyEnemyDifficulty, applyEnemyBulletDifficulty } from '../js/spawnScale.js';
import { test, assert, assertEqual } from './assert.js';

test('applyEnemyDifficulty：HP 倍率且只缩放一次', () => {
  const e = { hp: 100, maxHp: 100 };
  applyEnemyDifficulty(e, 2, 0.5);
  assertEqual(e.hp, 200);
  assertEqual(e.maxHp, 200);
  assertEqual(e._fireMul, 0.5);
  assert(e._diffScaled);
  applyEnemyDifficulty(e, 3, 0.1);
  assertEqual(e.hp, 200);
});

test('applyEnemyBulletDifficulty：仅敌弹乘速', () => {
  const enemy = { from: 'enemy', vx: 1, vy: 2, speed: 3 };
  applyEnemyBulletDifficulty(enemy, 2);
  assertEqual(enemy.vx, 2);
  assertEqual(enemy.vy, 4);
  assertEqual(enemy.speed, 6);
  applyEnemyBulletDifficulty(enemy, 2);
  assertEqual(enemy.speed, 6);

  const player = { from: 'player', vx: 1, vy: 0, speed: 15 };
  applyEnemyBulletDifficulty(player, 2);
  assertEqual(player.speed, 15);
});

test('normalizeFpsLimit / 滑条 round-trip（0=无限制，有限 24–240）', () => {
  assertEqual(normalizeFpsLimit(0), 0);
  assertEqual(normalizeFpsLimit('unlimited'), 0);
  assertEqual(normalizeFpsLimit(60), 60);
  assertEqual(normalizeFpsLimit(10), FPS_LIMIT_MIN);
  assertEqual(normalizeFpsLimit(999), FPS_LIMIT_CAP);
  assertEqual(sliderToFpsLimit(FPS_SLIDER_UNLIMITED), 0);
  assertEqual(sliderToFpsLimit(0), 0);
  assertEqual(fpsLimitToSlider(0), FPS_SLIDER_UNLIMITED);
  assertEqual(fpsLimitToSlider(60), 60);
  for (const v of [24, 30, 60, 120, 240]) {
    assertEqual(fpsLimitToSlider(sliderToFpsLimit(v)), v);
  }
});

test('normalizeTouchHand / normalizeTouchSize 与设置持久化回落', () => {
  assertEqual(normalizeTouchHand('left'), 'left');
  assertEqual(normalizeTouchHand('right'), 'right');
  assertEqual(normalizeTouchHand('center'), 'left');
  assertEqual(normalizeTouchHand(undefined), 'left');
  assertEqual(normalizeTouchSize('compact'), 'compact');
  assertEqual(normalizeTouchSize('normal'), 'normal');
  assertEqual(normalizeTouchSize('large'), 'large');
  assertEqual(normalizeTouchSize('huge'), 'normal');
  assertEqual(normalizeTouchSize(null), 'normal');

  withStorage({}, (map) => {
    map.set(STORAGE_KEYS.settings, JSON.stringify({ musicVolume: 0.5 }));
    const migrated = loadSettings();
    assertEqual(migrated.touchHand, 'left', '旧存档缺失时回落左手');
    assertEqual(migrated.touchSize, 'normal', '旧存档缺失时回落标准尺寸');
    const saved = saveSettings({ ...migrated, touchHand: 'right', touchSize: 'large' });
    assertEqual(saved.touchHand, 'right');
    assertEqual(saved.touchSize, 'large');
    const reloaded = loadSettings();
    assertEqual(reloaded.touchHand, 'right');
    assertEqual(reloaded.touchSize, 'large');
    map.set(STORAGE_KEYS.settings, JSON.stringify({ touchHand: 'invalid', touchSize: 123 }));
    const fallback = loadSettings();
    assertEqual(fallback.touchHand, 'left');
    assertEqual(fallback.touchSize, 'normal');
  });
});

/** 临时替换 localStorage；restore 保证不污染其他用例 */
function withStorage(overrides, fn) {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    ...overrides,
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  try {
    return fn(map, storage);
  } finally {
    if (prev) Object.defineProperty(globalThis, 'localStorage', prev);
    else delete globalThis.localStorage;
  }
}

test('写失败可感知：writeStored 返回 false 并通知，save 不抛', () => {
  const seen = [];
  const off = onStorageError((key) => seen.push(key));
  try {
    withStorage({
      setItem: () => { throw new Error('QuotaExceeded'); },
      removeItem: () => { throw new Error('QuotaExceeded'); },
    }, () => {
      assertEqual(writeStored(STORAGE_KEYS.settings, '{}'), false);
      const next = saveSettings({ musicVolume: 0.4 });
      assertEqual(next.musicVolume, 0.4, 'save 仍返回归一化后的设置');
      saveNomissProgress(3);
    });
  } finally {
    off();
  }
  assert(seen.includes(STORAGE_KEYS.settings), 'settings 写失败上报');
  assert(seen.includes(STORAGE_KEYS.nomissProgress), 'nomiss 写失败上报');
});

test('读失败兜底：loadHiscore 返回 0 而不抛', () => {
  withStorage({ getItem: () => { throw new Error('SecurityError'); } }, () => {
    assertEqual(loadHiscore(), 0);
  });
});

test('写成功：writeStored 返回 true 且不通知', () => {
  const seen = [];
  const off = onStorageError((key) => seen.push(key));
  try {
    withStorage({}, (map) => {
      assertEqual(writeStored(STORAGE_KEYS.hiscore, '42'), true);
      assertEqual(map.get(STORAGE_KEYS.hiscore), '42');
    });
  } finally {
    off();
  }
  assertEqual(seen.length, 0);
});

test('关键键备份：主键坏 JSON 时不覆盖仍可用的备份，并正常写入新值', () => {
  withStorage({}, (map) => {
    unlockStage(5);
    unlockStage(6); // 备份 = 5，主键 = 6
    map.set('gunwei_unlocked', '{broken');
    assertEqual(loadUnlocked().stage, 5, '主键坏 → 回落备份');
    unlockStage(7); // 写主键前不应把坏 JSON 写进 _bak
    const bak = map.get('gunwei_unlocked_bak');
    assert(bak && !bak.startsWith('{broken'), '坏主键不得覆盖备份');
    assertEqual(JSON.parse(bak).stage, 5, '备份仍为上一份合法快照');
    assertEqual(JSON.parse(map.get('gunwei_unlocked')).stage, 7);
  });
});

test('关键键备份：主键损坏时回落上一份，清除时连备份删除', () => {
  withStorage({}, (map) => {
    unlockStage(5);
    unlockStage(6); // 备份 = 5，主键 = 6
    map.set('gunwei_unlocked', '{broken');
    assertEqual(loadUnlocked().stage, 5, '主键坏 JSON 时回落上一份');

    saveNomissProgress(7);
    saveNomissProgress(8); // 备份 = 7，主键 = 8
    map.set('gunwei_nomiss_progress', 'not-json');
    assertEqual(loadNomissProgress(), 7, 'Nomiss 进度回落备份');

    assertEqual(saveNomissProgress(null), true);
    assertEqual(map.has('gunwei_nomiss_progress'), false);
    assertEqual(map.has('gunwei_nomiss_progress_bak'), false, '清除时备份一并删除');
    assertEqual(loadNomissProgress(), null);
  });
});

test('进度：可解析但字段错误的主键不参与读取或轮换，后续正常写入保留有效备份', () => {
  withStorage({}, (map) => {
    const { unlocked, nomissProgress } = STORAGE_KEYS;
    const progress = JSON.stringify({ stage: 5, routes: { A: true, B: false } });
    map.set(unlocked + '_bak', progress);
    for (const bad of [null, [], {}, { stage: 6.5, routes: { A: false, B: false } },
      { stage: 7, routes: [] }, { stage: 7, routes: { A: 'false', B: true } }]) {
      map.set(unlocked, JSON.stringify(bad));
      assertEqual(loadUnlocked().stage, 5);
      assertEqual(unlockRoute('B'), true);
      assertEqual(map.get(unlocked + '_bak'), progress);
      assert(loadUnlocked().routes.A && loadUnlocked().routes.B, '回落后合并已有路线');
    }
    const chapter = JSON.stringify({ nextChapterId: 9 });
    map.set(nomissProgress + '_bak', chapter);
    for (const nextChapterId of [null, false, true, [7], '7', 0, -1, 2.5]) {
      map.set(nomissProgress, JSON.stringify({ nextChapterId }));
      assertEqual(loadNomissProgress(), 9);
      assertEqual(saveNomissProgress(10), true);
      assertEqual(loadNomissProgress(), 10);
      assertEqual(map.get(nomissProgress + '_bak'), chapter);
    }
  });
});

test('进度：主键写失败时不轮换备份，仍能读取最近有效快照', () => {
  withStorage({}, (map, storage) => {
    const key = STORAGE_KEYS.nomissProgress;
    saveNomissProgress(5);
    saveNomissProgress(6);
    const write = storage.setItem;
    storage.setItem = (k, value) => {
      if (k === key) throw new Error('QuotaExceeded');
      write(k, value);
    };
    assertEqual(saveNomissProgress(7), false);
    assertEqual(loadNomissProgress(), 6);
    map.set(key, '{"nextChapterId":{}}');
    assertEqual(saveNomissProgress(7), false);
    assertEqual(loadNomissProgress(), 5);
    assertEqual(JSON.parse(map.get(key + '_bak')).nextChapterId, 5);
  });
});

test('Nomiss 清除：任一键删除失败都返回 false，另一键仍会尝试删除', () => {
  const key = STORAGE_KEYS.nomissProgress;
  const backup = key + '_bak';
  for (const failed of [backup, key]) {
    withStorage({}, (map, storage) => {
      saveNomissProgress(3);
      saveNomissProgress(4);
      storage.removeItem = (k) => {
        if (k === failed) throw new Error('SecurityError');
        map.delete(k);
      };
      assertEqual(saveNomissProgress(null), false);
      assertEqual(map.has(key), failed === key);
      assertEqual(map.has(backup), failed === backup);
      assertEqual(loadNomissProgress(), failed === key ? 4 : 3);
    });
  }
});
