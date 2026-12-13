import { test, assert, assertEqual } from './assert.js';
import { Game } from '../js/game.js';
import {
  getDebugState, installDebug, setDebugOptions, setDebugEnabled, debugAffectsGameplay,
  getDebugTimeScale, debugBlocksHit, debugLocksLives, debugLocksBombs,
  debugAutoEdit, debugSkipDialogue, debugTick, debugClearBullets, debugKillEnemies,
  debugAddLife, debugAddBomb, debugFillEdit, debugSoftJumpChapter,
  debugJumpChapter, debugNextChapter, debugSkipTransit, debugChooseRoute, debugSkipDialogueNow,
} from '../js/debug.js';
import { hitPlayer, tryBomb } from '../js/gameCombat.js';
import { openDialogue } from '../js/chapterFlow.js';
import { combatGame, withMemoryStorage } from './combat-fixture.js';

function withDebug(game, fn) {
  const state = getDebugState();
  const previous = { ...state };
  Object.assign(state, { enabled: false, lockLives: false, lockBombs: false, invincible: false,
    autoEdit: false, skipDialogue: false, timeScale: 1, panelOpen: false });
  installDebug(game);
  try { return fn(); } finally {
    Object.assign(state, previous);
    installDebug(null);
  }
}

function recordingGame() {
  const game = combatGame('practice', { letter: false });
  Object.setPrototypeOf(game, Game.prototype);
  game._recordFrames = [{ s: 1, i: [1, 0, 0, 0] }];
  game._replayRun = {};
  game.recording = true;
  game.chapterIndexById = new Map([[1, 0]]);
  return game;
}

test('纯显示 Debug 仍可录制，所有模拟选项永久取消本局录制', () => withMemoryStorage(() => {
  const game = recordingGame();
  withDebug(game, () => {
    setDebugOptions({ showOverlay: true, panelOpen: false });
    assertEqual(debugAffectsGameplay(), false);
    assert(game.recording);
    for (const key of ['lockLives', 'lockBombs', 'invincible', 'autoEdit', 'skipDialogue', 'timeScale']) {
      game.recording = true;
      game._recordFrames = [{ s: 1, i: [1, 0, 0, 0] }];
      setDebugOptions({ [key]: key === 'timeScale' ? 3 : true });
      assertEqual(game.recording, false, key);
      assertEqual(game._recordFrames.length, 0, key);
      setDebugOptions({ [key]: key === 'timeScale' ? 1 : false });
      assertEqual(game.recording, false, '关闭调试不能恢复已经失效的录像');
    }
  });
}));

test('无过场时跳过无效，重新启用纯显示选项不会按旧配置取消录制', () => withMemoryStorage(() => {
  const game = recordingGame();
  withDebug(game, () => {
    assertEqual(debugSkipTransit(), false);
    assert(game.recording);
    getDebugState().invincible = true;
    setDebugOptions({ invincible: false, showOverlay: true });
    assert(game.recording);
    game.stageTransit = { t: 0, duration: 1 };
    assert(debugSkipTransit());
    assertEqual(game.stageTransit.t, 1);
    assertEqual(game.recording, false);
  });
}));

test('软跳章、清场、跳对话使当前录像不可保存', () => withMemoryStorage(() => {
  for (const mutate of [
    () => debugSoftJumpChapter(1),
    () => debugClearBullets(),
    () => debugKillEnemies({ finish: false }),
    () => debugAddLife(),
    () => debugAddBomb(),
    () => debugFillEdit(),
    () => debugChooseRoute('A'),
    () => debugSkipDialogueNow(),
  ]) {
    const game = recordingGame();
    game.dialogueQueue = [];
    game.state = 'dialogue';
    withDebug(game, () => {
      mutate();
      assertEqual(game.recording, false);
      assertEqual(game._recordFrames.length, 0);
    });
  }
}));

test('回放的速度、命中、Bomb、对话与资源不受当前 Debug 影响', () => withMemoryStorage(() => {
  const game = recordingGame();
  game.replaying = true;
  game.recording = false;
  game.stageTransit = { t: 0, duration: 3.6 };
  withDebug(game, () => {
    setDebugOptions({ lockLives: true, lockBombs: true, invincible: true, autoEdit: true,
      skipDialogue: true, timeScale: 8 });
    assertEqual(getDebugTimeScale(game), 1);
    for (const policy of [debugBlocksHit, debugLocksLives, debugLocksBombs, debugAutoEdit, debugSkipDialogue]) {
      assertEqual(policy(game), false);
    }
    game.player.lives = 1;
    game.player.bombs = 2;
    game.player.edit = 0;
    hitPlayer(game);
    assert(game.player.arbitration > 0, '无敌调试不得屏蔽回放受击');
    const arbitration = game.player.arbitration;
    debugTick(game);
    assertEqual(game.player.arbitration, arbitration);
    assertEqual(game.player.lives, 1);
    assertEqual(game.player.edit, 0);
    tryBomb(game, true);
    assertEqual(game.player.bombs, 1, '锁 Bomb 不得免除录像的消费');
    for (const mutate of [debugClearBullets, debugKillEnemies, debugAddLife, debugAddBomb, debugFillEdit,
      () => debugJumpChapter(1), () => debugSoftJumpChapter(1), debugNextChapter,
      debugSkipTransit, () => debugChooseRoute('B'), debugSkipDialogueNow]) {
      assertEqual(mutate(), false, '回放拒绝外部修改命令');
    }
    openDialogue(game, [{ name: '系统', text: '正常推进的对话' }], null);
    assertEqual(game.state, 'dialogue', '跳对话调试不改变录像流程');
    setDebugEnabled(false);
  });
}));
