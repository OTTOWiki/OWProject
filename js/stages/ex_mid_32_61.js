/**
 * Extra 道中图案 32–61
 * 由 E03d1 从 ex_mid.js 拆出；数值与顺序不变
 */
import { mob, elite, timer, installMidWave } from './_shared.js';
import { LOGICAL_W } from '../config.js';
import {
  aimAngle, spawnAimed, spawnRingAt, spawnAimedLaser, spawnGravityRain, spawnHLaser, spawnCrossFall,
} from '../patterns.js';
import { acquireBullet } from '../bulletPool.js';
import { C, exHp, exSp, exN, exFire, SI } from './ex_shared.js';
import { spawnArch, sweepFan, sideFan, splitSeed } from './archetypes.js';


export function mid_diagReturn(g) {
  installMidWave(g, {
    interval: SI(0.7),
    maxWaves: 8,
    onWave: (g, wave) => {
      const e = mob(-15, -15, exHp(30), C.blue);
      e.vx = 1.5;
      e.vy = 1.8;
      e.script = (en, d, game) => {
        if (en.vy > 0 && en.y > 180) en.vy = -0.5;
        else if (en.vy < 0 && en.y < 60) en.vy = 0.2;
        timer(en, 's', exFire(0.6), d, () => {
          if (en.vy > 0) {
            spawnAimed(game, en, game.player, {
              n: 1, parity: 'odd', type: 'dot', speed: exSp(2.4), color: C.blue,
            });
          }
        });
      };
      g.spawnEnemy(e);
    },
  });
}

export function mid_ringGap(g) {
  installMidWave(g, {
    interval: SI(1.5),
    maxWaves: 4,
    onWave: (g, wave) => {
      const e = elite({
        x: LOGICAL_W / 2, y: 90,
        hp: exHp(220), color: C.violet, kind: 'generic',
      });
      e.vy = 0.12;
      e.script = (en, d, game) => {
        timer(en, 'r', exFire(0.7), d, () => {
          en.data.tog = !en.data.tog;
          spawnRingAt(game, en.x, en.y, exN(12), exSp(1.7), 'talisman', C.violet, en.data.tog ? 0.15 : 0);
          spawnRingAt(game, en.x, en.y, exN(12), exSp(1.5), 'talisman', C.white, en.data.tog ? 0.15 + Math.PI / 12 : Math.PI / 12);
        });
      };
      g.spawnEnemy(e);
      const gap = 75;
      const gapX = 70 + Math.random() * (LOGICAL_W - 140);
      for (let x = 16; x < LOGICAL_W - 16; x += 20) {
        if (x > gapX - gap / 2 && x < gapX + gap / 2) continue;
        g.spawnBullet(acquireBullet({
          x, y: -12, vx: 0, vy: exSp(1.9),
          type: 'rice', color: C.dark, from: 'enemy',
        }));
      }
    },
  });
}

export function mid_zigzagDual(g) {
  installMidWave(g, {
    interval: SI(1.1),
    maxWaves: 5,
    onWave: (g, wave) => {
      const cx = LOGICAL_W / 2;
      const tick = (en, game, dt) => {
        en.data.phase += dt * 2.0;
        en.x = cx + Math.sin(en.data.phase) * 90;
      };
      function fire(en, d, game) {
        timer(en, 's', exFire(0.85), d, () => {
          spawnAimed(game, en, game.player, {
            n: 1, parity: 'odd', type: 'rice', speed: exSp(2.3), color: en.color,
          });
        });
      }
      for (const [dx, col] of [[-70, C.cyan], [70, C.orange]]) {
        spawnArch(g, 'zigzagRed', {
          x: cx + dx, hp: exHp(30), color: col,
          data: { phase: wave * 0.5 + (dx < 0 ? 0 : Math.PI) },
          tick,
          fire,
        });
      }
    },
  });
}

