function mixHex(a, b, t) {
  const ar = (a >> 16) & 255; const ag = (a >> 8) & 255; const ab = a & 255;
  const br = (b >> 16) & 255; const bg = (b >> 8) & 255; const bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16)
    | (Math.round(ag + (bg - ag) * t) << 8)
    | Math.round(ab + (bb - ab) * t);
}

// Boss 战的整段吊桥，绕近岸铰链翻起。
function bridgeDeck(ctx, side) {
  const { K } = ctx;
  const cold = side < 0;
  const trim = cold ? 0x86b3bf : 0xda8b52;
  const bridge = new ctx.THREE.Group();
  for (let i = 0; i < 9; i++) {
    const tread = K.box(4.6, 0.62, 3.87, cold ? 0x527482 : 0x944331, {
      kind: cold ? 'stone' : 'lacquer', emissive: trim, emissiveIntensity: 0.045,
    });
    tread.position.set(0, 0.42 * i, -4 * i - 2);
    bridge.add(tread);
    const lip = K.box(4.62, 0.16, 0.18, trim, { kind: 'metal', emissive: trim, emissiveIntensity: 0.22 });
    lip.position.set(0, tread.position.y + 0.26, tread.position.z + 1.94);
    bridge.add(lip);
  }
  const rail = K.tube([[0, 1.3, 0], [0, 1.7, -10], [0, 2.7, -18], [0, 3.5, -28], [0, 5.9, -36]],
    0.115, trim, { kind: 'fabric', radial: 5, emissive: trim, emissiveIntensity: 0.12 });
  rail.position.x = side * 2.24;
  bridge.add(rail);
  for (const i of [0, 4, 8]) {
    const post = K.box(0.32, 2.4, 0.32, cold ? 0x294450 : 0x612621, { kind: 'wood' });
    post.position.set(rail.position.x, 0.42 * i + 0.85, -4 * i - 2);
    bridge.add(post);
  }
  return bridge;
}

// A 岸：把画卷折成扇骨，面纸与冷箔沿扇钉一起开合。
function scrollFan(ctx, bank, beat = 0.62) {
  const { K } = ctx;
  const fan = new ctx.THREE.Group();
  fan.position.set(-15.5, -2, -54);
  bank.add(fan);
  const leaves = [];
  for (let i = 0; i < 7; i++) {
    const leaf = new ctx.THREE.Group();
    leaf.position.z = i * 0.09;
    fan.add(leaf);
    const page = K.artPanel(ctx.plateCrop(0.005 + 0.023 * i, 0.18, 0.065, 0.8), {
      w: 3.85, h: 13, y: 15.5, z: 0, opacity: 1, tint: 0x86defa, rotationY: i % 2 ? 0.32 : -0.32,
    });
    // 外沿比内沿长，收成扇面；每片保留纸纹、画稿与交替折光。
    const vertices = page.geometry.attributes.position.array;
    for (let j = 0; j < vertices.length; j += 3) vertices[j] *= (15.5 + vertices[j + 1]) / 22;
    page.material.transparent = false;
    page.material.emissive.setHex(0x58ceff);
    page.material.emissiveMap = page.material.map;
    page.material.emissiveIntensity = i % 2 ? 3 : 5.5;
    const rib = K.box(0.19, 22.5, 0.22, 0x527383, { kind: 'wood', castShadow: true });
    rib.position.set(0, 11, 0.67);
    const rim = K.box(3.65, 0.32, 0.22, 0xbce1e1, { kind: 'metal', emissive: 0x8abfdf, emissiveIntensity: 0.46 });
    rim.position.set(0, 22, 0.65);
    leaf.add(page, rib, rim);
    leaves.push(leaf);
  }
  const pin = K.cylinder(1.65, 1.65, 2.1, 0xc6a760, { kind: 'gold', seg: 24, emissive: 0xdab069, emissiveIntensity: 0.3 });
  pin.rotation.x = Math.PI / 2;
  pin.position.z = 1.3;
  fan.add(pin);
  ctx.updater((dt, t) => {
    const open = 0.135 + 0.024 * Math.cos(t * beat);
    leaves.forEach((leaf, i) => { leaf.rotation.z = (i - 3) * open - 0.04; });
  });
  return fan;
}

