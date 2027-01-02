/**
 * @param {import('./game.js').Game} game
 */
import {
  BALANCE, SPEAKER_COLORS,
  rollUnstableEffects, unstableStackCount, calcLetterBonus, unstableCompMul,
} from './config.js';
import { stageIntroFor } from './stages/index.js';
import { chapterStageLabel } from './chapterLabel.js';
import { letterProgressFor } from './chapterProgress.js';
import { getEndingDialogue } from './dialogue.js';
import { saveHiscore, unlockStage, unlockRoute, saveNomissProgress, recordLetterTry, rollbackLetterTry, recordLetterCapture, loadLetterRate, letterRateText, savePracticeBest } from './storage.js';
import { loadRanking, insertRankingEntry, loadName } from './ranking.js';
import { openScoreRanking } from './scoreRanking.js';
import { formatRunStats, formatRunStatsShort } from './runStats.js';
import { trackForStage } from './audio.js';
import { bgModeFor } from './bgModes.js';
import { applyStageBackdrop } from './stageBackdrop.js';
import { portraitFor } from './assets.js';
import { unstableHintFor, updateGameHud, updateLetterHud } from './hud.js';
import { debugSkipDialogue } from './debug.js';
import { releaseBulletList } from './bulletPool.js';
import { releaseItemList } from './itemPool.js';
import { releaseParticleList } from './particlePool.js';
import {
  bulletsToPointsAndAttract, checkExtend, grantLetterResource, addScore,
  addHitStop, addShake, burst, updateCombat, completeCombatFrame,
} from './gameCombat.js';
import { openResult } from './gameOverlay.js';

/** 由章流程提交战斗结果；false 表示旧尝试已经结束，不能再完成旧帧。 */
export function applyCombatResult(game, outcome) {
  if (!outcome) return true;
  if (outcome.type === 'chapterEnd') {
    finishChapter(game, outcome.success);
    return true;
  }
  if (outcome.type === 'gameOver') {
    gameOver(game);
    return false;
  }
  if (outcome.type === 'restartChapter') {
    const p = game.player;
    const snap = game._nomissSnapshot;
    game.audio.sfx('dead');
    burst(game, p.x, p.y, '#f87171', 30);
    p.resetPos();
    p.invuln = 1.5;
    p.arbitration = 0;
    if (snap.unstableFx) game.nextUnstableFx = snap.unstableFx;
    game.score = snap.score;
    game.baseScore = snap.baseScore;
    game.extendCount = snap.extendCount;
    p.lives = snap.lives;
    p.bombs = snap.bombs;
    game.combo = snap.combo;
    game.comboTimer = snap.comboTimer;
    p.edit = snap.edit;
    if (game._nomissBgmPos != null) game.audio.seekMusic(game._nomissBgmPos);
    game.el.flash.textContent = '无伤重开';
    game.el.flash.classList.remove('hidden');
    game._flashTimer = 1.2;
    releaseItemList(game.items);
    startChapter(game);
    return false;
  }
  throw new Error(`Unknown combat outcome: ${outcome.type}`);
}

/** 战斗先返回结果，章节提交后再清理/显示；底层战斗不反向启动章节。 */
export function advanceCombat(game, dt) {
  const outcome = updateCombat(game, dt);
  if (applyCombatResult(game, outcome)) completeCombatFrame(game, dt);
}

export function softClearForNextChapter(game, { convert = true } = {}) {
  if (convert) {
    bulletsToPointsAndAttract(game);
  }
  releaseBulletList(game.enemyBullets);
  game._purgeDeadBullets?.();
  if (game.enemies) game.enemies.length = 0;
  else game.enemies = [];
  game.bossRef = null;
}

