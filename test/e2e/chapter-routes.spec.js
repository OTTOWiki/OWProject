import { test, expect } from '@playwright/test';
import { waitForGameReady } from './helpers.js';
import { gameApi } from './gameApi.js';

// 用真实菜单开局，按章裁定成功而不是跳章。检验路由、build、转场与结局，不模拟整局射击。
async function startRoute(page, player, extra) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?bgrender=0');
  await waitForGameReady(page);
  if (extra) {
    await page.locator('[data-action="extra-start"]').click();
    await page.locator('.diff-btn[data-diff="extra"]').click();
  } else {
    await page.locator('[data-action="start"]').click();
    await page.locator('.mode-btn[data-mode="story"]').click();
    await page.locator('.diff-btn[data-diff="normal"]').click();
  }
  await page.locator(`.player-card[data-player="${player}"]`).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#screen-game.active')).toBeVisible();
}

// CDP 在当前页面唯一 Game 上执行；只给分线判据注入第 22 章的倾向值。
function advanceToChoiceOrEnding(tendency) {
  const ids = [];
  const rivals = [];
  for (let blocks = 0; blocks < 5000; blocks++) {
    if (this.endingCinematic || this.state === 'routeSelect') return { ids, rivals, route: this.routeChoice };
    if (this.state === 'dialogue') {
      this.skipDialogue();
    } else if (this.state === 'playing' && !this.chapterDone) {
      const id = this.chapters[this.chapterIndex].id;
      if (this._chapterScriptError) throw new Error(`第 ${id} 章构建失败`);
      if (id === 22) this.chapterTendency = tendency;
      if (id >= 49 && id <= 56) rivals.push(this.bossRef?.label);
      ids.push(id);
      this.completeChapter();
    } else {
      this._runLogicBlock(3, null);
    }
  }
  throw new Error(`路线没有到达选择或结局：${this.chapterIndex}, ${this.state}`);
}

const sequence = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i);
for (const [tendency, route, player, title] of [
  [-70, 'A', 'yinquan', '结局A · 不倒闭的真理'],
  [70, 'B', 'shama', '结局B · 散去的幻影'],
  [0, 'A', 'shama', '结局A · 不倒闭的真理'],
  [0, 'B', 'yinquan', '结局B · 散去的幻影'],
  [null, 'EX', 'yinquan', 'Extra 结局 · 清出键政'],
]) {
  test(`${player} 从菜单到 ${route} 结局：${tendency === null ? 'Extra' : `倾向 ${tendency}`}，逐章检查分线`, async ({ page }) => {
    await startRoute(page, player, route === 'EX');
    const game = await gameApi(page);
    try {
      let run = await game.call(advanceToChoiceOrEnding, [tendency]);
      if (tendency === 0) {
        expect(run.ids).toEqual(sequence(1, 24));
        await expect(page.locator('#dialogue-text')).toContainText('点左侧 A');
        await page.keyboard.press(route === 'A' ? 'ArrowLeft' : 'ArrowRight');
        await expect(page.locator('#dialogue-box')).toBeHidden();
        run = await game.call(advanceToChoiceOrEnding, [tendency]);
      }
      const prefix = tendency ? sequence(1, 22) : [];
      const branch = route === 'A' ? sequence(25, 76) : route === 'B' ? sequence(77, 128) : sequence(129, 202);
      expect(run.ids).toEqual([...prefix, ...branch]);
      if (route !== 'EX') expect(run.route).toBe(route);
      if (route === 'A') expect(run.rivals).toEqual(Array(8).fill(player === 'yinquan' ? '誓约沙玛' : '饮泉思源'));
      await expect(page.locator('#dialogue-text')).toHaveText(title);
    } finally {
      await game.close();
    }
  });
}

for (const retry of [true, false]) {
  test(`结局退出遇到配额错误：${retry ? '重试只入榜一次' : '确认后可以放弃'}`, async ({ page }) => {
    await startRoute(page, 'yinquan', true);
    const game = await gameApi(page);
    try {
      await game.call(advanceToChoiceOrEnding, [null]);
    } finally {
      await game.close();
    }
    await expect(page.locator('#dialogue-text')).toContainText('Extra 结局');
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'gunwei_ranking') {
          Storage.prototype.setItem = write;
          throw new DOMException('quota', 'QuotaExceededError');
        }
        write.call(this, key, value);
      };
    });
    const action = (id) => page.locator(`#overlay-actions [data-overlay="${id}"]`);
    await page.keyboard.press('Escape');
    await action('menu').click();
    await action('confirm-yes').click();
    await expect(page.locator('#overlay-hint')).toContainText('成绩保存失败');
    await expect(action('menu')).toHaveText('重试保存并退出');
    await expect(action('discard-ranking')).toBeVisible();
    await action(retry ? 'menu' : 'discard-ranking').click();
    await expect(action('confirm-no')).toHaveClass(/selected/);
    await action('confirm-yes').click();
    await waitForGameReady(page);
    const ranking = await page.evaluate(() => JSON.parse(localStorage.getItem('gunwei_ranking')));
    if (retry) {
      expect(ranking.extra).toEqual([expect.objectContaining({ route: 'EX', cleared: true, furthestChapterId: 202 })]);
    } else expect(ranking).toBeNull();
  });
}
