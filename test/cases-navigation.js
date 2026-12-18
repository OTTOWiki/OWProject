import { itemIndex, nativeActivation, screenMotion } from '../js/menuNav.js';
import { test, assert, assertEqual } from './assert.js';

test('相同目标按来源选择演出，减少动态效果只走直接切换', () => {
  for (const [from, to, motion] of [
    ['menu', 'difficulty', 'curtain'],
    ['mode', 'difficulty', 'forward'],
    ['player', 'difficulty', 'backward'],
    ['stage', 'difficulty', 'instant'],
    ['practice', 'player', 'instant'],
    ['player', 'game', 'curtain'],
    ['replay', 'game', 'instant'],
    ['difficulty', 'menu', 'curtain'],
    ['game', 'menu', 'instant'],
  ]) {
    assertEqual(screenMotion(from, to, false), motion, `${from} → ${to}`);
    assertEqual(screenMotion(from, to, true), 'instant', `${from} → ${to} 减少动态效果`);
  }
});

test('原生激活只接管按钮的 Enter/Space 和复选框的 Space，保留菜单 Z 及 FPS 切换', () => {
  const button = { tagName: 'BUTTON' };
  const checkbox = { tagName: 'INPUT', type: 'checkbox' };
  const fps = { tagName: 'INPUT', type: 'range' };
  for (const code of ['Enter', 'Space']) {
    assert(nativeActivation({ code, target: button }));
    assert(!nativeActivation({ code, target: fps }));
  }
  assert(nativeActivation({ code: 'Space', target: checkbox }));
  assert(!nativeActivation({ code: 'Enter', target: checkbox }));
  assert(!nativeActivation({ code: 'KeyZ', target: button }));
});

test('练习章节子按钮归属章节行，表单外的元素不会改变选择', () => {
  const chapter = {};
  const tab = {};
  const items = [tab, chapter].map((child) => ({ el: { contains: (node) => node === child } }));
  assertEqual(itemIndex(items, chapter), 1);
  assertEqual(itemIndex(items, tab), 0);
  assertEqual(itemIndex(items, {}), -1);
});