export function mid_coreSpin(g) {
  spawnArch(g, 'coreSpinGold', { x: LOGICAL_W / 2, y: 95 });
  installMidWave(g, {
    interval: SI(1.0),
    maxWaves: 5,
    onWave: (game, wave) => {
      const side = wave % 2 ? 50 : LOGICAL_W - 50;
      spawnArch(game, 'aimWhite26', { x: side, y: -15 });
    },
  });
}

export function mid_fanEcho(g) {
  installMidWave(g, {
    interval: SI(1.0),
    maxWaves: 5,
    onWave: (g, wave) => {
      spawnArch(g, 'fanEchoPink', { x: 80 + (wave % 4) * 85 });
    },
  });
}

export function mid_wallRebuild(g) {
  installMidWave(g, {
    interval: exFire(1.2),
    maxWaves: 20,
    onWave: (game) => {
      const gap = 55;
      const gapX = 70 + Math.random() * (LOGICAL_W - 140);
      for (let x = 16; x < LOGICAL_W - 16; x += 22) {
        if (x > gapX - gap / 2 && x < gapX + gap / 2) continue;
        game.spawnBullet(acquireBullet({
          x, y: -12, vx: 0, vy: exSp(1.9),
          type: 'medium', color: C.dark, from: 'enemy',
        }));
      }
      spawnArch(game, 'aimOrange30', { x: gapX });
    },
  });
}

export function mid_barrageRing(g) {
  installMidWave(g, {
    interval: SI(1.2),
    maxWaves: 5,
    onWave: (g, wave) => {
      const yL = 70 + (wave * 25) % 200;
      const yR = 60 + (wave * 35) % 200;
      const left = mob(30, yL, exHp(34), C.red);
      left.vy = 0.25;
      left.script = (en, d, game) => {
        timer(en, 's', exFire(0.55), d, () => {
          game.spawnBullet(acquireBullet({
            x: en.x, y: en.y,
            vx: exSp(2.6), vy: (yR - en.y) * 0.008,
            type: 'rice', color: C.red, from: 'enemy',
          }));
        });
      };
      g.spawnEnemy(left);
      const right = mob(LOGICAL_W - 30, yR, exHp(34), C.blue);
      right.vy = 0.25;
      right.script = (en, d, game) => {
        timer(en, 's', exFire(0.55), d, () => {
          game.spawnBullet(acquireBullet({
            x: en.x, y: en.y,
            vx: -exSp(2.6), vy: (yL - en.y) * 0.008,
            type: 'rice', color: C.blue, from: 'enemy',
          }));
        });
      };
      g.spawnEnemy(right);
      if (wave % 2 === 0) {
        spawnRingAt(g, LOGICAL_W / 2, 130, exN(10), exSp(1.5), 'dot', C.gold);
      }
    },
  });
}

export function mid_spiralAfter(g) {
  installMidWave(g, {
    interval: SI(1.8),
    maxWaves: 3,
    onWave: (g, wave) => {
      spawnArch(g, 'spiralAfterViolet', {
        x: LOGICAL_W / 2 + (wave % 2 ? -50 : 50), y: 100,
      });
    },
  });
}

export function mid_altAfter(g) {
  installMidWave(g, {
    interval: SI(1.0),
    maxWaves: 6,
    onWave: (g) => {
      for (const side of [-1, 1]) {
        spawnArch(g, 'aimGreen32', { x: LOGICAL_W / 2 + side * 150 });
      }
    },
  });
}

export function mid_randomAfter(g) {
  installMidWave(g, {
    interval: SI(0.9),
    maxWaves: 6,
    onWave: (g, wave) => {
      spawnArch(g, 'aimCyan34', { x: 50 + Math.random() * (LOGICAL_W - 100) });
      if (wave % 2 === 0) {
        spawnArch(g, 'aimWhite28', { x: Math.random() * (LOGICAL_W - 100) + 50 });
      }
    },
  });
}

export function mid_dualAfter(g) {
  installMidWave(g, {
    interval: SI(1.0),
    maxWaves: 5,
    onWave: (g) => {
      for (const side of [-1, 1]) {
        spawnArch(g, side < 0 ? 'dualAfterBlue' : 'dualAfterOrange', {
          x: LOGICAL_W / 2 + side * 100, y: -15,
        });
      }
    },
  });
}

