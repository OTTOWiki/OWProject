/**
 * 构图：中心 60% 留低对比的血水纵深，亮光/巨轮在两侧与近景边缘。
 */
const TAU = Math.PI * 2;

function mixHex(a, b, t) {
  const ar = (a >> 16) & 255; const ag = (a >> 8) & 255; const ab = a & 255;
  const br = (b >> 16) & 255; const bg = (b >> 8) & 255; const bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16)
    | (Math.round(ag + (bg - ag) * t) << 8)
    | Math.round(ab + (bb - ab) * t);
}

/** 墨漆肋拱从水里合拢；每一节独立回收，让轮盘时隐时现。 */
function addVault(ctx) {
  const { K } = ctx;
  for (let i = 0; i < 12; i++) {
    const arch = ctx.add(new ctx.THREE.Group());
    arch.position.set(0.6, 1.4, -20 - 12.5 * i);
    arch.scale.set(0.7, 0.73, 1);
    arch.rotation.y = Math.sin(i * 2.1) * 0.12;
    arch.add(K.torus(14, 0.94, 0x56242c, {
      kind: 'lacquer', radial: 6, tubular: 40, roughness: 0.78, castShadow: true,
    }));
    const lip = K.torus(13.55, 0.13, 0x92654b, {
      kind: 'gold', emissive: 0xa25032, radial: 4, tubular: 40,
    });
    lip.position.z = 0.82;
    arch.add(lip);
    for (const side of [-1, 1]) {
      const barb = K.cone(0.62, 3.8, 0x58313b, { kind: 'rust', seg: 5 });
      barb.position.set(12 * side, 3.8, 0.2);
      barb.rotation.z = side * 2.25;
      arch.add(barb);
    }
  }
}

/** 轮心、金针和落珠不随赌格旋转。 */
function makeRoulette(ctx, parent, side = 1, stamp = '赌') {
  const { K } = ctx;
  const axle = new ctx.THREE.Group();
  const wheel = new ctx.THREE.Group();
  parent.add(axle);
  axle.add(wheel);
  axle.rotation.set(-0.1, side * 0.18, 0);
  const brass = { kind: 'gold', emissive: 0x74492c, roughness: 0.65 };
  const drum = K.cylinder(10.6, 10.8, 1.5, 0x31161f, {
    kind: 'lacquer', seg: 64, roughness: 0.64, castShadow: true,
  });
  drum.rotation.x = Math.PI / 2;
  wheel.add(drum);
  for (const r of [7.1, 9.65, 10.5]) {
    const rail = K.torus(r, r === 10.5 ? 0.32 : 0.14, 0xb78459, { ...brass, radial: 6, tubular: 64 });
    rail.position.z = 0.88;
    wheel.add(rail);
  }
  // 朱黑相间的赌格，唯一的青格随轮经过下方金针。
  for (let i = 0; i < 24; i++) {
    const a = TAU * i / 24;
    const cell = new ctx.THREE.Group();
    cell.rotation.z = a;
    wheel.add(cell);
    const tile = K.box(1.91, 2.25, 0.22, !i ? 0x518a80 : i % 2 ? 0xad3039 : 0x151420, {
      kind: 'lacquer', emissive: !i ? 0x285154 : i % 2 ? 0x6f1f2c : 0x100f16,
    });
    tile.position.set(0, 8.37, 0.81);
    const pip = K.box(0.47, 0.47, 0.08, 0xe6c994, { ...brass, emissive: 0x956c47 });
    pip.position.set(0, 8.37, 0.95);
    pip.rotation.z = Math.PI / 4;
    cell.add(tile, pip);
    if (i % 3 === 0) {
      const spoke = K.box(0.5, 6.2, 0.45, 0x704035, { kind: 'wood', emissive: 0x381c22 });
      spoke.position.set(0, 4, 0.94);
      cell.add(spoke);
    }
  }
  const hub = K.cylinder(1.7, 2.35, 1.35, 0xb0774c, { ...brass, seg: 28 });
  hub.rotation.x = Math.PI / 2;
  hub.position.z = 1.48;
  const seal = K.giantSeal({ x: 0, y: 0, z: 2.18, size: 2.35, text: stamp, color: 0x992736, glow: 0x60202a });
  const needle = K.cone(1.1, 3.3, 0xf1c58d, { ...brass, seg: 4, emissive: 0xbc8048 });
  needle.position.set(-1.4 * side, -10.5, 1.8);
  needle.rotation.z = -0.13 * side;
  const ball = K.sphere(0.53, 0xffdb99, { ...brass, emissive: 0xe3b987, seg: 12, seg2: 8 });
  axle.add(hub, seal, needle, ball);
  return { axle, wheel, ball };
}