export function startChapter(game) {
  const ch = game.chapters[game.chapterIndex];
  if (!ch) {
    gameClear(game);
    return;
  }
  // 显式维护「本局到达过的最远章节 id」，不依赖结算时的 DOM 文本
  game.furthestChapterId = Math.max(game.furthestChapterId || 0, ch.id);

  softClearForNextChapter(game, { convert: false });

  game.waveFn = null;
  game.wavesExhausted = false;
  game.chapterTime = 0;
  game.chapterScore = 0;
  game._chapterBaseScoreStart = game.baseScore ?? 0;
  game.chapterMiss = false;
  game.chapterBomb = false;
  game.chapterDone = false;
  game._pendingChapterEnd = null;
  game.letterProgress = letterProgressFor(game.chapters, game.chapterIndex);
  game._chapterScriptError = null;
  game.chapterClearTimer = 0;
  game.chapterTendency = 0;
  game.stageTransit = null;
  game._pendingChapterBegin = null;

  game.unstableFx = null;
  game.fog = false;
  game.noBomb = false;
  game.bombCost = 1;
  game.atkMul = 1;
  game.scoreMul = 1;
  const useUnstable = ch.unstable && (game.mode === 'practice' ? game.practiceUnstable : true);
  if (useUnstable) {
    game.unstableFx = game.nextUnstableFx
      || rollUnstableEffects(unstableStackCount(ch.stageKey));
    game.nextUnstableFx = null;
    game.atkMul = game.unstableFx.atkMul || 1;
    game.scoreMul = game.unstableFx.scoreMul || 1;
    game.fog = !!game.unstableFx.fog;
    game.noBomb = !!game.unstableFx.noBomb;
    game.bombCost = game.unstableFx.bombCost || 1;
  }

  // Nomiss：快照本章开头状态（Unstable 异常 + 分数/资源/连击/编辑度），被弹重开时回滚到进章时状态（该次尝试作废）
  if (game.mode === 'nomiss' && !game.replaying) {
    game._nomissSnapshot = {
      unstableFx: game.unstableFx,
      score: game.score,
      baseScore: game.baseScore,
      extendCount: game.extendCount,
      lives: game.player.lives,
      bombs: game.player.bombs,
      combo: game.combo,
      comboTimer: game.comboTimer,
      edit: game.player.edit,
    };
    // 当前章永远是正确续接点：覆盖章中退出，以及 winDialogue/routeCheck/routeSelect 等所有推进路径
    saveNomissProgress(ch.id);
  }

  game.letterTimeMax = ch.letterTime || 0;
  game.letterTimeLeft = game.letterTimeMax;
  if (game.letterTimeMax > 0 && !game.replaying) {
    recordLetterTry(ch.id);
    // 本局 Letter 记录（回放携带；Nomiss 重开同一章只累计尝试次数）
    const log = game.letterLog || (game.letterLog = []);
    let entry = log.find((e) => e.chapterId === ch.id);
    if (!entry) {
      entry = {
        chapterId: ch.id, name: ch.name, attempts: 0, captures: 0, bestTimeSec: null,
      };
      log.push(entry);
    }
    entry.attempts += 1;
    game._letterLogEntry = entry;
  }
  game.isBossChapter = ch.kind === 'boss' || ch.kind === 'midboss';

  const isBoss = ch.kind === 'boss';
  const musicId = ch.music || trackForStage(ch.stageKey, isBoss);
  game.audio.playTrack(musicId, isBoss);
  // Nomiss：章首一次性记录 BGM「进章位置」（被弹重开回带目标）。
  // 同曲续播（currentId===musicId，playTrack early-return）→ 记录当前续播位置；
  // 换曲/未开播 → 0（新曲从头播放）。
  if (game.mode === 'nomiss') {
    game._nomissBgmPos = game.audio.currentId === musicId
      ? (game.audio.musicPosition?.() ?? 0)
      : 0;
  }
  const bgMode = ch.bg || bgModeFor(ch.stageKey, isBoss);
  const doTrans = game._lastBgMode != null && game._lastBgMode !== bgMode;
  // 按实际进章切镜，提前击破、练习跳章都无需推算中 Boss 持续时间。
  let phase = ch.kind;
  if (ch.kind === 'mid') {
    const midboss = game.chapters.findIndex((c) => c.stageKey === ch.stageKey && c.kind === 'midboss');
    if (midboss >= 0 && game.chapterIndex > midboss) {
      phase = game.chapters[game.chapterIndex + 1]?.kind === 'boss' ? 'approach' : 'pursuit';
    }
  }
  game.playBg.setMode(bgMode, { transition: doTrans, phase });
  applyStageBackdrop(bgMode, { boss: isBoss });
  game._lastBgMode = bgMode;
  game.el.stageLabel.textContent = chapterStageLabel(ch);

  if (ch.letter) {
    game.el.letterBanner.classList.remove('hidden');
    game.el.letterBanner.style.opacity = '1';
    game.el.letterName.textContent = ch.letter;
    // 章首一次性读取收取记录写入 DOM（Letter 战不再每帧读 localStorage）
    if (game.el.letterRate) {
      const rate = loadLetterRate()[ch.id];
      game.el.letterRate.textContent = letterRateText(rate?.tries ?? 0, rate?.captures ?? 0);
    }
    updateLetterHud(game);
    game.audio.sfx('letter');
  } else {
    game.el.letterBanner.classList.add('hidden');
    if (game.el.letterBonus) game.el.letterBonus.textContent = '';
  }

  const afterBuild = () => {
    try {
      ch.build(game);
    } catch (err) {
      console.error('[chapter build]', ch?.id, ch?.name, err);
      game._chapterScriptError = err;
      game.waveFn = null;
    }
    if (game.waveFn) {
      const raw = game.waveFn;
      game.waveFn = (dt) => {
        try {
          game.wavesExhausted = raw.call(game, dt / game.spawnMul) === true;
          return game.wavesExhausted;
        } catch (err) {
          console.error('[waveFn]', ch?.id, err);
          game._chapterScriptError = err;
          game.waveFn = null;
          return false;
        }
      };
    } else {
      game.wavesExhausted = true;
    }
    for (const e of game.enemies) {
      e._fireMul = game.fireIntervalMul;
    }
  };

  const showStartTitle = () => {
    const fx = game.unstableFx;
    const title = {
      kind: 'start',
      name: ch.name,
      letter: ch.letter || '',
      unstable: fx ? fx.label : '',
      unstableHint: fx ? unstableHintFor(fx) : '',
      unstableNegative: !!(fx && fx.negative),
      t: 0,
      duration: fx ? 2.4 : 2.0,
    };
    if (game.chapterBanner && game.chapterBanner.kind === 'end') {
      game._queuedStartTitle = title;
      return;
    }
    game._queuedStartTitle = null;
    game.chapterBanner = title;
  };

  const beginChapterContent = () => {
    game._pendingChapterBegin = null;
    game.stageTransit = null;
    showStartTitle();
    if (ch.dialogue && game.dialogues[ch.dialogue]) {
      openDialogue(game, game.dialogues[ch.dialogue], afterBuild);
    } else {
      game.state = 'playing';
      afterBuild();
    }
  };

  const sk = String(ch.stageKey);
  if (sk !== game.lastStageKey) {
    game.lastStageKey = sk;
    const info = stageIntroFor(sk);
    if (info) {
      game.stageTransit = {
        arc: info.arc || '',
        label: info.label || '',
        poem: info.poem || '',
        t: 0,
        duration: 3.6,
      };
      game.state = 'stageTransit';
      game._pendingChapterBegin = beginChapterContent;
      updateGameHud(game);
      return;
    }
  }

  beginChapterContent();
  updateGameHud(game);
}

