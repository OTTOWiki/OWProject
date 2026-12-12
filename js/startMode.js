/**
 * 开局 mode 策略（纯函数，UI 与测试共用）
 */

export function stageSelectStartMode(stageSelectId) {
  return String(stageSelectId) === 'EX' ? 'extra' : 'stage';
}

export function isExtraRestrictedMode(mode) {
  return mode === 'extra';
}

/** Extra 可用难度 id 列表（独立于常规 DIFFICULTY_ORDER） */
export function extraDifficultyIds() {
  return ['extra'];
}
