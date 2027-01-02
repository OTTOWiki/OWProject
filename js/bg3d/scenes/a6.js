/** 融化的糖印与锈蚀的游乐设施；把断口和灯窗放在湿地两侧。 */
const SUGAR = 0xf2a6c0;
const MINT = 0x9fe0c8;
const RUST = 0x8a4a3a;
const RUST_DEEP = 0x421f16;
const AMBER = 0xe8cf9a;
const CREAM = 0xf6e8c8;
const FLOOR_Y = -6.2;

function mixHex(a, b, t) {
  const ar = (a >> 16) & 255; const ag = (a >> 8) & 255; const ab = a & 255;
  const br = (b >> 16) & 255; const bg = (b >> 8) & 255; const bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16)
    | (Math.round(ag + (bg - ag) * t) << 8)
    | Math.round(ab + (bb - ab) * t);
}

// 摩天轮中轴和摊位招牌共用同一枚旋糖印。
function spiralSweet(ctx, radius, glaze, backlight = 0) {
  const { K } = ctx;
  const sweet = new ctx.THREE.Group();
  const disc = K.cylinder(0.96, 1, 0.25, CREAM, {
    kind: 'ceramic', seg: 32, roughness: 0.36, emissive: CREAM, emissiveIntensity: backlight,
  });
  disc.rotation.x = Math.PI / 2;
  const coil = [];
  for (let j = 0; j <= 52; j++) {
    const a = j * 0.325;
    const r = 0.045 + j * 0.016;
    coil.push([Math.cos(a) * r, Math.sin(a) * r, 0.11]);
  }
  sweet.add(disc, K.tube(coil, 0.094, glaze, {
    kind: 'lacquer', roughness: 0.32, seg: 84, radial: 7, emissive: glaze, emissiveIntensity: 0.08,
  }));
  sweet.scale.setScalar(radius);
  return sweet;
}

function icing(ctx, parent, x, y, z, length, color) {
  // 滴尖圆、根部宽；只拉长局部纵轴，让悬糖黏在断口上。
  const drop = ctx.K.lathe([[0, -1], [0.16, -0.97], [0.19, -0.91], [0.09, -0.63],
    [0.12, -0.23], [0.27, -0.07], [0.45, 0]], color, {
    kind: 'ceramic', seg: 9, roughness: 0.24, emissive: color, emissiveIntensity: 0.1,
  });
  drop.position.set(x, y, z);
  parent.add(drop);
  ctx.updater((dt, t) => { drop.scale.y = length * (1 + 0.12 * Math.sin(0.68 * t + x)); });
}

