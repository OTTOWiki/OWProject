import { test, expect } from '@playwright/test';
import { waitForGameReady, cleanStorage, exitReplay } from './helpers.js';
import { gameApi } from './gameApi.js';

test.beforeEach(async ({ page }) => {
  // CI headless（SwiftShader）下版面 3D 舞台渲染极慢，真实时间 15s 内游戏几乎不推进；
  // 本用例依赖游戏进程与回放实时推进，用 ?bgrender=0 跳过 3D 出画（仅测试/诊断开关），
  // 游戏逻辑/输入/录像路径与正式运行完全相同，3D 渲染由 game/hud 等其它 e2e 覆盖。
  await page.goto('/?bgrender=0');
  await waitForGameReady(page);
  await cleanStorage(page);
});

test('录像：暂停保存 → 列表 → 播放 → 二次确认删除', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('[data-action="extra-start"]').click();
  await page.locator('.diff-btn[data-diff="extra"]').click();
  await page.locator('.player-card.current-player').click();
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect(page.locator('#ui-difficulty')).toContainText('EXTRA');

  // EX 首章三句对话用实际按键推进，等待每次输入被模拟消费，不使用调试跳章或跳对话。
  const dialogue = page.locator('#dialogue-box');
  const line = page.locator('#dialogue-text');
  await expect(dialogue).toBeVisible({ timeout: 15000 });
  for (const key of ['z', 'Enter']) {
    const previous = await line.textContent();
    await page.keyboard.press(key);
    await expect(line).not.toHaveText(previous);
  }
  await page.keyboard.press('Space');
  await expect(dialogue).toBeHidden();

  const api = await gameApi(page);
  const simulation = () => api.call(`function () {
    return { time: this.stats.time, score: this.score, enemies: this.enemies.length,
      shots: this.playerBullets.length, kills: this.stats.kills };
  }`);
  try {
    await page.keyboard.down('z');
    try {
      await expect.poll(async () => {
        const state = await simulation();
        return state.time > 0 && state.enemies > 0 && state.shots > 0;
      }, { timeout: 15000 }).toBe(true);
    } finally {
      await page.keyboard.up('z');
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('#game-overlay')).not.toHaveClass(/hidden/);
    const paused = await simulation();
    await page.locator('#overlay-actions [data-overlay="save-replay"]').click();
    await expect(page.locator('#overlay-hint')).toHaveText('录像已保存', { timeout: 10000 });
    await page.locator('#overlay-actions [data-overlay="menu"]').click();
    await expect(page.locator('#screen-game')).toHaveClass(/active/);
    await expect(page.locator('[data-overlay="confirm-no"]')).toHaveClass(/selected/);
    await page.locator('[data-overlay="confirm-yes"]').click();
    await waitForGameReady(page);
    await page.locator('button[data-action="replay"]').click();
    await expect(page.locator('#screen-replay')).toHaveClass(/active/);
    await expect(page.locator('#replay-list .replay-row')).toHaveCount(1);
    await page.locator('#replay-list .replay-item').click();
    await expect(page.locator('#screen-game')).toHaveClass(/active/);
    await expect(page.locator('#ui-chapter')).toHaveText(/EX-1/);
    await expect(page.locator('#ui-mode-replay')).toBeVisible();
    await expect(page.locator('#ui-difficulty')).toHaveText(/^EXTRA /);
    // 不再按键，回放必须自行走完对话及战斗。取实时模拟结果，不读 endState 文案。
    await expect.poll(() => api.call('function() { return this._replayDone; }'), { timeout: 15000 }).toBe(true);
    expect(await simulation()).toEqual(paused);
  } finally {
    await api.close();
  }

  // 退出回放 → 删除（二次确认）
  await exitReplay(page);
  const del = page.locator('#replay-list .replay-del').first();
  await del.click();
  await expect(del).toHaveText('再按一次确认删除');
  await del.click();
  await expect(page.locator('#replay-status')).toHaveText(/暂无录像/);
  await expect(page.locator('#replay-list .replay-row')).toHaveCount(0);
});

async function openStoredReplay(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(async () => {
    const { saveReplay } = await import('/js/replayStore.js');
    await saveReplay({
      version: 1, replayId: 'delayed', seed: 12, date: Date.now(),
      playerId: 'yinquan', difficultyId: 'normal', startChapter: 1, mode: 'story',
      frames: [[600, 1, { d: [], p: [], m: [] }]],
    });
  });
  await page.locator('[data-action="replay"]').click();
  await expect(page.locator('.replay-item')).toBeVisible();
}

