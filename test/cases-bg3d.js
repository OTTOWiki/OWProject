/**
 * 3D 关卡舞台守卫（3D 唯一背景）。
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { SCENES3D } from '../js/bg3d/scenes/index.js';
import { paletteForMode } from '../js/bg3d/stage3d.js';
import { createPlayfieldBackground } from '../js/playfieldBg.js';
import { getAllBgModes } from '../js/bgModes.js';
import { test, assert, assertEqual, assertThrows } from './assert.js';

const MODES = getAllBgModes();
const isNode = typeof process !== 'undefined' && !!process.versions?.node;

test('3D 舞台：21 mode 全部有 builder', () => {
  assertEqual(MODES.length, 21);
  assertEqual(Object.keys(SCENES3D).length, MODES.length, '3D builder 数量');
  for (const mode of MODES) {
    assertEqual(typeof SCENES3D[mode], 'function', `${mode}: 缺 3D builder`);
  }
});

test('3D 舞台：paletteForMode 输出数值色、boss 可区分、未知 mode throw', () => {
  for (const mode of MODES) {
    const p = paletteForMode(mode);
    for (const key of ['skyTop', 'skyBot', 'ink', 'accent', 'accent2', 'glow', 'fog', 'ambient']) {
      assertEqual(typeof p[key], 'number', `${mode}.${key}`);
    }
    assert(p.ambient !== 0, `${mode}: ambient 不能纯黑`);
  }
  const midP = paletteForMode('s1_mid');
  const bossP = paletteForMode('s1_boss');
  assert(midP.skyTop !== bossP.skyTop || midP.accent !== bossP.accent, 'boss 调色应有升级');
  assertThrows(() => paletteForMode('__no_such_mode__'), '未知 mode 的调色必须 throw');
});

test('每个 mode 的印刷参数完整、有限，切场不共享可变配置', () => {
  for (const mode of MODES) {
    const { print } = paletteForMode(mode);
    for (const key of ['exposure', 'skyIntensity', 'contrast', 'vignette', 'grain', 'aberration']) {
      assert(Number.isFinite(print[key]) && print[key] >= 0, `${mode}.${key}`);
    }
    assert(print.exposure > 0 && print.contrast > 0 && print.vignette <= 1, mode);
    print.exposure = 0;
    assert(paletteForMode(mode).print.exposure > 0, mode);
  }
});

test('3D stage3d：模块可在 node 导入（THREE 懒加载）', () => {
  assertEqual(typeof paletteForMode, 'function');
});

test('3D 材质贴图：12 类真实 PBR 贴图齐全、非空且在预算内；Node 预载 reject', async () => {
  const { preloadMaterialTextures } = await import('../js/bg3d/materials.js');
  const kinds = [
    'wood', 'lacquer', 'stone', 'granite', 'metal', 'rust',
    'gold', 'asphalt', 'paper', 'ceramic', 'glass', 'fabric',
  ];
  let total = 0;
  for (const kind of kinds) {
    for (const map of ['albedo', 'normal', 'rough']) {
      const path = new URL(`../assets/bg/tex/${kind}-${map}.avif`, import.meta.url);
      assert(existsSync(path), `缺少贴图 assets/bg/tex/${kind}-${map}.avif`);
      const size = statSync(path).size;
      const head = readFileSync(path).subarray(0, 64);
      assert(size > 200, `${kind}-${map}.avif 过小（疑似损坏）: ${size}B`);
      assert(head.includes(Buffer.from('ftyp')) && head.includes(Buffer.from('avif')),
        `${kind}-${map}.avif 不是 AVIF: ${head.toString('latin1')}`);
      assert(size <= 80 * 1024, `${kind}-${map}.avif 超过单文件 80KB 预算: ${size}B`);
      total += size;
    }
  }
  assert(total <= 2.5 * 1024 * 1024, `贴图总量超过 2.5MB 预算: ${total}B`);
  if (isNode) {
    let rejected = false;
    try {
      await preloadMaterialTextures();
    } catch {
      rejected = true;
    }
    assert(rejected, 'Node 无 DOM 时 preloadMaterialTextures 必须 reject');
  }
});

test('3D 舞台层叠：2D 版面 canvas 不得有不透明 CSS 背景（否则遮住 #playfield-bg3d）', () => {
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  const m = /#playfield\s*\{([^}]*)\}/.exec(css);
  assert(m, 'css/style.css 缺少 #playfield 规则');
  const bg = /background\s*:\s*([^;]+);/.exec(m[1]);
  assert(bg, '#playfield 应显式声明 background');
  assert(/transparent|none|rgba\(0\s*,\s*0\s*,\s*0\s*,\s*0\)/.test(bg[1].trim()),
    `#playfield 背景必须透明，当前: ${bg[1].trim()}`);
});

test('3D 舞台运镜/过渡：相机分段推进、场景交叉淡化、外围双层底材存在', () => {
  const stage = readFileSync(new URL('../js/bg3d/stage3d.js', import.meta.url), 'utf8');
  assert(/FRAG_PRESENT/.test(stage), '缺少场景过渡 present pass');
  assert(/_applyCameraMotion/.test(stage) && /_motion/.test(stage), '缺少相机运镜');
  assert(/_transition/.test(stage), '缺少转场状态');
  const backdrop = readFileSync(new URL('../js/stageBackdrop.js', import.meta.url), 'utf8');
  assert(/stage-bg-next/.test(backdrop), 'UI 底材需双层交叉淡入');
  assert(/preloadStageBackdrops/.test(backdrop), '外围底材必须预载');
  assert(!/waiters|battle-print|rec\.failed/.test(backdrop), '外围底材不得保留加载失败兜底');
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  assert(/\.stage-bg-next\s*\{/.test(css), 'CSS 缺少 .stage-bg-next 层');
});

test('每关独立镜头导演：21 mode 全覆盖、实现互不相同、stage3d 使用导演系统', async () => {
  const mod = await import('../js/bg3d/cameraDirectors.js');
  assertEqual(typeof mod.makeCameraDirector, 'function');
  const modes = mod.cameraDirectorModes();
  assertEqual(modes.length, MODES.length, '导演数量');
  for (const m of MODES) assert(modes.includes(m), `缺少镜头导演: ${m}`);
  // 每关镜头必须是独立实现，不能 21 关共用同一函数
  const sources = new Set();
  for (const m of MODES) sources.add(mod.cameraDirectorSource(m));
  assert(sources.size >= MODES.length - 1, `镜头导演实现重复过多: ${sources.size}/${MODES.length}`);
  const src = readFileSync(new URL('../js/bg3d/stage3d.js', import.meta.url), 'utf8');
  assert(/makeCameraDirector/.test(src), 'stage3d 必须使用 per-mode 镜头导演');
  assert(!/const JOURNEY =/.test(src), '旧的统一 JOURNEY 模板应已移除');
  // 导演采样必须确定、可重复
  const d = mod.makeCameraDirector('a4_mid', 'a4');
  const s1 = d.sample({ u: 0.4, t: 12, boss: false, stage: 'a4' });
  const s2 = d.sample({ u: 0.4, t: 12, boss: false, stage: 'a4' });
  assertEqual(JSON.stringify(s1), JSON.stringify(s2));
  assertEqual(typeof s1.z, 'number');
});

test('镜头导演 u>1 必须保持抵达状态（不得无限前飞）', async () => {
  const mod = await import('../js/bg3d/cameraDirectors.js');
  for (const mode of mod.cameraDirectorModes()) {
    const d = mod.makeCameraDirector(mode);
    const at1 = d.sample({ u: 1, t: 0, boss: /_boss$/.test(mode), stage: mode.split('_')[0] });
    const at6 = d.sample({ u: 6, t: 0, boss: /_boss$/.test(mode), stage: mode.split('_')[0] });
    for (const key of ['z', 'x', 'y', 'lookX', 'lookY', 'fov', 'roll', 'gain']) {
      assert(Number.isFinite(at6[key]), `${mode} ${key} 非有限数: ${at6[key]}`);
    }
    assert(Math.abs(at6.z - at1.z) < 1e-6, `${mode} u>1 后相机仍在推进: z ${at1.z} -> ${at6.z}`);
  }
});

/** 假 3D 实现：可配置 setMode/update/draw 抛错与 context 事件。 */
function makeFake3d(opts = {}) {
  const fake = {
    sceneReady: false,
    disposed: 0,
    onContextLost: null,
    onContextRestored: null,
    onError: null,
    forceContextLossCalls: 0,
    renderer: { forceContextLoss() { fake.forceContextLossCalls += 1; } },
    setMode(mode) {
      fake.mode = mode;
      if (opts.setModeThrows) throw new Error('setMode boom');
      fake.sceneReady = true;
    },
    update() { if (opts.updateThrows) throw new Error('update boom'); },
    draw() { if (opts.drawThrows) throw new Error('draw boom'); },
    dispose() { fake.disposed += 1; },
  };
  return fake;
}

