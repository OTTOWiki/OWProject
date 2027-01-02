/**
 * 推销集市：金箔喇叭朝过道喊价，连号入会券从两边挤进画框。
 */
const GOLD = 0xe3b64d;
const GOLD_HOT = 0xffdf9a;
const RED_DEEP = 0x7a1c12;
const CREAM = 0xf3e2b6;
const FLOOR_Y = -5.8;

// 在同一张和纸上套印票面、齿孔、价码和斜盖的朱印，场内的票串共用印版。
function coupon(ctx, title, price, seal) {
  const paper = ctx.K.makeCanvas(256, 432);
  const c = paper.getContext('2d');
  c.drawImage(ctx.matTexture('washi').image, 0, 0, 256, 432);
  c.fillStyle = 'rgba(255,220,150,0.65)';
  c.fillRect(0, 0, 256, 432);
  c.strokeStyle = '#77342b';
  c.lineWidth = 5;
  c.strokeRect(12, 12, 232, 408);
  c.fillStyle = '#55302b';
  for (let i = 0; i < 36; i++) c.fillRect(30 + i * 5.5, 32, 1 + (i * 7) % 4, 27);
  c.fillStyle = '#9f3528';
  c.fillRect(23, 71, 210, 127);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold 90px "Noto Serif CJK SC", serif';
  c.fillStyle = '#fff1c9';
  c.fillText(title, 128, 137);
  c.setLineDash([9, 7]);
  c.beginPath();
  c.moveTo(6, 229);
  c.lineTo(250, 229);
  c.stroke();
  c.setLineDash([]);
  c.fillStyle = '#3d2320';
  c.font = 'bold 78px serif';
  c.fillText(price, 128, 302, 206);
  c.save();
  c.translate(150, 368);
  c.rotate(-0.22);
  c.strokeStyle = c.fillStyle = '#ab322a';
  c.strokeRect(-81, -30, 162, 60);
  c.font = 'bold 45px "Noto Serif CJK SC", serif';
  c.fillText(seal, 0, 2);
  c.restore();
  c.globalCompositeOperation = 'destination-out';
  for (const x of [0, 256]) {
    c.beginPath();
    c.arc(x, 229, 20, 0, Math.PI * 2);
    c.fill();
  }
  for (const y of [0, 432]) {
    for (let x = 0; x <= 256; x += 16) {
      c.beginPath();
      c.arc(x, y, 5, 0, Math.PI * 2);
      c.fill();
    }
  }
  return printedTexture(ctx, paper);
}

function printedTexture(ctx, paper) {
  const tex = new ctx.THREE.CanvasTexture(paper);
  tex.colorSpace = ctx.THREE.SRGBColorSpace;
  return tex;
}

function printedPanel(ctx, tex, opts) {
  const p = ctx.K.artPanel(tex, { ...opts, opacity: 1 });
  p.material.emissiveMap = tex;
  p.material.emissive.setHex(0xffecd2);
  p.material.alphaTest = 0.5;
  p.material.transparent = false;
  return p;
}

/** 扬声筒：朱漆外壳翻折成喇叭口，金箔包边与音栓分开受光。 */
function salesHorn(ctx, side) {
  const { K } = ctx;
  const horn = new ctx.THREE.Group();
  const bell = K.lathe([
    [0.22, -1.9], [0.32, -1.3], [0.43, -0.82], [0.66, -0.4], [1, -0.04],
    [1, 0], [0.94, 0], [0.59, -0.37], [0.37, -0.8], [0.21, -1.36], [0, -1.36],
  ], 0xd45739, { kind: 'lacquer', seg: 32, emissive: 0x77271b, emissiveIntensity: 0.38 });
  const lip = K.torus(1, 0.055, GOLD, {
    kind: 'gold', radial: 5, tubular: 36, emissive: GOLD_HOT, emissiveIntensity: 0.45,
  });
  lip.rotation.x = Math.PI / 2;
  const cone = K.lathe([[0.3, -1.1], [0.16, -0.37], [0.17, -0.21], [0, -0.2]], GOLD, {
    kind: 'gold', seg: 20, emissive: GOLD, emissiveIntensity: 0.32,
  });
  const mount = K.cylinder(0.41, 0.38, 0.55, 0x3b2522, { kind: 'metal' });
  mount.position.y = -1.82;
  horn.add(bell, lip, cone, mount);
  horn.rotation.set(Math.PI * 0.61, 0, side * 0.94);
  return horn;
}

