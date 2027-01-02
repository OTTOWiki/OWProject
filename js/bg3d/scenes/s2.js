// 金线眼睑包着一只俯视的眼；虹膜和朱印共用侧向巡检节拍。
function magistrate({ K }) {
  const eye = K.skyEye({ y: 18.6, z: -41, r: 5.3, color: 0xb2c6c2, iris: 0xb95c37, pupil: 0x100a0b });
  const [white, iris, pupil] = eye.children;
  white.scale.set(1.55, 0.44, 0.32);
  iris.position.z = 1.88;
  iris.scale.z = 0.25;
  pupil.position.z = 2.48;
  pupil.scale.set(0.85, 1.45, 0.4);
  const rim = K.torus(2.12, 0.11, 0xdba260, {
    kind: 'gold', radial: 5, tubular: 32, emissive: 0xffb76d, emissiveIntensity: 0.5,
  });
  rim.position.z = 2.04;
  eye.add(rim);
  for (const sign of [-1, 1]) {
    const arc = [[-11, 0.8, 0], [-6, 1.9 * sign, 0.8], [0, 2.72 * sign, 1.6], [6, 1.9 * sign, 0.8], [11, 0.8, 0]];
    const lid = K.tube(arc, sign > 0 ? 0.63 : 0.42, 0x18151c, { kind: 'lacquer', radial: 6 });
    const gold = K.tube(arc, 0.09, 0xd8a05b, {
      kind: 'gold', radial: 4, emissive: 0xe9ab65, emissiveIntensity: 0.55,
    });
    gold.position.set(0, -sign * 0.27, 0.61);
    eye.add(lid, gold);
  }
  return { eye, iris, pupil, rim };
}

function frozenDocket(ctx, side) {
  const { K, palette } = ctx;
  const docket = new ctx.THREE.Group();
  docket.position.set(side * 12.65, side < 0 ? 2.6 : 1.3, -40);
  docket.rotation.z = -side * 0.085;
  const mount = K.box(5.6, 17, 0.38, 0xd9bb8a, { kind: 'paper', map: ctx.matTexture('washi') });
  const crop = ctx.plateCrop(side < 0 ? 0.005 : 0.785, side < 0 ? 0.41 : 0.01, 0.21, 0.55);
  const sheet = K.artPanel(crop, { w: 4.95, h: 15.1, z: 0.22 });
  sheet.material.transparent = false;
  sheet.material.emissiveMap = crop;
  sheet.material.emissive.setHex(0xfff5e2);
  sheet.material.emissiveIntensity = 2.35;
  const roller = K.cylinder(0.21, 0.21, 6.35, 0xdeb375, { kind: 'gold', seg: 8 });
  roller.rotation.z = Math.PI / 2;
  roller.position.y = 8.5;
  docket.add(mount, sheet, roller);

  const bars = [];
  for (const [i, width] of [3.8, 2.85, 3.55, 2].entries()) {
    const bar = K.box(width, 0.45, 0.06, 0x040611, { kind: 'lacquer' });
    bar.position.set(-2.19 + width / 2, 5.75 - i * 0.85, 0.29);
    docket.add(bar);
    bars.push(bar);
  }
  const seal = K.giantSeal({ size: 3.35, z: 0.34, y: -0.12, color: 0xb32e22, text: '驳', glow: 0xffe0aa });
  seal.rotation.z = 0.13 * side;
  seal.material.emissiveMap = seal.material.map;
  docket.add(seal);
  for (let i = 0; i < 5; i++) {
    const h = [6, 3, 4, 7, 13][i];
    const ice = K.cone(1.6, h, i % 2 ? palette.accent : palette.accent2, {
      kind: 'glass', seg: 5, flatShading: true, roughness: 0.46, normalScale: 0.18,
    });
    ice.position.set(side * (i - 1.8) * 1.42, h / 2 - 9.2, 1.15 + i % 2);
    ice.rotation.z = side * (i - 2) * 0.1;
    docket.add(ice);
  }
  return { docket, bars, seal, side };
}

