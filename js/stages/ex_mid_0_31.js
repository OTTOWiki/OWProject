import { timer, installMidWave } from './_shared.js';
import { LOGICAL_W } from '../config.js';
import {
  spawnAimed, spawnGravityRain, spawnHLaser, spawnCrossFall,
} from '../patterns.js';
import { acquireBullet } from '../bulletPool.js';
import { C, exHp, exSp, exFire, SI } from './ex_shared.js';
import { spawnArch } from './archetypes.js';

export function mid_altSides(g) {
  installMidWave(g, {
    interval: SI(0.9),
    maxWaves: 7,
    onWave: (g, wave) => {
      const left = wave % 2 === 1;
      spawnArch(g, 'aimGreen', { x: left ? 70 : LOGICAL_W - 70 });
    },
  });
}

export function mid_randomEven(g) {
  installMidWave(g, {
    interval: SI(0.85),
    maxWaves: 7,
    onWave: (g) => {
      spawnArch(g, 'aimCyan', { x: 50 + Math.random() * (LOGICAL_W - 100) });
    },
  });
}

export function mid_dualFlank(g) {
  installMidWave(g, {
    interval: SI(1.0),
    maxWaves: 5,
    onWave: (g) => {
      for (const side of [-1, 1]) {
        spawnArch(g, 'aimFlank', {
          x: LOGICAL_W / 2 + side * 100,
          y: -15,
          color: side < 0 ? C.blue : C.orange,
        });
      }
    },
  });
}

export function mid_hoverRing(g) {
  installMidWave(g, {
    interval: SI(1.35),
    maxWaves: 1,
    onWave: (g) => {
      for (const y of [90, 180]) {
        for (let x = 45; x < LOGICAL_W; x += 90) {
          const e = spawnArch(g, 'ringGold', { x, y, vy: 0, skipEnter: true });
          e.invuln = Infinity;
        }
      }
    },
  });
}

export function mid_rainSparse(g) {
  let rainT = 0;
  installMidWave(g, {
    interval: SI(1.2),
    maxWaves: 4,
    continuous: (g, dt) => {
      rainT += dt;
      if (rainT >= exFire(0.4)) {
        rainT = 0;
        spawnGravityRain(g, 2, 'rice', C.violet, exSp(1.7));
      }
    },
    onWave: (g) => {
      const e = spawnArch(g, 'aimCyan', {
        x: 60 + Math.random() * (LOGICAL_W - 120), hp: exHp(34), color: C.violet, vy: 1.0,
        fire(en, d, game) {
          timer(en, 's', exFire(1.15), d, () => {
            spawnAimed(game, en, game.player, {
              n: 1, parity: 'odd', type: 'dot', speed: exSp(2.25), color: C.pink,
            });
          });
        },
      });
      e.invuln = Infinity;
    },
  });
}

export function mid_crossLanes(g) {
  // 纯辅压十字落。
  let elapsed = 0;
  let phase = 0;
  installMidWave(g, {
    continuous: (game, dt) => {
      elapsed += dt;
      if (elapsed < exFire(0.7)) return;
      elapsed = 0;
      phase++;
      spawnCrossFall(game, {
        y: -10,
        speed: exSp(1.7),
        type: 'rice',
        color: phase % 2 ? C.cyan : C.blue,
        lanes: 6,
        evenOffset: true,
        phase: Math.random(),
        jitter: 0.35,
      });
    },
  });
}

export function mid_hoverElite(g) {
  installMidWave(g, {
    interval: SI(2.2),
    maxWaves: 3,
    onWave: (g) => {
      spawnArch(g, 'hoverElitePink', {
        x: 80 + Math.random() * (LOGICAL_W - 160), y: 75,
      });
    },
  });
}

export function mid_laserSniper(g) {
  installMidWave(g, {
    interval: SI(1.4),
    maxWaves: 5,
    onWave: (g, wave) => {
      spawnArch(g, 'laserSniper', {
        x: 50 + (wave * 70) % (LOGICAL_W - 100), y: 55,
      });
    },
  });
}

