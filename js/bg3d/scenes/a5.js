/**
 * 道中：双镜各映一幅署名卷，失印的一面只剩剥痕。Boss：巨印落下，另一面镜子震碎。
 */
const BLUE = 0x6f9fd8;

function mixHex(a, b, t) {
  const ar = (a >> 16) & 255; const ag = (a >> 8) & 255; const ab = a & 255;
  const br = (b >> 16) & 255; const bg = (b >> 8) & 255; const bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16)
    | (Math.round(ag + (bg - ag) * t) << 8)
    | Math.round(ab + (bb - ab) * t);
}

/** 画心与水中倒幅共用一张裁片。卷边略拱，倒幅沿水线横向错版。 */
function mirrorPrint(ctx, frame, side) {
  const crop = side < 0 ? ctx.plateCrop(0.815, 0.12, 0.18, 0.84) : ctx.plateCrop(0.006, 0.12, 0.18, 0.84);
  const tint = side < 0 ? 0xbedfff : 0xffdbc0;
  for (const reflection of [false, true]) {
    const print = ctx.K.artPanel(crop, {
      w: 8.2, h: 21, y: reflection ? -21 : 0, z: 0, tint,
      opacity: reflection ? 0.36 : 1,
    });
    const mat = print.material;
    mat.fog = false;
    mat.emissiveMap = crop;
    mat.emissive.setHex(tint);
    mat.emissiveIntensity = reflection ? 1.1 : 2.4;
    mat.transparent = reflection;
    mat.depthWrite = !reflection;
    const pos = print.geometry.attributes.position.array;
    for (let i = 0; i < pos.length; i += 3) {
      const y = pos[i + 1];
      pos[i] += side * (Math.sin(y * 0.3) * 0.38 + (reflection ? Math.sin(y * 1.7) * 0.7 : 0));
      pos[i + 2] = Math.sin(y * 0.45) * 0.3;
    }
    print.geometry.computeVertexNormals();
    if (reflection) {
      print.scale.y = -1;
      print.renderOrder = 1;
      ctx.animate(print, { bob: { amp: 0.06, speed: 1.2, phase: side } });
    }
    frame.add(print);
  }
}

/** 同一块刻版：冷镜只剩阴影，暖镜承接朱印。 */
function nameBlock(ctx, frame, empty, size) {
  const seal = ctx.K.giantSeal({
    x: empty ? 0.25 : -0.25, y: 3, z: 0.5, size, text: empty ? '' : '名',
    color: empty ? 0x0f1824 : 0xb73533, glow: empty ? BLUE : 0xedab88,
  });
  seal.material.fog = false;
  seal.material.emissiveMap = seal.material.map;
  seal.material.emissiveIntensity = empty ? 0.65 : 1.1;
  frame.add(seal);
  return seal;
}

