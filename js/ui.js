import {
  MANUAL_CHAPTERS, displayKey, DEFAULT_KEYS, DEFAULT_SETTINGS,
  DIFFICULTIES, DIFFICULTY_ORDER, MENU_REPEAT,
} from './config.js';
import { createRepeatScheduler } from './menuRepeat.js';
import {
  loadKeys, saveKeys, loadSettings, saveSettings,
  loadNomissProgress,
} from './storage.js';
import { RESERVED_BIND_CODES } from './input.js';
import { stageSelectEntries } from './stages/index.js';
import { stageSelectStartMode, isExtraRestrictedMode, extraDifficultyIds } from './startMode.js';
import {
  handleListScreen,
  handleStageGridKey,
  handleFormScreen,
  handleManualKey,
  adjustFocusItem,
  activateFocusItem,
  clampIndex,
  itemIndex, focusItem, nativeActivation, screenMotion,
  highlightButtons,
  isConfirm,
  isBack,
  isNavNext,
  isNavPrev,
  isNavLeft,
  isNavRight,
} from './menuNav.js';
import { HistoryScreen } from './historyScreen.js';
import { SettingsForm } from './settingsForm.js';
import { RankingScreen } from './rankingScreen.js';
import { ReplayScreen } from './replayScreen.js';
import { PracticeForm } from './practiceForm.js';
import { SceneCurtain } from './sceneCurtain.js';
import { SelectionMotion } from './selectionMotion.js';

function isCoarsePointer() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
}

/**
 * 键位重绑校验：占用菜单/移动保留键 → 'reserved'，与其它动作重复 → 'conflict'。
 * @param {object} keys 当前键位（shot/bomb/item）
 * @param {'shot'|'bomb'|'item'} binding 正在重绑的动作
 * @param {string} code 候选 KeyboardEvent.code
 * @returns {'reserved'|'conflict'|null} null = 可绑定
 */
export function keyBindError(keys, binding, code) {
  if (RESERVED_BIND_CODES.has(code)) return 'reserved';
  for (const action of ['shot', 'bomb', 'item']) {
    if (action !== binding && keys[action] === code) return 'conflict';
  }
  return null;
}

const UI_ACTION_HANDLERS = {
  start(ui) {
    ui.pendingStart = { startChapter: 1, mode: 'story' };
    ui.modeIndex = 0;
    ui.modeBandAngle = 0;
    ui.playerIndex = 0;
    ui.show('mode');
  },
  'extra-start'(ui) {
    ui.pendingStart = { startChapter: ui._extraStartChapter(), mode: 'extra' };
    ui.show('difficulty');
  },
  'stage-select'(ui) {
    ui.show('stage');
  },
  manual(ui) {
    ui.show('manual');
  },
  history(ui) {
    ui.show('history');
  },
  'history-refresh'(ui) {
    ui.history.load(true);
  },
  ranking(ui) {
    ui.show('ranking');
  },
  replay(ui) {
    ui.show('replay');
  },
  'replay-import'(ui) {
    ui.replay._importReplays();
  },
  settings(ui) {
    ui.settingsReturn = null;
    ui.show('settings');
  },
  'key-config'(ui) {
    UI_ACTION_HANDLERS.settings(ui);
  },
  practice(ui) {
    ui.show('practice');
  },
  'practice-start'(ui) {
    ui.pendingStart = ui.practice.startOptions();
    ui.pendingDifficulty = ui.practice.diffId;
    ui.playerIndex = 0;
    ui.show('player');
  },
  'settings-reset'(ui) {
    const next = saveSettings({ ...DEFAULT_SETTINGS });
    ui.settingsForm.refresh();
    ui.onSettingsChange?.(next);
    // 对局暂停中同样不允许改键（见 _initKeys）：只恢复通用设置，键位回主菜单再恢复
    if (ui.settingsReturn) {
      ui._settingsHint('对局进行中不可改键，请回到主菜单设置');
      return;
    }
    saveKeys({ ...DEFAULT_KEYS });
    ui.refreshKeyLabels();
  },
  exit(ui) {
    // 浏览器不能可靠地关闭当前标签页，用可兑现的退出提示页。
    ui.show('exit');
  },
  back(ui) {
    if (ui.settingsReturn) {
      const cb = ui.settingsReturn;
      ui.settingsReturn = null;
      cb();
    } else {
      ui.show('menu');
    }
  },
  'back-mode'(ui) {
    ui.show('menu');
  },
  'back-difficulty'(ui) {
    ui.show(ui._difficultyBackTarget);
  },
  'back-diff'(ui) {
    ui.show(ui.pendingStart.mode === 'practice' ? 'practice' : 'difficulty');
  },
};