test('回放隔离仅限当局：回放时不能跳章，退出后可以启动新对局', async ({ page }) => {
  await openStoredReplay(page);
  await page.locator('.replay-item').click();
  await expect(page.locator('#ui-mode-replay')).toBeVisible();
  await page.evaluate(() => window.owDebug.softJump(129));
  await expect(page.locator('#ui-chapter')).toHaveText(/^1-1 /);
  await exitReplay(page);
  await expect(page.locator('#screen-replay.active')).toBeVisible();
  await page.evaluate(() => window.owDebug.softJump(129));
  await expect(page.locator('#screen-game.active')).toBeVisible();
  await expect(page.locator('#ui-chapter')).toHaveText(/EX-1/);
  await expect(page.locator('#ui-mode-replay')).toBeHidden();
});

// 只扣住下一次真实打开成功的交付。关掉连接再交付可令后续 transaction 真实失败。
async function holdRead(page) {
  await page.evaluate(() => {
    const open = indexedDB.open;
    indexedDB.open = function (...args) {
      delete indexedDB.open;
      const request = open.apply(this, args);
      request.addEventListener('success', event => {
        event.stopImmediatePropagation();
        window.releaseRead = async fail => {
          const db = request.result;
          if (fail) db.close();
          const closed = new Promise(resolve => {
            db.close = () => { IDBDatabase.prototype.close.call(db); resolve(); };
          });
          request.onsuccess(event);
          await closed;
          // 等 withStore 的 finally、loadReplay 和播放回调全部结束再断言。
          await new Promise(requestAnimationFrame);
        };
      }, { once: true });
      return request;
    };
  });
  await page.locator('.replay-item').click();
  await page.waitForFunction(() => typeof window.releaseRead === 'function');
}

for (const fail of [false, true]) {
  test(`录像离开再进入，旧读取${fail ? '失败' : '成功'}不切屏或改写新状态`, async ({ page }) => {
    await openStoredReplay(page);
    await holdRead(page);
    await page.keyboard.press('Escape');
    await page.locator('[data-action="replay"]').click();
    const del = page.locator('.replay-del:not(.replay-export)');
    await del.focus();
    await page.keyboard.press('Space');
    await expect(del).toHaveClass(/confirming/);
    const status = await page.locator('#replay-status').textContent();
    await page.evaluate(reject => window.releaseRead(reject), fail);
    await expect(page.locator('#screen-replay.active')).toHaveJSProperty('inert', false);
    await expect(page.locator('#replay-status')).toHaveText(status);
    await expect(page.locator('#replay-status')).not.toHaveClass(/error/);
    await expect(del).toBeFocused();
    await page.locator('.replay-item').click();
    await expect(page.locator('#ui-mode-replay')).toBeVisible();
  });
}

test('录像连续播放：最新读取失败后先前的成功不能启动回放', async ({ page }) => {
  await openStoredReplay(page);
  await holdRead(page);
  // 第二次打开后立即关闭该连接；第一次仍持有独立的完好连接和可播放的数据。
  await page.evaluate(() => {
    const open = indexedDB.open;
    indexedDB.open = function (...args) {
      delete indexedDB.open;
      const request = open.apply(this, args);
      request.addEventListener('success', () => request.result.close(), { once: true });
      return request;
    };
  });
  await page.locator('.replay-item').click();
  await expect(page.locator('#replay-status.error')).toContainText('本地录像存储不可用');
  await page.evaluate(() => window.releaseRead(false));
  await expect(page.locator('#screen-replay.active')).toHaveJSProperty('inert', false);
  await expect(page.locator('#replay-status.error')).toContainText('本地录像存储不可用');
});

test('录像已切到游戏屏后启动抛错：停止本局、恢复列表并允许重试', async ({ page }) => {
  await openStoredReplay(page);
  await page.evaluate(async () => {
    const { Game } = await import('/js/game.js');
    const start = Game.prototype.startReplay;
    Game.prototype.startReplay = function (data) {
      Game.prototype.startReplay = start;
      start.call(this, data);
      window.failedReplay = this;
      window.wasRunning = this.running && document.getElementById('screen-game').classList.contains('active');
      throw new Error('injected replay start failure');
    };
  });
  await page.locator('.replay-item').click();
  await expect(page.locator('#replay-status.error')).toContainText('无法开始回放');
  expect(await page.evaluate(() => [window.wasRunning, window.failedReplay.running])).toEqual([true, false]);
  await expect(page.locator('#screen-replay.active')).toHaveJSProperty('inert', false);
  await page.locator('.replay-item').click();
  await expect(page.locator('#ui-mode-replay')).toBeVisible();
});

test('损坏键位文件导入失败，不覆盖已有可播放的录像', async ({ page }) => {
  await openStoredReplay(page);
  const data = await page.evaluate(async () => (await import('/js/replayStore.js')).loadReplay('delayed'));
  data.keys = { shot: 12, bomb: 'KeyX', item: 'KeyC' };
  await page.locator('#replay-import-input').setInputFiles({
    name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(page.locator('#replay-status.error')).toContainText('导入失败');
  await expect(page.locator('.replay-item')).toHaveCount(1);
  await page.locator('.replay-item').click();
  await expect(page.locator('#ui-mode-replay')).toBeVisible();
});
