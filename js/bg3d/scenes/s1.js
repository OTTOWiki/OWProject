const WATERLINE = -1.5;

// 纸月停在断梁之间，墨版从右上方缓缓错印；水下只留偏离月心的套色线。
function paperMoon(ctx) {
  const { K } = ctx;
  const sky = new ctx.THREE.Group();
  sky.userData.ambient = true;
  sky.position.set(8.6, 16.5, -42);
  const moon = K.sphere(7.9, 0xffe9b3, {
    kind: 'granite', seg: 48, seg2: 24, map: ctx.matTexture('washi'),
    emissive: 0xffecbe, emissiveIntensity: 0.36, normalScale: 0.32,
  });
  moon.scale.z = 0.14;
  const ink = K.sphere(7.5, 0x243d37, { kind: 'paper', map: ctx.matTexture('ink'), seg: 48 });
  ink.position.z = 1.45;
  ink.scale.z = 0.035;
  sky.add(moon, ink);
  for (const [r, y, start, length] of [[8.6, 0, 0.1, 5.7], [9.1, 0, 2.6, 2.3], [8, -30, 0.4, 4.6], [8.8, -30, 3.1, 2.9]]) {
    const arc = new ctx.THREE.Mesh(
      new ctx.THREE.RingGeometry(r, r + 0.15, 72, 1, start, length),
      K.basic(y ? 0x76afa1 : 0xbfa36f),
    );
    arc.position.set(y ? -3 : 0, y, 0.1);
    sky.add(arc);
  }
  ctx.add(sky);
  ctx.updater((dt, t) => {
    ink.position.x = 10.8 + 4.7 * Math.cos(t * 0.27);
    ink.position.y = 4.5 + 1.5 * Math.sin(t * 0.27);
  });
}

// 水下是还没被拆开的另一份鸟居底稿，保留过长的辅助线和错位的复笔。
function underdrawing(ctx, gate, span, h) {
  const pts = [];
  function stroke(x, y, endX, endY) {
    pts.push(x, -y, 0, endX, -endY, 0);
  }
  for (const sign of [-1, 1]) {
    const x = sign * span;
    for (const dx of [-0.32, 0.32]) stroke(x + dx, 0, x + dx, h + 1.2);
    stroke(x - 0.9, 0.6, x + 0.9, 0.6);
    stroke(x, h, x * 1.28, h + 0.6);
    stroke(x, h + 0.3, x * 1.28, h + 1.1);
  }
  for (const dy of [0, 0.3, -1.6, -2]) stroke(-span, h + dy, span, h + dy);
  stroke(-span * 1.2, h - 1.1, -span * 0.25, h - 1.1);
  const geo = new ctx.THREE.BufferGeometry();
  geo.setAttribute('position', new ctx.THREE.Float32BufferAttribute(pts, 3));
  const lines = new ctx.THREE.LineSegments(geo, new ctx.THREE.LineBasicMaterial({ color: 0x80b3a6 }));
  gate.add(lines);
  ctx.updater((dt, t) => {
    lines.position.x = -0.45 + Math.sin(t * 0.78 + span) * 0.28;
    lines.rotation.z = Math.sin(t * 0.42 + h) * 0.035;
  });
}

