// 同一间铺子的檐、幌、绦结随木架一并回卷。两岸的叫卖错开半拍。
function shop(ctx, side, i, print, seal) {
  const { K } = ctx;
  const warm = side < 0;
  const dye = warm ? 0xd67754 : 0x6cb1b5;
  const high = (i % 2 === 0) === warm;
  const height = high ? 12.6 : 8.3;
  const house = ctx.add(new ctx.THREE.Group());
  house.position.set(side * 9, 0, -28 - i * 10);
  const wall = K.box(6, height + 8, 9.8, 0x392e33, { kind: 'wood' });
  wall.position.set(side * 5.6, height / 2 - 2.5, -4.8);
  const roof = K.cylinder(1.2, 7.5, 3.4, 0x222731, { kind: 'stone', seg: 4, castShadow: true });
  roof.rotation.y = Math.PI / 4;
  roof.position.set(side * 5.6, height + 3.1, -4.8);
  const awning = K.box(8.6, 0.48, 10, 0x362931, { kind: 'lacquer' });
  awning.position.set(side * 4, -0.4, -4.8);
  awning.rotation.z = side * 0.22;
  const post = K.box(0.32, height + 6, 0.32, 0x693e33, { kind: 'wood' });
  post.position.set(side * 2.5, height / 2 - 3, 0.25);
  const spar = K.box(6.4, 0.23, 0.35, 0x8d5730, { kind: 'wood', emissive: 0xc09868, emissiveIntensity: 0.09 });
  spar.position.set(side * 0.85, height, 0.6);
  house.add(wall, roof, awning, post, spar);

  const flag = new ctx.THREE.Group();
  flag.position.set(0, height, 0.64);
  house.add(flag);
  const cloth = K.curtain({ z: 0, y: -4.4, w: 3.65, h: 8.8, texture: print, color: 0xffe5cd });
  cloth.material.emissiveMap = print;
  cloth.material.emissive.setHex(warm ? 0xff6a43 : 0x8ee4ef);
  cloth.userData.cloth.phase = i + side;
  // 只有原印持有纹理释放权；副印共用画面与几何，单独调节亮度。
  const stamp = i ? new ctx.THREE.Mesh(seal.geometry, seal.material.clone()) : seal;
  stamp.material.emissiveMap = stamp.material.map;
  stamp.position.set(0, -3.4, 0.35);
  const weight = K.box(3.9, 0.17, 0.25, 0x9b7142, { kind: 'gold', emissive: dye, emissiveIntensity: 0.32 });
  weight.position.y = -8.8;
  flag.add(cloth, stamp, weight);
  for (const end of [-1, 1]) {
    const tassel = K.cylinder(0.08, 0.19, 1.35, dye, { kind: 'fabric', seg: 6, emissive: dye, emissiveIntensity: 0.35 });
    tassel.position.set(end * 1.55, -9.52, 0);
    flag.add(tassel);
  }
  const lamp = K.sphere(0.74, 0xbc7952, { kind: 'paper', seg: 10, seg2: 8, emissive: 0xeeb47e });
  lamp.position.set(side * 0.6, -2.6, 0.65);
  lamp.scale.y = 1.35;
  house.add(lamp);
  for (const end of [-1, 1]) {
    const cap = K.cylinder(0.44, 0.44, 0.2, 0x472821, { kind: 'wood', seg: 8 });
    cap.position.set(lamp.position.x, -2.6 + end * 0.9, 0.65);
    house.add(cap);
  }
  // 转角时，正对视线的幌子只剩底画；深处的字在近幌飞出画面时接上。
  ctx.updater((dt, t) => {
    const eye = ctx.camera.position;
    const depth = eye.z - house.position.z;
    house.visible = depth < 82 && depth > -1;
    if (!house.visible) return;
    const call = (1 + side * Math.sin(t * 1.45 - i * 0.42)) / 2;
    flag.rotation.z = -side * (0.04 + 0.075 * call) + 0.035 * Math.sin(t * 2.1 + i);
    flag.rotation.y = -side * (0.24 + 0.16 * call);
    const angle = Math.atan2(house.position.x - eye.x, depth) + ctx.camera.rotation.y;
    const edge = Math.min(1, Math.max(0, (Math.abs(angle) - 0.245) * 23));
    stamp.visible = edge > 0;
    stamp.material.opacity = edge;
    stamp.material.emissiveIntensity = 0.56 + 0.97 * call;
    cloth.material.emissiveIntensity = 0.36 + edge * (warm ? 8 : 2.3) * (0.6 + call);
    lamp.material.emissiveIntensity = 0.03 + edge * (0.34 + call * 0.7);
  });
}