// 随行的兜售机：从两侧探头，灯光沿入会券逐张追价。
function hawker(ctx, side, plates) {
  const { K } = ctx;
  const cart = new ctx.THREE.Group();
  cart.userData.ambient = true;
  cart.position.set(side * 3.32, side < 0 ? 0.25 : -0.5, -9.7);
  ctx.add(cart);
  const horn = salesHorn(ctx, side);
  horn.position.set(side * 0.17, 4.47, -0.32);
  cart.add(horn);
  const stem = K.tube([[0, -3.9, -0.4], [0.4 * side, 3.65, -0.55], [1.7 * side, 4.9, -1.4]],
    0.09, GOLD, { kind: 'gold', seg: 12, radial: 6 });
  cart.add(stem);
  const tickets = plates.map((tex, i) => {
    const p = printedPanel(ctx, tex, { x: 0, y: 2.5 - 1.88 * i, z: 0.055 * i, w: 1.17, h: 1.97 });
    cart.add(p);
    return p;
  });
  ctx.updater((dt, t) => {
    const phase = t * 1.72 + side * 0.7;
    const shout = Math.pow(0.5 + 0.5 * Math.cos(phase), 5);
    horn.rotation.z = side * (0.94 - 0.24 * shout);
    horn.scale.setScalar(0.91 + 0.13 * shout);
    for (let i = 0; i < tickets.length; i++) {
      const p = tickets[i];
      const lit = Math.pow(0.5 + 0.5 * Math.cos(phase - 1.5 * i), 5);
      p.rotation.z = side * (i % 2 ? -0.08 : 0.08) + 0.06 * Math.sin(phase - i);
      p.position.y = 2.5 - 1.88 * i + 0.13 * lit;
      p.material.emissiveIntensity = 0.12 + 0.63 * lit;
    }
  });
}

/** 摊前的尖碑、斜撑的金屏风和披下来的绘卷连成一个摊位，一同回收。 */
function stall(ctx, side, index, crop) {
  const { K } = ctx;
  const g = new ctx.THREE.Group();
  const h = 8 + K.rr(index + side * 37, 0, 6);
  const stone = K.cylinder(0.62, 1.25, h, 0x44332c, {
    kind: 'granite', seg: 4, castShadow: true, roughness: 0.82,
  });
  stone.position.y = h / 2;
  stone.rotation.y = Math.PI / 4;
  const tip = K.cone(0.67, 2.3, GOLD, {
    kind: 'gold', seg: 4, emissive: 0xc2863c, emissiveIntensity: 0.12,
  });
  tip.position.y = h + 1.15;
  tip.rotation.y = Math.PI / 4;
  const trim = K.box(1.16, 0.26, 1.16, GOLD, { kind: 'gold', emissive: GOLD, emissiveIntensity: 0.22 });
  trim.position.y = h;
  g.add(stone, tip, trim);
  const screen = K.curtain({ x: side * 3, y: h * 0.49, z: -1, w: 5, h: h * 0.96, texture: crop, color: 0xffedde });
  screen.rotation.y = side * 0.45;
  screen.material.emissiveMap = crop;
  screen.material.emissive.setHex(0xffeedf);
  screen.material.emissiveIntensity = 1.12;
  g.add(screen);
  const foil = K.artPanel(ctx.matTexture('gold'), {
    x: side * 3, y: h * 0.9, z: 0.5, w: 6.3, h: 3.5, tint: 0xbf6c49,
  });
  foil.rotation.x = 1.04;
  foil.material.transparent = false;
  const fringe = K.box(6.3, 0.5, 0.15, RED_DEEP, { kind: 'lacquer', emissive: 0x8d3d28, emissiveIntensity: 0.2 });
  fringe.position.set(side * 3, h * 0.9 - 1.05, 2);
  const ledge = K.box(6.3, 1.1, 4.3, 0x271c21, { kind: 'wood', roughness: 0.9 });
  ledge.position.set(side * 3, 0.55, 0);
  g.add(foil, fringe, ledge);
  return g;
}