function splitGate(ctx, x, z, span, h, i) {
  const { K } = ctx;
  const gate = new ctx.THREE.Group();
  gate.position.set(x, WATERLINE, z);
  const red = { kind: 'lacquer', castShadow: true, emissive: 0x602621, emissiveIntensity: 0.48 };
  for (const side of [-1, 1]) {
    const post = K.cylinder(0.36, 0.48, h, 0xa34234, { ...red, seg: 12 });
    post.position.set(side * span, h / 2, 0);
    const foot = K.cylinder(0.56, 0.72, 1.25, 0x292627, { kind: 'granite', seg: 12 });
    foot.position.set(side * span, 0.62, 0);
    const collar = K.cylinder(0.55, 0.55, 0.18, 0xeec784, { kind: 'gold', seg: 12 });
    collar.position.set(side * span, 1.32, 0);
    // 左右檐独立断开，内缘不跨越月轮。
    const end = side === 1 ? -1.1 : -span * 0.88;
    const cap = K.tube([[end, 0, 0], [0, 0.15, 0], [2.4, 0.82, 0]], 0.38, 0x30212a,
      { kind: 'wood', castShadow: true, seg: 12, radial: 8 });
    cap.position.set(side * span, h, 0);
    cap.rotation.y = side === 1 ? 0 : Math.PI;
    const lintel = K.box(1.9 - end, 0.41, 0.56, 0xb64530, red);
    lintel.position.set(side * (span + (end + 1.9) / 2), h - 0.37, 0);
    const brace = K.box(3.8, 0.37, 0.58, 0x922f2b, red);
    brace.position.set(side * (span - 0.56), h - 2.1, 0);
    if ((side === 1) === (i % 2 === 0)) {
      brace.rotation.z = side * 0.24;
      brace.position.y -= 0.47;
    }
    gate.add(post, foot, collar, cap, lintel, brace);
    for (let j = 0; j < 2; j++) {
      const ripple = K.ring(1.2 + j, 1.26 + j, 0x91aa8a, { opacity: 0.32 });
      ripple.position.set(side * span, 0.04, 0);
      ripple.rotation.x = -Math.PI / 2;
      gate.add(ripple);
      ctx.animate(ripple, { pulse: { amp: 0.12, speed: 1.2, phase: i + j } });
    }
  }
  underdrawing(ctx, gate, span, h);
  return ctx.add(gate);
}

function tornPrint(ctx, side, x, y, z, stamped) {
  const { K } = ctx;
  const sheet = new ctx.THREE.Group();
  sheet.position.set(x, y, z);
  const paper = K.panel(ctx.matTexture('washi'), { w: 4.8, h: 9.2, z: 0, color: 0xe4cfa7, fog: true });
  sheet.add(paper);
  const plate = ctx.plateCrop(side < 0 ? 0.005 : 0.81, 0.67, 0.185, 0.32);
  const art = K.artPanel(plate, { z: 0.045, w: 4.25, h: 8.55, opacity: 1 });
  art.material.emissiveMap = plate;
  art.material.emissive.setHex(0xffedcc);
  art.material.emissiveIntensity = 1.35;
  const foil = K.panel(ctx.matTexture('gold'), { x: side * 1.84, z: 0.08, w: 0.13, h: 8.55, fog: true });
  sheet.add(art, foil);
  if (stamped) {
    const seal = K.giantSeal({ x: -side * 0.48, y: -2.62, z: 0.12, size: 1.65, text: '稿', color: 0xa6362c, glow: 0x863e26 });
    seal.rotation.z = -0.08;
    sheet.add(seal);
  }
  // 边角被风掀走，透过断口还能看见下一层画稿。
  for (let j = 0; j < 4; j++) {
    const scrap = K.panel(j === 1 ? plate : ctx.matTexture('washi'), {
      x: -side * (3.08 + j * 0.51), y: 3.4 - j * 0.95, z: 0.18 + j * 0.3,
      w: 0.76 - j * 0.13, h: 1.24 - j * 0.16, color: 0xe6d5ad, fog: true,
    });
    scrap.rotation.z = side * (0.12 + j * 0.3);
    sheet.add(scrap);
    ctx.animate(scrap, { spinY: side * (0.42 + j * 0.12) });
  }
  ctx.add(sheet);
  ctx.updater((dt, t) => {
    sheet.rotation.z = side * (0.18 + 0.09 * Math.sin(t * 0.34 + z));
    sheet.rotation.y = side * (-0.3 + 0.21 * Math.cos(t * 0.52 + x));
    sheet.position.y = y + 0.58 * Math.sin(t * 0.57 + x);
  });
}

