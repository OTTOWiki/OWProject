/**
 * 章节生成与运动的不变量冒烟：固定种子推进 600 帧，校验数值/坐标/实体数有界，
 * 并要求同章两次独立运行的生成序列一致。不存基线，只校验当次运行的性质。
 */
import { buildChapterList } from '../js/stages/index.js';
import { withSeededRng, createRng } from '../js/rng.js';
import { LOGICAL_W, LOGICAL_H } from '../js/config.js';
import { createMockGame } from './mockGame.js';
import { test, assert } from './assert.js';

const FRAMES = 600;
const DT = 1 / 60;

/** 按章节 id 派生固定种子：锁单章内部序列，不依赖整局共享随机流 */
function seedForChapter(id) {
  return (0x9e3779b9 ^ Math.imul(id, 2654435761)) >>> 0;
}

/** FNV-1a：对生成事件与终态做稳定序列化，不依赖对象 key 顺序 */
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// 实测全部章节 600 帧坐标极值约 x∈[-82, 531]、y∈[-96, 662]；取整屏 2 倍作宽松上限，只拦失控值。
const X_MIN = -LOGICAL_W * 2;
const X_MAX = LOGICAL_W * 2;
const Y_MIN = -LOGICAL_H * 2;
const Y_MAX = LOGICAL_H * 2;
// 实测单帧敌机+子弹峰值 3730（第 171 章）；留 2 倍以上余量。
const MAX_ENTITIES = 8000;

const NUMERIC_FIELDS = [
  'x', 'y', 'vx', 'vy', 'speed', 'angle', 'hp', 'maxHp',
  'r', 'w', 'h', 'damage', 'accel', 'spin', 'gravity',
];
const MAX_VIOLATIONS = 20;

function checkEntity(e, tag, violations) {
  if (violations.length >= MAX_VIOLATIONS) return;
  for (const field of NUMERIC_FIELDS) {
    const value = e[field];
    if (value == null) continue;
    if (!Number.isFinite(value)) {
      violations.push(`${tag} ${field}=${value} 非有限数`);
    }
  }
  if (Number.isFinite(e.x) && (e.x < X_MIN || e.x > X_MAX)) {
    violations.push(`${tag} x=${e.x} 超出 [${X_MIN}, ${X_MAX}]`);
  }
  if (Number.isFinite(e.y) && (e.y < Y_MIN || e.y > Y_MAX)) {
    violations.push(`${tag} y=${e.y} 超出 [${Y_MIN}, ${Y_MAX}]`);
  }
}

/** 固定种子模拟一章：返回生成序列哈希与违规项；build/推进抛错由调用方按章记录 */
function simulateChapter(ch) {
  const violations = [];
  const g = createMockGame();
  const hash = withSeededRng(() => {
    const events = [];
    const spawnEnemy = g.spawnEnemy.bind(g);
    g.spawnEnemy = (e) => {
      if (e) {
        events.push(`SE:${e.type}:${e.x.toFixed(2)}:${e.y.toFixed(2)}`);
        checkEntity(e, 'spawnEnemy', violations);
      }
      return spawnEnemy(e);
    };
    const spawnBullet = g.spawnBullet.bind(g);
    g.spawnBullet = (b) => {
      if (b) {
        events.push(`SB:${b.type}:${b.x.toFixed(2)}:${b.y.toFixed(2)}:${(b.angle ?? 0).toFixed(3)}`);
        checkEntity(b, 'spawnBullet', violations);
      }
      return spawnBullet(b);
    };

    ch.build(g);
    for (const e of g.enemies) checkEntity(e, 'buildEnemy', violations);
    for (const b of g.bullets) checkEntity(b, 'buildBullet', violations);

    for (let frame = 0; frame < FRAMES; frame += 1) {
      g.chapterTime += DT;
      g.waveFn?.(DT);
      // 快照本帧要推进的敌机：本帧新生成的下一帧才更新（与真实进章一致）
      const moving = g.enemies.length;
      for (let i = 0; i < moving; i += 1) {
        const e = g.enemies[i];
        if (e.dead) continue;
        e.update(DT, g);
        checkEntity(e, `frame${frame}`, violations);
      }
      const count = g.enemies.length + g.bullets.length;
      if (count > MAX_ENTITIES && violations.length < MAX_VIOLATIONS) {
        violations.push(`frame${frame} 实体数 ${count} 超出上限 ${MAX_ENTITIES}`);
      }
    }

    for (const e of g.enemies) {
      events.push(`E:${e.type}:${e.x.toFixed(2)}:${e.y.toFixed(2)}:${e.hp}`);
      checkEntity(e, 'finalEnemy', violations);
    }
    for (const b of g.bullets) {
      events.push(`B:${b.type}:${b.x.toFixed(2)}:${b.y.toFixed(2)}:${(b.angle ?? 0).toFixed(3)}:${(b.speed ?? 0).toFixed(2)}`);
      checkEntity(b, 'finalBullet', violations);
    }
    return fnv1a(events.join('|'));
  }, createRng(seedForChapter(ch.id)));
  return { hash, violations };
}

test('章节不变量：全部章节固定种子推进 600 帧数值/坐标/实体数有界，且两次运行生成序列一致', () => {
  const problems = [];
  for (const ch of buildChapterList()) {
    try {
      const first = simulateChapter(ch);
      const second = simulateChapter(ch);
      for (const v of first.violations) problems.push(`#${ch.id} ${ch.name}: ${v}`);
      for (const v of second.violations) problems.push(`#${ch.id} ${ch.name}: ${v}`);
      if (first.hash !== second.hash) {
        problems.push(`#${ch.id} ${ch.name}: 两次独立运行的生成序列不一致 (${first.hash} != ${second.hash})`);
      }
    } catch (err) {
      problems.push(`#${ch.id} ${ch.name}: 模拟抛错 ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  assert(
    problems.length === 0,
    `${problems.length} 条章节不变量违规：\n${problems.slice(0, 10).join('\n')}${problems.length > 10 ? '\n…' : ''}`,
  );
});