export function mid_hoverRingAfter(g) {
  installMidWave(g, {
    interval: SI(1.3),
    maxWaves: 4,
    onWave: (g, wave) => {
      const x = 90 + ((wave - 1) % 3) * 130;
      spawnArch(g, 'hoverRingAfterGold', { x });
    },
  });
}

export function mid_rainAfter(g) {
  let rainT = 0;
  installMidWave(g, {
    interval: SI(1.5),
    maxWaves: 4,
    continuous: (game, dt) => {
      rainT += dt;
      if (rainT >= exFire(0.35)) {
        rainT = 0;
        for (let i = 0; i < 3; i++) {
          spawnGravityRain(game, 1, 'medium', C.pink, exSp(1.6));
        }
      }
    },
    onWave: (game) => {
      spawnArch(game, 'aimCyan', {
        x: 60 + Math.random() * (LOGICAL_W - 120), hp: exHp(34), color: C.pink, vy: 1.0,
        fire(en, d, game) {
          timer(en, 's', exFire(0.9), d, () => {
            spawnAimed(game, en, game.player, {
              n: exN(2, 'even'), parity: 'even', type: 'rice',
              speed: exSp(2.3), spread: 0.18, color: C.white,
            });
          });
        },
      });
    },
  });
}

export function mid_crossAfter(g) {
  let elapsed = 0;
  let phase = 0;
  installMidWave(g, {
    continuous: (game, dt) => {
      elapsed += dt;
      if (elapsed < exFire(0.6)) return;
      elapsed = 0;
      phase++;
      spawnCrossFall(game, {
        y: -10, speed: exSp(1.8), type: 'rice',
        color: phase % 2 ? C.cyan : C.blue,
        lanes: 8, evenOffset: true,
      });
    },
  });
}

export function mid_hoverEliteAfter(g) {
  installMidWave(g, {
    interval: SI(2.0),
    maxWaves: 3,
    onWave: (g, wave) => {
      spawnArch(g, 'hoverElitePink', {
        x: 80 + Math.random() * (LOGICAL_W - 160), y: 75,
        fire(en, d, game) {
          timer(en, 'a', exFire(0.7), d, () => {
            spawnAimed(game, en, game.player, {
              n: exN(3, 'even'), parity: 'even', type: 'medium',
              speed: exSp(2.2), spread: 0.2, color: en.color,
            });
          });
        },
      });
      const side = wave % 2 ? 50 : LOGICAL_W - 50;
      spawnArch(g, 'aimWhite24', { x: side });
    },
  });
}

export function mid_laserAfter(g) {
  installMidWave(g, {
    interval: SI(1.4),
    maxWaves: 4,
    onWave: (g, wave) => {
      spawnArch(g, 'laserSniper', {
        x: 50 + (wave * 70) % (LOGICAL_W - 100), y: 55, color: C.violet,
        fire(en, d, game) {
          timer(en, 'L', exFire(1.3), d, () => spawnAimedLaser(game, en, game.player, C.violet));
          timer(en, 's', exFire(0.6), d, () => {
            spawnAimed(game, en, game.player, {
              n: exN(1, 'odd'), parity: 'odd', type: 'talisman', speed: exSp(2.4), color: C.white,
            });
          });
        },
      });
    },
  });
}

export function mid_hLaserAfter(g) {
  let laserT = 0;
  let phase = 0;
  let rainT = 0;
  installMidWave(g, {
    continuous: (game, dt) => {
      laserT += dt;
      if (laserT > exFire(0.65)) {
        laserT = 0;
        phase++;
        const y = 90 + (phase * 48) % 320;
        spawnHLaser(game, y, phase % 2 === 0 ? 1 : -1, C.gold);
      }
      rainT += dt;
      if (rainT > exFire(0.25)) {
        rainT = 0;
        for (let i = 0; i < 2; i++) {
          game.spawnBullet(acquireBullet({
            x: Math.random() * LOGICAL_W, y: -10,
            vx: (Math.random() - 0.5) * 0.35, vy: exSp(1.6 + Math.random() * 0.4),
            type: 'rice', color: C.orange, from: 'enemy', gravity: 0.012,
          }));
        }
      }
    },
  });
}