export class UI {
  constructor({ onStartGame, onSettingsChange, audio, onPlayReplay, onFatal }) {
    this.onStartGame = onStartGame;
    this.onSettingsChange = onSettingsChange || null;
    this.audio = audio;
    this.menuIndex = 0;
    this.menuEntering = false;
    this._menuAnimations = [];
    this._menuAnimationGeneration = 0;
    this.activeScreen = null;
    this._menuHeldConfirm = null;
    this._menuSkipPointer = null;
    /** 菜单按住重复（与 OS 连发解耦） */
    this._menuRepeat = createRepeatScheduler(MENU_REPEAT);
    this._menuMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this._menuMotionQuery.addEventListener('change', () => {
      if (this._menuMotionQuery.matches) this._finishMenuEntrance();
    });
    this.pendingStart = null;
    this.pendingDifficulty = 'normal';
    this.binding = null;
    this.modeIndex = 0;
    this.modeBandAngle = 0;
    this.diffIndex = 1;
    this.playerIndex = 0;
    this.stageIndex = 0;
    this.manualIndex = 1;
    this.practiceIndex = 0;
    this.settingsIndex = 0;
    this._difficultyBackTarget = 'menu';
    this.curtain = new SceneCurtain(onFatal);
    this.settingsReturn = null;
    this.settingsForm = new SettingsForm({
      onChange: (s) => this.onSettingsChange?.(s),
    });

    this.screens = {
      menu: document.getElementById('screen-menu'),
      mode: document.getElementById('screen-mode-select'),
      difficulty: document.getElementById('screen-difficulty'),
      player: document.getElementById('screen-player-select'),
      stage: document.getElementById('screen-stage-select'),
      practice: document.getElementById('screen-practice'),
      settings: document.getElementById('screen-settings'),
      manual: document.getElementById('screen-manual'),
      history: document.getElementById('screen-history'),
      ranking: document.getElementById('screen-ranking'),
      replay: document.getElementById('screen-replay'),
      exit: document.getElementById('screen-exit'),
      game: document.getElementById('screen-game'),
    };
    // BootFlow 在所有初始化完成后通过 showMenu() 解除 inert 并开始首次入场。
    if (this.screens.menu) this.screens.menu.inert = true;

    this.history = new HistoryScreen({
      audio,
      isActive: () => this.activeScreen === 'history',
      onBack: () => this._action('back'),
    });

    this.ranking = new RankingScreen({
      audio,
      isActive: () => this.activeScreen === 'ranking',
      onBack: () => this._action('back'),
    });

    this.replay = new ReplayScreen({
      audio,
      isActive: () => this.activeScreen === 'replay',
      onBack: () => this._action('back'),
      onPlay: onPlayReplay,
    });

    this.motion = new SelectionMotion(this.screens, (name) => this._prepareSelection(name), (name) => this._activate(name));

    this._initManual();
    this._initStageGrid();
    this.practice = new PracticeForm(audio);
    this._initMode();
    this._initKeys();
    this.settingsForm.init();
    this._navHandlers = this._buildNavHandlers();
    this._bindClicks();
    this._bindKeyboardNav();
    this.refreshKeyLabels();
    this._playerTextObserver = new ResizeObserver(() => this._fitPlayerBand());
    this.screens.player.querySelectorAll('.player-card p').forEach((el) => this._playerTextObserver.observe(el));
  }

  _sfx(name) {
    this.audio.sfx(name);
  }

