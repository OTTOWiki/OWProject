import { test, expect } from '@playwright/test';
import { waitForGameReady, cleanStorage } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForGameReady(page);
  await cleanStorage(page);
});

test('设置持久化：音量改 37% → 写盘 → 刷新后回读', async ({ page }) => {
  await page.locator('button[data-action="settings"]').click();
  await expect(page.locator('#screen-settings')).toHaveClass(/active/);

  const vol = page.locator('#set-music-volume');
  await vol.fill('37');
  await vol.dispatchEvent('input');
  await expect(page.locator('#set-music-volume-val')).toHaveText('37%');

  const stored = await page.evaluate(() => localStorage.getItem('gunwei_settings'));
  expect(stored).toContain('"musicVolume":0.37');

  await page.reload();
  await waitForGameReady(page);
  await page.locator('button[data-action="settings"]').click();
  await expect(page.locator('#set-music-volume')).toHaveValue('37');
  await expect(page.locator('#set-music-volume-val')).toHaveText('37%');
});

test('存档写入失败：设置页显示非阻塞提示，操作不中断', async ({ page }) => {
  await page.locator('button[data-action="settings"]').click();
  await expect(page.locator('#screen-settings')).toHaveClass(/active/);

  await page.evaluate(() => {
    window.__realSetItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = () => { throw new DOMException('quota', 'QuotaExceededError'); };
  });

  const vol = page.locator('#set-music-volume');
  await vol.fill('52');
  await vol.dispatchEvent('input');

  await expect(page.locator('#save-toast')).toBeVisible();
  await expect(page.locator('#save-toast')).toContainText('本地存档写入失败');
  // 写失败不打断表单：读数仍跟随控件
  await expect(page.locator('#set-music-volume-val')).toHaveText('52%');

  await page.evaluate(() => { localStorage.setItem = window.__realSetItem; });
});

test('移动端相对移动限速默认开启，关闭后持久化并在 UI 回读', async ({ page }) => {
  await page.locator('button[data-action="settings"]').click();
  await expect(page.locator('#screen-settings')).toHaveClass(/active/);
  const limit = page.locator('#set-mobile-speed-limit');
  await expect(limit).toBeChecked();
  await expect(page.locator('#set-mobile-speed-limit-val')).toHaveText('开启');
  await expect(page.locator('.settings-note')).toContainText('作弊');

  await limit.uncheck();
  await expect(page.locator('#set-mobile-speed-limit-val')).toHaveText('关闭');
  const stored = await page.evaluate(() => localStorage.getItem('gunwei_settings'));
  expect(stored).toContain('"mobileSpeedLimit":false');

  await page.reload();
  await waitForGameReady(page);
  await page.locator('button[data-action="settings"]').click();
  await expect(page.locator('#set-mobile-speed-limit')).not.toBeChecked();
  await expect(page.locator('#set-mobile-speed-limit-val')).toHaveText('关闭');
});

test('鼠标焦点切到键盘：滑块只调当前行一次，Tab 和 Space 操作两项开关', async ({ page }) => {
  await page.locator('[data-action="settings"]').click();
  const opacity = page.locator('#set-bullet-opacity');
  await opacity.click();
  await expect(opacity).toBeFocused();
  await expect(page.locator('.settings-row.selected input')).toHaveId('set-bullet-opacity');
  const initial = Number(await opacity.inputValue());
  await page.keyboard.press('ArrowRight');
  await expect(opacity).toHaveValue(String(initial + 5));
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(opacity).toHaveValue(String(initial + 4));
  await expect(opacity).toBeFocused();
  await page.keyboard.press('Tab');
  const fps = page.locator('#set-fps-limit');
  await expect(fps).toBeFocused();
  const previous = Number(await fps.inputValue());
  await page.keyboard.press('ArrowLeft');
  await expect(fps).toHaveValue(String(previous - 5));
  await expect(opacity).toHaveValue(String(initial + 4));
  await page.keyboard.press('Enter');
  await expect(page.locator('#set-fps-limit-val')).toHaveText('无限制');
  await page.keyboard.press('Enter');
  await expect(fps).toHaveValue(String(previous - 5));
  await page.evaluate(() => {
    window.changes = [];
    document.querySelector('#settings-form').addEventListener('change', (e) => window.changes.push(e.target.id));
  });
  for (const id of ['set-shot-toggle', 'set-mobile-speed-limit']) {
    await page.keyboard.press('Tab');
    await expect(page.locator('.settings-row.selected input')).toHaveId(id);
    const field = page.locator('#' + id);
    await expect(field).toBeFocused();
    const before = await field.isChecked();
    await page.keyboard.press('Space');
    expect(await field.isChecked()).toBe(!before);
  }
  expect(await page.evaluate(() => window.changes)).toEqual(['set-shot-toggle', 'set-mobile-speed-limit']);
  await page.keyboard.press('Escape');
  await waitForGameReady(page);
  await page.locator('[data-action="settings"]').click();
  await expect(page.locator('#set-shot-toggle')).toBeChecked();
  await expect(page.locator('#set-mobile-speed-limit')).not.toBeChecked();
  await expect(fps).toHaveValue(String(previous - 5));
  await expect(opacity).toHaveValue(String(initial + 4));
});

