/**
 * 通用设置与导航共用页面中的控件顺序和 name；键位绑定由 UI 处理。
 */
import {
  PLAYER_BULLET_OPACITY_MIN,
  FPS_LIMIT_MIN, FPS_LIMIT_CAP, FPS_SLIDER_UNLIMITED,
} from './config.js';
import {
  loadSettings, saveSettings,
  normalizeFpsLimit, fpsLimitToSlider, sliderToFpsLimit,
} from './storage.js';
import { wrapIndex } from './menuNav.js';

function fpsLabel(limit) {
  const n = normalizeFpsLimit(limit);
  if (n <= 0) return '无限制';
  return `${n} FPS`;
}

/**
 * @param {{ onChange?: (settings: object) => void }} [opts]
 */
export class SettingsForm {
  constructor({ onChange } = {}) {
    this.onChange = onChange || null;
    /** 上次有限 FPS，供「无限制」切回 */
    this._fpsLastLimited = 60;
    this.items = [];
    this.choices = [];
  }

  /**
   * 绑定 DOM 与事件（可重复调用，第二次 no-op）
   */
  init() {
    if (this.items.length) return;
    const controls = document.querySelectorAll(
      '#screen-settings input, #screen-settings [role="radiogroup"][data-setting],'
      + ' #screen-settings .key-row, #screen-settings .row-btns button',
    );
    this.items = [...controls].map((el) => {
      if (el.dataset.setting && el.getAttribute('role') === 'radiogroup') {
        return {
          el,
          type: 'choice',
          name: el.dataset.setting,
          wrap: el.closest('.settings-row'),
          buttons: [...el.querySelectorAll('button[data-value]')],
        };
      }
      if (el.tagName === 'BUTTON') return { el, type: el.dataset.bind ? 'keybind' : 'button' };
      const type = el.name === 'fpsLimit' ? 'fps' : el.type;
      return { el, type, wrap: el.closest('.settings-row'), label: document.getElementById(el.id + '-val') };
    });
    this.fields = this.items.filter((item) => item.el.name);
    this.choices = this.items.filter((item) => item.type === 'choice');
    const fps = this.fields.find((item) => item.type === 'fps').el;
    this.fps = fps;
    const op = this.fields.find((item) => item.el.name === 'playerBulletOpacity').el;

    const opMinPct = Math.round(PLAYER_BULLET_OPACITY_MIN * 100);
    op.min = String(opMinPct);
    fps.min = String(FPS_LIMIT_MIN);
    fps.max = String(FPS_SLIDER_UNLIMITED);
    fps.step = '1';

    this.refresh();

    for (const { el, type } of this.fields) {
      if (type !== 'fps') el.addEventListener(type === 'checkbox' ? 'change' : 'input', () => this.commit());
    }
    for (const item of this.choices) {
      for (const btn of item.buttons) {
        btn.addEventListener('click', () => {
          this._selectChoiceButton(item, btn);
          this.commit();
        });
      }
    }

    // 仅指针拖到最右可设无限制；键盘加减到不了
    let fpsFromPointer = false;
    let fpsPointerDisarmTimer = 0;
    const armFpsPointer = () => {
      if (fpsPointerDisarmTimer) {
        clearTimeout(fpsPointerDisarmTimer);
        fpsPointerDisarmTimer = 0;
      }
      fpsFromPointer = true;
    };
    const scheduleDisarmFpsPointer = () => {
      if (fpsPointerDisarmTimer) clearTimeout(fpsPointerDisarmTimer);
      fpsPointerDisarmTimer = window.setTimeout(() => {
        fpsFromPointer = false;
        fpsPointerDisarmTimer = 0;
      }, 0);
    };
    fps.addEventListener('pointerdown', armFpsPointer);
    fps.addEventListener('mousedown', armFpsPointer);
    fps.addEventListener('touchstart', armFpsPointer, { passive: true });
    window.addEventListener('pointerup', scheduleDisarmFpsPointer);
    window.addEventListener('mouseup', scheduleDisarmFpsPointer);
    window.addEventListener('touchend', scheduleDisarmFpsPointer);

    const onFpsInput = () => {
      if (!fpsFromPointer && Number(fps.value) >= FPS_SLIDER_UNLIMITED) {
        fps.value = String(FPS_LIMIT_CAP);
      }
      this.commit();
    };
    fps.addEventListener('input', onFpsInput);
    fps.addEventListener('change', onFpsInput);

    fps.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;
      const inc = e.code === 'ArrowRight' || e.code === 'ArrowUp'
        || e.code === 'PageUp' || e.code === 'End';
      if (!inc) return;
      if (e.code === 'End') {
        e.preventDefault();
        fps.value = String(FPS_LIMIT_CAP);
        this.commit();
        return;
      }
      if (Number(fps.value) >= FPS_LIMIT_CAP) {
        e.preventDefault();
        fps.value = String(FPS_LIMIT_CAP);
      }
    });
  }

  refresh() {
    this.syncLabels(loadSettings());
  }

  _selectChoiceButton(item, targetBtn) {
    for (const btn of item.buttons) {
      const selected = btn === targetBtn;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-checked', String(selected));
    }
  }

  /**
   * @param {object} s settings
   */
  syncLabels(s) {
    for (const { el, type, label } of this.fields) {
      const value = s[el.name];
      if (type === 'checkbox') {
        el.checked = !!value;
        label.textContent = el.checked ? '开启' : '关闭';
      } else if (type === 'fps') {
        const limit = normalizeFpsLimit(value);
        el.value = String(fpsLimitToSlider(limit));
        if (limit > 0) this._fpsLastLimited = limit;
        label.textContent = fpsLabel(limit);
      } else {
        el.value = String(Math.round(value * 100));
        label.textContent = el.value + '%';
      }
    }
    for (const item of this.choices) {
      const value = String(s[item.name] ?? '');
      const match = item.buttons.find((btn) => btn.dataset.value === value) || item.buttons[0];
      if (match) this._selectChoiceButton(item, match);
    }
  }

  commit() {
    const settings = {};
    for (const { el, type } of this.fields) {
      if (type === 'checkbox') settings[el.name] = el.checked;
      else if (type === 'fps') settings[el.name] = sliderToFpsLimit(el.value);
      else settings[el.name] = Number(el.value) / 100;
    }
    for (const item of this.choices) {
      const active = item.buttons.find((btn) => btn.classList.contains('selected')) || item.buttons[0];
      if (active) settings[item.name] = active.dataset.value;
    }
    const next = saveSettings(settings);
    this.syncLabels(next);
    this.onChange?.(next);
    return next;
  }

  /** 左右方向键循环切换分段单选设置 */
  adjustChoice(item, dir) {
    if (!item?.buttons?.length) return;
    const cur = Math.max(0, item.buttons.findIndex((btn) => btn.classList.contains('selected')));
    const nextBtn = item.buttons[wrapIndex(cur + dir, item.buttons.length)];
    this._selectChoiceButton(item, nextBtn);
    this.commit();
  }

  cycleChoice(item) {
    this.adjustChoice(item, 1);
  }

  /**
   * 键盘左右调 FPS（不到无限制档）
   * @param {number} dir -1 | 1
   * @param {{ shiftKey?: boolean }} [mods]
   */
  adjustFps(dir, mods = {}) {
    const fps = this.fps;
    const step = mods.shiftKey ? 1 : 5;
    let cur = sliderToFpsLimit(fps.value);
    if (cur <= 0) cur = this._fpsLastLimited || 60;
    const next = Math.max(FPS_LIMIT_MIN, Math.min(FPS_LIMIT_CAP, cur + dir * step));
    fps.value = String(next);
    this.commit();
  }

  toggleFpsUnlimited() {
    const fps = this.fps;
    const cur = sliderToFpsLimit(fps.value);
    if (cur <= 0) {
      const back = this._fpsLastLimited || 60;
      fps.value = String(Math.max(FPS_LIMIT_MIN, Math.min(FPS_LIMIT_CAP, back)));
    } else {
      this._fpsLastLimited = cur;
      fps.value = String(FPS_SLIDER_UNLIMITED);
    }
    this.commit();
  }
}
