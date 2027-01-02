/**
 * - 镜头服务于叙事：告诉玩家「主角正在前往某处」，而不是展示场景在动；
 * - **每关单独设计**：不共用一套模板，变速 / 转向 / 升降 / 横移 / 环绕 / 停顿 / 倾斜（dutch）/ 步进（stutter）
 *   按各关剧情与场景气质自由组合，不一味全塞；
 * - 所有导演都是确定性函数（只依赖镜头时间与章节阶段，不消费玩法随机流）。
 *
 * 契约：`sample({ u, t, boss, stage, palette }) => { x, y, z, lookX, lookY, fov, roll, gain, lookZ }`
 *   - u: 开场进度 0..1（按 director.duration 归一，超过 1 后保持抵达状态）
 *   - t: 镜头时间（秒）
 *   - z: 相机相对出发点的前进偏移（负数=向场景内）
 *   - x/y: 相机世界坐标；lookX/lookY/lookZ: 视线目标（lookZ 为视线目标相对相机的 z 偏移，默认 -18）
 *   - fov: 垂直视场角；roll: 相机 roll（弧度）；gain: 世界逼近速度倍率（叙事速度）
 *
 * mode 为 `<stage>_mid` / `<stage>_boss`（patrol 单 mode）。
 */

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeInOut(u) {
  const x = clamp01(u);
  return x * x * (3 - 2 * x);
}

function easeOutCubic(u) {
  const x = clamp01(u);
  return 1 - Math.pow(1 - x, 3);
}

/** 中间隆起的钟形（0→1→0），width 为半宽比例 */
function bell(u, center, width) {
  const x = (u - center) / Math.max(1e-4, width);
  return Math.exp(-x * x * 2.2);
}

/** 分段平滑插值：keys = [[u, v], ...] */
function seg(u, keys) {
  if (!keys.length) return 0;
  const x = clamp01(u);
  if (x <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (x <= keys[i][0]) {
      const [u0, v0] = keys[i - 1];
      const [u1, v1] = keys[i];
      const k = (x - u0) / Math.max(1e-4, u1 - u0);
      return v0 + (v1 - v0) * (k * k * (3 - 2 * k));
    }
  }
  return keys[keys.length - 1][1];
}

/** 阶跃脉冲：u 落在 [a,b] 内为 1，边缘平滑 */
function window01(u, a, b, soft = 0.06) {
  const x = clamp01(u);
  const inA = clamp01((x - a) / soft);
  const inB = clamp01((b - x) / soft);
  return Math.min(inA, inB);
}

/** 叙事速度：正弦钟形（出发慢→赶路快→抵达收住），u≥1 后趋近 0.12 */
function travelSpeed(u, floor = 0.12) {
  const x = clamp01(u);
  return floor + (1 - floor) * Math.sin(Math.PI * x);
}

const BASE_Y = 1.4;
const BASE_LOOK_Y = 1.3;

