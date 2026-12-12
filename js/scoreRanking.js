/**
 * 成绩排行结算弹层：游戏结束且入榜时，先展示排行榜 + 本局名次（高亮）+ 可编辑机签，
 * 保存/取消后再进入常规 game over / all clear / 结局 结算。
 */
import { DIFFICULTIES } from './config.js';
import { loadRanking, insertRankingEntry, commitRankingEntry, ROUTE_LABEL } from './ranking.js';

let bound = false;
let done = null;

/** 绑定保存/取消按钮（一次） */
export function bindScoreRanking(game) {
  if (bound) return;
  bound = true;
  document.querySelector('[data-sr-action="save"]')?.addEventListener('click', () => save(game));
  document.querySelector('[data-sr-action="cancel"]')?.addEventListener('click', () => cancel(game));
}

/** 是否正在展示成绩排行弹层 */
export function isScoreRankingOpen() {
  const el = document.getElementById('score-ranking');
  return !!el && !el.classList.contains('hidden');
}

/** 打开成绩排行弹层；未入榜则直接 onDone */
export function openScoreRanking(game, onDone) {
  const res = game._rankingResult;
  if (!res || !res.qualifies) {
    onDone?.();
    return;
  }
  // 结局对话期间榜单可能已变，按当前榜单重新预览。
  const { list, rank } = insertRankingEntry(loadRanking()[res.difficultyId], res.entry);
  res.rank = rank;
  if (rank < 0) {
    res.qualifies = false;
    onDone?.();
    return;
  }
  done = onDone || null;
  game.paused = true;
  game.state = 'gameover';
  render(res, list);
  setStatus('');
  document.getElementById('score-ranking')?.classList.remove('hidden');
  game._srFocusIndex = 0;
  highlight(game);
}

/** 键盘导航：↑↓ 选择 · Z/Enter 确认 · Esc/X 取消。返回是否已处理。 */
export function handleScoreRankingKey(game) {
  const active = document.activeElement;
  if (active?.classList.contains('sr-name-input')) return false;
  // 真实焦点在保存/取消按钮上时交给浏览器原生激活，避免同一按键再按 _srFocusIndex
  // 二次消费（例如聚焦“取消”按 Space 却执行“保存”）。
  if (active?.closest?.('[data-sr-action]')) return false;
  const btns = [...document.querySelectorAll('[data-sr-action]')];
  if (!btns.length) return false;
  const i = game._srFocusIndex || 0;
  const input = game.input;

  if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
    game._srFocusIndex = (i + 1) % btns.length;
    highlight(game);
    return true;
  }
  if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
    game._srFocusIndex = (i - 1 + btns.length) % btns.length;
    highlight(game);
    return true;
  }
  if (input.justPressed('Enter') || input.justPressed('KeyZ') || input.justPressed('Space')) {
    btns[i]?.click();
    return true;
  }
  if (input.justPressed('Escape') || input.justPressed('KeyX')) {
    document.querySelector('[data-sr-action="cancel"]')?.click();
    return true;
  }
  return false;
}

function save(game) {
  const name = document.querySelector('#score-ranking .sr-name-input')?.value ?? '';
  if (!commitRankingEntry(game._rankingResult, name)) {
    // 写盘失败（配额满/隐私模式）：留在面板内提示并允许重试，不假装已保存
    setStatus(game._rankingResult?.rank < 0
      ? '排行榜已更新，本局成绩不再入榜。请选择取消。'
      : '保存失败：本地存储不可用。请检查浏览器存储权限或空间后重试。');
    return;
  }
  // 已处理：退出菜单时（gameOverlay menu 分支）只补交“暂存未落盘”的成绩，避免重复写入
  game._rankingResult = null;
  close(game);
}

/** 面板内错误提示（无全局 toast 依赖） */
function setStatus(text) {
  const el = document.getElementById('sr-status');
  if (el) el.textContent = text;
}

function cancel(game) {
  if (game._rankingResult) game._rankingResult.qualifies = false; // 跳过，不写盘
  close(game);
}

function close(game) {
  document.getElementById('score-ranking')?.classList.add('hidden');
  const cb = done;
  done = null;
  cb?.();
}

function render(res, list) {
  const diff = DIFFICULTIES[res.difficultyId];
  const diffEl = document.getElementById('sr-diff');
  if (diffEl) diffEl.textContent = `${diff.rank} ${diff.name}`;

  const listEl = document.getElementById('sr-list');
  if (listEl) {
    listEl.innerHTML = '';
    list.forEach((e, i) => listEl.appendChild(row(e, i, i === res.rank)));
  }
}

function row(e, i, isCurrent) {
  const r = document.createElement('div');
  r.className = 'sr-row' + (isCurrent ? ' is-current' : '');
  const rank = document.createElement('span');
  rank.className = 'sr-rank';
  rank.textContent = String(i + 1);

  let name;
  if (isCurrent) {
    // 本局机签直接在排行榜行内可编辑
    name = document.createElement('input');
    name.type = 'text';
    name.className = 'sr-name sr-name-input';
    name.maxLength = 3;
    name.autocomplete = 'off';
    name.value = e.name;
  } else {
    name = document.createElement('span');
    name.className = 'sr-name';
    name.textContent = e.name;
  }

  const player = document.createElement('span');
  player.className = 'sr-player';
  player.textContent = e.playerName || '';
  const route = document.createElement('span');
  route.className = 'sr-route';
  route.textContent = ROUTE_LABEL[e.route] || (e.cleared ? '通关' : '—');
  if (e.cheat) {
    const badge = document.createElement('span');
    badge.className = 'rk-badge cheat';
    badge.textContent = '作弊';
    badge.title = '本局关闭了移动端相对移动限速并使用触屏移动';
    route.appendChild(badge);
  }
  const score = document.createElement('span');
  score.className = 'sr-score';
  score.textContent = String(e.score ?? 0);
  r.append(rank, name, player, route, score);
  return r;
}

function highlight(game) {
  const btns = [...document.querySelectorAll('[data-sr-action]')];
  btns.forEach((b, i) => b.classList.toggle('selected', i === (game._srFocusIndex || 0)));
}