function rain(ctx) {
  const { K } = ctx;
  // 一束斜雨共用线段缓冲，随水面巡航，不把雨点画成发光弹。
  const strokes = [];
  for (let i = 0; i < 440; i++) {
    const x = K.rr(i * 4, -18, 18);
    const y = K.rr(i * 4 + 1, -24, 28);
    const z = K.rr(i * 4 + 2, -40, -14);
    const h = K.rr(i * 4 + 3, 0.32, 1.2);
    strokes.push(x, y, z, x + h * 0.21, y + h, z);
  }
  const geom = new ctx.THREE.BufferGeometry();
  const pos = new ctx.THREE.BufferAttribute(new Float32Array(strokes), 3);
  geom.setAttribute('position', pos);
  const drops = new ctx.THREE.LineSegments(geom, new ctx.THREE.LineBasicMaterial({
    color: 0x93a5b5, opacity: 0.105, transparent: true, depthWrite: false,
  }));
  drops.userData.ambient = true;
  ctx.add(drops);
  ctx.updater((dt, t) => {
    for (let i = 0; i < strokes.length; i += 6) {
      const fall = ((t * 19 + 28 - strokes[i + 1]) % 52) + strokes[i + 1] - 28;
      for (let j = i; j <= i + 3; j += 3) {
        pos.array[j] = strokes[j] - fall * 0.21;
        pos.array[j + 1] = strokes[j + 1] - fall;
      }
    }
    pos.needsUpdate = true;
  });
}

export function mid(ctx) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: 0x282633, fogDensity: 0.023,
    ambient: 0x82748b, ambientIntensity: 0.58, hemiSky: 0xc0c4d8, hemiGround: palette.ink,
    hemiIntensity: 0.68, dirColor: 0xadc4df, dirIntensity: 1.6,
  });
  ctx.add(K.ground({ y: -6.45, color: 0x101421, kind: 'asphalt' }));
  ctx.add(K.waterFloor({ y: -6.3, color: 0x111927, normalScale: 0.4, flow: 0.85 }));
  for (const side of [-1, 1]) {
    const warm = side < 0;
    const print = ctx.plateCrop(warm ? 0.01 : 0.81, 0.09, 0.18, 0.72);
    const seal = K.giantSeal({
      size: 3.35, text: warm ? '推' : '退', color: warm ? 0x9c3427 : 0x215361, glow: 0xffe4bf,
    });
    for (let i = 0; i < 15; i++) shop(ctx, side, i, print, seal);
    // 湿路上的倒影被雨滴截断，亮度跟着两岸的招幌交替。
    for (let i = 0; i < 22; i++) {
      const ripple = K.ring(0.86, 1, warm ? 0xdb9060 : 0x71acbc, { seg: 20 });
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.set(side * (4.9 + 0.14 * i + K.rr(i + side, -0.9, 0.9)), -6.26, -16 - 0.75 * i);
      ripple.position.z = -8 - i * 150 / 22;
      ctx.add(ripple);
      ctx.updater((dt, t) => {
        const u = (t * 0.91 + K.hash01(i * 11 + side)) % 1;
        ripple.scale.set(0.24 + u, 0.2 + u * 0.55, 1);
        ripple.material.opacity = (1 - u) * (0.3 + side * Math.sin(t * 1.45) * 0.15);
      });
    }
    const tower = K.pagoda({ x: side * 7, y: -7, z: warm ? -70 : -80, scale: warm ? 2.9 : 2.3, tiers: 3, window: 0x584344 });
    tower.userData.ambient = true;
    ctx.add(tower);
  }
  const cord = K.hangingLights({ y: 14.4, z: -27, span: 26, count: 6, sag: 2.2, lanternScale: 0.84, color: 0xb78555 });
  ctx.add(cord);
  ctx.add(K.mistSheet({ y: -2, z: -48, w: 78, h: 20, color: 0x8f8aa2, opacity: 0.12 }));
  rain(ctx);
}