// B 岸：朱漆活字咬住金箔印轮，落印节奏与对岸收扇相扣。
function printingWheel(ctx, bank, beat = 0.62, direction = -1) {
  const { K } = ctx;
  const wheel = new ctx.THREE.Group();
  wheel.position.set(16.8, 8, -54);
  wheel.rotation.y = -0.3;
  bank.add(wheel);
  const foil = { kind: 'gold', map: ctx.matTexture('gold'), emissive: 0xf8b263, emissiveIntensity: 0.37 };
  const rim = K.torus(8.55, 0.86, 0xae3e25, { kind: 'lacquer', emissive: 0xca4925, emissiveIntensity: 0.33, castShadow: true });
  const band = K.torus(7.52, 0.2, 0xffefd5, foil);
  const hub = K.cylinder(3.45, 3.45, 1.3, 0x852818, { kind: 'lacquer', seg: 32, emissive: 0xd14a2c, emissiveIntensity: 0.26 });
  hub.rotation.x = Math.PI / 2;
  wheel.add(rim, band, hub);
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    const tooth = K.box(1.72, 1.65, 1.48, 0xffdfb3, foil);
    tooth.rotation.z = angle;
    tooth.position.set(-9.45 * Math.sin(angle), 9.45 * Math.cos(angle), 0);
    wheel.add(tooth);
    if (i % 2 === 0) {
      const spoke = K.box(0.84, 5.5, 0.86, 0x8c3829, { kind: 'rust', emissive: 0xb65432, emissiveIntensity: 0.2 });
      spoke.position.set(-5.35 * Math.sin(angle), 5.35 * Math.cos(angle), 0);
      spoke.rotation.z = angle + 0.34;
      wheel.add(spoke);
    }
  }
  const die = K.box(4.45, 4.45, 0.66, 0xe19e55, foil);
  die.position.z = 0.92;
  wheel.add(die);
  ctx.updater((dt, t) => {
    const phase = t * beat;
    wheel.rotation.z = direction * (phase - 0.85 * Math.sin(phase)) / 8 + (direction > 0 ? Math.PI / 16 : 0);
    die.position.z = 0.92 + 1.5 * Math.pow((1 - Math.cos(phase)) / 2, 5);
  });
  return wheel;
}

// 150 单位内两次分岔再合流。五级一组，组的原点在远端，最后一级越过镜头才回收。
function forkRoad(ctx, side, accent) {
  const { K, THREE } = ctx;
  const cold = side < 0;
  const slab = K.box(4.5, 0.52, 5, cold ? 0x426378 : 0x7d3526, {
    kind: cold ? 'stone' : 'lacquer', emissive: accent, emissiveIntensity: 0.035,
  });
  const lip = K.box(4.5, 0.1, 0.16, accent, { kind: 'metal', emissive: accent, emissiveIntensity: 0.19 });
  const spreadAt = (i) => 0.5 - 0.5 * Math.cos((i - 4) * 2 * Math.PI / 15);
  for (let start = 0; start < 30; start += 5) {
    const section = ctx.add(new THREE.Group());
    section.position.z = -5 * (start + 5);
    const deck = new THREE.InstancedMesh(slab.geometry, slab.material, 5);
    const trim = new THREE.InstancedMesh(lip.geometry, lip.material, 5);
    section.add(deck, trim);
    for (let j = 0; j < 5; j++) {
      const a = spreadAt(start + j);
      const b = spreadAt(start + j + 1);
      const spread = (a + b) / 2;
      const dx = side * 8.8 * (b - a);
      const length = Math.hypot(dx, 5);
      slab.rotation.y = lip.rotation.y = -Math.atan2(dx, 5);
      slab.scale.z = length / 5;
      slab.position.set(side * (2.35 + 8.8 * spread), -6.8 + 2.1 * spread, 22.5 - 5 * j);
      lip.position.set(slab.position.x - dx * 0.46, slab.position.y + 0.26, slab.position.z + 2.3);
      slab.updateMatrix();
      lip.updateMatrix();
      deck.setMatrixAt(j, slab.matrix);
      trim.setMatrixAt(j, lip.matrix);
      if (j === 1 || j === 4) {
        const post = K.box(0.31, 2.6, 0.31, cold ? 0x294450 : 0x612621, { kind: 'wood' });
        post.position.set(slab.position.x + side * 2.08, slab.position.y + 1.2, slab.position.z);
        section.add(post);
      }
    }
  }
}

