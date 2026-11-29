#!/usr/bin/env python3
# =============================================================================
# OWProject — 界面音效一期：确认 / 取消 / 选择 / 暂停
#
# 产物（assets/sfx/*.flac，48 kHz 单声道 16-bit，原生 FLAC 容器）：
#   confirm.flac  确认（菜单 ok / 进入）
#   cancel.flac   取消（返回 / Esc）
#   select.flac   选择（焦点移动，可连续触发）
#   pause.flac    游戏暂停（Esc / 触屏暂停键）
#
# 实现：纯 Python 标准库，无第三方依赖。
#   1) 加法/减法合成 + 滤波噪声，按心理声学参数设计（见 README.md 的引文）；
#   2) 用 wave 模块把 PCM 写成内存 WAV（16-bit PCM）；
#   3) 内置极简 FLAC 编码器（STREAMINFO + 固定预测 + Rice 编码），
#      把 WAV 字节流读回后逐样本编码为 FLAC，字节级写出；
#   4) 自检：解码回 FLAC → 逐样本比对 + MD5/CRC 校验 + 响度/峰值/时长上限。
#
# 运行：python3 tools/sfx-assets/build-sfx.py
#       python3 tools/sfx-assets/build-sfx.py --only select,pause
# =============================================================================
from __future__ import annotations

import argparse
import hashlib
import io
import math
import os
import random
import struct
import sys
import wave

SR = 48000
BITS = 16
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT_DIR = os.path.join(ROOT, 'assets', 'sfx')
BLOCK_SIZE = 4096

# 相对响度锚点：K 加权短时 RMS（BS.1770 权重）而非 400 ms 门限的 integrated LUFS。
# 40–800 ms 一次性音效的 integrated 值不稳定，故以短时 RMS 做相对电平校准。
# 校准依据：BGM 实测约 -14.1 LUFS，经 musicGain×master（-11.6 dB）后在总线约 -25.7；
# 界面音效置于其下 9–15 dB（确认/取消约 -21.5/-22.5，选择约 -28.5，暂停约 -23.0）。
TARGET_LUFS = {
    'confirm': -21.5,
    'cancel': -22.5,
    'select': -28.5,
    'pause': -23.0,
}
PEAK_CEILING_DBFS = -1.5

# 谐波模板：ratio（相对基频）, amp, 非谐性（bell 越高中分音越"金属"）
BELL = [
    (1.0, 1.00, 0.0), (2.0, 0.44, 0.0005), (3.0, 0.25, 0.0010),
    (4.0, 0.13, 0.0018), (5.0, 0.08, 0.0026), (6.0, 0.05, 0.0035),
    (8.0, 0.03, 0.0055),
]
DARK = [
    (1.0, 1.00, 0.0), (2.0, 0.30, 0.0008), (3.0, 0.11, 0.0018),
    (4.0, 0.045, 0.0030), (5.0, 0.02, 0.0042),
]
# 暂停音钢片琴/音乐盒：只用整数谐波列（1–7 次），去掉 2.76×/5.4× 等金属非谐分音；
# 高次谐波给清晰度，基频保厚度，整体不"金属"
PAUSE_CELESTA = [
    (1.0, 0.55, 0.0), (2.0, 0.55, 0.0), (3.0, 0.40, 0.0),
    (4.0, 0.25, 0.0), (5.0, 0.14, 0.0), (6.0, 0.08, 0.0),
    (7.0, 0.04, 0.0),
]


# ---------------------------------------------------------------------------
# 基础 DSP
# ---------------------------------------------------------------------------
def _n(seconds):
    return max(1, int(round(seconds * SR)))


def _attack_ramp(count):
    """升余弦起音，避免方波边沿的宽带咔哒（频谱溅射）。"""
    if count <= 1:
        return [1.0]
    return [0.5 - 0.5 * math.cos(math.pi * i / (count - 1)) for i in range(count)]


def _mix(dst, src, offset=0, gain=1.0):
    start = max(0, int(round(offset * SR)))
    count = min(len(src), len(dst) - start)
    for i in range(count):
        dst[start + i] += src[i] * gain


