/**
 * 音频引擎：BGM 播放 OGG 音频文件；界面音效（确认/取消/选择/暂停）播放
 * assets/sfx/*.flac（纯 Python 由 WAV 转码生成，见 tools/sfx-assets/）；
 * 其余战斗 SFX 仍由 WebAudio 振荡器实时合成。
 */

/**
 * 装饰性音效随机（音高抖动）用真实随机：模块加载时捕获，
 * 不受录像回放 withSeededRng 的全局 Math.random 替换影响。
 */
const SFX_RANDOM = Math.random.bind(Math);

/** 音频文件映射：musicId → OGG 文件路径 */
export const AUDIO_FILE_MAP = {
  s1_mid: 'assets/bgm/押っ開かれた火蓋 ～ Slow Starter.ogg',
  s1_boss: 'assets/bgm/真夏の妖精の夢.ogg',
  s2_mid: 'assets/bgm/押っ開かれた火蓋 ～ Slow Starter.ogg',
  s2_boss: 'assets/bgm/イントゥ・バックドア.ogg',
  s3_mid: 'assets/bgm/プレステ・ジョアンの黄金境.ogg',
  s3_boss: 'assets/bgm/どうせなら命を賭けて謎を解け.ogg',
  // 巡查姬章节 music id 为 'patrol'（见 s_patrol faceDefaults）
  patrol: 'assets/bgm/妖怪裏参道.ogg',
  a4_mid: 'assets/bgm/Dr.レイテンシーの眠れなくなる瞳.ogg',
  a4_boss: 'assets/bgm/摘苹果.ogg',
  a5_mid: 'assets/bgm/進まねばならぬ道.ogg',
  a5_boss: 'assets/bgm/天空のグリニッジ.ogg',
  a6_mid: 'assets/bgm/振り向かない黄泉の道.ogg',
  a6_boss: 'assets/bgm/最後の一人は慣れてるから　〜 Stone Goddess.ogg',
  b4_mid: 'assets/bgm/小鳥達の黒羽焚き.ogg',
  b4_boss: 'assets/bgm/弹舌.ogg',
  b5_mid: 'assets/bgm/記憶の深海に沈む少女.ogg',
  b5_boss: 'assets/bgm/二枚貝の上のハルシネーション.ogg',
  b6_mid: 'assets/bgm/逸脱者達の無礙光 ～ Kingdom of Nothingness..ogg',
  b6_boss: 'assets/bgm/秘匿されたフォーシーズンズ.ogg',
  ex_mid: 'assets/bgm/妖怪裏参道.ogg',
  ex_boss: 'assets/bgm/輝く針の小人族　～ Little Princess.ogg',
};

/**
 * 按需解码缓存上限（当前曲目 + 上一首）。
 * 启动时全库预解码曾常驻约 2 GB PCM；改为 playTrack 按需解码后必须限制缓存增长。
 */
export const AUDIO_CACHE_LIMIT = 2;

/**
 * 预渲染音效样本：语义键 → 原生 FLAC（48 kHz 立体声，K 加权短时 RMS 已归一）。
 * 与实时合成的战斗音效共用 sfxGain；样本已按目标电平生成，故不再加增益节点。
 * 高频触发类（shot/graze/enemy-*）由调用方节流或轮换 A/B，避免叠成噪声。
 */
export const SFX_FILE_MAP = {
  ok: 'assets/sfx/confirm.flac',
  cancel: 'assets/sfx/cancel.flac',
  select: 'assets/sfx/select.flac',
  pause: 'assets/sfx/pause.flac',
  graze: 'assets/sfx/graze.flac',
  'shot-a': 'assets/sfx/shot-a.flac',
  'shot-b': 'assets/sfx/shot-b.flac',
  'enemy-a': 'assets/sfx/enemy-a.flac',
  'enemy-b': 'assets/sfx/enemy-b.flac',
  'enemy-c': 'assets/sfx/enemy-c.flac',
};

/** 敌机开火提示的最小间隔（ms）：一轮弹幕只响一次，避免环弹/散弹叠成噪声 */
const ENEMY_CUE_MIN_MS = 110;