// 匾额从木楼之间升起。字印随木胎转动，只亮起当前叫到的一字。
function marquee(ctx, gate) {
  const { K } = ctx;
  const crown = new ctx.THREE.Group();
  crown.position.y = 13.7;
  gate.add(crown);
  const lintel = K.box(25, 4.1, 1.2, 0x54232a, { kind: 'lacquer', castShadow: true });
  const canopy = K.cylinder(3.4, 7.6, 1.9, 0x332035, { kind: 'stone', seg: 4 });
  canopy.rotation.y = Math.PI / 4;
  canopy.scale.set(2.6, 1, 0.56);
  canopy.position.y = 3;
  crown.add(lintel, canopy);
  for (const end of [-1, 1]) {
    const hem = K.box(26, 0.22, 1.8, 0xdcb374, { kind: 'gold', emissive: 0xe0a363, emissiveIntensity: 0.23 });
    hem.position.y = end * 2.06;
    crown.add(hem);
  }
  const letters = Array.from('世界第一等', (text, i) => {
    const tile = new ctx.THREE.Group();
    tile.position.set((i - 2) * 3.6, 0, 1.22);
    const back = K.box(3.55, 3.55, 0.48, 0x724333, { kind: 'wood' });
    const stamp = K.giantSeal({ size: 3.36, z: 0.26, text, color: 0x932d26, glow: 0xffdc97 });
    stamp.material.emissiveMap = stamp.material.map;
    tile.add(back, stamp);
    crown.add(tile);
    return { tile, stamp };
  });
  ctx.updater((dt, t) => {
    // 旗楼循仰角向上抽升，保留横向视差，不让字印落在交战区。
    const pitch = ctx.camera.rotation.x;
    crown.position.x = -14 * ctx.camera.rotation.y;
    crown.position.y = 13.7 + 33 * pitch;
    crown.rotation.x = pitch;
    letters.forEach(({ tile, stamp }, i) => {
      const beat = ((1 + Math.cos(t * 2.4 - i * 1.05)) / 2) ** 5;
      tile.rotation.y = (i - 2) * -0.06 + beat * 0.22;
      tile.position.z = 1.22 + 0.52 * beat;
      stamp.material.emissiveIntensity = 1.12 + 1.8 * beat;
    });
  });
}

// 两盏肋骨纸灯把整幅巷口压成一台戏；绘卷沿灯身弯折，背后仍是木柱与悬幡。
function lanternTower(ctx, gate, side) {
  const { K } = ctx;
  const warm = side < 0;
  const print = ctx.plateCrop(warm ? 0 : 0.81, 0.06, 0.19, 0.88);
  const mast = K.cylinder(0.6, 0.95, 30, 0x66312a, { kind: 'lacquer', seg: 10 });
  mast.position.set(side * 11.6, 8.5, 0);
  gate.add(mast);
  const pennant = K.curtain({ x: side * 9.8, y: 5, z: -4.6, w: 5.1, h: 22, texture: print });
  pennant.material.emissive.setHex(warm ? 0xff7a4d : 0x94d3e2);
  pennant.material.emissiveMap = print;
  pennant.material.emissiveIntensity = warm ? 6 : 1.65;
  gate.add(pennant);

  const hanging = new ctx.THREE.Group();
  hanging.position.set(side * 9.7, 11.8, 1.2);
  gate.add(hanging);
  const cord = K.cylinder(0.075, 0.075, 11, 0xc48653, { kind: 'fabric', seg: 5 });
  cord.position.y = 2.2;
  hanging.add(cord);
  const light = new ctx.THREE.Group();
  light.position.y = -6;
  hanging.add(light);
  const shell = K.lathe([
    [0.86, -3.2], [1.8, -2.65], [2.32, -1.45], [2.44, 0], [2.32, 1.45], [1.8, 2.65], [0.86, 3.2],
  ], 0xffd7be, { kind: 'paper', seg: 24, map: print, emissive: warm ? 0xff6532 : 0x79deec });
  // 让绘卷裁片两端在灯背相接。
  shell.rotation.y = Math.PI;
  shell.material.emissiveMap = print;
  light.add(shell);
  for (const end of [-1, 1]) {
    const rim = K.cylinder(1.15, 1.15, 0.46, 0x532935, { kind: 'lacquer', seg: 16 });
    rim.position.y = end * 3.18;
    light.add(rim);
    for (const [y, r] of [[0.7, 2.4], [1.45, 2.33], [2.2, 2.02], [2.67, 1.8]]) {
      const rib = K.torus(r, 0.046, 0x60363a, { kind: 'wood', radial: 4, tubular: 24 });
      rib.position.y = end * y;
      rib.rotation.x = Math.PI / 2;
      light.add(rib);
    }
  }
  const disk = K.cylinder(1.32, 1.32, 0.24, 0x492329, { kind: 'lacquer', seg: 24 });
  disk.rotation.x = Math.PI / 2;
  disk.position.z = 2.43;
  const crest = K.giantSeal({ z: 2.57, size: 1.88, text: warm ? '推' : '退', color: 0x802721, glow: 0xffe0aa });
  crest.material.emissiveMap = crest.material.map;
  light.add(disk, crest);
  for (let i = -2; i <= 2; i++) {
    const braid = K.cylinder(0.045, 0.16, 3.7 - Math.abs(i) * 0.46, 0xa03129, {
      kind: 'fabric', seg: 6, emissive: 0xce5a36, emissiveIntensity: 0.29,
    });
    braid.position.set(i * 0.28, -5.1 + Math.abs(i) * 0.23, 0);
    braid.rotation.z = i * 0.06;
    light.add(braid);
  }
  ctx.updater((dt, t) => {
    const call = (1 + side * Math.sin(t * 2.4)) / 2;
    hanging.rotation.z = -side * (0.045 + 0.066 * call);
    hanging.position.y = 11.8 + 18 * ctx.camera.rotation.x + side * 0.7;
    hanging.position.x = side * 9.7 - 19 * ctx.camera.rotation.y;
    light.rotation.y = -side * 0.34 + 0.08 * Math.sin(t * 1.7);
    shell.material.emissiveIntensity = (warm ? 17 : 4) * (0.7 + call);
    crest.material.emissiveIntensity = 0.62 + 0.86 * call;
  });
}

