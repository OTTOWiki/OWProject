/**
 * 道中：左侧供幡、右侧宝瓶；镜头抬过水上塔林，露出供座底下的毒痕。
 * 终局：供瓶倒倾，金液化作毒瀑；对岸漆座睁眼。
 */
const GILT = { kind: 'gold', roughness: 0.42, emissive: 0xc1904a, emissiveIntensity: 0.46, seg: 16 };

// 透光外壳、带液面的内胆分开旋制；瓶口和腰线是两道实心箍。
function votiveBottle(ctx, altar, broken = false) {
  const { K } = ctx;
  const profile = [
    [0.82, 0], [1.44, 0.45], [1.81, 1.38], [1.86, 2.35], [1.64, 3.12],
    [1.18, 3.65], [0.55, 4.23], [0.42, 4.78], [0.46, 5.92], [0.84, 6.4],
  ];
  const shell = new ctx.THREE.Mesh(
    new ctx.THREE.LatheGeometry(profile.map(([r, y]) => new ctx.THREE.Vector2(r, y)), 24),
    K.glass(0x98d3b4, {
      transmission: 0.64, thickness: 0.24, attenuationColor: 0x89ba84, roughness: 0.13, clearcoat: 0.8,
    }),
  );
  const liquid = broken
    ? [[0, 2.38], [1.74, 2.38], [1.56, 3.1], [1.12, 3.6], [0.46, 4.2], [0.34, 4.8], [0.38, 6.4]]
    : [[0, 0.1], [0.76, 0.1], [1.34, 0.54], [1.7, 1.4], [1.74, 2.38], [0, 2.38]];
  const elixir = K.lathe(liquid, 0x609b53, { kind: 'ceramic', seg: 18, emissive: 0xaaf24f, emissiveIntensity: 0.5 });
  altar.add(shell, elixir);
  if (!broken) {
    const cork = K.cylinder(0.54, 0.37, 0.7, 0x9c3621, { kind: 'lacquer', seg: 12 });
    cork.position.y = 6.68;
    altar.add(cork);
  }
  for (const [r, y, h] of [[0.91, 6.4, 0.34], [0.58, 5.02, 0.14], [1.9, 2.39, 0.09], [1.06, 0.06, 0.22]]) {
    const band = K.cylinder(r, r, h, 0xffdd8c, GILT);
    band.position.y = y;
    altar.add(band);
  }
  // 瓶肩上的两笔高光顺着收颈向外折，暗部仍可认出器形。
  for (const side of [-1, 1]) {
    const stroke = K.tube(profile.slice(1, 9).map(([r, y]) => [side * r * 0.95, y, r * 0.34]),
      side < 0 ? 0.045 : 0.026, 0xb6d9bf, { kind: 'glass', seg: 14, radial: 4, emissive: 0xbce6b8, emissiveIntensity: 0.48 });
    altar.add(stroke);
  }
  return elixir;
}

