/**
 * 本地排行榜：纯函数 + localStorage 持久化。
 * 结构：{ [difficultyId]: [entry...] }，每榜按 score 降序、最多 RANKING_LIMIT 条。
 * 与录像完全独立（排行榜不引用 replayId）。
 */
import { DIFFICULTIES, STORAGE_KEYS, RANKING_LIMIT } from './config.js';
import { parseStored, writeStored, removeStored, readStoredString } from './storage.js';

const MAX_NAME_CHARS = 3;

/** 路线 → 显示标签（排行榜 / 成绩排行共用） */
export const ROUTE_LABEL = { A: 'A线', B: 'B线', EX: 'EX' };

function clean(s) {
  return Array.from(String(s ?? ''))
    .filter((c) => c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) !== 0x7f)
    .join('')
    .trim();
}

/** 昵称归一化：去控制字符、截断 3 字；空则回落 fallback，再空回落 'PLAYER'。 */
export function normalizeName(name, fallback = '') {
  const n = clean(name);
  if (n) return Array.from(n).slice(0, MAX_NAME_CHARS).join('');
  const f = clean(fallback);
  if (f) return Array.from(f).slice(0, MAX_NAME_CHARS).join('');
  return 'PLAYER';
}

/** 分数和时间用于排序；缺时间的旧记录按 0 处理。展示字段损坏不影响其他成绩。 */
function normalizeRow(row) {
  if (!Number.isFinite(row?.score) || row.score < 0) return null;
  const date = row.date ?? 0;
  if (!Number.isSafeInteger(date) || date < 0 || date > 8.64e15) return null;
  const playerName = typeof row.playerName === 'string' ? row.playerName : '';
  const name = typeof row.name === 'string' ? row.name : '';
  return {
    ...row,
    date,
    playerName,
    name: name === 'PLAYER' ? name : normalizeName(name, playerName),
    route: typeof row.route === 'string' && Object.hasOwn(ROUTE_LABEL, row.route) ? row.route : null,
    duration: Number.isFinite(row.duration) && row.duration >= 0 ? row.duration : null,
    cleared: row.cleared === true,
    continued: row.continued === true,
    cheat: row.cheat === true,
  };
}

/**
 * 读榜、结算预览、落盘共用。只排序新数组，同分同时间靠稳定排序保留旧行次序。
 * 以新行的对象身份定位；不入榜（或仅读榜）时 rank 为 -1。
 */
export function insertRankingEntry(rows, entry) {
  const list = [];
  if (Array.isArray(rows)) {
    for (const row of rows) {
      const valid = normalizeRow(row);
      if (valid) list.push(valid);
    }
  }
  const candidate = normalizeRow(entry);
  if (candidate) list.push(candidate);
  list.sort((a, b) => b.score - a.score || a.date - b.date);
  if (list.length > RANKING_LIMIT) list.length = RANKING_LIMIT;
  return { list, rank: candidate ? list.indexOf(candidate) : -1 };
}

export function loadRanking() {
  const parsed = parseStored(STORAGE_KEYS.ranking);
  const ranking = {};
  for (const id of Object.keys(DIFFICULTIES)) {
    if (Array.isArray(parsed?.[id])) ranking[id] = insertRankingEntry(parsed[id]).list;
  }
  return ranking;
}

/** 上次使用的 3 字昵称（默认回落自机名前 3 字） */
export function loadName(fallbackName) {
  return normalizeName(readStoredString(STORAGE_KEYS.rankingName), fallbackName);
}

/** 保存昵称；空则清除（下次回落自机名） */
export function saveName(name) {
  const n = clean(name);
  if (n) return writeStored(STORAGE_KEYS.rankingName, normalizeName(n));
  return removeStored(STORAGE_KEYS.rankingName);
}

/**
 * 结算界面「保存」入榜：填入昵称并写盘。
 * @param {{qualifies:boolean, difficultyId:string, entry:object}} result 即 game._rankingResult
 * @param {string} name 玩家输入的昵称
 * @returns {boolean} 排行榜是否成功写盘；失败时调用方不得关闭成绩排行面板
 */
export function commitRankingEntry(result, name) {
  if (!result || !result.qualifies || !result.entry) return false;
  const entry = { ...result.entry, name: normalizeName(name ?? result.entry.name, result.entry.playerName) };
  const ranking = loadRanking();
  const { list, rank } = insertRankingEntry(ranking[result.difficultyId], entry);
  result.entry = entry;
  result.rank = rank;
  if (rank < 0) return false;
  ranking[result.difficultyId] = list;
  if (!writeStored(STORAGE_KEYS.ranking, JSON.stringify(ranking))) return false;
  saveName(entry.name);
  return true;
}
