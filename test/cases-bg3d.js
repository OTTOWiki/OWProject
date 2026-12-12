/**
 * 3D 关卡舞台守卫（3D 唯一背景）。
 *
 * 覆盖：
 * - 21 mode 都有 3D builder 与镜头导演；调色板数值化；
 * - 场景源码确定性（无 Math.random / Date.now）、无裸 THREE / 旧 Lambert；
 * - 源码级禁止静默降级：无 _postOk 直出、无 runtimeOptions/URL 降级参数、
 *   无 plate/材质缺失跳过、无 refresh 晚到补建、无 2D 回退；
 * - 包装层失败语义：构造/运行期异常 → failed + onError 一次，之后 no-op；
 *   context lost 恢复窗口内恢复不失败、超时上报（不卸载画布/不丢上下文）；retry 可重建；
 * - 真实 PBR 贴图 36 张存在、预算内，Node 无 DOM 时预载明确 reject。
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { SCENES3D } from '../js/bg3d/scenes/index.js';
import { paletteForMode } from '../js/bg3d/stage3d.js';
import { createPlayfieldBackground } from '../js/playfieldBg.js';
import { getAllBgModes } from '../js/bgModes.js';
import { test, assert, assertEqual, assertThrows } from './assert.js';

const MODES = getAllBgModes();
const isNode = typeof process !== 'undefined' && !!process.versions?.node;
const SCENE_FILES = ['s1', 's2', 's3', 'patrol', 'a4', 'a5', 'a6', 'b4', 'b5', 'b6', 'ex', '_atmo'];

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

test('3D 场景源码：确定性（无 Math.random / Date.now）', () => {
  for (const f of SCENE_FILES) {
    const src = readFileSync(new URL(`../js/bg3d/scenes/${f}.js`, import.meta.url), 'utf8');
    assert(!/Math\.random\s*\(/.test(src), `${f}.js 不允许 Math.random`);
    assert(!/Date\.now\s*\(/.test(src), `${f}.js 不允许 Date.now`);
  }
});

test('3D stage3d：模块可在 node 导入（THREE 懒加载）', () => {
  assertEqual(typeof paletteForMode, 'function');
});

test('3D 超写实升级：场景源码不得裸用 THREE（必须 ctx.THREE），且不使用旧 Lambert API', () => {
  const files = ['s1', 's2', 's3', 'patrol', 'a4', 'a5', 'a6', 'b4', 'b5', 'b6', 'ex'];
  for (const f of files) {
    const src = readFileSync(new URL(`../js/bg3d/scenes/${f}.js`, import.meta.url), 'utf8');
    // 允许 `const THREE = ctx.THREE` 的局部别名；否则必须使用 ctx.THREE
    const hasAlias = /const\s+THREE\s*=\s*ctx\.THREE/.test(src);
    if (!hasAlias) {
      const bare = /(^|[^.\w])THREE\s*\./m.test(src);
      assert(!bare, `${f}.js: 必须使用 ctx.THREE，而不是裸 THREE`);
    }
    assert(!/new\s+ctx\.THREE\.MeshLambertMaterial/.test(src), `${f}.js: 使用 PBR 材质，不要 Lambert`);
  }
});

test('3D 无静默降级：源码守卫（无直出/URL 降级参数/晚到补建/2D 回退/缺失跳过）', () => {
  const stage = readFileSync(new URL('../js/bg3d/stage3d.js', import.meta.url), 'utf8');
  for (const banned of [
    '_postOk', 'runtimeOptions', 'bgpost', 'bgscale', 'bgshadow',
    '_fallback2d', 'materialTexturesPending', '_plateMissing', 'refresh(',
    'console.warn(\'[bg3d] scene failed',
  ]) {
    assert(!stage.includes(banned), `stage3d.js 不得再含降级路径: ${banned}`);
  }
  assert(/bgrender=0/.test(stage), 'stage3d 需保留仅测试/诊断的 ?bgrender=0 开关');
  assert(/throw/.test(stage), 'stage3d 失败必须 throw/上报');
  const kit = readFileSync(new URL('../js/bg3d/kit.js', import.meta.url), 'utf8');
  assert(!/materialTexturesPending/.test(kit), 'kit 不得再有贴图 pending 晚到重建');
  assert(!/streakNoise|grayTexture/.test(kit), 'kit 不得再保留 12 类程序化 albedo/rough 生成器');
  assert(/未预载/.test(kit), 'kit 材质/plate 缺失必须 throw');
  for (const f of ['a4', 'a5', 'a6', 's1', '_atmo']) {
    const src = readFileSync(new URL(`../js/bg3d/scenes/${f}.js`, import.meta.url), 'utf8');
    assert(!/if \(!tex\) (continue|return)/.test(src), `${f}.js 不得静默跳过缺失 plate/材质`);
  }
  assert(!existsSync(new URL('../js/bg3d/scenes/_stub3d.js', import.meta.url)), '_stub3d.js 应作为死代码删除');
  const pb = readFileSync(new URL('../js/playfieldBg.js', import.meta.url), 'utf8');
  for (const banned of ['BackgroundRenderer', '_fallback2d', 'bg2d=1', 'forceContextLoss']) {
    assert(!pb.includes(banned), `playfieldBg.js 不得再含 2D 回退/弃上下文: ${banned}`);
  }
});

test('3D 超写实舞台：后处理管线与 PBR 环境 API 存在', async () => {
  const stage = await import('../js/bg3d/stage3d.js');
  assertEqual(typeof stage.PlayfieldStage3D, 'function');
  const kit = await import('../js/bg3d/kit.js');
  for (const name of [
    'pbr', 'glass', 'emissive', 'environment', 'materialTextureSet',
    'waterFloor', 'volumetricBeam', 'mistSheet', 'moon', 'skyEye',
    'floatingRocks', 'coinField', 'shardField', 'curtain', 'artPanel', 'giantSeal',
    'hangingLights', 'hexLattice', 'points', 'updatePoints', 'preloadMaterialTextures',
  ]) {
    assertEqual(typeof kit[name], 'function', `kit.${name}`);
  }
  assert(!('materialTexturesPending' in kit), 'kit 不得再导出 materialTexturesPending');
  const src = readFileSync(new URL('../js/bg3d/stage3d.js', import.meta.url), 'utf8');
  assert(/FRAG_PRESENT/.test(src), '缺少场景过渡 present pass');
  assert(/_capturePrev/.test(src) && /_prevOutRT/.test(src), '缺少旧画面快照捕获');
  assert(/_initPost\(\)/.test(src), '后处理必须无条件初始化（失败=构建失败）');
});

test('3D 材质贴图：12 类真实 PBR 贴图齐全、非空且在预算内；Node 预载 reject', async () => {
  const kit = await import('../js/bg3d/kit.js');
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
      await kit.preloadMaterialTextures();
    } catch {
      rejected = true;
    }
    assert(rejected, 'Node 无 DOM 时 preloadMaterialTextures 必须 reject');
  }
  const pb = readFileSync(new URL('../js/playfieldBg.js', import.meta.url), 'utf8');
  assert(/preloadMaterialTextures/.test(pb), 'preloadPlayfieldBg 必须预载真实 PBR 贴图');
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
    setMode() {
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
  // 之后所有方法 no-op 且不再抛错/重复回调
  bg.setMode('s2_boss');
  bg.update(1 / 60);
  bg.draw();
  assertEqual(notified, 1, 'failed 后不得重复 onError');
  assertEqual(bg.sceneReady, false);
});

test('包装层：运行期 update/draw 抛错 → failed + onError（不直出、不回退）', () => {
  let notified = 0;
  const fake = makeFake3d({ drawThrows: true });
  const bg = createPlayfieldBackground({ style: {} }, { create3D: () => fake });
  bg.onError = () => { notified += 1; };
  bg.warmup('s1_mid');
  assertEqual(bg.failed, false);
  bg.draw();
  assertEqual(bg.failed, true, 'draw 抛错必须失败');
  assertEqual(notified, 1);
  bg.draw();
  bg.update(1 / 60);
  assertEqual(notified, 1, '失败后不得再次回调');
  assertEqual(fake.disposed, 1, '失败时应销毁 3D 实现');
  assertEqual(fake.forceContextLossCalls, 0, '失败不得主动丢弃 WebGL 上下文');
});

test('包装层：3D 构造失败（WebGL 不可用等）→ failed + onError，不抛给主循环', () => {
  let notified = 0;
  const bg = createPlayfieldBackground({ style: {} }, {
    create3D: () => { throw new Error('WebGL context 创建失败'); },
  });
  bg.onError = () => { notified += 1; };
  bg.warmup('s1_mid');
  assertEqual(bg.failed, true, '构造失败必须进入 failed 态');
  assertEqual(notified, 1, '构造失败必须上报一次');
  // 后续 API 不抛错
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
  // 1) 窗口内恢复 → 不失败
  fake.onContextLost();
  assertEqual(bg.failed, false, 'context lost 后应先等恢复窗口');
  fake.onContextRestored();
  await new Promise((r) => setTimeout(r, 40));
  assertEqual(bg.failed, false, 'restored 在窗口内到达则不失败');
  // 2) 超时未恢复 → 上报
  fake.onContextLost();
  await new Promise((r) => setTimeout(r, 40));
  assertEqual(bg.failed, true, '恢复超时必须上报失败');
  assertEqual(notified, 1, '重试前只回调一次');
  assertEqual(removed, 0, '失败不得移除 3D 画布');
  assertEqual(fake.forceContextLossCalls, 0, '失败不得主动丢弃上下文');
});

test('包装层：retry 重建当前 mode；无 2D 回退工厂', () => {
  const failing = makeFake3d({ setModeThrows: true });
  let created = 0;
  const bg = createPlayfieldBackground({ style: {} }, {
    create3D: () => { created += 1; return failing; },
  });
  let notified = 0;
  bg.onError = () => { notified += 1; };
  bg.warmup('s1_mid');
  assertEqual(bg.failed, true);
  // 重试：工厂返回新的可用实现
  const good = makeFake3d();
  bg._factories.create3D = () => { created += 1; return good; };
  bg.retry();
  assertEqual(bg.failed, false, 'retry 后应清失败态');
  assertEqual(bg.sceneReady, true, 'retry 应重建并 ready');
  assertEqual(created, 2, 'retry 应新建 3D 实现');
  assert(bg._mode === 's1_mid', 'retry 应重建当前 mode');
  assert(!('_make2d' in bg), '包装层不得再有 2D 回退实现');
  void notified;
});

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

test('s1 水面高光参数已收敛（避免无意义闪光回归）', () => {
  const src = readFileSync(new URL('../js/bg3d/scenes/s1.js', import.meta.url), 'utf8');
  const m = /waterFloor\(\{([\s\S]*?)\}\)/.exec(src);
  assert(m, 's1 缺少 waterFloor 调用');
  const body = m[1];
  const ns = /normalScale:\s*([0-9.]+)/.exec(body);
  const rough = /roughness:\s*([0-9.]+)/.exec(body);
  const env = /envMapIntensity:\s*([0-9.]+)/.exec(body);
  assert(ns && Number(ns[1]) <= 0.5, 's1 水面 normalScale 需 ≤0.5');
  assert(rough && Number(rough[1]) >= 0.18, 's1 水面 roughness 需 ≥0.18');
  assert(env && Number(env[1]) <= 0.6, 's1 水面 envMapIntensity 需 ≤0.6');
});

test('s1/b4 镜头首 10s 推进里程下限（修“速度过慢”）', async () => {
  const mod = await import('../js/bg3d/cameraDirectors.js');
  const limits = { s1_mid: -7, s1_boss: -14, b4_mid: -9, b4_boss: -17 };
  for (const [mode, limit] of Object.entries(limits)) {
    const d = mod.makeCameraDirector(mode, mode.split('_')[0]);
    const s = d.sample({ u: 10 / d.dur, t: 10, boss: /_boss$/.test(mode), stage: mode.split('_')[0] });
    assert(s.z <= limit, `${mode} 首 10s 推进不足: z=${s.z.toFixed(2)}（应 ≤ ${limit}）`);
  }
});

test('全部关卡水面高光参数安全（防 s1 式无意义闪光回归）', () => {
  const kit = readFileSync(new URL('../js/bg3d/kit.js', import.meta.url), 'utf8');
  assert(/normalScale = Math\.min\(0\.5/.test(kit), 'waterFloor 缺少 normalScale 安全上限');
  assert(/roughness = Math\.max\(0\.18/.test(kit), 'waterFloor 缺少 roughness 安全下限');
  const files = ['s1', 's2', 's3', 'patrol', 'a4', 'a5', 'a6', 'b4', 'b5', 'b6', 'ex'];
  for (const f of files) {
    const src = readFileSync(new URL(`../js/bg3d/scenes/${f}.js`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/waterFloor\(\{([\s\S]*?)\}\)\)/g)) {
      const body = m[1];
      const ns = /normalScale:\s*([^,\n]+)/.exec(body);
      const rough = /roughness:\s*([^,\n]+)/.exec(body);
      if (ns) {
        for (const num of ns[1].match(/[0-9]+(?:\.[0-9]+)?/g) || []) {
          assert(Number(num) <= 0.5, `${f} 水面 normalScale 过大: ${ns[1]}`);
        }
      }
      if (rough) {
        for (const num of rough[1].match(/[0-9]+(?:\.[0-9]+)?/g) || []) {
          assert(Number(num) >= 0.18, `${f} 水面 roughness 过小: ${rough[1]}`);
        }
      }
    }
  }
});

test('渲染资源生命周期：阴影/PMREM/共享纹理已接线', () => {
  const stage = readFileSync(new URL('../js/bg3d/stage3d.js', import.meta.url), 'utf8');
  assert(/l\.shadow\?\.dispose/.test(stage), '重建场景需释放灯光阴影贴图');
  assert(/environmentIntensity = 1/.test(stage), '_clear 需重置环境强度');
  assert(/K\.clearKitTextureCache/.test(stage), 'dispose 需释放 kit 共享纹理缓存');
  assert(/disposeTextures/.test(stage), '需释放场景专属 CanvasTexture');
  assert(/onContextRestored\?\.?\(\)/.test(stage), '需上报 context restored 供恢复窗口取消');
  const kit = readFileSync(new URL('../js/bg3d/kit.js', import.meta.url), 'utf8');
  assert(/rec = \{ envMap: rt\.texture, background: equirect, rt \}/.test(kit), 'PMREM 缓存需保留 RT');
  assert(/old\?\.rt\?\.dispose/.test(kit), 'IBL 淘汰需 dispose RT');
  assert(/g\.userData\.disposeTextures/.test(kit) && /m\.userData\.disposeTextures/.test(kit),
    'eye/giantSeal 纹理需登记释放');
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