export function openDialogue(game, lines, after) {
  if (debugSkipDialogue(game)) {
    game.el.dialogueBox?.classList.add('hidden');
    game.state = 'playing';
    after?.();
    return;
  }
  game.state = 'dialogue';
  game.dialogueQueue = lines;
  game.dialogueIdx = 0;
  game.pendingAfterDialogue = after;
  showDialogueLine(game);
}

export function showDialogueLine(game) {
  const line = game.dialogueQueue[game.dialogueIdx];
  if (!line) {
    game.el.dialogueBox.classList.add('hidden');
    game.state = 'playing';
    const cb = game.pendingAfterDialogue;
    game.pendingAfterDialogue = null;
    cb?.();
    return;
  }
  game.el.dialogueBox.classList.remove('hidden');
  const name = line.name;
  game.el.dialogueName.textContent = name;
  game.el.dialogueName.style.color = SPEAKER_COLORS[name] || '#e2e8f0';
  game.el.dialogueText.innerHTML = line.text;

  const img = game.el.dialoguePortrait;
  if (img) {
    const path = portraitFor(name);
    if (path) {
      img.src = path;
      img.classList.remove('hidden');
      img.alt = name;
    } else {
      img.classList.add('hidden');
      img.removeAttribute('src');
    }
  }
}

