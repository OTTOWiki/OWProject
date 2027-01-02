import { test, expect } from '@playwright/test';
import { waitForGameReady, cleanStorage } from './helpers.js';
import { gameApi } from './gameApi.js';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });

async function startPractice(page) {
  await page.locator('#main-menu-nav [data-action="practice"]').click();
  await page.locator('#screen-practice [data-action="practice-start"]').click();
  await page.locator('#screen-player-select .player-card').first().click();
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect(page.locator('#ui-player-name')).not.toHaveText('—');
  await page.waitForTimeout(400);
}

test('竖屏显示旋转引导，横屏后恢复；对局中旋转会先暂停', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#rotate-gate')).toBeVisible();
  await expect(page.locator('#rotate-title')).toHaveText('请横屏游玩');
  await expect(page.locator('#app')).toHaveJSProperty('inert', true);

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('#rotate-gate')).toBeHidden();
  await expect(page.locator('#app')).toHaveJSProperty('inert', false);
  await waitForGameReady(page);
  await cleanStorage(page);
  await startPractice(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#rotate-gate')).toBeVisible();
  await expect(page.locator('#game-overlay')).not.toHaveClass(/hidden/);

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('#rotate-gate')).toBeHidden();
  await expect(page.locator('#game-overlay')).not.toHaveClass(/hidden/);
  await page.locator('#game-overlay [data-overlay="resume"]').click();
  await expect(page.locator('#game-overlay')).toHaveClass(/hidden/);
});

for (const phase of ['confirm', 'hold', 'reveal', 'playing']) {
  test(phase + ' 旋成竖屏：冻结战斗和按键，回横屏仍需手动继续', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/?bgrender=0');
    await waitForGameReady(page);
    await cleanStorage(page);
    await page.locator('#main-menu-nav [data-action="practice"]').click();
    await page.locator('[data-action="practice-start"]').click();
    const api = await gameApi(page);
    try {
      const read = () => api.call(
        'function() { return { time: this.stats.time, paused: this.paused, blocked: this._orientationBlocked }; }',
      );
      const curtain = page.locator('.scene-curtain');
      const player = page.locator('.player-card.current-player');
      if (phase === 'confirm') {
        // 同一任务固定闪烁进度，确保转向发生在创建幕布之前。
        await player.evaluate((card) => {
          card.click();
          const flash = card.getAnimations().find((a) => a.effect.getTiming().iterations === 3);
          flash.pause();
          flash.currentTime = 90;
        });
        await expect(curtain).toHaveCount(0);
      } else {
        await player.click();
        if (phase === 'playing') {
          await expect(page.locator('#screen-game.active')).toHaveJSProperty('inert', false, { timeout: 8000 });
          await expect.poll(async () => (await read()).time, { timeout: 15000 }).toBeGreaterThan(0);
        } else {
          await expect(curtain).toHaveAttribute('data-phase', phase, { timeout: 6000 });
        }
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.locator('#rotate-gate')).toBeVisible();
      if (phase === 'confirm') {
        await player.evaluate((card) => card.getAnimations().find((a) => a.effect.getTiming().iterations === 3).finish());
      } else if (phase !== 'playing') {
        await expect(curtain).toHaveAttribute('data-phase', phase);
      }
      await expect(page.locator('#screen-game.active')).toHaveJSProperty('inert', false, { timeout: 10000 });
      await expect(curtain).toHaveCount(0);
      const before = await read();
      expect(before.blocked).toBe(true);
      expect(before.paused).toBe(true);
      if (phase !== 'playing') expect(before.time).toBe(0);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Enter');
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      expect(await read()).toEqual(before);
      await page.setViewportSize({ width: 844, height: 390 });
      await expect(page.locator('#rotate-gate')).toBeHidden();
      expect(await read()).toEqual({ ...before, blocked: false });
      await page.locator('#game-overlay [data-overlay="resume"]').click();
      await expect(page.locator('#game-overlay')).toHaveClass(/hidden/);
      await expect.poll(async () => (await read()).time, { timeout: 15000 }).toBeGreaterThan(before.time);
    } finally {
      await api.close();
    }
  });
}