export function mid(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: 0x243849, fogDensity: 0.017,
    ambient: palette.ambient, hemiSky: palette.glow, hemiGround: palette.ink,
    dirColor: 0xf2eee4, dirIntensity: 2.4,
  });
  ctx.scene.environmentIntensity = 0.56;
  ctx.add(K.waterFloor({ y: -5.4, color: 0x091c29, roughness: 0.58, normalScale: 0.12, flow: 0.12 }));

  // 天幕随巡检方向转过，冻原独立穿行；卷轴的批印留在两翼。
  const court = new ctx.THREE.Group();
  court.userData.ambient = true;
  ctx.add(court);
  const { eye, iris, pupil, rim } = magistrate(ctx);
  const cases = [-1, 1].map((side) => frozenDocket(ctx, side));
  court.add(eye, ...cases.map(({ docket }) => docket));
  ctx.updater((dt, t) => {
    court.rotation.y = ctx.camera.rotation.y * 0.62;
    eye.position.x = Math.sin(t * 0.19) * 3.4;
    const gaze = Math.tanh(2.6 * Math.cos(0.55 * t));
    iris.position.x = rim.position.x = pupil.position.x = gaze * 2.35;
    iris.position.y = rim.position.y = pupil.position.y = -0.6;
    for (const { side, bars, seal } of cases) {
      const focus = (1 + side * gaze) / 2;
      const impact = Math.min(1, Math.max(0, (focus - 0.6) * 4));
      seal.material.opacity = 0.32 + impact * 0.68;
      seal.material.emissiveIntensity = 0.12 + impact * 0.95;
      seal.scale.setScalar(1.28 - impact * 0.28);
      seal.position.z = 0.36 + (1 - impact) * 1.45;
      for (const [i, bar] of bars.entries()) {
        bar.scale.x = 0.15 + 0.85 * Math.min(1, Math.max(0, focus * 4 - i * 0.6));
      }
    }
  });

  ctx.field((i) => {
    const ridge = new ctx.THREE.Group();
    for (let j = 0; j < 3; j++) {
      const h = K.rr(23 * i + j, 8, 30);
      const peak = K.cone(4.4, h, j === 0 ? 0x42647c : 0x85a5b9, {
        kind: 'granite', seg: 5, flatShading: true, roughness: 0.75,
      });
      peak.position.set(j * 3 - 3, h / 2 - 6, -j * 2);
      peak.rotation.z = K.rr(51 * i + j, -0.23, 0.23);
      ridge.add(peak);
    }
    return ridge;
  }, { count: 14, xRange: 76, xAbsMin: 23, y: 0, zNear: -24, zFar: -145, speedMul: 0.48 });
  ctx.field((i) => {
    const floe = K.cylinder(3.2, 3.65, 1.15, 0x58829a, { kind: 'ceramic', seg: 5, flatShading: true });
    floe.scale.z = K.rr(43 * i, 0.38, 1.3);
    floe.rotation.set(0.06, i * 1.5, K.rr(71 * i, -0.14, 0.14));
    return floe;
  }, { count: 22, xRange: 26, xAbsMin: 3, y: -5.55, zNear: -20, zFar: -125, speedMul: 0.48 });
  ctx.points({ count: 260, color: 0xc2dded, size: 0.18, type: 'snow', xRange: 44, yRange: 36, zNear: -15, zFar: -80, speed: 2.5, seed: 2 });
  ctx.add(K.mistSheet({ y: -2, z: -31, w: 96, h: 13, color: palette.accent, opacity: 0.08, seed: 4 }));
  ctx.add(K.mistSheet({ y: 3, z: -70, w: 180, h: 52, color: palette.fog, opacity: 0.14, seed: 9 }));
  ctx.setSpeed(8.5);
}

// 两道锁链交叠，奇偶链环分别呈正面和侧面。
function shackle(ctx) {
  const chain = new ctx.THREE.Group();
  const link = ctx.K.torus(0.43, 0.135, 0xc3dbeb, {
    kind: 'metal', metalness: 0.52, roughness: 0.5, radial: 4, tubular: 10,
    emissive: 0x8eccea, emissiveIntensity: 0.23,
  });
  for (let i = -6; i <= 6; i++) {
    const loop = i ? link.clone() : link;
    loop.position.y = i * 1.04;
    loop.scale.y = 1.75;
    loop.rotation.y = i % 2 ? 1.16 : 0;
    chain.add(loop);
  }
  return chain;
}

function icePrison(ctx, side) {
  const { K, palette } = ctx;
  const vault = new ctx.THREE.Group();
  vault.position.set(side * 12, 2.6, -41);
  const rock = K.cylinder(3.5, 4.3, 20, 0x406987, { kind: 'granite', seg: 5, flatShading: true });
  rock.position.z = -3.9;
  const crop = ctx.plateCrop(side < 0 ? 0.01 : 0.73, 0.02, 0.26, 0.92);
  const page = K.artPanel(crop, { w: 5.4, h: 19, z: 0.22 });
  page.material.transparent = false;
  page.material.emissiveMap = crop;
  page.material.emissive.setHex(0xffeded);
  page.material.emissiveIntensity = 3;
  vault.add(rock, page);
  for (const sign of [-1, 1]) {
    const ice = K.cylinder(0.68, 1.1, 21, palette.glow, {
      kind: 'glass', seg: 5, roughness: 0.3, flatShading: true, emissive: palette.accent, emissiveIntensity: 0.14,
    });
    ice.position.set(sign * 2.85, 0, 0.46);
    vault.add(ice);
    for (let i = -2; i <= 2; i++) {
      const h = 3.3 + K.hash01(i * 17 + sign * 5) * 6.8;
      const shard = K.cone(1.25, h, palette.glow, {
        kind: 'glass', seg: 5, flatShading: true, emissive: palette.accent, emissiveIntensity: 0.21,
      });
      shard.position.set(i * 1.55, sign * 10.1, 0.42);
      shard.rotation.z = (sign > 0 ? 0 : Math.PI) + i * 0.1;
      vault.add(shard);
    }
  }
  const chains = [-1, 1].map((sign) => {
    const chain = shackle(ctx);
    chain.position.z = 1.14 + sign * 0.18;
    vault.add(chain);
    return chain;
  });
  const seal = K.giantSeal({ size: 3.15, z: 2, text: '封', color: 0xa21b1a, glow: 0xffb890 });
  seal.material.emissiveMap = seal.material.map;
  seal.rotation.z = side * 0.19;
  vault.add(seal);
  return { vault, chains, seal };
}