export function advanceDialogue(game) {
  game.dialogueIdx++;
  showDialogueLine(game);
}

export function finishChapter(game, success) {
  if (game.chapterDone) return;
  game.chapterDone = true;
  const ch = game.chapters[game.chapterIndex];
  const clean = !game.chapterMiss && !game.chapterBomb;
  // 脚本异常章：即使调用方传了 success，也不得发 Perfect/Letter 奖励（防止 bug 被当成通关）
  const scriptError = !!game._chapterScriptError;
  const perfect = success && clean && !scriptError;
  if (perfect) game.stats.nmnb++;

  const chapterScore = game.chapterScore;
  const chapterBaseScore = game.baseScore - (game._chapterBaseScoreStart ?? 0);
  let settleMul = 1;
  let unstableComp = 1;
  if (perfect) {
    settleMul *= BALANCE.chapterPerfectMul;
    unstableComp = unstableCompMul(game.unstableFx);
    if (unstableComp > 1) settleMul *= unstableComp;
    if (settleMul > 1) {
      const bonus = Math.floor(chapterScore * (settleMul - 1));
      const baseBonus = Math.floor(chapterBaseScore * (settleMul - 1));
      if (bonus > 0) {
        game.score += bonus;
        game.chapterScore += bonus;
        if (game.score > game.hiscore) game.hiscore = game.score;
      }
      if (baseBonus > 0) {
        game.baseScore += baseBonus;
        checkExtend(game);
      }
    }
  }

  let letterBonus = 0;
  if (perfect && game.letterTimeMax > 0 && (ch.kind === 'boss' || ch.kind === 'midboss')) {
    letterBonus = calcLetterBonus(ch.stageKey, game.letterTimeLeft, game.letterTimeMax);
    if (letterBonus > 0) {
      addScore(game, letterBonus);
      addHitStop(game, BALANCE.feedback.hitStopLetter);
      addShake(game, ...BALANCE.feedback.shake.letter);
    }
    grantLetterResource(game, ch, true, true);
    if (!game.replaying) {
      recordLetterCapture(ch.id);
      const entry = game._letterLogEntry;
      if (entry && entry.chapterId === ch.id) {
        entry.captures += 1;
        const used = Math.max(0, Math.round(game.letterTimeMax - game.letterTimeLeft));
        if (entry.bestTimeSec == null || used < entry.bestTimeSec) entry.bestTimeSec = used;
      }
    }
  }

  if (perfect && unstableComp >= (BALANCE.resource.unstableCompBombMin ?? 1.15)) {
    game.player.bombs = Math.min(BALANCE.maxBombs, game.player.bombs + 1);
    game.audio.sfx('item');
  }

  // 脚本异常章作废：撤回进章时记录的 Letter 尝试次数与录像 Letter 记录
  if (scriptError && game.letterTimeMax > 0 && !game.replaying) {
    rollbackLetterTry(ch.id);
    const entry = game._letterLogEntry;
    if (entry && entry.chapterId === ch.id && entry.attempts > 0) entry.attempts -= 1;
  }

  if (letterBonus > 0) {
    game.el.bonus.textContent = `Letter +${letterBonus}`;
  } else if (perfect && unstableComp > 1) {
    game.el.bonus.textContent = `NMNB ×${settleMul.toFixed(2)}`;
  } else if (perfect) {
    game.el.bonus.textContent = 'Perfect ×1.05';
  } else {
    game.el.bonus.textContent = '—';
  }

  let tendencyContrib = null;
  if (typeof ch.stage === 'number' && ch.stage <= 3) {
    if (Math.abs(game.chapterTendency) < BALANCE.tendencyMinPerChapter) {
      tendencyContrib = 0;
    } else {
      tendencyContrib = game.chapterTendency;
    }
    game.totalTendency += tendencyContrib;
    game.chapterTendency = 0;
  }

  game.chapterBanner = {
    kind: 'end',
    name: ch.name,
    score: game.chapterScore,
    perfect,
    letterBonus,
    unstableComp: perfect && unstableComp > 1 ? unstableComp : 0,
    settleMul: perfect ? settleMul : 1,
    tendency: tendencyContrib,
    t: 0,
    duration: 2.1,
  };

  game.nextUnstableFx = null;
  let nextIdx = game.chapterIndex + 1;
  while (nextIdx < game.chapters.length) {
    const nc = game.chapters[nextIdx];
    if (!game.routeChoice) break;
    const sk = String(nc.stageKey);
    if ((sk.startsWith('A') && game.routeChoice !== 'A') ||
        (sk.startsWith('B') && game.routeChoice !== 'B') ||
        sk === 'patrol') { nextIdx++; continue; }
    break;
  }
  if (nextIdx < game.chapters.length && game.chapters[nextIdx].unstable) {
    const nc = game.chapters[nextIdx];
    game.nextUnstableFx = rollUnstableEffects(unstableStackCount(nc.stageKey));
    game.chapterBanner.nextUnstable = game.nextUnstableFx.label;
  }

  softClearForNextChapter(game, { convert: true });

  const NEXT_DELAY_SEC = 0.8;

  if (game.singleChapter || game.mode === 'practice') {
    if (game.mode === 'practice' && !game.replaying) {
      savePracticeBest(ch.id, game.difficultyId, { score: game.score, perfect });
    }
    const statsLines = formatRunStats(game.stats);
    const body = `难度：${game.diff.rank} ${game.diff.name}\n章节：${ch.name}\n得分：${game.score}\n${perfect ? 'Perfect Clear!' : ''}`
      + ('\n' + statsLines.join('\n'));
    scheduleAdvance(game, NEXT_DELAY_SEC, () => {
      openResult(game, {
        title: '练习结束',
        body,
        achievement: perfect ? 'Perfect Clear!' : '',
        retryChapter: ch.id,
      });
    });
    return;
  }

  if (typeof ch.stage === 'number' && !game.replaying) unlockStage(ch.stage + 1);

  if (ch.onClear === 'routeCheck') {
    scheduleAdvance(game, NEXT_DELAY_SEC, () => afterStage3(game));
    return;
  }
  if (ch.onClear === 'routeSelect') {
    scheduleAdvance(game, NEXT_DELAY_SEC, () => {
      openDialogue(game, game.dialogues.patrol_win || [], () => enterRouteSelect(game));
    });
    return;
  }

  if (ch.winDialogue && game.dialogues[ch.winDialogue]) {
    scheduleAdvance(game, NEXT_DELAY_SEC, () => {
      openDialogue(game, game.dialogues[ch.winDialogue], () => nextChapterOrEnd(game, ch));
    });
    return;
  }

  if (ch.ending) {
    scheduleAdvance(game, NEXT_DELAY_SEC, () => showEnding(game, ch.ending));
    return;
  }

  scheduleAdvance(game, NEXT_DELAY_SEC, () => {
    game.chapterIndex++;
    skipToValidChapter(game);
    startChapter(game); // Nomiss 进度由 startChapter 统一落盘（当前章 id）
  });
}

