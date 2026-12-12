/**
 * 录像存储：IndexedDB 存帧数据（体积大），localStorage 存轻量索引（列表屏用）。
 * 排行榜与录像完全独立，互不引用。
 */
import { STORAGE_KEYS } from './config.js';
import { parseStored, writeStored } from './storage.js';
import { validReplayLetters } from './replay.js';

const DB_NAME = 'owproject-replays';
const STORE = 'replays';
const INDEX_SCALAR_FIELDS = ['mode', 'playerId', 'difficultyId', 'score', 'date'];

function openDb() {
  return new Promise((resolve, reject) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'replayId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let req;
      const fail = () => reject(tx.error || req?.error || new Error('replay transaction failed'));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = fail;
      tx.onerror = fail;
      req = fn(tx.objectStore(STORE));
      req.onerror = fail;
    });
  } finally {
    db.close();
  }
}

export function loadReplayIndex() {
  const parsed = parseStored(STORAGE_KEYS.replayIndex);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((entry) => entry && typeof entry === 'object'
    && !Array.isArray(entry) && typeof entry.replayId === 'string' && entry.replayId.length > 0
    && INDEX_SCALAR_FIELDS.every(key => entry[key] === null || typeof entry[key] !== 'object')
    && (entry.letters === undefined || validReplayLetters(entry.letters)));
}

function saveReplayIndex(list) {
  return writeStored(STORAGE_KEYS.replayIndex, JSON.stringify(list));
}

function putFrame(replay) {
  return withStore('readwrite', (store) => store.put(replay));
}

function deleteFrame(replayId) {
  return withStore('readwrite', (store) => store.delete(replayId));
}

/** 保存录像（帧数据入 IndexedDB + 索引入 localStorage）。返回索引 meta。 */
export async function saveReplay(replay) {
  // 在首次等待前固定本次保存的元数据；帧数组由录像构造阶段独立封装。
  replay = { ...replay };
  if (replay.endState) {
    const endState = { ...replay.endState };
    if (endState.stats) endState.stats = { ...endState.stats };
    if (Array.isArray(endState.letters)) endState.letters = endState.letters.map(entry => ({ ...entry }));
    replay.endState = endState;
  }
  await putFrame(replay);

  const meta = {
    replayId: replay.replayId,
    date: replay.date,
    playerId: replay.playerId,
    difficultyId: replay.difficultyId,
    mode: replay.mode,
    route: replay.route,
    cleared: !!(replay.endState && replay.endState.cleared),
    score: (replay.endState && replay.endState.score) || 0,
    stageReached: (replay.endState && replay.endState.stageReached) || '',
    letters: Array.isArray(replay.endState && replay.endState.letters)
      ? replay.endState.letters
      : [],
    partial: !!replay.partial,
    /** 关闭移动端相对移动限速并实际触屏拖动过的对局 */
    cheat: !!replay.cheat,
  };
  const list = loadReplayIndex().filter((it) => it.replayId !== meta.replayId);
  list.push(meta);
  list.sort((a, b) => b.date - a.date);

  if (!saveReplayIndex(list)) {
    // 索引写失败：回滚已写入的帧，避免 IndexedDB 孤儿记录
    await deleteFrame(replay.replayId);
    throw new Error('replay index write failed');
  }

  return meta;
}

export async function loadReplay(replayId) {
  return (await withStore('readonly', (store) => store.get(replayId))) || null;
}

export async function deleteReplay(replayId) {
  const original = await loadReplay(replayId);
  await deleteFrame(replayId);
  if (!saveReplayIndex(loadReplayIndex().filter((it) => it.replayId !== replayId))) {
    // 索引写失败：把已删的帧记录放回，与 saveReplay 的反向回滚对称，避免半应用
    if (original) await putFrame(original);
    throw new Error('replay index write failed');
  }
}
