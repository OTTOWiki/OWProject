import { test, expect } from '@playwright/test';
import {
  waitForGameReady, cleanStorage, startGame, debugEnemyCounts, canvasNonBlank,
} from './helpers.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForGameReady(page);
  await cleanStorage(page);
});

test('EX 冒烟：敌机/敌弹刷出、分数增长、版面非空白', async ({ page }) => {
  await startGame(page, { chapter: 129, timeScale: 3 });
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect(page.locator('#ui-chapter')).toHaveText(/EX-1/);

  // 敌机出现不能替代开火证据：分别等待 en 与 bul，防止只有敌机时假通过。
  await expect
    .poll(async () => (await debugEnemyCounts(page)).enemies, { timeout: 15000 })
    .toBeGreaterThan(0);
  await expect
    .poll(async () => (await debugEnemyCounts(page)).enemyBullets, { timeout: 15000 })
    .toBeGreaterThan(0);

  await expect
    .poll(async () => Number(await page.locator('#ui-score').textContent()), {
      timeout: 15000,
    })
    .toBeGreaterThan(0);

  expect(await canvasNonBlank(page)).toBe(true);
});

test('暂停/继续：Esc 弹出 PAUSED，再 Esc 恢复', async ({ page }) => {
  await startGame(page, { chapter: 129, timeScale: 3 });
  await expect(page.locator('#screen-game')).toHaveClass(/active/);

  await page.keyboard.press('Escape');
  await expect(page.locator('#game-overlay')).not.toHaveClass(/hidden/);
  await expect(page.locator('#overlay-title')).toHaveText('PAUSED');

  await page.keyboard.press('Escape');
  await expect(page.locator('#game-overlay')).toHaveClass(/hidden/);
});