export function mid(ctx) {
  const { palette, K } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: 0x253f3b, fogDensity: 0.022,
    ambient: palette.ambient, hemiSky: palette.glow, hemiGround: palette.ink,
    dirColor: 0xffdeb1, dirIntensity: 2.5,
  });
  const water = K.waterFloor({ y: WATERLINE, color: 0x091618, normalScale: 0.36, roughness: 0.28, flow: 0.42 });
  water.material.opacity = 0.78;
  ctx.add(water);
  paperMoon(ctx);
  const gates = [[0, -23, 7.2, 12], [1.9, -35, 9, 12.4], [4.2, -50, 10, 14], [4, -71, 9, 12], [3, -94, 8, 11], [2, -122, 8, 12]];
  gates.forEach(([x, z, span, h], i) => splitGate(ctx, x, z, span, h, i));
  tornPrint(ctx, -1, -7.6, 2.9, -21, true);
  tornPrint(ctx, 1, 10.6, 5, -32.5, false);
  tornPrint(ctx, -1, -8.7, 3.2, -39, false);
  tornPrint(ctx, 1, 14.2, 1.7, -44, true);
  tornPrint(ctx, -1, -7.8, 7.8, -51, false);
  ctx.add(K.mistSheet({ y: -0.5, z: -37, w: 105, h: 11, color: 0x6e9b8a, opacity: 0.21, seed: 6 }));
  ctx.add(K.mistSheet({ y: 9, z: -40, w: 84, h: 9, color: 0xd1ba92, opacity: 0.14, seed: 2 }));
  ctx.points({ count: 85, color: 0xd4bf98, size: 0.18, type: 'paper', xRange: 32, yRange: 24, zFar: -55, speed: 1.8, seed: 3 });
}

// 朱月沿斜向版缝分成两半，夹在金齿印轮里。水下的两道校印弧始终无法套准。
function proofMoon(ctx) {
  const { K } = ctx;
  const sky = new ctx.THREE.Group();
  sky.userData.ambient = true;
  sky.position.set(-9.1, 15.7, -39);
  ctx.add(sky);
  const wheel = new ctx.THREE.Group();
  const gold = { kind: 'gold', emissive: 0xdb9152, emissiveIntensity: 0.52 };
  wheel.add(K.torus(8.5, 0.34, 0xfcd69d, { ...gold, radial: 6, tubular: 72 }));
  for (let j = 0; j < 28; j++) {
    const a = Math.PI * j / 14;
    const tooth = K.box(0.68, j % 7 ? 0.88 : 1.65, 0.7, 0xffc782, gold);
    tooth.position.set(9 * Math.cos(a), 9 * Math.sin(a), 0);
    tooth.rotation.z = a - Math.PI / 2;
    wheel.add(tooth);
  }
  sky.add(wheel);
  ctx.animate(wheel, { spinZ: -0.18 });

  const die = new ctx.THREE.Group();
  die.rotation.z = -0.46;
  sky.add(die);
  // 从本场入画时开始错版，不延续道中的相位。
  let elapsed = 0;
  ctx.updater((dt) => { elapsed += dt; });
  for (const side of [-1, 1]) {
    const half = new ctx.THREE.Group();
    const start = side * Math.PI / 2 - Math.PI;
    const face = new ctx.THREE.Mesh(
      new ctx.THREE.CircleGeometry(7.5, 48, start, Math.PI),
      new ctx.THREE.MeshStandardMaterial({
        map: ctx.matTexture('washi'), color: 0xff9675, roughness: 0.9,
        emissive: 0xff745b, emissiveMap: ctx.matTexture('washi'), emissiveIntensity: 2.4,
      }),
    );
    const border = new ctx.THREE.Mesh(
      new ctx.THREE.RingGeometry(6.53, 6.79, 48, 1, start, Math.PI), K.basic(0xffdda8),
    );
    border.position.z = 0.05;
    half.add(face, border);
    die.add(half);
    const ghost = new ctx.THREE.Mesh(
      new ctx.THREE.RingGeometry(7.5, 7.85, 48, 1, start, Math.PI), K.basic(0xf7b593),
    );
    ghost.position.set(1.7, -26, 0);
    sky.add(ghost);
    ctx.updater(() => {
      const split = (1 - Math.cos(elapsed * 0.42)) * 0.5;
      half.position.set(side * (0.12 + 0.95 * split), side * split * 2.25, 0.55);
      ghost.position.x = 1.7 + side * (2.3 - split);
      ghost.rotation.z = side * Math.sin(elapsed * 0.37) * 0.28;
    });
  }
}

