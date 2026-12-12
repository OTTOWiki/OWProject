/** CLI 渲染宿主：保留场景树、材质引用和资源生命周期，替代 DOM、GPU 与网络。 */
import { getThree, setThree } from '../js/bg3d/threeLoader.js';
import { clearBackgroundAssets } from '../js/bg3d/assets.js';
import { preloadPlayfieldBg } from '../js/playfieldBg.js';

class Disposable {
  disposals = 0;
  dispose() { this.disposals += 1; }
}

class Vector {
  constructor(...args) { this.set(...args); }
  set(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); return this; }
  setScalar(v) { return this.set(v, v, v); }
  copy(v) { return this.set(v.x, v.y, v.z); }
}

class Color {
  setHex(hex) { this.hex = hex; }
}

class Geometry extends Disposable {
  attributes = { position: { array: new Float32Array(3) } };
  setAttribute(name, attr) { this.attributes[name] = attr; }
  computeVertexNormals() {}
}

class Material extends Disposable {
  constructor(opts) {
    super();
    Object.assign(this, opts);
    this.color = new Color();
    this.emissive = new Color();
  }
  clone() { return new Material(this); }
}

class Object3D extends Disposable {
  children = [];
  userData = {};
  position = new Vector();
  rotation = new Vector();
  scale = new Vector(1, 1, 1);
  add(...nodes) {
    for (const node of nodes) {
      node.parent?.remove(node);
      node.parent = this;
      this.children.push(node);
    }
  }
  remove(node) {
    const i = this.children.indexOf(node);
    if (i >= 0) this.children.splice(i, 1);
    node.parent = null;
  }
  traverse(fn) { fn(this); for (const child of this.children) child.traverse(fn); }
  updateProjectionMatrix() {}
  updateMatrix() {}
  lookAt() {}
}

class Mesh extends Object3D {
  constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; }
  clone() { return new Mesh(this.geometry, this.material); }
}

class Light extends Object3D {
  shadow = Object.assign(new Disposable(), { mapSize: new Vector(), camera: {} });
  dispose() { super.dispose(); this.shadow.dispose(); }
}

class Attribute {
  constructor(array) { this.array = array; }
}

function fakeThree(host) {
  class Texture extends Disposable {
    offset = new Vector();
    repeat = new Vector();
    constructor(image) { super(); this.image = image; }
    clone() {
      if (host.failCrop) throw new Error('plate clone');
      return new Texture(this.image);
    }
  }
  return new Proxy({
    Object3D, Group: Object3D, Scene: Object3D, PerspectiveCamera: Object3D, OrthographicCamera: Object3D,
    Mesh, LineSegments: Mesh, Line: Mesh, Color, FogExp2: class {},
    Points: class extends Mesh { isPoints = true; },
    Vector2: Vector, Vector3: Vector, BufferAttribute: Attribute, Float32BufferAttribute: Attribute,
    Sprite: class extends Mesh { constructor(material) { super(null, material); } },
    Texture, CanvasTexture: Texture,
    CatmullRomCurve3: class { getPoint() { return new Vector(); } },
    InstancedMesh: class extends Mesh {
      isInstancedMesh = true;
      instanceMatrix = {};
      setMatrixAt() {}
    },
    WebGLRenderTarget: class extends Disposable {
      texture = {};
      constructor() {
        super();
        if (host.targets.length === host.failTarget) throw new Error('render target');
        host.targets.push(this);
      }
    },
    PMREMGenerator: class extends Disposable {
      fromEquirectangular() {
        const rt = Object.assign(new Disposable(), { texture: {} });
        host.environmentMaps.push(rt);
        return rt;
      }
    },
    WebGLRenderer: class extends Disposable {
      capabilities = { isWebGL2: true };
      shadowMap = {};
      constructor() { super(); host.renderers.push(this); }
      setPixelRatio() {}
      setSize() {}
    },
  }, {
    get(target, key) {
      if (typeof key === 'string') {
        if (key.endsWith('Geometry')) return Geometry;
        if (key.endsWith('Material')) return Material;
        if (key.endsWith('Light')) return Light;
      }
      return target[key];
    },
  });
}

export function fakeCanvas() {
  const listeners = new Map();
  const gradient = { addColorStop() {} };
  const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  const context = new Proxy({
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    createImageData: pixels, getImageData: (x, y, w, h) => pixels(w, h),
  }, { get: (t, key) => t[key] ?? (() => {}) });
  return {
    listeners,
    getContext: () => context,
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
  };
}

export async function withBackgroundHost(run, { preload = true } = {}) {
  const globals = ['document', 'Image'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  const previous = getThree();
  const host = { renderers: [], environmentMaps: [], targets: [], requests: new Map() };
  try {
    globalThis.document = { createElement: fakeCanvas };
    globalThis.Image = class {
      width = 512;
      height = 512;
      set src(path) {
        host.requests.set(path, this);
        if (preload) this.onload();
      }
    };
    setThree(fakeThree(host));
    if (preload) await preloadPlayfieldBg();
    await run(host);
  } finally {
    clearBackgroundAssets();
    setThree(previous);
    for (const [key, descriptor] of globals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}