export function mid(ctx) {
  const { K } = ctx;
  ctx.atmosphere({
    fogColor: 0x39302e, fogDensity: 0.023, ambient: 0x9a7f7b, ambientIntensity: 0.6,
    hemiSky: 0xffe1bf, hemiGround: 0x39273b, hemiIntensity: 0.72, dirColor: 0xffdeb6, dirIntensity: 2.05,
  });
  ctx.scene.environmentIntensity = 0.7;
  ctx.add(K.waterFloor({
    y: FLOOR_Y, size: [340, 420], color: 0x0f1119, normalScale: 0.22, roughness: 0.56,
    envMapIntensity: 0.24, metalness: 0.08, flow: 0.44,
  }));
  const backdrop = K.artPanel(ctx.plateCrop(0, 0.04, 1, 0.88), {
    x: 0, y: 10, z: -100, w: 240, h: 150, tint: 0xc3a9a4,
  });
  backdrop.userData.ambient = true;
  backdrop.material.transparent = false;
  backdrop.material.fog = false;
  backdrop.material.emissive.setHex(0x251a20);
  backdrop.material.emissiveIntensity = 0.85;
  ctx.add(backdrop);
  const tickets = [coupon(ctx, '入会', '¥99', '限时'), coupon(ctx, '升级', '¥999', '必买'), coupon(ctx, '返利', '¥9999', '拉新')];
  backdrop.userData.disposeTextures = tickets;
  ctx.add(K.mistSheet({ x: 0, y: 3, z: -66, w: 168, h: 40, color: 0xc78f67, opacity: 0.08, seed: 48 }));
  for (const side of [-1, 1]) {
    hawker(ctx, side, tickets);
    const crop = ctx.plateCrop(side < 0 ? 0 : 0.84, 0.35, 0.16, 0.57);
    for (let i = 0; i < 8; i++) {
      const booth = stall(ctx, side, i, crop);
      booth.position.set(side * (6.7 + (i % 3) * 1.7), FLOOR_Y, -18 - i * 18.75 + side * 3);
      ctx.add(booth);
    }
    const pile = K.coinField({ x: side * 6.3, y: FLOOR_Y + 0.12, z: -16, count: 18, spread: 5, seed: side + 19 });
    pile.userData.ambient = true;
    ctx.add(pile);
  }
  ctx.points({ count: 65, color: CREAM, size: 0.15, type: 'paper', xRange: 27, yRange: 26, zNear: -16, zFar: -76, speed: 2.4, seed: 27 });
  ctx.setSpeed(10.5);
  ctx.setSway(0.36, 0.18);
}

// 圆形红蜡烫印钳：滚轮每转一齿，钳口向下压一版。
function sealFace(ctx) {
  const paper = ctx.K.makeCanvas(384, 384);
  const c = paper.getContext('2d');
  c.translate(192, 192);
  c.beginPath();
  c.arc(0, 0, 191, 0, 2 * Math.PI);
  c.clip();
  c.drawImage(ctx.matTexture('gold').image, -192, -192, 384, 384);
  c.fillStyle = 'rgba(132, 19, 16, 0.86)';
  c.fillRect(-192, -192, 384, 384);
  c.strokeStyle = c.fillStyle = '#ffe4a5';
  c.lineWidth = 7;
  c.beginPath();
  c.arc(0, 0, 173, 0, 2 * Math.PI);
  c.stroke();
  c.font = 'bold 146px serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('VIP', 0, -16, 288);
  c.font = 'bold 62px "Noto Serif CJK SC", serif';
  c.fillText('专享', 0, 92);
  for (let i = -2; i <= 2; i++) {
    c.save();
    c.rotate(i * 0.32);
    c.fillRect(-7, -151, 14, 31);
    c.restore();
  }
  return printedTexture(ctx, paper);
}

