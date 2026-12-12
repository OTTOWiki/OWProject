/** 版面 3D 几何、画幅、灯光、动态特效与组合景物。 */
import { THREE } from './threeLoader.js';
import { makeTextTexture } from './textTexture.js';
import {
  basic, emissive, glass, hash01, makeCanvas, materialTextureSet, pbr, pointTexture, rr,
} from './materials.js';

function configureMesh(mesh, opts = {}) {
  if (opts.castShadow !== false) mesh.castShadow = !!opts.castShadow;
  mesh.receiveShadow = opts.receiveShadow !== false;
  return mesh;
}

export function box(w, h, d, color, opts = {}) {
  return configureMesh(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pbr(color, opts)), opts);
}

export function cylinder(rTop, rBot, h, color, opts = {}) {
  return configureMesh(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, opts.seg ?? 16, 1), pbr(color, opts)), opts);
}

export function cone(r, h, color, opts = {}) {
  return configureMesh(new THREE.Mesh(new THREE.ConeGeometry(r, h, opts.seg ?? 12, 1), pbr(color, opts)), opts);
}

export function sphere(r, color, opts = {}) {
  return configureMesh(new THREE.Mesh(new THREE.SphereGeometry(r, opts.seg ?? 24, opts.seg2 ?? 16), pbr(color, opts)), opts);
}

export function torus(r, tube, color, opts = {}) {
  return configureMesh(new THREE.Mesh(new THREE.TorusGeometry(r, tube, opts.radial ?? 10, opts.tubular ?? 40), pbr(color, opts)), opts);
}

export function ring(rInner, rOuter, color, opts = {}) {
  return new THREE.Mesh(new THREE.RingGeometry(rInner, rOuter, opts.seg ?? 48), basic(color, {
    transparent: true, side: THREE.DoubleSide, opacity: opts.opacity ?? 1, fog: opts.fog,
  }));
}

export function lathe(points, color, opts = {}) {
  const vecs = points.map(([x, y]) => new THREE.Vector2(x, y));
  return configureMesh(new THREE.Mesh(new THREE.LatheGeometry(vecs, opts.seg ?? 32), pbr(color, opts)), opts);
}

/** 沿曲线的管（注连绳/电缆/藤蔓/弯曲笠木） */
export function tube(points, radius, color, opts = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, opts.seg ?? 24, radius, opts.radial ?? 8, false);
  return configureMesh(new THREE.Mesh(geo, pbr(color, opts)), opts);
}

// ===========================================================================
// 4. Billboard / 画幅 / 文字（超写实空间中的「不可解图像」）
// ===========================================================================

export function sprite(texture, {
  x = 0, y = 0, z = -20, w = 10, h = 10, opacity = 1, color = 0xffffff, blending = null, fog = true,
} = {}) {
  const mat = new THREE.SpriteMaterial({
    map: texture || null,
    color,
    transparent: true,
    opacity,
    fog,
    depthWrite: false,
    toneMapped: true,
  });
  if (blending !== null) mat.blending = blending;
  const s = new THREE.Sprite(mat);
  s.position.set(x, y, z);
  s.scale.set(w, h, 1);
  return s;
}