  /** 焦点和按键使用同一项表。键盘移动时对齐真实焦点；Tab/指针只更新下标。 */
  _buildNavHandlers() {
    const bind = (screen, key, getItems, highlight, handle, back = 'back') => {
      const root = this.screens[screen];
      const select = (index, dir) => {
        if (screen === 'mode' && this[key] !== index) {
          this.modeBandAngle += (dir || Math.sign(index - this[key])) * 180;
        }
        this[key] = index;
      };
      root.addEventListener('focusin', ({ target }) => {
        const items = getItems();
        const index = itemIndex(items, target);
        if (index < 0 || index === this[key]) return;
        select(index);
        highlight(items);
      });
      return (e) => {
        const items = getItems();
        handle(e, {
          items,
          getItems: () => items,
          index: this[key],
          setIndex: (i) => select(i, isNavRight(e) || isNavNext(e) ? 1 : -1),
          highlight: () => {
            highlight(items);
            if (!root.inert) focusItem(items[this[key]]);
          },
          onBack: () => this._action(back),
          sfx: (n) => this._sfx(n),
        });
      };
    };
    const form = (mode, key, getItems) => bind(mode, key, getItems,
      (items) => this._highlightForm(items, this[key]), (e, nav) => handleFormScreen(e, {
        ...nav, mode,
        adjustItem: (item, dir, mods) => {
          if (mode === 'practice' && this.practice.adjust(item.type, dir)) return;
          adjustFocusItem(item, dir, mods, {
            sfx: nav.sfx,
            adjustFps: (d, m) => this.settingsForm.adjustFps(d, m),
            adjustChoice: (it, d) => this.settingsForm.adjustChoice(it, d),
          });
        },
        activateItem: (item) => activateFocusItem(item, {
          sfx: nav.sfx,
          toggleFps: () => { this.settingsForm.toggleFpsUnlimited(); this._sfx('ok'); },
          cycleChoice: (it) => { this.settingsForm.cycleChoice(it); focusItem(it); },
        }),
      }));
    this.screens.history.addEventListener('focusin', ({ target }) => {
      const h = this.history;
      const row = h._listButtons().indexOf(target);
      const action = h._actionButtons().indexOf(target);
      if (row >= 0) { h.index = row; h.focus = 'list'; }
      else if (action >= 0) { h.actionIndex = action; h.focus = 'actions'; }
      else return;
      h.highlight();
    });
    return {
      menu: (e) => handleListScreen(e, {
        getItems: () => [...document.querySelectorAll('#main-menu-nav .menu-btn')],
        index: this.menuIndex,
        setIndex: (i) => { this.menuIndex = i; },
        highlight: (list) => this._highlightMenu(list),
        onBack: () => this._action('exit'),
        sfx: (n) => this._sfx(n),
      }),
      exit: (e) => {
        if (isBack(e) || isConfirm(e)) {
          e.preventDefault();
          this._action('back');
        }
      },
      mode: bind('mode', 'modeIndex', () => this._modeItems(), () => this._highlightMode(), handleListScreen, 'back-mode'),
      difficulty: bind('difficulty', 'diffIndex', () => this._diffItems(), () => this._highlightDiff(), handleListScreen, 'back-difficulty'),
      player: bind('player', 'playerIndex', () => this._playerItems(), () => this._highlightPlayer(), handleListScreen, 'back-diff'),
      stage: bind('stage', 'stageIndex', () => this._stageItems(), () => this._highlightStage(),
        (e, nav) => handleStageGridKey(e, {
          ...nav, onConfirm: () => nav.items[nav.index].el.click(), gridEl: document.getElementById('stage-grid'),
        })),
      practice: form('practice', 'practiceIndex', () => this.practice.items()),
      settings: form('settings', 'settingsIndex', () => this.settingsForm.items),
      manual: bind('manual', 'manualIndex', () => this._manualItems(), () => this._highlightManual(), handleManualKey),
      history: (e) => {
        const h = this.history;
        if (h.handleKey(e) && (isNavNext(e) || isNavPrev(e) || isNavLeft(e) || isNavRight(e))) {
          const button = h.focus === 'list' ? h._listButtons()[h.index] : h._actionButtons()[h.actionIndex];
          button?.focus({ preventScroll: true });
        }
      },
      ranking: (e) => {
        const focused = document.activeElement;
        const tabs = focused.closest('#ranking-diffs');
        if (tabs && (isNavLeft(e) || isNavRight(e))) {
          // Tab 只移焦点，不重绘列表；方向键从聚焦的标签开始切换。
          this.ranking.diffIndex = [...tabs.children].indexOf(focused);
          this.ranking.handleKey(e);
          tabs.children[this.ranking.diffIndex]?.focus({ preventScroll: true });
        } else this.ranking.handleKey(e);
      },
      replay: (e) => this.replay.handleKey(e),
    };
  }

  _initManual() {
    const el = document.getElementById('manual-body');
    el.innerHTML = MANUAL_CHAPTERS.map((ch) => {
      const body = ch.body
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>');
      return `<section class="manual-chapter"><h3>${ch.title}</h3><p>${body}</p></section>`;
    }).join('');
  }

  _modeItems() {
    return [...document.querySelectorAll('#mode-list .mode-btn')].map((el) => ({ type: 'mode', el }));
  }

