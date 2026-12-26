/**
 * EX 道中敌机原型。tick 控制移动，fire 用敌机自己的 timer 调用弹幕函数。
 */
import { mob, elite, timer } from './_shared.js';
import { LOGICAL_W, LOGICAL_H } from '../config.js';
import { acquireBullet } from '../bulletPool.js';
import { aimAngle, spawnAimed, spawnAimedLaser, spawnRingAt } from '../patterns.js';
import { exHp, exSp, exN, exFire, C } from './ex_shared.js';

// EX 手写扇形按固定路数出弹，不再套用狙击弹的发数倍率。
function fixedFan(game, en, base, first, last, spread, speed, type, color) {
  for (let i = first; i <= last; i++) {
    game.spawnBullet(acquireBullet({
      x: en.x, y: en.y, angle: base + i * spread, speed, type, color, from: 'enemy',
    }));
  }
}

export function sweepFan(game, en, { first, last, spread, speed, color }) {
  en.data.a = (en.data.a ?? Math.PI * 0.55) + 0.12;
  fixedFan(game, en, en.data.a, first, last, spread, speed, 'rice', color);
}

export function sideFan(game, en, count, spread, color) {
  const vx = en.x < LOGICAL_W / 2 ? exSp(2.3) : -exSp(2.3);
  for (let i = -count; i <= count; i++) {
    game.spawnBullet(acquireBullet({
      x: en.x, y: en.y, vx, vy: i * spread, type: 'dot', color, from: 'enemy',
    }));
  }
}

export function splitSeed(game, en, { speed, color, count, splitSpeed, splitColor }) {
  game.spawnBullet(acquireBullet({
    x: en.x, y: en.y, vx: 0, vy: speed, type: 'large', color, from: 'enemy',
    gravity: 0.01, life: 5,
    onSplit: (self) => spawnRingAt(game, self.x, self.y, count, splitSpeed, 'dot', splitColor),
  }));
}

function spiral(game, en, step, speed, color, secondColor, offset = Math.PI) {
  en.data.a = (en.data.a ?? 0) + step;
  for (let i = 0; i < (secondColor ? 2 : 1); i++) {
    game.spawnBullet(acquireBullet({
      x: en.x, y: en.y, angle: en.data.a + i * offset, speed,
      type: 'dot', color: i === 0 ? color : secondColor, from: 'enemy',
    }));
  }
}

const CENTER = { x: LOGICAL_W / 2, y: LOGICAL_H / 2 };