function sugarWheel(ctx, split = false) {
  const { K } = ctx;
  const stand = new ctx.THREE.Group();
  // 给俯冲后的横摆留出轮心和断轴，锈色余光只落在机械轮廓上。
  if (split) stand.position.set(-16.5, 20.5, -77);
  else stand.position.set(-19.4, 18, -62);
  stand.userData.ambient = true;
  ctx.add(stand);
  const wheel = new ctx.THREE.Group();
  stand.add(wheel);
  const fallen = split ? new ctx.THREE.Group() : wheel;
  if (split) {
    stand.add(fallen);
    fallen.position.set(0.7, -5.7, 2.4);
    fallen.rotation.x = -0.39;
    fallen.rotation.y = 0.25;
  }
  const hub = spiralSweet(ctx, 3.25, 0xb34252, split ? 0.19 : 0);
  hub.position.z = 1.2;
  wheel.add(hub);
  const iron = split ? { kind: 'rust', emissive: 0xd0835b, emissiveIntensity: 0.12 } : { kind: 'rust' };
  for (const side of [-1, 1]) {
    const leg = K.cylinder(0.32, 0.66, split ? 29 : 26, RUST, { ...iron, seg: 7, castShadow: true });
    leg.position.set(side * (split ? 5.1 : 4.6), split ? -13.5 : -12.1, 0.5);
    leg.rotation.z = side * 0.36;
    stand.add(leg);
  }

  // 糖衣从轮缘缺口向外剥落；错轴时只在上半弧保留。
  const sector = Math.PI / 6;
  const rim = (a, r, z = 0) => [Math.cos(a) * r, Math.sin(a) * r, z];
  const pendulums = [];
  for (let i = 0; i < 12; i++) {
    const arc = i >= 6 ? fallen : wheel;
    const a = sector * i;
    const glaze = i % 2 ? 0x78d7c3 : 0xf397ac;
    const spoke = K.cylinder(0.09, 0.18, 12.6, RUST, { ...iron, seg: 6 });
    spoke.position.set(...rim(a, 6.3));
    spoke.rotation.z = a - Math.PI / 2;
    arc.add(spoke);
    if (i !== 11) {
      const edge = [0, 0.25, 0.5, 0.75, 1].map((v) => rim(a + sector * v, 12.6));
      arc.add(K.tube([edge[0], rim(a + sector / 2, 10.7), edge[4]], 0.12, RUST, {
        ...iron, seg: 4, radial: 5,
      }));
      if (i < (split ? 6 : 9)) {
        arc.add(K.tube(edge, 0.61, glaze, {
          kind: 'ceramic', seg: 7, radial: 9, roughness: 0.27, emissive: glaze, emissiveIntensity: split ? 0.32 : 0.17,
        }));
      } else {
        arc.add(K.tube(edge, split ? 0.55 : 0.29, 0xc36b48, { ...iron, seg: 6, radial: 7, metalness: 0.24 }));
      }
    }
    if (i === 10) continue;
    const cab = new ctx.THREE.Group();
    cab.position.set(...rim(a, 12.6, 1.1));
    const broken = i === 11 || (split && (i === 0 || i === 8));
    const chain = broken ? 3.6 : 0.94;
    const link = K.cylinder(0.09, 0.09, chain, RUST, { ...iron, seg: 6 });
    link.position.y = -chain / 2;
    const roof = K.lathe([[1.55, -0.22], [1.55, -0.04], [1.12, 0.31], [0.12, 0.63]], glaze,
      { kind: 'ceramic', seg: 12, roughness: 0.36, emissive: glaze, emissiveIntensity: split ? 0.13 : 0 });
    roof.position.y = -chain;
    const window = K.cylinder(1.07, 1.12, 1.18, 0x291c27, {
      kind: 'glass', seg: 8, emissive: i % 2 ? AMBER : MINT, emissiveIntensity: 0.22,
    });
    window.position.y = -chain - 0.82;
    const basket = K.lathe([[0, -0.86], [0.91, -0.78], [1.3, -0.29], [1.33, 0]],
      broken ? RUST : glaze, { kind: broken ? 'rust' : 'lacquer', seg: 12 });
    basket.position.y = -chain - 1.34;
    cab.add(link, roof, window, basket);
    arc.add(cab);
    pendulums.push({ arc, cab, window, i, broken });
  }
  if (split) {
    // 糖壳悬在上弧断口；下弧连着一根脱出的车轴，拖着两截变形的钢索。
    icing(ctx, wheel, 12.36, 0.37, 0.39, 3.9, SUGAR);
    icing(ctx, wheel, 11.78, 0.46, 0.28, 2.4, CREAM);
    const axle = K.cylinder(1.74, 1.74, 2.3, RUST, { ...iron, seg: 12 });
    axle.rotation.x = Math.PI / 2;
    fallen.add(axle);
    for (const side of [-1, 1]) {
      fallen.add(K.tube([[0, 0, 0], [side * 4, -3, 0.7], [side * 7.2, -6.9, 1.2],
        [side * 10.9, -6.3, 0]], 0.17, 0xd08859, { ...iron, seg: 15, radial: 5 }));
    }
  }
  // 卡齿时吊厢抵消轮转；脱轴后上下两弧错拍摆动，下弧灯窗全灭。
  ctx.updater((dt, t) => {
    if (split) {
      wheel.rotation.z = 0.22 + 0.18 * Math.sin(t * 0.72);
      hub.rotation.z = t * 0.77;
      fallen.rotation.z = -0.21 + 0.29 * Math.sin(t * 0.94 + 1.7);
      fallen.position.y = -5.7 + 1.5 * Math.sin(t * 0.72 + 2.3);
    } else {
      wheel.rotation.z = -0.08 + 0.21 * Math.sin(t * 0.44) + 0.02 * Math.sin(3.52 * t);
    }
    for (const { arc, cab, window, i, broken } of pendulums) {
      cab.rotation.z = -arc.rotation.z + (broken ? -0.58 : 0)
        + (broken ? 0.21 : 0.07) * Math.sin(t * 1.32 + i);
      const power = 0.5 + 0.5 * Math.tanh(4 * Math.sin(t * 0.88 - i * 0.48));
      window.material.emissiveIntensity = broken || (split && arc === fallen) ? 0.01 : 0.04 + 0.53 * power;
    }
  });
}

