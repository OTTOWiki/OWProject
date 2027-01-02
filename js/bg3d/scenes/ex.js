/**
 * 道中：门扇是相邻的两版稿纸。左页划去旧画，右页的光标逐行补写。
 * 终局：编辑器变成覆写机，金笔与朱印在连续进纸的两端交替落下。
 */
function neon(ctx, color, w, h, d, intensity = 2.2) {
  return ctx.K.box(w, h, d, 0x000000, { emissive: color, emissiveIntensity: intensity, kind: 'metal', roughness: 0.35 });
}

// 页眉、行号与增删记号套印在纸面上；绘卷和活动的修订行另有深度。
function proofTexture(ctx, side) {
  const old = side < 0;
  const paper = ctx.K.makeCanvas(320, 960);
  const c = paper.getContext('2d');
  c.drawImage(ctx.matTexture('washi').image, 0, 0, 320, 960);
  c.fillStyle = old ? 'rgba(231,185,140,.68)' : 'rgba(195,208,194,.62)';
  c.fillRect(0, 0, 320, 960);
  const ink = old ? '#902c37' : '#13575d';
  c.fillStyle = ink;
  c.fillRect(0, 0, 320, 124);
  c.fillRect(15, 139, 290, 5);
  c.fillStyle = '#ffefd0';
  c.textBaseline = 'middle';
  c.font = 'bold 78px "Noto Serif CJK SC", serif';
  c.fillText(old ? '− 旧稿' : '+ 覆写', 27, 63);
  c.font = 'bold 31px monospace';
  for (let i = 0; i < 6; i++) {
    const y = 619 + 51 * i;
    c.fillStyle = ink;
    c.fillText(`${i + 11}`, 18, y);
    c.fillText(old ? '−' : '+', 66, y);
    c.fillStyle = '#302130';
    c.fillRect(100, y - 7, 125 + (i * 43) % 70, 14);
    if (old) {
      c.fillStyle = '#d64e39';
      c.fillRect(88, y - 3, 208, 6);
    }
  }
  c.fillStyle = ink;
  c.fillRect(17, 915, 286, 5);
  const texture = new ctx.THREE.CanvasTexture(paper);
  texture.colorSpace = ctx.THREE.SRGBColorSpace;
  return texture;
}

function proofPage(ctx, side) {
  const { K } = ctx;
  const old = side < 0;
  const page = new ctx.THREE.Group();
  page.position.set(side * 6.8, old ? 2.95 : 1.7, -21);
  page.scale.setScalar(0.55);
  page.rotation.y = -side * 0.23;
  const texture = proofTexture(ctx, side);
  page.userData.disposeTextures = [texture];
  for (let i = 1; i <= 3; i++) {
    const leaf = K.box(6.2, 18.3, 0.12, i === 2 ? 0xbc915d : 0x513850, {
      kind: i === 2 ? 'gold' : 'lacquer', roughness: 0.7,
    });
    leaf.position.set(-side * i * 0.25, i * 0.28, -i * 0.36);
    leaf.rotation.z = -side * i * 0.055;
    page.add(leaf);
  }
  const sheet = K.artPanel(texture, { w: 6, h: 18, z: 0, opacity: 1 });
  sheet.material.transparent = false;
  sheet.material.emissiveMap = texture;
  sheet.material.emissive.setHex(0xffefdf);
  sheet.material.emissiveIntensity = 0.46;
  sheet.castShadow = true;
  page.add(sheet);

  // 同一张画切成五行，朱墨涂过后旧版错位抽出，新版从青色选区中露出。
  const rows = [];
  for (let i = 0; i < 5; i++) {
    const y = 5.25 - i * 1.5;
    const crop = ctx.plateCrop(0.77, 0.36 - i * 0.045, 0.22, 0.045);
    const print = K.artPanel(crop, { w: 5.32, h: 1.47, y, z: 0.05, opacity: 1 });
    print.material.transparent = false;
    print.material.emissiveMap = crop;
    print.material.emissive.setHex(old ? 0xffccdb : 0xb7ffff);
    print.material.emissiveIntensity = 3.5;
    const revise = K.box(1, old ? 0.23 : 1.47, 0.035, old ? 0xbe3627 : 0x134047, {
      kind: 'paper', emissive: old ? 0xf24434 : 0x236b75, emissiveIntensity: 0.48,
    });
    revise.position.y = y;
    page.add(print, revise);
    rows.push({ print, revise });
  }
  const caret = new ctx.THREE.Group();
  const color = old ? 0xff9068 : 0xaaffef;
  caret.add(neon(ctx, color, 0.21, 2.12, 0.1, 1.3));
  for (const sign of [-1, 1]) {
    const foot = neon(ctx, color, 0.95, 0.2, 0.1, 1.3);
    foot.position.y = sign * 1.06;
    caret.add(foot);
  }
  page.add(caret);
  ctx.updater((dt, t) => {
    const phase = t * 0.7 - side * 0.58;
    page.rotation.z = side * 0.048 + 0.03 * Math.sin(phase * 0.52);
    page.position.y = (old ? 2.95 : 1.7) + 0.38 * Math.sin(phase);
    const scan = 2.5 + 2.49 * Math.sin(phase);
    for (let i = 0; i < rows.length; i++) {
      const { print, revise } = rows[i];
      const progress = Math.max(0, Math.min(1, scan - i));
      print.position.x = old ? -(0.6 + i * 0.2) * progress : 0;
      print.position.z = 0.06 + (old ? progress * 0.74 : 0);
      revise.scale.x = Math.max(0.01, 5.32 * (old ? progress : 1 - progress));
      revise.position.x = side * (2.66 - revise.scale.x / 2);
      revise.position.z = print.position.z + 0.05;
    }
    const row = Math.floor(scan);
    caret.position.set((scan - row - 0.5) * 5.32, 5.25 - 1.5 * row, 1.08);
  });
  return page;
}