export function mid(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: mixHex(palette.fog, palette.ink, 0.68), fogDensity: 0.014,
    ambient: palette.ambient, hemiSky: palette.accent, hemiGround: palette.ink,
    dirColor: 0xffefd7, dirIntensity: 2.15,
  });
  ctx.add(K.waterFloor({ y: -9, size: [420, 420], color: 0x080c14, roughness: 0.36, flow: 0.45 }));
  const bank = new ctx.THREE.Group();
  bank.userData.ambient = true;
  ctx.add(bank);
  scrollFan(ctx, bank);
  printingWheel(ctx, bank);
  for (const side of [-1, 1]) {
    const cold = side < 0;
    const accent = cold ? 0x91c5df : 0xe4955d;
    forkRoad(ctx, side, accent);
    for (let i = 0; i < 6; i++) {
      const h = 3 + K.hash01(i * 53 + side) * 4;
      const pillar = K.box(0.95, h, 1.2, cold ? 0x223244 : 0x4e2523, { kind: cold ? 'stone' : 'rust' });
      pillar.position.set(side * (14 + (i % 3) * 2.5), h / 2 - 9, -22 - 22 * i);
      pillar.rotation.z = -side * 0.1;
      ctx.add(pillar);
    }
    const dust = ctx.points({ count: 55, color: accent, size: 0.16, type: cold ? 'paper' : 'bubble', xRange: 12, yRange: 28, zNear: -24, zFar: -68, speed: 1.6, seed: 5 + side });
    dust.points.position.x = side * 15;
    ctx.add(K.mistSheet({ x: side * 24, y: -2, z: -42, w: 52, h: 19, color: accent, opacity: 0.13, seed: 4 + side, speed: 0.032 }));
  }
}

// 双桥错相升降。铰链留在近岸，桥尾掀起时露出梁底反面的印金。
function liftBridge(ctx, bank, side) {
  const { K } = ctx;
  const hinge = new ctx.THREE.Group();
  hinge.position.set(side * 3.6, -7.6, -23);
  hinge.rotation.y = -side * 0.39;
  bank.add(hinge);
  const deck = bridgeDeck(ctx, side);
  hinge.add(deck);
  const axle = K.cylinder(0.6, 0.6, 6, 0xb39256, { kind: 'gold', emissive: 0xd49a52, emissiveIntensity: 0.23 });
  axle.rotation.z = Math.PI / 2;
  hinge.add(axle);
  for (const x of [-1.9, 1.9]) {
    const keel = K.box(0.46, 0.72, 36, 0x7f6240, { kind: 'gold', emissive: 0xba8d4d, emissiveIntensity: 0.16 });
    keel.position.set(x, 0.92, -18);
    keel.rotation.x = 0.105;
    deck.add(keel);
  }
  ctx.updater((dt, t) => {
    const lift = (1 + side * Math.cos(t * 1.19)) / 2;
    deck.rotation.x = 0.285 * lift * lift;
    deck.rotation.z = side * (0.06 + 0.26 * lift);
  });
}