export function panel(texture, {
  x = 0, y = 0, z = -60, w = 60, h = 60, color = 0xffffff, opacity = 1, rotationY = 0, fog = false,
} = {}) {
  const paper = materialTextureSet('paper');
  const mat = new THREE.MeshStandardMaterial({
    map: texture || null,
    color,
    transparent: true,
    opacity,
    fog,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0,
    normalMap: paper.normalMap,
    roughnessMap: paper.roughnessMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    emissive: 0x0a0a0c,
    emissiveIntensity: 0.35,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.y = rotationY;
  return m;
}

/** 文字 sprite（招牌/幢幡）；用 emissive 以参与 bloom */
export function textSprite(lines, {
  x = 0, y = 0, z = -12, w = 4, h = 2,
  fill = '#efe6d0', bg = 'rgba(8,6,10,0.55)', font = 'bold 40px "Noto Serif CJK SC", "Microsoft YaHei", serif',
  opacity = 0.95,
} = {}) {
  const texture = makeTextTexture(lines, { w: 512, h: 256, fill, bg, font });
  const s = sprite(texture, { x, y, z, w, h, opacity, fog: false });
  s.material.toneMapped = false;
  return { sprite: s, texture };
}

// ===========================================================================
// 5. 光照 / 大气
// ===========================================================================

/**
 * 三点式光照 + 阴影 + 半球环境光。
 * 返回的 dir 会被 stage3d 配置为投射阴影。
 */
export function atmosphere(scene, {
  bg = 0x0a0c10, fogColor = null, fogDensity = 0.02,
  ambient = 0x4a5468, ambientIntensity = 0.6,
  hemiSky = 0x8899bb, hemiGround = 0x201810, hemiIntensity = 0.55,
  dirColor = 0xffffff, dirIntensity = 2.2,
  shadow = true, shadowSize = 1024,
} = {}) {
  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.FogExp2(fogColor ?? bg, fogDensity);
  const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, hemiIntensity);
  const amb = new THREE.AmbientLight(ambient, ambientIntensity);
  const dir = new THREE.DirectionalLight(dirColor, dirIntensity);
  dir.position.set(9, 20, 6);
  dir.castShadow = shadow;
  if (shadow) {
    dir.shadow.mapSize.set(shadowSize, shadowSize);
    dir.shadow.camera.near = 0.5;
    dir.shadow.camera.far = 90;
    dir.shadow.camera.left = -26;
    dir.shadow.camera.right = 26;
    dir.shadow.camera.top = 26;
    dir.shadow.camera.bottom = -26;
    dir.shadow.bias = -0.0006;
    dir.shadow.normalBias = 0.03;
  }
  const rim = new THREE.DirectionalLight(dirColor, dirIntensity * 0.35);
  rim.position.set(-8, 6, -14);
  scene.add(hemi, amb, dir, rim);
  return { amb, dir, hemi, rim };
}

/** 镜面/湿滑地面（PBR 水面 + 程序化法线；超写实反射） */
export function waterFloor({
  y = -6, size = [260, 320], color = 0x03050a,
  normalScale = 0.2, roughness = 0.22, metalness = 0.12, envMapIntensity = 0.45, flow = 0.5,
} = {}) {
  // 安全性收敛：防止各场景传入过强的高光参数，水面出现移动的无意义镜面闪光。
  normalScale = Math.min(0.5, Math.max(0.05, normalScale));
  roughness = Math.max(0.18, roughness);
  metalness = Math.min(0.25, Math.max(0, metalness));
  envMapIntensity = Math.min(0.65, Math.max(0, envMapIntensity));
  flow = Math.max(0, flow);
  const tex = materialTextureSet('water');
  const mat = new THREE.MeshStandardMaterial({
    color,
    map: null,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(normalScale, normalScale),
    roughness,
    metalness,
    envMapIntensity,
    transparent: true,
    opacity: 0.96,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1], 1, 1), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, y, -100);
  mesh.receiveShadow = true;
  mesh.userData.water = { tex, speed: 0.008 * flow };
  mesh.userData.ambient = true; // 跟随镜头（无限世界），不参与景物回收
  return mesh;
}

/** 干地/石地面（可叠绘卷材质作为「地衣/壁画」） */
export function ground({
  y = -11, w = 240, d = 280, color = 0x0a0c10, texture = null, kind = 'asphalt', opacity = 1,
} = {}) {
  const mat = pbr(color, { kind, map: texture || undefined, roughness: 0.9, transparent: opacity < 1, opacity });
  const geo = new THREE.PlaneGeometry(w, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, y, -95);
  mesh.receiveShadow = true;
  mesh.userData.ambient = true; // 跟随镜头，避免无限前进时走出地面边缘
  return mesh;
}

/** 体积光柱（锥体 + 自定义衰减 shader；超写实「神光」） */
export function volumetricBeam({
  x = 0, y = 0, z = -20, length = 26, radius = 3.2, color = 0xffe6b0, opacity = 0.14,
  tilt = 0, spin = 0, dir = -1,
} = {}) {
  const geo = new THREE.ConeGeometry(radius, length, 24, 1, true);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      void main(){
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
      varying vec2 vUv; varying vec3 vNormal;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
        float endFade = smoothstep(0.0, 0.38, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float dust = 0.72 + 0.28 * sin(vUv.y * 18.0 + uTime * 0.7 + hash(vUv) * 6.28);
        float a = edge * endFade * dust * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.z = Math.PI + tilt;
  mesh.userData.beam = { spin, phase: hash01((x * 13 + y * 7 + z * 3) | 0) * 6.28 };
  mesh.userData.ambient = true;
  return mesh;
}

/** 雾墙/雾层（shader 滚动噪声，遮住地平线，超写实空气感） */
export function mistSheet({
  x = 0, y = 0, z = -40, w = 120, h = 40, color = 0xb8c8c8, opacity = 0.32, seed = 1, speed = 0.02,
} = {}) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
      uSeed: { value: seed },
    },
    vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity; uniform float uTime; uniform float uSeed;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p);
        float a = hash(i); float b = hash(i+vec2(1.0,0.0));
        float c = hash(i+vec2(0.0,1.0)); float d = hash(i+vec2(1.0,1.0));
        vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
      }
      void main(){
        vec2 p = vUv * vec2(4.0, 2.2) + vec2(uTime*0.03, uTime*0.01) + uSeed;
        float n = noise(p) * 0.55 + noise(p*2.3) * 0.3 + noise(p*5.1) * 0.15;
        float edge = smoothstep(0.0,0.28,vUv.y) * smoothstep(1.0,0.55,vUv.y);
        float side = smoothstep(0.0,0.12,vUv.x) * smoothstep(1.0,0.88,vUv.x);
        float a = smoothstep(0.32,0.82,n) * edge * side * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.userData.mist = { speed };
  m.userData.ambient = true;
  return m;
}