// 只随视线转向纸架，不牵动后方的散页。
function paperRack(ctx) {
  const rack = new ctx.THREE.Group();
  rack.userData.ambient = true;
  ctx.add(rack);
  ctx.updater(() => {
    const follow = ctx.mode === 'ex_mid' ? 0.54 : 1;
    rack.position.x = ctx.camera.position.x * follow;
    rack.rotation.y = ctx.camera.rotation.y * follow;
  });
  return rack;
}

// 装订后的两版在视野两边展开；无字的散页独立前行，整叠越过镜头再回收。
function revisionArchive(ctx) {
  const rack = paperRack(ctx);
  for (const side of [-1, 1]) {
    rack.add(proofPage(ctx, side));
    const crop = ctx.plateCrop(side < 0 ? 0.01 : 0.77, 0.08, 0.21, 0.64);
    for (let i = 0; i < 10; i++) {
      const stack = new ctx.THREE.Group();
      stack.position.set(side * (10 + 5 * ctx.K.hash01(i + 7)), -0.8 + (i % 3) * 4.8, -24 - i * 15 - side * 3);
      stack.rotation.set(0.15, -side * 0.48, side * (0.12 + i % 3 * 0.23));
      const cover = ctx.K.box(7, 16, 0.43, 0x463247, { kind: 'lacquer' });
      const edge = ctx.K.box(6.6, 15.6, 0.3, 0xad896c, { kind: 'paper' });
      edge.position.z = 0.37;
      const art = ctx.K.artPanel(crop, { w: 6.1, h: 15, z: 0.54, opacity: 1 });
      art.material.transparent = false;
      art.material.emissiveMap = crop;
      art.material.emissive.setHex(side < 0 ? 0xffcea6 : 0xade9eb);
      art.material.emissiveIntensity = 0.85;
      stack.add(cover, edge, art);
      ctx.add(stack);
      ctx.animate(stack, { bob: { amp: 0.17, speed: 0.58, phase: i } });
    }
  }
}

export function mid(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: 0x372237, fogDensity: 0.018,
    ambient: palette.ambient, hemiSky: palette.glow, hemiGround: palette.ink,
    dirColor: 0xffe8cb, dirIntensity: 1.85,
  });
  ctx.scene.environmentIntensity = 0.55;
  ctx.add(K.waterFloor({ y: -7.8, color: 0x100918, roughness: 0.42, normalScale: 0.19, flow: 0.26 }));
  revisionArchive(ctx);
  ctx.add(K.mistSheet({ y: -2, z: -46, w: 96, h: 26, color: 0xa46483, opacity: 0.12, seed: 27 }));
  ctx.points({ count: 105, color: 0x86c2c9, size: 0.19, type: 'binary', xRange: 48, yRange: 39, zNear: -16, zFar: -77, speed: 2.3, seed: 41 });
  ctx.points({ count: 42, color: 0xe9ba84, size: 0.32, type: 'paper', xRange: 37, yRange: 28, zNear: -18, zFar: -62, speed: 3.2, seed: 43 });
}