  _initMode() {
    const list = document.getElementById('mode-list');
    if (!list) return;
    [...list.querySelectorAll('.mode-btn')].forEach((btn, index) => {
      btn.addEventListener('click', () => {
        if (this.curtain.busy || this.motion.playerFlash) return;
        const wasSelected = index === this.modeIndex;
        const dir = wasSelected ? 0 : index > this.modeIndex ? 1 : -1;
        this.modeIndex = index;
        this.modeBandAngle += dir * 180;
        this._highlightMode();
        if (isCoarsePointer() && !wasSelected) {
          btn.focus({ preventScroll: true });
          this._sfx('select');
          return;
        }
        this._sfx('ok');
        this._selectMode(btn.dataset.mode);
      });
    });
    this._highlightMode();
  }

  _selectMode(mode) {
    this.pendingStart = mode === 'nomiss'
      ? { startChapter: loadNomissProgress() ?? 1, mode: 'nomiss' }
      : { startChapter: 1, mode: 'story' };
    this.show('difficulty');
  }

  _highlightMode() {
    const items = this._modeItems();
    if (!items.length) return;
    this.modeIndex = clampIndex(this.modeIndex, items.length);
    this.screens.mode.style.setProperty('--mode-band-angle', `${this.modeBandAngle}deg`);
    items.forEach((it, i) => {
      const offset = i - this.modeIndex;
      it.el.classList.toggle('selected', offset === 0);
      it.el.style.setProperty('--mode-y', `${offset * Math.max(180, window.innerHeight * .3)}px`);
      it.el.style.setProperty('--mode-opacity', offset === 0 ? '1' : Math.abs(offset) === 1 ? '.32' : '.1');
    });
  }

  _isExtraStart() {
    return isExtraRestrictedMode(this.pendingStart?.mode);
  }

  _extraStartChapter() {
    const ex = stageSelectEntries().find((e) => e.id === 'EX');
    return ex?.startChapter ?? 1;
  }

  _availableDifficulties() {
    if (this._isExtraStart()) return extraDifficultyIds();
    return DIFFICULTY_ORDER;
  }

  _rebuildDifficulty() {
    const list = document.getElementById('diff-list');
    list.innerHTML = '';
    this._difficultySizeObserver?.disconnect();
    this._difficultySizeObserver ??= new ResizeObserver(() => this._fitExtraBand());
    const avail = this._availableDifficulties();
    if (this._isExtraStart()) {
      this.pendingDifficulty = 'extra';
    }
    avail.forEach((id, i) => {
      const d = DIFFICULTIES[id];
      const btn = document.createElement('button');
      btn.className = 'diff-btn';
      btn.dataset.diff = id;
      btn.style.setProperty('--diff-color', d.color);
      btn.innerHTML = `
        <div class="diff-rank" style="color:${d.color}">${d.rank}</div>
        <div class="diff-name">${d.name}</div>
        <div class="diff-desc">${d.desc}</div>
      `;
      btn.addEventListener('click', () => {
        if (this.curtain.busy || this.motion.playerFlash) return;
        const wasSelected = this.diffIndex === i;
        this.pendingDifficulty = id;
        this.diffIndex = i;
        this._highlightDiff();
        if (isCoarsePointer() && !wasSelected) {
          btn.focus({ preventScroll: true });
          this._sfx('select');
          return;
        }
        this._sfx('ok');
        this.show('player');
      });
      list.appendChild(btn);
      if (id === 'extra') this._difficultySizeObserver.observe(btn);
    });
    const di = avail.indexOf(this.pendingDifficulty);
    if (di >= 0) this.diffIndex = di;
    this._highlightDiff();
  }

  _fitExtraBand() {
    const screen = this.screens.difficulty;
    const text = screen.querySelector('.diff-btn[data-diff="extra"]');
    const height = text?.getBoundingClientRect().height;
    if (height > 0) screen.style.setProperty('--extra-band-height', `${Math.ceil(height) + 24}px`);
  }

  _diffItems() {
    return [...document.querySelectorAll('#diff-list .diff-btn')].map((el) => ({ type: 'diff', el }));
  }