// 绘卷取亮部作广告纸，沿纸面自发光贴图显影，不让黑底吞掉印花。
function printSheet(ctx, crop, opts, ink, strength) {
  const texture = ctx.plateCrop(...crop);
  const paper = ctx.K.artPanel(texture, opts);
  paper.material.emissiveMap = texture;
  paper.material.emissive.setHex(ink);
  paper.material.emissiveIntensity = strength;
  return paper;
}

function candyStall(ctx, x, z, side) {
  const { K } = ctx;
  const stall = new ctx.THREE.Group();
  stall.position.set(x, FLOOR_Y, z);
  ctx.add(stall);
  const color = side > 0 ? MINT : SUGAR;
  const stick = K.cylinder(0.19, 0.33, 7.6, 0xbb7353, { kind: 'rust', seg: 8, metalness: 0.19 });
  stick.position.set(0.55 * side, 3.8, 0);
  stick.rotation.z = 0.14 * side;
  const wheel = spiralSweet(ctx, 2.65, side > 0 ? 0x408f83 : 0xd14d6c);
  wheel.position.set(0, 7.4, 0);
  stall.add(stick, wheel);
  icing(ctx, stall, -1.48, 5.5, 0.26, 1.9, color);
  icing(ctx, stall, 0.78, 5.2, 0.29, 3.35, color);
  const poster = printSheet(ctx, [0.002, 0.14, 0.16, 0.69], {
    x: 1.05 * side, y: 4.7, z: -0.7, w: 5.8, h: 10.3, rotationZ: 0.21 * side, opacity: 1,
  }, side > 0 ? 0x8efae6 : 0xffb6a0, 2.1);
  stall.add(poster);
  const trim = K.box(0.09, 10, 0.06, AMBER, { kind: 'gold', emissive: AMBER, emissiveIntensity: 0.12 });
  trim.position.set(-side * 2.66, 0, 0.06);
  poster.add(trim);
  const seal = K.box(1.22, 1.22, 0.1, 0xc04733, { kind: 'lacquer', roughness: 0.65 });
  seal.position.set(-1.65 * side, -3.91, 0.08);
  poster.add(seal);
  const puddle = K.sphere(1, color, { kind: 'ceramic', roughness: 0.3, seg: 20, seg2: 7 });
  puddle.scale.set(3.8, 0.27, 2.8);
  puddle.position.set(0.61, 0.04, 0.72);
  stall.add(puddle);
  const scrap = printSheet(ctx, [0.3, 0.002, 0.46, 0.12], {
    x: -side, y: 0.05, z: 4.6, w: 6.6, h: 3.8, rotationZ: -side * 0.53, opacity: 0.73,
  }, CREAM, 1.35);
  scrap.rotation.x = -Math.PI / 2;
  stall.add(scrap);
}

