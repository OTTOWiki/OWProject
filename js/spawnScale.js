/**
 * 进章时合成倍率，生成敌机与敌弹时各应用一次。
 */
export function applyChapterScale(game, ch) {
  // 重开和跨章都从本局难度重算，不在上一章的结果上累乘。
  const diff = game.diff;
  game.bulletCountMul = (diff?.bulletCount ?? 1) * (ch.bulletMul ?? 1);
  game.fireIntervalMul = (diff?.fireInterval ?? 1) / (ch.fireRateMul ?? 1);
  game.bulletSpeedMul = (diff?.bulletSpeed ?? 1) * (ch.bulletSpeedMul ?? 1);
  game.chapterTimeMul = ch.timeMul ?? 1;
}

/** @param {object} e */
export function applyEnemyDifficulty(e, enemyHpMul = 1, fireIntervalMul = 1) {
  if (!e || e._diffScaled) return e;
  const hpMul = enemyHpMul ?? 1;
  e.hp = Math.max(1, Math.floor(e.hp * hpMul));
  e.maxHp = Math.max(1, Math.floor((e.maxHp ?? e.hp) * hpMul));
  e._fireMul = fireIntervalMul ?? 1;
  e._diffScaled = true;
  return e;
}

/** @param {object} b 仅 from==='enemy' 缩放 */
export function applyEnemyBulletDifficulty(b, bulletSpeedMul = 1) {
  if (!b || b.from !== 'enemy' || b._diffScaled) return b;
  const m = bulletSpeedMul ?? 1;
  b.vx = (b.vx || 0) * m;
  b.vy = (b.vy || 0) * m;
  if (b.speed) b.speed *= m;
  b._diffScaled = true;
  return b;
}
