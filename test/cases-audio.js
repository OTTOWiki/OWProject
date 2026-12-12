/**
 * 音频：BGM 按需解码（启动不再全库预解码）后的缓存上限、并发播放与重试语义。
 */
import { AudioEngine, AUDIO_CACHE_LIMIT, SFX_FILE_MAP } from '../js/audio.js';
import { test, assert, assertEqual } from './assert.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function makeGain() {
  return {
    gain: {
      value: 0,
      cancelScheduledValues() {},
      setValueAtTime() {},
      linearRampToValueAtTime() {},
    },
    connect() {},
    disconnect() {},
  };
}

/** 只实现 playTrack/stopMusic/_wireMusicBus 用到的 WebAudio 表面。 */
function makeEngine() {
  const started = [];
  const engine = new AudioEngine();
  engine.ensure = async () => {
    engine.ctx = {
      currentTime: 0,
      state: 'running',
      destination: {},
      createGain: makeGain,
      createDelay: () => ({ delayTime: { value: 0 }, connect() {}, disconnect() {} }),
      createBiquadFilter: () => ({ type: '', frequency: { value: 0 }, connect() {}, disconnect() {} }),
      createBufferSource: () => {
        const src = {
          buffer: null,
          loop: false,
          connect() {},
          disconnect() {},
          stop() {},
          start() { started.push(src); },
        };
        return src;
      },
    };
  };
  return { engine, started };
}

const buffer = (duration) => ({ duration });

test('playTrack：加载期间换曲时只有最后一次请求启动 source', async () => {
  const { engine, started } = makeEngine();
  const loads = new Map();
  const calls = [];
  engine.loadAudioBuffer = (id) => {
    calls.push(id);
    const d = deferred();
    loads.set(id, d);
    return d.promise;
  };

  const first = engine.playTrack('s1_mid');
  for (let i = 0; i < 8 && calls.length < 1; i++) await Promise.resolve();
  assertEqual(calls[0], 's1_mid', '首曲应在换曲前已进入加载');
  const second = engine.playTrack('s1_boss');
  for (let i = 0; i < 8 && calls.length < 2; i++) await Promise.resolve();
  assertEqual(calls.join(','), 's1_mid,s1_boss');

  loads.get('s1_boss').resolve(buffer(120));
  await second;
  loads.get('s1_mid').resolve(buffer(100));
  await first;

  assertEqual(started.length, 1, '只应启动最新请求的循环源');
  assertEqual(started[0].buffer.duration, 120, '启动的应是后请求的曲目');
  assertEqual(engine.currentId, 's1_boss');
});

test('stopMusic 撤销尚在准备音频环境的播放请求', async () => {
  const { engine, started } = makeEngine();
  const ready = deferred();
  engine._ensureSafe = () => ready.promise;
  const pending = engine.playTrack('s1_mid');
  engine.stopMusic(0);
  ready.resolve(true);
  await pending;
  assertEqual(started.length, 0);
  assertEqual(engine._pendingTrackId, null);
  assertEqual(engine.currentId, null);
});

test('stopMusic 撤销加载中曲目，迟到成功与失败均不重播', async () => {
  for (const shouldFail of [false, true]) {
    const { engine, started } = makeEngine();
    const loading = deferred();
    let loadingStarted = false;
    engine.loadAudioBuffer = () => { loadingStarted = true; return loading.promise; };
    const pending = engine.playTrack('s1_mid');
    for (let i = 0; i < 8 && !loadingStarted; i++) await Promise.resolve();
    assert(loadingStarted, '停止前应已发起音频加载');
    engine.stopMusic(0);
    const warn = console.warn;
    console.warn = () => {};
    try {
      if (shouldFail) loading.reject(new Error('offline'));
      else loading.resolve(buffer(120));
      await pending;
    } finally {
      console.warn = warn;
    }
    assertEqual(started.length, 0);
    assertEqual(engine._pendingTrackId, null);
    assertEqual(engine.currentId, null);
  }
});