export function scheduleAdvance(game, sec, fn) {
  game._advanceWait = {
    left: Math.max(0, Number(sec) || 0),
    fn,
  };
}

export function cancelAdvance(game) {
  game._advanceWait = null;
}

export function tickAdvance(game, dt) {
  const w = game._advanceWait;
  if (!w) return;
  w.left -= dt;
  if (w.left > 0) return;
  game._advanceWait = null;
  if (!game.running) return;
  w.fn?.();
}

export function nextChapterOrEnd(game, ch) {
  if (ch.ending) {
    showEnding(game, ch.ending);
    return;
  }
  game.chapterIndex++;
  skipToValidChapter(game);
  startChapter(game);
}

export function skipToValidChapter(game) {
  while (game.chapterIndex < game.chapters.length) {
    const c = game.chapters[game.chapterIndex];
    if (!game.routeChoice) break;
    const sk = String(c.stageKey);
    if (sk.startsWith('A') && game.routeChoice !== 'A') {
      game.chapterIndex++;
      continue;
    }
    if (sk.startsWith('B') && game.routeChoice !== 'B') {
      game.chapterIndex++;
      continue;
    }
    if (sk === 'patrol') {
      game.chapterIndex++;
      continue;
    }
    break;
  }
}

export function afterStage3(game) {
  const t = game.totalTendency;
  const need = BALANCE.tendencyThreshold;
  if (t <= -need) {
    game.routeChoice = 'A';
    if (!game.replaying) unlockRoute('A');
    jumpToStage(game, 'A4');
  } else if (t >= need) {
    game.routeChoice = 'B';
    if (!game.replaying) unlockRoute('B');
    jumpToStage(game, 'B4');
  } else {
    const patrolIdx = game._chapterIndexByStageAny.get('patrol');
    if (patrolIdx != null) {
      game.chapterIndex = patrolIdx;
      startChapter(game);
    } else {
      enterRouteSelect(game);
    }
  }
}

