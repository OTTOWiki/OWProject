import { test, assert, assertEqual } from './assert.js';
import { Game } from '../js/game.js';
import { REPLAY_VERSION } from '../js/config.js';
import { createCombatEdges } from '../js/combatEdges.js';
import { createRng } from '../js/rng.js';
import { createPlayer, createReplayInput, encodeRuns, validateAnyReplay } from '../js/replay.js';
import { REPLAY_CLEAR_COMBAT_EDGES_FLAG } from '../js/replayCodec.js';
import { encodeReplayFrame, replayKeyTable } from '../js/replayCodec.js';
import { Bullet } from '../js/entities.js';
import { combatGame, withMemoryStorage } from './combat-fixture.js';

function makeGame(replaying = false, version = REPLAY_VERSION) {
  const game = Object.create(Game.prototype);
  const input = replaying ? createReplayInput() : {
    recordSnapshot: () => [1, 0, 0, 0],
    endFrame() {}, consumePause: () => false,
    updateShotToggle() {}, bombPressed: () => false, itemPressed: () => false,
  };
  Object.assign(game, {
    replaying, recording: !replaying, replay: replaying ? { version } : null,
    input, realInput: { mobileCheat: false },
    state: 'playing', paused: false, overlayMode: null,
    el: { screenGame: { classList: { contains: () => true } } },
    _combatEdges: createCombatEdges(), _recordClearCombatEdges: false, _recordFrames: [],
    _rngNext: createRng(1), _shakeT: 0, _hitStop: 3, stats: { time: 0 },
  });
  return game;
}

function withDocument(fn) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => null } });
  try { return fn(); } finally {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  }
}

test('v3：暂停块清空的 X/C 边沿在下一有效帧重放；不推进暂停时钟', () => withDocument(() => {
  const live = makeGame();
  live._combatEdges.bomb = true;
  live._combatEdges.item = true;
  live.paused = true;
  live._runLogicBlock(1, null);
  assertEqual(live._recordFrames.length, 0, '暂停帧不参与录像时钟');
  assertEqual(live._combatEdges.bomb, false);
  assertEqual(live._combatEdges.item, false);
  assertEqual(live.stats.time, 0);
  live.paused = false;
  live._runLogicBlock(1, null);
  assertEqual(live._recordFrames.length, 1);
  const frame = live._recordFrames[0].i;
  assert(frame[3] & REPLAY_CLEAR_COMBAT_EDGES_FLAG, '下一有效帧携带取消事件');

  const runs = encodeRuns(live._recordFrames);
  const replay = { version: REPLAY_VERSION, seed: 1, playerId: 'yinquan', difficultyId: 'normal', mode: 'story', startChapter: 1, frames: runs };
  assert(validateAnyReplay(replay));
  const played = makeGame(true);
  played._combatEdges.bomb = true;
  played._combatEdges.item = true;
  const read = createPlayer(replay.frames).next();
  assert(read.snapshot.clearCombatEdges);
  played._runLogicBlock(read.steps, read.snapshot);
  assertEqual(played._combatEdges.bomb, false);
  assertEqual(played._combatEdges.item, false);
  assertEqual(played.stats.time, live.stats.time);
}));

test('v3：无暂停时边沿继续保留，旧 v2 帧保持既有读取语义', () => withDocument(() => {
  const live = makeGame();
  live._combatEdges.bomb = true;
  live._runLogicBlock(1, null);
  assertEqual(live._combatEdges.bomb, true);
  assertEqual(live._recordFrames[0].i[3] & REPLAY_CLEAR_COMBAT_EDGES_FLAG, 0);

  const old = { version: 2, seed: 1, playerId: 'yinquan', difficultyId: 'normal', mode: 'story', startChapter: 1, frames: [[1, 1, [1, 0, 0, 0]]] };
  assert(validateAnyReplay(old));
  const played = makeGame(true, 2);
  played._combatEdges.bomb = true;
  const read = createPlayer(old.frames).next();
  played._runLogicBlock(read.steps, read.snapshot);
  assertEqual(played._combatEdges.bomb, true, '旧 v2 不添加不存在的暂停取消事件');
}));