def _exp_env(duration, attack, tau):
    """指数衰减包络；tau 为该分音的 1/e 时间。"""
    n = _n(duration)
    ramp = _attack_ramp(_n(attack))
    out = [0.0] * n
    for i in range(n):
        e = math.exp(-i / (tau * SR))
        out[i] = e * (ramp[i] if i < len(ramp) else 1.0)
    return out


def _tone(freq, duration, partials, tau, attack=0.004, bright_decay=0.35, glide=0.0, rng=None):
    """加法合成一个音符。bright_decay>0 表示高分音衰减更快（亮度随时间下降）。
    rng 传入时各分音随机初相（避免所有分音同相起振的"电子感"）。"""
    n = _n(duration)
    out = [0.0] * n
    ramp = _attack_ramp(_n(attack))
    two_pi = 2.0 * math.pi
    for ratio, amp, stretch in partials:
        f0 = freq * ratio * (1.0 + stretch)
        tau_p = tau / (1.0 + bright_decay * max(0.0, ratio - 1.0))
        phase = rng.uniform(0.0, two_pi) if rng else 0.0
        for i in range(n):
            e = math.exp(-i / (tau_p * SR)) * (ramp[i] if i < len(ramp) else 1.0)
            out[i] += amp * e * math.sin(phase)
            phase += two_pi * f0 * (1.0 + glide * i / n) / SR
            if phase > two_pi:
                phase -= two_pi
    return out


def _noise(duration, seed):
    rng = random.Random(seed)
    return [rng.uniform(-1.0, 1.0) for _ in range(_n(duration))]


def _breath(duration, highpass_hz, lp_start, lp_sweep, tau, seed):
    """一阶高通 + 时变一阶低通噪声：气流/纸面质感，亮度随时间下降。"""
    n = _n(duration)
    src = _noise(duration, seed)
    hp_a = 1.0 - math.exp(-2.0 * math.pi * highpass_hz / SR)
    hp = 0.0
    lp = 0.0
    out = [0.0] * n
    for i in range(n):
        x = src[i]
        hp += hp_a * (x - hp)
        high = x - hp
        fc = lp_start + (lp_sweep - lp_start) * (i / n)
        a = 1.0 - math.exp(-2.0 * math.pi * max(120.0, fc) / SR)
        lp += a * (high - lp)
        out[i] = lp * math.exp(-i / (tau * SR))
    return out


def _dc_block(samples, cutoff=30.0):
    a = 1.0 - math.exp(-2.0 * math.pi * cutoff / SR)
    lp = 0.0
    out = [0.0] * len(samples)
    for i, x in enumerate(samples):
        lp += a * (x - lp)
        out[i] = x - lp
    return out