export function boss(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: 0x302b41, fogDensity: 0.015,
    ambient: palette.ambient, hemiSky: 0xffad83, hemiGround: palette.ink,
    dirColor: palette.glow, dirIntensity: 3.2,
  });
  ctx.scene.environmentIntensity = 0.68;
  ctx.add(K.waterFloor({ y: -7.6, color: 0x171326, roughness: 0.66, normalScale: 0.18, envMapIntensity: 0.26, flow: 0.25 }));
  const court = new ctx.THREE.Group();
  court.userData.ambient = true;
  ctx.add(court);
  const { eye, iris, pupil, rim } = magistrate(ctx);
  eye.position.y = 19.8;
  iris.material.emissive.setHex(0xff3016);
  iris.scale.set(1.35, 1.25, 0.32);
  rim.scale.set(1.42, 1.36, 1);
  pupil.scale.set(0.58, 2.46, 0.48);
  pupil.position.z = 2.68;
  const corona = new ctx.THREE.Group();
  eye.add(corona);
  for (let i = 0; i < 24; i++) {
    const angle = i * Math.PI / 12;
    const ray = K.cone(0.23, i % 3 ? 1.3 : 2.6, 0xefae70, {
      kind: 'gold', seg: 4, emissive: 0xff6c38, emissiveIntensity: 0.85,
    });
    ray.position.set(-3.9 * Math.sin(angle), 3.9 * Math.cos(angle), 1.75);
    ray.rotation.z = angle;
    corona.add(ray);
  }
  const prisons = [-1, 1].map((side) => icePrison(ctx, side));
  court.add(eye, ...prisons.map(({ vault }) => vault));
  ctx.updater((dt, t) => {
    court.rotation.y = ctx.camera.rotation.y;
    const focus = (1 + Math.cos(t * 1.62)) / 2;
    const lock = focus * focus;
    const spread = Math.tan(ctx.camera.fov * Math.PI / 360);
    eye.scale.set(1.2, 0.85 + 0.25 * focus, 1);
    iris.material.emissiveIntensity = 0.48 + 1.24 * lock;
    pupil.scale.x = 0.9 - 0.5 * lock;
    corona.rotation.z = 0.18 * t;
    for (const [i, { vault, chains, seal }] of prisons.entries()) {
      // 印面离镜头 39；按半视宽约八成落印，视野收窄时仍在侧边。
      vault.position.x = (i ? 1 : -1) * spread * 39 * 0.75 * 0.8;
      seal.material.emissiveIntensity = 0.47 + lock;
      seal.scale.setScalar(1.12 - 0.12 * lock);
      for (const [j, chain] of chains.entries()) {
        chain.rotation.z = (j ? 1 : -1) * (0.83 - 0.26 * lock);
        chain.children[0].material.emissiveIntensity = 0.12 + lock * 0.48;
      }
    }
  });
  ctx.field((i) => {
    const column = K.cylinder(1, 4.8, K.rr(i * 3, 18, 54), 0x527592, { kind: 'granite', seg: 5, flatShading: true });
    column.rotation.z = K.rr(i * 7, -0.25, 0.25);
    return column;
  }, { count: 24, xRange: 88, xAbsMin: 33, y: 0, zNear: -24, zFar: -145, speedMul: 0.75 });
  ctx.points({ count: 390, color: 0xd1f0ff, size: 0.21, type: 'snow', xRange: 52, yRange: 46, zNear: -16, zFar: -80, speed: 5, seed: 8 });
  ctx.add(K.mistSheet({ y: -5.8, z: -27, w: 88, h: 12, color: 0x74bfe8, opacity: 0.16, seed: 7 }));
  ctx.add(K.mistSheet({ y: 23, z: -52, w: 140, h: 29, color: 0xe46748, opacity: 0.25, seed: 12 }));
  ctx.setSpeed(12);
}