/** 推近的是子节点，跟随层只负责巡航，不会从镜头前方消失。 */
function addRoulette(ctx) {
  const horizon = new ctx.THREE.Group();
  horizon.userData.ambient = true;
  horizon.position.z = -46;
  ctx.add(horizon);
  const { axle, wheel, ball } = makeRoulette(ctx, horizon);
  let elapsed = 0;
  const roll = (dt) => {
    elapsed += dt;
    const push = 1 - Math.exp(-elapsed / 12);
    // 部分抵消车身横摆，压近时让轮心的印章始终在右边。
    axle.position.set(13.9 - 6.4 * push + ctx.camera.position.x * 1.12, 12 - 3.3 * push, 21 * push);
    wheel.rotation.z = -0.63 * elapsed + 0.75 * Math.sin(0.74 * elapsed);
    const a = 0.35 * Math.sin(1.48 * elapsed) - 0.11;
    ball.position.set(6.45 * Math.sin(a), -6.45 * Math.cos(a), 1.72);
  };
  roll(0);
  ctx.updater(roll);
}

function makeCards(ctx, parent, count) {
  const { K } = ctx;
  const prints = [ctx.plateCrop(0, 0, 0.23, 0.38), ctx.plateCrop(0.69, 0.49, 0.31, 0.51)];
  for (let i = 0; i < count; i++) {
    const card = new ctx.THREE.Group();
    parent.add(card);
    card.add(K.box(3.45, 5.3, 0.09, 0xe1c7a2, { kind: 'paper', emissive: 0x806344 }));
    const print = prints[i % 2];
    const face = K.artPanel(print, { w: 2.86, h: 4.22, z: 0.056, opacity: 1 });
    face.material.transparent = false;
    face.material.emissiveMap = print;
    face.material.emissive.setHex(0xffdac0);
    face.material.emissiveIntensity = 1.9;
    card.add(face);
    for (const corner of [-1, 0, 1]) {
      const size = corner ? 0.37 : 1.26;
      const pip = K.box(size, size, 0.04, i % 2 ? 0xa21f32 : 0x12111a, {
        kind: 'lacquer', emissive: i % 2 ? 0x891927 : 0x11101a,
      });
      pip.rotation.z = Math.PI / 4;
      pip.position.set(-corner * 1.31, corner * 2.25, 0.09);
      card.add(pip);
    }
  }
}

/** 左侧押注的绘卷纸牌顺着轮缘升起；沉入水下与越过拱顶时收起。 */
function addStakes(ctx) {
  const fan = new ctx.THREE.Group();
  fan.userData.ambient = true;
  fan.position.z = -23;
  ctx.add(fan);
  makeCards(ctx, fan, 5);
  let elapsed = 0;
  const lift = (dt) => {
    elapsed += dt;
    fan.position.x = 0.92 * ctx.camera.position.x + 0.83 * (1 - Math.exp(-elapsed / 10));
    fan.children.forEach((card, i) => {
      const p = (elapsed / 18 + i / 5 + 0.09) % 1;
      card.position.set(-7.45 + Math.sin(p * TAU) * 0.28, -9 + 27 * p, -0.7 * Math.sin(p * TAU));
      card.rotation.set(-0.3 + p * 0.55, Math.sin(p * TAU + i) * 0.54, 0.6 - p * 1.18);
      card.scale.setScalar(Math.min(1, p * 10, (1 - p) * 10));
    });
  };
  lift(0);
  ctx.updater(lift);
}

export function mid(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: mixHex(palette.fog, palette.ink, 0.66), fogDensity: 0.023,
    ambient: palette.ambient, ambientIntensity: 0.62, hemiSky: 0xc78f83, hemiGround: palette.ink,
    hemiIntensity: 0.75, dirColor: 0xffdcc0, dirIntensity: 2.15,
  });
  ctx.add(K.waterFloor({ y: -6.2, color: 0x210f19, normalScale: 0.28, flow: 0.64 }));
  addVault(ctx);
  addRoulette(ctx);
  addStakes(ctx);
  ctx.add(K.mistSheet({ y: -1, z: -27, w: 53, h: 20, color: 0x57323b, opacity: 0.28, seed: 21 }));
  ctx.points({ count: 36, color: 0xdc764f, size: 0.15, type: 'spark', speed: 2.2, seed: 21 });
}