function offering(ctx) {
  const { K } = ctx;
  const altar = new ctx.THREE.Group();
  altar.userData.ambient = true;
  altar.position.set(7.24, 2.8, -24.6);
  altar.rotation.y = -0.29;
  ctx.add(altar);
  const elixir = votiveBottle(ctx, altar);

  // 贴金背光有缺口；外圈的箔片只沿完好的半边排开。
  const halo = new ctx.THREE.Group();
  halo.position.set(0, 3.62, -2.1);
  altar.add(halo);
  for (const [r, width, start, arc] of [[3.26, 0.08, 0, Math.PI * 2], [3.57, 0.23, -0.4, 4.28], [3.57, 0.09, 4.2, 0.74]]) {
    halo.add(new ctx.THREE.Mesh(new ctx.THREE.RingGeometry(r, r + width, 56, 1, start, arc), K.basic(0xd3a35f)));
  }
  for (let i = 0; i < 17; i++) {
    const a = i * Math.PI / 12;
    const foil = K.box(0.12, i % 3 ? 0.28 : 0.78, 0.07, 0xf6d891, GILT);
    foil.position.set(-4.14 * Math.sin(a), 4.14 * Math.cos(a), 0);
    foil.rotation.z = a;
    halo.add(foil);
  }

  // 莲瓣从金到锈，正面缺瓣处渗出毒液；每一滴在下方水面激起一圈涟漪。
  const bowl = K.lathe([[0.45, -1.2], [1.72, -0.95], [2.2, -0.28], [2.28, -0.17]],
    0xb36f36, { kind: 'rust', seg: 16, roughness: 0.86 });
  altar.add(bowl);
  for (let i = 1; i < 12; i++) {
    const a = i * Math.PI / 6;
    const corroded = i === 1 || i > 9;
    const petal = K.sphere(1, corroded ? 0x653a25 : 0xf5be65,
      { ...(corroded ? { kind: 'rust' } : GILT), seg: 6, seg2: 4, flatShading: true });
    petal.scale.set(0.46, 1.48, 0.34);
    petal.rotation.set(1, a, 0, 'YXZ');
    petal.position.set(1.75 * Math.sin(a), -0.34, 1.75 * Math.cos(a));
    altar.add(petal);
  }
  const acid = { kind: 'glass', seg: 8, emissive: 0xb5f257, emissiveIntensity: 0.8 };
  for (const [x, h] of [[-0.72, 0.85], [-0.22, 1.95], [0.38, 1.28]]) {
    const streak = K.cylinder(0.13, 0.04, h, 0xabdb66, acid);
    streak.position.set(x, -0.25 - h / 2, 2.17);
    altar.add(streak);
  }
  const drop = K.sphere(0.14, 0xccea81, { ...acid, seg2: 5 });
  drop.scale.y = 1.8;
  const ripple = K.ring(0.95, 1, 0xbcdc83, { seg: 32 });
  ripple.rotation.x = -Math.PI / 2;
  const light = new ctx.THREE.PointLight(0xcaf47d, 14, 6, 2);
  light.position.set(-1.3, -1, 2.9);
  altar.add(drop, ripple, light);
  ctx.updater((dt, t) => {
    const phase = (t / 3.8) % 1;
    // 随视角抬升，供座向内飘半步，瓶肩不被画框切断。
    altar.position.x = 6.85 + 0.39 * Math.cos(t * 0.093);
    altar.position.y = 2.8 + 0.22 * Math.sin(t * 0.58);
    halo.rotation.z = 0.23 * Math.sin(t * 0.26);
    elixir.material.emissiveIntensity = 0.52 + 0.23 * Math.cos(phase * Math.PI * 2);
    const water = -4.94 - altar.position.y;
    drop.position.set(-0.22, -2.2 + (water + 2.2) * phase ** 2, 2.17);
    ripple.position.set(-0.22, water, 2.17);
    ripple.scale.setScalar(0.35 + 3.5 * phase);
    ripple.material.opacity = (1 - phase) * 0.7;
  });
}

function votiveScroll(ctx) {
  const { K } = ctx;
  const scroll = new ctx.THREE.Group();
  scroll.position.set(-8.4, 9, -28);
  scroll.userData.ambient = true;
  scroll.rotation.y = 0.26;
  const art = ctx.plateCrop(0.006, 0.27, 0.18, 0.66);
  const silk = K.curtain({ z: 0, w: 3.2, h: 15, color: 0xfbeac4, texture: art });
  silk.material.emissiveMap = art;
  silk.material.emissive.setHex(0xffe2a6);
  silk.material.emissiveIntensity = 2;
  const seal = K.giantSeal({ x: 0.18, y: -5.6, z: 0.26, size: 1.72, text: '供', color: 0xb53725, glow: 0x9e3622 });
  seal.rotation.z = -0.1;
  const rod = K.cylinder(0.12, 0.12, 3.98, 0xebc883, GILT);
  rod.rotation.z = Math.PI / 2;
  rod.position.y = -7.5;
  scroll.add(silk, seal, rod);
  for (const side of [-1, 1]) {
    const border = K.box(0.13, 15, 0.24, 0xb64229, { kind: 'lacquer', emissive: 0x7b2e1f });
    border.position.x = side * 1.6;
    const tassel = K.cone(0.2, 1.94, 0xc85332, { kind: 'fabric', seg: 6, emissive: 0x79261c });
    tassel.position.set(side * 1.52, -8.45, 0);
    scroll.add(border, tassel);
  }
  ctx.add(scroll);
  ctx.updater((dt, t) => { scroll.rotation.z = -0.07 + 0.04 * Math.sin(t * 0.5); });
}

export function mid(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: 0x24363a, fogDensity: 0.021,
    ambient: palette.ambient, hemiSky: 0x9cbaba, hemiGround: 0x362528,
    dirColor: 0xffe3bf, dirIntensity: 2.8,
  });
  ctx.add(K.waterFloor({ y: -5, color: 0x102326, flow: 0.34, roughness: 0.33 }));
  for (const [x, z, scale, tiers] of [[-8.6, -35, 1.35, 3], [13, -73, 2.4, 4], [-16, -106, 1.96, 5], [10, -141, 2, 3]]) {
    const tower = K.pagoda({ x, y: -5, z, scale, tiers, body: 0x443135, roof: 0x181e24, window: 0xcb9156 });
    tower.rotation.y = x * 0.024;
    ctx.add(tower);
  }
  votiveScroll(ctx);
  offering(ctx);
  ctx.add(K.mistSheet({ y: -2.8, z: -35, w: 46, h: 9, color: 0x76a39a, opacity: 0.26, seed: 15 }));
  ctx.add(K.mistSheet({ x: 7, y: -1.8, z: -20, w: 9, h: 5.2, color: 0xbdd96e, opacity: 0.34, seed: 5 }));
  ctx.points({ count: 74, color: 0xb2d17d, size: 0.15, type: 'bubble', xRange: 23, yRange: 28, zFar: -47, speed: 1.1, seed: 31 });
}