function snappedCane(ctx) {
  const { K } = ctx;
  const cane = new ctx.THREE.Group();
  cane.position.set(12.1, 19.8, -59);
  cane.userData.ambient = true;
  ctx.add(cane);
  // 糖棒弯头还挂在锈管上，脆皮从下往上脱落。
  const turn = (a) => [4.9 * Math.cos(a), 4.9 * Math.sin(a), 0];
  const hook = Array.from({ length: 13 }, (_, j) => turn(j * Math.PI / 12));
  cane.add(K.tube([[5.6, -26, 0], [4.9, -4, 0], ...hook, [-4.9, -1.6, 0]], 0.52, 0xca805a, {
    kind: 'rust', seg: 42, radial: 9, metalness: 0.22,
  }));
  for (let i = 0; i < 9; i++) {
    const arc = [0, 0.5, 1].map((k) => turn((i + k) * Math.PI / 9));
    cane.add(K.tube(arc, 1.23, i % 2 ? 0xd35a72 : CREAM, { kind: 'ceramic', seg: 4, radial: 10 }));
  }
  icing(ctx, cane, -4.9, 0.45, 0.87, 3.9, SUGAR);
  icing(ctx, cane, -3.97, 0.35, 0.57, 1.9, CREAM);
  const banner = printSheet(ctx, [0.18, 0.88, 0.62, 0.118], {
    x: 2.2, y: -4, z: -0.4, w: 11, h: 3.7, rotationZ: 0.32, opacity: 0.9,
  }, 0xffccad, 1.8);
  cane.add(banner);
  const line = K.tube([[5, -2.4, 0], [0, -4.4, 0], [-3.2, -5.84, 0], [-4.9, -1.6, 0]],
    0.11, RUST, { kind: 'rust', seg: 12, radial: 5 });
  cane.add(line);
}

// 转马是游乐场剪影：拱颈、口鼻和前后两对折腿，杆断在鞍下。
function hobbyHorse(ctx, color) {
  const { K } = ctx;
  const horse = new ctx.THREE.Group();
  const lacquer = { kind: 'lacquer', roughness: 0.46, radial: 6, seg: 10, emissive: color, emissiveIntensity: 0.09 };
  const body = K.sphere(1, color, { ...lacquer, seg2: 7 });
  body.scale.set(1.78, 0.82, 0.64);
  const saddle = K.sphere(0.86, 0x803631, { ...lacquer, seg2: 6 });
  saddle.position.y = 0.49;
  saddle.scale.set(1, 0.5, 0.87);
  const neck = K.tube([[-0.89, 0, 0], [-1.48, 1.48, 0], [-2.05, 1.75, 0], [-2.73, 1.14, 0]],
    0.48, color, lacquer);
  const ear = K.cone(0.28, 0.84, color, { ...lacquer, seg: 5 });
  ear.position.set(-1.58, 2.37, 0);
  ear.rotation.z = -0.31;
  const tail = K.tube([[1.3, 0, 0], [2, 0.48, 0], [2.55, -0.13, 0], [3.14, -0.34, 0]],
    0.25, RUST, lacquer);
  horse.add(body, saddle, neck, ear, tail);
  for (const side of [-1, 1]) {
    for (const depth of [-1, 1]) {
      const knee = 1.74 + depth * 0.41;
      horse.add(K.tube([[side, 0, 0.3 * depth], [side * knee, -0.84, 0.36 * depth],
        [side * knee + 0.65, -1.74 - 0.28 * depth, 0.36 * depth]], 0.19, color, lacquer));
    }
  }
  return horse;
}

