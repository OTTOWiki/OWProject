import { MID_PATTERNS_A } from './ex_mid_0_31.js';
import { MID_PATTERNS_B } from './ex_mid_32_61.js';

export const MID_PATTERNS = [...MID_PATTERNS_A, ...MID_PATTERNS_B];

export function buildExMid(g, index) {
  MID_PATTERNS[index](g);
}
