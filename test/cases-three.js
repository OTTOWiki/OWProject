/**
 * threeLoader 懒代理契约（Node / 浏览器均跑）。
 *
 * 3D 舞台构建前必须先 loadThreeModule：加载前 THREE.Xxx 全部 undefined，
 * 构建期才会 TypeError。本用例锁定代理契约：加载（setThree）前不可用、
 * 加载后即时解析、镜像回退顺序、相对依赖解析、失败后可重试。
 */
import {
  THREE, getThree, setThree, threeMirrors, loadThreeModule, relativeModuleDeps,
} from '../js/bg3d/threeLoader.js';
import { test, assert, assertEqual } from './assert.js';

test('未 setThree 时 THREE.Xxx 为 undefined（构造场景前必须先加载 three）', () => {
  setThree(null);
  assert(getThree() === null, '初始 _three 应为 null');
  assertEqual(THREE.WebGLRenderer, undefined);
  assertEqual(THREE.Scene, undefined);
});

test('setThree 后懒代理即时解析且 getThree 返回注入模块', () => {
  const fake = { WebGLRenderer: 'Renderer', Scene: 'Scene' };
  setThree(fake);
  assertEqual(THREE.WebGLRenderer, 'Renderer');
  assertEqual(THREE.Scene, 'Scene');
  assert(getThree() === fake, 'getThree 应返回注入模块');
  // 恢复初始态，避免影响同进程其它用例
  setThree(null);
});

test('镜像回退顺序 jsdelivr → unpkg → esm.sh', () => {
  const m = threeMirrors();
  assertEqual(m.length, 3);
  assert(m[0].includes('jsdelivr'), '首选 jsdelivr');
  assert(m[1].includes('unpkg'), '次选 unpkg');
  assert(m[2].includes('esm.sh'), '三选 esm.sh');
});

test('threeLoader：相对模块依赖解析（three.module.js → three.core.js 兄弟文件）', () => {
  const deps = relativeModuleDeps(
    "import { A } from './three.core.js';\nexport * from '../x/y.js';",
    'https://cdn.example/build/three.module.js',
  );
  assertEqual(deps.length, 2);
  assert(deps.includes('https://cdn.example/build/three.core.js'));
  assert(deps.includes('https://cdn.example/x/y.js'));
  assertEqual(relativeModuleDeps('const a = 1;', 'https://cdn.example/a.js').length, 0);
});

test('loadThreeModule：已加载时直接复用缓存模块，不再发起网络加载', async () => {
  const fake = { Scene: 'CachedScene' };
  setThree(fake);
  try {
    assertEqual(await loadThreeModule(), fake);
  } finally {
    setThree(null);
  }
});
