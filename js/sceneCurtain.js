/** 场景幕布只接管转场期间的输入和画面；页面归属由 activate 提交。 */
import { loadImage } from './assets.js';

const maskPath = 'assets/ui/scene-wipe-mask.avif';

// TH20 screen-space setup: callback root offset (320,240), then one
// viewport scale. Each image remains a 128x128 sprite before 3x12 scale.
const rootX = 320;
const rootY = 240;
const addRoot = ([x, y]) => [x + rootX, y + rootY];
const coverSpecs = [
  { from: addRoot([-992, -512]), to: addRoot([160, -87.89502]), rotation: 110, delayFrames: 0 },
  { from: addRoot([992, -512]), to: addRoot([-96, -161.77138]), rotation: -110, delayFrames: 5 },
  { from: addRoot([-1056, 0]), to: addRoot([160, 215.32375]), rotation: 100, delayFrames: 10 },
  { from: addRoot([1088, 0]), to: addRoot([64, 177.81573]), rotation: -100, delayFrames: 15 },
];
// C++ event 1 binds script7,8,9,10 to panels 0..3 for reveal.
const revealSpecs = [
  { from: addRoot([160, -328.10498]), to: addRoot([-1024, 96]), rotation: 70, delayFrames: 0 },
  { from: addRoot([-96, -254.22862]), to: addRoot([1024, 96]), rotation: -70, delayFrames: 5 },
  { from: addRoot([160, 104.67626]), to: addRoot([-1056, 320]), rotation: 80, delayFrames: 10 },
  { from: addRoot([-96, 142.18427]), to: addRoot([1088, 320]), rotation: -80, delayFrames: 15 },
];
const frameMs = 1000 / 60;
const moveDuration = 30 * frameMs;
const phaseDuration = 45 * frameMs;
const panelWidthScale = 3;
const clamp01 = (value) => Math.max(0, Math.min(1, value));
const easeInQuad = (value) => value * value;

function makeMaskSprite(maskImage) {
  if (!maskImage?.complete || !maskImage.naturalWidth || !maskImage.naturalHeight) {
    throw new Error(`场景转场遮罩未就绪: ${maskPath}；启动预载必须成功`);
  }
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = 64;
  tileCanvas.height = 64;
  const tileContext = tileCanvas.getContext('2d', { willReadFrequently: true });
  if (!tileContext) throw new Error(`场景转场遮罩合成失败: ${maskPath}（canvas 2d 不可用）`);
  tileContext.drawImage(maskImage, 0, -1, 64, 64);
  const tilePixels = tileContext.getImageData(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 1) {
    const first = (y * 64) * 4 + 3;
    const last = (y * 64 + 63) * 4 + 3;
    const edgeAlpha = Math.round((tilePixels.data[first] + tilePixels.data[last]) / 2);
    tilePixels.data[first] = edgeAlpha;
    tilePixels.data[last] = edgeAlpha;
  }
  tileContext.putImageData(tilePixels, 0, 0);

  const spriteCanvas = document.createElement('canvas');
  spriteCanvas.width = 128;
  spriteCanvas.height = 128;
  const spriteContext = spriteCanvas.getContext('2d');
  if (!spriteContext) throw new Error(`场景转场遮罩合成失败: ${maskPath}（canvas 2d 不可用）`);
  spriteContext.drawImage(tileCanvas, 0, 0);
  spriteContext.drawImage(tileCanvas, 64, 0);
  spriteContext.drawImage(
    maskImage,
    0, maskImage.naturalHeight - 1, maskImage.naturalWidth, 1,
    0, 63, 128, 65,
  );
  const sprite = spriteCanvas.toDataURL('image/png');
  if (sprite === 'data:,') throw new Error(`场景转场遮罩导出失败: ${maskPath}`);
  return sprite;
}

const backgroundProperties = [
  'backgroundColor', 'backgroundImage', 'backgroundRepeat', 'backgroundPosition',
  'backgroundSize', 'backgroundAttachment', 'backgroundOrigin', 'backgroundClip',
  'backgroundBlendMode',
];
const copyBackground = (from, to) => {
  if (!from || !to) return;
  const style = getComputedStyle(from);
  backgroundProperties.forEach((property) => { to.style[property] = style[property]; });
};

function makeBackdrop(target, targetName) {
  const backdrop = document.createElement('div');
  const kind = targetName === 'menu' || targetName === 'game' ? targetName : 'selection';
  backdrop.className = 'scene-curtain-backdrop scene-curtain-backdrop-' + kind;
  copyBackground(target.querySelector('.game-backdrop') || target, backdrop);
  const overlay = target.querySelector(kind === 'menu' ? '.menu-far' : '.menu-bg');
  if (overlay) {
    const clone = overlay.cloneNode(kind === 'menu');
    copyBackground(overlay, clone);
    clone.removeAttribute('id');
    clone.setAttribute('aria-hidden', 'true');
    backdrop.appendChild(clone);
  }
  return backdrop;
}