const DIRECTORS = {
  // 沿水面俯冲穿过断梁，越过第一列鸟居才看见月亮。
  s1_mid: {
    dur: 22, speed: 5.8, period: 19,
    sample({ u, t }) {
      const dive = easeOutCubic(u * 2);
      const bend = Math.sin(t * 0.19);
      return {
        x: 1.65 * bend, y: 6.4 - 5.6 * dive + 0.65 * Math.sin(t * 0.26),
        lookX: 2.2 * Math.sin(t * 0.19 + 0.55),
        lookY: -2.8 + 4.3 * dive + 0.7 * Math.cos(t * 0.26),
        fov: 64 - 7 * dive, roll: -0.024 * Math.cos(t * 0.19), gain: 1.15,
      };
    },
  },
  s1_boss: {
    dur: 15,
    sample({ u, t }) {
      // 起手后退半步 → 更快加速冲刺 → 赤月齿轮前急停
      const p = seg(u, [[0, 0], [0.1, -0.03], [0.45, 0.62], [0.8, 0.96], [1, 1]]);
      const speed = u < 0.55 ? 0.7 + u : 0.5;
      return {
        x: Math.sin(t * 0.22) * 0.35 + Math.sin(t * 0.7) * 0.08,
        y: BASE_Y - 0.32 * easeInOut(u),
        z: -22 * p,
        lookX: 0.8 * Math.sin(t * 0.3) - 1.6 * bell(u, 0.7, 0.3),
        lookY: BASE_LOOK_Y + 2.0 * easeOutCubic(u),
        fov: 58 - 8.0 * easeInOut(u),
        roll: Math.sin(t * 0.62) * 0.014 * (0.4 + 0.6 * easeInOut(u)),
        gain: 0.35 + 1.9 * speed,
      };
    },
  },

  // 俯看流冰，分两次从冰脊间升起，巡检方向领先机位。
  s2_mid: {
    dur: 32, speed: 4.2, period: 16,
    sample({ u, t }) {
      const sweep = Math.sin(t * 0.23);
      const ridge = Math.cos(t * 0.32) * 0.5 + 0.5;
      return {
        x: 2.5 * sweep, y: 0.8 + 4.7 * ridge + 3 * (1 - easeOutCubic(u * 3)),
        lookX: 3.6 * Math.sin(t * 0.23 + 0.85), lookY: 1.6 - 2.9 * ridge,
        fov: 57 + 5 * ridge, roll: 0.027 * sweep, gain: 0.58 + 0.35 * ridge,
      };
    },
  },
  s2_boss: {
    dur: 22,
    sample({ u, t }) {
      // 巨眼睁开：左右快速扫视 + 两次「审查」急停
      const p = seg(u, [[0, 0], [0.2, 0.06], [0.45, 0.44], [0.58, 0.46], [0.78, 0.8], [1, 0.95]]);
      const scan = Math.tanh(Math.sin(t * 0.85) * 3) * 6.4;
      return {
        x: Math.sin(t * 0.17) * 0.22,
        y: 1.55 - 0.42 * easeInOut(u),
        z: -16 * p,
        lookX: scan,
        lookY: 2.3 + 0.7 * easeOutCubic(u),
        fov: 58 - 8 * easeInOut(u) + 1.2 * Math.sin(t * 0.7),
        roll: Math.sin(t * 0.5) * 0.01,
        gain: 0.3 + 1.5 * travelSpeed(u) + 0.4 * Math.abs(Math.sin(t * 0.85)),
      };
    },
  },

  // 从岔口上空降到桥面，视线先选岸，机位随后切过中线。
  s3_mid: {
    dur: 30, speed: 6.4, period: 24,
    sample({ u, t }) {
      const cross = Math.sin(t * 0.21);
      const high = 1 - easeInOut(u * 3.5);
      return {
        x: 4.2 * cross, y: 0.5 + 6 * high + 1.7 * Math.cos(t * 0.32),
        lookX: 5.6 * Math.sin(t * 0.21 + 0.65), lookY: -1.4 - 3.5 * high + 1.5 * cross,
        fov: 60 + 4 * high + 2 * cross, roll: -0.055 * Math.cos(t * 0.21), gain: 1.23,
      };
    },
  },
  s3_boss: {
    dur: 16,
    sample({ u, t }) {
      const p = seg(u, [[0, 0], [0.2, 0.16], [0.55, 0.62], [0.8, 0.93], [1, 1]]);
      return {
        x: Math.sin(t * 0.4) * 0.2,
        y: BASE_Y - 0.35 * easeInOut(u),
        z: -22 * p,
        lookX: 0,
        lookY: BASE_LOOK_Y + 1.8 * easeOutCubic(u),
        fov: 60 - 5.6 * easeInOut(u),
        roll: Math.sin(t * 0.8) * 0.013 * travelSpeed(u),
        gain: 0.4 + 2.0 * travelSpeed(u),
      };
    },
  },

  // 巡灯掠过断路，进入两场拦截后保持低位。
  patrol: {
    dur: 30, speed: 2.5, period: 30,
    sample({ u, t }) {
      const sweep = Math.sin(t * 0.22);
      const low = easeOutCubic(u * 2);
      return {
        x: 1.2 * sweep, y: 4.6 - 3.4 * low,
        lookX: 2.25 * sweep, lookY: -2.4 + 3.9 * low,
        fov: 62 - 5 * low, roll: 0.016 * sweep, gain: 0.65,
      };
    },
  },

  // 沿错开的摊位斜切，抬起机位越过票架，再下探看金屏。
  a4_mid: {
    dur: 32, speed: 5.2, period: 16,
    sample({ u, t }) {
      const aisle = Math.sin(t * 0.24);
      const lift = bell(u, 0.34, 0.3) + 0.45 * (1 - Math.cos(t * 0.28));
      return {
        x: 2.35 * aisle, y: 1.2 + 3.6 * lift,
        lookX: -1.4 * aisle, lookY: 1.4 - 1.7 * lift,
        fov: 58 + 3 * lift, roll: 0.038 * aisle, gain: 1,
      };
    },
  },
  a4_boss: {
    dur: 22,
    sample({ u, t }) {
      // 拍卖高潮：快速直冲 + 视线甩向两侧悬浮价签/VIP 金匾
      const p = seg(u, [[0, 0], [0.15, 0.1], [0.42, 0.38], [0.55, 0.55], [0.8, 0.86], [1, 1]]);
      const snap = Math.tanh(Math.sin(t * 0.8) * 2.5) * 5.4;
      return {
        x: Math.sin(t * 0.4) * 0.5,
        y: BASE_Y - 0.12 * easeInOut(u),
        z: -18 * p,
        lookX: snap * (1 - easeOutCubic(u) * 0.35),
        lookY: BASE_LOOK_Y + 1.5 * easeOutCubic(u),
        fov: 57 - 6.5 * easeInOut(u) + 1.2 * Math.abs(Math.sin(t * 0.8)),
        roll: Math.sin(t * 0.5) * 0.008,
        gain: 0.4 + 1.8 * travelSpeed(u),
      };
    },
  },

  // 沿镜海划长弧，先贴近空框，再从散页间抬头看另一岸。
  a5_mid: {
    dur: 32, speed: 5.5, period: 26,
    sample({ u, t }) {
      const arc = Math.sin(t * 0.17);
      const rise = (1 - Math.cos(t * 0.31)) * 0.5;
      return {
        x: 4.5 * arc, y: 0.25 + 4.7 * rise,
        lookX: 1.3 * arc + 1.6 * Math.cos(t * 0.17),
        lookY: -2.1 + 3.2 * easeInOut(u * 3) - 2.6 * rise,
        fov: 58 + 4 * rise, roll: 0.052 * arc, gain: 1.4,
      };
    },
  },
  a5_boss: {
    dur: 24,
    sample({ u, t }) {
      // 镜面碎裂：对称环绕加快，末段视线对撞并轻微后拉
      const p = seg(u, [[0, 0], [0.2, 0.12], [0.5, 0.48], [0.8, 0.88], [1, 1]]);
      const sway = Math.sin(t * 0.4);
      return {
        x: sway * 4.8,
        y: BASE_Y + 0.5 * bell(u, 0.55, 0.35) - 0.15,
        z: -16 * p + 1.4 * window01(u, 0.85, 1) * (1 - easeOutCubic(u)),
        lookX: -sway * 7.6,
        lookY: BASE_LOOK_Y + 1.6 * bell(u, 0.55, 0.4),
        fov: 58 - 3.4 * easeInOut(u) - 2.2 * window01(u, 0.7, 0.95),
        roll: Math.sin(t * 0.4) * 0.012,
        gain: 0.32 + 1.6 * travelSpeed(u),
      };
    },
  },

  // 沿轮缘爬坡，视线先越过坡顶，机位随后下坠。
  a6_mid: {
    dur: 28, speed: 7.4, period: 14,
    sample({ u, t }) {
      const angle = t * Math.PI / 7;
      const crest = 0.5 - 0.5 * Math.cos(angle);
      const bank = Math.sin(t * 0.29);
      return {
        x: 2.6 * bank, y: 0.8 + 7.3 * crest,
        lookX: 1.6 * bank - 1.5 * Math.cos(t * 0.29),
        lookY: 1.7 + 2.8 * Math.sin(angle) - 1.8 * crest + easeInOut(u),
        fov: 61 - 3 * Math.sin(angle), roll: 0.077 * bank, gain: 1.45,
      };
    },
  },
  a6_boss: {
    dur: 20,
    sample({ u, t }) {
      // 设施失控：快速颠簸 + 两次下坠 + 车体倾斜
      const p = seg(u, [[0, 0], [0.15, 0.12], [0.35, 0.34], [0.5, 0.46], [0.72, 0.76], [1, 0.98]]);
      const drop = window01(u, 0.3, 0.42) + window01(u, 0.62, 0.74);
      return {
        x: Math.sin(t * 1.1) * 1.5,
        y: BASE_Y - 0.7 * drop + 0.6 * bell(u, 0.5, 0.2) + Math.sin(t * 1.4) * 0.08,
        z: -18 * p,
        lookX: Math.sin(t * 1.1) * 3.4,
        lookY: BASE_LOOK_Y + 1.2 * easeOutCubic(u) + 0.8 * drop,
        fov: 56 + 3 * drop - 3 * easeInOut(u),
        roll: Math.sin(t * 1.2) * 0.035,
        gain: 0.35 + 1.7 * travelSpeed(u) + 0.6 * drop,
      };
    },
  },

  // 贴水入弯，连穿肋拱，弯心侧倾后回正。
  b4_mid: {
    dur: 22, speed: 10.4, period: 11,
    sample({ u, t }) {
      const bend = Math.sin(t * 0.35);
      const low = easeOutCubic(u * 3);
      return {
        x: 1.85 * bend, y: 2.4 - 3.4 * low + 0.75 * Math.sin(t * 0.57),
        lookX: 2.25 * bend + 0.95 * Math.cos(t * 0.35), lookY: -2.5 + 2.5 * low,
        fov: 66 - 4 * low + 2 * Math.cos(t * 0.57), roll: -0.089 * bend, gain: 1.5,
      };
    },
  },
  b4_boss: {
    dur: 15,
    sample({ u, t }) {
      // 双轮对转：镜头在两侧巨轮之间穿插，车身大幅侧倾（推进更快）
      const p = seg(u, [[0, 0], [0.1, 0.2], [0.45, 0.7], [0.8, 0.97], [1, 1]]);
      return {
        x: Math.sin(t * 0.85) * 2.6,
        y: 1.2 - 0.15 * easeInOut(u),
        z: -24 * p,
        lookX: Math.sin(t * 0.85) * 3.2,
        lookY: 1.0 + 1.2 * easeOutCubic(u),
        fov: 58 - 7 * easeInOut(u),
        roll: Math.sin(t * 0.85) * 0.05,
        gain: 0.4 + 2.1 * travelSpeed(u),
      };
    },
  },

  // 高处入巷，从一侧檐下切到对面，转头比横移稍早。
  b5_mid: {
    dur: 32, speed: 6.8, period: 16,
    sample({ u, t }) {
      const turn = Math.tanh(1.5 * Math.sin(t * 0.25));
      const dive = easeInOut(u * 3);
      return {
        x: 3.25 * turn, y: 8.5 - 7.8 * dive + 1.6 * Math.sin(t * 0.33),
        lookX: 3.8 * Math.sin(t * 0.25 + 0.95), lookY: -3.3 + 5.4 * dive,
        fov: 62 - 4 * dive + 2 * turn, roll: 0.042 * turn, gain: 1.12,
      };
    },
  },
  b5_boss: {
    dur: 24,
    sample({ u, t }) {
      // 世界第一等大招牌：终段仰头，视野随霓虹轻微收放
      const p = seg(u, [[0, 0], [0.15, 0.1], [0.45, 0.46], [0.7, 0.78], [1, 0.98]]);
      const up = easeInOut((u - 0.5) / 0.5);
      const flicker = 0.55 * Math.max(0, Math.sin(t * 3.1)) ** 8;
      return {
        x: Math.sin(t * 0.3) * 0.8,
        y: BASE_Y - 0.2 * up,
        z: -18 * p,
        lookX: 1.6 * Math.sin(t * 0.25),
        lookY: BASE_LOOK_Y + 3.6 * clamp01(up),
        fov: 57 - 4.5 * easeInOut(u) + flicker,
        roll: Math.sin(t * 0.4) * 0.01,
        gain: 0.36 + 1.7 * travelSpeed(u),
      };
    },
  },

  // 从水线穿过供塔，再沿雾柱缓升，俯望莲座。
  b6_mid: {
    dur: 34, speed: 4.1, period: 34,
    sample({ u, t }) {
      const rise = easeInOut(u);
      const drift = Math.sin(t * 0.12);
      return {
        x: 2.1 * drift, y: -0.7 + 5.8 * rise + 2.8 * Math.sin(t * 0.19),
        lookX: 2.9 * drift, lookY: -1 + 3.8 * rise + 1.2 * Math.cos(t * 0.19),
        fov: 61 - 4 * rise + 1.6 * drift, roll: -0.022 * drift, gain: 0.85,
      };
    },
  },
  b6_boss: {
    dur: 24,
    sample({ u }) {
      // 绕王座半圈：先推进，再环绕，最后停在正对宝瓶的角度
      const adv = seg(u, [[0, 0], [0.5, 0.8], [1, 1]]);
      const ang = (u - 0.35) * Math.PI * 0.9;
      const orbitR = 3.2 * clamp01((u - 0.35) / 0.65);
      return {
        x: Math.sin(ang) * orbitR,
        y: BASE_Y + 0.9 * easeInOut(u),
        z: -16 * adv - Math.cos(ang) * orbitR * 0.3,
        lookX: 0,
        lookY: BASE_LOOK_Y + 3.2 * easeInOut(u),
        fov: 58 - 6 * easeInOut(u),
        roll: Math.sin(ang) * 0.012,
        gain: 0.3 + 1.2 * travelSpeed(u),
      };
    },
  },

  // 进纸时两侧纸架轮流逼近，翻版时镜头跨过装订线。
  ex_mid: {
    dur: 28, speed: 8.6, period: 8,
    sample({ u, t }) {
      const feed = Math.tanh(Math.sin(t * 0.39) * 1.65);
      const flip = Math.sin(t * 0.39 + 0.67);
      const high = 1 - easeOutCubic(u * 2);
      return {
        x: 3.4 * feed, y: 1.2 + 4.2 * high + 1.6 * flip,
        lookX: 4.3 * flip, lookY: 1.9 - 5 * high - 1.2 * feed,
        fov: 61 + 2.5 * Math.cos(t * 0.78), roll: -0.048 * flip, gain: 1.55,
      };
    },
  },
  ex_boss: {
    dur: 18,
    sample({ u, t }) {
      // 覆写终局：高速冲刺 + 连续甩头 + 平滑故障抖动（同样避免二值跳变）
      const p = seg(u, [[0, 0], [0.15, 0.18], [0.4, 0.5], [0.62, 0.8], [0.85, 0.97], [1, 1]]);
      const scan = Math.tanh(Math.sin(t * 0.9) * 1.6) * 5.2 * (1 - 0.25 * easeInOut(u));
      const glitch = Math.pow(Math.max(0, Math.sin(t * 2.3 + 0.4)), 8);
      return {
        x: Math.sin(t * 1.2) * 1.2,
        y: BASE_Y - 0.2 * easeInOut(u) + glitch * 0.02,
        z: -22 * p,
        lookX: scan + Math.sin(t * 11) * 0.3 * glitch,
        lookY: BASE_LOOK_Y + 1.8 * easeOutCubic(u),
        fov: 59 - 8 * easeInOut(u) + glitch * 1.2,
        roll: Math.sin(t * 0.8) * 0.012 + glitch * 0.014,
        gain: 0.4 + 2.1 * travelSpeed(u) + glitch * 0.5,
      };
    },
  },
};