// 连续纸每节一幅画和三行修订项。齿孔裁穿纸边，整幅印版随滚筒循环，不逐帧重绘。
function tractorPaper(ctx, side) {
  const paper = ctx.K.makeCanvas(320, 640);
  const c = paper.getContext('2d');
  c.drawImage(ctx.matTexture('washi').image, 0, 0, 320, 640);
  c.fillStyle = side < 0 ? 'rgba(213,156,146,.74)' : 'rgba(183,198,201,.73)';
  c.fillRect(0, 0, 320, 640);
  c.strokeStyle = '#6b4148';
  c.lineWidth = 3;
  c.strokeRect(33, 0, 254, 640);
  c.fillStyle = '#36192e';
  c.fillRect(46, 27, 228, 329);
  c.font = 'bold 34px monospace';
  for (let i = 0; i < 3; i++) {
    const y = 407 + 72 * i;
    c.fillStyle = '#46233d';
    c.fillText(`${i + 1}`, 48, y + 11);
    c.fillRect(118, y - 8, 144 - 22 * i, 16);
    c.fillStyle = '#b72a30';
    c.fillText('−', 81, y + 11);
    c.fillRect(105, y - 3, 166, 6);
  }
  c.globalCompositeOperation = 'destination-out';
  for (const x of [16, 304]) {
    for (let y = 20; y < 640; y += 40) {
      c.beginPath();
      c.arc(x, y, 10, 0, Math.PI * 2);
      c.fill();
    }
  }
  for (let x = 0; x < 320; x += 20) c.fillRect(x, 632, 11, 8);
  const tex = new ctx.THREE.CanvasTexture(paper);
  tex.colorSpace = ctx.THREE.SRGBColorSpace;
  return tex;
}

// 钢笔尖压扁成弧面，开缝通至气孔；笔尖本身是划线的原点。
function goldNib(ctx) {
  const { K } = ctx;
  const pen = new ctx.THREE.Group();
  const nib = K.lathe([[0.05, 0], [0.27, 0.89], [0.68, 1.77], [1.13, 2.36], [0.73, 3.66]], 0xffdda0, {
    kind: 'gold', seg: 20, roughness: 0.42, emissive: 0xfbb459, emissiveIntensity: 0.48,
  });
  nib.scale.z = 0.28;
  const slit = K.box(0.085, 1.9, 0.04, 0x18071a, { kind: 'lacquer' });
  slit.position.set(0, 1, 0.15);
  slit.rotation.x = 0.1;
  const vent = K.cylinder(0.22, 0.22, 0.12, 0x170620, { kind: 'lacquer' });
  vent.rotation.x = Math.PI / 2;
  vent.position.set(0, 2, 0.29);
  const handle = K.cylinder(1, 0.67, 7.4, 0x301331, { kind: 'lacquer', roughness: 0.32 });
  handle.position.y = 7.25;
  pen.add(nib, slit, vent, handle);
  for (const y of [3.65, 4.05, 7.7]) {
    const band = K.cylinder(0.94, 0.94, 0.19, 0xf3ae57, { kind: 'gold', emissive: 0xac6731 });
    band.position.y = y;
    pen.add(band);
  }
  pen.rotation.z = 0.25;
  return pen;
}