export function boss(ctx) {
  const { K } = ctx;
  ctx.atmosphere({
    bg: 0x171221, fogColor: 0x342432, fogDensity: 0.019,
    ambient: 0xab8292, ambientIntensity: 0.6, hemiSky: 0xe7bac1, hemiGround: 0x261723,
    hemiIntensity: 0.74, dirColor: 0xffbf90, dirIntensity: 2,
  });
  ctx.add(K.waterFloor({ y: -6.3, normalScale: 0.45, flow: 1.2, color: 0x211826 }));
  const gate = new ctx.THREE.Group();
  gate.position.z = -31;
  gate.userData.ambient = true;
  ctx.add(gate);
  marquee(ctx, gate);
  for (const side of [-1, 1]) {
    lanternTower(ctx, gate, side);
    for (let i = 0; i < 6; i++) {
      // 塔会越过悬匾。按首层檐角外接半径留足净宽，避免巡航时从灯前切过。
      const scale = 3.3 + K.hash01(i + side);
      const clearance = 15 + 3.6 * 0.9 * scale;
      const tower = K.pagoda({
        x: side * clearance, y: -7, z: -37 - i * 25,
        scale, tiers: 3, body: 0x522526, roof: 0x211c29, window: 0xab6542,
      });
      tower.rotation.y = side * -0.3;
      ctx.add(tower);
    }
    const lights = K.hangingLights({ x: side * 8, y: 0, z: -9, count: 4, span: 7, sag: 1.35, lanternScale: 0.88, color: 0xb46137 });
    lights.rotation.y = -side * 0.6;
    gate.add(lights);
    for (let i = 0; i < 20; i++) {
      const glint = K.box(K.rr(21 * i, 0.4, 2.5), 0.018, K.rr(17 * i, 0.1, 0.54), 0x191726, {
        kind: 'glass', emissive: side < 0 ? 0xe09363 : 0x63aaac,
      });
      glint.position.set(side * K.rr(5 * i, 5.9, 8.2), -6.25, 1.5 + 0.59 * i);
      gate.add(glint);
      ctx.updater((dt, t) => {
        glint.material.emissiveIntensity = 0.04 + 0.22 * (1 + side * Math.sin(t * 2.4 + i * 0.9));
        glint.scale.x = 0.85 + 0.35 * Math.cos(t * 3.2 - i);
      });
    }
  }
  ctx.add(K.mistSheet({ z: -49, y: 0, w: 70, h: 23, color: 0xaa6861, opacity: 0.13 }));
  rain(ctx);
}