export const ARCHETYPES = {
  aimGreen: {
    hp: () => exHp(34),
    color: C.green,
    vy: 1.2,
    fire(en, d, game) {
      timer(en, 's', exFire(0.9), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.3), color: en.color,
        });
      });
    },
  },
  aimFlank: {
    hp: () => exHp(32),
    color: C.blue,
    vy: 1.15,
    fire(en, d, game) {
      timer(en, 's', exFire(1.0), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(2, 'even'), parity: 'even', type: 'dot',
          speed: exSp(2.2), spread: 0.22, color: en.color,
        });
      });
    },
  },
  aimBlue28: {
    hp: () => exHp(28),
    color: C.blue,
    vy: 1.15,
    fire(en, d, game) {
      timer(en, 's', exFire(1.05), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.2), color: en.color,
        });
      });
    },
  },
  aimEcho: {
    hp: () => exHp(30),
    color: C.green,
    vy: 1.0,
    fire(en, d, game) {
      timer(en, 's', exFire(0.85), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.3), color: en.color,
        });
      });
    },
  },
  aimWhite: {
    hp: () => exHp(28),
    color: C.white,
    vy: 1.25,
    fire(en, d, game) {
      timer(en, 's', exFire(1.0), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.2), color: en.color,
        });
      });
    },
  },
  streamPink: {
    hp: () => exHp(30),
    color: C.pink,
    vx: 1.6,
    vy: 0.15,
    fire(en, d, game) {
      timer(en, 's', exFire(0.85), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'rice', speed: exSp(2.4), color: en.color,
        });
      });
    },
  },
  laserCyan: {
    hp: () => exHp(38),
    color: C.cyan,
    vy: 0.2,
    fire(en, d, game) {
      timer(en, 'L', exFire(1.2), d, () => spawnAimedLaser(game, en, game.player, C.cyan));
    },
  },
  ringGold: {
    hp: () => exHp(50),
    color: C.gold,
    vy: 1.0,
    tick: (en) => {
      if (en.y > 100 && en.y < 160) en.vy = 0.12;
    },
    fire(en, d, game) {
      timer(en, 'r', exFire(1.5), d, () => {
        const angle = en.age + (Math.random() * 2 - 1) * 0.8;
        spawnRingAt(game, en.x, en.y, exN(12), exSp(1.85), 'talisman', en.color, angle);
      });
    },
  },
  ringDuoGold: {
    hp: () => exHp(45),
    color: C.gold,
    vy: 1.0,
    tick: (en) => { if (en.y > 115) en.vy = 0.15; },
    fire(en, d, game) {
      timer(en, 'r', exFire(1.3), d, () => {
        spawnRingAt(game, en.x, en.y, exN(10), exSp(1.8), 'talisman', en.color, en.age);
      });
    },
  },
  ringDuoViolet: {
    hp: () => exHp(45),
    color: C.violet,
    vy: 1.0,
    tick: (en) => { if (en.y > 165) en.vy = 0.15; },
    fire(en, d, game) {
      timer(en, 'r', exFire(1.3), d, () => {
        spawnRingAt(game, en.x, en.y, exN(10), exSp(1.8), 'dot', en.color, en.age);
      });
    },
  },
  hoverElitePink: {
    elite: true,
    hp: () => exHp(200),
    color: C.pink,
    vy: 0.25,
    fire(en, d, game) {
      timer(en, 'a', exFire(0.95), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(3, 'even'), parity: 'even', type: 'medium',
          speed: exSp(2.0), spread: 0.22, color: en.color,
        });
      });
    },
  },
  coreGold: {
    elite: true,
    label: '议程核',
    hp: () => exHp(280),
    color: C.gold,
    vy: 0.1,
    fire(en, d, game) {
      timer(en, 'a', exFire(1.0), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(3, 'odd'), parity: 'odd', type: 'talisman',
          speed: exSp(2.1), spread: 0.14, color: en.color,
        });
      });
    },
  },
  laserSniper: {
    hp: () => exHp(40),
    color: C.gold,
    vy: 0.2,
    fire(en, d, game) {
      timer(en, 'L', exFire(1.7), d, () => spawnAimedLaser(game, en, game.player, C.gold));
      timer(en, 's', exFire(0.7), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(2, 'even'), parity: 'even', type: 'dot',
          speed: exSp(2.3), spread: 0.28, color: C.white,
        });
      });
    },
  },
  aimHeavyBlue: {
    hp: () => exHp(26),
    color: C.blue,
    vy: 1.15,
    fire(en, d, game) {
      timer(en, 's', exFire(0.5), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.3), color: en.color,
        });
      });
    },
  },
  aimHeavyPink: {
    hp: () => exHp(26),
    color: C.pink,
    vy: 1.15,
    fire(en, d, game) {
      timer(en, 's', exFire(0.5), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.3), color: en.color,
        });
      });
    },
  },
  crossGreen: {
    hp: () => exHp(32),
    color: C.green,
    vx: 1.8,
    vy: 0.1,
    fire(en, d, game) {
      timer(en, 's', exFire(0.7), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(2, 'even'), parity: 'even', type: 'rice',
          speed: exSp(2.2), spread: 0.2, color: en.color,
        });
      });
    },
  },
  aimViolet30: {
    hp: () => exHp(30),
    color: C.violet,
    vy: 0.9,
    fire(en, d, game) {
      timer(en, 's', exFire(0.5), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.4), color: en.color,
        });
      });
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
    fire(en, d, game) {
      timer(en, 's', exFire(0.85), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'rice', speed: exSp(2.3), color: en.color,
        });
      });
    },
  },
  fanBlue: {
    hp: () => exHp(38),
    color: C.blue,
    vy: 0.95,
    tick: (en) => { if (en.y > 90) en.vy = 0.18; },
    fire(en, d, game) {
      timer(en, 'f', exFire(0.75), d, () => {
        sweepFan(game, en, {
          first: -1, last: 1, spread: 0.2, speed: exSp(2.1), color: C.blue,
        });
      });
    },
  },
  rainSniperViolet: {
    elite: true,
    hp: () => exHp(150),
    color: C.violet,
    vy: 0.2,
    fire(en, d, game) {
      timer(en, 'a', exFire(1.0), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(1, 'odd'), parity: 'odd', type: 'medium',
          speed: exSp(2.4), spread: 0.12, color: en.color,
        });
      });
    },
  },
  eliteFanGold: {
    elite: true,
    hp: () => exHp(220),
    color: C.gold,
    vy: 0.15,
    fire(en, d, game) {
      timer(en, 'f', exFire(0.7), d, () => {
        sweepFan(game, en, {
          first: -2, last: 2, spread: 0.15, speed: exSp(2.0), color: C.gold,
        });
      });
      timer(en, 'a', exFire(1.2), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(2, 'odd'), parity: 'odd', type: 'talisman',
          speed: exSp(2.3), spread: 0.12, color: C.white,
        });
      });
    },
  },
  dualColorOrange: {
    elite: true,
    hp: () => exHp(180),
    color: C.orange,
    vy: 0.2,
    fire(en, d, game) {
      timer(en, 'f', exFire(0.9), d, () => {
        fixedFan(game, en, aimAngle(en, CENTER), -1, 1, 0.18, exSp(2.2), 'talisman', C.orange);
      });
    },
  },
  dualColorCyan: {
    elite: true,
    hp: () => exHp(180),
    color: C.cyan,
    vy: 0.2,
    fire(en, d, game) {
      timer(en, 'f', exFire(0.7), d, () => {
        fixedFan(game, en, aimAngle(en, CENTER), -1, 1, 0.18, exSp(2.2), 'dot', C.cyan);
      });
    },
  },
  diagCyan: {
    hp: () => exHp(32),
    color: C.cyan,
    vx: 1.4,
    vy: 1.5,
    fire(en, d, game) {
      timer(en, 's', exFire(0.8), d, () => {
        game.spawnBullet(acquireBullet({
          x: en.x, y: en.y, angle: aimAngle(en, game.player), speed: exSp(2.35),
          type: 'dot', color: en.color, from: 'enemy',
        }));
      });
    },
  },
  ringEvenViolet: {
    elite: true,
    hp: () => exHp(210),
    color: C.violet,
    vy: 0.15,
    fire(en, d, game) {
      timer(en, 'r', exFire(1.55), d, () => {
        spawnRingAt(game, en.x, en.y, exN(10), exSp(1.7), 'talisman', C.violet, en.age);
      });
      timer(en, 'a', exFire(0.9), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(2, 'even'), parity: 'even', type: 'rice',
          speed: exSp(2.25), spread: 0.18, color: C.white,
        });
      });
    },
  },
  aimCyan28: {
    hp: () => exHp(28),
    color: C.cyan,
    vy: 0.9,
    fire(en, d, game) {
      timer(en, 's', exFire(0.55), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.4), color: en.color,
        });
      });
    },
  },
  eliteSplitOrange: {
    elite: true,
    hp: () => exHp(180),
    color: C.orange,
    vy: 0.2,
    fire(en, d, game) {
      timer(en, 'big', exFire(1.9), d, () => {
        splitSeed(game, en, {
          speed: exSp(1.2), color: C.orange, count: exN(8), splitSpeed: exSp(1.5), splitColor: C.gold,
        });
      });
      timer(en, 'a', exFire(1.1), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'rice', speed: exSp(2.2), color: C.white,
        });
      });
    },
  },
  eliteSplitCyan: {
    elite: true,
    hp: () => exHp(200),
    color: C.cyan,
    vy: 0.2,
    fire(en, d, game) {
      timer(en, 'big', exFire(2.0), d, () => {
        splitSeed(game, en, {
          speed: exSp(1.2), color: C.cyan, count: exN(10), splitSpeed: exSp(1.6), splitColor: C.white,
        });
      });
      timer(en, 'a', exFire(0.8), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'talisman', speed: exSp(2.3), color: C.white,
        });
      });
    },
  },
  sideOrange: {
    hp: () => exHp(36),
    color: C.orange,
    vy: 0.7,
    fire(en, d, game) {
      timer(en, 's', exFire(0.65), d, () => sideFan(game, en, 1, exSp(0.55), en.color));
    },
  },
  spiralPink: {
    elite: true,
    hp: () => exHp(220),
    color: C.pink,
    vy: 0.12,
    fire(en, d, game) {
      timer(en, 'sp', exFire(0.22), d, () => spiral(game, en, 0.45, exSp(2.0), C.pink));
      timer(en, 'a', exFire(1.0), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'rice', speed: exSp(2.35), color: C.white,
        });
      });
    },
  },
  aimOrange30: {
    hp: () => exHp(30), color: C.orange, vy: 0.9,
    fire(en, d, game) {
      timer(en, 's', exFire(0.5), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'medium', speed: exSp(2.4), color: en.color,
        });
      });
    },
  },
  aimGreen32: {
    hp: () => exHp(32), color: C.green, vy: 1.1,
    fire(en, d, game) {
      timer(en, 's', exFire(0.8), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(2, 'even'), parity: 'even', type: 'rice',
          speed: exSp(2.2), spread: 0.18, color: en.color,
        });
      });
    },
  },
  aimCyan34: {
    hp: () => exHp(34), color: C.cyan, vy: 1.0,
    fire(en, d, game) {
      timer(en, 's', exFire(0.85), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(1, 'odd'), parity: 'odd', type: 'talisman',
          speed: exSp(2.3), spread: 0.12, color: en.color,
        });
      });
    },
  },
  aimWhite28: {
    hp: () => exHp(28), color: C.white, vy: 1.2,
    fire(en, d, game) {
      timer(en, 's', exFire(0.7), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.1), color: en.color,
        });
      });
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
    fire(en, d, game) {
      timer(en, 's', exFire(0.9), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(2, 'even'), parity: 'even', type: 'dot',
          speed: exSp(2.1), spread: 0.2, color: en.color,
        });
      });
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
    fire(en, d, game) {
      timer(en, 's', exFire(0.9), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(2, 'even'), parity: 'even', type: 'dot',
          speed: exSp(2.1), spread: 0.2, color: en.color,
        });
      });
    },
  },
  aimWhite24: {
    hp: () => exHp(24), color: C.white, vy: 1.2,
    fire(en, d, game) {
      timer(en, 's', exFire(0.9), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.2), color: en.color,
        });
      });
    },
  },
  ringWhite28: {
    hp: () => exHp(28), color: C.white, vy: 1.25,
    fire(en, d, game) {
      timer(en, 's', exFire(1.0), d, () => spawnRingAt(game, en.x, en.y, exN(5), exSp(1.8), 'dot', en.color));
    },
  },
  coreSpinGold: {
    elite: true,
    label: '旋核',
    hp: () => exHp(250),
    color: C.gold,
    vy: 0.08,
    fire(en, d, game) {
      timer(en, 'a', exFire(0.9), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(3, 'odd'), parity: 'odd', type: 'talisman',
          speed: exSp(2.0), spread: 0.15, color: C.gold,
        });
      });
      timer(en, 'r', exFire(1.2), d, () => {
        en.data.a = (en.data.a ?? 0) + 0.3;
        spawnRingAt(game, en.x, en.y, exN(10), exSp(1.8), 'dot', C.white, en.data.a);
      });
    },
  },
  spiralAfterViolet: {
    elite: true,
    hp: () => exHp(230),
    color: C.violet,
    vy: 0.1,
    fire(en, d, game) {
      timer(en, 'sp', exFire(0.18), d, () => spiral(game, en, 0.4, exSp(2.1), C.violet, C.white));
      timer(en, 'a', exFire(0.9), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(2, 'even'), parity: 'even', type: 'rice',
          speed: exSp(2.4), spread: 0.2, color: C.white,
        });
      });
    },
  },
  aimWhite26: {
    hp: () => exHp(26), color: C.white, vy: 1.3,
    fire(en, d, game) {
      timer(en, 's', exFire(0.9), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'dot', speed: exSp(2.2), color: en.color,
        });
      });
    },
  },
  ringEvenAfterViolet: {
    elite: true,
    hp: () => exHp(210),
    color: C.violet,
    vy: 0.15,
    fire(en, d, game) {
      timer(en, 'r', exFire(0.9), d, () => {
        en.data.alt = (en.data.alt || 0) + 1;
        if (en.data.alt % 2) {
          spawnRingAt(game, en.x, en.y, exN(12), exSp(1.7), 'talisman', C.violet, en.age);
        } else {
          spawnAimed(game, en, game.player, {
            n: exN(2, 'even'), parity: 'even', type: 'rice',
            speed: exSp(2.25), spread: 0.18, color: C.white,
          });
        }
      });
    },
  },
  laserRed: {
    hp: () => exHp(40), color: C.red, vy: 0.3,
    fire(en, d, game) {
      timer(en, 'L', 0.4, d, () => spawnAimedLaser(game, en, game.player, C.red));
    },
  },
  spiralFinalePink: {
    elite: true,
    hp: () => exHp(240),
    color: C.pink,
    vy: 0.12,
    fire(en, d, game) {
      timer(en, 'sp', exFire(0.15), d, () => spiral(game, en, 0.5, exSp(2.0), C.pink, C.gold, Math.PI / 2));
      timer(en, 'a', exFire(0.8), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(3 + (Math.random() < 0.5 ? 1 : 0), 'odd'), parity: 'odd', type: 'rice',
          speed: exSp(2.5), spread: 0.15, color: C.white,
        });
      });
    },
  },
  hoverRingAfterGold: {
    hp: () => exHp(48), color: C.gold, vy: 1.0,
    tick: (en) => { if (en.y > 100 && en.y < 150) en.vy = 0.12; },
    fire(en, d, game) {
      timer(en, 'r', exFire(1.0), d, () => {
        spawnRingAt(game, en.x, en.y, exN(10), exSp(1.7), 'talisman', C.gold, en.age);
        spawnRingAt(game, en.x, en.y, exN(8), exSp(1.4), 'dot', C.white, en.age * 0.6);
      });
    },
  },
  fanEchoPink: {
    hp: () => exHp(36), color: C.pink, vy: 0.9,
    tick: (en, game, dt) => {
      if (en.y > 90) en.vy = 0.15;
      en.data.a = (en.data.a ?? 0) + dt * 0.6;
      en.x += Math.sin(en.data.a) * 0.6;
    },
    fire(en, d, game) {
      timer(en, 'f', exFire(0.7), d, () => {
        fixedFan(game, en, aimAngle(en, game.player), -2, 2, 0.18, exSp(2.1), 'rice', C.pink);
      });
      timer(en, 'a', exFire(0.6), d, () => {
        spawnAimed(game, en, game.player, {
          n: 1, parity: 'odd', type: 'rice', speed: exSp(2.3), color: C.white,
        });
      });
    },
  },
  overwriteVioletA: {
    elite: true, hp: () => exHp(350), color: C.violet, vy: 0.15,
    fire(en, d, game) {
      timer(en, 'L', exFire(1.0), d, () => spawnAimedLaser(game, en, game.player, C.violet));
      timer(en, 'r', exFire(2.5), d, () => {
        spawnRingAt(game, en.x, en.y, exN(16), exSp(2.0), 'talisman', C.gold, en.age);
      });
    },
  },
  overwriteVioletB: {
    elite: true, hp: () => exHp(350), color: C.violet, vy: 0.15,
    fire(en, d, game) {
      timer(en, 'L', exFire(1.2), d, () => spawnAimedLaser(game, en, game.player, C.violet));
      timer(en, 'r', exFire(2.8), d, () => {
        spawnRingAt(game, en.x, en.y, exN(14), exSp(1.8), 'dot', C.pink, en.age * 0.5);
      });
    },
  },
  aimCyan: {
    hp: () => exHp(36),
    color: C.cyan,
    vy: 1.05,
    fire(en, d, game) {
      timer(en, 's', exFire(0.95), d, () => {
        spawnAimed(game, en, game.player, {
          n: exN(2, 'even'), parity: 'even', type: 'rice',
          speed: exSp(2.15), spread: 0.2, color: en.color,
        });
      });
    },
  },
};