function fallingCarousel(ctx) {
  const { K } = ctx;
  const ride = new ctx.THREE.Group();
  ride.position.set(13.7, 15.4, -70);
  ride.rotation.z = Math.PI - 0.33;
  ride.rotation.x = 0.18;
  ride.userData.ambient = true;
  ctx.add(ride);
  const pole = K.cylinder(0.66, 0.93, 17.8, RUST, { kind: 'rust', seg: 9 });
  const deck = K.cylinder(9.6, 9.1, 1.05, 0xbf6e52, { kind: 'rust', seg: 28, castShadow: true });
  deck.position.y = -6.3;
  ride.add(pole, deck);
  const canopy = new ctx.THREE.Group();
  canopy.position.y = 5.32;
  canopy.rotation.z = -0.28;
  ride.add(canopy);
  const crown = K.cone(10, 5, 0x974854, { kind: 'fabric', seg: 16, castShadow: true });
  crown.position.y = 2.5;
  const finial = K.lathe([[0.1, 0], [1.2, 0.45], [1.3, 1.13], [0.42, 2.13], [0, 3.2]],
    AMBER, { kind: 'gold', seg: 14 });
  finial.position.y = 4.62;
  canopy.add(crown, finial);
  // 绘卷拼成篷檐，缺口露出锈色骨架；灯沿逆向旋转。
  const bulbs = [];
  const skirts = [];
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    const panel = new ctx.THREE.Group();
    panel.rotation.y = angle;
    canopy.add(panel);
    if (i !== 3 && i !== 4) {
      const motif = i % 6;
      skirts[motif] ??= printSheet(ctx, [0.02 + motif * 0.13, 0.884, 0.17, 0.11], {
        w: 3.91, h: 2.11, opacity: 1,
      }, i % 2 ? 0xffb6aa : 0xbdf6da, 3.35);
      const skirt = skirts[motif].clone();
      skirt.position.set(0, -0.89, 9.81);
      panel.add(skirt);
      const bulb = K.sphere(0.29, 0x513428, { kind: 'glass', emissive: AMBER, seg: 8, seg2: 6 });
      bulb.position.set(0, -1.71, 10);
      panel.add(bulb);
      bulbs.push(bulb);
    }
    const rib = K.cylinder(0.1, 0.18, 11.2, 0xcc855b, {
      kind: 'rust', seg: 6, emissive: 0xdf9667, emissiveIntensity: 0.11,
    });
    rib.position.set(0, 2.55, 5.03);
    rib.rotation.x = -Math.atan(2);
    panel.add(rib);
  }
  const rotor = new ctx.THREE.Group();
  ride.add(rotor);
  const horses = [];
  for (let i = 0; i < 5; i++) {
    const bay = new ctx.THREE.Group();
    bay.rotation.y = i * Math.PI * 0.4;
    const shaft = K.cylinder(0.17, 0.16, 8.6, 0xbb8052, { kind: 'rust', seg: 7 });
    shaft.position.set(0, -1.82, 7.4);
    const horse = hobbyHorse(ctx, i % 2 ? MINT : CREAM);
    horse.position.z = 7.4;
    horse.rotation.z = i === 1 ? 1.1 : 0.19;
    bay.add(shaft, horse);
    rotor.add(bay);
    horses.push(horse);
  }
  icing(ctx, canopy, -8.31, 0, 4.7, -4.3, SUGAR);
  icing(ctx, canopy, -6.95, 0, 6.53, -2.6, CREAM);
  ctx.updater((dt, t) => {
    rotor.rotation.y = 0.12 + t * 0.23;
    canopy.rotation.y = -t * 0.14;
    ride.rotation.z = Math.PI - 0.33 + 0.095 * Math.sin(t * 0.68);
    horses.forEach((horse, i) => { horse.position.y = -0.72 + Math.sin(t * 1.5 + i * 2); });
    bulbs.forEach((bulb, i) => {
      bulb.material.emissiveIntensity = 0.18 + 0.81 * Math.pow(0.5 + 0.5 * Math.cos(t * 2.2 + i), 2);
    });
  });
}