/**
 * 循环内播放位置纯函数：now 相对 startT 的偏移按 dur 取模回绕 ∈ [0, dur)。
 * 数据异常（非有限值 / dur≤0）返回 null。musicPosition 与 seekMusic 共用。
 * @param {number} now
 * @param {number} startT
 * @param {number} dur
 * @returns {number|null}
 */
export function wrapMusicPos(now, startT, dur) {
  if (!Number.isFinite(now) || !Number.isFinite(startT) || !Number.isFinite(dur) || !(dur > 0)) return null;
  const pos = (now - startT) % dur;
  if (!Number.isFinite(pos)) return null;
  return pos < 0 ? pos + dur : pos;
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.comp = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.enabled = true;
    this.musicVolume = 1;
    this._musicBaseGain = 0.48;
    this.currentId = null;

    this._audioSourceNode = null;
    this._audioBufferCache = new Map();
    this._audioBufferLoading = new Map();
    /** 播放请求代际：并发 playTrack 时只有最新请求允许启动 source */
    this._playReq = 0;
    /** 因 context suspended / 解码失败而未开播的曲目，首个用户手势后重试 */
    this._pendingTrackId = null;
    /** 当前曲目开始播放的 ctx 时间（musicPosition/seekMusic 用） */
    this._musicStartT = 0;
    /** 当前曲目 AudioBuffer 与其时长（seekMusic 用；stopMusic 时清空 buffer） */
    this._musicBuf = null;
    this._musicBufDur = 0;

    /** 预渲染音效样本缓存与在途解码 */
    this._sfxBuffers = new Map();
    this._sfxLoading = new Map();
    this._sfxWarned = false;
    /** 自机发弹 A/B 轮换（避免连射时单一样本疲劳） */
    this._shotFlip = false;
    /** 上次敌机开火提示时间（节流用） */
    this._enemyCueT = -Infinity;
  }

  _musicTargetGain() {
    return Math.max(1e-4, this._musicBaseGain * Math.max(0, Math.min(1, this.musicVolume)));
  }

  setMusicVolume(v) {
    this.musicVolume = Math.max(0, Math.min(1, Number(v) || 0));
    if (!this.ctx || !this.musicGain || !this.currentId) return;
    const t = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(t);
    this.musicGain.gain.setValueAtTime(this._musicTargetGain(), t);
  }

  async ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();

    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -18;
    this.comp.knee.value = 12;
    this.comp.ratio.value = 2.8;
    this.comp.attack.value = 0.006;
    this.comp.release.value = 0.2;

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.comp.connect(this.master);
    this.master.connect(this.ctx.destination);

    this._wireMusicBus();

    this.sfxGain = this.ctx.createGain();
    // 旧版 0.4：实测/试玩反馈整体偏小。0.9 ≈ 2.25×（+7 dB）；
    // 压缩器（阈值 -18 dB、2.8:1）与 master 0.55 兜住峰值，不再额外加限幅。
    this.sfxGain.gain.value = 0.9;
    this.sfxGain.connect(this.comp);

    // 启动期就预解码 4 个界面音效（decodeAudioData 在 suspended 状态下也可用），
    // 避免首次菜单操作落在解码完成之前。
    void this._preloadSfx();
  }

  /**
   * ensure() 的安全包装：AudioContext 创建/恢复失败时只告警一次并返回 false。
   * playTrack/sfx 等公共异步 API 在调用点都是 fire-and-forget，直接 await ensure() 会产生 unhandled rejection。
   * @returns {Promise<boolean>}
   */
  async _ensureSafe() {
    try {
      await this.ensure();
      return true;
    } catch (err) {
      if (!this._ensureWarned) {
        this._ensureWarned = true;
        console.warn('[audio] AudioContext unavailable; running silent:', err);
      }
      return false;
    }
  }

  _wireMusicBus() {
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this._musicTargetGain();
    this.musicGain.connect(this.comp);

    const delay = this.ctx.createDelay(1);
    delay.delayTime.value = 0.22;
    const fb = this.ctx.createGain();
    fb.gain.value = 0.2;
    const dsend = this.ctx.createGain();
    dsend.gain.value = 0.15;
    const dlp = this.ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 3200;
    this.musicGain.connect(dsend);
    dsend.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(dlp);
    dlp.connect(this.comp);
  }

  /**
   * 只保留最近解码的曲目缓存（上限 AUDIO_CACHE_LIMIT），淘汰最旧的非当前曲目。
   * 正在播放的 buffer 由 source / _musicBuf 持有，删缓存条目不会断音。
   * @param {string} keepPath
   */
  _pruneAudioBufferCache(keepPath) {
    for (const path of this._audioBufferCache.keys()) {
      if (this._audioBufferCache.size <= AUDIO_CACHE_LIMIT) break;
      if (path !== keepPath) this._audioBufferCache.delete(path);
    }
  }

  async loadAudioBuffer(musicId) {
    const path = AUDIO_FILE_MAP[musicId];
    if (!path) return null;
    if (this._audioBufferCache.has(path)) return this._audioBufferCache.get(path);
    if (this._audioBufferLoading.has(path)) return this._audioBufferLoading.get(path);

    const p = (async () => {
      if (!(await this._ensureSafe())) return null;
      // 路径含日文/全角符号时用分段 encode，避免部分环境 fetch 失败
      const url = path.split('/').map((seg) => encodeURIComponent(seg)).join('/');
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Audio file load fail: ${path}`);
      const arrayBuf = await res.arrayBuffer();
      const audioBuf = await this.ctx.decodeAudioData(arrayBuf.slice(0));
      this._audioBufferCache.set(path, audioBuf);
      return audioBuf;
    })();
    this._audioBufferLoading.set(path, p);
    try {
      return await p;
    } finally {
      this._audioBufferLoading.delete(path);
    }
  }

  /**
   * 用户手势后调用：resume AudioContext，并重试上次未能开播的曲目。
   * BGM 改为按需解码后只可能欠一首（当前请求），不再扫描整个曲库。
   */
  async unlock() {
    if (!(await this._ensureSafe())) return;
    const pending = this._pendingTrackId;
    if (!pending) return;
    this._pendingTrackId = null;
    await this.playTrack(pending);
  }

  stopMusic(fade = 0.4) {
    this._playReq += 1;
    this._pendingTrackId = null;
    this._stopCurrentMusic(fade);
  }

  _stopCurrentMusic(fade) {
    if (!this.ctx) return;

    const src = this._audioSourceNode;
    if (src) {
      const t = this.ctx.currentTime;
      if (fade > 0) {
        // 先让 music bus 淡出，淡出结束再停源/释放节点（否则 fade 参数没有听感）
        this.musicGain.gain.cancelScheduledValues(t);
        this.musicGain.gain.setValueAtTime(Math.max(1e-4, this.musicGain.gain.value), t);
        this.musicGain.gain.linearRampToValueAtTime(1e-4, t + fade);
        try { src.stop(t + fade); } catch (_) { /* source 已停止 */ }
        src.onended = () => src.disconnect();
      } else {
        try { src.stop(); } catch (_) { /* source 已停止 */ }
        src.disconnect();
      }
      this._audioSourceNode = null;
    }
    this.currentId = null;
    this._musicBuf = null;
  }

  async playTrack(id) {
    if (!this.enabled) return;
    const musicId = id || 's1_mid';
    if (!AUDIO_FILE_MAP[musicId]) return;
    const req = ++this._playReq;
    if (!(await this._ensureSafe()) || req !== this._playReq) return;
    if (this.currentId === musicId) {
      this._pendingTrackId = null;
      return;
    }

    // 换曲只淡出旧 source；公开 stopMusic 则同时撤销所有未完成的播放意图。
    this._stopCurrentMusic(0.25);

    let audioBuf;
    try {
      audioBuf = await this.loadAudioBuffer(musicId);
    } catch (e) {
      console.warn(`[audio] failed to load '${musicId}'`, e);
      if (req === this._playReq) this._pendingTrackId = musicId;
      return;
    }
    if (!audioBuf) {
      if (req === this._playReq) this._pendingTrackId = musicId;
      return;
    }
    if (req !== this._playReq) return;
    this._pendingTrackId = null;

    this.currentId = musicId;
    this._musicBuf = audioBuf;
    this._musicBufDur = audioBuf.duration;
    this._pruneAudioBufferCache(AUDIO_FILE_MAP[musicId]);

    const now = this.ctx.currentTime;
    this._musicStartT = now;
    try { this.musicGain.disconnect(); } catch (_) {}
    this._wireMusicBus();
    this.musicGain.gain.setValueAtTime(1e-4, now);
    this.musicGain.gain.linearRampToValueAtTime(this._musicTargetGain(), now + 0.6);

    const src = this.ctx.createBufferSource();
    src.buffer = audioBuf;
    src.loop = true;
    src.connect(this.musicGain);
    src.start(now);
    this._audioSourceNode = src;
  }

  /**
   * 当前曲目在循环内的播放位置（秒）；无曲目 / 无 context / 数据异常返回 null。
   * Nomiss 模式章首记录进章位置，被弹重开当前章时回带用。
   */
  musicPosition() {
    if (!this.ctx || !this._audioSourceNode || !this._musicBufDur) return null;
    return wrapMusicPos(this.ctx.currentTime, this._musicStartT, this._musicBufDur);
  }

  /**
   * 无缝把当前曲目回带到 offset（秒）继续播放（loop 取模）。
   * 曲目不变（currentId 不变），仅重接 source；增益按 playTrack 同款 0.6s ramp。
   * 非 Nomiss 场景也可用于任意 BGM 回带。
   */
  seekMusic(offset) {
    if (!this.enabled || !this.ctx) return;
    if (!this._audioSourceNode || !this._musicBuf || !(this._musicBufDur > 0)) return;
    const o = Number(offset);
    if (!Number.isFinite(o)) return;
    // 取模保证 offset ∈ [0, dur)，满足 src.start(when, offset) 的取值要求
    const clamped = ((o % this._musicBufDur) + this._musicBufDur) % this._musicBufDur;

    // 停掉当前 source（不淡出增益；短淡入由下方 ramp 负责）
    try { this._audioSourceNode.stop(); } catch (_) {}
    this._audioSourceNode.disconnect();
    this._audioSourceNode = null;

    // 重接 music bus（playTrack 同款）
    const now = this.ctx.currentTime;
    try { this.musicGain.disconnect(); } catch (_) {}
    this._wireMusicBus();
    this.musicGain.gain.setValueAtTime(1e-4, now);
    this.musicGain.gain.linearRampToValueAtTime(this._musicTargetGain(), now + 0.6);

    const src = this.ctx.createBufferSource();
    src.buffer = this._musicBuf;
    src.loop = true;
    src.connect(this.musicGain);
    src.start(this.ctx.currentTime, clamped);
    this._audioSourceNode = src;
    this._musicStartT = this.ctx.currentTime - clamped;
  }

  /**
   * 读取并解码一个界面音效样本（原生 FLAC）。
   * 失败只告警一次并保持静音：音频不可用不应阻塞菜单输入。
   */
  _loadSfxBuffer(type) {
    const path = SFX_FILE_MAP[type];
    if (!path || typeof this.ctx?.decodeAudioData !== 'function') return Promise.resolve(null);
    if (this._sfxBuffers.has(type)) return Promise.resolve(this._sfxBuffers.get(type));
    if (this._sfxLoading.has(type)) return this._sfxLoading.get(type);
    const pending = (async () => {
      const res = await fetch(path);
      if (!res.ok) throw new Error(`SFX load fail: ${path}`);
      const buffer = await this.ctx.decodeAudioData(await res.arrayBuffer());
      this._sfxBuffers.set(type, buffer);
      return buffer;
    })().catch((err) => {
      if (!this._sfxWarned) {
        this._sfxWarned = true;
        console.warn('[audio] UI SFX sample unavailable; menu sounds stay silent:', err);
      }
      return null;
    }).finally(() => this._sfxLoading.delete(type));
    this._sfxLoading.set(type, pending);
    return pending;
  }

  _preloadSfx() {
    return Promise.all(Object.keys(SFX_FILE_MAP).map((type) => this._loadSfxBuffer(type)));
  }

  _playSfxSample(buffer) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.sfxGain);
    src.start(this.ctx.currentTime);
  }

  /**
   * 敌机开火提示：按弹种分 A/B/C 三档，110 ms 节流。
   * A=点弹/米弹，B=中弹/符弹，C=大弹/激光。纯装饰音，不影响逻辑/录像。
   */
  enemyShot(bulletType) {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this._enemyCueT < ENEMY_CUE_MIN_MS) return;
    this._enemyCueT = now;
    const category = (bulletType === 'large' || bulletType === 'laser') ? 'c'
      : (bulletType === 'medium' || bulletType === 'talisman') ? 'b' : 'a';
    void this.sfx(`enemy-${category}`);
  }

  async sfx(type) {
    if (!this.enabled) return;
    if (!(await this._ensureSafe())) return;
    if (type === 'shot') {
      type = this._shotFlip ? 'shot-b' : 'shot-a';
      this._shotFlip = !this._shotFlip;
    }
    if (SFX_FILE_MAP[type]) {
      const buffer = this._sfxBuffers.get(type);
      // 启动期解码通常已完成；若首次点击更早到达则补载，本次静音而不阻塞输入
      if (buffer) this._playSfxSample(buffer);
      else void this._loadSfxBuffer(type);
      return;
    }
    const t = this.ctx.currentTime;
    const blip = (f, d, v, typ = 'square') => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = typ;
      o.frequency.value = f;
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(1e-4, t + d);
      o.connect(g);
      g.connect(this.sfxGain);
      o.start(t);
      o.stop(t + d + 0.02);
    };
    const arp = (freqs, typ, step, gain, rampDur, stopGap) => {
      freqs.forEach((f, i) => {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = typ;
        o.frequency.value = f;
        const tt = t + i * step;
        g.gain.setValueAtTime(gain, tt);
        g.gain.exponentialRampToValueAtTime(1e-4, tt + rampDur);
        o.connect(g);
        g.connect(this.sfxGain);
        o.start(tt);
        o.stop(tt + stopGap);
      });
    };
    if (type === 'bomb') {
      blip(120, 0.35, 0.12, 'sawtooth');
      blip(80, 0.4, 0.08, 'sine');
    } else if (type === 'hit') blip(200, 0.08, 0.05);
    else if (type === 'dead') {
      blip(400, 0.25, 0.09, 'sawtooth');
      blip(200, 0.3, 0.08, 'sawtooth');
    } else if (type === 'item') {
      blip(660, 0.09, 0.05, 'sine');
      blip(990, 0.11, 0.045, 'sine');
    } else if (type === 'extend') {
      arp([523, 659, 784, 1046], 'sine', 0.06, 0.06, 0.18, 0.2);
    } else if (type === 'letter') {
      arp([523, 659, 784, 1046], 'triangle', 0.07, 0.05, 0.14, 0.16);
    }
  }
}

export function trackForStage(stageId, isBoss) {
  const map = {
    1: ['s1_mid', 's1_boss'],
    2: ['s2_mid', 's2_boss'],
    3: ['s3_mid', 's3_boss'],
    patrol: ['patrol', 'patrol'],
    A4: ['a4_mid', 'a4_boss'],
    A5: ['a5_mid', 'a5_boss'],
    A6: ['a6_mid', 'a6_boss'],
    B4: ['b4_mid', 'b4_boss'],
    B5: ['b5_mid', 'b5_boss'],
    B6: ['b6_mid', 'b6_boss'],
    EX: ['ex_mid', 'ex_boss'],
  };
  const pair = map[stageId] || map[1];
  return isBoss ? pair[1] : pair[0];
}