test('开局等待期间转竖屏再转回：揭幕后仍需手动继续', async ({ page }) => {
  await page.goto('/?bgrender=0');
  await waitForGameReady(page);
  await page.locator('#main-menu-nav [data-action="practice"]').click();
  await page.locator('[data-action="practice-start"]').click();
  await page.locator('.player-card.current-player').click();
  const curtain = page.locator('.scene-curtain');
  await expect(curtain).toHaveAttribute('data-phase', 'hold');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#rotate-gate')).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('#rotate-gate')).toBeHidden();
  await expect(curtain).toHaveAttribute('data-phase', 'hold');
  await expect(curtain).toHaveCount(0);
  const resume = page.locator('#game-overlay [data-overlay="resume"]');
  await expect(resume).toBeVisible();
  const api = await gameApi(page);
  try {
    const time = () => api.call('function() { return this.stats.time; }');
    expect(await time()).toBe(0);
    await resume.click();
    await expect.poll(time).toBeGreaterThan(0);
  } finally {
    await api.close();
  }
});

async function assertTouchLandscapeLayout(page, { hand = 'left' } = {}) {
  // 0.5 viewport meta doubles the CSS layout viewport; verify physical hit size via visualViewport.scale.
  const metrics = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    scale: visualViewport ? visualViewport.scale : 1,
    rightScrollH: document.querySelector('.panel-right').scrollHeight,
    rightClientH: document.querySelector('.panel-right').clientHeight,
    scoreScrollH: document.querySelector('.score-panel').scrollHeight,
    scoreClientH: document.querySelector('.score-panel').clientHeight,
    screenScrollTop: document.getElementById('screen-game').scrollTop,
  }));
  const minCssHeight = 44 / (metrics.scale || 1) - 1;
  const canvas = await page.locator('#playfield').boundingBox();
  const panel = await page.locator('.panel-right').boundingBox();
  const controls = await page.locator('#touch-controls').boundingBox();
  const pause = await page.locator('#btn-pause').boundingBox();
  const bomb = await page.locator('#btn-bomb').boundingBox();
  const item = await page.locator('#btn-item').boundingBox();
  const slow = await page.locator('#btn-slow').boundingBox();

  expect(canvas.width / canvas.height).toBeCloseTo(0.75, 2);
  expect(canvas.height).toBeGreaterThanOrEqual(metrics.height * 0.8);
  expect(metrics.rightScrollH).toBeLessThanOrEqual(metrics.rightClientH + 1);
  expect(metrics.scoreScrollH).toBeLessThanOrEqual(metrics.scoreClientH + 1);
  expect(metrics.screenScrollTop).toBe(0);

  if (hand === 'left') {
    expect(controls.x + controls.width).toBeLessThanOrEqual(canvas.x + 1);
    expect(pause.x + pause.width).toBeLessThanOrEqual(canvas.x + 1);
    expect(panel.x).toBeGreaterThanOrEqual(canvas.x + canvas.width - 1);
    expect(bomb.x).toBeLessThan(item.x);
  } else {
    expect(panel.x + panel.width).toBeLessThanOrEqual(canvas.x + 1);
    expect(controls.x).toBeGreaterThanOrEqual(canvas.x + canvas.width - 1);
    expect(pause.x).toBeGreaterThanOrEqual(canvas.x + canvas.width - 1);
    expect(item.x).toBeLessThan(bomb.x);
  }
  expect(pause.y + pause.height).toBeLessThan(controls.y);
  expect(controls.y + controls.height).toBeLessThanOrEqual(metrics.height + 1);
  expect(panel.y + panel.height).toBeLessThanOrEqual(metrics.height + 1);
  expect(panel.width).toBeLessThanOrEqual(405);
  expect(panel.x + panel.width).toBeLessThanOrEqual(metrics.width + 1);
  expect(controls.x + controls.width).toBeLessThanOrEqual(metrics.width + 1);
  expect(pause.x).toBeGreaterThanOrEqual(-1);
  expect(pause.y).toBeGreaterThanOrEqual(-1);

  for (const box of [pause, bomb, item, slow]) {
    expect(box.height).toBeGreaterThanOrEqual(minCssHeight);
    expect(box.y + box.height).toBeLessThanOrEqual(metrics.height + 1);
  }
  expect(slow.y).toBeGreaterThanOrEqual(Math.max(bomb.y + bomb.height, item.y + item.height) - 1);

  await expect(page.locator('#ui-details')).toHaveJSProperty('open', true);
  await expect(page.locator('#ui-score-compact')).toHaveCount(0);
  for (const sel of ['#ui-difficulty', '#ui-score', '#ui-lives', '#ui-bombs',
    '#ui-unstable', '#ui-tendency', '#ui-hiscore', '#ui-player-name', '#ui-chapter', '#ui-bonus']) {
    await expect(page.locator(sel)).toBeVisible();
  }
  await expect(page.locator('.edit-meter')).toBeVisible();
  await expect(page.locator('#ui-edit')).toBeAttached();
  return { pause, bomb, item, slow, canvas, panel, controls };
}