export function points({
  count = 60, color = '#ffffff', size = 0.14, type = 'spark',
  xRange = 24, yRange = 16, zNear = -16, zFar = -70, speed = 3, seed = 1,
} = {}) {
  zNear = Math.min(zNear, -14);
  const positions = new Float32Array(count * 3);
  const meta = [];
  for (let i = 0; i < count; i++) {
    const s = seed * 131 + i * 17;
    positions[i * 3] = rr(s, -xRange / 2, xRange / 2);
    positions[i * 3 + 1] = rr(s + 1, -yRange / 2, yRange / 2);
    positions[i * 3 + 2] = rr(s + 2, zFar, zNear);
    meta.push({
      x: positions[i * 3], y: positions[i * 3 + 1],
      vx: rr(s + 3, -0.6, 0.6), vy: rr(s + 4, -0.8, 0.8),
      phase: rr(s + 5, 0, Math.PI * 2),
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const glowTypes = type === 'spark' || type === 'binary' || type === 'rain';
  const mat = new THREE.PointsMaterial({
    color,
    size,
    map: pointTexture(),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    fog: true,
    sizeAttenuation: true,
    alphaTest: 0.02,
    blending: glowTypes ? THREE.AdditiveBlending : THREE.NormalBlending,
    toneMapped: false,
  });
  const p = new THREE.Points(geo, mat);
  p.userData.ambient = true;
  return { points: p, meta, type, speed, xRange, yRange, zNear, zFar, count };
}

export function updatePoints(entry, dt, t) {
  const { points: p, meta, type, speed } = entry;
  const arr = p.geometry.attributes.position.array;
  for (let i = 0; i < meta.length; i++) {
    const m = meta[i];
    if (type === 'rain') {
      m.y -= speed * dt * 6;
      if (m.y < -entry.yRange / 2) m.y += entry.yRange;
    } else if (type === 'binary') {
      m.y -= speed * dt * 2.2;
      if (m.y < -entry.yRange / 2) m.y += entry.yRange;
    } else if (type === 'bubble') {
      m.y += speed * dt * 0.6;
      if (m.y > entry.yRange / 2) m.y -= entry.yRange;
    } else if (type === 'paper' || type === 'petal' || type === 'snow') {
      m.y -= speed * dt * 0.5;
      m.x += Math.sin(t * 0.6 + m.phase) * dt * 1.2;
      if (m.y < -entry.yRange / 2) m.y += entry.yRange;
    } else {
      m.y += m.vy * dt;
      m.x += m.vx * dt;
      if (m.y > entry.yRange / 2) m.y -= entry.yRange;
      if (m.y < -entry.yRange / 2) m.y += entry.yRange;
    }
    arr[i * 3] = m.x;
    arr[i * 3 + 1] = m.y;
  }
  p.geometry.attributes.position.needsUpdate = true;
}

// ===========================================================================
// 6. 超现实景物部件（全部 PBR + 细节）
// ===========================================================================

/** 鸟居（风化木/朱漆，带注连绳与笠木曲线） */
export function torii({
  x = 0, y = 0, z = -20, scale = 1, color = 0x7a1f26, dark = 0x2a0d12, wood = false,
} = {}) {
  const g = new THREE.Group();
  const pw = 0.55 * scale;
  const gap = 4.2 * scale;
  const ph = 7.4 * scale;
  const kind = wood ? 'wood' : 'lacquer';
  for (const side of [-1, 1]) {
    const p = cylinder(pw * 0.5, pw * 0.62, ph, color, { seg: 20, kind, roughness: 0.75 });
    p.position.set(side * gap, ph / 2, 0);
    g.add(p);
    // 柱脚石
    const base = cylinder(pw * 0.85, pw * 0.95, 0.4 * scale, 0x30302c, { seg: 14, kind: 'granite' });
    base.position.set(side * gap, 0.2 * scale, 0);
    g.add(base);
  }
  // 贯
  const nuki = box(gap * 2 + pw * 2.6, 0.45 * scale, 0.5 * scale, dark, { kind, roughness: 0.8 });
  nuki.position.y = ph * 0.78;
  // 笠木：用管道做出两端上翘的曲线
  const kasagiPts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const xx = (t - 0.5) * (gap * 2 + pw * 4.2);
    const yy = ph * 1.02 + Math.pow(Math.abs(t - 0.5) * 2, 2.2) * 0.55 * scale;
    kasagiPts.push([xx, yy, 0]);
  }
  const kasagi = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(kasagiPts.map((p) => new THREE.Vector3(...p))), 26, 0.28 * scale, 10, false),
    pbr(color, { kind, roughness: 0.6 }),
  );
  kasagi.castShadow = true;
  const shimaki = box(gap * 2 + pw * 2.8, 0.26 * scale, 0.55 * scale, color, { kind, roughness: 0.7 });
  shimaki.position.y = ph * 0.955;
  g.add(nuki, kasagi, shimaki);
  // 注连绳 + 纸垂
  const ropePts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const sag = Math.sin(t * Math.PI) * 1.05 * scale;
    ropePts.push([(t - 0.5) * gap * 1.9, ph * 0.92 - sag, 0]);
  }
  const rope = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ropePts.map((p) => new THREE.Vector3(...p))), 22, 0.075 * scale, 8, false),
    pbr(0xcbbd93, { kind: 'fabric', roughness: 0.95 }),
  );
  rope.castShadow = true;
  g.add(rope);
  for (let i = -2; i <= 2; i++) {
    const shide = box(0.16 * scale, 0.62 * scale, 0.02, 0xf1ead6, { kind: 'paper', roughness: 1 });
    shide.position.set(i * 1.3 * scale, ph * 0.9 - 0.36 * scale, 0.04);
    g.add(shide);
  }
  g.position.set(x, y, z);
  return g;
}