export function mid_hLaserRain(g) {
  let laserT = 0;
  let phase = 0;
  let rainT = 0;
  installMidWave(g, {
    continuous: (game, dt) => {
      laserT += dt;
      if (laserT > exFire(0.85)) {
        laserT = 0;
        phase++;
        const y = 90 + (phase * 48) % 320;
        spawnHLaser(game, y, phase % 2 === 0 ? 1 : -1, C.red);
      }
      rainT += dt;
      if (rainT > exFire(0.35)) {
        rainT = 0;
        game.spawnBullet(acquireBullet({
          x: Math.random() * LOGICAL_W, y: -10,
          vx: (Math.random() - 0.5) * 0.35, vy: exSp(1.55 + Math.random() * 0.4),
          type: 'rice', color: C.orange, from: 'enemy', gravity: 0.012,
        }));
      }
    },
  });
}

export function mid_vForm(g) {
  installMidWave(g, {
    interval: SI(1.5),
    maxWaves: 4,
    onWave: (g) => {
      const cx = LOGICAL_W / 2;
      for (let k = -2; k <= 2; k++) {
        spawnArch(g, 'aimBlue28', { x: cx + k * 38, y: -20 - Math.abs(k) * 12 });
      }
    },
  });
}

export function mid_sideStream(g) {
  installMidWave(g, {
    interval: SI(0.55),
    maxWaves: 10,
    onWave: (g, wave) => {
      const fromLeft = wave <= 5;
      spawnArch(g, 'streamPink', {
        x: fromLeft ? -15 : LOGICAL_W + 15,
        y: 80 + (wave % 4) * 35,
        vx: fromLeft ? 1.6 : -1.6,
      });
    },
  });
}

export function mid_splitLarge(g) {
  installMidWave(g, {
    interval: SI(1.6),
    maxWaves: 4,
    onWave: (g) => {
      spawnArch(g, 'eliteSplitOrange', {
        x: 70 + Math.random() * (LOGICAL_W - 140), y: 90,
      });
    },
  });
}

export function mid_diagCross(g) {
  installMidWave(g, {
    interval: SI(0.75),
    maxWaves: 8,
    onWave: (g, wave) => {
      const fromLeft = wave % 2 === 1;
      spawnArch(g, 'diagCyan', {
        x: fromLeft ? -10 : LOGICAL_W + 10, y: -10,
        vx: fromLeft ? 1.4 : -1.4,
      });
    },
  });
}

export function mid_ringEven(g) {
  installMidWave(g, {
    interval: SI(1.5),
    maxWaves: 4,
    onWave: (g, wave) => {
      spawnArch(g, 'ringEvenViolet', {
        x: LOGICAL_W * (0.3 + (wave % 3) * 0.2), y: 95,
      });
    },
  });
}

export function mid_zigzag(g) {
  installMidWave(g, {
    interval: SI(0.95),
    maxWaves: 6,
    onWave: (g, wave) => {
      spawnArch(g, 'zigzagRed', {
        x: LOGICAL_W / 2, data: { phase: wave * 0.7 },
      });
    },
  });
}

export function mid_centerSides(g) {
  spawnArch(g, 'coreGold', { x: LOGICAL_W / 2, y: 100 });
  installMidWave(g, {
    interval: SI(1.1),
    maxWaves: 5,
    onWave: (game, wave) => {
      const side = wave % 2 ? 55 : LOGICAL_W - 55;
      spawnArch(game, 'aimWhite', { x: side, y: -15 });
    },
  });
}

export function mid_fixedFan(g) {
  installMidWave(g, {
    interval: SI(1.1),
    maxWaves: 5,
    onWave: (g, wave) => {
      spawnArch(g, 'fanBlue', { x: 70 + (wave % 4) * 90 });
    },
  });
}

export function mid_gapWall(g) {
  // 无限缝墙波（章时约 12s）；maxWaves 保底高于章内可达次数
  installMidWave(g, {
    interval: exFire(1.15),
    maxWaves: 20,
    onWave: (game) => {
      const gap = 75;
      const gapX = 70 + Math.random() * (LOGICAL_W - 140);
      for (let x = 16; x < LOGICAL_W - 16; x += 20) {
        if (x > gapX - gap / 2 && x < gapX + gap / 2) continue;
        game.spawnBullet(acquireBullet({
          x, y: -12, vx: 0, vy: exSp(1.9),
          type: 'rice', color: C.dark, from: 'enemy',
        }));
      }
      spawnArch(game, 'aimCyan28', { x: gapX });
    },
  });
}