function simulation(replaying = false) {
  const game = combatGame('practice', { letter: false });
  Object.setPrototypeOf(game, Game.prototype);
  game.el.screenGame.classList.add('active');
  game.input = createReplayInput();
  game.input.set({ d: [], p: [], m: [] });
  game.input.recordSnapshot = function () {
    return encodeReplayFrame(this._snap, replayKeyTable(this.keys), this.moveAxis());
  };
  game.realInput = game.input;
  game._rngNext = createRng(123);
  game._recordFrames = [];
  game._recordClearCombatEdges = false;
  game.recording = !replaying;
  game.replaying = replaying;
  game.replay = replaying ? { version: REPLAY_VERSION } : null;
  game.player.edit = 100;
  return game;
}

function step(game, pressed = []) {
  game.input.set({ d: [], p: pressed, m: [] });
  game._runLogicBlock(1, null);
}

function gameplayState(game) {
  const p = game.player;
  return JSON.stringify({
    player: [p.x, p.y, p.lives, p.bombs, p.edit],
    score: [game.score, game.baseScore, game.chapterIndex],
    stats: game.stats,
    edges: game._combatEdges,
    bullets: game.playerBullets.map(b => [b.type, b.x, b.y, b.vx, b.vy, b.life, b.dead]),
    items: game.items.map(it => [it.kind, it.x, it.y, it.dead]),
  });
}

for (const action of ['bomb', 'item']) {
  for (const pause of [true, false]) {
    test(`v3 实际模拟：停帧 ${action} ${pause ? '暂停取消' : '正常消费'}的回放资源、得分和实体一致`, () => withMemoryStorage(() => withDocument(() => {
      const live = simulation();
      if (action === 'bomb') {
        live.spawnBullet(new Bullet({ x: live.player.x, y: live.player.y, from: 'enemy', vx: 0, vy: 0 }));
        step(live);
        for (let i = 0; i < 30 && live.stats.misses === 0; i++) step(live);
        assertEqual(live.stats.misses, 1, '先经过真正的 Miss 停帧');
      } else {
        step(live, ['KeyX']);
        assertEqual(live.stats.bombs, 1, 'Bomb 提供保留 Edit 的停帧');
      }
      assert(live._hitStop > 0);
      step(live, [action === 'bomb' ? 'KeyX' : 'KeyC']);
      assert(live._combatEdges[action], '停帧中缓存动作');
      if (pause) {
        step(live, ['Escape']);
        assert(live.paused);
        step(live);
        step(live, ['Escape']);
        assert(!live.paused);
      }
      for (let i = 0; i < 30 && live._hitStop > 0; i++) step(live);
      step(live);
      if (action === 'bomb') assertEqual(live.stats.bombs, pause ? 0 : 1);
      else assertEqual(live.player.edit, pause ? 100 : 0);

      const played = simulation(true);
      if (action === 'bomb') {
        played.spawnBullet(new Bullet({ x: played.player.x, y: played.player.y, from: 'enemy', vx: 0, vy: 0 }));
      }
      const player = createPlayer(encodeRuns(live._recordFrames));
      let rotated = false;
      for (let frame = player.next(); frame; frame = player.next()) {
        played._runLogicBlock(frame.steps, frame.snapshot);
        if (!rotated && played._combatEdges[action]) {
          played.setOrientationBlocked(true);
          played.setOrientationBlocked(false);
          assert(played._combatEdges[action], '观看时旋转不能丢掉停帧内的动作');
          rotated = true;
        }
      }
      assert(rotated, '覆盖已缓存动作、尚未消费的回放时点');
      assertEqual(gameplayState(played), gameplayState(live), '比较模拟状态而非录像头 endState');
    })));
  }
}