test('包装层：setMode 失败 → failed + onError 一次，之后所有方法 no-op（不回退 2D）', () => {
  let notified = 0;
  const fake = makeFake3d({ setModeThrows: true });
  const canvas = { style: {}, remove() { throw new Error('不得移除画布'); } };
  const bg = createPlayfieldBackground(canvas, { create3D: () => fake });
  bg.onError = () => { notified += 1; };
  bg.warmup('s1_mid');
  assertEqual(bg.failed, true, '构建失败必须进入 failed 态');
  assert(bg.error instanceof Error, 'failed 态需保留错误对象');
  assertEqual(notified, 1, 'onError 只回调一次');
  bg.setMode('s2_boss');
  bg.update(1 / 60);
  bg.draw();
  assertEqual(notified, 1, 'failed 后不得重复 onError');
  assertEqual(bg.sceneReady, false);
});

for (const method of ['update', 'draw']) {
  test(`包装层：运行期 ${method} 抛错 → failed + onError 一次`, () => {
    let notified = 0;
    const fake = makeFake3d({ [`${method}Throws`]: true });
    const bg = createPlayfieldBackground({}, { create3D: () => fake });
    bg.onError = () => { notified += 1; };
    bg.warmup('s1_mid');
    assertEqual(bg.failed, false);
    bg[method](1 / 60);
    assertEqual(bg.failed, true);
    bg.draw();
    bg.update(1 / 60);
    assertEqual(notified, 1);
    assertEqual(fake.disposed, 1);
    assertEqual(fake.forceContextLossCalls, 0);
  });
}