/** 宝塔（石/木结构，层叠屋檐 + 发光窗与风铎） */
export function pagoda({
  x = 0, y = 0, z = -30, scale = 1, tiers = 3,
  body = 0x2a2420, roof = 0x141210, window = 0xd8c07a, flip = false, glow = false,
} = {}) {
  const g = new THREE.Group();
  const tierH = 2.7 * scale;
  const bodyW = 3.6 * scale;
  for (let i = 0; i < tiers; i++) {
    const bw = bodyW * (1 - i * 0.14);
    const b = box(bw, tierH, bw, body, { kind: 'wood', roughness: 0.8 });
    b.position.y = tierH * (i + 0.5);
    // 窗（发光纸窗）
    const winMat = glow ? emissive(window, 1.1) : pbr(window, { kind: 'paper', emissive: window, emissiveIntensity: 0.25 });
    const win = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.18, tierH * 0.34, 0.06), winMat);
    win.position.set(0, tierH * (i + 0.55), bw * 0.5 + 0.03);
    g.add(b, win);
    // 屋檐（四坡，带檐口厚度与起翘）
    const roofMat = pbr(roof, { kind: 'stone', roughness: 0.75, metalness: 0.05 });
    const roofMesh = new THREE.Mesh(new THREE.ConeGeometry(bw * 0.9, tierH * 0.5, 4, 1, false), roofMat);
    roofMesh.rotation.y = Math.PI / 4;
    roofMesh.position.y = tierH * (i + 1.15);
    roofMesh.castShadow = true;
    g.add(roofMesh);
    const eave = box(bw * 1.24, 0.16 * scale, bw * 1.24, roof, { kind: 'wood', roughness: 0.8 });
    eave.position.y = tierH * (i + 0.98);
    g.add(eave);
    // 风铎
    const bell = sphere(0.07 * scale, 0xd8b45a, { kind: 'gold', seg: 8, seg2: 6 });
    bell.position.set(bw * 0.6, tierH * (i + 0.85), bw * 0.6);
    g.add(bell);
  }
  const finial = cylinder(0.05 * scale, 0.16 * scale, 1.8 * scale, 0xc9a44e, { kind: 'gold', seg: 10 });
  finial.position.y = tierH * (tiers + 0.9);
  g.add(finial);
  g.position.set(x, y, z);
  if (flip) g.rotation.z = Math.PI;
  return g;
}

/** 方尖碑（抛光金属/石，阶梯基座） */
export function obelisk({ x = 0, y = 0, z = -20, scale = 1, color = 0x8a6a1e, gold = 0xd8a94a, kind = 'gold' } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * scale, 0.95 * scale, 10 * scale, 4, 1), pbr(color, { kind, roughness: 0.35, metalness: kind === 'gold' ? 1 : 0.2 }));
  body.position.y = 5 * scale;
  body.castShadow = true;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.72 * scale, 1.6 * scale, 4), pbr(gold, { kind: 'gold', roughness: 0.18, metalness: 1, envMapIntensity: 1.8 }));
  tip.position.y = 10.9 * scale;
  tip.castShadow = true;
  g.add(body, tip);
  for (let s = 0; s < 3; s++) {
    const base = box((2.6 - s * 0.45) * scale, 0.36 * scale, (2.6 - s * 0.45) * scale, 0x2a241c, { kind: 'granite' });
    base.position.y = (0.18 + s * 0.36) * scale;
    g.add(base);
  }
  g.position.set(x, y, z);
  return g;
}

/** 棘轮/独轮（锈蚀金属 + 发光轮缘） */
export function spokedWheel({ x = 0, y = 0, z = -20, r = 6, tube = 0.35, color = 0x8a2a32, spikes = 12, glow = 0xff3a45 } = {}) {
  const g = new THREE.Group();
  const rim = torus(r, tube, color, { kind: 'rust', radial: 10, tubular: 48, roughness: 0.6 });
  g.add(rim);
  for (let i = 0; i < 10; i++) {
    const spoke = cylinder(0.08, 0.12, r * 2, color, { kind: 'rust', seg: 8 });
    spoke.rotation.z = (i / 10) * Math.PI * 2;
    g.add(spoke);
  }
  for (let i = 0; i < spikes; i++) {
    const sp = cone(0.32, r * 0.4, 0x6a2028, { kind: 'metal', seg: 6 });
    const a = (i / spikes) * Math.PI * 2;
    sp.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
    sp.rotation.z = a - Math.PI / 2;
    g.add(sp);
  }
  const hub = cylinder(r * 0.14, r * 0.14, 0.8, 0x201416, { kind: 'rust', seg: 16 });
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  // 发光线环（bloom）
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(r * 1.03, 0.035, 6, 64), emissive(glow, 2.2));
  g.add(glowRing);
  g.position.set(x, y, z);
  return g;
}