function watchfulThrone(ctx) {
  const { K } = ctx;
  const throne = new ctx.THREE.Group();
  throne.userData.ambient = true;
  throne.position.set(6.1, 0, -21);
  throne.rotation.y = -0.27;
  ctx.add(throne);
  const lacquer = { kind: 'lacquer', roughness: 0.36, emissive: 0x641e1e, emissiveIntensity: 0.58, castShadow: true };
  const back = K.box(3.96, 6.7, 0.58, 0x972d25, lacquer);
  back.position.set(0, 4.5, -0.48);
  const print = ctx.plateCrop(0.65, 0.54, 0.34, 0.45);
  const panel = K.artPanel(print, { w: 3.5, h: 6.25, y: 4.5, z: -0.16, opacity: 1 });
  panel.material.emissiveMap = print;
  panel.material.emissive.setHex(0xff9e6c);
  panel.material.emissiveIntensity = 2.5;
  const seat = K.box(4.62, 0.62, 3.35, 0xac3d2c, lacquer);
  seat.position.set(0, 1, 0.66);
  throne.add(back, panel, seat);
  // 枝刺从椅背分叉，向两边张开；低处的漆皮剥落，露出锈蚀的底座。
  for (let i = -3; i <= 3; i++) {
    const h = 4.7 - Math.abs(i) * 0.86;
    const spine = K.cone(0.41, h, 0xf1ad64, { ...GILT, seg: 6 });
    spine.rotation.z = -i * 0.18;
    spine.position.set(i * 0.83, 6.96 + h * 0.5, -0.46);
    throne.add(spine);
  }
  for (const side of [-1, 1]) {
    const rail = K.cylinder(0.13, 0.22, 7.65, 0xe2a262, GILT);
    rail.position.set(side * 1.94, 4.87, -0.04);
    const arm = K.box(0.6, 0.42, 2.9, 0xbc492d, lacquer);
    arm.position.set(side * 1.94, 2.47, 1.08);
    const leg = K.cylinder(0.24, 0.42, 6.8, 0x853429, { kind: 'rust', seg: 8 });
    leg.position.set(side * 1.94, -0.92, 2.04);
    const cap = K.sphere(0.35, 0xecc168, { ...GILT, seg: 10, seg2: 7 });
    cap.position.set(side * 1.94, 2.85, 2.04);
    throne.add(rail, arm, leg, cap);
  }
  for (let i = 0; i < 4; i++) {
    const plinth = K.box(6.6 - i * 0.87, 1.31, 5.54 - i * 0.87, 0x603336, { kind: 'granite' });
    plinth.position.set(0, -3.69 + i * 1.28, 0.4);
    throne.add(plinth);
  }
  const eye = K.eye({ x: 0, y: 5.65, z: 0.06, scale: 0.95, iris: 0xb8ed58, pupil: 0x0b0e08, color: 0xd69040 });
  const light = new ctx.THREE.PointLight(0xfdd095, 18, 8, 2);
  light.position.set(-1.6, 6.9, 3.95);
  throne.add(eye, light);
  ctx.updater((dt, t) => {
    throne.position.x = 5.83 + 0.27 * Math.cos(t * 0.13);
    eye.scale.y = 0.94 - 0.83 * Math.max(0, Math.sin(t * 1.05)) ** 14;
    eye.rotation.y = -0.12 + 0.14 * Math.sin(t * 0.54);
  });
}

