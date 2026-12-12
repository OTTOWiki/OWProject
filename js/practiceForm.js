import { DIFFICULTIES, DIFFICULTY_ORDER } from './config.js';
import { loadPracticeBest, loadPracticePrefs, savePracticePrefs } from './storage.js';
import { practiceChapterGroups } from './stages/index.js';
import { wrapIndex } from './menuNav.js';

/** 练习偏好、动态章节与最佳记录共用当前选择。 */
export class PracticeForm {
  constructor(audio) {
    this.audio = audio;
    this._stages = practiceChapterGroups();
    this._stageKeys = this._stages.map((g) => String(g.chapters[0].stageKey));

    const diffBox = document.getElementById('practice-diffs');
    if (diffBox) {
      diffBox.innerHTML = '';
      for (const id of DIFFICULTY_ORDER) {
        const d = DIFFICULTIES[id];
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'ptab';
        tab.dataset.diff = id;
        tab.role = 'radio';
        tab.setAttribute('aria-checked', 'false');
        tab.style.setProperty('--dc', d.color);
        tab.textContent = `${d.rank} ${d.name}`;
        tab.addEventListener('click', () => this._selectPracticeDiff(id));
        diffBox.appendChild(tab);
      }
    }
    const stageBox = document.getElementById('practice-stages');
    if (stageBox) {
      stageBox.innerHTML = '';
      this._stages.forEach((g, i) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'ptab';
        chip.dataset.stage = this._stageKeys[i];
        chip.role = 'radio';
        chip.setAttribute('aria-checked', 'false');
        chip.textContent = g.label;
        chip.addEventListener('click', () => this._selectPracticeStage(this._stageKeys[i]));
        stageBox.appendChild(chip);
      });
    }
    this._restorePracticePrefs();
    this._rebuildPracticeChapters();
    const unstableCb = document.getElementById('practice-unstable');
    const unstableVal = document.getElementById('practice-unstable-val');
    const syncUnstableLabel = () => {
      if (unstableVal) unstableVal.textContent = unstableCb?.checked ? '开启' : '关闭';
    };
    unstableCb?.addEventListener('change', syncUnstableLabel);
    syncUnstableLabel();
    this._refreshPracticeChapter();
    this._refreshPracticeStage();
    this._refreshPracticeDiff();
  }

  startOptions() {
    const rawLives = document.getElementById('practice-lives').value.trim();
    // 空/非法回落 2；有效值下限 0、不封顶（number 输入的 value 为空串时不能当 0）
    const parsedLives = rawLives === '' ? NaN : Number(rawLives);
    const lives = Number.isFinite(parsedLives) ? Math.max(0, Math.floor(parsedLives)) : 2;
    const unstable = document.getElementById('practice-unstable').checked;
    return {
      startChapter: this.chapterId,
      mode: 'practice',
      lives,
      unstable,
      singleChapter: true,
    };
  }

  adjust(type, dir) {
    if (type === 'diffs') this._cyclePracticeDiff(dir);
    else if (type === 'stages') this._cyclePracticeStage(dir);
    else if (type === 'chapters') this._cyclePracticeChapter(dir);
    else return false;
    return true;
  }

  /** 恢复上次选择（难度/关卡/章节）；无存档或数据失效回落默认 */
  _restorePracticePrefs() {
    this.diffId = 'normal';
    this.stageKey = this._stageKeys[0] ?? null;
    this.chapterId = this._stages[0]?.chapters[0]?.id ?? 1;
    const prefs = loadPracticePrefs();
    if (!prefs) return;
    if (DIFFICULTY_ORDER.includes(prefs.diff)) this.diffId = prefs.diff;
    const stageIdx = this._stages.findIndex((g) => g.chapters.some((c) => c.id === prefs.chapter));
    if (stageIdx >= 0) {
      this.stageKey = this._stageKeys[stageIdx];
      this.chapterId = prefs.chapter;
    }
  }

  /** 只渲染当前关卡的章节列表（短列表，无需整表滚动） */
  _rebuildPracticeChapters() {
    const list = document.getElementById('practice-chapter-list');
    if (!list) return;
    list.innerHTML = '';
    const stage = this._stages.find(
      (g) => String(g.chapters[0].stageKey) === this.stageKey,
    ) || this._stages[0];
    for (const ch of stage?.chapters || []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pc-item';
      btn.dataset.id = ch.id;
      btn.role = 'option';
      btn.setAttribute('aria-selected', 'false');
      btn.innerHTML = `#${ch.id} ${ch.name}<span class="pc-best"></span>`;
      btn.addEventListener('click', () => this._selectPracticeChapter(ch.id));
      list.appendChild(btn);
    }
    this._refreshPracticeBests();
  }

  _chapterIds() {
    return [...document.querySelectorAll('#practice-chapter-list .pc-item')].map((b) => Number(b.dataset.id));
  }

  _selectPracticeStage(key) {
    this.stageKey = key;
    const stage = this._stages.find((g) => String(g.chapters[0].stageKey) === key);
    this.chapterId = stage?.chapters[0]?.id ?? this.chapterId;
    this._rebuildPracticeChapters();
    this._refreshPracticeChapter();
    this._refreshPracticeStage();
    this._savePracticePrefs();
    this.audio.sfx('ok');
  }

  _cyclePracticeStage(dir) {
    const keys = this._stageKeys;
    if (!keys.length) return;
    const i = keys.indexOf(this.stageKey);
    this._selectPracticeStage(keys[wrapIndex(i < 0 ? 0 : i + dir, keys.length)]);
  }

  _refreshPracticeStage() {
    document.querySelectorAll('#practice-stages .ptab').forEach((b) => {
      const isSelected = b.dataset.stage === this.stageKey;
      b.classList.toggle('selected', isSelected);
      b.setAttribute('aria-checked', String(isSelected));
    });
  }

  _selectPracticeChapter(id) {
    this.chapterId = Number(id);
    this._refreshPracticeChapter();
    this._savePracticePrefs();
    this.audio.sfx('ok');
  }

  _cyclePracticeChapter(dir) {
    const ids = this._chapterIds();
    if (!ids.length) return;
    const i = ids.indexOf(this.chapterId);
    this.chapterId = ids[wrapIndex(i < 0 ? 0 : i + dir, ids.length)];
    this._refreshPracticeChapter();
    this._savePracticePrefs();
    this.audio.sfx('ok');
  }

  _refreshPracticeChapter() {
    document.querySelectorAll('#practice-chapter-list .pc-item').forEach((b) => {
      const isSelected = Number(b.dataset.id) === this.chapterId;
      b.classList.toggle('selected', isSelected);
      b.setAttribute('aria-selected', String(isSelected));
    });
    document.querySelector(`#practice-chapter-list .pc-item[data-id="${this.chapterId}"]`)
      ?.scrollIntoView?.({ block: 'nearest' });
    this._refreshPracticeBests();
  }

  /** 刷新练习章节列表里的各章最佳（当前难度） */
  _refreshPracticeBests() {
    const bests = loadPracticeBest();
    document.querySelectorAll('#practice-chapter-list .pc-item').forEach((b) => {
      const rec = bests[Number(b.dataset.id)]?.[this.diffId];
      const span = b.querySelector('.pc-best');
      if (!span) return;
      span.textContent = rec ? `最佳 ${rec.score}${rec.perfect ? ' · NMNB' : ''}` : '';
    });
  }

  _selectPracticeDiff(id) {
    this.diffId = id;
    this._refreshPracticeDiff();
    this._refreshPracticeBests();
    this._savePracticePrefs();
    this.audio.sfx('ok');
  }

  _cyclePracticeDiff(dir) {
    const i = DIFFICULTY_ORDER.indexOf(this.diffId);
    const newId = DIFFICULTY_ORDER[wrapIndex(i < 0 ? 0 : i + dir, DIFFICULTY_ORDER.length)];
    this._selectPracticeDiff(newId);
  }

  _refreshPracticeDiff() {
    document.querySelectorAll('#practice-diffs .ptab').forEach((b) => {
      const isSelected = b.dataset.diff === this.diffId;
      b.classList.toggle('selected', isSelected);
      b.setAttribute('aria-checked', String(isSelected));
    });
  }

  _savePracticePrefs() {
    savePracticePrefs({ chapter: this.chapterId, diff: this.diffId });
  }

  items() {
    return [
      { type: 'diffs', el: document.getElementById('practice-diffs') },
      { type: 'stages', el: document.getElementById('practice-stages') },
      { type: 'chapters', el: document.getElementById('practice-chapter-list') },
      // max: null = 左右调值不封顶（练习可自定义任意残机）
      { type: 'number', el: document.getElementById('practice-lives'), min: 0, max: null },
      { type: 'checkbox', el: document.getElementById('practice-unstable') },
      { type: 'button', el: document.querySelector('#screen-practice [data-action="practice-start"]') },
      { type: 'button', el: document.querySelector('#screen-practice [data-action="back"]') },
    ].filter((it) => it.el).map((it) => {
      if (it.type !== 'button') {
        it.wrap = it.el.closest('.settings-row') || it.el.closest('label') || it.el;
      }
      return it;
    });
  }
}
