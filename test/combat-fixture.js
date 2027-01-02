import { createMockGame } from './mockGame.js';
import { BALANCE, PLAYER_DEFS, getDifficulty } from '../js/config.js';
import { Bullet, Enemy, Player } from '../js/entities.js';
import { createCombatEdges } from '../js/combatEdges.js';
import { startChapter, advanceCombat } from '../js/chapterFlow.js';

export function withMemoryStorage(fn) {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const records = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => records.get(key) ?? null,
      setItem: (key, value) => { records.set(key, String(value)); },
      removeItem: (key) => { records.delete(key); },
    },
  });
  try { return fn(); } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before);
    else delete globalThis.localStorage;
  }
}

function element() {
  const classes = new Set();
  return {
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
    },
    style: { setProperty() {} }, dataset: {}, textContent: '', title: '',
    setAttribute() {}, removeAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; },
  };
}

export function combatGame(mode = 'practice', { letter = true } = {}) {
  const game = createMockGame();
  const player = new Player(PLAYER_DEFS.yinquan);
  player.lives = 2;
  player.bombs = 2;
  Object.assign(game, {
    mode, player, playerId: 'yinquan', difficultyId: 'normal',
    diff: getDifficulty('normal'), diffScoreMul: 1, grazeMul: 1,
    score: 0, baseScore: 0, chapterScore: 0, hiscore: 0, extendCount: 0,
    combo: 0, comboTimer: 0, totalTendency: 0, chapterTendency: 0,
    letterLog: [], _clearDropAcc: 0, _combatEdges: createCombatEdges(),
    _colEvents: [], _grazeParticleCount: 0, _shockwaves: [], _hitStop: 0, _shakeT: 0,
    stats: { graze: 0, kills: 0, bombs: 0, deathbombs: 0, misses: 0, nmnb: 0, items: 0, maxCombo: 0, time: 0 },
    running: true, paused: false, recording: false, replaying: false,
    deathBombWindow: BALANCE.deathBombWindow,
    unstableFx: null, scoreMul: 1, practiceUnstable: false,
    lastStageKey: '1', _lastBgMode: 's1_boss', dialogues: {},
    el: new Proxy({}, { get(obj, name) { if (!(name in obj)) obj[name] = element(); return obj[name]; } }),
    input: { slowHeld: () => false, shotHeld: () => false, moveAxis: () => ({ x: 0, y: 0 }), virtualMove: null },
    audio: { currentId: null, playTrack() {}, stopMusic() {}, seekMusic() {}, musicPosition: () => 0, sfx() {} },
    playBg: { setMode() {}, update() {} },
    _purgeDeadBullets() {
      this.playerBullets = this.playerBullets.filter((b) => !b.dead);
      this.enemyBullets = this.enemyBullets.filter((b) => !b.dead);
    },
    _purgeDead(list) { for (let i = list.length - 1; i >= 0; i--) if (list[i].dead) list.splice(i, 1); },
    _purgeDeadItems() { this._purgeDead(this.items); },
    _purgeDeadParticles() { this._purgeDead(this.particles); },
  });
  game.chapters = [{
    id: 1, name: '互中测试', stage: 1, stageKey: '1', kind: 'boss',
    letter: letter ? '测试符卡' : undefined, letterTime: letter ? 10 : 0,
    music: 's1_boss', bg: 's1_boss',
    build(g) {
      const boss = new Enemy({ x: 225, y: 120, hp: 1, r: 20, type: 'boss', skipEnter: true, score: 100 });
      g.spawnEnemy(boss);
      g.bossRef = boss;
    },
  }];
  game.chapterIndex = 0;
  startChapter(game);
  return game;
}

export function fireMutualHit(game) {
  game.spawnBullet(new Bullet({ x: 225, y: 120, vx: 0, vy: 0, damage: 10, from: 'player', type: 'dot' }));
  game.spawnBullet(new Bullet({ x: game.player.x, y: game.player.y, vx: 0, vy: 0, from: 'enemy', type: 'dot' }));
  advanceCombat(game, 1 / 60);
}