def _fade_edges(samples, fade_in=0.002, fade_out=0.004):
    n = len(samples)
    fi = min(n // 2, _n(fade_in))
    fo = min(n // 2, _n(fade_out))
    for i in range(fi):
        samples[i] *= 0.5 - 0.5 * math.cos(math.pi * i / fi)
    for i in range(fo):
        samples[n - 1 - i] *= 0.5 - 0.5 * math.cos(math.pi * i / fo)
    return samples


# ---------------------------------------------------------------------------
# ITU-R BS.1770 K 加权响度（48 kHz 系数；短音不启用 400 ms 门限）
# ---------------------------------------------------------------------------
def _biquad(samples, b0, b1, b2, a1, a2):
    x1 = x2 = y1 = y2 = 0.0
    out = [0.0] * len(samples)
    for i, x in enumerate(samples):
        y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1 = x1, x
        y2, y1 = y1, y
        out[i] = y
    return out


def _k_weight(samples):
    # BS.1770-4 48 kHz：阶段 1 高架，阶段 2 高通
    y = _biquad(samples,
                1.53512485958697, -2.69169618940638, 1.19839281085285,
                -1.69065929318241, 0.73248077421585)
    return _biquad(y, 1.0, -2.0, 1.0, -1.99004745483398, 0.99007225036621)


def _lufs(samples):
    """K 加权短时 RMS 电平（dB）。短于 400 ms 不套用 BS.1770 integrated 门限。"""
    y = _k_weight(samples)
    ms = sum(v * v for v in y) / max(1, len(y))
    return -0.691 + 10.0 * math.log10(max(ms, 1e-20))


def _normalize(samples, target_lufs):
    gain = 10.0 ** ((target_lufs - _lufs(samples)) / 20.0)
    peak = max(abs(v) for v in samples) or 1.0
    gain = min(gain, (10.0 ** (PEAK_CEILING_DBFS / 20.0)) / peak)
    out = [v * gain for v in samples]
    return _fade_edges(out)


# ---------------------------------------------------------------------------
# 四个音效
# ---------------------------------------------------------------------------
def synth_confirm():
    """上行大三度+五度琶音（C5→G5→C6），高音分音衰减更快 → 亮度回落 = 完成感。"""
    total = _n(0.36)
    out = [0.0] * total
    for freq, offset, gain, tau in (
        (523.251, 0.000, 1.00, 0.115),
        (783.991, 0.055, 0.72, 0.100),
        (1046.502, 0.110, 0.46, 0.085),
    ):
        _mix(out, _tone(freq, 0.30, BELL, tau=tau, attack=0.004,
                        bright_decay=0.55, glide=0.012), offset, gain)
    # 触感瞬态：极短高通噪声，给指尖/手柄一个清晰起音
    click = _breath(0.014, 4800.0, 7000.0, 6000.0, 0.004, seed=11)
    _mix(out, click, 0.0, 0.10)
    return _normalize(_dc_block(out), TARGET_LUFS['confirm'])


def synth_cancel():
    """下行纯四度 G4→D4，软木槌暗谐波列：只有音高下落与暗音色表达否定/收敛，
    不含气流噪声层（滤噪下扫容易被听成"排气"），仅在音头加 2.5 ms 轻击触感。"""
    total = _n(0.34)
    out = [0.0] * total
    _mix(out, _tone(391.995, 0.20, DARK, tau=0.075, attack=0.004,
                    bright_decay=0.35, glide=-0.012), 0.000, 0.80)
    _mix(out, _tone(293.665, 0.27, DARK, tau=0.095, attack=0.005,
                    bright_decay=0.35, glide=-0.018), 0.070, 0.95)
    # 极短高频轻击（2.5 ms，1.8–3.2 kHz）：给触感，不带气流/扫频
    _mix(out, _breath(0.0025, 1800.0, 3200.0, 3000.0, 0.0012, seed=23), 0.0, 0.12)
    return _normalize(_dc_block(out), TARGET_LUFS['cancel'])


def synth_select():
    """60 ms 窄带高频音：3 kHz（ISO 226 最敏感区）+ 12% 的 6 kHz 八度，
    高斯包络（σ=11 ms）两端平滑，连续移动不产生咔哒也不易疲劳。"""
    total = _n(0.060)
    out = [0.0] * total
    ramp = _attack_ramp(_n(0.002))
    center_t = 0.015
    sigma = 0.011
    for freq, amp in ((3000.0, 1.00), (6000.0, 0.12)):
        phase = 0.0
        for i in range(total):
            t = i / SR
            e = math.exp(-0.5 * ((t - center_t) / sigma) ** 2)
            if i < len(ramp):
                e *= ramp[i]
            out[i] += amp * e * math.sin(phase)
            phase += 2.0 * math.pi * freq / SR
    return _normalize(_dc_block(out), TARGET_LUFS['select'])


def synth_pause():
    """暂停：网络梗「114514」主题动机 1 1 4 5 1 4（do do fa sol do' fa），
    钢片琴/音乐盒音色：整数谐波列（1–7 次），去掉 2.76×/5.4× 等金属非谐分音；
    2–3.5 ms 软起音、极软带通音头、音高微上滑。末音 fa（下属音）不解决
    = 悬置感。整体 0.50 s 内。"""
    total = _n(0.50)
    out = [0.0] * total
    # 人性化：固定种子的微时序/力度/音高抖动 + 分音轻微失谐拍频，
    # 避免"节拍器 + 完美正弦"的机械感（不消费玩法随机流）。
    rng = random.Random(0x114514)
    # 句法 rubato：音距逐渐放宽（61/67/73/82/84 ms），像一句收束的乐句
    phrase = (
        (261.63, 0.000, 0.15, 0.62, 0.063),   # do（钢片琴，保留厚度）
        (261.63, 0.061, 0.15, 0.55, 0.060),   # do
        (349.23, 0.128, 0.15, 0.82, 0.067),   # fa
        (392.00, 0.201, 0.15, 0.72, 0.063),   # sol
        (523.25, 0.283, 0.14, 0.58, 0.057),   # do'
        (349.23, 0.367, 0.133, 0.95, 0.075),  # fa（未解决）
    )
    for index, (freq, offset, length, gain, tau) in enumerate(phrase):
        offset = max(0.0, offset + rng.uniform(-0.004, 0.004))
        freq = freq * (1.0 + rng.uniform(-0.0012, 0.0012))
        gain = gain * rng.uniform(0.94, 1.06)
        tau = tau * rng.uniform(0.92, 1.08)
        # 分音轻微失谐成对合成：慢拍频让音色有活气，但幅度克制（不做金属颤动）
        detune = rng.uniform(0.0010, 0.0018)
        partials = []
        for ratio, amp, stretch in PAUSE_CELESTA:
            amp = amp * rng.uniform(0.92, 1.08)
            partials.append((ratio * (1.0 + detune), amp * 0.56, stretch))
            partials.append((ratio * (1.0 - detune), amp * 0.44, stretch))
        tone = _tone(freq, length, partials, tau=tau, attack=rng.uniform(0.002, 0.0035),
                     bright_decay=0.35, glide=0.006, rng=rng)
        _mix(out, tone, offset, gain)
        # 高八度闪光：少量清亮泛音，辅助清晰度
        sparkle = _tone(freq * 2.0, length, partials, tau=tau * 0.8,
                        attack=0.002, bright_decay=0.45, glide=0.006, rng=rng)
        _mix(out, sparkle, offset, gain * 0.40)
        # 音头"嗒"：更软更低的 3 ms 带通，只留触感（去掉金属"叮"）
        _mix(out, _breath(0.003, 2200.0, 4500.0, 4000.0, 0.0018,
                          seed=61 + index), offset, 0.06 * gain * rng.uniform(0.7, 1.2))
    # 两次早期反射（11/23 ms，低电平）：给一点空间感，弱化干涩的合成味
    dry = list(out)
    for delay_s, reflection_gain in ((0.011, 0.10), (0.023, 0.05)):
        delay = _n(delay_s)
        for i in range(total - delay):
            out[i + delay] += dry[i] * reflection_gain
    # 40 ms 尾部收束：末音在 0.50 s 内平滑归零
    return _normalize(_dc_block(_fade_edges(out, 0.002, 0.040)), TARGET_LUFS['pause'])


BUILDERS = {
    'confirm': synth_confirm,
    'cancel': synth_cancel,
    'select': synth_select,
    'pause': synth_pause,
}

# ---------------------------------------------------------------------------
# WAV（16-bit PCM，内存）——"由 WAV 转换而来"的中间格式
# ---------------------------------------------------------------------------
def quantize(samples):
    """16-bit 量化（峰值裕量 >8 dB，量化噪声在可闻阈下，不做抖动/整形）。"""
    return [max(-32768, min(32767, int(round(v * 32767.0)))) for v in samples]


def to_wav_bytes(samples):
    quantized = quantize(samples)
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(BITS // 8)
        w.setframerate(SR)
        w.writeframes(struct.pack('<%dh' % len(quantized), *quantized))
    return buf.getvalue()


def wav_to_pcm(wav_bytes):
    with wave.open(io.BytesIO(wav_bytes), 'rb') as w:
        if w.getnchannels() != 1 or w.getsampwidth() != 2 or w.getframerate() != SR:
            raise ValueError('unexpected WAV format')
        raw = w.readframes(w.getnframes())
    return list(struct.unpack('<%dh' % (len(raw) // 2), raw))


# ---------------------------------------------------------------------------
# 极简 FLAC 编码器（STREAMINFO + FIXED 子帧 + Rice 编码，单声道 16-bit）
# ---------------------------------------------------------------------------
class BitWriter:
    __slots__ = ('_acc', '_nbits', '_out')

    def __init__(self):
        self._acc = 0
        self._nbits = 0
        self._out = bytearray()

    def write(self, value, bits):
        if bits <= 0:
            return
        if not (0 <= value < (1 << bits)):
            raise ValueError('bit field overflow: %r/%d' % (value, bits))
        self._acc = (self._acc << bits) | value
        self._nbits += bits
        while self._nbits >= 8:
            self._nbits -= 8
            self._out.append((self._acc >> self._nbits) & 0xFF)
        self._acc &= (1 << self._nbits) - 1

    def write_unary(self, quotient):
        while quotient >= 32:
            self.write(0, 32)
            quotient -= 32
        self.write(0, quotient)
        self.write(1, 1)

    def align(self):
        if self._nbits:
            self.write(0, 8 - self._nbits)

    def to_bytes(self):
        self.align()
        return bytes(self._out)


class BitReader:
    __slots__ = ('_data', '_bitpos')

    def __init__(self, data, byte_offset):
        self._data = data
        self._bitpos = byte_offset * 8

    def read(self, bits):
        value = 0
        for _ in range(bits):
            byte = self._data[self._bitpos >> 3]
            value = (value << 1) | ((byte >> (7 - (self._bitpos & 7))) & 1)
            self._bitpos += 1
        return value

    def read_signed(self, bits):
        value = self.read(bits)
        return value - (1 << bits) if value >= (1 << (bits - 1)) else value

    def read_unary(self):
        count = 0
        while self.read(1) == 0:
            count += 1
        return count

    def align(self):
        while self._bitpos & 7:
            if self.read(1) != 0:
                raise ValueError('non-zero frame padding')
        return self._bitpos >> 3


def crc8(data):
    crc = 0
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = ((crc << 1) ^ 0x07) if (crc & 0x80) else (crc << 1)
            crc &= 0xFF
    return crc


def crc16(data):
    crc = 0
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x8005) if (crc & 0x8000) else (crc << 1)
            crc &= 0xFFFF
    return crc


def _utf8_uint(value):
    """FLAC 帧号/样本号的 UTF-8 风格编码（1–6 字节）。"""
    if value < 0:
        raise ValueError('negative coded number')
    if value < 0x80:
        return bytes([value])
    for n in range(2, 7):
        if value < (1 << (5 * n + 1)):
            break
    out = [0] * n
    rem = value
    for k in range(n - 1, 0, -1):
        out[k] = 0x80 | (rem & 0x3F)
        rem >>= 6
    out[0] = ((0xFF << (8 - n)) & 0xFF) | rem
    return bytes(out)


def _fixed_residual(samples, order):
    if order == 0:
        return list(samples)
    out = []
    for i in range(order, len(samples)):
        if order == 1:
            r = samples[i] - samples[i - 1]
        elif order == 2:
            r = samples[i] - 2 * samples[i - 1] + samples[i - 2]
        elif order == 3:
            r = samples[i] - 3 * samples[i - 1] + 3 * samples[i - 2] - samples[i - 3]
        else:
            r = (samples[i] - 4 * samples[i - 1] + 6 * samples[i - 2]
                 - 4 * samples[i - 3] + samples[i - 4])
        out.append(r)
    return out


def _fold(residual):
    return [2 * r if r >= 0 else -2 * r - 1 for r in residual]


def _best_rice_k(folded):
    best_k, best_cost = 0, None
    for k in range(15):
        cost = sum((u >> k) + 1 + k for u in folded)
        if best_cost is None or cost < best_cost:
            best_k, best_cost = k, cost
    return best_k, best_cost


def _choose_subframe(samples):
    """在 constant / verbatim / FIXED 0–4 中选估算位数最小者。"""
    if len(samples) > 4 and all(v == samples[0] for v in samples):
        return ('constant', samples[0], None, None)
    best = ('verbatim', None, None, len(samples) * BITS)
    for order in range(5):
        if len(samples) <= order:
            continue
        folded = _fold(_fixed_residual(samples, order))
        k, cost = _best_rice_k(folded)
        bits = 8 + order * BITS + 10 + cost
        if bits < best[3]:
            best = ('fixed', order, k, bits)
    return best


def _write_subframe(bw, samples):
    kind, order, k, _ = _choose_subframe(samples)
    bw.write(0, 1)  # zero padding bit
    if kind == 'constant':
        bw.write(0b000000, 6)
        bw.write(0, 1)  # wasted bits
        bw.write(samples[0] & 0xFFFF, BITS)
        return
    if kind == 'verbatim':
        bw.write(0b000001, 6)
        bw.write(0, 1)
        for sample in samples:
            bw.write(sample & 0xFFFF, BITS)
        return
    bw.write(0b001000 | order, 6)
    bw.write(0, 1)
    for warmup in samples[:order]:
        bw.write(warmup & 0xFFFF, BITS)
    bw.write(0b00, 2)  # Rice 4-bit 参数
    bw.write(0, 4)     # partition order 0
    bw.write(k, 4)
    for u in _fold(_fixed_residual(samples, order)):
        bw.write_unary(u >> k)
        if k:
            bw.write(u & ((1 << k) - 1), k)


def encode_frame(samples, frame_index):
    header = bytearray()
    header += b'\xff\xf8'                 # sync + reserved 0 + fixed blocking
    header.append(0x7A)                    # block size code 0111, sample rate 1010 (48k)
    header.append(0x08)                    # mono, 16-bit, reserved 0
    header += _utf8_uint(frame_index)
    header += (len(samples) - 1).to_bytes(2, 'big')
    header.append(crc8(header))
    bw = BitWriter()
    for byte in header:
        bw.write(byte, 8)
    _write_subframe(bw, samples)
    frame = bw.to_bytes()
    return frame + crc16(frame).to_bytes(2, 'big')


def encode_flac(pcm):
    total = len(pcm)
    frames = []
    for start in range(0, total, BLOCK_SIZE):
        frames.append(encode_frame(pcm[start:start + BLOCK_SIZE], len(frames)))
    sizes = [len(frame) for frame in frames]
    min_block = min(BLOCK_SIZE, total)
    max_block = BLOCK_SIZE if total >= BLOCK_SIZE else total
    info = BitWriter()
    info.write(min_block, 16)
    info.write(max_block, 16)
    info.write(min(sizes), 24)
    info.write(max(sizes), 24)
    info.write(SR, 20)
    info.write(0, 3)     # channels - 1
    info.write(BITS - 1, 5)
    info.write(total, 36)
    md5 = hashlib.md5(struct.pack('<%dh' % len(pcm), *pcm)).digest()
    streaminfo = info.to_bytes() + md5
    if len(streaminfo) != 34:
        raise AssertionError('STREAMINFO must be 34 bytes')
    meta = bytes([0x80]) + len(streaminfo).to_bytes(3, 'big') + streaminfo
    return b'fLaC' + meta + b''.join(frames)

# ---------------------------------------------------------------------------
# FLAC 解码自检（仅覆盖本脚本生成的子帧类型）
# ---------------------------------------------------------------------------
def _decode_frame(data, pos):
    start = pos
    if data[pos] != 0xFF or (data[pos + 1] & 0xFC) != 0xF8:
        raise AssertionError('bad frame sync at %d' % pos)
    if data[pos + 1] & 0x03:
        raise AssertionError('unexpected reserved/blocking bits')
    if data[pos + 3] & 0x01:
        raise AssertionError('unexpected reserved bit in channel/size byte')
    code = data[pos + 2] >> 4
    if (data[pos + 2] & 0x0F) != 0b1010:
        raise AssertionError('unexpected sample rate code')
    pos += 4
    first = data[pos]
    if first < 0x80:
        nbytes = 1
    else:
        nbytes = 0
        mask = 0x80
        while first & mask:
            nbytes += 1
            mask >>= 1
        if nbytes < 2:
            raise AssertionError('bad coded number')
    pos += nbytes
    if code == 0b0111:
        block_size = int.from_bytes(data[pos:pos + 2], 'big') + 1
        pos += 2
    else:
        raise AssertionError('unexpected block size code')
    if crc8(data[start:pos]) != data[pos]:
        raise AssertionError('header CRC-8 mismatch')
    pos += 1
    br = BitReader(data, pos)
    if br.read(1) != 0:
        raise AssertionError('bad subframe padding bit')
    sub_type = br.read(6)
    if br.read(1) != 0:
        raise AssertionError('unexpected wasted bits')
    if sub_type == 0b000000:
        samples = [br.read_signed(BITS)] * block_size
    elif sub_type == 0b000001:
        samples = [br.read_signed(BITS) for _ in range(block_size)]
    elif 0b001000 <= sub_type <= 0b001100:
        order = sub_type & 0x07
        warmup = [br.read_signed(BITS) for _ in range(order)]
        if br.read(2) != 0:
            raise AssertionError('unexpected residual coding method')
        if br.read(4) != 0:
            raise AssertionError('unexpected partition order')
        k = br.read(4)
        folded = []
        for _ in range(block_size - order):
            q = br.read_unary()
            rem = br.read(k) if k else 0
            u = (q << k) | rem
            folded.append((u >> 1) ^ -(u & 1))
        samples = list(warmup)
        for r in folded:
            i = len(samples)
            if order == 0:
                samples.append(r)
            elif order == 1:
                samples.append(r + samples[i - 1])
            elif order == 2:
                samples.append(r + 2 * samples[i - 1] - samples[i - 2])
            elif order == 3:
                samples.append(r + 3 * samples[i - 1] - 3 * samples[i - 2] + samples[i - 3])
            else:
                samples.append(r + 4 * samples[i - 1] - 6 * samples[i - 2]
                               + 4 * samples[i - 3] - samples[i - 4])
    else:
        raise AssertionError('unsupported subframe type %d' % sub_type)
    footer = br.align()
    expected = int.from_bytes(data[footer:footer + 2], 'big')
    if crc16(data[start:footer]) != expected:
        raise AssertionError('frame CRC-16 mismatch')
    return samples, footer + 2


def decode_flac(data):
    if data[:4] != b'fLaC':
        raise AssertionError('missing fLaC marker')
    pos = 4
    streaminfo = None
    while True:
        head = data[pos]
        pos += 1
        length = int.from_bytes(data[pos:pos + 3], 'big')
        pos += 3
        payload = data[pos:pos + length]
        pos += length
        if (head & 0x7F) == 0:
            streaminfo = payload
        if head & 0x80:
            break
    if streaminfo is None or len(streaminfo) != 34:
        raise AssertionError('missing STREAMINFO')
    br = BitReader(streaminfo, 0)
    min_block = br.read(16)
    max_block = br.read(16)
    min_frame = br.read(24)
    max_frame = br.read(24)
    rate = br.read(20)
    channels = br.read(3) + 1
    bits = br.read(5) + 1
    total = br.read(36)
    md5 = streaminfo[18:34]
    samples = []
    frame_sizes = []
    while pos < len(data):
        frame_start = pos
        block, pos = _decode_frame(data, pos)
        samples.extend(block)
        frame_sizes.append(pos - frame_start)
    meta = {
        'rate': rate, 'channels': channels, 'bits': bits, 'total': total,
        'min_block': min_block, 'max_block': max_block,
        'min_frame': min_frame, 'max_frame': max_frame, 'md5': md5,
    }
    return meta, samples, frame_sizes


# ---------------------------------------------------------------------------
# 生成 + 自检
# ---------------------------------------------------------------------------
def build_one(name):
    samples = BUILDERS[name]()
    if not all(math.isfinite(v) for v in samples):
        raise AssertionError(name + ': non-finite sample')
    wav_bytes = to_wav_bytes(samples)
    pcm = wav_to_pcm(wav_bytes)          # 真正走一遍 WAV 读取，确保中间格式合法
    flac_bytes = encode_flac(pcm)
    return wav_bytes, pcm, flac_bytes


def verify_one(name, wav_bytes, pcm, flac_bytes, path):
    meta, decoded, frame_sizes = decode_flac(flac_bytes)
    if decoded != pcm:
        raise AssertionError(name + ': FLAC round-trip sample mismatch')
    md5 = hashlib.md5(struct.pack('<%dh' % len(pcm), *pcm)).digest()
    if meta['md5'] != md5:
        raise AssertionError(name + ': STREAMINFO MD5 mismatch')
    if meta['total'] != len(pcm) or meta['rate'] != SR:
        raise AssertionError(name + ': STREAMINFO total/rate mismatch')
    if meta['min_frame'] != min(frame_sizes) or meta['max_frame'] != max(frame_sizes):
        raise AssertionError(name + ': frame size metadata mismatch')
    floats = [v / 32768.0 for v in pcm]
    lufs = _lufs(floats)
    peak_db = 20.0 * math.log10(max(abs(v) for v in floats) or 1e-9)
    if peak_db > PEAK_CEILING_DBFS + 0.05:
        raise AssertionError(name + ': peak above ceiling %.2f dBFS' % peak_db)
    if abs(pcm[0]) > 2 or abs(pcm[-1]) > 2:
        raise AssertionError(name + ': edges not at silence')
    duration = len(pcm) / SR
    if not (0.03 <= duration <= 1.4):
        raise AssertionError(name + ': duration out of range')
    if len(flac_bytes) > 120 * 1024:
        raise AssertionError(name + ': FLAC exceeds 120 KiB')
    with open(path, 'wb') as fh:
        fh.write(flac_bytes)
    return {
        'name': name, 'duration': duration, 'lufs': lufs, 'peak_db': peak_db,
        'samples': len(pcm), 'wav_bytes': len(wav_bytes), 'flac_bytes': len(flac_bytes),
        'frames': len(frame_sizes), 'path': path,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description='Build OWProject phase-1 UI SFX as FLAC.')
    parser.add_argument('--only', default='', help='comma separated subset: confirm,cancel,select,pause')
    parser.add_argument('--out', default=OUT_DIR, help='output directory')
    args = parser.parse_args(argv)
    names = [n.strip() for n in args.only.split(',') if n.strip()] or list(BUILDERS)
    unknown = [n for n in names if n not in BUILDERS]
    if unknown:
        parser.error('unknown sfx: ' + ', '.join(unknown))
    os.makedirs(args.out, exist_ok=True)
    print('%-8s %8s %9s %9s %8s %9s %9s' % ('name', 'dur/s', 'peak/dBF', 'LUFS', 'WAV/B', 'FLAC/B', 'frames'))
    rows = []
    for name in names:
        wav_bytes, pcm, flac_bytes = build_one(name)
        path = os.path.join(args.out, name + '.flac')
        row = verify_one(name, wav_bytes, pcm, flac_bytes, path)
        rows.append(row)
        print('%-8s %8.3f %9.2f %9.2f %8d %9d %9d' % (
            row['name'], row['duration'], row['peak_db'], row['lufs'],
            row['wav_bytes'], row['flac_bytes'], row['frames']))
    print('ok: %d file(s) → %s' % (len(rows), args.out))
    return 0


if __name__ == '__main__':
    sys.exit(main())