// 以瓶口为轴倾倒；毒瀑、水纹、碎裂的金轮与瓶身一起巡航。
function pouringVessel(ctx) {
  const { K } = ctx;
  const spill = new ctx.THREE.Group();
  spill.userData.ambient = true;
  spill.position.set(-5.55, 3.3, -20.5);
  spill.rotation.y = 0.26;
  ctx.add(spill);
  const pivot = new ctx.THREE.Group();
  const bottle = new ctx.THREE.Group();
  bottle.position.y = -6.4;
  pivot.rotation.z = Math.PI + 0.2;
  pivot.add(bottle);
  spill.add(pivot);
  const elixir = votiveBottle(ctx, bottle, true);
  for (const path of [
    [[-1.3, 2.4, 1.35], [-0.8, 1.8, 1.7], [-0.26, 1.96, 1.86], [0.15, 0.82, 1.66], [0.7, 0.3, 1.07]],
    [[-0.26, 1.96, 1.86], [0.37, 1.77, 1.82], [1.32, 2.12, 1.39]],
  ]) {
    bottle.add(K.tube(path, 0.045, 0xe0e395, { kind: 'glass', emissive: 0xd8e789, seg: 9, radial: 4 }));
  }
  for (let i = 0; i < 7; i++) {
    const arc = new ctx.THREE.Mesh(new ctx.THREE.RingGeometry(2.87, i % 2 ? 3.12 : 2.94, 16, 1, 0, 0.7),
      K.basic(i % 2 ? 0xb56b45 : 0xd4b679));
    arc.rotation.z = i * 0.9;
    arc.position.set(0.23 * Math.cos(i), 4.05 + 0.25 * Math.sin(i), -2.1);
    spill.add(arc);
  }
  const shards = [];
  for (let i = 0; i < 13; i++) {
    const shard = K.cone(K.rr(i + 9, 0.08, 0.26), K.rr(i + 3, 0.36, 1.24), 0xbde5b6,
      { kind: 'glass', seg: 3, emissive: 0x91b38c, emissiveIntensity: 0.32, flatShading: true });
    shard.position.set((i % 2 ? -1 : 1) * K.rr(i, 0.85, 2.2), 2.28 * Math.sin(i * 7), K.rr(i + 14, -0.6, 0.7));
    shard.rotation.z = i * 1.9;
    shards.push(shard);
    spill.add(shard);
  }
  const flow = K.tube([[0, 0, 0], [0.17, -1.1, 0], [0.06, -3, 0], [0.25, -7.3, 0]], 0.18,
    0x86a943, { kind: 'glass', emissive: 0xa7da59, roughness: 0.16, seg: 18, radial: 8 });
  spill.add(flow);
  const ripples = [];
  for (let i = 0; i < 3; i++) {
    const ring = K.ring(0.94, 1, 0xcbef87, { seg: 40 });
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0.25, -7.25, 0);
    spill.add(ring);
    ripples.push(ring);
  }
  const light = new ctx.THREE.PointLight(0xcde57a, 48, 8, 2);
  light.position.set(0.25, -6.4, 0);
  spill.add(light, K.mistSheet({ y: -5.9, z: 0.8, w: 9, h: 5.2, color: 0xc1de7a, opacity: 0.51, speed: 0.08, seed: 29 }));
  ctx.updater((dt, t) => {
    const surge = Math.sin(t * 1.7);
    pivot.rotation.z = Math.PI + 0.2 + 0.09 * Math.sin(t * 0.62);
    flow.scale.x = 1.1 + surge * 0.36;
    elixir.material.emissiveIntensity = 0.86 + 0.32 * surge;
    for (const [i, shard] of shards.entries()) {
      shard.position.y = 2.28 * Math.sin(i * 7 + t * 0.46);
      shard.rotation.z = i * 1.9 + t * (i % 2 ? -0.59 : 0.43);
    }
    for (const [i, ring] of ripples.entries()) {
      const phase = (t * 0.32 + i / 3) % 1;
      ring.scale.setScalar(0.42 + 3 * phase);
      ring.material.opacity = (1 - phase) * 0.74;
    }
  });
}

export function boss(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: 0x40292e, fogDensity: 0.021,
    ambient: palette.ambient, hemiSky: 0xc09c86, hemiGround: 0x34152b,
    dirColor: 0xffd6b4, dirIntensity: 2.5,
  });
  ctx.add(K.waterFloor({ y: -4, color: 0x231621, flow: 0.82, normalScale: 0.38, roughness: 0.26 }));
  for (const [x, y, z, scale, tiers] of [
    [-10, 21, -45, 1.58, 4], [12, 20, -52, 1.76, 3], [-16, -4, -62, 1.85, 3],
    [18, -4, -74, 2.14, 4], [-18, 31, -87, 2, 5], [19, 35, -112, 2.6, 4],
  ]) {
    const tower = K.pagoda({
      x, y, z, scale, tiers, flip: y > 0, body: 0x552526, roof: 0x1c161f, window: 0xdda168,
    });
    tower.rotation.y = x * 0.029;
    ctx.add(tower);
    if (y > 0) ctx.animate(tower, { bob: { amp: 0.12, speed: 0.6, phase: z } });
  }
  pouringVessel(ctx);
  watchfulThrone(ctx);
  ctx.add(K.mistSheet({ y: -1, z: -33, w: 42, h: 11, color: 0x995452, opacity: 0.29, seed: 22 }));
  ctx.add(K.mistSheet({ x: -6, y: 5.4, z: -28, w: 13, h: 14, color: 0xa5ba6f, opacity: 0.32, seed: 13 }));
  ctx.points({ count: 96, color: 0xffb15e, size: 0.16, type: 'spark', xRange: 28, yRange: 28, zFar: -59, speed: 1, seed: 51 });
}