/** 铜镜托住画轴；左卷只存印框和一角红纸，右卷的真印悬离纸面。 */
function hangingMirror(ctx, pair, side) {
  const { K } = ctx;
  const empty = side < 0;
  const frame = new ctx.THREE.Group();
  frame.position.set(side * 13, 6.5, -42);
  pair.add(frame);
  const accent = empty ? BLUE : 0xedab88;
  const back = K.cylinder(7.15, 7.15, 0.32, empty ? 0x334963 : 0x6a4249, {
    kind: 'metal', map: ctx.matTexture('ink'), roughness: 0.42, seg: 48,
  });
  back.rotation.x = Math.PI / 2;
  back.position.set(0, 3, -1.1);
  frame.add(back);
  for (const r of [6.55, 7.1]) {
    const rim = K.torus(r, r > 7 ? 0.13 : 0.045, accent, {
      kind: 'gold', radial: 5, tubular: 56, emissive: accent, emissiveIntensity: 0.52,
    });
    rim.position.set(0, 3, -0.83);
    frame.add(rim);
  }
  mirrorPrint(ctx, frame, side);
  for (const end of [-1, 1]) {
    const rod = K.cylinder(0.26, 0.26, 10.2, 0x251924, { kind: 'lacquer', seg: 10, castShadow: true });
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, end * 10.45, 0.24);
    frame.add(rod);
    for (const tip of [-1, 1]) {
      const cap = K.cylinder(0.32, 0.32, 0.6, 0xd6ad70, { kind: 'gold', seg: 8, emissive: 0x725035 });
      cap.rotation.z = Math.PI / 2;
      cap.position.set(tip * 4.85, end * 10.45, 0.24);
      frame.add(cap);
    }
    const hem = K.box(8.4, 0.6, 0.07, accent, { kind: 'fabric', map: ctx.matTexture('gold') });
    hem.position.set(0, end * 9.95, 0.34);
    frame.add(hem);
  }
  const seal = nameBlock(ctx, frame, empty, 4.4);
  if (empty) {
    const scrap = K.box(1.6, 0.47, 0.05, 0xb74340, { kind: 'paper', emissive: 0x6a2527 });
    scrap.position.set(-1.1, 1.05, 0.59);
    scrap.rotation.z = -0.09;
    frame.add(scrap);
  }
  ctx.updater((dt, t) => {
    frame.rotation.z = side * (0.07 + 0.035 * Math.sin(0.49 * t + side));
    frame.rotation.y = -side * (0.16 + 0.08 * Math.sin(t * 0.35));
    if (!empty) {
      const lift = 0.5 + 0.5 * Math.sin(t * 0.83);
      seal.position.z = 0.62 + 1.35 * lift;
      seal.rotation.z = -0.1 - 0.18 * lift;
      seal.position.y = 3.1 + 0.85 * lift;
    }
  });
}

/** 残纸先升到两镜上方，再落向夺印侧；首尾缩入印位，循环不横穿版心。 */
function stolenScraps(ctx, pair) {
  const { K } = ctx;
  const pieces = [];
  for (let i = 0; i < 18; i++) {
    const sheet = K.box(K.rr(i + 13, 0.48, 1.55), K.rr(i + 27, 0.24, 0.82), 0.03,
      [0xffdcb3, 0xdf5548, 0x88bbd9][i % 3], {
        kind: 'paper', map: ctx.matTexture(i % 3 ? 'washi' : 'gold'), emissive: i % 3 === 1 ? 0x903832 : 0x574743,
      });
    pair.add(sheet);
    pieces.push(sheet);
  }
  ctx.updater((dt, t) => {
    for (let i = 0; i < pieces.length; i++) {
      const p = (t * 0.106 + (i + 0.35 * K.hash01(i)) / pieces.length) % 1;
      const arc = Math.sin(Math.PI * p);
      const sheet = pieces[i];
      sheet.position.set(-12.5 * Math.cos(Math.PI * p), 10 + (9 + 2.8 * Math.sin(i * 3.7)) * arc, -41 + 2 * arc);
      sheet.rotation.set(t * 1.8 + i, i * 0.8 + t, 1.2 - p * 2.4);
      sheet.scale.setScalar(Math.min(1, arc * 4));
    }
  });
}

function mirrorSea(ctx, broken) {
  const { K, palette } = ctx;
  ctx.atmosphere({
    bg: palette.skyTop, fogColor: mixHex(palette.fog, palette.ink, 0.75), fogDensity: 0.014,
    ambient: palette.ambient, hemiSky: palette.glow, hemiGround: palette.ink,
    dirColor: broken ? 0xffb6c6 : 0xffe3cc, dirIntensity: broken ? 1.85 : 1.6,
  });
  ctx.scene.environmentIntensity = 0.68;
  const water = K.waterFloor({
    y: -4, size: [380, 420], color: broken ? 0x1c081a : 0x080c18, normalScale: broken ? 0.42 : 0.29,
    roughness: broken ? 0.72 : 0.55, envMapIntensity: 0.19,
  });
  water.material.depthWrite = false;
  ctx.add(water);
  // 道中视线横越两卷，碎镜战则把落印位置留在边缘。
  const pair = new ctx.THREE.Group();
  pair.userData.ambient = true;
  ctx.add(pair);
  ctx.updater(() => {
    if (broken) {
      pair.position.x = ctx.camera.position.x;
      pair.rotation.y = ctx.camera.rotation.y * 0.96;
    } else {
      pair.rotation.y = ctx.camera.rotation.y * 0.22;
    }
  });
  ctx.add(K.mistSheet({ y: 1, z: -70, w: 230, h: 42, color: palette.ink, opacity: 0.52, seed: 7 }));
  ctx.points({
    count: broken ? 85 : 54, color: broken ? 0xffb6af : 0xe7c6ad, size: 0.15, type: 'paper',
    xRange: 34, yRange: 24, zNear: -5, zFar: -86, speed: broken ? 2.3 : 1.6, seed: 13,
  });
  return pair;
}