/** 兜底导演（未登记 mode 时仍能工作，保持向前旅程感） */
const DEFAULT_DIRECTOR = {
  dur: 28,
  sample({ u, t }) {
    const p = easeInOut(u);
    return {
      x: Math.sin(t * 0.17) * 0.3,
      y: BASE_Y - 0.2 * p,
      z: -16 * p,
      lookX: 0,
      lookY: BASE_LOOK_Y + 0.8 * p,
      fov: 56 - 3 * p,
      roll: Math.sin(t * 0.1) * 0.003,
      gain: 0.3 + 1.4 * travelSpeed(u),
    };
  },
};

/**
 * @param {string} mode
 * @param {string} [stage]
 */
export function makeCameraDirector(mode, stage) {
  const d = DIRECTORS[mode] || (stage ? DIRECTORS[stage] : null) || DEFAULT_DIRECTOR;
  // 道中按路程采样。速度始终为正，开场与续航共用同一条曲线，接点没有刹停。
  const omega = d.period ? 2 * Math.PI / d.period : 0;
  const distance = (t) => d.speed * (t + 0.42 * Math.sin(omega * t) / omega);
  return {
    dur: d.dur,
    cruise: d.speed ? (over) => distance(d.dur + over) - distance(d.dur) : null,
    sample(args = {}) {
      const u = clamp01(args.u ?? 0);
      const t = args.t ?? 0;
      if (d.speed) return { ...d.sample({ ...args, u, t }), z: -distance(u * d.dur) };
      // Boss 登场保留推镜，随后放缓横摇与环绕，让弹幕成为主要运动。
      const panTime = 0.22 * t + 4 * (1 - Math.exp(-t / 6));
      return d.sample({ ...args, u, t: panTime });
    },
  };
}

/** 供测试/调试：全部已登记导演的 mode 列表 */
export function cameraDirectorModes() {
  return Object.keys(DIRECTORS);
}

/** 供测试/调试：杜绝所有关卡共用同一导演实现 */
export function cameraDirectorSource(mode) {
  return DIRECTORS[mode] ? DIRECTORS[mode].sample.toString() : null;
}