test('_pruneAudioBufferCache：解码缓存只保留当前与上一首', () => {
  const engine = new AudioEngine();
  for (const path of ['a.ogg', 'b.ogg', 'c.ogg']) engine._audioBufferCache.set(path, buffer(1));
  engine._pruneAudioBufferCache('c.ogg');
  assertEqual(engine._audioBufferCache.size, AUDIO_CACHE_LIMIT);
  assert(engine._audioBufferCache.has('c.ogg'), '当前曲目必须保留');
  assert(!engine._audioBufferCache.has('a.ogg'), '最旧的非当前曲目被淘汰');
});

test('playTrack：加载失败会记下待重试曲目，首次手势后 unlock 重试', async () => {
  const { engine } = makeEngine();
  engine.loadAudioBuffer = async () => { throw new Error('offline'); };
  const warn = console.warn;
  console.warn = () => {};
  try {
    await engine.playTrack('s1_boss');
  } finally {
    console.warn = warn;
  }
  assertEqual(engine._pendingTrackId, 's1_boss');

  let retried = null;
  engine.playTrack = async (id) => { retried = id; };
  await engine.unlock();
  assertEqual(retried, 's1_boss');
  assertEqual(engine._pendingTrackId, null);
});

test('SFX：界面与战斗音效都使用 assets/sfx/*.flac 样本', () => {
  assertEqual(
    Object.keys(SFX_FILE_MAP).sort().join(','),
    'cancel,enemy-a,enemy-b,enemy-c,graze,ok,pause,select,shot-a,shot-b',
  );
  for (const [type, path] of Object.entries(SFX_FILE_MAP)) {
    assert(path.startsWith('assets/sfx/'), type + ' 路径应在 assets/sfx/');
    assert(path.endsWith('.flac'), type + ' 应为原生 FLAC');
  }
});

test('SFX：自机发弹 A/B 轮换，敌机火控按弹种分档且 110ms 节流', async () => {
  const engine = new AudioEngine();
  engine.enabled = true;
  engine._ensureSafe = async () => true;
  const played = [];
  engine.ctx = {
    currentTime: 0,
    createBufferSource: () => {
      const src = {
        buffer: null,
        connect() {},
        start() { played.push(src.buffer); },
      };
      return src;
    },
    createOscillator: () => { throw new Error('sampled sfx must not synthesize'); },
  };
  engine.sfxGain = { connect() {} };
  const shotA = { tag: 'a' };
  const shotB = { tag: 'b' };
  engine._sfxBuffers.set('shot-a', shotA);
  engine._sfxBuffers.set('shot-b', shotB);
  await engine.sfx('shot');
  await engine.sfx('shot');
  await engine.sfx('shot');
  assertEqual(played.map((b) => b.tag).join(''), 'aba', 'A/B 交替播放');

  const calls = [];
  engine.sfx = async (type) => { calls.push(type); };
  engine._enemyCueT = -Infinity;
  engine.enemyShot('dot');
  engine.enemyShot('large');           // 110 ms 内被节流
  assertEqual(calls.join(','), 'enemy-a', '只响一次');
  engine._enemyCueT -= 200;
  engine.enemyShot('talisman');
  engine._enemyCueT -= 200;
  engine.enemyShot('laser');
  assertEqual(calls.join(','), 'enemy-a,enemy-b,enemy-c', 'A/B/C 按弹种分档');
});

test('SFX：样本就绪时直接播放 buffer，不再走振荡器合成', async () => {
  const engine = new AudioEngine();
  engine.enabled = true;
  engine._ensureSafe = async () => true;
  const started = [];
  engine.ctx = {
    currentTime: 1.25,
    createBufferSource: () => {
      const src = {
        buffer: null,
        connect() {},
        start(when) { started.push({ when, buffer: src.buffer }); },
      };
      return src;
    },
    createOscillator: () => { throw new Error('sampled sfx must not synthesize'); },
  };
  engine.sfxGain = { connect() {} };
  const buffer = { duration: 0.36 };
  engine._sfxBuffers.set('ok', buffer);
  await engine.sfx('ok');
  assertEqual(started.length, 1);
  assertEqual(started[0].when, 1.25, '样本在当前 ctx 时间立即播放');
  assertEqual(started[0].buffer, buffer);
});

test('SFX：无 decodeAudioData 上下文时安全返回 null', async () => {
  const engine = new AudioEngine();
  engine.ctx = {};
  assertEqual(await engine._loadSfxBuffer('ok'), null);
});