export function mid(ctx) {
  const pair = mirrorSea(ctx, false);
  for (const side of [-1, 1]) hangingMirror(ctx, pair, side);
  stolenScraps(ctx, pair);
  // 剥落的卷边沿两岸浮出镜海，先平铺水面，再斜立成卷。
  for (const side of [-1, 1]) {
    const ink = side < 0 ? BLUE : 0xd57965;
    const crop = ctx.plateCrop(side < 0 ? 0.81 : 0.01, 0.09, 0.18, 0.86);
    for (let i = 0; i < 9; i++) {
      const fold = (i % 3) / 2;
      const strip = ctx.K.artPanel(crop, { w: 3.1, h: 8.6, tint: ink, opacity: 1 });
      strip.material.transparent = false;
      strip.material.emissiveMap = crop;
      strip.material.emissive.setHex(ink);
      strip.material.emissiveIntensity = 3.1;
      const pos = strip.geometry.attributes.position.array;
      for (let j = 0; j < pos.length; j += 3) {
        pos[j] += side * 0.48 * Math.sin(pos[j + 1] * 0.58);
        pos[j + 2] = 0.38 * Math.sin(pos[j + 1] + i);
      }
      strip.geometry.computeVertexNormals();
      strip.position.set(side * (5.6 + 3 * fold), -3.65 + 3.5 * fold, -15 - i * 150 / 9 + 4 * side);
      strip.rotation.set(-1.5 + 1.1 * fold, -side * 0.38, side * 0.19);
      ctx.add(strip);
    }
  }
}