  _highlightDiff() {
    const items = this._diffItems();
    if (!items.length) return;
    this.diffIndex = clampIndex(this.diffIndex, items.length);
    document.getElementById('screen-difficulty').style.setProperty('--band-angle', `${items.length > 1 ? -12 + 24 * this.diffIndex / (items.length - 1) : 0}deg`);
    const mobile = window.matchMedia('(max-width: 560px)').matches;
    const spacing = Math.max(mobile ? 180 : 240, window.innerHeight * (mobile ? .30 : .32));
    items.forEach((it, i) => {
      const offset = i - this.diffIndex;
      it.el.classList.toggle('selected', offset === 0);
      it.el.style.setProperty('--rank-x', `${offset * 24}vw`);
      it.el.style.setProperty('--rank-y', `${offset * spacing}px`);
      it.el.style.setProperty('--rank-opacity', offset === 0 ? 1 : Math.abs(offset) === 1 ? .32 : .1);
    });
  }

  _playerItems() {
    return [...document.querySelectorAll('#screen-player-select .player-card')].map((el) => ({ type: 'card', el }));
  }

  _stageItems() {
    const stages = [...document.querySelectorAll('#stage-grid .stage-btn')];
    const back = document.querySelector('#screen-stage-select [data-action="back"]');
    const items = stages.map((el) => ({ type: 'stage', el }));
    if (back) items.push({ type: 'button', el: back });
    return items;
  }

  _manualItems() {
    const body = document.getElementById('manual-body');
    const back = document.querySelector('#screen-manual [data-action="back"]');
    const items = [];
    if (body) items.push({ type: 'scroll', el: body });
    if (back) items.push({ type: 'button', el: back });
    return items;
  }

  _highlightManual() {
    const items = this._manualItems();
    if (!items.length) return;
    this.manualIndex = clampIndex(this.manualIndex, items.length);
    items.forEach((it, i) => {
      const on = i === this.manualIndex;
      if (it.type === 'button') it.el.classList.toggle('selected', on);
      else it.el.classList.toggle('kb-focus', on);
    });
  }

  _initStageGrid() {
    const grid = document.getElementById('stage-grid');
    grid.innerHTML = '';
    for (const [i, s] of stageSelectEntries().entries()) {
      const btn = document.createElement('button');
      btn.className = 'stage-btn';
      btn.dataset.stage = s.id;
      btn.dataset.start = s.startChapter;
      btn.innerHTML = `<strong>${s.label}</strong><small>${s.desc}</small>`;
      btn.addEventListener('click', () => {
        this._sfx('ok');
        this.stageIndex = i;
        this._highlightStage();
        this.pendingStart = {
          startChapter: s.startChapter,
          mode: stageSelectStartMode(s.id),
        };
        this.show('difficulty');
      });
      grid.appendChild(btn);
    }
  }

  _settingsHint(text) {
    const el = document.querySelector('#screen-settings .settings-note');
    if (!el) return;
    if (this._settingsNoteDefault == null) this._settingsNoteDefault = el.textContent;
    window.clearTimeout(this._settingsHintTimer);
    el.textContent = text;
    this._settingsHintTimer = window.setTimeout(() => {
      el.textContent = this._settingsNoteDefault;
      this._settingsHintTimer = 0;
    }, 2600);
  }