function press(ctx, side) {
  const { K } = ctx;
  const assembly = new ctx.THREE.Group();
  assembly.position.set(side * 7.2, 1.9, -23);
  assembly.rotation.set(0, -side * 0.22, side * 0.055);
  const texture = tractorPaper(ctx, side);
  assembly.userData.disposeTextures = [texture];
  const crop = ctx.plateCrop(side < 0 ? 0.01 : 0.77, 0.12, 0.22, 0.24);
  const sheets = [];
  for (let i = 0; i < 5; i++) {
    const sheet = K.artPanel(texture, { w: 4.4, h: 8.8, z: 0, opacity: 1 });
    sheet.material.transparent = false;
    sheet.material.alphaTest = 0.5;
    sheet.material.emissiveMap = texture;
    sheet.material.emissive.setHex(0xffc8d6);
    sheet.material.emissiveIntensity = 0.34;
    const art = K.artPanel(crop, { y: 1.77, z: 0.035, w: 2.96, h: 4.36, opacity: 1 });
    art.material.transparent = false;
    art.material.emissiveMap = crop;
    art.material.emissive.setHex(0xffa9db);
    art.material.emissiveIntensity = 4.5;
    sheet.add(art);
    assembly.add(sheet);
    sheets.push(sheet);
  }
  const pen = side < 0 ? goldNib(ctx) : null;
  const strike = pen ? K.box(1, 0.25, 0.08, 0xc72535, { kind: 'lacquer', emissive: 0xdb2024 }) : null;
  if (pen) assembly.add(pen, strike);
  const seal = K.giantSeal({ text: side < 0 ? '覆' : '写', size: 3, z: 0.22, color: 0xb41133, glow: 0xffcb8f });
  seal.material.emissiveMap = seal.material.map;
  seal.material.transparent = false;
  seal.rotation.z = -0.21 * side;
  assembly.add(seal);
  for (const y of [-6.65, 6.65]) {
    const roller = K.cylinder(0.37, 0.37, 5.2, 0x301729, { kind: 'lacquer', roughness: 0.4 });
    roller.rotation.z = Math.PI / 2;
    roller.position.set(0, y, 0.44);
    for (const sign of [-1, 1]) {
      const cap = K.cylinder(0.55, 0.55, 0.32, 0xfbaf60, { kind: 'gold', emissive: 0x995431 });
      cap.position.y = sign * 2.45;
      roller.add(cap);
    }
    assembly.add(roller);
  }
  ctx.updater((dt, t) => {
    const beat = t * 0.38 + (pen ? 0.22 : 0.61);
    const phase = beat - Math.floor(beat);
    const feed = Math.max(0, (phase - 0.68) / 0.32);
    const scroll = feed * feed * (3 - 2 * feed);
    for (let i = 0; i < sheets.length; i++) sheets[i].position.y = 8.8 * (i - 1 - scroll) - 1.35;
    const hit = Math.pow(Math.sin(Math.PI * Math.min(1, phase / 0.68)), 4);
    seal.position.set(0, (pen ? -3.55 : 0.65) - 8.8 * scroll, 0.18 + 0.86 * (1 - hit));
    seal.material.emissiveIntensity = 0.25 + hit * 1.2;
    seal.scale.setScalar(Math.min(1, phase * 14, (1 - scroll) * 4));
    if (pen) {
      const sweep = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, phase / 0.64));
      const tip = sweep - scroll;
      pen.position.set(-1.44 + tip * 2.88, 0.35 + 0.62 * tip, 0.22 + Math.sin(Math.PI * scroll));
      strike.scale.x = 0.01 + sweep * 2.94;
      strike.rotation.z = 0.212;
      strike.position.set(-1.44 + sweep * 1.44, 0.35 + 0.31 * sweep - 8.8 * scroll, 0.125);
    }
  });
  return assembly;
}

export function boss(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: 0x481b39, fogDensity: 0.021, ambient: palette.ambient,
    hemiSky: palette.accent2, hemiGround: palette.ink, dirColor: 0xffb8c2, dirIntensity: 2.5,
  });
  ctx.add(K.waterFloor({ y: -9, color: 0x170413, roughness: 0.3, normalScale: 0.16, flow: 0.55 }));
  const rack = paperRack(ctx);
  for (const side of [-1, 1]) {
    rack.add(press(ctx, side));
    const crops = Array.from({ length: 4 }, (_, j) => ctx.plateCrop(side < 0 ? 0.01 : 0.76, 0.12 + j * 0.042, 0.23, 0.042));
    for (let i = 0; i < 16; i++) {
      const torn = new ctx.THREE.Group();
      torn.position.set(side * (13 + K.rr(i * 5, 0, 7)), K.rr(i * 7 + side, -5, 13), -23 - 9.375 * i);
      for (const [j, crop] of crops.entries()) {
        const strip = K.artPanel(crop, { x: side * j * 0.48, y: j * 1.84, z: j * 0.54, w: 6.8, h: 1.65, opacity: 1 });
        strip.material.transparent = false;
        strip.material.emissiveMap = crop;
        strip.material.emissive.setHex(j === 1 ? 0xff586b : 0xcfa7ed);
        strip.material.emissiveIntensity = j === 1 ? 2.8 : 1.3;
        torn.add(strip);
      }
      torn.rotation.z = side * K.rr(i + 2, 0.08, 0.9);
      ctx.add(torn);
      ctx.animate(torn, { spinY: side * 0.32, bob: { amp: 0.45, speed: 0.83, phase: i } });
    }
  }
  ctx.add(K.mistSheet({ y: 1.3, z: -47, w: 94, h: 24, color: 0x883865, opacity: 0.18, seed: 36 }));
  ctx.points({ count: 170, color: 0xff859e, size: 0.21, type: 'binary', xRange: 45, yRange: 36, zNear: -15, zFar: -85, speed: 4.8, seed: 45 });
}
