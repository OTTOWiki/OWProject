/**
 * 道中敌机原型（B2 起步）：把「一只怪的开火表」从章节函数里抽出来。
 * 仅覆盖已迁移的 aim 系；特殊章仍可直接写 tracks/raw script。
 */
import { mob, elite, timer } from './_shared.js';
import { LOGICAL_W, LOGICAL_H } from '../config.js';
import { acquireBullet } from '../bulletPool.js';
import { spawnAimed, spawnAimedLaser, spawnRingAt } from '../patterns.js';
import { exHp, exSp, exN, exFire, C } from './ex_shared.js';

export const ARCHETYPES = {
  aimGreen: {
    hp: () => exHp(34),
    color: C.green,
    vy: 1.2,
    fire: {
      key: 's',
      interval: () => exFire(0.9),
      pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.3), color: en.color,
      }),
    },
  },
  aimFlank: {
    hp: () => exHp(32),
    color: C.blue,
    vy: 1.15,
    fire: {
      key: 's',
      interval: () => exFire(1.0),
      pattern: 'aimed',
      options: (game, en) => ({
        n: exN(2, 'even'), parity: 'even', type: 'dot',
        speed: exSp(2.2), spread: 0.22, color: en.color,
      }),
    },
  },
  aimBlue28: {
    hp: () => exHp(28),
    color: C.blue,
    vy: 1.15,
    fire: {
      key: 's',
      interval: () => exFire(1.05),
      pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.2), color: en.color,
      }),
    },
  },
  aimEcho: {
    hp: () => exHp(30),
    color: C.green,
    vy: 1.0,
    fire: {
      key: 's',
      interval: () => exFire(0.85),
      pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.3), color: en.color,
      }),
    },
  },
  aimWhite: {
    hp: () => exHp(28),
    color: C.white,
    vy: 1.25,
    fire: {
      key: 's',
      interval: () => exFire(1.0),
      pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.2), color: en.color,
      }),
    },
  },
  streamPink: {
    hp: () => exHp(30),
    color: C.pink,
    vx: 1.6,
    vy: 0.15,
    fire: {
      key: 's',
      interval: () => exFire(0.85),
      pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'rice', speed: exSp(2.4), color: en.color,
      }),
    },
  },
  laserCyan: {
    hp: () => exHp(38),
    color: C.cyan,
    vy: 0.2,
    fire: { key: 'L', interval: () => exFire(1.2), pattern: 'aimedLaser', color: C.cyan },
  },
  ringGold: {
    hp: () => exHp(50),
    color: C.gold,
    vy: 1.0,
    tick: (en) => {
      if (en.y > 100 && en.y < 160) en.vy = 0.12;
    },
    fire: {
      key: 'r',
      interval: () => exFire(1.5),
      pattern: 'ringAt',
      options: (game, en) => ({
        // 环弹起始角随机 ±0.8rad，避免全场环弹同步
        n: exN(12), speed: exSp(1.85), type: 'talisman', color: en.color,
        angle: en.age + (Math.random() * 2 - 1) * 0.8,
      }),
    },
  },
  ringDuoGold: {
    hp: () => exHp(45),
    color: C.gold,
    vy: 1.0,
    tick: (en) => { if (en.y > 115) en.vy = 0.15; },
    fire: {
      key: 'r',
      interval: () => exFire(1.3),
      pattern: 'ringAt',
      options: (game, en) => ({
        n: exN(10), speed: exSp(1.8), type: 'talisman', color: en.color, angle: en.age,
      }),
    },
  },
  ringDuoViolet: {
    hp: () => exHp(45),
    color: C.violet,
    vy: 1.0,
    tick: (en) => { if (en.y > 165) en.vy = 0.15; },
    fire: {
      key: 'r',
      interval: () => exFire(1.3),
      pattern: 'ringAt',
      options: (game, en) => ({
        n: exN(10), speed: exSp(1.8), type: 'dot', color: en.color, angle: en.age,
      }),
    },
  },
  hoverElitePink: {
    elite: true,
    hp: () => exHp(200),
    color: C.pink,
    vy: 0.25,
    fire: {
      key: 'a', interval: () => exFire(0.95), pattern: 'aimed',
      options: (game, en) => ({
        n: exN(3, 'even'), parity: 'even', type: 'medium',
        speed: exSp(2.0), spread: 0.22, color: en.color,
      }),
    },
  },
  coreGold: {
    elite: true,
    label: '议程核',
    hp: () => exHp(280),
    color: C.gold,
    vy: 0.1,
    fire: {
      key: 'a', interval: () => exFire(1.0), pattern: 'aimed',
      options: (game, en) => ({
        n: exN(3, 'odd'), parity: 'odd', type: 'talisman',
        speed: exSp(2.1), spread: 0.14, color: en.color,
      }),
    },
  },
  laserSniper: {
    hp: () => exHp(40),
    color: C.gold,
    vy: 0.2,
    fires: [
      { key: 'L', interval: () => exFire(1.7), pattern: 'aimedLaser', color: C.gold },
      {
        key: 's', interval: () => exFire(0.7), pattern: 'aimed',
        options: (game, en) => ({
          n: exN(2, 'even'), parity: 'even', type: 'dot',
          speed: exSp(2.3), spread: 0.28, color: C.white,
        }),
      },
    ],
  },
  aimHeavyBlue: {
    hp: () => exHp(26),
    color: C.blue,
    vy: 1.15,
    fire: {
      key: 's', interval: () => exFire(0.5), pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.3), color: en.color,
      }),
    },
  },
  aimHeavyPink: {
    hp: () => exHp(26),
    color: C.pink,
    vy: 1.15,
    fire: {
      key: 's', interval: () => exFire(0.5), pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.3), color: en.color,
      }),
    },
  },
  crossGreen: {
    hp: () => exHp(32),
    color: C.green,
    vx: 1.8,
    vy: 0.1,
    fire: {
      key: 's', interval: () => exFire(0.7), pattern: 'aimed',
      options: (game, en) => ({
        n: exN(2, 'even'), parity: 'even', type: 'rice',
        speed: exSp(2.2), spread: 0.2, color: en.color,
      }),
    },
  },
  aimViolet30: {
    hp: () => exHp(30),
    color: C.violet,
    vy: 0.9,
    fire: {
      key: 's', interval: () => exFire(0.5), pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.4), color: en.color,
      }),
    },
  },
  zigzagRed: {
    hp: () => exHp(34),
    color: C.red,
    vy: 1.1,
    tick: (en, game, dt) => {
      en.data.phase = (en.data.phase || 0) + dt * 2.2;
      en.x = LOGICAL_W / 2 + Math.sin(en.data.phase) * 110;
    },
    fire: {
      key: 's', interval: () => exFire(0.85), pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'rice', speed: exSp(2.3), color: en.color,
      }),
    },
  },
  fanBlue: {
    hp: () => exHp(38),
    color: C.blue,
    vy: 0.95,
    tick: (en) => { if (en.y > 90) en.vy = 0.18; },
    fire: {
      key: 'f', interval: () => exFire(0.75), pattern: 'fan',
      options: (game, en) => ({
        step: 0.12, spread: 0.2, count: 1, speed: exSp(2.1),
        type: 'rice', color: C.blue,
      }),
    },
  },
  rainSniperViolet: {
    elite: true,
    hp: () => exHp(150),
    color: C.violet,
    vy: 0.2,
    fire: {
      key: 'a', interval: () => exFire(1.0), pattern: 'aimed',
      options: (game, en) => ({
        n: exN(1, 'odd'), parity: 'odd', type: 'medium',
        speed: exSp(2.4), spread: 0.12, color: en.color,
      }),
    },
  },
  eliteFanGold: {
    elite: true,
    hp: () => exHp(220),
    color: C.gold,
    vy: 0.15,
    fires: [
      {
        key: 'f', interval: () => exFire(0.7), pattern: 'fan',
        options: () => ({
          step: 0.12, spread: 0.15, count: 2, speed: exSp(2.0),
          type: 'rice', color: C.gold,
        }),
      },
      {
        key: 'a', interval: () => exFire(1.2), pattern: 'aimed',
        options: (game, en) => ({
          n: exN(2, 'odd'), parity: 'odd', type: 'talisman',
          speed: exSp(2.3), spread: 0.12, color: C.white,
        }),
      },
    ],
  },
  dualColorOrange: {
    elite: true,
    hp: () => exHp(180),
    color: C.orange,
    vy: 0.2,
    fire: {
      key: 'f', interval: () => exFire(0.9), pattern: 'centerFan',
      options: (game, en) => ({
        count: 1, spread: 0.18, speed: exSp(2.2), type: 'talisman', color: C.orange,
      }),
    },
  },
  dualColorCyan: {
    elite: true,
    hp: () => exHp(180),
    color: C.cyan,
    vy: 0.2,
    fire: {
      key: 'f', interval: () => exFire(0.7), pattern: 'centerFan',
      options: (game, en) => ({
        count: 1, spread: 0.18, speed: exSp(2.2), type: 'dot', color: C.cyan,
      }),
    },
  },
  diagCyan: {
    hp: () => exHp(32),
    color: C.cyan,
    vx: 1.4,
    vy: 1.5,
    fire: {
      key: 's', interval: () => exFire(0.8), pattern: 'directAim',
      options: (game, en) => ({
        type: 'dot', speed: exSp(2.35), color: en.color,
      }),
    },
  },
  ringEvenViolet: {
    elite: true,
    hp: () => exHp(210),
    color: C.violet,
    vy: 0.15,
    fires: [
      {
        key: 'r', interval: () => exFire(1.55), pattern: 'ringAt',
        options: (game, en) => ({
          n: exN(10), speed: exSp(1.7), type: 'talisman', color: C.violet, angle: en.age,
        }),
      },
      {
        key: 'a', interval: () => exFire(0.9), pattern: 'aimed',
        options: (game, en) => ({
          n: exN(2, 'even'), parity: 'even', type: 'rice',
          speed: exSp(2.25), spread: 0.18, color: C.white,
        }),
      },
    ],
  },
  aimCyan28: {
    hp: () => exHp(28),
    color: C.cyan,
    vy: 0.9,
    fire: {
      key: 's', interval: () => exFire(0.55), pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.4), color: en.color,
      }),
    },
  },
  eliteSplitOrange: {
    elite: true,
    hp: () => exHp(180),
    color: C.orange,
    vy: 0.2,
    fires: [
      {
        key: 'big', interval: () => exFire(1.9), pattern: 'largeSplit',
        options: (game, en) => ({
          speed: exSp(1.2), type: 'large', color: C.orange, life: 5, gravity: 0.01,
          split: { n: exN(8), speed: exSp(1.5), type: 'dot', color: C.gold },
        }),
      },
      {
        key: 'a', interval: () => exFire(1.1), pattern: 'aimed',
        options: (game, en) => ({
          n: 1, parity: 'odd', type: 'rice', speed: exSp(2.2), color: C.white,
        }),
      },
    ],
  },
  eliteSplitCyan: {
    elite: true,
    hp: () => exHp(200),
    color: C.cyan,
    vy: 0.2,
    fires: [
      {
        key: 'big', interval: () => exFire(2.0), pattern: 'largeSplit',
        options: (game, en) => ({
          speed: exSp(1.2), type: 'large', color: C.cyan, life: 5, gravity: 0.01,
          split: { n: exN(10), speed: exSp(1.6), type: 'dot', color: C.white },
        }),
      },
      {
        key: 'a', interval: () => exFire(0.8), pattern: 'aimed',
        options: (game, en) => ({
          n: 1, parity: 'odd', type: 'talisman', speed: exSp(2.3), color: C.white,
        }),
      },
    ],
  },
  sideOrange: {
    hp: () => exHp(36),
    color: C.orange,
    vy: 0.7,
    fire: {
      key: 's', interval: () => exFire(0.65), pattern: 'sideFan',
      options: (game, en) => ({
        count: 1, speed: exSp(2.3), spread: exSp(0.55),
        type: 'dot', color: en.color,
      }),
    },
  },
  spiralPink: {
    elite: true,
    hp: () => exHp(220),
    color: C.pink,
    vy: 0.12,
    fires: [
      {
        key: 'sp', interval: () => exFire(0.22), pattern: 'spiral',
        options: (game, en) => ({
          step: 0.45, speed: exSp(2.0), type: 'dot', color: C.pink,
        }),
      },
      {
        key: 'a', interval: () => exFire(1.0), pattern: 'aimed',
        options: (game, en) => ({
          n: 1, parity: 'odd', type: 'rice', speed: exSp(2.35), color: C.white,
        }),
      },
    ],
  },
  aimOrange30: {
    hp: () => exHp(30), color: C.orange, vy: 0.9,
    fire: {
      key: 's', interval: () => exFire(0.5), pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'medium', speed: exSp(2.4), color: en.color,
      }),
    },
  },
  aimGreen32: {
    hp: () => exHp(32), color: C.green, vy: 1.1,
    fire: {
      key: 's', interval: () => exFire(0.8), pattern: 'aimed',
      options: (game, en) => ({
        n: exN(2, 'even'), parity: 'even', type: 'rice',
        speed: exSp(2.2), spread: 0.18, color: en.color,
      }),
    },
  },
  aimCyan34: {
    hp: () => exHp(34), color: C.cyan, vy: 1.0,
    fire: {
      key: 's', interval: () => exFire(0.85), pattern: 'aimed',
      options: (game, en) => ({
        n: exN(1, 'odd'), parity: 'odd', type: 'talisman',
        speed: exSp(2.3), spread: 0.12, color: en.color,
      }),
    },
  },
  aimWhite28: {
    hp: () => exHp(28), color: C.white, vy: 1.2,
    fire: {
      key: 's', interval: () => exFire(0.7), pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.1), color: en.color,
      }),
    },
  },
  dualAfterBlue: {
    hp: () => exHp(30), color: C.blue, vy: 1.1,
    eachTick: (en, game) => {
      game.spawnBullet(acquireBullet({
        x: en.x, y: en.y, angle: Math.PI / 2, speed: exSp(1.5),
        type: 'dot', color: C.gold, from: 'enemy',
      }));
    },
    fire: {
      key: 's', interval: () => exFire(0.9), pattern: 'aimed',
      options: (game, en) => ({
        n: exN(2, 'even'), parity: 'even', type: 'dot',
        speed: exSp(2.1), spread: 0.2, color: en.color,
      }),
    },
  },
  dualAfterOrange: {
    hp: () => exHp(30), color: C.orange, vy: 1.1,
    eachTick: (en, game) => {
      game.spawnBullet(acquireBullet({
        x: en.x, y: en.y, angle: Math.PI / 2, speed: exSp(1.5),
        type: 'dot', color: C.gold, from: 'enemy',
      }));
    },
    fire: {
      key: 's', interval: () => exFire(0.9), pattern: 'aimed',
      options: (game, en) => ({
        n: exN(2, 'even'), parity: 'even', type: 'dot',
        speed: exSp(2.1), spread: 0.2, color: en.color,
      }),
    },
  },
  aimWhite24: {
    hp: () => exHp(24), color: C.white, vy: 1.2,
    fire: {
      key: 's', interval: () => exFire(0.9), pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.2), color: en.color,
      }),
    },
  },
  ringWhite28: {
    hp: () => exHp(28), color: C.white, vy: 1.25,
    fire: {
      key: 's', interval: () => exFire(1.0), pattern: 'ringAt',
      options: (game, en) => ({
        n: exN(5), speed: exSp(1.8), type: 'dot', color: en.color,
      }),
    },
  },
  coreSpinGold: {
    elite: true,
    label: '旋核',
    hp: () => exHp(250),
    color: C.gold,
    vy: 0.08,
    fires: [
      {
        key: 'a', interval: () => exFire(0.9), pattern: 'aimed',
        options: (game, en) => ({
          n: exN(3, 'odd'), parity: 'odd', type: 'talisman',
          speed: exSp(2.0), spread: 0.15, color: C.gold,
        }),
      },
      {
        key: 'r', interval: () => exFire(1.2), pattern: 'ringSpin',
        options: (game, en) => ({
          step: 0.3, n: exN(10), speed: exSp(1.8), type: 'dot', color: C.white,
        }),
      },
    ],
  },
  spiralAfterViolet: {
    elite: true,
    hp: () => exHp(230),
    color: C.violet,
    vy: 0.1,
    fires: [
      {
        key: 'sp', interval: () => exFire(0.18), pattern: 'spiral',
        options: (game, en) => ({
          step: 0.4, speed: exSp(2.1), type: 'dot',
          color: C.violet, count: 2, colors: [C.violet, C.white],
        }),
      },
      {
        key: 'a', interval: () => exFire(0.9), pattern: 'aimed',
        options: (game, en) => ({
          n: exN(2, 'even'), parity: 'even', type: 'rice',
          speed: exSp(2.4), spread: 0.2, color: C.white,
        }),
      },
    ],
  },
  aimWhite26: {
    hp: () => exHp(26), color: C.white, vy: 1.3,
    fire: {
      key: 's', interval: () => exFire(0.9), pattern: 'aimed',
      options: (game, en) => ({
        n: 1, parity: 'odd', type: 'dot', speed: exSp(2.2), color: en.color,
      }),
    },
  },
  ringEvenAfterViolet: {
    elite: true,
    hp: () => exHp(210),
    color: C.violet,
    vy: 0.15,
    fire: {
      key: 'r', interval: () => exFire(0.9), pattern: 'altRingAim',
      options: (game, en) => ({
        ring: { n: exN(12), speed: exSp(1.7), type: 'talisman', color: C.violet },
        aimed: {
          n: exN(2, 'even'), parity: 'even', type: 'rice',
          speed: exSp(2.25), spread: 0.18, color: C.white,
        },
      }),
    },
  },
  laserRed: {
    hp: () => exHp(40), color: C.red, vy: 0.3,
    fire: { key: 'L', interval: () => 0.4, pattern: 'aimedLaser', color: C.red },
  },
  spiralFinalePink: {
    elite: true,
    hp: () => exHp(240),
    color: C.pink,
    vy: 0.12,
    fires: [
      {
        key: 'sp', interval: () => exFire(0.15), pattern: 'spiral',
        options: (game, en) => ({
          step: 0.5, speed: exSp(2.0), type: 'dot', angleStep: Math.PI / 2,
          color: C.pink, count: 2, colors: [C.pink, C.gold],
        }),
      },
      {
        key: 'a', interval: () => exFire(0.8), pattern: 'aimed',
        options: (game, en) => ({
          n: exN(3 + (Math.random() < 0.5 ? 1 : 0), 'odd'), parity: 'odd',
          type: 'rice', speed: exSp(2.5), spread: 0.15, color: C.white,
        }),
      },
    ],
  },
  hoverRingAfterGold: {
    hp: () => exHp(48), color: C.gold, vy: 1.0,
    tick: (en) => { if (en.y > 100 && en.y < 150) en.vy = 0.12; },
    fire: {
      key: 'r', interval: () => exFire(1.0), pattern: 'ringPair',
      options: (game, en) => ({
        a: { n: exN(10), speed: exSp(1.7), type: 'talisman', color: C.gold },
        b: { n: exN(8), speed: exSp(1.4), type: 'dot', color: C.white, angleMul: 0.6 },
      }),
    },
  },
  fanEchoPink: {
    hp: () => exHp(36), color: C.pink, vy: 0.9,
    tick: (en, game, dt) => {
      if (en.y > 90) en.vy = 0.15;
      en.data.a = (en.data.a ?? 0) + dt * 0.6;
      en.x += Math.sin(en.data.a) * 0.6;
    },
    fires: [
      {
        key: 'f', interval: () => exFire(0.7), pattern: 'aimFan',
        options: () => ({
          count: 2, spread: 0.18, speed: exSp(2.1),
          type: 'rice', color: C.pink,
        }),
      },
      {
        key: 'a', interval: () => exFire(0.6), pattern: 'aimed',
        options: (game, en) => ({
          n: 1, parity: 'odd', type: 'rice', speed: exSp(2.3), color: C.white,
        }),
      },
    ],
  },
  overwriteVioletA: {
    elite: true, hp: () => exHp(350), color: C.violet, vy: 0.15,
    fires: [
      { key: 'L', interval: () => exFire(1.0), pattern: 'aimedLaser', color: C.violet },
      {
        key: 'r', interval: () => exFire(2.5), pattern: 'ringAt',
        options: (game, en) => ({
          n: exN(16), speed: exSp(2.0), type: 'talisman', color: C.gold, angle: en.age,
        }),
      },
    ],
  },
  overwriteVioletB: {
    elite: true, hp: () => exHp(350), color: C.violet, vy: 0.15,
    fires: [
      { key: 'L', interval: () => exFire(1.2), pattern: 'aimedLaser', color: C.violet },
      {
        key: 'r', interval: () => exFire(2.8), pattern: 'ringAt',
        options: (game, en) => ({
          n: exN(14), speed: exSp(1.8), type: 'dot', color: C.pink, angle: en.age * 0.5,
        }),
      },
    ],
  },
  aimCyan: {
    hp: () => exHp(36),
    color: C.cyan,
    vy: 1.05,
    fire: {
      key: 's',
      interval: () => exFire(0.95),
      pattern: 'aimed',
      options: (game, en) => ({
        n: exN(2, 'even'), parity: 'even', type: 'rice',
        speed: exSp(2.15), spread: 0.2, color: en.color,
      }),
    },
  },
};