/** 两个赌盘反转成绞轮；下方纸牌在金针处被吃掉，咬合的瞬间甩出金箔。 */
function addPress(ctx) {
  const { K } = ctx;
  const press = new ctx.THREE.Group();
  press.userData.ambient = true;
  press.position.z = -38;
  ctx.add(press);
  const feeder = new ctx.THREE.Group();
  press.add(feeder);
  makeCards(ctx, feeder, 6);
  const rollers = [-1, 1].map((side, index) => {
    const { axle, wheel, ball } = makeRoulette(ctx, press, side, index ? '输' : '赌');
    axle.rotation.y = -side * 0.88;
    for (let j = 0; j < 16; j++) {
      const tooth = K.cone(0.95, 2.25, 0xa95035, { kind: 'rust', seg: 4, emissive: 0x662725 });
      const angle = j * TAU / 16;
      tooth.position.set(-11.3 * Math.sin(angle), 11.3 * Math.cos(angle), 0);
      tooth.rotation.z = angle + side * 0.41;
      wheel.add(tooth);
    }
    const sparks = [];
    for (let j = 0; j < 9; j++) {
      const fleck = K.box(0.12, K.rr(101 + j, 0.27, 0.86), 0.08, 0xfecb7e, {
        kind: 'gold', emissive: j % 2 ? 0xfb7940 : 0xffca88,
      });
      axle.add(fleck);
      sparks.push(fleck);
    }
    return { axle, wheel, ball, side, sparks };
  });

  let elapsed = 0;
  const crush = (dt) => {
    elapsed += dt;
    const approach = 1 - Math.exp(-elapsed / 7);
    const feed = elapsed / 1.9;
    const bite = Math.pow(0.5 + 0.5 * Math.cos(TAU * feed), 4);
    const depth = 38 - 9 * approach - 1.1 * bite;
    // 横摆时仍跟住隧道两岸，印章留在版面外圈。
    press.position.x = elapsed ? ctx.camera.position.x * (1 + depth * 0.012) : 0;
    const offset = 13.5 - 3.25 * approach - 0.67 * bite;
    for (const { axle, wheel, ball, side, sparks } of rollers) {
      axle.position.set(side * offset, 9.8 - 2.7 * approach + 0.55 * side, 38 - depth);
      wheel.rotation.z = side * (-1.2 * elapsed + 0.25 * Math.sin(TAU * feed));
      const a = 0.3 * Math.sin(3.8 * elapsed) - 0.14;
      ball.position.set(side * 6.45 * Math.sin(a), -6.45 * Math.cos(a), 1.72);
      sparks.forEach((fleck, j) => {
        const p = (feed + 1 - 0.018 * j) % 1;
        const angle = side * (j * 0.34 - 1.28);
        fleck.position.set(-1.4 * side + Math.sin(angle) * 8 * p, -10.6 - Math.cos(angle) * 9 * p, 2.6 + p * 5);
        fleck.rotation.z = angle + p * side;
        fleck.visible = p < 0.43;
        fleck.scale.setScalar(Math.max(0, 1 - p * 2.3));
      });
    }
    feeder.children.forEach((card, i) => {
      const side = i % 2 ? 1 : -1;
      const p = ((feed + Math.floor(i / 2)) % 3) / 3;
      const size = Math.min(1, 5 * p, 6 * (1 - p));
      // 从水下涌出，在轮盘前沿翻转，最后压成一道纸缝。
      card.position.set(side * (9.9 - 3.3 * approach + Math.sin(p * TAU) * 0.38), -10 + p * (10 - 2.7 * approach), 44 - depth);
      card.rotation.set(-0.8 + 0.9 * p, side * (0.75 - p), side * (0.62 - p * 1.2));
      card.scale.set(0.77 * Math.min(1, size * 2), 0.77 * size, 0.77);
    });
  };
  crush(0);
  ctx.updater(crush);
}

export function boss(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: mixHex(palette.fog, palette.ink, 0.7), fogDensity: 0.019,
    ambient: palette.ambient, ambientIntensity: 0.65, hemiSky: 0xff9769, hemiGround: palette.ink,
    hemiIntensity: 0.85, dirColor: 0xffaf77, dirIntensity: 2.75,
  });
  ctx.add(K.waterFloor({ y: -7.8, color: 0x290f1a, normalScale: 0.35, flow: 1.25 }));
  addVault(ctx);
  addPress(ctx);
  ctx.add(K.mistSheet({ y: -1, z: -24, w: 52, h: 19, color: 0x432334, opacity: 0.35, seed: 31 }));
  ctx.points({ count: 52, color: 0xf8844c, size: 0.17, type: 'spark', speed: 3.7, seed: 30 });
}