function stampWheel(ctx, side, face) {
  const { K } = ctx;
  const g = new ctx.THREE.Group();
  const rim = K.torus(1.28, 0.12, GOLD, {
    kind: 'gold', radial: 6, tubular: 40, emissive: 0xeaa958, emissiveIntensity: 0.5,
  });
  const hub = K.cylinder(1.28, 1.28, 0.42, GOLD, { kind: 'gold', seg: 36 });
  hub.rotation.x = Math.PI / 2;
  hub.position.z = -0.21;
  const vip = printedPanel(ctx, face, { w: 2.41, h: 2.41, z: 0.03 });
  vip.rotation.z = 0.16 * side;
  g.add(rim, hub, vip);
  const gear = new ctx.THREE.Group();
  for (let i = 0; i < 16; i++) {
    const angle = Math.PI * i / 8;
    const tooth = K.box(0.2, 0.37, 0.32, GOLD, { kind: 'gold', emissive: 0xd38e45, emissiveIntensity: 0.26 });
    tooth.position.set(-Math.sin(angle) * 1.38, Math.cos(angle) * 1.38, -0.15);
    tooth.rotation.z = angle;
    gear.add(tooth);
  }
  g.add(gear);
  return { g, vip, gear };
}

function press(ctx, frame, side, face, plates) {
  const { K } = ctx;
  const machine = new ctx.THREE.Group();
  machine.position.set(side * 5.75, side * 0.48, -18);
  frame.add(machine);
  const wheel = stampWheel(ctx, side, face);
  machine.add(wheel.g);
  const tray = K.box(2.8, 0.72, 0.76, RED_DEEP, { kind: 'lacquer', emissive: 0x8a2831, emissiveIntensity: 0.25 });
  tray.position.y = 1.02;
  const roller = K.cylinder(0.2, 0.2, 2.95, GOLD, { kind: 'gold', emissive: GOLD_HOT, emissiveIntensity: 0.29 });
  roller.rotation.z = Math.PI / 2;
  roller.position.set(0, 0.78, 0.4);
  machine.add(tray, roller);
  for (let i = 0; i < 3; i++) {
    const horn = salesHorn(ctx, side);
    horn.position.set(side * (i - 1.25) * 1.37, 4.87 - i * 0.26, -0.78);
    horn.scale.setScalar(0.99 - 0.14 * i);
    horn.rotation.z = side * (1.05 - i * 0.2);
    machine.add(horn);
  }
  const strip = [...plates, ...plates].map((tex) => {
    const ticket = printedPanel(ctx, tex, { w: 1.92, h: 3.24, z: -0.05 });
    machine.add(ticket);
    return ticket;
  });
  ctx.updater((dt, t) => {
    const beat = t * 1.15 + side * 0.16;
    const cycle = beat - Math.floor(beat);
    const strike = Math.pow(Math.cos(cycle * Math.PI), 8);
    const feed = Math.floor(beat) + 0.5 - 0.5 * Math.cos(cycle * Math.PI);
    wheel.g.position.set(0, 3 - strike * 0.43, 0.36);
    wheel.gear.rotation.z = side * feed * Math.PI / 8;
    wheel.vip.material.emissiveIntensity = 0.52 + strike * 0.67;
    roller.material.emissiveIntensity = 0.27 + strike * 0.75;
    for (let i = 0; i < strip.length; i++) {
      const p = strip[i];
      const distance = (i + feed + strip.length) % strip.length - 1;
      p.visible = distance > 0;
      const length = Math.min(1, Math.max(0.001, distance));
      p.scale.y = length;
      p.position.y = 0.89 - 2.5 * distance + length * 1.45;
      p.position.x = side * 0.18 * Math.sin(2.7 * distance);
      p.position.z = -0.05 + 0.21 * distance;
      p.rotation.z = side * Math.sin(distance * 3.8) * 0.16;
      p.rotation.x = 0.28 * Math.cos(distance * 3.1);
      p.material.emissiveIntensity = 0.39 + 0.53 * strike * Math.exp(-distance * distance);
    }
  });
}

