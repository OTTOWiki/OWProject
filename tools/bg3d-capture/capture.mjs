import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { getAllBgModes } from '../../js/bgModes.js';

const [out = '.local-evidence/bg3d', ...selection] = process.argv.slice(2);
const modes = getAllBgModes();
if (selection.some((mode) => !modes.includes(mode))) throw new Error(`未知 mode: ${selection}`);
const base = new URL(process.env.BG_URL || 'http://127.0.0.1:8080/');
const report = [];
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  if (process.env.BG_THREE_DIR) {
    await page.route('https://cdn.jsdelivr.net/npm/three@0.185.0/build/three.*.js', (route) => route.fulfill({
      path: resolve(process.env.BG_THREE_DIR, basename(route.request().url())),
      headers: { 'Access-Control-Allow-Origin': '*' },
    }));
  }
  // 独立文档，不启动游戏帧循环；图片与模块相对游戏根目录解析。
  await page.route(base.href, (route) => route.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' }));
  await page.goto(base.href);
  await page.evaluate(async () => {
    const modules = new URL('js/', globalThis.document.baseURI);
    const { loadThreeModule } = await import(new URL('bg3d/threeLoader.js', modules));
    const { preloadPlayfieldBg } = await import(new URL('playfieldBg.js', modules));
    const { PlayfieldStage3D } = await import(new URL('bg3d/stage3d.js', modules));
    await loadThreeModule();
    await preloadPlayfieldBg();
    globalThis.stage = new PlayfieldStage3D(globalThis.document.querySelector('canvas'));
    globalThis.stage.renderer.info.autoReset = false;
  });
  for (const mode of selection.length ? selection : modes) {
    for (const u of [0, 0.5, 1]) {
      const { png, ...metrics } = await page.evaluate(({ mode, u }) => {
        const s = globalThis.stage;
        if (!u) {
          s.setMode(mode, { transition: false, rebuild: true });
        }
        const target = u * s._motion.dur;
        while (target - s._motion.t > 1e-8) s.update(Math.min(1 / 60, target - s._motion.t));
        const { info } = s.renderer;
        info.reset();
        s._lastRender = -Infinity;
        s.draw();
        const { width: w, height: h } = s.canvas;
        if (!info.render.calls || w !== 450 || h !== 600) throw new Error(`舞台未正常出画: ${mode}`);
        const copy = new globalThis.OffscreenCanvas(w, h).getContext('2d');
        copy.drawImage(s.canvas, 0, 0);
        const { data } = copy.getImageData(0, 0, w, h);
        let center = 0, edges = 0, saturated = 0;
        const histogram = Array(256).fill(0);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const v = Math.max(data[i], data[i + 1], data[i + 2]);
            const min = Math.min(data[i], data[i + 1], data[i + 2]);
            histogram[v]++;
            if (v && (v - min) / v >= 0.7) saturated++;
            if (x >= 90 && x < 360 && y >= 120 && y < 480) center += v;
            if (y < 60 || y >= 540) edges += v;
          }
        }
        return {
          png: s.canvas.toDataURL(), calls: info.render.calls, triangles: info.render.triangles,
          centerV: center / (270 * 360 * 255), edgeV: edges / (w * 120 * 255),
          saturated: saturated / (w * h), histogram,
        };
      }, { mode, u });
      if (errors.length) throw new Error(errors.join('\n'));
      const file = `${mode}-${u}.png`;
      await writeFile(join(out, file), Buffer.from(png.split(',')[1], 'base64'));
      report.push({ mode, u, file, ...metrics });
      console.log(file, metrics.calls, metrics.triangles, metrics.centerV.toFixed(4), metrics.saturated.toFixed(4));
    }
  }
  // 单独验证合成链，不让场景自身的明暗分布掩盖屏幕空间遮罩。
  const spread = await page.evaluate(() => {
    const s = globalThis.stage;
    s.root.visible = false;
    s.scene.background = new s.THREE.Color(0x808080);
    const { uniforms } = s._compositeMat;
    uniforms.uGrain.value = 0;
    uniforms.uVignette.value = 0;
    s._renderPostTo(null);
    const gl = s.renderer.getContext();
    const { width, height } = s.canvas;
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let low = 255, high = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const v = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
    s.dispose();
    if (low === 0 || high === 255 || high - low > 1) throw new Error(`灰场明度异常: ${low}–${high}`);
    return high - low;
  });
  if (errors.length) throw new Error(errors.join('\n'));
  console.log(`灰场 V 极差: ${spread}/255`);
  await writeFile(join(out, 'metrics.json'), JSON.stringify(report, null, 2) + '\n');
} finally {
  await browser.close();
}
