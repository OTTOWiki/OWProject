/**
 * 关卡版面背景：3D 舞台唯一实现。
 *
 * - `createPlayfieldBackground(canvas3d)` 返回包装实例，对外 `warmup/setMode/update/draw/dispose`；
 * - 失败 = 报错 + 重新加载：置 failed、调用一次 `onError(err)`，之后不再驱动舞台；
 *   `retry()` 只供自动化/接线重建，玩家界面仅允许重新加载页面；
 * - WebGL context lost：给 1.5s 恢复窗口，恢复则原地重建（失败→onError），超时→onError；
 *   不卸载画布、不丢弃上下文、无 2D 绘卷回退；
 * - `preloadPlayfieldBg()` 必须全部成功（plate / mat / 真实照片 PBR 贴图任一失败即 reject）。
 *
 * 失败展示由接线层（main.js 的错误面板）负责。
 * 设计说明：docs/level-backgrounds.md。
 */
import { loadScenePlate, preloadMaterials } from './bg3d/assets.js';
import { PlayfieldStage3D } from './bg3d/stage3d.js';
import { preloadMaterialTextures } from './bg3d/materials.js';
import { PLAYFIELD_BG_TEX, getAllBgModes } from './bgModes.js';

/** context lost 后等待浏览器恢复的宽限（超时=报错，不回退） */
const CONTEXT_RESTORE_WAIT_MS = 1500;

/** 全部版面 plate 路径（去重；mid/boss 共用） */
export function getPlayfieldBgPaths() {
  return [...new Set(Object.values(PLAYFIELD_BG_TEX))];
}

/** 版面背景 mode id 列表（测试 / 校验章节 bg 用）— 与 bgModes 同源 */
export function getPlayfieldBgModes() {
  return getAllBgModes();
}

/** 预载全部版面 plate + mat 素材 + 真实 PBR 贴图；任一失败即 reject。 */
export function preloadPlayfieldBg() {
  return Promise.all([
    Promise.all(getPlayfieldBgPaths().map((p) => loadScenePlate(p))),
    preloadMaterials(),
    preloadMaterialTextures(),
  ]);
}

/**
 * 3D 唯一背景包装。
 * `factories.create3D(canvas)` 仅供测试注入（默认 `new PlayfieldStage3D(canvas)`）。
 */
export class PlayfieldBackground {
  /** @param {HTMLCanvasElement} canvas3d @param {{create3D?: Function}} [factories] */
  constructor(canvas3d, factories = {}) {
    this.canvas3d = canvas3d;
    /** 3D 是唯一实现。 */
    this.is3D = true;
    this.failed = false;
    this.error = null;
    this.onError = null;
    this._impl = null;
    this._mode = 's1_mid';
    this._factories = factories || {};
    this._contextLostTimer = 0;
    /** 测试可覆盖的恢复窗口（毫秒）；正常运行固定 1500ms */
    this._contextRestoreWaitMs = CONTEXT_RESTORE_WAIT_MS;
    // 自测钩子（只读；不影响运行）：便于读取失败态与当前实现
    if (typeof window !== 'undefined') window.__playfieldBg = this;
  }

  /** 舞台已构建且未失败 */
  get sceneReady() {
    return !this.failed && !this._contextLostTimer && this._impl?.sceneReady === true;
  }

  _make3d() {
    return this._factories.create3D
      ? this._factories.create3D(this.canvas3d)
      : new PlayfieldStage3D(this.canvas3d);
  }

  /** 进入失败态：销毁实现、调用一次 onError；之后所有方法 no-op。 */
  _fail(err) {
    if (this.failed) return;
    this.failed = true;
    this.error = err instanceof Error ? err : new Error(String(err));
    this.dispose();
    try {
      this.onError?.(this.error);
    } catch (e) {
      console.error('[playfield3d] onError handler failed:', e);
    }
  }

  /** 首次构建、切场、重试和上下文恢复共用同一完成判定。 */
  _checkReady(bg) {
    if (this._impl === bg && !this._contextLostTimer && !this.sceneReady) {
      this._fail(new Error(`[playfield3d] 场景未就绪: ${this._mode}`));
    }
  }

  /** 菜单期预热：失败即报错（onError），不再静默。 */
  warmup(mode = 's1_mid') {
    if (this.failed || this._impl) return;
    this.setMode(mode, { transition: false });
  }

  /**
   * 切换场景；失败 → failed + onError（不抛给主循环）。
   * @param {string} mode
   * @param {{transition?: boolean}} [opts]
   */
  setMode(mode, opts = {}) {
    if (this.failed) return;
    this._mode = mode;
    try {
      let bg = this._impl;
      if (!bg) {
        bg = this._make3d();
        this._impl = bg;
        bg.onContextLost = () => this._onContextLost(bg);
        bg.onContextRestored = () => this._onContextRestored(bg);
        bg.onError = (error) => { if (this._impl === bg) this._fail(error); };
        opts = { transition: false };
      }
      bg.setMode(mode, opts);
      this._checkReady(bg);
    } catch (err) {
      this._fail(err);
    }
  }

  update(dt) {
    if (!this._impl || this._contextLostTimer) return;
    try {
      this._impl.update?.(dt);
    } catch (err) {
      this._fail(err);
    }
  }

  draw() {
    if (!this._impl || this._contextLostTimer) return;
    try {
      this._impl.draw?.();
    } catch (err) {
      this._fail(err);
    }
  }

  dispose() {
    clearTimeout(this._contextLostTimer);
    this._contextLostTimer = 0;
    const impl = this._impl;
    this._impl = null;
    if (impl) {
      impl.onContextLost = null;
      impl.onContextRestored = null;
      impl.onError = null;
      try { impl.dispose?.(); } catch (err) { /* ignore */ }
    }
  }

  /** 供自动化/接线显式重建当前 mode，失败再次 onError。 */
  retry(mode = this._mode) {
    if (!this.failed) return;
    this.failed = false;
    this.error = null;
    this.setMode(mode, { transition: false });
  }

  _onContextLost(bg) {
    if (this._impl !== bg || this._contextLostTimer) return;
    this._contextLostTimer = setTimeout(() => {
      this._contextLostTimer = 0;
      if (this._impl === bg) {
        this._fail(new Error('[playfield3d] WebGL context lost 后未在恢复窗口内恢复'));
      }
    }, this._contextRestoreWaitMs);
    this._contextLostTimer?.unref?.();
  }

  _onContextRestored(bg) {
    if (this._impl !== bg) return;
    clearTimeout(this._contextLostTimer);
    this._contextLostTimer = 0;
    this._checkReady(bg);
  }
}

/**
 * 关卡版面背景工厂：3D 舞台唯一实现（首次 setMode/warmup 时构造）。
 * @param {HTMLCanvasElement} canvas3d 版面 3D canvas（#playfield-bg3d）
 * @param {{create3D?: Function}} [factories] 仅供测试注入
 */
export function createPlayfieldBackground(canvas3d, factories = {}) {
  return new PlayfieldBackground(canvas3d, factories);
}