export function enterRouteSelect(game) {
  game.state = 'routeSelect';
  game.el.dialogueBox.classList.remove('hidden');
  game.el.dialogueName.textContent = '系统';
  game.el.dialogueName.style.color = SPEAKER_COLORS['系统'];
  game.el.dialogueText.textContent = '← A线 门构皮蒂娅　　B线 善雅乡 →\n（点左侧 A / 右侧 B，或方向键）';
}

export function chooseRoute(game, route) {
  game.routeChoice = route;
  if (!game.replaying) unlockRoute(route);
  game.el.dialogueBox.classList.add('hidden');
  game.state = 'playing';
  jumpToStage(game, route === 'A' ? 'A4' : 'B4');
}

export function jumpToStage(game, stageKey) {
  const sk = String(stageKey);
  let idx = game._chapterIndexByStageMid.get(sk);
  if (idx == null) idx = game._chapterIndexByStageAny.get(sk);
  game.chapterIndex = idx != null ? idx : 0;
  startChapter(game);
}

export function setEndingCinematic(game, on) {
  game.endingCinematic = !!on;
  document.getElementById('screen-game')?.classList.toggle('ending-cinematic', !!on);
  if (on) {
    game.el.letterBanner?.classList.add('hidden');
    game.enemies.length = 0;
    releaseBulletList(game.playerBullets);
    releaseBulletList(game.enemyBullets);
    releaseItemList(game.items);
    releaseParticleList(game.particles);
    game._grazeParticleCount = 0;
    game.bossRef = null;
    game.waveFn = null;
    game.chapterDone = true;
  }
}

export function showEnding(game, which) {
  if (game.replaying) { game._showReplayEnd(); return; }
  saveHiscore(game.score);
  const isNomiss = game.mode === 'nomiss';
  if (!isNomiss) submitRanking(game, { cleared: true });
  game.audio.stopMusic(0.8);
  const title = which === 'A'
    ? '结局A · 不倒闭的真理'
    : which === 'EX'
      ? 'Extra 结局 · 清出键政'
      : '结局B · 散去的幻影';
  const lines = getEndingDialogue(which, game.playerId);
  setEndingCinematic(game, true);
  openDialogue(game, lines, () => {
    setEndingCinematic(game, false);
    if (isNomiss) {
      // 通关后清空进度，下轮从头
      saveNomissProgress(null);
      openResult(game, {
        title: 'Nomiss 完成',
        body: `难度：${game.diff.rank} ${game.diff.name}\n最终得分：${game.score}\n${formatRunStatsShort(game.stats)}`,
        actions: ['retry', 'menu'],
      });
      return;
    }
    let retryChapter = 1;
    if (which === 'EX') {
      const exIdx = game._chapterIndexByStageAny.get('EX');
      retryChapter = exIdx != null ? game.chapters[exIdx]?.id : 1;
    }
    const openFinal = () => {
      const statsLines = formatRunStats(game.stats);
      const body = `难度：${game.diff.rank} ${game.diff.name}\n最终得分：${game.score}`
        + ('\n' + statsLines.join('\n'));
      openResult(game, {
        title,
        body,
        retryChapter,
        actions: ['save-replay', 'retry', 'menu'],
      });
    };
    openScoreRanking(game, openFinal);
  });
}

/** Game Over 结算正文（难度/章节/得分/倾向 + 对局统计行，<pre> 用） */
function buildGameOverBody(game) {
  const ch = game.chapters[game.chapterIndex];
  const body = `难度：${game.diff.rank} ${game.diff.name}\n章节：${ch.name}\n得分：${game.score}\n倾向：${game.totalTendency.toFixed(0)}%`;
  const statsLines = formatRunStats(game.stats);
  return body + '\n' + statsLines.join('\n');
}