// 断掉的篷架扎进浅水，带着成片的旧广告纸和脱落的条纹糖壳。
function wreckage(ctx, side, z) {
  const { K } = ctx;
  const debris = new ctx.THREE.Group();
  debris.position.set(side * 10.9, FLOOR_Y, z);
  ctx.add(debris);
  const strut = K.tube([[-side * 3, 0, 0], [-side, 1.6, 0], [side * 2.8, 4.8, -0.3],
    [side * 3.42, 7.9, -0.5]], 0.38, 0xd28a67, { kind: 'rust', seg: 12, radial: 8 });
  const shard = spiralSweet(ctx, 2.77, side > 0 ? 0xbb3f59 : 0x3e9d8f);
  shard.rotation.x = -0.97;
  shard.position.set(-0.3 * side, 0.89, 1.21);
  debris.add(strut, shard);
  for (let i = 0; i < 3; i++) {
    const scrap = printSheet(ctx, [0.01, 0.21 + i * 0.18, 0.15, 0.17], {
      x: side * (i * 1.36 - 0.8), y: 1.18 + i * 1.1, z: -0.29,
      w: 1.94, h: 3.3 + i, rotationZ: -side * (0.38 + i * 0.17), opacity: 1,
    }, i === 1 ? 0x92dccc : 0xffca8e, 2.9);
    debris.add(scrap);
  }
}

function midway(ctx, collapsed) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.ink, fogColor: mixHex(collapsed ? 0x704738 : 0x63465b, palette.ink, 0.56), fogDensity: 0.014,
    ambient: palette.ambient, ambientIntensity: 0.63, hemiSky: MINT, hemiGround: RUST_DEEP,
    hemiIntensity: 0.66, dirColor: collapsed ? 0xffac7f : 0xffe2cb, dirIntensity: 2.2,
  });
  ctx.scene.environmentIntensity = 0.6;
  const sky = printSheet(ctx, [0, 0.01, 1, 0.98], {
    x: 0, y: 4, z: -105, w: 139, h: 137, opacity: 1, tint: 0xb19ca8,
  }, 0xffccd0, 1.15);
  sky.userData.ambient = true;
  sky.material.fog = false;
  ctx.add(sky);
  ctx.add(K.waterFloor({ y: FLOOR_Y, color: 0x1d101a, roughness: 0.53, normalScale: 0.19,
    metalness: 0.07, envMapIntensity: 0.29, flow: 0.31 }));
  const moon = K.moon(collapsed
    ? { x: 24, y: 23, z: -86, r: 18, color: 0xe58663, halo: 0xe68454, haloOpacity: 0.31 }
    : { x: -31, y: 30, z: -94, r: 14.2, color: 0xe7ac94, halo: 0xcb725e, haloOpacity: 0.19 });
  ctx.add(moon);
  sugarWheel(ctx, collapsed);
}

export function mid(ctx) {
  const { K } = ctx;
  midway(ctx, false);
  snappedCane(ctx);
  candyStall(ctx, -10.4, -33, -1);
  candyStall(ctx, 12.8, -65, 1);
  for (const side of [-1, 1]) {
    const flag = printSheet(ctx, [side < 0 ? 0.02 : 0.81, 0.18, 0.17, 0.64], {
      x: 8.8 * side, y: -1, z: side < 0 ? -98 : -128, w: 5.6, h: 11, rotationZ: side * 0.34, opacity: 1,
    }, side < 0 ? MINT : SUGAR, 1.9);
    ctx.add(flag);
  }
  ctx.add(K.mistSheet({ x: 0, y: -2, z: -50, w: 104, h: 24, color: 0x77536a, opacity: 0.19 }));
  ctx.points({ count: 58, color: 0xe1b5a4, size: 0.14, type: 'paper', xRange: 42, yRange: 28,
    zNear: -18, zFar: -76, speed: 1.1, seed: 23 });
  ctx.setSpeed(10.5);
  ctx.setSway(0.34, 0.18);
}

export function boss(ctx) {
  midway(ctx, true);
  fallingCarousel(ctx);
  wreckage(ctx, -1, -38);
  wreckage(ctx, 1, -47);
  const { K } = ctx;
  ctx.add(K.mistSheet({ x: 0, y: -2, z: -44, w: 106, h: 24, color: 0x8d574f, opacity: 0.22 }));
  ctx.points({ count: 72, color: 0xc47c5d, size: 0.19, type: 'paper', xRange: 44, yRange: 35,
    zNear: -25, zFar: -79, speed: 2.9, seed: 93 });
  ctx.setSpeed(14);
  ctx.setSway(0.48, 0.23);
}
