import { getSpritePaths, loadSprite, preloadSprites, requireSprite } from '../js/sprites.js';
import { drawEnemy } from '../js/draw/enemyDraw.js';
import { test, assert, assertEqual, assertThrows } from './assert.js';

test('S3 别名共享精灵就绪状态：未就绪禁止绘制，失败拒绝预载，重载成功后复用', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  const created = [];
  class DeferredImage {
    complete = false;
    naturalWidth = 0;
    listeners = { load: [], error: [] };
    set src(value) { this.path = value; created.push(this); }
    get src() { return this.path; }
    addEventListener(name, fn) { this.listeners[name].push(fn); }
    finish(ok) {
      this.complete = true;
      this.naturalWidth = ok ? 128 : 0;
      const event = ok ? 'load' : 'error';
      this[`on${event}`]?.();
      for (const fn of this.listeners[event]) fn();
    }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, writable: true, value: DeferredImage });
  try {
    const paths = getSpritePaths();
    const player = loadSprite('player_shama');
    const first = preloadSprites();
    assertEqual(preloadSprites(), first, '并发预载共享完成状态');
    assertEqual(created.length, paths.length, '同一素材路径只创建一个 Image');
    assertEqual(loadSprite('player_yinquan'), player);
    assertEqual(loadSprite('boss_rival'), player);
    assertThrows(() => requireSprite('boss_rival'), '等待中不得返回未就绪的图片');
    for (const image of created) image.finish(image !== player);
    assertThrows(() => requireSprite('player_yinquan'), '别名共享失败状态');
    let drawError;
    try {
      drawEnemy({}, { type: 'boss', kind: 'rival' });
    } catch (error) {
      drawError = error;
    }
    assert(drawError?.message.includes(player.src), '有 key 的敌机必须报告失败贴图，不能改画几何');
    let failure;
    try {
      await first;
    } catch (error) {
      failure = error;
    }
    assert(failure instanceof Error, '任一精灵失败必须拒绝启动预载');
    assertEqual(failure.message.split('assets/sprites/player.avif').length, 2, '错误中只列一次失败路径');

    // 在下一轮预载前已由别名请求完成，仍须正确识别，不能再挂一个永远等不到的 load。
    const retryPlayer = loadSprite('boss_rival');
    assert(retryPlayer !== player, '失败图片必须允许重载');
    retryPlayer.finish(true);
    const retry = preloadSprites();
    assert(retry !== first);
    for (const image of created) if (!image.complete) image.finish(true);
    assertEqual(await retry, undefined);
    const loaded = created.length;
    assertEqual(requireSprite('player_shama'), retryPlayer);
    assertEqual(requireSprite('player_yinquan'), retryPlayer);
    assertEqual(requireSprite('boss_rival'), retryPlayer);
    for (const path of paths) assertEqual(requireSprite(path).naturalWidth, 128);
    assertEqual(preloadSprites(), retry);
    assertEqual(created.length, loaded, '成功后重复预载或读取别名不得重复请求');
  } finally {
    if (previous) Object.defineProperty(globalThis, 'Image', previous);
    else delete globalThis.Image;
  }
});
