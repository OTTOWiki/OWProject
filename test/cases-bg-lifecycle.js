/** CLI：真实构图与舞台生命周期；替代 WebGL、图片网络与离屏 canvas。 */
import { test, assert, assertEqual, assertThrows } from './assert.js';
import { fakeCanvas, withBackgroundHost } from './bg-fixture.js';
import { PlayfieldStage3D } from '../js/bg3d/stage3d.js';
import {
  cropTexture, materialTextureSet, matTexture, plateTexture, preloadMaterialTextures,
} from '../js/bg3d/materials.js';
import { waterFloor } from '../js/bg3d/geometry.js';
import { getAllBgModes, PLAYFIELD_BG_TEX } from '../js/bgModes.js';
import { createPlayfieldBackground, preloadPlayfieldBg } from '../js/playfieldBg.js';

function findNodes(stage, matches) {
  const nodes = [];
  stage.root.traverse((node) => { if (matches(node)) nodes.push(node); });
  return nodes;
}

test('3D 舞台：A4 实例缓冲逐轮释放，裁片以外的共享贴图保留至舞台释放', () => withBackgroundHost((host) => {
  const canvas = fakeCanvas();
  const stage = new PlayfieldStage3D(canvas);
  const gold = materialTextureSet('gold');
  const instances = [];
  const plate = plateTexture('a4_mid');
  let last = [];
  let crop;
  try {
    for (const mode of ['a4_mid', 'a4_boss', 'a4_mid', 'a4_boss']) {
      stage.setMode(mode, { transition: false });
      assert(stage.sceneReady, mode);
      if (crop) assertEqual(crop.disposals, 1, '旧场景裁片');
      crop = findNodes(stage, (node) => node.userData.cloth)[0].material.map;
      assert(crop !== plate && crop.image === plate.image);
      assertEqual(plate.disposals, 0);
      for (const mesh of last) {
        assertEqual(mesh.disposals, 1, '实例缓冲');
        assertEqual(mesh.geometry.disposals, 1);
        assertEqual(mesh.material.disposals, 1);
      }
      last = findNodes(stage, (node) => node.isInstancedMesh);
      assert(last.length > 0, `${mode}: 应有实例缓冲`);
      instances.push(...last);
      assert(last.every((mesh) => mesh.material.map === gold.map));
      assertEqual(gold.map.disposals, 0);
      assertEqual(gold.normalMap.disposals, 0);
      assertEqual(gold.roughnessMap.disposals, 0);
    }
    const floor = waterFloor({ normalScale: 2, roughness: 0 });
    stage.root.add(floor);
    assert(Number.isFinite(floor.material.normalScale.x)
      && floor.material.normalScale.x > 0 && floor.material.normalScale.x <= 1,
    '水面 normalScale 必须收敛到 (0,1]');
    assert(Number.isFinite(floor.material.roughness)
      && floor.material.roughness > 0 && floor.material.roughness <= 1,
    '水面 roughness 必须收敛到 (0,1]');
    const shadow = stage.lights.find((light) => light.castShadow).shadow;
    const pointMap = findNodes(stage, (node) => node.isPoints)[0].material.map;
    stage.dispose();
    stage.dispose();
    assertEqual(shadow.disposals, 1);
    assert(instances.every((mesh) => mesh.disposals === 1));
    assertEqual(gold.normalMap.disposals, 1);
    assertEqual(pointMap.disposals, 1);
    assertEqual(plate.disposals, 1);
    assertEqual(crop.disposals, 1);
    assert(host.targets.every((rt) => rt.disposals === 1));
    assertEqual(canvas.listeners.size, 0);
    assertEqual(stage.renderer.disposals, 1);
    assertEqual(host.environmentMaps.length, 2);
    assert(host.environmentMaps.every((rt) => rt.disposals === 1));
  } finally {
    stage.dispose();
  }
}));