/** 摩天轮（金属桁架 + 玻璃吊舱 + 灯串） */
export function ferrisWheel({
  x = 0, y = 0, z = -30, r = 10, color = 0x5a3a2e, accent = 0xf2a6c0, cabins = 12, glow = 0xffd0e0,
} = {}) {
  const g = new THREE.Group();
  const ring1 = torus(r, 0.22, color, { kind: 'rust', radial: 8, tubular: 64 });
  const ring2 = torus(r * 0.92, 0.14, color, { kind: 'metal', radial: 6, tubular: 48 });
  g.add(ring1, ring2);
  for (let i = 0; i < cabins; i++) {
    const a = (i / cabins) * Math.PI * 2;
    const spoke = cylinder(0.06, 0.08, r * 2, color, { kind: 'metal', seg: 6 });
    spoke.rotation.z = a;
    g.add(spoke);
    const cab = new THREE.Group();
    const frame = box(1.9, 1.9, 1.9, color, { kind: 'rust', roughness: 0.7 });
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 1.92), emissive(glow, 0.8));
    win.position.y = 0.1;
    cab.add(frame, win);
    cab.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
    cab.rotation.z = -a;
    g.add(cab);
  }
  const hub = cylinder(1.0, 1.0, 2.0, 0x2a1c18, { kind: 'rust', seg: 20 });
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  g.position.set(x, y, z);
  return g;
}

/** 纸灯笼（发光纸 + 点光源） */
export function lantern({ x = 0, y = 0, z = -12, scale = 1, color = 0xf0a04b, light = false, intensity = 8 } = {}) {
  const g = new THREE.Group();
  const paper = materialTextureSet('paper');
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55 * scale, 18, 12), new THREE.MeshStandardMaterial({
    color: 0x502010,
    map: paper.map,
    normalMap: paper.normalMap,
    roughnessMap: paper.roughnessMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    emissive: color,
    emissiveIntensity: 1.5,
    roughness: 0.6,
    transparent: true,
    opacity: 0.96,
    toneMapped: false,
  }));
  body.scale.set(1, 1.28, 1);
  const top = cylinder(0.22 * scale, 0.22 * scale, 0.14 * scale, 0x1a120c, { kind: 'wood', seg: 12 });
  top.position.y = 0.74 * scale;
  const bot = top.clone();
  bot.position.y = -0.74 * scale;
  const cord = cylinder(0.015, 0.015, 2.6 * scale, 0x14100c, { kind: 'fabric', seg: 4 });
  cord.position.y = 2.0 * scale;
  g.add(body, top, bot, cord);
  if (light) {
    const pl = new THREE.PointLight(color, intensity, 14 * scale, 2);
    pl.position.y = 0;
    g.add(pl);
  }
  g.position.set(x, y, z);
  return g;
}

/** 巨眼（湿润巩膜 + 纤维虹膜 + 角膜） */
export function eye({ x = 0, y = 0, z = -25, scale = 1, color = 0x8fb8c8, iris = 0xd8eef2, pupil = 0x10161c } = {}) {
  const g = new THREE.Group();
  const glassTex = materialTextureSet('glass');
  const sclera = new THREE.Mesh(new THREE.SphereGeometry(1.7 * scale, 32, 24), new THREE.MeshPhysicalMaterial({
    color: 0xd8d4c8,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.2,
    normalMap: glassTex.normalMap,
    normalScale: new THREE.Vector2(0.08, 0.08),
  }));
  sclera.scale.set(1, 0.78, 0.6);
  // 虹膜（程序化放射纤维）
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  const ic = '#' + (iris >>> 0).toString(16).padStart(6, '0');
  ctx.fillStyle = ic;
  ctx.beginPath();
  ctx.arc(128, 128, 126, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 220; i++) {
    const a = hash01(i * 7) * Math.PI * 2;
    const len = 60 + hash01(i * 11) * 62;
    ctx.strokeStyle = `rgba(10,20,30,${0.08 + hash01(i * 13) * 0.22})`;
    ctx.lineWidth = 0.6 + hash01(i * 17) * 1.6;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 26, 128 + Math.sin(a) * 26);
    ctx.lineTo(128 + Math.cos(a) * (26 + len), 128 + Math.sin(a) * (26 + len));
    ctx.stroke();
  }
  const irisTex = new THREE.CanvasTexture(c);
  // 场景重建时由 stage3d._clear 释放（材质 map 走共享缓存约定，不能靠材质 dispose 回收）
  g.userData.disposeTextures = [irisTex];
  const irisMesh = new THREE.Mesh(new THREE.CircleGeometry(0.95 * scale, 32), new THREE.MeshStandardMaterial({
    map: irisTex, roughness: 0.25, metalness: 0.05, emissive: iris, emissiveIntensity: 0.18,
    normalMap: glassTex.normalMap, normalScale: new THREE.Vector2(0.06, 0.06),
  }));
  irisMesh.position.set(0, 0, 1.02 * scale);
  const pupilMesh = new THREE.Mesh(new THREE.CircleGeometry(0.34 * scale, 28), new THREE.MeshStandardMaterial({
    color: pupil, roughness: 0.15, metalness: 0.2,
  }));
  pupilMesh.position.set(0, 0, 1.045 * scale);
  const cornea = new THREE.Mesh(new THREE.SphereGeometry(1.72 * scale, 28, 20), new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.02, transmission: 0.96, thickness: 0.4, ior: 1.35,
    transparent: true, opacity: 0.35, depthWrite: false, envMapIntensity: 1.5,
    normalMap: glassTex.normalMap, normalScale: new THREE.Vector2(0.1, 0.1),
  }));
  cornea.scale.set(1, 0.78, 0.62);
  const ringMat = pbr(color, { kind: 'metal', roughness: 0.4, metalness: 0.7, normalScale: 0.6 });
  const outer = new THREE.Mesh(new THREE.TorusGeometry(1.95 * scale, 0.09 * scale, 8, 64), ringMat);
  g.add(sclera, irisMesh, pupilMesh, cornea, outer);
  g.position.set(x, y, z);
  return g;
}

