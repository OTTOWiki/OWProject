/** 门牌沿巡道两侧相背而指。画在同一张字版上，避免远处字与箭头错位。 */
function address(ctx, side) {
  const plaque = ctx.textSprite('404', {
    x: 0, y: 15.5, z: 0.38, w: 5.5, h: 2.42,
    font: 'bold 166px monospace', fill: '#ffdfa0', bg: 'transparent',
  });
  const c = plaque.material.map.image.getContext('2d');
  c.globalCompositeOperation = 'destination-over';
  c.translate(256, 128);
  c.scale(side, 1);
  c.beginPath();
  c.moveTo(-208, -101);
  c.lineTo(155, -101);
  c.lineTo(246, 0);
  c.lineTo(155, 101);
  c.lineTo(-208, 101);
  c.closePath();
  c.strokeStyle = '#cf9d67';
  c.lineWidth = 9;
  c.stroke();
  c.fillStyle = side < 0 ? '#411612' : '#102a39';
  c.fill();
  plaque.material.rotation = side * 0.09;
  return plaque;
}

/** 雨中引路的两盏灯交替亮起，扫过各自的地址幡；光锥以灯芯为轴摆动。 */
function marker(ctx, side) {
  const { K, palette } = ctx;
  const stand = new ctx.THREE.Group();
  const scale = side < 0 ? 1 : 1.3;
  stand.position.set(side * 9.1 * scale, 0, -29 * scale);
  stand.scale.setScalar(scale);
  stand.userData.ambient = true;
  ctx.add(stand);

  const mast = K.cylinder(0.15, 0.33, 21, 0x412b29, { kind: 'wood', seg: 8 });
  mast.position.set(side * 1.55, 6.1, 0);
  const arm = K.box(4.8, 0.26, 0.45, 0x513630, { kind: 'wood' });
  arm.position.set(0, 13.86, 0);
  const cap = K.box(5.2, 0.08, 0.59, 0xa67d56, { kind: 'metal' });
  cap.position.set(0, 14.04, 0);
  stand.add(mast, arm, cap, address(ctx, side));

  const crop = ctx.plateCrop(side < 0 ? 0.02 : 0.76, 0.03, 0.22, 0.76);
  const banner = K.artPanel(crop, {
    x: side * 0.97, y: 7.62, z: 0.26, w: 2.45, h: 12.3, rotationY: -side * 0.28, opacity: 0.96,
  });
  banner.material.emissiveMap = crop;
  banner.material.emissive.setHex(0xffc99a);
  const weight = K.cylinder(0.09, 0.09, 2.65, 0xab7a54, { kind: 'metal', seg: 6 });
  weight.rotation.z = Math.PI / 2;
  weight.position.y = -6.14;
  banner.add(weight);
  stand.add(banner);

  const lamp = new ctx.THREE.Group();
  lamp.position.set(-side * 1.38, side < 0 ? 10.6 : 8.7, 0.35);
  const drop = 13.86 - lamp.position.y;
  const chain = K.cylinder(0.044, 0.044, drop, 0x544041, { kind: 'rust', seg: 5 });
  chain.position.y = drop / 2;
  const hood = K.lathe([[0, 0.43], [1.16, 0.43], [1.16, 0.58], [0.56, 0.77], [0.37, 1.12], [0, 1.36]],
    0x553337, { kind: 'rust', seg: 8 });
  const light = side < 0 ? palette.seal : 0xa3cede;
  const lens = K.cylinder(0.63, 0.49, 1.3, 0x6a4940, { kind: 'glass', seg: 8, emissive: light });
  lens.position.y = -0.2;
  const shoe = K.cylinder(0.67, 0.47, 0.24, 0x47292b, { kind: 'metal', seg: 8 });
  shoe.position.y = -0.89;
  const sweep = new ctx.THREE.Group();
  const beam = K.volumetricBeam({ x: 0, y: -8, z: 0, length: 16, radius: 2.6, color: light });
  beam.rotation.z = 0;
  sweep.add(beam);
  lamp.add(chain, hood, lens, shoe, sweep);
  stand.add(lamp);
  ctx.updater((dt, t) => {
    const signal = 0.5 + 0.5 * Math.tanh(side * Math.sin(t * 0.73 - 1) * 3);
    lens.material.emissiveIntensity = 0.08 + signal * 1.5;
    beam.material.uniforms.uOpacity.value = 0.012 + signal * 0.07;
    sweep.rotation.z = side * (0.14 + 0.18 * Math.sin(t * 0.67));
    banner.rotation.z = 0.036 * Math.sin(t * 1.5 + side);
    banner.position.x = side * 0.97 + Math.sin(banner.rotation.z) * 6.15;
    banner.material.emissiveIntensity = 0.82 + signal * 1.8;
  });
}