async function assertPauseOverlayUnobstructed(page, vp) {
  await page.locator('#btn-pause').click();
  await expect(page.locator('#game-overlay')).not.toHaveClass(/hidden/);
  await expect(page.locator('#screen-game')).toHaveClass(/overlay-open/);
  const overlay = await page.evaluate(() => {
    const panel = document.querySelector('.game-overlay-panel');
    const r = panel.getBoundingClientRect();
    const tc = getComputedStyle(document.getElementById('touch-controls'));
    const pb = getComputedStyle(document.getElementById('btn-pause'));
    const buttons = [...document.querySelectorAll('#game-overlay .overlay-btn:not(.hidden)')].map((btn) => {
      const br = btn.getBoundingClientRect();
      const cx = br.left + Math.min(40, br.width / 2);
      const cy = br.top + br.height / 2;
      const top = document.elementFromPoint(cx, cy);
      return {
        action: btn.dataset.overlay,
        covered: !top || (top !== btn && !btn.contains(top)),
      };
    });
    return {
      position: getComputedStyle(document.getElementById('game-overlay')).position,
      rect: { x: r.x, y: r.y, width: r.width, height: r.height },
      scrollH: panel.scrollHeight,
      clientH: panel.clientHeight,
      touchVisibility: tc.visibility,
      touchPointerEvents: tc.pointerEvents,
      pauseVisibility: pb.visibility,
      pausePointerEvents: pb.pointerEvents,
      buttons,
    };
  });
  expect(['fixed', 'absolute']).toContain(overlay.position);
  expect(overlay.rect.width).toBeGreaterThanOrEqual(300);
  expect(overlay.rect.x).toBeGreaterThanOrEqual(-1);
  expect(overlay.rect.y).toBeGreaterThanOrEqual(-1);
  expect(overlay.rect.x + overlay.rect.width).toBeLessThanOrEqual(vp.width * 2 + 1);
  expect(overlay.rect.y + overlay.rect.height).toBeLessThanOrEqual(vp.height * 2 + 1);
  expect(overlay.scrollH).toBeLessThanOrEqual(overlay.clientH + 1);
  expect(overlay.touchVisibility).toBe('hidden');
  expect(overlay.touchPointerEvents).toBe('none');
  expect(overlay.pauseVisibility).toBe('hidden');
  expect(overlay.pausePointerEvents).toBe('none');
  expect(overlay.buttons.length).toBeGreaterThan(0);
  for (const btn of overlay.buttons) expect(btn.covered).toBe(false);
  for (const id of ['resume', 'save-replay', 'settings', 'menu']) {
    await expect(page.locator(`.game-overlay-actions [data-overlay="${id}"]`)).toBeVisible();
  }
  await page.locator('#game-overlay [data-overlay="resume"]').click();
  await expect(page.locator('#game-overlay')).toHaveClass(/hidden/);
  await expect(page.locator('#screen-game')).not.toHaveClass(/overlay-open/);
  await expect(page.locator('#btn-pause')).toBeVisible();
  await expect(page.locator('#touch-controls')).toBeVisible();
}