/**
 * 按原型生成一只 mob 并挂开火 script。
 * @param {object} g
 * @param {keyof typeof ARCHETYPES} id
 * @param {{ x: number, y?: number }} opts
 */
export function spawnArch(g, id, {
  x, y = -18, color, hp, vx, vy, data, fires: firesOverride, tick: tickOverride, skipEnter = false,
} = {}) {
  const a = ARCHETYPES[id];
  if (!a) throw new Error(`unknown archetype: ${id}`);
  const c = color ?? a.color;
  const made = a.elite
    ? elite({
      x, y, hp: hp ?? a.hp(g), color: c, kind: 'generic',
      ...(a.label ? { label: a.label } : {}),
    })
    : mob(x, y, hp ?? a.hp(g), c);
  const e = made;
  e.vx = vx ?? a.vx ?? 0;
  e.vy = vy ?? a.vy;
  if (skipEnter) {
    e.entering = false;
    e.x = x;
    e.y = y;
    e.enterY = y;
    e.invuln = 0;
  }
  if (data) e.data = { ...e.data, ...data };
  const fires = firesOverride || a.fires || [a.fire];
  const tick = tickOverride ?? a.tick;
  e.script = (en, d, game) => {
    a.eachTick?.(en, game);
    tick?.(en, game, d);
    for (const f of fires) {
      timer(en, f.key, f.interval(game), d, () => {
        if (f.when && !f.when(en)) return;
        if (f.pattern === 'aimed') {
          spawnAimed(game, en, game.player, f.options(game, en));
        } else if (f.pattern === 'aimedLaser') {
          spawnAimedLaser(game, en, game.player, f.color ?? en.color);
        } else if (f.pattern === 'ringAt') {
          const o = f.options(game, en);
          spawnRingAt(game, en.x, en.y, o.n, o.speed, o.type, o.color, o.angle);
        } else if (f.pattern === 'sideFan') {
          const o = f.options(game, en);
          const dir = en.x < LOGICAL_W / 2 ? 1 : -1;
          for (let i = -o.count; i <= o.count; i += 1) {
            game.spawnBullet(acquireBullet({
              x: en.x, y: en.y, vx: dir * o.speed, vy: i * o.spread,
              type: o.type, color: o.color, from: 'enemy',
            }));
          }
        } else if (f.pattern === 'spiral') {
          const o = f.options(game, en);
          en.data.a = (en.data.a ?? 0) + o.step;
          const count = o.count || 1;
          for (let i = 0; i < count; i += 1) {
            game.spawnBullet(acquireBullet({
              x: en.x, y: en.y, angle: en.data.a + i * (o.angleStep ?? Math.PI), speed: o.speed,
              type: o.type, color: o.colors?.[i] ?? o.color, from: 'enemy',
            }));
          }
        } else if (f.pattern === 'altRingAim') {
          const o = f.options(game, en);
          en.data.alt = (en.data.alt || 0) + 1;
          if (en.data.alt % 2) {
            spawnRingAt(
              game, en.x, en.y, o.ring.n, o.ring.speed, o.ring.type, o.ring.color, en.age,
            );
          } else {
            spawnAimed(game, en, game.player, o.aimed);
          }
        } else if (f.pattern === 'ringPair') {
          const o = f.options(game, en);
          spawnRingAt(game, en.x, en.y, o.a.n, o.a.speed, o.a.type, o.a.color, en.age);
          spawnRingAt(
            game, en.x, en.y, o.b.n, o.b.speed, o.b.type, o.b.color,
            en.age * (o.b.angleMul ?? 0.6),
          );
        } else if (f.pattern === 'ringSpin') {
          const o = f.options(game, en);
          en.data.a = (en.data.a ?? 0) + o.step;
          spawnRingAt(game, en.x, en.y, o.n, o.speed, o.type, o.color, en.data.a);
        } else if (f.pattern === 'cross4') {
          const o = f.options(game, en);
          const base = Math.atan2(game.player.y - en.y, game.player.x - en.x);
          for (let i = 0; i < 4; i += 1) {
            game.spawnBullet(acquireBullet({
              x: en.x, y: en.y, angle: base + (i * Math.PI) / 2 + Math.PI / 4,
              speed: o.speed, type: o.type, color: o.color, from: 'enemy',
            }));
          }
        } else if (f.pattern === 'largeSplit') {
          const o = f.options(game, en);
          game.spawnBullet(acquireBullet({
            x: en.x, y: en.y, vx: 0, vy: o.speed, type: o.type, color: o.color,
            from: 'enemy', gravity: o.gravity, life: o.life,
            onSplit: (self) => spawnRingAt(
              game, self.x, self.y, o.split.n, o.split.speed, o.split.type, o.split.color,
            ),
          }));
        } else if (f.pattern === 'directAim') {
          const o = f.options(game, en);
          const ang = Math.atan2(game.player.y - en.y, game.player.x - en.x);
          game.spawnBullet(acquireBullet({
            x: en.x, y: en.y, angle: ang, speed: o.speed,
            type: o.type, color: o.color, from: 'enemy',
          }));
        } else if (f.pattern === 'centerFan') {
          const o = f.options(game, en);
          const base = Math.atan2(LOGICAL_H / 2 - en.y, LOGICAL_W / 2 - en.x);
          for (let i = -o.count; i <= o.count; i += 1) {
            game.spawnBullet(acquireBullet({
              x: en.x, y: en.y, angle: base + i * o.spread, speed: o.speed,
              type: o.type, color: o.color, from: 'enemy',
            }));
          }
        } else if (f.pattern === 'aimFan') {
          const o = f.options(game, en);
          const base = Math.atan2(game.player.y - en.y, game.player.x - en.x);
          for (let i = -o.count; i <= o.count; i += 1) {
            game.spawnBullet(acquireBullet({
              x: en.x, y: en.y, angle: base + i * o.spread, speed: o.speed,
              type: o.type, color: o.color, from: 'enemy',
            }));
          }
        } else if (f.pattern === 'fan') {
          const o = f.options(game, en);
          en.data.a = (en.data.a ?? Math.PI * 0.55) + o.step;
          const from = o.from ?? -o.count;
          const to = o.to ?? o.count;
          for (let i = from; i <= to; i += 1) {
            game.spawnBullet(acquireBullet({
              x: en.x, y: en.y, angle: en.data.a + i * o.spread,
              speed: o.speed, type: o.type, color: o.color, from: 'enemy',
            }));
          }
        }
      });
    }
  };
  g.spawnEnemy(e);
  return e;
}