export function mid_vFormAfter(g) {
  installMidWave(g, {
    interval: SI(1.4),
    maxWaves: 4,
    onWave: (g) => {
      const cx = LOGICAL_W / 2;
      function spreadFire(en, d, game) {
        timer(en, 's', exFire(0.9), d, () => {
          spawnAimed(game, en, game.player, {
            n: exN(2, 'even'), parity: 'even', type: 'rice',
            speed: exSp(2.3), spread: 0.16, color: en.color,
          });
        });
      }
      function singleFire(en, d, game) {
        timer(en, 's', exFire(0.8), d, () => {
          spawnAimed(game, en, game.player, {
            n: 1, parity: 'odd', type: 'dot', speed: exSp(2.2), color: en.color,
          });
        });
      }
      for (let k = -2; k <= 2; k++) {
        spawnArch(g, 'aimBlue28', {
          x: cx + k * 38, y: -20 - Math.abs(k) * 12, vy: 1.2, fire: spreadFire,
        });
      }
      for (const side of [-1, 1]) {
        spawnArch(g, 'aimBlue28', {
          x: cx + side * 100, y: -15, hp: exHp(26), color: C.orange, vy: 1.3,
          fire: singleFire,
        });
      }
    },
  });
}

export function mid_sideStreamAfter(g) {
  installMidWave(g, {
    interval: SI(0.5),
    maxWaves: 10,
    onWave: (g, wave) => {
      const fromLeft = wave <= 5;
      spawnArch(g, 'streamPink', {
        x: fromLeft ? -15 : LOGICAL_W + 15,
        y: 60 + ((wave - 1) % 5) * 30,
        vx: fromLeft ? 1.8 : -1.8,
        fire(en, d, game) {
          timer(en, 's', exFire(0.5), d, () => {
            spawnAimed(game, en, game.player, {
              n: exN(2, 'even'), parity: 'even', type: 'rice',
              speed: exSp(2.4), spread: 0.18, color: en.color,
            });
          });
        },
      });
    },
  });
}

export function mid_splitAfter(g) {
  installMidWave(g, {
    interval: SI(1.6),
    maxWaves: 4,
    onWave: (g, wave) => {
      spawnArch(g, 'eliteSplitOrange', {
        x: 70 + Math.random() * (LOGICAL_W - 140), y: 90,
        fire(en, d, game) {
          timer(en, 'big', exFire(1.9), d, () => {
            splitSeed(game, en, {
              speed: exSp(1.2), color: C.orange, count: exN(12), splitSpeed: exSp(1.5), splitColor: C.gold,
            });
          });
          timer(en, 'a', exFire(1.1), d, () => {
            spawnAimed(game, en, game.player, {
              n: 1, parity: 'odd', type: 'talisman', speed: exSp(2.2), color: C.white,
            });
          });
        },
      });
      if (wave >= 3) {
        spawnArch(g, 'eliteSplitCyan', {
          x: Math.random() * (LOGICAL_W - 140) + 70, y: 75,
          hp: exHp(140), color: C.gold,
          fire(en, d, game) {
            timer(en, 'big', exFire(1.6), d, () => {
              splitSeed(game, en, {
                speed: exSp(1.0), color: C.gold, count: exN(10), splitSpeed: exSp(1.8), splitColor: C.orange,
              });
            });
          },
        });
      }
    },
  });
}

export function mid_diagAfter(g) {
  installMidWave(g, {
    interval: SI(0.7),
    maxWaves: 8,
    onWave: (g, wave) => {
      const fromLeft = wave % 2 === 1;
      spawnArch(g, 'diagCyan', {
        x: fromLeft ? -10 : LOGICAL_W + 10, y: -10,
        vx: fromLeft ? 1.4 : -1.4,
        fire(en, d, game) {
          timer(en, 's', exFire(0.8), d, () => {
            const base = aimAngle(en, game.player);
            for (let i = 0; i < 4; i++) {
              game.spawnBullet(acquireBullet({
                x: en.x, y: en.y, angle: base + (i * Math.PI) / 2 + Math.PI / 4,
                speed: exSp(2.0), type: 'dot', color: C.cyan, from: 'enemy',
              }));
            }
          });
        },
      });
    },
  });
}