for (const vp of [
  { width: 844, height: 390 },
  { width: 667, height: 375 },
  { width: 568, height: 320 },
  { width: 844, height: 270 },
]) {
  test(`横屏三栏布局无溢出、独立暂停与 44dp 物理点击区（${vp.width}×${vp.height}）`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto('/');
    await waitForGameReady(page);
    await cleanStorage(page);
    await startPractice(page);

    await expect(page.locator('#touch-controls .touch-btn')).toHaveCount(3);
    const layout = await assertTouchLandscapeLayout(page, { hand: 'left' });
    if (vp.height === 270) {
      expect(layout.panel.width).toBeLessThanOrEqual(330);
    }

    if (vp.width === 844) {
      await assertPauseOverlayUnobstructed(page, vp);
    }
  });
}

test('左右手按键镜像、三档尺寸预设与实时状态反馈', async ({ page }) => {
  await page.goto('/?bgrender=0');
  await waitForGameReady(page);
  await cleanStorage(page);
  await page.evaluate(() => {
    localStorage.setItem('gunwei_settings', JSON.stringify({
      touchHand: 'right',
      touchSize: 'compact',
    }));
  });
  await startPractice(page);
  const compact = await assertTouchLandscapeLayout(page, { hand: 'right' });

  const { call, close } = await gameApi(page);
  try {
    await call(`function() { this.applySettings({ musicVolume: 1, playerBulletOpacity: 0.3, mobileSpeedLimit: true, touchHand: 'right', touchSize: 'normal', fpsLimit: 60 }); return true; }`);
    const normal = await assertTouchLandscapeLayout(page, { hand: 'right' });
    await call(`function() { this.applySettings({ musicVolume: 1, playerBulletOpacity: 0.3, mobileSpeedLimit: true, touchHand: 'right', touchSize: 'large', fpsLimit: 60 }); return true; }`);
    const large = await assertTouchLandscapeLayout(page, { hand: 'right' });
    expect(compact.bomb.height).toBeLessThanOrEqual(normal.bomb.height);
    expect(normal.bomb.height).toBeLessThan(large.bomb.height);

    await call(`function() {
      this.player.edit = 100;
      this.player.bombs = 2;
      this.player.arbitration = 0;
      this.noBomb = true;
      return true;
    }`);
    await expect(page.locator('#btn-item')).toHaveClass(/is-ready/);
    await expect(page.locator('#btn-item-meta')).toHaveText('满槽');
    await expect(page.locator('#btn-bomb')).toHaveClass(/is-disabled/);
    await expect(page.locator('#btn-bomb')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#btn-bomb-meta')).toHaveText('禁用');

    await call(`function() {
      this.player.arbitration = 5;
      return true;
    }`);
    await expect(page.locator('#btn-bomb')).toHaveClass(/is-urgent/);
    await expect(page.locator('#btn-bomb')).not.toHaveClass(/is-disabled/);
    await expect(page.locator('#btn-bomb')).toHaveAttribute('aria-disabled', 'false');
    await expect(page.locator('#btn-bomb')).toBeEnabled();
    await call(`function() {
      this.player.arbitration = 0;
      return true;
    }`);
  } finally {
    await close();
  }
});

test('全屏触屏拖动、低速键与关闭限速后的作弊标记', async ({ page }) => {
  await page.goto('/');
  await waitForGameReady(page);
  await cleanStorage(page);
  await startPractice(page);
  const { call, close } = await gameApi(page);
  const cdp = await page.context().newCDPSession(page);
  try {
    const before = await call(`function() {
      return { x: this.player.x, y: this.player.y, limit: this.realInput.touchSpeedLimit };
    }`);
    expect(before.limit).toBe(true);
    const panel = await page.locator('.panel-right').boundingBox();
    const tx = panel.x + 14;
    const ty = Math.min(panel.y + panel.height * 0.7, panel.y + panel.height - 22);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: tx, y: ty, id: 1 }],
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: tx + 48, y: ty + 28, id: 1 }],
    });
    await page.waitForTimeout(250);
    const drag = await call(`function() {
      return { x: this.player.x, y: this.player.y, active: this.realInput.touchActive,
        vm: this.realInput.virtualMove, cheat: this._mobileCheat };
    }`);
    expect(drag.active).toBe(true);
    expect(Math.hypot(drag.x - before.x, drag.y - before.y)).toBeGreaterThan(1);
    expect(drag.cheat).toBe(false);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    await page.locator('#btn-slow').dispatchEvent('pointerdown', {
      pointerId: 9, pointerType: 'touch', button: 0,
    });
    const slowDown = await call(`function() {
      return { slow: this.realInput.slowHeld(), pressed: document.getElementById('btn-slow').getAttribute('aria-pressed') };
    }`);
    expect(slowDown.slow).toBe(true);
    expect(slowDown.pressed).toBe('true');
    await page.locator('#btn-slow').dispatchEvent('pointerup', { pointerId: 9, pointerType: 'touch' });
    const slowUp = await call(`function() { return this.realInput.slowHeld(); }`);
    expect(slowUp).toBe(false);

    await call(`function() {
      this.realInput.touchSpeedLimit = false;
      this.realInput.resetMobileCheat();
      this._mobileCheat = false;
      return true;
    }`);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: tx, y: ty, id: 2 }],
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: tx + 36, y: ty + 20, id: 2 }],
    });
    await page.waitForTimeout(250);
    const cheat = await call(`function() {
      return { input: this.realInput.mobileCheat, run: this._mobileCheat };
    }`);
    expect(cheat.input).toBe(true);
    expect(cheat.run).toBe(true);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    const saved = await call(`function() { return this._saveReplay({ partial: true }); }`, [], { awaitPromise: true });
    expect(saved.ok).toBe(true);
    const meta = await page.evaluate(() => JSON.parse(localStorage.getItem('gunwei_replays_index'))?.[0]);
    expect(meta.cheat).toBe(true);
  } finally {
    await close();
    await cdp.detach();
  }
});