function prepareCurtain(curtain, target, targetName, maskSpriteUrl, maskId) {
  const returning = targetName === 'menu';
  curtain.className = 'scene-curtain';
  curtain.dataset.phase = 'cover';
  curtain.dataset.direction = returning ? 'backward' : 'forward';
  const backdrop = makeBackdrop(target, targetName);
  curtain.appendChild(backdrop);
  const svgNs = 'http://www.w3.org/2000/svg';
  const viewportWidth = Math.max(1, window.innerWidth);
  const viewportHeight = Math.max(1, window.innerHeight);
  const logicalScale = Math.max(viewportWidth / 640, viewportHeight / 480);
  const logicalOriginX = (viewportWidth - 640 * logicalScale) / 2;
  const logicalOriginY = (viewportHeight - 480 * logicalScale) / 2;
  const toViewport = ([x, y]) => ({
    x: logicalOriginX + x * logicalScale,
    y: logicalOriginY + y * logicalScale,
  });
  const panels = [];
  const maskSvg = document.createElementNS(svgNs, 'svg');
  maskSvg.classList.add('scene-curtain-mask-defs');
  maskSvg.setAttribute('aria-hidden', 'true');
  maskSvg.setAttribute('width', String(viewportWidth));
  maskSvg.setAttribute('height', String(viewportHeight));
  maskSvg.setAttribute('viewBox', `0 0 ${viewportWidth} ${viewportHeight}`);
  const mask = document.createElementNS(svgNs, 'mask');
  mask.id = maskId;
  mask.setAttribute('maskUnits', 'userSpaceOnUse');
  mask.setAttribute('maskContentUnits', 'userSpaceOnUse');
  mask.setAttribute('x', '0');
  mask.setAttribute('y', '0');
  mask.setAttribute('width', String(viewportWidth));
  mask.setAttribute('height', String(viewportHeight));
  mask.setAttribute('style', 'mask-type: alpha');
  maskSvg.appendChild(mask);
  curtain.appendChild(maskSvg);
  backdrop.style.webkitMaskImage = `url("#${maskId}")`;
  backdrop.style.maskImage = `url("#${maskId}")`;
  backdrop.style.webkitMaskMode = 'alpha';
  backdrop.style.maskMode = 'alpha';
  backdrop.style.webkitMaskRepeat = 'no-repeat';
  backdrop.style.maskRepeat = 'no-repeat';
  backdrop.style.webkitMaskSize = '100% 100%';
  backdrop.style.maskSize = '100% 100%';

  for (let index = 0; index < 4; index += 1) {
    const group = document.createElementNS(svgNs, 'g');
    const image = document.createElementNS(svgNs, 'image');
    image.setAttribute('x', '-64');
    image.setAttribute('y', '-64');
    image.setAttribute('width', '128');
    image.setAttribute('height', '128');
    image.setAttribute('href', maskSpriteUrl);
    image.setAttribute('preserveAspectRatio', 'none');
    group.appendChild(image);
    mask.appendChild(group);
    panels.push(group);
  }

  const prayer = targetName === 'game' ? document.createElement('div') : null;
  if (prayer) {
    prayer.className = 'scene-prayer';
    prayer.setAttribute('role', 'status');
    prayer.innerHTML = '<strong>少女祈祷中…</strong><span>Now Loading...</span>';
    curtain.appendChild(prayer);
  }

  return (kind, elapsed) => {
    const sampledKind = returning ? (kind === 'cover' ? 'reveal' : 'cover') : kind;
    const sampledTime = returning ? phaseDuration - elapsed : elapsed;
    const specs = sampledKind === 'cover' ? coverSpecs : revealSpecs;
    panels.forEach((group, index) => {
      const spec = specs[index];
      const local = clamp01((sampledTime - spec.delayFrames * frameMs) / moveDuration);
      const eased = easeInQuad(local);
      const point = toViewport([
        spec.from[0] + (spec.to[0] - spec.from[0]) * eased,
        spec.from[1] + (spec.to[1] - spec.from[1]) * eased,
      ]);
      group.setAttribute('transform', `translate(${point.x} ${point.y}) rotate(${spec.rotation})`);
      group.firstElementChild?.setAttribute('transform', `scale(${panelWidthScale * logicalScale} ${12 * logicalScale})`);
    });
    if (prayer) prayer.style.opacity = kind === 'reveal'
      ? String(clamp01(1 - elapsed / 140)) : '1';
  };
}

function runPhase(render, kind) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const tick = (now) => {
      try {
        render(kind, Math.max(0, now - started));
        if (now - started >= phaseDuration) resolve();
        else requestAnimationFrame(tick);
      } catch (error) {
        reject(error);
      }
    };
    tick(started);
  });
}

export class SceneCurtain {
  constructor(onFatal) {
    this.onFatal = onFatal;
    this.busy = false;
    this.serial = 0;
    // 与启动阶段的 preloadArtAssets 共享同一张必需图片，不再次请求或降级。
    this.mask = loadImage(maskPath);
  }

  async run({ source, target, targetName, activate, begin, restore }) {
    if (this.busy) return;
    const app = document.getElementById('app');
    let curtain;
    try {
      this.busy = true;
      source.inert = true;
      target.inert = true;
      app.classList.add('scene-transitioning');
      curtain = document.createElement('div');
      this.sprite ??= makeMaskSprite(this.mask);
      const render = prepareCurtain(curtain, target, targetName, this.sprite, 'scene-wipe-mask-' + ++this.serial);
      app.appendChild(curtain);
      await runPhase(render, 'cover');
      activate();
      let release;
      if (begin) {
        curtain.dataset.phase = 'hold';
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        try {
          release = begin({ deferLoop: true });
        } catch (error) {
          // 开局事务失败由 Main 停止游戏，只撤销此次交接，不伪装成遮罩失败。
          console.error('[game start]', error);
          restore();
          return;
        }
      }
      curtain.dataset.phase = 'reveal';
      await runPhase(render, 'reveal');
      release?.();
    } catch (error) {
      restore();
      this.onFatal(error);
    } finally {
      this.busy = false;
      curtain?.remove();
      app.classList.remove('scene-transitioning');
      source.inert = !source.classList.contains('active');
      target.inert = !target.classList.contains('active');
    }
  }
}