/** 镜心崩解后，每片仍取原来的 UV；裂瓣保留一截金属镜缘。 */
function brokenMirror(ctx, pair) {
  const { K } = ctx;
  const mirror = new ctx.THREE.Group();
  mirror.position.set(-13.1, 5.2, -43);
  pair.add(mirror);
  const crop = ctx.plateCrop(0.69, 0.32, 0.31, 0.63);
  const silver = new ctx.THREE.MeshStandardMaterial({
    map: crop, fog: false, roughness: 0.48, metalness: 0.26,
    emissiveMap: crop, emissive: 0x93d4ff, emissiveIntensity: 2.9,
  });
  const shards = [];
  for (let i = 0; i < 14; i++) {
    const angle = i * Math.PI / 7;
    const r = K.rr(i + 26, 7.5, 10.2);
    const edge = [[1.6, 0, 0], [r - 1.2, -r * 0.21, 0], [r, 0.2, 0], [r - 0.5, r * 0.21, 0]];
    const vertices = [edge[0], edge[1], edge[2], edge[0], edge[2], edge[3]];
    const uv = vertices.flatMap(([x, y]) => [
      0.5 + (x * Math.cos(angle) - y * Math.sin(angle)) / 21,
      0.5 + (x * Math.sin(angle) + y * Math.cos(angle)) / 21,
    ]);
    const geo = new ctx.THREE.BufferGeometry();
    geo.setAttribute('position', new ctx.THREE.Float32BufferAttribute(vertices.flat(), 3));
    geo.setAttribute('uv', new ctx.THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const shard = new ctx.THREE.Mesh(geo, silver);
    const seam = K.tube([edge[1], edge[2], edge[3]], 0.065, 0xadcced, {
      kind: 'metal', seg: 5, radial: 4, emissive: 0x80b8ed, emissiveIntensity: 0.7,
    });
    shard.add(seam);
    mirror.add(shard);
    shards.push(shard);
  }
  const socket = K.box(6.4, 6.4, 0.35, 0x6d859c, { kind: 'metal', roughness: 0.27 });
  mirror.add(socket);
  const mark = nameBlock(ctx, socket, true, 6.2);
  mark.position.set(0, 0, 0.2);
  return (t, impact) => {
    socket.position.set(0.2, -1.8 - impact * 0.9, 1.7);
    socket.rotation.z = -0.37 + 0.08 * Math.sin(t);
    mirror.rotation.z = -0.18 + Math.sin(t * 0.3) * 0.14;
    shards.forEach((shard, i) => {
      const angle = i * Math.PI / 7;
      const opening = 0.45 + 1.6 * impact + 0.32 * Math.sin(t * 1.25 + i);
      shard.position.set(opening * Math.cos(angle), opening * Math.sin(angle), -0.7 + 0.55 * Math.sin(i + t));
      shard.rotation.set(0.2 * Math.cos(i + t), 0.24 * Math.sin(i - t), angle);
    });
  };
}

/** 断金围出失窃印的压痕；金箔从印底向外崩开。 */
function giltImprint(ctx, frame) {
  const { K } = ctx;
  const plate = K.box(8, 8, 0.5, 0x531322, { kind: 'lacquer', roughness: 0.43 });
  plate.position.set(0.4, 2.5, 0.55);
  plate.rotation.z = -0.24;
  frame.add(plate);
  const foils = [];
  for (let i = 0; i < 22; i++) {
    const foil = K.box(K.rr(i + 1, 1.6, 4.1), K.rr(i + 51, 0.18, 0.8), 0.12, 0xeeb288, {
      kind: 'gold', map: ctx.matTexture('gold'), emissive: i % 3 ? 0x9f5337 : 0xefad65, roughness: 0.4,
    });
    foil.rotation.z = i * Math.PI / 11;
    frame.add(foil);
    foils.push(foil);
  }
  for (const y of [-10.4, 10.4]) {
    const roller = K.cylinder(0.38, 0.38, 10.4, 0x753134, { kind: 'lacquer', seg: 12 });
    roller.position.set(0, y, 0.3);
    roller.rotation.z = Math.PI / 2;
    frame.add(roller);
  }
  return (impact) => {
    foils.forEach((foil, i) => {
      const a = foil.rotation.z;
      const r = 5.9 + 0.55 * Math.cos(i * 5.6) + 1.6 * impact;
      foil.position.set(0.4 + r * Math.cos(a), 2.5 + r * Math.sin(a), 0.42);
      foil.material.emissiveIntensity = 0.48 + 1.3 * impact;
    });
  };
}

export function boss(ctx) {
  const pair = mirrorSea(ctx, true);
  const strike = brokenMirror(ctx, pair);
  const frame = new ctx.THREE.Group();
  frame.position.set(13.7, 6.6, -45);
  frame.rotation.z = 0.18;
  pair.add(frame);
  mirrorPrint(ctx, frame, 1);
  const flare = giltImprint(ctx, frame);
  const stamp = ctx.K.box(6.9, 6.9, 1.25, 0x873031, { kind: 'lacquer', roughness: 0.33, castShadow: true });
  frame.add(stamp);
  const seal = nameBlock(ctx, stamp, false, 6.8);
  seal.position.set(0, 0, 0.65);
  ctx.updater((dt, t) => {
    const impact = (0.5 + Math.cos(t * 1.45) * 0.5) ** 5;
    strike(t, impact);
    flare(impact);
    stamp.position.set(0.4, 5.1 - 2.6 * impact, 4.7 - 3.2 * impact);
    stamp.rotation.z = -0.46 + 0.22 * impact;
    seal.material.emissiveIntensity = 1.2 + 1.5 * impact;
  });
}