/** 没有收件人的信还卡在半沉的邮筒里。 */
function postbox(ctx) {
  const { K } = ctx;
  const box = new ctx.THREE.Group();
  box.position.set(-8.3, -3.85, -26);
  box.rotation.set(0.03, 0.46, -0.11);
  box.userData.ambient = true;
  const body = K.lathe([[1.36, -0.5], [1.36, 0.4], [1.16, 0.54], [1.16, 4.18], [1.38, 4.26], [1.38, 4.5], [0.93, 4.75], [0, 4.82]],
    0xb43830, { kind: 'lacquer', roughness: 0.42, seg: 16, castShadow: true, emissive: 0x491819 });
  const slot = K.box(1.76, 0.53, 0.48, 0x110b0c, { kind: 'metal' });
  slot.position.set(0, 3.52, 1.09);
  const cover = K.box(1.98, 0.14, 0.75, 0xae7652, { kind: 'rust' });
  cover.position.set(0, 3.9, 1.12);
  const letter = K.box(1.32, 0.9, 0.04, 0xe0cb9b, { kind: 'paper', emissive: 0x775b38 });
  letter.position.set(0, 3.19, 1.61);
  letter.rotation.set(-0.73, 0, -0.18);
  const stamp = K.giantSeal({ text: '〒', x: 0, y: 1.76, z: 1.2, size: 1.42, color: 0x9a2924, glow: 0x92231b });
  box.add(body, slot, cover, letter, stamp);
  ctx.add(box);
}

/** 双列路基在水面中断；散石由近及远错开回卷，水线不跟着断开。 */
function causeway(ctx) {
  const { K } = ctx;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 18; i++) {
      const seed = i * 11 + side;
      const slab = K.box(3.5, 1.2, K.rr(seed, 2.8, 5.8), 0x626172, { kind: 'granite', roughness: 0.45 });
      slab.position.set(side * (4.2 + 0.7 * (i % 6)), -3.9, -10 - i * 8 - side * 1.4);
      slab.rotation.set(K.rr(seed + 2, -0.14, 0.14), side * K.rr(seed + 1, -0.24, 0.08), side * 0.14);
      ctx.add(slab);
    }
  }
  ctx.field((i) => {
    const post = K.cylinder(0.17, 0.24, 5, 0x52302a, { kind: 'wood', seg: 6 });
    post.rotation.z = K.rr(i + 5, -0.24, 0.24);
    return post;
  }, { count: 14, zNear: -20, zFar: -132, xRange: 32, xAbsMin: 7, speedMul: 0.32, y: -2.2 });
}

function rain(ctx) {
  const { K } = ctx;
  const positions = new Float32Array(330 * 6);
  const geometry = new ctx.THREE.BufferGeometry();
  geometry.setAttribute('position', new ctx.THREE.BufferAttribute(positions, 3));
  const strokes = new ctx.THREE.LineSegments(geometry, new ctx.THREE.LineBasicMaterial({
    color: 0x8ca7bf, opacity: 0.105, transparent: true, depthWrite: false,
  }));
  strokes.userData.ambient = true;
  strokes.frustumCulled = false;
  ctx.add(strokes);
  const drops = [];
  for (let i = 0; i < positions.length; i += 6) {
    const x = K.rr(i, -29, 29);
    const length = K.rr(i + 1, 0.27, 1.2);
    const z = K.rr(i + 2, -48, -18);
    const start = K.rr(i + 3, 0, 46);
    positions.set([x, 28 - start, z, x - length * 0.2, 28 - start - length, z], i);
    drops.push({ start, length, speed: K.rr(i + 4, 13, 23) });
  }
  ctx.updater((dt, t) => {
    for (let i = 0; i < drops.length; i++) {
      const { start, length, speed } = drops[i];
      const y = 28 - (start + t * speed) % 46;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 4] = y - length;
    }
    geometry.attributes.position.needsUpdate = true;
  });
}

export function mid(ctx) {
  const { palette, K } = ctx;
  ctx.atmosphere({
    bg: palette.skyBot, fogColor: 0x483442, fogDensity: 0.018,
    ambient: palette.ambient, ambientIntensity: 0.7,
    hemiSky: 0xb8c8da, hemiGround: palette.ink, hemiIntensity: 0.82,
    dirColor: 0xf4b599, dirIntensity: 2.1,
  });
  ctx.add(K.waterFloor({ y: -3.85, size: [380, 400], color: 0x101624, normalScale: 0.38, flow: 0.65 }));
  causeway(ctx);
  marker(ctx, -1);
  marker(ctx, 1);
  postbox(ctx);
  ctx.add(K.mistSheet({ y: -2, z: -29, w: 120, h: 18, color: 0x64758c, opacity: 0.32, seed: 5 }));
  ctx.add(K.mistSheet({ y: 3, z: -58, w: 150, h: 40, color: 0x583644, opacity: 0.5, seed: 9 }));
  rain(ctx);
  ctx.setSpeed(11);
}