function recruitmentHall(ctx) {
  const { K } = ctx;
  const hall = new ctx.THREE.Group();
  hall.userData.ambient = true;
  ctx.add(hall);
  const backdrop = K.artPanel(ctx.plateCrop(0, 0.34, 1, 0.66), { w: 180, h: 100, z: -87, y: 10 });
  backdrop.material.transparent = false;
  backdrop.material.emissiveMap = backdrop.material.map;
  backdrop.material.emissive.setHex(0xffcf9b);
  backdrop.material.emissiveIntensity = 1.8;
  hall.add(backdrop);
  for (let i = 0; i < 8; i++) {
    const step = K.box(43 - 4.7 * i, 2.2, 6.5, i % 2 ? 0x67413a : 0x4b2f32, {
      kind: 'lacquer', roughness: 0.87, emissive: 0x7c4033, emissiveIntensity: 0.24,
    });
    step.position.set(0, FLOOR_Y + 1 + 2.1 * i, -45 - i * 2.8);
    hall.add(step);
  }
  for (const side of [-1, 1]) {
    const print = ctx.plateCrop(side < 0 ? 0 : 0.87, 0.21, 0.13, 0.76);
    for (let i = 0; i < 6; i++) {
      const x = side * (8.2 + i * 1.35);
      const z = -23 - 8 * i;
      const panel = K.curtain({ x: x + side * 3.2, y: 7, z, w: 6.1, h: 24, texture: print, color: 0xffddba });
      panel.rotation.y = side * 0.52;
      panel.material.emissiveMap = print;
      panel.material.emissive.setHex(0xffcfaf);
      panel.material.emissiveIntensity = 2.65;
      hall.add(panel);
      const spike = K.obelisk({ x, y: 18, z: z + 1.8, scale: 1.25, color: 0xb2703e, gold: GOLD_HOT });
      spike.rotation.z = Math.PI;
      const ring = K.torus(0.86, 0.084, GOLD, {
        kind: 'gold', emissive: GOLD_HOT, radial: 4, tubular: 16,
      });
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 9.9;
      spike.add(ring);
      hall.add(spike);
      ctx.updater((dt, t) => {
        const pulse = Math.pow(Math.cos(Math.PI * (t * 1.15 + side * 0.16 + i / 6)), 8);
        spike.position.y = 18 + i * 0.95 - pulse * 0.8;
        ring.material.emissiveIntensity = 0.08 + pulse * 0.63;
      });
    }
  }
}

export function boss(ctx) {
  const { K, camera } = ctx;
  ctx.atmosphere({
    fogColor: 0x46252c, fogDensity: 0.017, ambient: 0xb49896, ambientIntensity: 0.62,
    hemiSky: 0xffe5bc, hemiGround: 0x432438, hemiIntensity: 0.8, dirColor: GOLD_HOT, dirIntensity: 2.22,
  });
  ctx.scene.environmentIntensity = 0.7;
  ctx.add(K.waterFloor({ y: FLOOR_Y, color: 0x1c1420, roughness: 0.48, normalScale: 0.15, envMapIntensity: 0.28 }));
  // 三批镀金筹码：水面两侧和返利台顶。先安装实例再裁屏风，裁片构建失败也由舞台统一释放。
  for (const side of [-1, 1, 0]) {
    const coins = K.coinField({
      x: side * 6.1, y: side ? FLOOR_Y + 0.12 : 11.15, z: side ? -18 : -64,
      count: side ? 24 : 35, spread: side ? 6 : 9, seed: side + 17,
    });
    coins.userData.ambient = true;
    ctx.add(coins);
  }
  recruitmentHall(ctx);
  ctx.add(K.mistSheet({ x: 0, y: 2, z: -41, w: 90, h: 25, color: 0xd98661, opacity: 0.07, seed: 27 }));
  const frame = new ctx.THREE.Group();
  frame.userData.ambient = true;
  frame.position.y = 1.4;
  ctx.add(frame);
  const plates = [coupon(ctx, '拉新', '×3', '返利'), coupon(ctx, '代理', '×9', '晋级'), coupon(ctx, '总代', '×27', '独享')];
  const face = sealFace(ctx);
  frame.userData.disposeTextures = [...plates, face];
  for (const side of [-1, 1]) press(ctx, frame, side, face, plates);
  // 喊价机跟随扫视的方向，留出两侧的票带；后台金屏保持世界朝向，形成横移视差。
  ctx.updater(() => {
    frame.position.x = camera.position.x;
    frame.rotation.copy(camera.rotation);
    const scale = Math.tan(camera.fov * Math.PI / 360) / 0.54;
    frame.scale.set(scale, scale, 1);
  });
  ctx.points({ count: 78, color: GOLD_HOT, size: 0.18, type: 'paper', xRange: 38, yRange: 24, zNear: -18, zFar: -80, speed: 4.3, seed: 62 });
  ctx.setSpeed(14.5);
  ctx.setSway(0.5, 0.24);
}