export function mid_ringEvenAfter(g) {
  installMidWave(g, {
    interval: SI(1.5),
    maxWaves: 5,
    onWave: (g, wave) => {
      spawnArch(g, 'ringEvenAfterViolet', {
        x: LOGICAL_W * (0.3 + (wave % 3) * 0.2), y: 95,
      });
    },
  });
}

export function mid_zigzagAfter(g) {
  installMidWave(g, {
    interval: SI(0.95),
    maxWaves: 6,
    onWave: (g, wave) => {
      spawnArch(g, 'zigzagRed', {
        x: LOGICAL_W / 2,
        data: { phase: wave * 0.7 },
        tick: (en, game, dt) => {
          en.data.phase += dt * 2.8;
          en.x = LOGICAL_W / 2 + Math.sin(en.data.phase) * 110;
        },
        fire(en, d, game) {
          timer(en, 's', exFire(0.85), d, () => {
            spawnAimed(game, en, game.player, {
              n: exN(2, 'even'), parity: 'even', type: 'rice',
              speed: exSp(2.3), spread: 0.18, color: C.red,
            });
          });
        },
      });
    },
  });
}

export function mid_centerAfter(g) {
  spawnArch(g, 'coreGold', { x: LOGICAL_W / 2, y: 100 });
  installMidWave(g, {
    interval: SI(1.1),
    maxWaves: 4,
    onWave: (game) => {
      for (const side of [-1, 1]) {
        spawnArch(game, 'ringWhite28', { x: LOGICAL_W / 2 + side * 70 });
      }
    },
  });
}

export function mid_fanAfter(g) {
  installMidWave(g, {
    interval: SI(1.1),
    maxWaves: 6,
    onWave: (g, wave) => {
      spawnArch(g, 'fanBlue', {
        x: 70 + (wave % 4) * 90,
        fire(en, d, game) {
          timer(en, 'f', exFire(0.75), d, () => {
            sweepFan(game, en, {
              first: -2, last: 1, spread: 0.28, speed: exSp(2.1), color: C.blue,
            });
          });
          timer(en, 'a', exFire(1.0), d, () => {
            spawnAimed(game, en, game.player, {
              n: 1, parity: 'odd', type: 'rice', speed: exSp(2.3), color: C.white,
            });
          });
        },
      });
    },
  });
}

export function mid_wallAfter(g) {
  installMidWave(g, {
    interval: exFire(1.15),
    maxWaves: 20,
    onWave: (game, wave) => {
      const gap = 75;
      const positions = [LOGICAL_W * 0.2, LOGICAL_W / 2, LOGICAL_W * 0.8];
      const gapX = positions[(wave - 1) % 3];
      for (let x = 16; x < LOGICAL_W - 16; x += 20) {
        if (x > gapX - gap / 2 && x < gapX + gap / 2) continue;
        game.spawnBullet(acquireBullet({
          x, y: -12, vx: 0, vy: exSp(1.9),
          type: 'rice', color: C.dark, from: 'enemy',
        }));
      }
      spawnArch(game, 'aimCyan28', {
        x: gapX,
        fire(en, d, game) {
          timer(en, 's', exFire(0.55), d, () => {
            spawnAimed(game, en, game.player, {
              n: exN(2, 'even'), parity: 'even', type: 'talisman',
              speed: exSp(2.4), spread: 0.2, color: C.cyan,
            });
          });
        },
      });
    },
  });
}