test('移动端按键位置与尺寸预设：切换、持久化与恢复默认', async ({ page }) => {
  await page.locator('[data-action="settings"]').click();
  await expect(page.locator('#set-touch-hand [data-value="left"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#set-touch-size [data-value="normal"]')).toHaveAttribute('aria-checked', 'true');

  await page.locator('#set-touch-hand [data-value="right"]').click();
  await page.locator('#set-touch-size [data-value="large"]').click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('gunwei_settings')));
  expect(stored.touchHand).toBe('right');
  expect(stored.touchSize).toBe('large');

  await page.reload();
  await waitForGameReady(page);
  await page.locator('[data-action="settings"]').click();
  await expect(page.locator('#set-touch-hand [data-value="right"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#set-touch-size [data-value="large"]')).toHaveAttribute('aria-checked', 'true');

  await page.locator('[data-action="settings-reset"]').click();
  await expect(page.locator('#set-touch-hand [data-value="left"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#set-touch-size [data-value="normal"]')).toHaveAttribute('aria-checked', 'true');
});

test('方向键遍历全部设置，含移动端预设与改键，焦点按钮只激活一次', async ({ page }) => {
  await page.locator('[data-action="settings"]').click();
  for (const selector of [
    '#set-music-volume', '#set-bullet-opacity', '#set-fps-limit', '#set-shot-toggle', '#set-mobile-speed-limit',
    '#set-touch-hand .ptab.selected', '#set-touch-size .ptab.selected',
    '[data-bind="shot"]', '[data-bind="bomb"]', '[data-bind="item"]', '[data-action="settings-reset"]',
    '[data-action="back"]',
  ]) {
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#screen-settings ' + selector)).toBeFocused();
  }
  await page.keyboard.press('Shift+Tab');
  const reset = page.locator('[data-action="settings-reset"]');
  await expect(reset).toHaveClass(/selected/);
  await reset.evaluate((el) => {
    window.resetCount = 0;
    el.addEventListener('click', () => window.resetCount++);
  });
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => window.resetCount)).toBe(1);
  await expect(page.locator('#screen-settings')).toHaveClass(/active/);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.locator('.key-row.listening')).toHaveAttribute('data-bind', 'item');
});

test('练习页子按钮、数字框和复选框共用真实焦点，不会触发开始按钮', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('[data-action="practice"]').click();
  const stage = page.locator('#practice-stages button').nth(1);
  await stage.focus();
  await expect(page.locator('.settings-row.selected #practice-stages')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(stage).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#practice-chapter-list .selected')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#practice-lives')).toBeFocused();
  await page.keyboard.press('Tab');
  const unstable = page.locator('#practice-unstable');
  await expect(unstable).toBeFocused();
  await page.keyboard.press('Space');
  await expect(unstable).not.toBeChecked();
  await expect(page.locator('#practice-unstable-val')).toHaveText('关闭');
  await expect(page.locator('#screen-practice')).toHaveClass(/active/);
});