/** 宝瓶（物理玻璃 + 破损碎片由 builder 自行添加） */
export function bottle({ x = 0, y = 0, z = -22, scale = 1, color = 0x3a3020, rim = 0xcfe8a0, cracked = false } = {}) {
  const profile = [
    [0.9, 0], [1.7, 0.6], [2.0, 2.4], [1.6, 4.0], [0.6, 4.8], [0.45, 6.2],
    [0.85, 6.8], [0.85, 7.4], [0.2, 7.4], [0.2, 6.4], [0.55, 5.2], [0.9, 4.3],
    [1.4, 2.2], [1.2, 0.8], [0.6, 0],
  ];
  const g = new THREE.Group();
  const body = lathe(profile, color, { kind: 'ceramic', roughness: 0.25, metalness: 0.1, envMapIntensity: 1.2 });
  g.add(body);
  // 瓶口金属环
  const rimMesh = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.11, 10, 32), pbr(rim, { kind: 'gold', roughness: 0.2, metalness: 1 }));
  rimMesh.rotation.x = Math.PI / 2;
  rimMesh.position.y = 7.32;
  g.add(rimMesh);
  // 裂纹（发光线）
  if (cracked) {
    const crackMat = emissive(rim, 2.4);
    for (let i = 0; i < 5; i++) {
      const a = hash01(i * 13) * Math.PI * 2;
      const len = 2.2 + hash01(i * 17) * 3.2;
      const crack = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.01, len, 4), crackMat);
      crack.position.set(Math.sin(a) * 0.8, 2 + hash01(i * 19) * 3.6, Math.cos(a) * 0.8);
      crack.rotation.z = (hash01(i * 23) - 0.5) * 1.6;
      crack.rotation.x = (hash01(i * 29) - 0.5) * 1.2;
      g.add(crack);
    }
  }
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  return g;
}

/** 巨门/词条门（石/金属结构 + 发光门芯 + 体积光） */
export function gate({ x = 0, y = 0, z = -32, w = 14, h = 20, color = 0x1e1a1c, accent = 0xd94fd0, glow = true } = {}) {
  const g = new THREE.Group();
  const sideL = box(1.7, h, 1.8, color, { kind: 'stone', roughness: 0.8 });
  sideL.position.set(-w / 2, h / 2, 0);
  const sideR = sideL.clone();
  sideR.position.x = w / 2;
  const top = box(w + 1.7, 1.7, 1.8, color, { kind: 'stone', roughness: 0.8 });
  top.position.y = h + 0.85;
  g.add(sideL, sideR, top);
  // 门芯（发光面）
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(w - 3, h - 1), new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: accent, emissiveIntensity: 0.55, roughness: 0.5, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false,
  }));
  inner.position.set(0, h / 2, 0.2);
  g.add(inner);
  // 金属饰边
  const trim = box(w + 0.5, 0.16, 0.16, accent, { kind: 'metal', emissive: accent, emissiveIntensity: 1.8 });
  trim.position.set(0, h, 0.9);
  g.add(trim);
  if (glow) {
    const light = new THREE.PointLight(accent, 30, 40, 2);
    light.position.set(0, h / 2, 2);
    g.add(light);
  }
  g.position.set(x, y, z);
  return g;
}

/** 悬浮岩块（超现实漂浮岛/碎岩） */
export function floatingRocks({ x = 0, y = 0, z = -20, count = 5, spread = 8, color = 0x2a2a28, seed = 1 } = {}) {
  const g = new THREE.Group();
  const kind = 'granite';
  for (let i = 0; i < count; i++) {
    const r = 0.8 + hash01(seed + i * 7) * 2.4;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), pbr(color, { kind, roughness: 0.9 }));
    rock.position.set(
      (hash01(seed + i * 11) - 0.5) * spread,
      (hash01(seed + i * 13) - 0.5) * spread * 0.7,
      (hash01(seed + i * 17) - 0.5) * spread * 1.6,
    );
    rock.rotation.set(hash01(seed + i * 19) * 3, hash01(seed + i * 23) * 3, hash01(seed + i * 29) * 3);
    rock.castShadow = true;
    rock.receiveShadow = true;
    g.add(rock);
  }
  g.position.set(x, y, z);
  return g;
}