// 岔口裂出的纸与箔沿两侧弧线飞往各自的机关；在两端收至零，循环时不穿过战斗区。
function tornStream(ctx, bank, side) {
  const { K } = ctx;
  const cold = side < 0;
  const map = ctx.matTexture(cold ? 'washi' : 'gold');
  const tint = cold ? 0x75c5e4 : 0xff9b4d;
  const pieces = [];
  for (let i = 0; i < 18; i++) {
    const paper = K.box(0.42 + K.hash01(i) * 0.5, cold ? 1.7 : 0.72, 0.045, tint, {
      kind: cold ? 'paper' : 'gold', map, emissive: tint, emissiveIntensity: 0.56,
    });
    bank.add(paper);
    pieces.push(paper);
  }
  ctx.updater((dt, t) => {
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      const u = (i / pieces.length + t * 0.15) % 1;
      const angle = u * Math.PI * 4 + i * 1.9;
      p.position.set(side * (5 + 14 * u + 1.3 * Math.sin(angle)), -7 + 15 * u * u, -23 - 19 * u + 2 * Math.cos(angle));
      p.rotation.set(angle, i * 0.8 + t, -side * angle * 0.6);
      p.scale.setScalar(Math.sin(u * Math.PI));
    }
  });
}

export function boss(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: mixHex(palette.fog, palette.ink, 0.65), fogDensity: 0.012,
    ambient: palette.ambient, hemiSky: palette.accent, hemiGround: palette.seal,
    dirColor: palette.glow, dirIntensity: 2.7,
  });
  ctx.add(K.waterFloor({ y: -10, size: [420, 420], color: 0x1b0d15, roughness: 0.28, flow: 0.88 }));
  const bank = new ctx.THREE.Group();
  bank.userData.ambient = true;
  ctx.add(bank);

  // 一枚双面扇钉：上扇向内剪，下扇向外甩。右岸两枚等径印轮反向错齿。
  const upper = scrollFan(ctx, bank, 1.19);
  const lower = scrollFan(ctx, bank, 1.19);
  upper.position.set(-17.5, 8.5, -48);
  lower.position.set(-17.5, 8.5, -49.5);
  upper.scale.setScalar(0.82);
  lower.scale.setScalar(0.74);
  ctx.updater((dt, t) => {
    const sweep = 0.17 + 0.13 * Math.sin(t * 1.19);
    upper.rotation.z = -sweep;
    lower.rotation.z = Math.PI + sweep;
  });
  for (const side of [-1, 1]) {
    const gear = printingWheel(ctx, bank, 2.38, side);
    gear.position.set(16.5 - 1.4 * side, 10.5 + 7.4 * side, -48);
    gear.rotation.y = -0.14;
    gear.scale.setScalar(0.79);
    liftBridge(ctx, bank, side);
    tornStream(ctx, bank, side);
    const accent = side < 0 ? palette.accent : palette.accent2;
    ctx.add(K.mistSheet({ x: side * 21, y: 7, z: -53, w: 37, h: 45, color: accent, opacity: 0.32, seed: 6 + side, speed: 0.065 }));
    const dust = ctx.points({ count: 86, color: accent, size: 0.19, type: 'bubble', xRange: 12, yRange: 38, zNear: -22, zFar: -62, speed: 4, seed: 10 + side });
    dust.points.position.x = side * 14;
    dust.points.position.y = 5;
    // 近景只回收低矮的残桥，不让立柱掩住开合动作。
    for (let i = 0; i < 6; i++) {
      const beam = K.box(5, 0.62, 2.6, side < 0 ? 0x435868 : 0x863c28, { kind: side < 0 ? 'stone' : 'lacquer' });
      beam.position.set(side * (10 + 3 * i), -8.5, -25 - i * 22);
      beam.rotation.set(0.08, side * K.hash01(i), side * 0.25);
      ctx.add(beam);
    }
  }
}