test('包装层：3D 构造失败（WebGL 不可用等）→ failed + onError，不抛给主循环', () => {
  let notified = 0;
  const bg = createPlayfieldBackground({ style: {} }, {
    create3D: () => { throw new Error('WebGL context 创建失败'); },
  });
  bg.onError = () => { notified += 1; };
  bg.warmup('s1_mid');
  assertEqual(bg.failed, true, '构造失败必须进入 failed 态');
  assertEqual(notified, 1, '构造失败必须上报一次');
  bg.setMode('s2_boss');
  bg.update(1 / 60);
  bg.draw();
  bg.retry();
  assertEqual(notified, 2, 'retry 再次构造失败应再次上报');
});

test('包装层：context lost 恢复窗口内 restored 不失败；超时上报（不卸载画布）', async () => {
  let notified = 0;
  let removed = 0;
  const fake = makeFake3d();
  const canvas = { style: {}, remove() { removed += 1; } };
  const bg = createPlayfieldBackground(canvas, { create3D: () => fake });
  bg._contextRestoreWaitMs = 20;
  bg.onError = () => { notified += 1; };
  bg.warmup('s1_mid');
  fake.onContextLost();
  assertEqual(bg.failed, false, 'context lost 后应先等恢复窗口');
  fake.onContextRestored();
  await new Promise((r) => setTimeout(r, 40));
  assertEqual(bg.failed, false, 'restored 在窗口内到达则不失败');
  fake.onContextLost();
  await new Promise((r) => setTimeout(r, 40));
  assertEqual(bg.failed, true, '恢复超时必须上报失败');
  assertEqual(notified, 1, '重试前只回调一次');
  assertEqual(removed, 0, '失败不得移除 3D 画布');
  assertEqual(fake.forceContextLossCalls, 0, '失败不得主动丢弃上下文');
});