/** 铜钱堆 / 硬币（实例化） */
export function coinField({ x = 0, y = 0, z = -14, count = 70, spread = 9, seed = 1 } = {}) {
  const geo = new THREE.CylinderGeometry(0.28, 0.28, 0.05, 16);
  const mat = pbr(0xd8ad4e, { kind: 'gold', roughness: 0.32, metalness: 1, envMapIntensity: 1.5 });
  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.castShadow = true;
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    dummy.position.set(
      (hash01(seed + i * 5) - 0.5) * spread,
      hash01(seed + i * 7) * 0.6,
      (hash01(seed + i * 11) - 0.5) * spread,
    );
    dummy.rotation.set((hash01(seed + i * 13) - 0.5) * 0.4, hash01(seed + i * 17) * 6.28, (hash01(seed + i * 19) - 0.5) * 0.4);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.position.set(x, y, z);
  return inst;
}

/** 镜片/碎玻璃悬浮群 */
export function shardField({ x = 0, y = 0, z = -18, count = 12, spread = 10, color = 0xbfe0ff, seed = 2 } = {}) {
  const g = new THREE.Group();
  const mat = glass(color, { transmission: 0.7, roughness: 0.05, side: THREE.DoubleSide, thickness: 0.2 });
  for (let i = 0; i < count; i++) {
    const geo = new THREE.PlaneGeometry(0.6 + hash01(seed + i * 5) * 2.2, 0.6 + hash01(seed + i * 7) * 2.8);
    const m = new THREE.Mesh(geo, mat);
    m.position.set((hash01(seed + i * 11) - 0.5) * spread, (hash01(seed + i * 13) - 0.5) * spread, (hash01(seed + i * 17) - 0.5) * spread);
    m.rotation.set(hash01(seed + i * 19) * 3.14, hash01(seed + i * 23) * 3.14, hash01(seed + i * 29) * 3.14);
    g.add(m);
  }
  g.position.set(x, y, z);
  return g;
}

/** 悬挂布幔（可摆动；文告/帷幕） */
export function curtain({ x = 0, y = 0, z = -16, w = 6, h = 10, color = 0x7a1f26, texture = null, opacity = 1 } = {}) {
  const geo = new THREE.PlaneGeometry(w, h, 10, 12);
  const fabric = materialTextureSet('fabric');
  const mat = new THREE.MeshStandardMaterial({
    color, map: texture || null, side: THREE.DoubleSide, roughness: 0.95, metalness: 0,
    normalMap: fabric.normalMap,
    roughnessMap: fabric.roughnessMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    transparent: opacity < 1, opacity,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.userData.cloth = { base: geo.attributes.position.array.slice(), phase: hash01((x * 31 + z * 7) | 0) * 6.28, amp: 0.08 + hash01((y * 13 + w * 3) | 0) * 0.12 };
  return m;
}

/** 灯串（沿路径的发光小球；参与 bloom） */
export function lightString(pointsArr, { color = 0xffd0a0, size = 0.09 } = {}) {
  const g = new THREE.Group();
  const mat = emissive(color, 2.4);
  for (const p of pointsArr) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), mat);
    b.position.set(p[0], p[1], p[2]);
    g.add(b);
  }
  return g;
}

/** 平滑吸附的悬浮画幅（绘卷碎片，超现实「漂浮的绘卷」） */
export function artPanel(texture, { x = 0, y = 0, z = -20, w = 8, h = 10, rotationY = 0, rotationZ = 0, opacity = 0.9, tint = 0xffffff } = {}) {
  const paper = materialTextureSet('paper');
  const mat = new THREE.MeshStandardMaterial({
    map: texture || null, color: tint, transparent: true, opacity, side: THREE.DoubleSide,
    roughness: 0.7, metalness: 0.05, envMapIntensity: 0.4,
    normalMap: paper.normalMap,
    roughnessMap: paper.roughnessMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    emissive: 0x141210, emissiveIntensity: 0.1,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 4, 4), mat);
  m.position.set(x, y, z);
  m.rotation.y = rotationY;
  m.rotation.z = rotationZ;
  return m;
}

/** 阴刻/发光印章（超大，超现实「封印」） */
export function giantSeal({ x = 0, y = 0, z = -25, size = 6, color = 0x8a1f1f, text = '封', glow = 0xff4040 } = {}) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#' + (color >>> 0).toString(16).padStart(6, '0');
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(240,225,200,0.85)';
  ctx.lineWidth = 8;
  ctx.strokeRect(16, 16, 224, 224);
  ctx.fillStyle = 'rgba(240,225,200,0.92)';
  ctx.font = 'bold 150px "Noto Serif CJK SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 140);
  const tex = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map: tex, color: 0xffffff, transparent: true, opacity: 0.92,
    roughness: 0.6, metalness: 0.1, emissive: glow, emissiveIntensity: 0.35, side: THREE.DoubleSide, toneMapped: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  m.userData.disposeTextures = [tex];
  m.position.set(x, y, z);
  return m;
}