/**
 * 标准 Game Over 结算：存高分 → 入榜 → （入榜则先弹成绩排行）→ 结果动作选择。
 * 每次 Game Over 都先过成绩排行；还有续关次数时结果动作含「继续」。
 */
export function finalizeGameOver(game) {
  saveHiscore(game.score);
  submitRanking(game, { cleared: false });
  game.audio.stopMusic(0.6);
  const canContinue = !game.replaying && game.continuesLeft > 0
    && game.mode !== 'practice' && game.mode !== 'nomiss';
  openScoreRanking(game, () => openResult(game, {
    title: 'Game Over',
    body: buildGameOverBody(game),
    retryChapter: game.chapters[game.chapterIndex]?.id ?? 1,
    actions: canContinue ? ['continue', 'save-replay', 'retry', 'menu'] : undefined,
  }));
}

export function gameOver(game) {
  if (game.replaying) { game._showReplayEnd(); return; }
  const ch = game.chapters[game.chapterIndex];
  if (ch.loseDialogue && game.dialogues[ch.loseDialogue]) {
    openDialogue(game, game.dialogues[ch.loseDialogue], () => finalizeGameOver(game));
  } else {
    finalizeGameOver(game);
  }
}

export function gameClear(game) {
  if (game.replaying) { game._showReplayEnd(); return; }
  saveHiscore(game.score);
  game.audio.stopMusic(0.8);
  if (game.mode === 'nomiss') {
    // Nomiss：不入榜、不弹排行榜，直接结算；清空进度（下次从头）
    saveNomissProgress(null);
    openResult(game, {
      title: 'All Clear',
      body: `全关卡完成！\n难度：${game.diff.rank} ${game.diff.name}\n得分：${game.score}\n${formatRunStatsShort(game.stats)}`,
      retryChapter: 1,
      actions: ['retry', 'menu'],
    });
    return;
  }
  submitRanking(game, { cleared: true });
  const openFinal = () => {
    const statsLines = formatRunStats(game.stats);
    const body = `全关卡完成！\n难度：${game.diff.rank} ${game.diff.name}\n得分：${game.score}`
      + ('\n' + statsLines.join('\n'));
    openResult(game, {
      title: 'All Clear',
      body,
      retryChapter: 1,
      actions: ['save-replay', 'retry', 'menu'],
    });
  };
  openScoreRanking(game, openFinal);
}

/**
 * 对局结束统一入榜判定。练习 / Nomiss 不入榜。
 * 仅预判名次并暂存到 game._rankingResult，真正写盘在成绩排行屏「保存」时（scoreRanking → ranking.js commitRankingEntry）。
 */
export function submitRanking(game, { cleared = false } = {}) {
  game._endCleared = !!cleared;
  if (game.mode === 'practice' || game.mode === 'nomiss') {
    game._rankingResult = null;
    return null;
  }
  const difficultyId = game.difficultyId;
  const playerName = game.player?.def?.name || '';
  const entry = {
    score: game.score,
    name: loadName(playerName),
    playerId: game.playerId,
    playerName,
    difficultyId,
    mode: game.mode,
    route: game.routeChoice || (game.mode === 'extra' ? 'EX' : null),
    cleared: !!cleared,
    continued: (game.continuesUsed || 0) > 0,
    /** 关闭移动端相对移动限速并实际触屏拖动过：回放/排行展示「作弊」 */
    cheat: !!(game._mobileCheat || game.realInput?.mobileCheat),
    stageReached: chapterStageLabel(game.chapters[game.chapterIndex]),
    furthestChapterId: game.furthestChapterId || game.chapters[game.chapterIndex]?.id || null,
    duration: Math.round(game.stats?.time || 0),
    date: Date.now(),
  };
  const list = loadRanking()[difficultyId] || [];
  const { rank } = insertRankingEntry(list, entry);
  if (rank < 0) {
    game._rankingResult = { qualifies: false };
    return null;
  }
  game._rankingResult = { qualifies: true, difficultyId, entry, rank };
  return entry;
}