  _initKeys() {
    document.querySelectorAll('.key-row').forEach((row) => {
      row.addEventListener('click', () => {
        if (this.activeScreen !== 'settings') return;
        // 对局暂停中打开设置：本局键位已参与录像帧编码，中途改键会让录像头的键位表
        // 与已录帧不一致（回放错位），因此限制为回到主菜单后再改。
        if (this.settingsReturn) {
          this._settingsHint('对局进行中不可改键，请回到主菜单设置');
          return;
        }
        this.binding = row.dataset.bind;
        document.querySelectorAll('.key-row').forEach((r) => r.classList.remove('listening'));
        row.classList.add('listening');
      });
    });
    window.addEventListener('keydown', (e) => {
      if (!this.binding || this.activeScreen !== 'settings' || document.getElementById('app').inert) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') {
        document.querySelectorAll('.key-row').forEach((r) => r.classList.remove('listening'));
        this.binding = null;
        this._sfx('cancel');
        return;
      }
      const error = keyBindError(loadKeys(), this.binding, e.code);
      if (error) {
        this._settingsHint(error === 'reserved'
          ? '该键为菜单/移动保留键，请换一个'
          : '该键已被其他动作占用，请换一个');
        return; // 保持监听，等一个可用键
      }
      const keys = loadKeys();
      keys[this.binding] = e.code;
      saveKeys(keys);
      this.refreshKeyLabels();
      document.querySelectorAll('.key-row').forEach((r) => r.classList.remove('listening'));
      this.binding = null;
      // 同步运行时输入（main 的 onSettingsChange 会 input.reloadKeys()）
      this.onSettingsChange?.(loadSettings());
      this._sfx('ok');
    }, true);
  }

  refreshKeyLabels() {
    const keys = loadKeys();
    document.getElementById('key-shot').textContent = displayKey(keys.shot);
    document.getElementById('key-bomb').textContent = displayKey(keys.bomb);
    document.getElementById('key-item').textContent = displayKey(keys.item);
  }

  openSettingsFromPause(onBack) {
    this.settingsReturn = typeof onBack === 'function' ? onBack : null;
    this.show('settings');
  }

  _bindClicks() {
    document.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => this._action(btn.dataset.action));
    });
    // 先按点击前的选中态判断两段式触屏，避免 mousedown 提前 focus 导致一次误确认。
    for (const screen of [this.screens.mode, this.screens.difficulty, this.screens.player]) {
      screen.addEventListener('mousedown', (e) => {
        if (e.target.closest('.mode-btn, .diff-btn, .player-card')) e.preventDefault();
      });
    }
    document.querySelectorAll('.player-card').forEach((card) => {
      card.addEventListener('click', () => {
        if (this.curtain.busy || this.motion.playerFlash) return;
        if (!card.classList.contains('current-player')) {
          card.focus({ preventScroll: true });
          this._sfx('select');
          return;
        }
        this.motion.settle(this.motion.interrupt(), this.screens.player, true);
        const start = () => this._startGameForPlayer(card);
        if (this._menuMotionQuery.matches) start();
        else void this.motion.confirmPlayer(card, start);
      });
    });
  }

  _startGameForPlayer(card) {
    this._sfx('ok');
    this.show('game', (presentation) => this.onStartGame({
      ...this.pendingStart,
      playerId: card.dataset.player,
      difficulty: this.pendingDifficulty,
    }, presentation));
  }

  _action(action) {
    if (this.curtain.busy) return;
    // 返回类只播 cancel；确认/进入类播 ok（避免 back 叠两声）
    const isCancel = action.startsWith('back');
    this._sfx(isCancel ? 'cancel' : 'ok');
    const handler = UI_ACTION_HANDLERS[action];
    if (handler) handler(this);
  }

  _highlightForm(items, index) {
    items.forEach(({ wrap, el }, i) => (wrap || el).classList.toggle('selected', i === index));
    const current = items[index];
    (current.wrap || current.el).scrollIntoView({ block: 'nearest' });
  }

  _bindKeyboardNav() {
    const menu = this.screens.menu;
    const items = [...document.querySelectorAll('#main-menu-nav .menu-btn')];
    const select = (button, focus = false) => {
      const index = items.indexOf(button);
      if (index < 0 || menu.inert) return;
      this.menuIndex = index;
      this._highlightMenu(items, focus);
    };
    items.forEach((button) => {
      button.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse' && !this.menuEntering) select(button, true);
      });
      button.addEventListener('focus', () => select(button));
    });
    menu.addEventListener('pointerdown', (e) => {
      this._menuSkipPointer = null;
      if (e.button !== 0 || !this.menuEntering) return;
      this._menuSkipPointer = e.pointerId;
      this._finishMenuEntrance();
      e.preventDefault();
      e.stopPropagation();
    }, true);
    menu.addEventListener('pointercancel', () => { this._menuSkipPointer = null; });
    menu.addEventListener('click', (e) => {
      if ((this._menuSkipPointer !== null && e.detail > 0) || this.menuEntering) {
        this._menuSkipPointer = null;
        this._finishMenuEntrance();
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      const button = e.target.closest('.menu-btn');
      if (button) select(button);
    }, true);
    // 竖屏和致命错误都会锁住整个应用；即使在两次重复之间解除，也不续用旧按键。
    new MutationObserver(() => this._menuRepeat.stop()).observe(document.getElementById('app'), {
      attributeFilter: ['inert'],
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === this._menuHeldConfirm) this._menuHeldConfirm = null;
      if (this._menuRepeat.code === e.code) this._menuRepeat.stop();
    }, true);
    window.addEventListener('blur', () => {
      this._menuHeldConfirm = null;
      this._menuSkipPointer = null;
      this._menuRepeat.stop();
    });
    window.addEventListener('keydown', (e) => {
      // 致命错误面板在 #app 外；横竖屏门禁不能吞掉原生重载操作。
      if (e.target?.id === 'fatal-reload') return;
      if (document.getElementById('app')?.inert) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (this.curtain.busy) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (this.motion.busy) {
        this.motion.handleKey(e, (name, key) => this._navHandlers[name](key), () => this._action('back-diff'));
        return;
      }
      const name = this.activeScreen;
      if (!name || name === 'game') return;
      if (name === 'menu' && menu.inert) return;

      // 任何新按键都重置重复；OS 连发不再直接驱动菜单。
      // 导航改由定时器产生；确认/返回/删除保持边沿触发。
      const navKey = isNavNext(e) || isNavPrev(e) || isNavLeft(e) || isNavRight(e);
      const horizontal = isNavLeft(e) || isNavRight(e);
      if (!e.repeat) this._menuRepeat.stop();
      if (e.repeat) {
        if (navKey || isConfirm(e) || isBack(e) || e.code === 'Delete' || e.code === 'Backspace') {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }
      if (this._menuHeldConfirm === e.code) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (this.binding && name === 'settings') return;
      if (isBack(e) || (name === 'exit' && isConfirm(e))) this._menuHeldConfirm = e.code;
      if (name === 'menu') {
        if (isConfirm(e)) {
          this._menuHeldConfirm = e.code;
          if (this.menuEntering) {
            this._finishMenuEntrance();
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
        } else if (isNavNext(e) || isNavPrev(e) || isNavLeft(e) || isNavRight(e)) {
          this._finishMenuEntrance();
        }
      }
      // 瞬时切屏后，浏览器下一次焦点更新前的按键仍可能发往已隐藏的按钮。
      if (nativeActivation(e) && this.screens[name].contains(e.target)) return;
      this._navHandlers[name]?.(e);

      // 设置屏的左右是调值：允许单次调整，不进入自动重复，避免连续写盘
      const repeatable = navKey && !(name === 'settings' && horizontal);
      if (repeatable && !this.menuEntering) {
        const screen = name;
        this._menuRepeatMods = {
          shiftKey: !!e.shiftKey, altKey: !!e.altKey, ctrlKey: !!e.ctrlKey, metaKey: !!e.metaKey,
        };
        this._menuRepeat.start(e.code, (code) => this._repeatNav(screen, code));
      }
    }, true);
    this._highlightMenu(items, false);
  }

  /** 定时器驱动的菜单重复：屏幕/转场/抓键变化时立即停止 */
  _repeatNav(screen, code) {
    const stop = () => this._menuRepeat.stop();
    if (this.activeScreen !== screen || this.curtain.busy || this.motion.busy) return stop();
    if (this.screens[screen].inert || this.menuEntering) return stop();
    if (screen === 'settings' && this.binding) return stop();
    this._navHandlers[screen]?.({
      code,
      repeat: true,
      ...(this._menuRepeatMods || {}),
      preventDefault() {},
      stopImmediatePropagation() {},
    });
    if (this.activeScreen !== screen) stop();
  }

  _highlightMenu(list, focus = true) {
    highlightButtons(list, this.menuIndex);
    const selected = list[this.menuIndex];
    list.forEach((button, index) => { button.tabIndex = index === this.menuIndex ? 0 : -1; });
    if (focus && selected && !this.screens.menu.inert) {
      selected.focus({ preventScroll: true });
      selected.scrollIntoView({ block: 'nearest' });
    }
  }

  _finishMenuEntrance() {
    this._menuAnimationGeneration += 1;
    this.menuEntering = false;
    this.screens.menu.classList.remove('menu-entering');
    this._menuAnimations.forEach((animation) => animation.cancel());
    this._menuAnimations = [];
  }

  _enterMenu() {
    this._finishMenuEntrance();
    this._highlightMenu([...document.querySelectorAll('#main-menu-nav .menu-btn')]);
    if (this._menuMotionQuery.matches) return;
    this.menuEntering = true;
    this.screens.menu.classList.add('menu-entering');
    this._menuAnimations = this.screens.menu.getAnimations({ subtree: true });
    const generation = this._menuAnimationGeneration;
    Promise.allSettled(this._menuAnimations.map((animation) => animation.finished)).then(() => {
      if (generation === this._menuAnimationGeneration) this._finishMenuEntrance();
    });
  }

  _highlightPlayer() {
    const items = this._playerItems();
    this.playerIndex = clampIndex(this.playerIndex, items.length);
    items.forEach((it, i) => {
      const on = i === this.playerIndex;
      it.el.classList.toggle('current-player', on);
      it.el.classList.toggle('selected', on);
      it.el.setAttribute('aria-pressed', String(on));
    });
    this._fitPlayerBand();
  }

  _fitPlayerBand() {
    const text = this.screens.player.querySelector('.current-player p');
    if (!text || !text.offsetHeight) return;
    const band = this.screens.player.querySelector('.player-focus-band');
    band.style.left = `${text.offsetLeft + text.offsetWidth / 2}px`;
    band.style.top = `${text.offsetTop + text.offsetHeight / 2}px`;
    band.style.width = `${text.offsetWidth}px`;
    band.style.height = `${text.offsetHeight}px`;
  }

  _highlightStage() {
    const items = this._stageItems();
    document.querySelectorAll('#stage-grid .stage-btn').forEach((b) => b.classList.remove('selected'));
    document.querySelector('#screen-stage-select [data-action="back"]')?.classList.remove('selected');
    if (!items.length) return;
    this.stageIndex = clampIndex(this.stageIndex, items.length);
    items.forEach((it, i) => it.el.classList.toggle('selected', i === this.stageIndex));
    items[this.stageIndex]?.el?.scrollIntoView?.({ block: 'nearest' });
  }

  show(name, begin) {
    if (this.curtain.busy) return;
    this._menuRepeat.stop();
    const snapshot = this.motion.interrupt();
    const from = this.activeScreen;
    if (from === name) return;
    if (name === 'difficulty' && from !== 'player') this._difficultyBackTarget = from;
    const source = this.screens[from];
    const motion = screenMotion(from, name, this._menuMotionQuery.matches);
    if (motion === 'forward' || motion === 'backward') {
      void this.motion.run(from, name, motion === 'forward' ? 1 : -1, snapshot);
      return;
    }
    const activate = () => {
      this._activate(name);
      this._prepareSelection(name);
    };
    if (motion === 'curtain') {
      this._finishMenuEntrance();
      this.motion.settle(snapshot, source);
      void this.curtain.run({
        source, target: this.screens[name], targetName: name, activate, begin,
        restore: () => { if (this.activeScreen !== from) this._activate(from); },
      });
      return;
    }
    activate();
    if (begin) {
      try { begin(); }
      catch (error) {
        console.error('[game start]', error);
        this._activate(from);
      }
    }
  }

  _prepareSelection(name) {
    if (name === 'difficulty') {
      this._rebuildDifficulty();
      this._fitExtraBand();
    }
    if (name === 'mode') this._highlightMode();
    if (name === 'player') this._highlightPlayer();
  }

  /** 唯一的页面提交点。移动中的目标页只预览，不触发进入或离开。 */
  _activate(name) {
    if (this.activeScreen === 'replay' && name !== 'replay') this.replay.leave();
    const enteringMenu = name === 'menu' && this.activeScreen !== 'menu';
    if (name !== 'menu') this._finishMenuEntrance();
    this.activeScreen = name;
    for (const [key, screen] of Object.entries(this.screens)) {
      screen.classList.toggle('active', key === name);
      screen.inert = key !== name || this.curtain.busy;
    }
    if (enteringMenu) {
      if (this.curtain.busy) this._highlightMenu([...document.querySelectorAll('#main-menu-nav .menu-btn')], false);
      else this._enterMenu();
    }
    if (name === 'exit') this.screens.exit.querySelector('button').focus();
    if (name === 'stage') {
      this.stageIndex = 0;
      this._highlightStage();
    }
    if (name === 'practice') {
      this.practiceIndex = 0;
      this._highlightForm(this.practice.items(), this.practiceIndex);
    }
    if (name === 'settings') {
      this.binding = null;
      document.querySelectorAll('.key-row').forEach((r) => r.classList.remove('listening'));
      this.settingsForm.refresh();
      this.refreshKeyLabels();
      this.settingsIndex = this.settingsForm.items.length - 1;
      this._highlightForm(this.settingsForm.items, this.settingsIndex);
    }
    if (name === 'manual') {
      this.manualIndex = 1;
      this._highlightManual();
    }
    if (name === 'history') {
      this.history.resetFocus();
      this.history.load();
    }
    if (name === 'ranking') {
      this.ranking.resetFocus();
      this.ranking.render();
    }
    if (name === 'replay') {
      this.replay.load();
    }
  }

  showMenu() {
    this.show('menu');
  }

  showReplayScreen() {
    this.show('replay');
  }

  showGame() {
    this.show('game');
  }
}