export function mid_barrageAfter(g) {
  installMidWave(g, {
    interval: SI(1.3),
    maxWaves: 5,
    onWave: (g, wave) => {
      for (const side of [-1, 1]) {
        spawnArch(g, 'sideOrange', {
          x: side < 0 ? 40 : LOGICAL_W - 40, y: 60 + wave * 8,
          fire(en, d, game) {
            timer(en, 's', exFire(0.65), d, () => sideFan(game, en, 2, exSp(0.5), C.orange));
          },
        });
      }
      if (wave % 2 === 0) {
        spawnArch(g, 'laserRed', {
          x: wave % 4 === 0 ? 40 : LOGICAL_W - 40, y: 60 + wave * 8,
        });
      }
    },
  });
}

export function mid_spiralFinale(g) {
  installMidWave(g, {
    interval: SI(1.8),
    maxWaves: 3,
    onWave: (g, wave) => {
      spawnArch(g, 'spiralFinalePink', {
        x: LOGICAL_W / 2 + (wave % 2 ? -60 : 60), y: 100,
      });
    },
  });
}

export function mid_sanctuary(g) {
  let elapsed = 0;
  let phase = 0;
  installMidWave(g, {
    continuous: (game, dt) => {
      elapsed += dt;
      if (elapsed < exFire(0.6)) return;
      elapsed = 0;
      phase++;
      const dir = phase % 2 === 0 ? 1 : -1;
      spawnHLaser(game, 100, dir, C.red);
      spawnHLaser(game, 250, -dir, C.cyan);
      spawnHLaser(game, 400, dir, C.gold);
      if (phase % 2 === 1) {
        const gap = 60 + Math.random() * 30;
        const gapX = 60 + Math.random() * (LOGICAL_W - 120);
        for (let x = 16; x < LOGICAL_W - 16; x += 20) {
          if (x > gapX - gap / 2 && x < gapX + gap / 2) continue;
          game.spawnBullet(acquireBullet({
            x, y: -12, vx: 0, vy: exSp(2.2),
            type: 'rice', color: C.dark, from: 'enemy',
          }));
        }
      }
    },
  });
}

export function mid_overwriteEve(g) {
  let rainT = 0;
  let wallT = 0;
  spawnArch(g, 'overwriteVioletA', { x: LOGICAL_W * 0.25, y: 90 });
  spawnArch(g, 'overwriteVioletB', { x: LOGICAL_W * 0.75, y: 90 });
  // 精英击破后辅压持续到章末。
  installMidWave(g, {
    continuous: (game, dt) => {
      rainT += dt;
      if (rainT >= exFire(0.25)) {
        rainT = 0;
        spawnGravityRain(game, 3, 'rice', C.violet, exSp(1.8));
      }
      wallT += dt;
      if (wallT >= exFire(1.2)) {
        wallT = 0;
        const gap = 60 + Math.random() * 40;
        const gapX = 60 + Math.random() * (LOGICAL_W - 120);
        for (let x = 16; x < LOGICAL_W - 16; x += 20) {
          if (x > gapX - gap / 2 && x < gapX + gap / 2) continue;
          game.spawnBullet(acquireBullet({
            x, y: -12, vx: 0, vy: exSp(2.5),
            type: 'rice', color: C.dark, from: 'enemy',
          }));
        }
      }
    },
  });
}

export const MID_PATTERNS_B = [
  mid_diagReturn,
  mid_ringGap,
  mid_zigzagDual,
  mid_coreSpin,
  mid_fanEcho,
  mid_wallRebuild,
  mid_barrageRing,
  mid_spiralAfter,
  mid_altAfter,
  mid_randomAfter,
  mid_dualAfter,
  mid_hoverRingAfter,
  mid_rainAfter,
  mid_crossAfter,
  mid_hoverEliteAfter,
  mid_laserAfter,
  mid_hLaserAfter,
  mid_vFormAfter,
  mid_sideStreamAfter,
  mid_splitAfter,
  mid_diagAfter,
  mid_ringEvenAfter,
  mid_zigzagAfter,
  mid_centerAfter,
  mid_fanAfter,
  mid_wallAfter,
  mid_barrageAfter,
  mid_spiralFinale,
  mid_sanctuary,
  mid_overwriteEve,
];