/** 巨月（真实陨石坑 + 大气光晕；超现实尺度） */
export function moon({ x = 6, y = 12, z = -110, r = 9, color = 0xe8e2d0, halo = 0xcfe0e8, haloOpacity = 0.28 } = {}) {
  const g = new THREE.Group();
  const tex = materialTextureSet('granite');
  const body = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), new THREE.MeshStandardMaterial({
    color,
    map: tex.map,
    normalMap: tex.normalMap,
    roughness: 1,
    metalness: 0,
    emissive: color,
    emissiveIntensity: 0.42,
    envMapIntensity: 0.2,
  }));
  // 陨石坑（压暗凹点）
  for (let i = 0; i < 14; i++) {
    const a = hash01(i * 7) * Math.PI * 2;
    const b = (hash01(i * 11) - 0.5) * Math.PI;
    const rr2 = r * 0.98;
    const crater = new THREE.Mesh(
      new THREE.SphereGeometry(r * (0.05 + hash01(i * 13) * 0.09), 10, 8),
      pbr(0x8a8578, { kind: 'granite', roughness: 1, metalness: 0 }),
    );
    crater.position.set(
      Math.cos(a) * Math.cos(b) * rr2,
      Math.sin(b) * rr2,
      Math.sin(a) * Math.cos(b) * rr2,
    );
    g.add(crater);
  }
  g.add(body);
  // 大气光晕（billboard additive）
  const haloMat = new THREE.SpriteMaterial({
    map: pointTexture(), color: halo, transparent: true, opacity: haloOpacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
  });
  const hs = new THREE.Sprite(haloMat);
  hs.scale.set(r * 6.5, r * 6.5, 1);
  g.position.set(x, y, z);
  hs.position.set(x, y, z);
  const wrap = new THREE.Group();
  wrap.add(g, hs);
  wrap.userData.ambient = true;
  return wrap;
}

/** 巨型发光眼（eye 之外的氛围用大眼，简化） */
export function skyEye({ x = 0, y = 8, z = -60, r = 3.5, color = 0xd8e0e8, iris = 0x8fb8c8, pupil = 0x080a0c } = {}) {
  const g = new THREE.Group();
  const glassTex = materialTextureSet('glass');
  const white = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), new THREE.MeshPhysicalMaterial({
    color, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4,
    normalMap: glassTex.normalMap, normalScale: new THREE.Vector2(0.08, 0.08),
  }));
  white.scale.set(1, 0.62, 0.4);
  const irisMesh = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 24, 18), new THREE.MeshStandardMaterial({
    color: iris, roughness: 0.3, metalness: 0.1, emissive: iris, emissiveIntensity: 0.25,
    normalMap: glassTex.normalMap, normalScale: new THREE.Vector2(0.05, 0.05),
  }));
  irisMesh.position.z = r * 0.62;
  irisMesh.scale.set(1, 1, 0.5);
  const pupilMesh = new THREE.Mesh(new THREE.SphereGeometry(r * 0.16, 18, 14), new THREE.MeshStandardMaterial({
    color: pupil, roughness: 0.1, metalness: 0.4,
  }));
  pupilMesh.position.z = r * 0.86;
  pupilMesh.scale.set(1, 1, 0.5);
  g.add(white, irisMesh, pupilMesh);
  g.position.set(x, y, z);
  g.userData.ambient = true;
  return g;
}

/** 发光六角格栅（超写实冷光电路墙） */
export function hexLattice({ x = 0, y = 0, z = -30, w = 22, h = 14, size = 1.6, color = 0x7cc7f0, opacity = 0.7 } = {}) {
  const pts = [];
  const cols = Math.ceil(w / (size * 1.5)) + 1;
  const rows = Math.ceil(h / (size * 0.9)) + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = c * size * 1.5 - w / 2;
      const cy = r * size * 0.9 - h / 2 + (c % 2 ? size * 0.45 : 0);
      for (let i = 0; i < 6; i++) {
        const a1 = (i / 6) * Math.PI * 2 - Math.PI / 6;
        const a2 = ((i + 1) / 6) * Math.PI * 2 - Math.PI / 6;
        pts.push(cx + Math.cos(a1) * size * 0.5, cy + Math.sin(a1) * size * 0.5, 0);
        pts.push(cx + Math.cos(a2) * size * 0.5, cy + Math.sin(a2) * size * 0.5, 0);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.LineBasicMaterial({
    color, transparent: true, opacity, fog: true, toneMapped: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.position.set(x, y, z);
  return lines;
}

/** 悬挂纸垂/灯笼串（沿一条水平线） */
export function hangingLights({ x = 0, y = 8, z = -16, count = 8, span = 20, sag = 2.2, color = 0xffb15c, lanternScale = 0.7, seed = 1 } = {}) {
  const g = new THREE.Group();
  const curvePts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    curvePts.push([(t - 0.5) * span, -Math.sin(t * Math.PI) * sag, 0]);
  }
  const curve = new THREE.CatmullRomCurve3(curvePts.map((p) => new THREE.Vector3(...p)));
  const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.02, 5, false), pbr(0x1a1410, { kind: 'fabric', roughness: 1 }));
  g.add(line);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const p = curve.getPoint(t);
    const l = lantern({ x: 0, y: 0, z: 0, scale: lanternScale * (0.85 + hash01(seed + i * 7) * 0.3), color, light: false });
    l.position.set(p.x, p.y - 0.7, p.z);
    g.add(l);
  }
  g.position.set(x, y, z);
  return g;
}