// 同一块画版裁成依次掀起的长条，金箔与印章都随纸转动，不作屏幕浮字。
function proofSheets(ctx, crops, side, z, x, y, sealed) {
  const { K } = ctx;
  const rack = new ctx.THREE.Group();
  rack.position.set(side * x, y, z);
  rack.rotation.z = side * 0.24;
  ctx.add(rack);
  crops.forEach((crop, j) => {
    const strip = new ctx.THREE.Group();
    strip.position.set(side * (j - 1) * 1.85, j * 1.15, 0);
    const paper = K.artPanel(crop, { w: 1.66, h: 10.2, z: 0, tint: 0xffd7a3, opacity: 1 });
    paper.material.emissive.setHex(0xffd9b9);
    paper.material.emissiveMap = crop;
    paper.material.emissiveIntensity = 2.35;
    const margin = K.box(1.67, 0.52, 0.08, 0xefcd90, { kind: 'paper', map: ctx.matTexture('gold'), emissive: 0x7d3a21 });
    margin.position.y = -5.05;
    strip.add(paper, margin);
    if (j === 1 && sealed) {
      strip.add(K.giantSeal({ size: 1.54, text: '校', y: -3.76, z: 0.08, color: 0xb92924, glow: 0xb6572d }));
    }
    rack.add(strip);
    ctx.updater((dt, t) => {
      const phase = t * 0.84 - j * 0.82 + z;
      strip.rotation.y = side * (0.42 + Math.sin(phase) * 0.48);
      strip.position.y = j * 1.15 + Math.cos(phase) * 0.77;
    });
  });
}

export function boss(ctx) {
  const { palette, K } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: 0x40252d, fogDensity: 0.019,
    ambient: palette.ambient, hemiSky: palette.glow, hemiGround: palette.ink,
    dirColor: 0xffb090, dirIntensity: 3.2,
  });
  const water = K.waterFloor({ y: WATERLINE, color: 0x1e0d17, normalScale: 0.35, roughness: 0.24, flow: 0.63 });
  water.material.opacity = 0.69;
  ctx.add(water);
  proofMoon(ctx);
  // 反向断梁把月轮让在左上方，远处各层向两侧错开。
  const gates = [[-25, 8.6, 10.3], [-39, 9.6, 13.2], [-54, 10.8, 14.8], [-76, 12, 12], [-101, 12, 13.5], [-126, 11, 14]];
  gates.forEach(([z, span, h], i) => {
    const gate = splitGate(ctx, 0, z, span, h, i);
    gate.rotation.y = Math.PI + 0.12 * (i % 3 - 1);
  });
  const crops = [0, 1, 2].map((j) => ctx.plateCrop(0.002 + j * 0.055, 0.46, 0.055, 0.53));
  proofSheets(ctx, crops, 1, -22, 7.1, 3.1, true);
  proofSheets(ctx, crops, -1, -24, 8.15, 1.3, true);
  proofSheets(ctx, crops, 1, -38, 8.3, 5.3, false);
  proofSheets(ctx, crops, -1, -43, 10, 0.8, false);
  proofSheets(ctx, crops, 1, -53, 8.5, 2.7, false);
  proofSheets(ctx, crops, -1, -63, 13.2, 2.6, false);
  ctx.add(K.mistSheet({ y: 0, z: -34, w: 115, h: 14, color: 0xb17877, opacity: 0.18, seed: 5 }));
  ctx.add(K.mistSheet({ y: 9.2, z: -36, w: 85, h: 8, color: 0xe08d58, opacity: 0.12, seed: 4 }));
  ctx.points({ count: 140, color: 0xefba78, size: 0.2, type: 'paper', xRange: 35, yRange: 24, zFar: -60, speed: 2.4, seed: 9 });
}