export function mid_sideBarrage(g) {
  installMidWave(g, {
    interval: SI(1.3),
    maxWaves: 5,
    onWave: (g, wave) => {
      for (const side of [-1, 1]) {
        spawnArch(g, 'sideOrange', {
          x: side < 0 ? 40 : LOGICAL_W - 40, y: 60 + wave * 8,
        });
      }
    },
  });
}

export function mid_spiralLite(g) {
  installMidWave(g, {
    interval: SI(1.8),
    maxWaves: 3,
    onWave: (g, wave) => {
      spawnArch(g, 'spiralPink', {
        x: LOGICAL_W / 2 + (wave % 2 ? -60 : 60), y: 100,
      });
    },
  });
}

export function mid_echoSides(g) {
  installMidWave(g, {
    interval: SI(0.8),
    maxWaves: 6,
    onWave: (g) => {
      for (const side of [-1, 1]) {
        spawnArch(g, 'aimEcho', { x: LOGICAL_W / 2 + side * 160 });
      }
    },
  });
}

export function mid_randomGap(g) {
  let gapTimer = 0;
  g.gapX = LOGICAL_W / 2;
  installMidWave(g, {
    interval: exFire(1.15),
    maxWaves: 5,
    continuous: (game, dt) => {
      gapTimer += dt;
      if (gapTimer > exFire(1.5)) {
        gapTimer = 0;
        game.gapX = 70 + Math.random() * (LOGICAL_W - 140);
      }
    },
    onWave: (game) => {
      const gap = 70;
      const gapX = game.gapX;
      for (let x = 16; x < LOGICAL_W - 16; x += 20) {
        if (x > gapX - gap / 2 && x < gapX + gap / 2) continue;
        game.spawnBullet(acquireBullet({
          x, y: -12, vx: 0, vy: exSp(1.9),
          type: 'rice', color: C.dark, from: 'enemy',
        }));
      }
      spawnArch(game, 'aimCyan28', { x: gapX });
    },
  });
}

export function mid_dualColor(g) {
  installMidWave(g, {
    interval: SI(2.0),
    maxWaves: 3,
    onWave: (g) => {
      spawnArch(g, 'dualColorOrange', { x: LOGICAL_W / 2 - 145, y: 80 });
      spawnArch(g, 'dualColorCyan', { x: LOGICAL_W / 2 + 145, y: 80 });
    },
  });
}

export function mid_hoverRingDuo(g) {
  installMidWave(g, {
    interval: SI(1.4),
    maxWaves: 3,
    onWave: (g, wave) => {
      for (let i = 0; i < 2; i++) {
        const x = 100 + i * 200 + (wave % 2) * 30;
        spawnArch(g, i ? 'ringDuoViolet' : 'ringDuoGold', { x });
      }
    },
  });
}

export function mid_rainSniper(g) {
  let rainT = 0;
  installMidWave(g, {
    interval: SI(1.5),
    maxWaves: 4,
    continuous: (game, dt) => {
      rainT += dt;
      if (rainT > exFire(0.3)) {
        rainT = 0;
        spawnGravityRain(game, 1, 'rice', C.violet, exSp(1.7));
      }
    },
    onWave: (game) => {
      spawnArch(game, 'rainSniperViolet', {
        x: 60 + Math.random() * (LOGICAL_W - 120), y: 85,
      });
    },
  });
}

export function mid_columnLane(g) {
  let aimTimer = 0;
  installMidWave(g, {
    interval: exFire(1.0),
    maxWaves: 6,
    continuous: (game, dt) => {
      aimTimer += dt;
      if (aimTimer > exFire(0.8)) {
        aimTimer = 0;
        const rx = 30 + Math.random() * (LOGICAL_W - 60);
        game.spawnBullet(acquireBullet({
          x: rx, y: -10, vx: 0, vy: exSp(2.3),
          type: 'dot', color: C.red, from: 'enemy',
        }));
      }
    },
    onWave: (game, wave) => {
      const offset = (wave * 30) % 90;
      const cols = [40 + offset, 225, LOGICAL_W - 40 - offset];
      for (const x of cols) {
        for (let i = 0; i < 4; i++) {
          game.spawnBullet(acquireBullet({
            x, y: -12 - i * 28, vx: 0, vy: exSp(1.9),
            type: 'rice', color: C.blue, from: 'enemy',
          }));
        }
      }
    },
  });
}