test('巡查塔内外光束每步更新一次，换场后旧光束停止；21 个真实 builder 均能产出场景', () => withBackgroundHost((host) => {
  const stage = new PlayfieldStage3D(fakeCanvas());
  try {
    stage.setMode('patrol', { transition: false });
    assert(stage.sceneReady);
    const beams = findNodes(stage, (node) => node.userData.beam);
    assert(beams.some((node) => node.parent !== stage.root), '巡查塔应有嵌套光束');
    const writes = new Map();
    for (const node of beams) {
      writes.set(node, []);
      node.material.uniforms.uTime = { set value(t) { writes.get(node).push(t); } };
    }
    stage.update(0.25);
    stage.update(0.25);
    for (const times of writes.values()) {
      assertEqual(times.length, 2, '每条光束每步恰好更新一次');
      assert(times[1] > times[0], '光束时间应随 update 单调推进');
    }
    stage.scene.environmentIntensity = 0.2;
    const iris = findNodes(stage, (node) => node.userData.disposeTextures)[0].userData.disposeTextures[0];
    for (const mode of getAllBgModes()) {
      if (mode === 'patrol') continue;
      stage.setMode(mode, { transition: false });
      assert(stage.sceneReady && stage.root.children.some((node) => node.material), mode);
      assertEqual(stage.scene.backgroundIntensity, stage.palette.print.skyIntensity, `${mode}: 天光强度`);
      assertEqual(stage._compositeMat.uniforms.uExposure.value, stage.palette.print.exposure, `${mode}: 全幅曝光`);
      const envIntensity = stage.scene.environmentIntensity;
      assert(Number.isFinite(envIntensity) && envIntensity >= 0 && envIntensity <= 10,
        `${mode}: environmentIntensity 必须为合理有限值`);
      stage.update(1 / 60);
    }
    for (const times of writes.values()) assertEqual(times.length, 2, '旧光束不能继续更新');
    assertEqual(iris.disposals, 1);
    assertEqual(host.environmentMaps[0].disposals, 1, '淘汰的环境 RT 要释放');
  } finally {
    stage.dispose();
  }
}));

test('场景时钟独立，动画读取本帧镜头，跨场不继承上一关参数', () => withBackgroundHost(() => {
  const stage = new PlayfieldStage3D(fakeCanvas());
  try {
    stage.setMode('s1_mid', { transition: false });
    stage.update(9);
    assert(stage.specials.water[0].material.normalMap.offset.x > 0);
    stage.setMode('a5_mid', { transition: false });
    assertEqual(stage.specials.water[0].material.normalMap.offset.x, 0);
    assertEqual(stage._compositeMat.uniforms.uTime.value, 0);
    const initial = stage._motion.director.sample({ u: 0, t: 0, boss: false, stage: stage.stage, palette: stage.palette });
    assertEqual(stage.camera.position.x, initial.x);
    assertEqual(stage.camera.fov, initial.fov);
    const frames = [];
    stage._makeCtx().updater((dt, t) => frames.push([t, stage.camera.position.x, stage.camera.position.z]));
    for (const dt of [0, 0.25, 0.75]) {
      stage.update(dt);
      const [time, x, z] = frames.at(-1);
      assertEqual(time, stage._motion.t);
      assertEqual(x, stage.camera.position.x);
      assertEqual(z, stage.camera.position.z);
    }
    assertEqual(frames[0][0], 0);
    stage.setMode('a5_mid', { transition: false });
    assertEqual(stage.t, 1, '同场续章不能重启时钟');
    const uniforms = stage._compositeMat.uniforms;
    assertEqual(uniforms.uExposure.value, stage.palette.print.exposure);
    assertEqual(uniforms.uCA.value, stage.palette.print.aberration);
  } finally {
    stage.dispose();
  }
}));

test('后处理构造中断：释放已分配目标和 renderer，随后仍可重建', () => withBackgroundHost((host) => {
  const canvas = fakeCanvas();
  host.failTarget = 3;
  const bg = createPlayfieldBackground(canvas);
  const errors = [];
  bg.onError = (err) => errors.push(err.message);
  try {
    bg.warmup('patrol');
    assertEqual(errors.join(), 'render target');
    assert(host.targets.every((rt) => rt.disposals === 1));
    assertEqual(host.renderers[0].disposals, 1);
    assertEqual(canvas.listeners.size, 0);
    host.failTarget = null;
    bg.retry();
    assert(bg.sceneReady);
  } finally {
    bg.dispose();
  }
}));