/**
 * 按原型生成道中敌机。章节可独立覆盖移动和开火。
 * @param {object} g
 * @param {keyof typeof ARCHETYPES} id
 * @param {{ x: number, y?: number, skipEnter?: boolean, fire?: Function, tick?: Function, [k: string]: unknown }} opts
 */
export function spawnArch(g, id, {
  x, y = -18, color, hp, vx, vy, data, fire: fireOverride, tick: tickOverride, skipEnter = false,
} = {}) {
  const a = ARCHETYPES[id];
  if (!a) throw new Error(`unknown archetype: ${id}`);
  const c = color ?? a.color;
  const e = a.elite
    ? elite({
      x, y, hp: hp ?? a.hp(g), color: c, kind: 'generic',
      ...(a.label ? { label: a.label } : {}),
    })
    : mob(x, y, hp ?? a.hp(g), c);
  e.vx = vx ?? a.vx ?? 0;
  e.vy = vy ?? a.vy;
  if (skipEnter) {
    // 先按普通敌机生成入场轨迹，保持后续环弹使用同一段种子序列。
    e.entering = false;
    e.x = x;
    e.y = e.enterY = y;
    e.invuln = 0;
  }
  if (data) e.data = { ...e.data, ...data };
  const fire = fireOverride ?? a.fire;
  const tick = tickOverride ?? a.tick;
  e.script = (en, d, game) => {
    a.eachTick?.(en, game);
    tick?.(en, game, d);
    fire(en, d, game);
  };
  g.spawnEnemy(e);
  return e;
}