export function mid_eliteFan(g) {
  installMidWave(g, {
    interval: SI(2.0),
    maxWaves: 3,
    onWave: (g) => {
      spawnArch(g, 'eliteFanGold', {
        x: LOGICAL_W / 2, y: 90, data: { a: Math.PI * 0.25 },
      });
    },
  });
}

export function mid_laserDot(g) {
  let rainT = 0;
  installMidWave(g, {
    interval: SI(1.5),
    maxWaves: 4,
    continuous: (game, dt) => {
      rainT += dt;
      if (rainT > exFire(0.2)) {
        rainT = 0;
        game.spawnBullet(acquireBullet({
          x: Math.random() * LOGICAL_W, y: -10,
          vx: (Math.random() - 0.5) * 0.4, vy: exSp(1.6 + Math.random() * 0.5),
          type: 'dot', color: C.cyan, from: 'enemy', gravity: 0.01,
        }));
      }
    },
    onWave: (game, wave) => {
      spawnArch(game, 'laserCyan', { x: 50 + (wave * 80) % (LOGICAL_W - 100), y: 50 });
    },
  });
}

export function mid_wallRain(g) {
  let rainT = 0;
  installMidWave(g, {
    interval: exFire(1.3),
    maxWaves: 4,
    continuous: (game, dt) => {
      rainT += dt;
      if (rainT > exFire(0.3)) {
        rainT = 0;
        for (let i = 0; i < 3; i++) {
          spawnGravityRain(game, 1, 'rice', C.violet, exSp(1.8));
        }
      }
    },
    onWave: (game) => {
      const gap = 70;
      const gapX = 80 + Math.random() * (LOGICAL_W - 160);
      for (let x = 16; x < LOGICAL_W - 16; x += 20) {
        if (x > gapX - gap / 2 && x < gapX + gap / 2) continue;
        game.spawnBullet(acquireBullet({
          x, y: -12, vx: 0, vy: exSp(1.9),
          type: 'rice', color: C.dark, from: 'enemy',
        }));
      }
      spawnArch(game, 'aimViolet30', { x: gapX });
    },
  });
}

export function mid_vFormHeavy(g) {
  installMidWave(g, {
    interval: SI(1.4),
    maxWaves: 3,
    onWave: (g) => {
      const cx = LOGICAL_W / 2;
      for (let k = -2; k <= 2; k++) {
        spawnArch(g, 'aimHeavyBlue', { x: cx + k * 35, y: -20 - Math.abs(k) * 10 });
      }
      for (const side of [-1, 1]) {
        spawnArch(g, 'aimHeavyPink', { x: cx + side * 15, y: -45 });
      }
    },
  });
}

export function mid_sideCross(g) {
  installMidWave(g, {
    interval: SI(0.65),
    maxWaves: 6,
    onWave: (g) => {
      for (const [dir, y] of [[1, 80], [-1, 180]]) {
        spawnArch(g, 'crossGreen', {
          x: dir > 0 ? -15 : LOGICAL_W + 15, y, vx: dir * 1.8,
        });
      }
    },
  });
}

export function mid_splitRing(g) {
  installMidWave(g, {
    interval: SI(1.6),
    maxWaves: 4,
    onWave: (g) => {
      spawnArch(g, 'eliteSplitCyan', {
        x: 70 + Math.random() * (LOGICAL_W - 140), y: 80,
      });
    },
  });
}

export const MID_PATTERNS_A = [
  mid_altSides,
  mid_randomEven,
  mid_dualFlank,
  mid_hoverRing,
  mid_rainSparse,
  mid_crossLanes,
  mid_hoverElite,
  mid_laserSniper,
  mid_hLaserRain,
  mid_vForm,
  mid_sideStream,
  mid_splitLarge,
  mid_diagCross,
  mid_ringEven,
  mid_zigzag,
  mid_centerSides,
  mid_fixedFan,
  mid_gapWall,
  mid_sideBarrage,
  mid_spiralLite,
  mid_echoSides,
  mid_randomGap,
  mid_dualColor,
  mid_hoverRingDuo,
  mid_rainSniper,
  mid_columnLane,
  mid_eliteFan,
  mid_laserDot,
  mid_wallRain,
  mid_vFormHeavy,
  mid_sideCross,
  mid_splitRing,
];