for (const phase of ['warmup', 'setMode', 'restore']) {
  test(`包装层：${phase} 未抛错但场景未就绪，只通知一次；重试隔离旧回调`, () => {
    const first = makeFake3d();
    const second = makeFake3d();
    const pending = [first, second];
    const bg = createPlayfieldBackground({}, { create3D: () => pending.shift() });
    const errors = [];
    bg.onError = (err) => errors.push(err);
    let staleError;
    let staleRestore;
    const build = first.setMode;
    first.setMode = (mode) => {
      build(mode);
      staleError = first.onError;
      staleRestore = first.onContextRestored;
      if (mode === 'b6_boss' && phase !== 'restore') first.sceneReady = false;
    };
    bg.warmup(phase === 'setMode' ? 'patrol' : 'b6_boss');
    if (phase === 'setMode') bg.setMode('b6_boss');
    if (phase === 'restore') {
      first.onContextLost();
      first.sceneReady = false;
      first.onContextRestored();
    }
    assert(bg.failed && !bg.sceneReady);
    assertEqual(errors.length, 1);
    assert(errors[0].message.includes('b6_boss'));
    assertEqual(first.disposed, 1);
    bg.retry();
    staleError(new Error('旧舞台的错误'));
    staleRestore();
    assert(bg.sceneReady && !bg.failed);
    assertEqual(errors.length, 1);
    assertEqual(second.mode, 'b6_boss');
    assertEqual(second.disposed, 0);
    bg.dispose();
  });
}

test('EX 镜头不得出现逐帧跳变（抽搐回归守卫）', async () => {
  const mod = await import('../js/bg3d/cameraDirectors.js');
  for (const mode of ['ex_mid', 'ex_boss']) {
    const d = mod.makeCameraDirector(mode, 'ex');
    const fps = 60;
    let prev = null;
    let maxDX = 0;
    let maxDF = 0;
    let maxDR = 0;
    for (let i = 0; i <= fps * 12; i++) {
      const t = i / fps;
      const s = d.sample({ u: t / d.dur, t, boss: /_boss$/.test(mode), stage: 'ex' });
      if (prev) {
        maxDX = Math.max(maxDX, Math.abs(s.lookX - prev.lookX));
        maxDF = Math.max(maxDF, Math.abs(s.fov - prev.fov));
        maxDR = Math.max(maxDR, Math.abs(s.roll - prev.roll));
      }
      prev = s;
    }
    assert(maxDX < 0.5, `${mode} lookX 逐帧跳变过大: ${maxDX.toFixed(3)}`);
    assert(maxDF < 0.3, `${mode} fov 逐帧跳变过大: ${maxDF.toFixed(3)}`);
    assert(maxDR < 0.004, `${mode} roll 逐帧跳变过大: ${maxDR.toFixed(4)}`);
  }
});

test('无限世界：ambient 跟随镜头、景物越过回收、巡航不停留（纯函数）', async () => {
  const { applyWorldFollow, postArrivalCruise } = await import('../js/bg3d/stage3d.js');
  const water = { position: { z: -100 }, userData: { ambient: true } };
  const torii = { position: { z: -10 }, userData: { recyclable: true } };
  const far = { position: { z: -120 }, userData: { recyclable: true } };
  const root = [water, torii, far];
  const r = applyWorldFollow(root, -30, 0);
  assertEqual(r.dz, -30);
  assertEqual(water.position.z, -130, 'ambient 应随镜头平移保持相对位置');
  assertEqual(torii.position.z, -160, '越过的景物应回收到前方 150 单位');
  assertEqual(far.position.z, -120, '前方景物不应回收');
  const first = applyWorldFollow(root, -30, null);
  assertEqual(first.dz, 0);
  assertEqual(postArrivalCruise(-1), 0);
  const c1 = postArrivalCruise(0);
  const c2 = postArrivalCruise(10);
  assertEqual(c1, 0);
  assert(c2 > c1, '抵达后仍应持续巡航');
  assert(postArrivalCruise(20) > postArrivalCruise(10), '巡航距离应继续增长');
});

test('道中过开场节拍后持续前进，巡航接点及长途运镜连续', async () => {
  const { makeCameraDirector, cameraDirectorModes } = await import('../js/bg3d/cameraDirectors.js');
  for (const mode of cameraDirectorModes().filter((m) => !m.endsWith('_boss'))) {
    const director = makeCameraDirector(mode);
    const pose = (t) => {
      const frame = director.sample({ t, u: t / director.dur });
      frame.z -= director.cruise(Math.max(0, t - director.dur));
      return frame;
    };
    let last = pose(0);
    for (let i = 1; i <= 120 * 60; i++) {
      const now = pose(i / 60);
      assert(now.z < last.z, mode + ' 道中出现倒退或停步');
      for (const key of ['x', 'y', 'z', 'lookX', 'lookY', 'fov', 'roll']) {
        assert(Math.abs(now[key] - last[key]) < (key === 'roll' ? 0.004 : 0.5), mode + ' 跳变 ' + key);
      }
      last = now;
    }
  }
});