test('排行榜与录像列表展示「作弊」标签', async ({ page }) => {
  await page.goto('/');
  await waitForGameReady(page);
  await cleanStorage(page);
  await page.evaluate(() => {
    localStorage.setItem('gunwei_ranking', JSON.stringify({
      easy: [{
        score: 1234, name: 'TST', playerName: '饮泉思源', playerId: 'yinquan',
        difficultyId: 'easy', mode: 'story', route: 'A', cleared: false,
        continued: false, cheat: true, stageReached: 'Stage 1', duration: 42, date: Date.now(),
      }],
    }));
    localStorage.setItem('gunwei_replays_index', JSON.stringify([{
      replayId: 'rtest', date: Date.now(), playerId: 'yinquan', difficultyId: 'easy',
      mode: 'story', route: 'A', cleared: false, score: 1234, stageReached: 'Stage 1',
      letters: [], partial: false, cheat: true,
    }]));
  });

  await page.locator('#main-menu-nav [data-action="ranking"]').click();
  await expect(page.locator('#screen-ranking')).toHaveClass(/active/);
  await expect(page.locator('#ranking-list .rk-badge.cheat')).toHaveText('作弊');
  await page.keyboard.press('Escape');
  await expect(page.locator('#screen-menu')).toHaveClass(/active/);
  await expect(page.locator('#screen-menu')).not.toHaveClass(/menu-entering/);
  await page.waitForTimeout(300);

  await page.locator('#main-menu-nav [data-action="replay"]').click();
  await expect(page.locator('#screen-replay')).toHaveClass(/active/);
  await expect(page.locator('#replay-list .replay-tag.cheat')).toHaveText('作弊');
});

test('移动端视口初始/最大缩放固定为 0.5', async ({ page }) => {
  await page.goto('/');
  const content = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(content).toContain('width=device-width');
  expect(content).toContain('initial-scale=0.5');
  expect(content).toContain('maximum-scale=0.5');
  expect(content).toContain('user-scalable=no');
});