test('上下文失效期间切章只记录目标，恢复只构建当前模式；裁片重建异常仅上报一次', () => withBackgroundHost((host) => {
  const canvas = fakeCanvas();
  const errors = [];
  let stage;
  const bg = createPlayfieldBackground(canvas, { create3D: () => (stage = new PlayfieldStage3D(canvas)) });
  bg.onError = (err) => errors.push(err.message);
  const lose = () => canvas.listeners.get('webglcontextlost')({ preventDefault() {} });
  const restore = () => canvas.listeners.get('webglcontextrestored')();
  try {
    bg.warmup('patrol');
    lose();
    bg.setMode('s1_boss');
    bg.setMode('a4_boss');
    assertEqual(bg.sceneReady, false);
    assertEqual(host.environmentMaps.length, 1);
    restore();
    assert(bg.sceneReady && !bg.failed);
    assertEqual(host.environmentMaps.length, 2);
    assertEqual(host.environmentMaps[0].disposals, 1);
    assertEqual(stage.mode, 'a4_boss');
    const coins = findNodes(stage, (node) => node.isInstancedMesh);
    assertEqual(coins.length, 3);
    lose();
    host.failCrop = true;
    restore();
    assert(bg.failed && !bg.sceneReady);
    assertEqual(errors.join(), 'plate clone');
    assert(coins.every((node) => node.disposals === 1));
    assertEqual(canvas.listeners.size, 0);
    assertEqual(stage.renderer.disposals, 1);
  } finally {
    bg.dispose();
  }
}));

test('预载部分失败：拒绝启动、残缺通道和未到裁片不可用，迟到的成功也不能恢复失败舞台', () => withBackgroundHost(async ({ requests }) => {
  const owner = createPlayfieldBackground(fakeCanvas());
  const errors = [];
  owner.onError = (err) => errors.push(err);
  const path = PLAYFIELD_BG_TEX.a4_mid;
  const failed = ['assets/bg/tex/fabric-normal.avif', 'assets/bg/mat/washi.avif', PLAYFIELD_BG_TEX.ex_mid];
  try {
    const result = preloadPlayfieldBg().catch((err) => err);
    for (const [key, img] of requests) {
      if (failed.includes(key)) img.onerror();
      else if (key !== path) img.onload();
    }
    assert((await result) instanceof Error);
    assertThrows(() => materialTextureSet('fabric'));
    assertThrows(() => matTexture('washi'));
    assertThrows(() => plateTexture('ex_boss'));
    assertThrows(() => cropTexture(null, 0, 0, 1, 1));
    assertThrows(() => plateTexture('a4_boss'));
    const next = preloadPlayfieldBg();
    for (const key of failed) requests.get(key).onload();
    await preloadMaterialTextures();
    owner.warmup('a4_mid');
    assert(owner.failed && !owner.sceneReady);
    assertEqual(errors.length, 1);
    assert(errors[0].message.includes(path), '未到裁片必须上报绘卷路径');
    requests.get(path).onload();
    await next;
    assert(materialTextureSet('fabric').photo);
    assert(owner.failed && !owner.sceneReady, '预载完成不自动复活已失败的舞台');
    owner.retry();
    assert(owner.sceneReady);
    assertEqual(errors.length, 1);
  } finally {
    owner.dispose();
  }
}, { preload: false }));

test('道中镜头跨章连续，中 Boss 放缓，击破后恢复穿越，暂停不漂移', () => withBackgroundHost(() => {
  const stage = new PlayfieldStage3D(fakeCanvas());
  try {
    const enter = (phase) => {
      const z = stage.camera.position.z;
      const t = stage.t;
      stage.setMode('s3_mid', { transition: false, phase });
      stage.update(0);
      assertEqual(stage.t, t);
      assertEqual(stage.camera.position.z, z);
    };
    const advance = () => {
      const z = stage.camera.position.z;
      for (let i = 0; i < 480; i++) stage.update(1 / 60);
      return z - stage.camera.position.z;
    };
    stage.setMode('s3_mid', { transition: false, phase: 'mid' });
    stage.update(stage._motion.dur);
    const travel = advance();
    enter('midboss');
    const duel = advance();
    assert(duel > 0 && duel < travel, '中 Boss 应收稳且仍在向前');
    enter('pursuit');
    assert(advance() > duel, '道中后半应重新起速');
    enter('approach');
    assert(advance() > 0);
    stage.setMode('s3_boss', { transition: false, phase: 'boss' });
    assertEqual(stage._motion.t, 0);
    assertEqual(stage.t, 0);
  } finally {
    stage.dispose();
  }
}));
