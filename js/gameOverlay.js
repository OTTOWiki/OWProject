/**
 * @param {import('./game.js').Game} game
 */
import { saveHiscore, saveNomissProgress } from './storage.js';
import { commitRankingEntry } from './ranking.js';
import { formatRunStatsShort } from './runStats.js';

export function bindOverlayClicks(game) {
  if (game._overlayBound) return;
  game._overlayBound = true;
  game.el.overlayActions?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-overlay]');
    if (!btn || !game.overlayMode) return;
    requestOverlayAction(game, btn.dataset.overlay);
  });
}

export function overlayButtons(game) {
  return [...(game.el.overlayActions?.querySelectorAll('[data-overlay]') || [])]
    .filter((b) => !b.classList.contains('hidden'));
}

export function highlightOverlay(game) {
  const btns = overlayButtons(game);
  const previous = btns.find((button) => button.classList.contains('selected'));
  btns.forEach((button, index) => {
    const selected = index === game.overlayActionIndex;
    button.classList.toggle('selected', selected);
    button.classList.toggle('selection-change', selected && !!previous && previous !== button && !game._overlayTransition);
  });
}

const CONFIRM_ACTIONS = new Set(['menu', 'retry', 'settle', 'continue', 'discard-ranking']);

async function transitionOverlay(game, update) {
  if (game._overlayTransition) return;
  const token = {};
  game._overlayTransition = token;
  const setDisabled = (value) => {
    game.el.overlayActions?.querySelectorAll('[data-overlay]').forEach((button) => { button.disabled = value; });
  };
  setDisabled(true);
  const panel = game.el.overlay?.querySelector('.game-overlay-panel');
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const animate = async (frames, duration) => {
    if (!panel?.animate || reduced) return;
    const animation = panel.animate(frames, { duration, easing: 'cubic-bezier(.22,.8,.25,1)', fill: 'forwards' });
    try { await animation.finished; } catch { /* A detached panel may cancel the animation. */ }
    return animation;
  };
  try {
    const outgoing = await animate([{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(-24px)' }], 150);
    if (game._overlayTransition !== token || !game.overlayMode) {
      outgoing?.cancel();
      return;
    }
    update();
    outgoing?.cancel();
    if (game.overlayMode && game._overlayTransition === token) {
      const incoming = await animate([{ opacity: 0, transform: 'translateX(32px)' }, { opacity: 1, transform: 'translateX(0)' }], 240);
      incoming?.cancel();
    }
  } finally {
    if (game._overlayTransition === token) game._overlayTransition = null;
    if (!game._overlayTransition) setDisabled(false);
  }
}

function restoreOverlay(game) {
  const pending = game._overlayConfirm;
  if (!pending) return;
  game._overlayConfirm = null;
  showOverlay(game, pending.view);
  game.overlayActionIndex = pending.index;
  highlightOverlay(game);
}

function requestOverlayAction(game, action) {
  if (game._overlayTransition || !game.overlayMode) return;
  if (game._overlayConfirm) {
    if (action !== 'confirm-yes' && action !== 'confirm-no') return;
    const pending = game._overlayConfirm;
    void transitionOverlay(game, () => {
      restoreOverlay(game);
      if (action === 'confirm-yes') runOverlayAction(game, pending.action);
    });
    return;
  }
  if (!overlayButtons(game).some((button) => button.dataset.overlay === action)) return;
  if (!CONFIRM_ACTIONS.has(action)) {
    runOverlayAction(game, action);
    return;
  }
  const view = game._overlayView;
  const index = overlayButtons(game).findIndex((button) => button.dataset.overlay === action);
  const label = overlayButtons(game).find((button) => button.dataset.overlay === action)?.textContent;
  void transitionOverlay(game, () => {
    showOverlay(game, { mode: view.mode, title: `确认${label}？`, body: '', actions: ['confirm-yes', 'confirm-no'], hint: '' });
    game._overlayConfirm = { action, view, index };
    game.overlayActionIndex = 1;
    game.el.overlay?.classList.add('mode-confirm');
    highlightOverlay(game);
  });
}

export function showOverlay(game, { mode, title, body = '', actions, hint, resultSummary }) {
  game._overlayView = { mode, title, body, actions, hint, resultSummary };
  game._overlayConfirm = null;
  game.el.overlay?.classList.remove('mode-confirm');
  const container = game.el.overlayActions;
  if (container?.ownerDocument && !container.querySelector('[data-overlay="confirm-yes"]')) {
    for (const [action, text, translation] of [['confirm-yes', '是', 'Yes Yes Yes'], ['confirm-no', '否', 'No No No']]) {
      const button = container.ownerDocument.createElement('button');
      button.type = 'button';
      button.className = 'overlay-btn hidden';
      button.dataset.overlay = action;
      const label = container.ownerDocument.createElement('span');
      label.textContent = text;
      const subtitle = container.ownerDocument.createElement('small');
      subtitle.className = 'overlay-confirm-subtitle';
      subtitle.textContent = translation;
      button.append(label, subtitle);
      container.append(button);
    }
  }
  const want = new Set(actions);
  if (want.has('discard-ranking') && container?.ownerDocument && !container.querySelector('[data-overlay="discard-ranking"]')) {
    const button = container.ownerDocument.createElement('button');
    button.type = 'button';
    button.className = 'overlay-btn';
    button.dataset.overlay = 'discard-ranking';
    button.textContent = '放弃成绩并退出';
    container.append(button);
  }
  game.overlayMode = mode;
  game.overlayActionIndex = 0;
  game.el.overlay?.classList.remove('hidden');
  game.el.screenGame?.classList.add('overlay-open');
  game.el.overlay?.classList.toggle('mode-result', mode === 'result');
  game.el.overlay?.classList.toggle('mode-pause', mode === 'pause');
  if (game.el.overlayTitle) game.el.overlayTitle.textContent = title;
  if (game.el.overlayBody) game.el.overlayBody.textContent = body || '';
  const summary = game.el.overlay?.querySelector('#overlay-result-summary');
  const details = game.el.overlay?.querySelector('#overlay-result-details');
  if (summary) {
    summary.classList.toggle('hidden', !resultSummary);
    if (resultSummary) {
      summary.querySelector('.result-context').textContent = resultSummary.context;
      summary.querySelector('.result-score strong').textContent = resultSummary.score;
      const achievement = summary.querySelector('.result-achievement');
      achievement.textContent = resultSummary.achievement || '';
      achievement.hidden = !resultSummary.achievement;
    }
  }
  if (details) {
    details.classList.toggle('hidden', !body);
  }
  if (game.el.overlayHint) game.el.overlayHint.textContent = hint || '';

  const all = [...(game.el.overlayActions?.querySelectorAll('[data-overlay]') || [])];
  for (const btn of all) {
    const id = btn.dataset.overlay;
    const show = want.has(id);
    btn.classList.toggle('hidden', !show);
    btn.classList.remove('selected');
    btn.classList.remove('selection-change');
    btn.disabled = !!game._overlayTransition;
    if (id === 'resume') btn.textContent = '继续';
    if (id === 'settle') btn.textContent = '结算';
    if (id === 'continue') btn.textContent = '继续';
    if (id === 'settings') btn.textContent = '设置';
    if (id === 'retry') btn.textContent = mode === 'pause' ? '重开本章' : '再试一次';
    if (id === 'menu') btn.textContent = want.has('discard-ranking') ? '重试保存并退出' : '主菜单';
    if (id === 'save-replay') btn.textContent = mode === 'pause' ? '保存录像' : '保存整局录像';
  }
  highlightOverlay(game);
}

export function hideOverlay(game) {
  game._overlayConfirm = null;
  game._overlayTransition = null;
  game.overlayMode = null;
  game.paused = false;
  game.el.overlay?.classList.add('hidden');
  game.el.screenGame?.classList.remove('overlay-open');
}

async function resumeOverlay(game) {
  if (game._overlayTransition) return;
  const overlay = game.el.overlay;
  const panel = overlay?.querySelector('.game-overlay-panel');
  const blur = overlay?.querySelector('.game-overlay-blur');
  if (!panel?.animate || !blur?.animate || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    hideOverlay(game);
    return;
  }
  const token = {};
  game._overlayTransition = token;
  const options = { duration: 280, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' };
  const animations = [
    panel.animate([{ opacity: 1, transform: 'translate(0,0)' }, { opacity: 0, transform: 'translate(-10px,12px)' }], options),
    blur.animate([{ backdropFilter: 'blur(3px) saturate(.65)', background: 'rgba(19,13,24,.46)' }, { backdropFilter: 'blur(0) saturate(1)', background: 'rgba(19,13,24,0)' }], options),
  ];
  try { await Promise.all(animations.map((animation) => animation.finished)); }
  catch { /* Cancelling an exit must still release its pause state. */ }
  finally {
    if (game._overlayTransition === token) hideOverlay(game);
    animations.forEach((animation) => animation.cancel());
  }
}

export function openPause(game) {
  // 回放中不得打开暂停层：回放游标会继续推进、暂停菜单还会提供无效的保存录像。
  // 触屏暂停键与 Esc 都经由本函数（Esc 在回放中由 _handleReplayControl 处理）。
  if (game.replaying) return;
  if (game.overlayMode === 'result' || game.overlayMode === 'pause') return;
  if (game.state !== 'playing' && game.state !== 'dialogue' && game.state !== 'stageTransit') return;
  game.paused = true;
  game.audio?.sfx('pause');
  const isNomiss = game.mode === 'nomiss';
  showOverlay(game, {
    mode: 'pause',
    title: 'PAUSED',
    body: '',
    // 常规模式暂停菜单不提供「重开本章」（retry 仅 Nomiss 保留，配合自动重开机制）
    actions: (isNomiss
      ? ['resume', 'settle', 'settings', 'retry']
      : ['resume', 'save-replay', 'settings', 'menu'])
      .filter((a) => a !== 'save-replay' || game.recording),
    hint: '',
  });
}

export function openResult(game, { title, body, retryChapter, actions, achievement = '' }) {
  if (game.replaying) {
    game._showReplayEnd();
    return;
  }
  game.paused = true;
  game.state = 'gameover';
  game.resultPayload = {
    retryChapter: retryChapter ?? game.chapters[game.chapterIndex]?.id ?? 1,
    difficulty: game.difficultyId,
  };
  showOverlay(game, {
    mode: 'result',
    title,
    body,
    resultSummary: {
      score: Math.floor(game.score ?? 0).toLocaleString('en-US'),
      context: [game.diff?.rank, game.diff?.name, game.chapters[game.chapterIndex]?.name].filter(Boolean).join(' · '),
      achievement,
    },
    actions: (actions || ['save-replay', 'retry', 'menu'])
      .filter((a) => a !== 'save-replay' || game.recording),
    hint: '',
  });
  game.ui?.showGame?.();
}

export function runOverlayAction(game, action) {
  if (!game.overlayMode) return;
  if (action === 'continue') {
    game.continueRun();
    return;
  }
  if (action === 'resume') {
    if (game.overlayMode === 'pause') void resumeOverlay(game);
    return;
  }
  if (action === 'settle') {
    // Nomiss 手动结算：仅暂停菜单可用；不开排行榜、不入榜；清空进度（下次从头第 1 章）
    if (game.mode !== 'nomiss' || game.overlayMode !== 'pause') return;
    hideOverlay(game);
    saveNomissProgress(null);
    saveHiscore(game.score);
    const ch = game.chapters[game.chapterIndex];
    openResult(game, {
      title: 'Nomiss 结算',
      body: `难度：${game.diff.rank} ${game.diff.name}\n进度：${ch?.name ?? '—'}\n${formatRunStatsShort(game.stats)}`,
      retryChapter: ch?.id ?? 1,
      actions: ['retry', 'menu'],
    });
    return;
  }
  if (action === 'settings') {
    if (game.overlayMode !== 'pause') return;
    game.overlayMode = null;
    game.el.overlay?.classList.add('hidden');
    game.el.screenGame?.classList.remove('overlay-open');
    game.paused = true;
    game.ui?.openSettingsFromPause?.(() => {
      game.ui.showGame();
      openPause(game);
    });
    return;
  }
  if (action === 'retry') {
    if (game.replaying) return;
    const chId = game.overlayMode === 'result'
      ? (game.resultPayload?.retryChapter ?? game.chapters[game.chapterIndex]?.id)
      : game.chapters[game.chapterIndex]?.id;
    // 练习开局可能自定义残机（#practice-lives）：结算重试沿用本局起始残机
    const keepLives = game.mode === 'practice'
      ? game._startLives
      : (game.overlayMode === 'pause' ? game.player.lives : undefined);
    hideOverlay(game);
    // 延后到微任务，避免在逻辑块（withSeededRng）内重入 start → 打乱新局种子
    queueMicrotask(() => game.start({
      playerId: game.playerId,
      startChapter: chId,
      mode: game.mode,
      lives: keepLives,
      unstable: game.practiceUnstable,
      singleChapter: game.singleChapter,
      difficulty: game.difficultyId,
    }));
    return;
  }
  if (action === 'save-replay') {
    const isPause = game.overlayMode === 'pause';
    const replayRun = game._replayRun;
    if (game._replaySaved) {
      if (game.el.overlayHint) game.el.overlayHint.textContent = '录像已保存';
      return;
    }
    // _saveReplay 已把存储失败收敛为 {ok:false}；catch 仅兜程序性异常，文案一致
    game._saveReplay({
      partial: isPause,
      cleared: !isPause && !!game._endCleared,
    }).then((r) => {
      if (game._replayRun !== replayRun || !game.overlayMode) return;
      const text = r.ok ? '录像已保存' : (r.reason === 'saving' ? '正在保存…' : '录像保存失败');
      if (game.el.overlayHint) game.el.overlayHint.textContent = text;
    }, () => {
      if (game._replayRun !== replayRun || !game.overlayMode) return;
      if (game.el.overlayHint) game.el.overlayHint.textContent = '录像保存失败';
    });
    return;
  }
  if (action === 'menu' || action === 'discard-ranking') {
    if (action === 'discard-ranking' && !game._overlayView?.actions.includes(action)) return;
    if (!game.replaying) {
      saveHiscore(game.score);
      // 结局对话中退出时才需补交。失败保留当前结算和待存成绩，放弃须单独确认。
      const pending = game._rankingResult;
      if (pending?.qualifies) {
        if (action === 'menu' && !commitRankingEntry(pending)) {
          showOverlay(game, {
            ...game._overlayView,
            mode: game.overlayMode,
            actions: ['menu', 'discard-ranking'],
            hint: pending.rank < 0
              ? '排行榜已更新，本局成绩不再入榜。'
              : '成绩保存失败。请检查浏览器存储权限或空间后重试。',
          });
          return;
        }
        game._rankingResult = null;
      }
    }
    hideOverlay(game);
    const returnToReplays = game.replaying;
    // 延后到微任务，避免在逻辑块内重入 stop
    queueMicrotask(() => {
      game.stop();
      if (returnToReplays && game.ui?.showReplayScreen) game.ui.showReplayScreen();
      else game.ui.showMenu();
    });
  }
}

/**
 * @param {boolean} wantPause 调用方已 consumePause 的结果
 * @returns {boolean} 已处理（调用方应 return）
 */
export function handleOverlayInput(game, wantPause) {
  if (!game.overlayMode) return false;
  if (game._overlayTransition) return true;
  if (wantPause && game._overlayConfirm) {
    void transitionOverlay(game, () => restoreOverlay(game));
    return true;
  }

  const btns = overlayButtons(game);

  if (wantPause && game.overlayMode === 'pause') {
    void resumeOverlay(game);
    return true;
  }

  if (
    game.input.justPressed('ArrowDown') || game.input.justPressed('KeyS')
    || game.input.justPressed('ArrowRight') || game.input.justPressed('KeyD')
  ) {
    game.overlayActionIndex = (game.overlayActionIndex + 1) % Math.max(1, btns.length);
    highlightOverlay(game);
    return true;
  }
  if (
    game.input.justPressed('ArrowUp') || game.input.justPressed('KeyW')
    || game.input.justPressed('ArrowLeft') || game.input.justPressed('KeyA')
  ) {
    game.overlayActionIndex = (game.overlayActionIndex - 1 + btns.length) % Math.max(1, btns.length);
    highlightOverlay(game);
    return true;
  }
  if (
    game.input.shotPressed()
    || game.input.justPressed('Enter')
    || game.input.justPressed('Space')
    || game.input.justPressed('KeyZ')
  ) {
    const id = btns[game.overlayActionIndex]?.dataset.overlay;
    if (id) requestOverlayAction(game, id);
    return true;
  }
  if (game.overlayMode === 'pause' && game.mode === 'nomiss' && game.input.justPressed('KeyR')) {
    requestOverlayAction(game, 'retry');
    return true;
  }
  if (game.overlayMode === 'pause' && game.input.justPressed('KeyQ')) {
    requestOverlayAction(game, 'menu');
    return true;
  }
  return true;
}
