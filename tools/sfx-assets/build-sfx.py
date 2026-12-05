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
# 实现：Python + numpy/scipy（音频/科学计算依赖，仅生成期；见 requirements.txt）。
#   1) 物理模态合成 + 4 线 FDN 小空间，按心理声学参数设计（见 README.md）；
#   2) 感知描述子（频谱重心/平坦度/起音/粗糙度/响度/BS.1770-5 真峰值）；
#   3) scipy.optimize 以感知目标区间反解后处理塑形参数（2 kHz tilt、
#      3.5 kHz presence、onset 瞬态），保证每次生成都落在已验收感知包络内；
#   4) 内存 WAV → 内置纯 Python FLAC 编码器（STREAMINFO + 固定预测 + Rice）
#      逐样本写字节，运行时不依赖任何 Python/音频库；
#   5) 自检：FLAC 回读逐样本比对 + MD5/CRC + 真峰值/时长/体积 + 感知目标门禁。
#
# 安装依赖：python3 -m pip install -r tools/sfx-assets/requirements.txt
# 运行：python3 tools/sfx-assets/build-sfx.py
#       python3 tools/sfx-assets/build-sfx.py --only select,pause
#       python3 tools/sfx-assets/build-sfx.py --analyze   # 只看感知描述子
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

import numpy as np
from scipy import optimize, signal as sp_signal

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
    'confirm': -19.5,
    'cancel': -22.5,
    'select': -28.5,
    'pause': -23.0,
    # 高频触发类：要"有重量、严肃"的提示音，但仍靠节流/轮换控制疲劳
    'graze': -24.7,
    'shot-a': -24.2,
    'shot-b': -24.7,
    'enemy-a': -26.3,
    'enemy-b': -25.6,
    'enemy-c': -23.6,
}

# 立体声宽度：中置核心保持单声道兼容（L+R 还原原信号），只把中高频侧向扩散
STEREO_WIDTH = {
    'confirm': 0.16, 'cancel': 0.10, 'select': 0.10, 'pause': 0.22,
    'graze': 0.08, 'shot-a': 0.06, 'shot-b': 0.10,
    'enemy-a': 0.10, 'enemy-b': 0.13, 'enemy-c': 0.11,
}
TRUE_PEAK_CEILING_DBTP = -1.2

# 模态表：(f/f0, 幅度, 相对 T60 系数, 非谐性 stretch)
# T60 系数把旧版"分音衰减更快（bright_decay）"显式化为每个模态的衰减时间；
# 这是物理模态合成（struck body）的离散前向模型，参见
# "Rigid-Body Sound Synthesis with Differentiable Modal Resonators"
# (ICASSP 2023, https://arxiv.org/abs/2210.15306)。
BELL_MODES = [
    (1.0, 1.00, 1.0000, 0.0), (2.0, 0.44, 0.6452, 0.0005),
    (3.0, 0.25, 0.4762, 0.0010), (4.0, 0.13, 0.3774, 0.0018),
    (5.0, 0.08, 0.3125, 0.0026), (6.0, 0.05, 0.2667, 0.0035),
    (8.0, 0.03, 0.2062, 0.0055),
]
DARK_MODES = [
    (1.0, 1.00, 1.0000, 0.0), (2.0, 0.30, 0.7407, 0.0008),
    (3.0, 0.11, 0.5882, 0.0018), (4.0, 0.045, 0.4878, 0.0030),
    (5.0, 0.02, 0.4167, 0.0042),
]
# 暂停音钢片琴/音乐盒：只用整数谐波列（1–7 次），无金属非谐分音；
# 高次谐波给清晰度，基频保厚度，整体不"金属"
CELESTA_MODES = [
    (1.0, 0.55, 1.0000, 0.0), (2.0, 0.55, 0.7407, 0.0),
    (3.0, 0.40, 0.5882, 0.0), (4.0, 0.25, 0.4878, 0.0),
    (5.0, 0.14, 0.4167, 0.0), (6.0, 0.08, 0.3636, 0.0),
    (7.0, 0.04, 0.3226, 0.0),
]



# ---------------------------------------------------------------------------
# 基础 DSP
# ---------------------------------------------------------------------------
def _n(seconds):
    return max(1, int(round(seconds * SR)))


def _as_array(samples):
    return np.asarray(samples, dtype=np.float64)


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


def _modal_note(freq, duration, modes, t60, attack=0.004, velocity=1.0,
                glide=0.0, pitch_relax=0.0012, rng=None):
    """物理模态合成的一个音符：每个模态独立 T60 / 非谐性 / 初相。

    在标准模态叠加（struck-body modal synthesis）上加入两项：
    - velocity：力度同时改变起音时间与高次模态比例（敲得重更亮、更利落）；
    - pitch_relax：振幅大时有效刚度略降（音高偏低），随振幅衰减回正，
      对应真实板/棒的非线性振动。
    前向模型参考 ICASSP 2023 differentiable modal resonators（arXiv:2210.15306）。
    """
    n = _n(duration)
    out = [0.0] * n
    vel = max(0.4, min(1.6, velocity))
    attack_n = max(1, _n(attack / (0.7 + 0.3 * vel)))
    ramp = _attack_ramp(attack_n)
    two_pi = 2.0 * math.pi
    for ratio, amp, damp, stretch in modes:
        f0 = freq * ratio * (1.0 + stretch)
        tau = max(1e-4, t60 * damp / 6.907755)
        # 力度越大，高次模态越多（更亮），基频不变
        a = amp * vel * (1.0 + 0.22 * (vel - 1.0) * max(0.0, ratio - 1.0))
        low_mode = 1.0 if ratio < 2.5 else 0.0
        phase = rng.uniform(0.0, two_pi) if rng else 0.0
        for i in range(n):
            env = math.exp(-(i / SR) / tau)
            if i < attack_n:
                env *= ramp[i]
            f = f0 * (1.0 + glide * i / n - pitch_relax * low_mode * env)
            out[i] += a * env * math.sin(phase)
            phase += two_pi * f / SR
            if phase > two_pi:
                phase -= two_pi
    return out


def _fdn_reverb(samples, rt60=0.3, mix=0.1, damping_hz=5200.0, seed=0):
    """4 线反馈延迟网络（FDN）小型空间混响：Hadamard 无损反馈矩阵 +
    每线一阶低通（频率相关衰减），替代手工早期反射。

    结构依据 AES Europe 2023 "Feedback Delay Networks for Artificial
    Reverberation"（Schlecht）对无损 FDN 的综述；湿声按 RMS 归一到干声量级，
    mix 控制空间感。mix=0 时原样返回。
    """
    if mix <= 0.0 or not samples:
        return samples
    n = len(samples)
    rng = random.Random(seed)
    base_delays = [0.0231, 0.0297, 0.0373, 0.0419]
    delays = [max(2, int(round(d * SR * rng.uniform(0.97, 1.03)))) for d in base_delays]
    buffers = [[0.0] * d for d in delays]
    write_idx = [0] * 4
    low_state = [0.0] * 4
    lp_a = 1.0 - math.exp(-2.0 * math.pi * damping_hz / SR)
    gains = [10.0 ** (-3.0 * (d / SR) / max(0.05, rt60)) for d in delays]
    wet = [0.0] * n
    for i, x in enumerate(samples):
        outs = [0.0] * 4
        for k in range(4):
            y = buffers[k][write_idx[k]]
            low_state[k] += lp_a * (y - low_state[k])
            outs[k] = low_state[k] * gains[k]
        wet[i] = 0.25 * (outs[0] + outs[1] + outs[2] + outs[3])
        # 归一化 Hadamard 反馈（正交 → 无损）
        h0 = 0.5 * (outs[0] + outs[1] + outs[2] + outs[3])
        h1 = 0.5 * (outs[0] - outs[1] + outs[2] - outs[3])
        h2 = 0.5 * (outs[0] + outs[1] - outs[2] - outs[3])
        h3 = 0.5 * (outs[0] - outs[1] - outs[2] + outs[3])
        feedback = (h0, h1, h2, h3)
        for k in range(4):
            buffers[k][write_idx[k]] = x * 0.3 + feedback[k]
            write_idx[k] = (write_idx[k] + 1) % delays[k]
    dry_energy = sum(v * v for v in samples) or 1e-12
    wet_energy = sum(v * v for v in wet) or 1e-12
    wet_scale = math.sqrt(dry_energy / wet_energy)
    dry_gain = 1.0 - mix
    return [samples[i] * dry_gain + wet[i] * wet_scale * mix for i in range(n)]


def _mix_np(dst, src, offset=0.0, gain=1.0):
    src = np.asarray(src, dtype=np.float64)
    start = max(0, int(round(offset * SR)))
    count = min(len(src), len(dst) - start)
    if count > 0:
        dst[start:start + count] += src[:count] * gain


def _fm_note(freq, duration, ratio=2.0, index=2.0, attack=0.002,
             decay=0.03, glide=-0.4, rng=None):
    """FM（相位调制）短音：载波频率随包络下坠 + 调制指数衰减。

    适合激光/能量类 UI 音；配合 §1 的感知目标反解决定亮度与时长。
    """
    n = _n(duration)
    t = np.arange(n) / SR
    attack_n = max(1, _n(attack))
    ramp = _attack_ramp(attack_n)
    env = np.exp(-t / decay)
    env[:attack_n] *= ramp[:min(attack_n, n)]
    instant = freq * (1.0 + glide * t / max(duration, 1e-6))
    phase0 = rng.uniform(0.0, 2.0 * np.pi) if rng else 0.0
    carrier = 2.0 * np.pi * np.cumsum(instant) / SR
    modulator = 2.0 * np.pi * np.cumsum(instant * ratio) / SR
    return env * np.sin(carrier + index * env * np.sin(modulator + phase0))


def _step_env(duration, attack=0.0004, tau=0.02, steps=7):
    """阶梯（sample-and-hold）包络：把指数衰减量化为有限级，避免平滑衰减。"""
    n = _n(duration)
    step_len = max(1, int(round((tau * 4.0 / max(1, steps)) * SR)))
    index = np.minimum(np.arange(n) // step_len, steps)
    env = np.exp(-(index * step_len / SR) / max(tau, 1e-6))
    attack_n = max(1, _n(attack))
    env[:attack_n] *= _attack_ramp(attack_n)[:min(attack_n, n)]
    return env


def _bitcrush(x, bits=5, hold=2):
    """位压缩 + 采样保持：给机械/数码砂砾感（刻意不平滑）。"""
    x = np.asarray(x, dtype=np.float64)
    quant = float(2 ** (bits - 1))
    y = np.round(x * quant) / quant
    if hold > 1 and len(y) > 1:
        hold_idx = np.minimum((np.arange(len(y)) // hold) * hold, len(y) - 1)
        y = y[hold_idx]
    return y


def _hard_clip(x, drive=2.5):
    """硬削波（非线性饱和）：增加力量与“硬”质感，不用软限幅。"""
    return np.clip(np.asarray(x, dtype=np.float64) * drive, -1.0, 1.0)


def _gate(x, gate_s=0.05):
    """硬门限：到点直接截断尾音（1 ms 线性收尾防爆音），避免平滑混响拖尾。"""
    y = np.asarray(x, dtype=np.float64).copy()
    end = min(len(y), _n(gate_s))
    if end < len(y):
        y[end:] = 0.0
        fade = max(1, _n(0.001))
        start = max(0, end - fade)
        y[start:end] *= np.linspace(1.0, 0.0, end - start)
    return y


def _transient(freq, duration=0.006, velocity=1.4, bright=0.35):
    """极短金属点击：无噪声层，靠 1/2/3 次模态分音 + 近零起音做硬瞬态。"""
    tau = max(1e-4, duration * bright)
    return np.asarray(_modal_note(
        freq, duration,
        [(1.0, 1.0, 1.0, 0.0), (2.0, 0.45, 0.60, 0.0), (3.0, 0.20, 0.40, 0.0)],
        t60=tau * 6.907755, attack=0.0003, velocity=velocity,
        pitch_relax=0.0, rng=None))


def _metal_hit(base, duration, tau, drive=2.2,
               inharm=(1.0, 2.76, 5.4, 8.93)):
    """工业金属击打：非谐模态簇（棒/板振动比）+ 硬削波 + 近零起音。

    inharm 用自由棒/板的实测比例（1、2.756、5.404、8.933），高次模衰减更快；
    硬削波给工业硬质边缘，duration 内快速收束（配合 _step_env/_gate 用）。
    """
    amps = (1.0, 0.72, 0.38, 0.20)
    modes = []
    for index, ratio in enumerate(inharm):
        damp = 1.0 / (1.0 + 0.5 * (ratio - 1.0))
        modes.append((ratio, amps[min(index, len(amps) - 1)], damp, 0.0))
    tone = np.asarray(_modal_note(base, duration, modes,
                                  t60=tau * 6.907755, attack=0.0002,
                                  velocity=1.35, pitch_relax=0.0, rng=None))
    return _hard_clip(tone, drive)


def _erb(freq):
    """Glasberg & Moore (1990) ERB 带宽近似。"""
    return 24.7 * (4.37 * freq / 1000.0 + 1.0)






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
# BS.1770-4 48 kHz K 加权系数（scipy.signal.lfilter 实现）
_K_STAGE1_B = np.array([1.53512485958697, -2.69169618940638, 1.19839281085285])
_K_STAGE1_A = np.array([1.0, -1.69065929318241, 0.73248077421585])
_K_STAGE2_B = np.array([1.0, -2.0, 1.0])
_K_STAGE2_A = np.array([1.0, -1.99004745483398, 0.99007225036621])


def _k_weight(samples):
    y = sp_signal.lfilter(_K_STAGE1_B, _K_STAGE1_A, _as_array(samples))
    return sp_signal.lfilter(_K_STAGE2_B, _K_STAGE2_A, y)


def _lufs(samples):
    """K 加权短时 RMS 电平（dB）。短于 400 ms 不套用 BS.1770 integrated 门限。"""
    y = _k_weight(samples)
    return -0.691 + 10.0 * math.log10(max(float(np.mean(y * y)), 1e-20))


def _true_peak_dbtp(samples):
    """真峰值：按通道 scipy 多相重采样 4× 后取最大（BS.1770-5 Annex 2 思路）。
    输入可为 1D（单声道）或 2D (channels, n)。"""
    x = np.atleast_2d(_as_array(samples))
    if x.size == 0:
        return -120.0
    best = float(np.max(np.abs(x)))
    if best <= 1e-9:
        return -120.0
    for channel in x:
        peak = float(np.max(np.abs(channel)))
        if peak <= 1e-9:
            continue
        up = sp_signal.resample_poly(channel, 4, 1)
        best = max(best, float(np.max(np.abs(up))))
    return 20.0 * math.log10(best)


def _normalize(samples, target_lufs):
    """响度（K 加权短时 RMS）归一到目标，并用真峰值上限约束。返回 np.float64。"""
    x = _as_array(samples)
    gain = 10.0 ** ((target_lufs - _lufs(x)) / 20.0)
    true_peak = _true_peak_dbtp(x)
    gain = min(gain, 10.0 ** ((TRUE_PEAK_CEILING_DBTP - true_peak) / 20.0))
    return _fade_edges(x * gain)



# ---------------------------------------------------------------------------
# 感知描述子 / 后处理塑形 / 分析-合成优化（numpy + scipy）
# ---------------------------------------------------------------------------
def _stft_power(x):
    f, t, z = sp_signal.stft(_as_array(x), fs=SR, window='hann',
                             nperseg=2048, noverlap=1792, boundary=None, padded=False)
    return f, t, np.abs(z) ** 2


def _sethares_from_peaks(freqs, amps):
    total = 0.0
    for i in range(len(freqs)):
        for j in range(i + 1, len(freqs)):
            f1, f2 = freqs[i], freqs[j]
            a1, a2 = amps[i], amps[j]
            if f1 > f2:
                f1, f2 = f2, f1
            x = (f2 - f1) / (0.24 * _erb(0.5 * (f1 + f2)))
            total += a1 * a2 * max(0.0, math.exp(-3.5 * x) - math.exp(-5.75 * x))
    return total


def _spectral_peaks(column, freqs, threshold=0.004):
    peak = float(np.max(column))
    if peak <= 0.0:
        return [], []
    out_f, out_a = [], []
    for i in range(1, len(column) - 1):
        if (column[i] > column[i - 1] and column[i] >= column[i + 1]
                and column[i] > peak * threshold):
            out_f.append(float(freqs[i]))
            out_a.append(math.sqrt(float(column[i])))
    return out_f, out_a


def _descriptors(x):
    """感知/声学描述子：亮度（频谱重心）、噪声性（平坦度）、起音/衰减、
    粗糙度（Sethares/ERB）、响度与真峰值。用于设计目标与回归门禁。"""
    x = _as_array(x)
    f, t, power = _stft_power(x)
    duration = x.size / SR
    frame_energy = power.sum(axis=0)
    total = float(power.sum()) + 1e-20
    centroid = (f[:, None] * power).sum(axis=0) / np.maximum(frame_energy, 1e-20)
    early = t < min(0.04, duration * 0.5)
    late = t >= max(0.0, duration * 0.6)
    centroid_attack = (float(np.average(centroid[early], weights=frame_energy[early]))
                       if early.any() else float(centroid[-1]))
    centroid_late = (float(np.average(centroid[late], weights=frame_energy[late]))
                     if late.any() else centroid_attack)
    high_ratio = float(power[f >= 5000.0].sum()) / total
    flat_frames = []
    for column in power.T:
        peak = float(np.max(column))
        if peak <= 0.0:
            continue
        # 只统计有效谱峰（>-60 dB 相对峰值），忽略静音/量化噪底，
        # 否则 16-bit 量化噪声会让稀疏短音的平坦度虚高。
        active = column[column > peak * 1e-6]
        if active.size < 4:
            continue
        active = active + 1e-20
        flat_frames.append(math.exp(float(np.mean(np.log(active)))) / float(np.mean(active)))
    flatness = float(np.mean(flat_frames)) if flat_frames else 0.0
    env = np.sqrt(frame_energy)
    peak_i = int(np.argmax(env))
    peak = float(env[peak_i])
    attack_ms = 0.0
    if peak > 0.0:
        idx10 = int(np.argmax(env >= 0.1 * peak))
        idx90 = int(np.argmax(env >= 0.9 * peak))
        if idx90 >= idx10:
            attack_ms = float((t[idx90] - t[idx10]) * 1000.0)
    decay_db = 0.0
    if peak > 0.0:
        later = int(np.searchsorted(t, t[peak_i] + 0.1))
        if later < len(env):
            decay_db = float(20.0 * math.log10(max(float(env[later]), 1e-12) / peak))
    mean_spec = power.mean(axis=1)
    peak_f, peak_a = _spectral_peaks(mean_spec, f)
    amplitude_sum = sum(peak_a)
    roughness = _sethares_from_peaks(peak_f, peak_a) / max(1e-20, amplitude_sum * amplitude_sum)
    return {
        'centroid_attack': centroid_attack,
        'centroid_late': centroid_late,
        'high_ratio': high_ratio,
        'flatness': flatness,
        'attack_ms': attack_ms,
        'decay_db': decay_db,
        'roughness': roughness,
        'loudness': _lufs(x),
        'true_peak': _true_peak_dbtp(x),
    }


_TILT_SOS = sp_signal.butter(2, 2000.0 / (SR / 2.0), btype='low', output='sos')
_PRESENCE_SOS = sp_signal.butter(2, [2500.0 / (SR / 2.0), 5200.0 / (SR / 2.0)],
                                 btype='band', output='sos')


def _shape(x, params):
    """基频/音色不变的后处理塑形：2 kHz 分频 tilt、3.5 kHz presence、
    onset 瞬态强调。参数由感知目标反解（见 _optimize_shaping）。"""
    y = _as_array(x)
    tilt = float(params['tilt'])
    low = sp_signal.sosfilt(_TILT_SOS, y)
    y = low + (y - low) * tilt
    presence_db = float(params['presence_db'])
    if abs(presence_db) > 1e-6:
        band = sp_signal.sosfilt(_PRESENCE_SOS, y)
        y = y + band * (10.0 ** (presence_db / 20.0) - 1.0)
    amount = float(params['transient'])
    if amount > 1e-6:
        env = np.abs(y)
        smooth = sp_signal.lfilter([0.15], [1.0, -0.85], env)
        onset = np.maximum(env - smooth, 0.0)
        onset = onset / max(float(onset.max()), 1e-12)
        y = y * (1.0 + amount * onset)
    return y


_AP_STAGES = ((0.0047, 0.60), (0.0073, 0.62), (0.0119, 0.64), (0.0161, 0.66))
_SIDE_LOW_SOS = sp_signal.butter(2, 250.0 / (SR / 2.0), btype='low', output='sos')


def _allpass(x, delay_s, gain):
    delay = max(1, _n(delay_s))
    b = np.zeros(delay + 1)
    b[0] = -gain
    b[delay] = 1.0
    a = np.zeros(delay + 1)
    a[0] = 1.0
    a[delay] = -gain
    return sp_signal.lfilter(b, a, x)


def _stereoize(mid, width):
    """中/侧立体声化：侧信号由级联全通去相关 + 250 Hz 低切得到。
    L+R = 2×mid，单声道折叠回原信号（mono 兼容）；width 控制侧向能量。"""
    side = mid
    for delay_s, gain in _AP_STAGES:
        side = _allpass(side, delay_s, gain)
    side = side - sp_signal.sosfilt(_SIDE_LOW_SOS, side)
    side = side / max(float(np.max(np.abs(side))), 1e-9)
    return mid + width * side, mid - width * side


# 感知目标区间：来自 §1 文献 + 已验收听感。confirm 按 looming/清晰度目标
# 适度提高起音亮度；其余保持已验收的亮度/噪声性包络。
#
# 战斗六音的目标区间另参考了原作 TH20 SE 的**客观特征**（仅做测量/听感分析，
# 不取任何样本；精确描述子见本注释，参数化后可独立复现）：
#   - 擦弹类：100 ms，起音 <1 ms，半衰约 8 ms，-20 dB 约 68 ms；频谱重心约
#     3.0 kHz，1–6 kHz 占能量约 57%，6–12 kHz 约 17%；
#   - 自机射击类：双脉冲约 85 ms 间隔；频谱重心约 8.0 kHz，6–12 kHz 约占 79%，
#     1 kHz 以下几乎无能量（高频"哧"声为主的清脆脉冲）；
#   - 敌机射击三档（原作 Shoot 1/2/3）：起音 <1 ms；频谱重心约 3.8/3.5/1.5 kHz；
#     首 30 ms 的 3–6 kHz 频段占 43%/36%/9%，尾部重心约 3.3/1.0/0.3 kHz。
# 原作 SE 是 8-bit 采样，量化噪底会把频谱平坦度抬到 0.01–0.26；本作要求金属/
# 机械的确定性音色，故 flatness 目标收紧到 0.02–0.08，用非谐模态、硬削波与
# 阶梯包络保留"干脆短促、层次清楚"的时频分配，而不复制原作的噪声底。
# 时长按本作运行时触发密度收紧（擦弹 45 ms、敌弹 110 ms 节流），不照搬参考尾部。
TARGETS = {
    # 确认：文献的 looming/清晰度目标 → 起音亮度适度提高（其余保持已验收包络）
    'confirm': {
        'centroid_attack': (520.0, 1150.0),
        'centroid_late': (650.0, 1400.0),
        'attack_ms': (0.0, 6.0),
        'flatness': (0.0, 0.006),
        'roughness': (0.0, 0.0010),
    },
    # 取消：保持暗而干净（无气流噪声），亮度只允许小幅上移
    'cancel': {
        'centroid_attack': (380.0, 540.0),
        'centroid_late': (260.0, 380.0),
        'flatness': (0.0, 0.008),
        'roughness': (0.0, 0.0010),
    },
    # 选择：保持 3 kHz 左右窄带
    'select': {
        'centroid_attack': (2800.0, 3300.0),
        'flatness': (0.0, 0.012),
    },
    # 暂停：保持已验收的钢片琴包络（不过亮、不噪声化）
    'pause': {
        'centroid_attack': (680.0, 900.0),
        'centroid_late': (600.0, 800.0),
        'flatness': (0.0, 0.012),
        'roughness': (0.0, 0.0010),
    },
    # 战斗六音：目标区间由原作 SE 的客观测量值 + 本作机械音色取向共同确定，
    # 同时作为感知回归门禁（loss > 0.5 即生成失败），防止未来改动漂移。
    'graze': {
        # 原作擦弹 cAtk≈3.0k、cLate≈3.4k（100 ms 文件）；本作 65 ms 硬门限，
        # 尾段只剩金属环与 clunk，cLate 目标下调，但仍保持中高频的"钉"感。
        'centroid_attack': (2400.0, 3400.0),
        'centroid_late': (1400.0, 2600.0),
        'flatness': (0.0, 0.05),
        'roughness': (0.0, 0.0012),
    },
    'shot-a': {
        # 原作自机射击重心 8.0 kHz 靠 8-bit 噪声达成；本作用非谐高频簇 + FM
        # 在无气流噪声下取 4.5–6 kHz，保留"高频为主、低频只做体感"的分配。
        'centroid_attack': (4500.0, 6000.0),
        'centroid_late': (3000.0, 5000.0),
        'flatness': (0.0, 0.08),
        'roughness': (0.0, 0.0020),
    },
    'shot-b': {
        # 与 shot-a 交替播放的低亮变体：比 A 低约 1.4 kHz，保留清晰档位差。
        'centroid_attack': (3200.0, 4400.0),
        'centroid_late': (2000.0, 3500.0),
        'flatness': (0.0, 0.06),
        'roughness': (0.0, 0.0016),
    },
    'enemy-a': {
        # 对应原作 Shoot 1：cAtk≈3.8k、3–6 kHz 占 43%、6–12 kHz 占 24%。
        'centroid_attack': (3200.0, 4400.0),
        'centroid_late': (1800.0, 3200.0),
        'flatness': (0.0, 0.05),
        'roughness': (0.0, 0.0014),
    },
    'enemy-b': {
        # 对应原作 Shoot 2：cAtk≈3.5k、尾部重心≈1.0k；本作做成三级下行棘轮，
        # 尾部目标 0.9–1.8 kHz，使档位与 enemy-a 可辨且不糊。
        'centroid_attack': (2300.0, 3000.0),
        'centroid_late': (900.0, 1800.0),
        'flatness': (0.0, 0.04),
        'roughness': (0.0, 0.0012),
    },
    'enemy-c': {
        # 对应原作 Shoot 3：cAtk≈1.5k、1–3 kHz 占 42%、0–1 kHz 占 47%、
        # 尾部重心≈0.3k；本作保留低而重的分配，但用 0.7 kHz 金属体把尾部
        # 重心抬到 0.4–0.9 kHz，避免只留低频而显得过闷。
        'centroid_attack': (1300.0, 1900.0),
        'centroid_late': (400.0, 900.0),
        'flatness': (0.0, 0.02),
        'roughness': (0.0, 0.0008),
    },
}

SHAPE_BOUNDS = np.array([[0.6, 1.6], [-8.0, 10.0], [0.0, 0.8]])
SHAPE_X0 = np.array([1.0, 0.0, 0.0])


def _params_from_vector(vec):
    return {'tilt': float(vec[0]), 'presence_db': float(vec[1]), 'transient': float(vec[2])}


def _shape_loss(vec, dry, name):
    shaped = _normalize(_shape(dry, _params_from_vector(vec)), TARGET_LUFS[name])
    desc = _descriptors(shaped)
    loss = 0.0
    for key, (low, high) in TARGETS[name].items():
        value = desc[key]
        if value < low:
            loss += 60.0 * ((low - value) / max(abs(low), 1e-9)) ** 2
        elif value > high:
            loss += 60.0 * ((value - high) / max(abs(high), 1e-9)) ** 2
    loss += 0.02 * float(np.sum((vec - SHAPE_X0) ** 2))
    return loss


def _optimize_shaping(name, dry):
    if name not in TARGETS or not TARGETS[name]:
        return _params_from_vector(SHAPE_X0), 0.0
    bounds = [tuple(row) for row in SHAPE_BOUNDS]
    result = optimize.minimize(_shape_loss, SHAPE_X0, args=(dry, name),
                               method='Powell', bounds=bounds,
                               options={'maxfev': 200, 'xtol': 0.005, 'ftol': 1e-4})
    return _params_from_vector(result.x), float(result.fun)

# ---------------------------------------------------------------------------
# 四个音效
# ---------------------------------------------------------------------------
def synth_confirm():
    """上行大三度+五度琶音（C5→G5→C6），物理模态钟（每模态独立 T60）+
    力度映射；高次模态衰减更快 → 亮度回落 = 完成感。
    另加低八度"体感"层、低中频 thump 与更硬的金属点击瞬态，让确认音更"有力"。"""
    total = _n(0.36)
    out = [0.0] * total
    rng = random.Random(0xC0FFEE)
    for freq, offset, gain, velocity, tau in (
        (523.251, 0.000, 1.00, 1.05, 0.115),
        (783.991, 0.055, 0.72, 1.00, 0.100),
        (1046.502, 0.110, 0.46, 0.95, 0.085),
    ):
        _mix(out, _modal_note(freq, 0.30, BELL_MODES, t60=tau * 6.907755,
                              attack=0.0025, velocity=velocity, glide=0.012,
                              pitch_relax=0.0012, rng=rng), offset, gain)
    # 低八度体感层（C4/G4/C5）：补重量，不改旋律音高
    for freq, offset, gain in ((261.63, 0.000, 0.34), (392.00, 0.055, 0.24),
                               (523.25, 0.110, 0.18)):
        _mix(out, _modal_note(freq, 0.22, DARK_MODES, t60=0.10 * 6.907755,
                              attack=0.003, velocity=1.10, glide=0.0,
                              pitch_relax=0.0008, rng=rng), offset, gain)
    # 冲击层：金属点击瞬态（无气流噪声）+ 低中频 thump
    _mix(out, _transient(5400.0, 0.016, 1.3), 0.0, 0.18)
    _mix(out, _modal_note(174.61, 0.12, [(1.0, 1.00, 1.0, 0.0)],
                          t60=0.09 * 6.907755, attack=0.002, velocity=1.2,
                          glide=0.0, pitch_relax=0.0, rng=rng), 0.0, 0.30)
    out = _fdn_reverb(out, rt60=0.30, mix=0.10, seed=7)
    return _normalize(_dc_block(out), TARGET_LUFS['confirm'])


def synth_cancel():
    """下行纯四度 G4→D4，物理模态软木槌：只有音高下落与暗音色表达否定/收敛，
    不含气流噪声层（滤噪下扫容易被听成"排气"），仅在音头加 2.5 ms 轻击触感。"""
    total = _n(0.34)
    out = [0.0] * total
    rng = random.Random(0xCA11CE)
    _mix(out, _modal_note(391.995, 0.20, DARK_MODES, t60=0.075 * 6.907755,
                          attack=0.004, velocity=1.00, glide=-0.012,
                          pitch_relax=0.0008, rng=rng), 0.000, 0.80)
    _mix(out, _modal_note(293.665, 0.27, DARK_MODES, t60=0.095 * 6.907755,
                          attack=0.005, velocity=0.95, glide=-0.018,
                          pitch_relax=0.0008, rng=rng), 0.070, 0.95)
    # 极短金属轻击（无气流）：只给触感
    _mix(out, _transient(2400.0, 0.003, 1.2), 0.0, 0.12)
    out = _fdn_reverb(out, rt60=0.28, mix=0.06, seed=11)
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
    2–3.5 ms 软起音、极短金属音头（无气流）、音高微上滑。末音 fa（下属音）不解决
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
        velocity = max(0.8, min(1.2, 0.72 + 0.5 * gain))
        partials = []
        for ratio, amp, damp, stretch in CELESTA_MODES:
            amp = amp * rng.uniform(0.92, 1.08)
            partials.append((ratio * (1.0 + detune), amp * 0.56, damp, stretch))
            partials.append((ratio * (1.0 - detune), amp * 0.44, damp, stretch))
        tone = _modal_note(freq, length, partials, t60=tau * 6.907755,
                           attack=rng.uniform(0.002, 0.0035), velocity=velocity,
                           glide=0.006, pitch_relax=0.0008, rng=rng)
        _mix(out, tone, offset, gain)
        # 高八度闪光：少量清亮泛音，辅助清晰度
        sparkle = _modal_note(freq * 2.0, length, partials,
                              t60=tau * 0.8 * 6.907755, attack=0.002,
                              velocity=velocity * 1.05, glide=0.006,
                              pitch_relax=0.0, rng=rng)
        _mix(out, sparkle, offset, gain * 0.40)
        # 音头：极短金属点击（无气流），只留触感
        _mix(out, _transient(2600.0, 0.003, 1.1), offset,
             0.05 * gain * rng.uniform(0.7, 1.2))
    # FDN 小空间混响替代手工早期反射：更接近真实房间的指数衰减与扩散
    out = _fdn_reverb(out, rt60=0.45, mix=0.16, seed=53)
    # 40 ms 尾部收束：末音在 0.50 s 内平滑归零
    return _normalize(_dc_block(_fade_edges(out, 0.002, 0.040)), TARGET_LUFS['pause'])



def synth_graze():
    """擦弹：8 ms 精确网格上的金属双击（前击亮钉 + 后击降半档 + 短金属环 +
    235 Hz clunk + 5.6 kHz 尖响），硬门限 60 ms，无混响/无气流。

    参考原作擦弹 SE 的客观特征（仅测量，不取样）：100 ms、起音 <1 ms、半衰约
    8 ms、-20 dB 约 68 ms；频谱重心约 3.0 kHz，1–6 kHz 占能量约 57%、
    6–12 kHz 约 17%。本作按 45 ms 擦弹节流把时长收紧到 65 ms，只保留双击的
    节奏感与频段分配，不复制参考的长尾/噪声底。
    """
    total = _n(0.065)
    out = np.zeros(total)
    ping = _metal_hit(1700.0, 0.032, 0.0075, drive=2.6, inharm=(1.0, 2.2, 3.6))
    ping *= _step_env(0.032, 0.0002, 0.0055, 5)[:len(ping)]
    _mix_np(out, ping, 0.0, 1.0)
    tick = _metal_hit(2400.0, 0.018, 0.005, drive=2.2, inharm=(1.0, 2.2, 3.6))
    tick *= _step_env(0.018, 0.0002, 0.0035, 4)[:len(tick)]
    _mix_np(out, tick, 0.008, 0.72)
    ring = _metal_hit(1750.0, 0.055, 0.020, drive=1.5, inharm=(1.0, 2.2, 3.6))
    ring *= _step_env(0.055, 0.0003, 0.018, 6)[:len(ring)]
    _mix_np(out, ring, 0.0, 0.30)
    clunk = _metal_hit(235.0, 0.026, 0.006, drive=3.2, inharm=(1.0, 2.0, 3.0))
    clunk *= _step_env(0.026, 0.0003, 0.006, 4)[:len(clunk)]
    _mix_np(out, clunk, 0.0, 0.40)
    _mix_np(out, _transient(5600.0, 0.0018, 1.35), 0.0, 0.26)
    _mix_np(out, _bitcrush(_transient(2900.0, 0.004, 1.3), bits=5, hold=2),
            0.0075, 0.30)
    return _normalize(_dc_block(_gate(out, gate_s=0.060)), TARGET_LUFS['graze'])


def synth_shot_a():
    """自机弹 A：高频金属钉（3.6 kHz 非谐簇：1.83×/2.93×/4.2× 分音）+
    5.2 kHz FM 下坠 + 6.8/5.6/4.6 kHz 三连刻度（4 ms 网格）+ 10.5 kHz 极短
    尖响 + 185 Hz 硬削波 clunk；干声、70 ms 硬门限，无混响。

    参考原作自机射击 SE：双脉冲约 85 ms 间隔；频谱重心约 8.0 kHz，6–12 kHz
    占能量约 79%，1 kHz 以下几乎无能量。原作重心靠 8-bit 采样噪声推到 8 kHz；
    本作用非谐金属分音 + FM 在无气流噪声的前提下保留"高频为主"的清脆层次，
    目标 cAtk 取 4.5–6 kHz（略低于原作的噪声化重心），低频只留体感。
    """
    total = _n(0.075)
    out = np.zeros(total)
    modes = []
    for ratio, amp in ((1.0, 1.00), (1.83, 0.85), (2.93, 0.60), (4.20, 0.35)):
        modes.append((ratio, amp, 1.0 / (1.0 + 0.35 * (ratio - 1.0)), 0.0))
    clink = _modal_note(3600.0, 0.05, modes, t60=0.008 * 6.907755,
                        attack=0.0002, velocity=1.3, pitch_relax=0.0, rng=None)
    clink *= _step_env(0.05, 0.0002, 0.007, 6)[:len(clink)]
    _mix_np(out, _hard_clip(clink, 2.8), 0.0, 1.0)
    zap = _fm_note(5200.0, 0.04, ratio=1.5, index=2.2, attack=0.0008,
                   decay=0.007, glide=-0.35)
    zap *= _step_env(0.04, 0.0002, 0.007, 6)[:len(zap)]
    _mix_np(out, zap, 0.0, 0.50)
    for freq, offset, gain in ((6800.0, 0.000, 0.62), (5600.0, 0.004, 0.52),
                               (4600.0, 0.008, 0.44)):
        _mix_np(out, _hard_clip(_transient(freq, 0.004, 1.4), 2.4), offset, gain)
    _mix_np(out, _transient(10500.0, 0.0018, 1.35), 0.0, 0.55)
    clunk = _metal_hit(185.0, 0.03, 0.006, drive=3.6, inharm=(1.0, 2.0, 3.0))
    clunk *= _step_env(0.03, 0.0003, 0.006, 3)[:len(clunk)]
    _mix_np(out, clunk, 0.0, 0.16)
    return _normalize(_dc_block(_gate(out, gate_s=0.070)), TARGET_LUFS['shot-a'])


def synth_shot_b():
    """自机弹 B：与 A 交替播放的低亮变体——2.4 kHz 非谐金属钉（2.05×/3.3×/
    5.0× 分音）+ 3.4 kHz FM 下坠 + 5.2/4.3/3.6 kHz 三连刻度（5 ms 网格）+
    8.8 kHz 尖响 + 175 Hz 硬削波 clunk；干声、75 ms 硬门限。

    参考同一自机射击 SE 的频段分配，按"A/B 轮换可辨"把重心压低约 1.4 kHz：
    目标 cAtk 3.2–4.4 kHz，低频体感略多于 A，仍是金属脉冲而非闷响。
    """
    total = _n(0.080)
    out = np.zeros(total)
    modes = []
    for ratio, amp in ((1.0, 1.00), (2.05, 0.85), (3.30, 0.58), (5.00, 0.32)):
        modes.append((ratio, amp, 1.0 / (1.0 + 0.35 * (ratio - 1.0)), 0.0))
    clink = _modal_note(2400.0, 0.055, modes, t60=0.009 * 6.907755,
                        attack=0.0002, velocity=1.3, pitch_relax=0.0, rng=None)
    clink *= _step_env(0.055, 0.0002, 0.008, 6)[:len(clink)]
    _mix_np(out, _hard_clip(clink, 3.0), 0.0, 1.0)
    zap = _fm_note(3400.0, 0.045, ratio=2.0, index=2.8, attack=0.0008,
                   decay=0.009, glide=-0.45)
    zap *= _step_env(0.045, 0.0002, 0.009, 6)[:len(zap)]
    _mix_np(out, zap, 0.0, 0.55)
    for freq, offset, gain in ((5200.0, 0.000, 0.60), (4300.0, 0.005, 0.50),
                               (3600.0, 0.010, 0.42)):
        _mix_np(out, _hard_clip(_transient(freq, 0.004, 1.4), 2.4), offset, gain)
    _mix_np(out, _transient(8800.0, 0.0018, 1.3), 0.0, 0.48)
    clunk = _metal_hit(175.0, 0.035, 0.007, drive=4.0, inharm=(1.0, 2.0, 3.0))
    clunk *= _step_env(0.035, 0.0003, 0.007, 3)[:len(clunk)]
    _mix_np(out, clunk, 0.0, 0.28)
    return _normalize(_dc_block(_gate(out, gate_s=0.075)), TARGET_LUFS['shot-b'])


def synth_enemy_a():
    """敌弹 A（点弹/米弹）：3.3 kHz 金属 tink + 4.2 kHz FM 短叫 + 2.6 kHz
    拖尾金属环 + 8.2 kHz 尖响 + 340 Hz 小 clunk；57 ms 硬门限，无气流。

    参考原作敌机射击第 1 档（Shoot 1）：起音 <1 ms、频谱重心约 3.8 kHz；
    首 30 ms 的 3–6 kHz 占 43%、6–12 kHz 占 24%。本作取 3.3 kHz 金属钉，
    目标 cAtk 3.2–4.4 kHz，并用短环让尾段保持在 1.8–3.2 kHz。
    """
    total = _n(0.062)
    out = np.zeros(total)
    ping = _metal_hit(3300.0, 0.030, 0.005, drive=2.4)
    ping *= _step_env(0.030, 0.0002, 0.004, 4)[:len(ping)]
    _mix_np(out, ping, 0.0, 1.0)
    zap = _fm_note(4200.0, 0.028, ratio=1.6, index=1.8, attack=0.0006,
                   decay=0.008, glide=-0.35)
    zap *= _step_env(0.028, 0.0002, 0.005, 5)[:len(zap)]
    _mix_np(out, zap, 0.0, 0.45)
    ring = _metal_hit(2600.0, 0.040, 0.013, drive=1.6)
    ring *= _step_env(0.040, 0.0003, 0.012, 5)[:len(ring)]
    _mix_np(out, ring, 0.0, 0.26)
    _mix_np(out, _transient(8200.0, 0.0018, 1.35), 0.0, 0.55)
    clunk = _metal_hit(340.0, 0.022, 0.005, drive=3.0, inharm=(1.0, 2.0, 3.0))
    clunk *= _step_env(0.022, 0.0003, 0.005, 3)[:len(clunk)]
    _mix_np(out, clunk, 0.0, 0.22)
    return _normalize(_dc_block(_gate(out, gate_s=0.057)), TARGET_LUFS['enemy-a'])


def synth_enemy_b():
    """敌弹 B（中弹/符弹）：三级下行棘轮——2.5/1.95/1.5 kHz 金属点击按 5 ms
    精确网格、6-bit 位压缩（机械刻度感）+ 1.35 kHz 金属体 + 260 Hz clunk +
    6.2 kHz 尖响；75 ms 硬门限，无气流。

    参考原作敌机射击第 2 档（Shoot 2）：起音 <1 ms、频谱重心约 3.5 kHz、尾部
    重心降到约 1.0 kHz；首 30 ms 的 3–6 kHz 占 36%、1–3 kHz 占 33%。本作把它
    做成三级下行音高（锁扣/棘轮），尾部目标 0.9–1.8 kHz，与 enemy-a 档位可辨。
    """
    total = _n(0.080)
    out = np.zeros(total)
    for freq, onset, gain in ((2500.0, 0.000, 0.85), (1950.0, 0.005, 0.75),
                              (1500.0, 0.010, 0.65)):
        tick = _metal_hit(freq, 0.020, 0.005, drive=2.4)
        tick *= _step_env(0.020, 0.0002, 0.004, 4)[:len(tick)]
        _mix_np(out, _bitcrush(tick, bits=6, hold=2), onset, gain)
    body = _metal_hit(1350.0, 0.05, 0.010, drive=2.8)
    body *= _step_env(0.05, 0.0002, 0.008, 5)[:len(body)]
    _mix_np(out, body, 0.0, 0.55)
    clunk = _metal_hit(260.0, 0.035, 0.008, drive=3.2, inharm=(1.0, 2.0, 3.0))
    clunk *= _step_env(0.035, 0.0003, 0.007, 4)[:len(clunk)]
    _mix_np(out, clunk, 0.0, 0.45)
    _mix_np(out, _transient(6200.0, 0.0018, 1.3), 0.0, 0.30)
    return _normalize(_dc_block(_gate(out, gate_s=0.075)), TARGET_LUFS['enemy-b'])


def synth_enemy_c():
    """敌弹 C（大弹/激光）：700 Hz 金属体 + 320 Hz 低频 thump + 2.0/3.0 kHz
    硬击 + 1.8/1.4/1.05 kHz 三级下行刻度 + 7.2 kHz 尖响；120 ms 硬门限。

    参考原作敌机射击第 3 档（Shoot 3）：起音 <1 ms、频谱重心约 1.5 kHz；首
    30 ms 的 1–3 kHz 占 42%、0–1 kHz 约 47%，尾部重心仅约 0.3 kHz。本作保留
    "低而重"的频段分配，但用 0.7 kHz 金属体把尾部重心抬到 0.4–0.9 kHz，
    避免只留低频而显得过闷；120 ms 硬门限对齐敌弹 110 ms 节流。
    """
    total = _n(0.130)
    out = np.zeros(total)
    body = _metal_hit(700.0, 0.10, 0.026, drive=2.6)
    body *= _step_env(0.10, 0.0003, 0.020, 6)[:len(body)]
    _mix_np(out, body, 0.0, 0.46)
    thump = _metal_hit(320.0, 0.045, 0.012, drive=3.4, inharm=(1.0, 2.0, 3.0))
    thump *= _step_env(0.045, 0.0003, 0.010, 4)[:len(thump)]
    _mix_np(out, thump, 0.0, 0.26)
    strike = _metal_hit(2000.0, 0.045, 0.011, drive=2.6)
    strike *= _step_env(0.045, 0.0002, 0.009, 5)[:len(strike)]
    _mix_np(out, strike, 0.0, 0.78)
    top = _metal_hit(3000.0, 0.025, 0.007, drive=2.0)
    top *= _step_env(0.025, 0.0002, 0.006, 4)[:len(top)]
    _mix_np(out, top, 0.0, 0.36)
    for freq, offset, gain in ((1800.0, 0.000, 0.72), (1400.0, 0.012, 0.62),
                               (1050.0, 0.024, 0.52)):
        _mix_np(out, _bitcrush(_hard_clip(_transient(freq, 0.006, 1.35), 2.2),
                               bits=5, hold=2), offset, gain)
    _mix_np(out, _transient(7200.0, 0.0018, 1.3), 0.0, 0.42)
    return _normalize(_dc_block(_gate(out, gate_s=0.120)), TARGET_LUFS['enemy-c'])


BUILDERS = {
    'confirm': synth_confirm,
    'cancel': synth_cancel,
    'select': synth_select,
    'pause': synth_pause,
    'graze': synth_graze,
    'shot-a': synth_shot_a,
    'shot-b': synth_shot_b,
    'enemy-a': synth_enemy_a,
    'enemy-b': synth_enemy_b,
    'enemy-c': synth_enemy_c,
}

# ---------------------------------------------------------------------------
# WAV（16-bit PCM，内存）——"由 WAV 转换而来"的中间格式
# ---------------------------------------------------------------------------
def _quantize_channel(samples):
    x = _as_array(samples)
    return np.clip(np.round(x * 32767.0), -32768, 32767).astype(np.int16)


def to_wav_bytes(channels):
    """channels = [L, R]（np 数组）→ 16-bit 立体声内存 WAV。"""
    quantized = [_quantize_channel(ch) for ch in channels]
    count = len(quantized[0])
    interleaved = np.empty(count * len(quantized), dtype=np.int16)
    for index, channel in enumerate(quantized):
        interleaved[index::len(quantized)] = channel
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(len(quantized))
        w.setsampwidth(BITS // 8)
        w.setframerate(SR)
        w.writeframes(interleaved.tobytes())
    return buf.getvalue()


def wav_to_pcm(wav_bytes):
    """读回 WAV，返回交错 PCM（L,R,L,R...）整型列表。"""
    with wave.open(io.BytesIO(wav_bytes), 'rb') as w:
        if w.getsampwidth() != 2 or w.getframerate() != SR or w.getnchannels() not in (1, 2):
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


def encode_frame(channels, frame_index):
    count = len(channels)
    block = len(channels[0])
    header = bytearray()
    header += b'\xff\xf8'                 # sync + reserved 0 + fixed blocking
    header.append(0x7A)                    # block size code 0111, sample rate 1010 (48k)
    header.append((count - 1) << 4 | 0b100 << 1)   # 声道分配 + 16-bit + reserved
    header += _utf8_uint(frame_index)
    header += (block - 1).to_bytes(2, 'big')
    header.append(crc8(header))
    bw = BitWriter()
    for byte in header:
        bw.write(byte, 8)
    for channel in channels:
        _write_subframe(bw, channel)
    frame = bw.to_bytes()
    return frame + crc16(frame).to_bytes(2, 'big')


def encode_flac(channels):
    """channels = [L, R]（等长整型样本）→ 立体声原生 FLAC 字节流。"""
    count = len(channels)
    total = len(channels[0])
    if any(len(ch) != total for ch in channels):
        raise AssertionError('channel length mismatch')
    frames = []
    for start in range(0, total, BLOCK_SIZE):
        frames.append(encode_frame(
            [ch[start:start + BLOCK_SIZE] for ch in channels], len(frames)))
    sizes = [len(frame) for frame in frames]
    min_block = min(BLOCK_SIZE, total)
    max_block = BLOCK_SIZE if total >= BLOCK_SIZE else total
    info = BitWriter()
    info.write(min_block, 16)
    info.write(max_block, 16)
    info.write(min(sizes), 24)
    info.write(max(sizes), 24)
    info.write(SR, 20)
    info.write(count - 1, 3)     # channels - 1
    info.write(BITS - 1, 5)
    info.write(total, 36)
    interleaved = [value for i in range(total)
                   for value in (channels[ch][i] for ch in range(count))]
    md5 = hashlib.md5(struct.pack('<%dh' % len(interleaved), *interleaved)).digest()
    streaminfo = info.to_bytes() + md5
    if len(streaminfo) != 34:
        raise AssertionError('STREAMINFO must be 34 bytes')
    meta = bytes([0x80]) + len(streaminfo).to_bytes(3, 'big') + streaminfo
    return b'fLaC' + meta + b''.join(frames)

# ---------------------------------------------------------------------------
# FLAC 解码自检（仅覆盖本脚本生成的子帧类型）
# ---------------------------------------------------------------------------
def _decode_subframe(br, block_size):
    if br.read(1) != 0:
        raise AssertionError('bad subframe padding bit')
    sub_type = br.read(6)
    if br.read(1) != 0:
        raise AssertionError('unexpected wasted bits')
    if sub_type == 0b000000:
        return [br.read_signed(BITS)] * block_size
    if sub_type == 0b000001:
        return [br.read_signed(BITS) for _ in range(block_size)]
    if not (0b001000 <= sub_type <= 0b001100):
        raise AssertionError('unsupported subframe type %d' % sub_type)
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
    return samples


def _decode_frame(data, pos):
    start = pos
    if data[pos] != 0xFF or (data[pos + 1] & 0xFC) != 0xF8:
        raise AssertionError('bad frame sync at %d' % pos)
    if data[pos + 1] & 0x03:
        raise AssertionError('unexpected reserved/blocking bits')
    if data[pos + 3] & 0x01:
        raise AssertionError('unexpected reserved bit in channel/size byte')
    assignment = data[pos + 3] >> 4
    if assignment == 0:
        nch = 1
    elif assignment == 1:
        nch = 2
    else:
        raise AssertionError('unsupported channel assignment %d' % assignment)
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
    channel_samples = [_decode_subframe(br, block_size) for _ in range(nch)]
    footer = br.align()
    expected = int.from_bytes(data[footer:footer + 2], 'big')
    if crc16(data[start:footer]) != expected:
        raise AssertionError('frame CRC-16 mismatch')
    samples = []
    for i in range(block_size):
        for ch in range(nch):
            samples.append(channel_samples[ch][i])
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
def render_dry(name):
    samples = _as_array(BUILDERS[name]())
    if not np.all(np.isfinite(samples)):
        raise AssertionError(name + ': non-finite sample')
    return samples


def build_one(name, optimize_=True):
    """合成 → 感知目标反解 → 塑形/归一化 → 中/侧立体声化 → WAV → 立体声 FLAC。"""
    dry = render_dry(name)
    if optimize_:
        params, loss = _optimize_shaping(name, dry)
    else:
        params, loss = _params_from_vector(SHAPE_X0), 0.0
    mid = _normalize(_shape(dry, params), TARGET_LUFS[name])
    left, right = _stereoize(mid, STEREO_WIDTH[name])
    true_peak = _true_peak_dbtp(np.vstack([left, right]))
    if true_peak > TRUE_PEAK_CEILING_DBTP:
        scale = 10.0 ** ((TRUE_PEAK_CEILING_DBTP - true_peak) / 20.0)
        left *= scale
        right *= scale
    wav_bytes = to_wav_bytes([left, right])
    pcm = wav_to_pcm(wav_bytes)          # 真正走一遍 WAV 读取，确保中间格式合法
    flac_bytes = encode_flac([pcm[0::2], pcm[1::2]])
    return wav_bytes, pcm, flac_bytes, params, loss


def verify_one(name, wav_bytes, pcm, flac_bytes, path, params=None, loss=0.0):
    meta, decoded, frame_sizes = decode_flac(flac_bytes)
    if decoded != pcm:
        raise AssertionError(name + ': FLAC round-trip sample mismatch')
    md5 = hashlib.md5(struct.pack('<%dh' % len(pcm), *pcm)).digest()
    if meta['md5'] != md5:
        raise AssertionError(name + ': STREAMINFO MD5 mismatch')
    if meta['channels'] != 2:
        raise AssertionError(name + ': expected stereo FLAC')
    if meta['total'] != len(pcm) // 2 or meta['rate'] != SR:
        raise AssertionError(name + ': STREAMINFO total/rate mismatch')
    if meta['min_frame'] != min(frame_sizes) or meta['max_frame'] != max(frame_sizes):
        raise AssertionError(name + ': frame size metadata mismatch')
    stereo = _as_array([v / 32768.0 for v in pcm]).reshape(-1, 2).T
    left, right = stereo[0], stereo[1]
    lufs = _lufs((left + right) * 0.5)
    true_peak = _true_peak_dbtp(stereo)
    if true_peak > TRUE_PEAK_CEILING_DBTP + 0.05:
        raise AssertionError(name + ': true peak above ceiling %.2f dBTP' % true_peak)
    if max(abs(left[0]), abs(right[0]), abs(left[-1]), abs(right[-1])) > 2:
        raise AssertionError(name + ': edges not at silence')
    duration = left.size / SR
    if not (0.03 <= duration <= 1.4):
        raise AssertionError(name + ': duration out of range')
    if len(flac_bytes) > 200 * 1024:
        raise AssertionError(name + ': FLAC exceeds 200 KiB')
    desc = _descriptors((left + right) * 0.5)
    if TARGETS.get(name) and loss > 0.5:
        raise AssertionError(name + ': perceptual target not reached (loss=%.3f)' % loss)
    with open(path, 'wb') as fh:
        fh.write(flac_bytes)
    desc.update({
        'name': name, 'duration': duration, 'lufs': lufs, 'true_peak': true_peak,
        'loss': loss, 'params': params or {},
        'samples': len(pcm), 'wav_bytes': len(wav_bytes), 'flac_bytes': len(flac_bytes),
        'frames': len(frame_sizes), 'path': path,
    })
    return desc


def main(argv=None):
    parser = argparse.ArgumentParser(description='Build OWProject phase-1 UI SFX as FLAC.')
    parser.add_argument('--only', default='', help='comma separated subset: confirm,cancel,select,pause')
    parser.add_argument('--out', default=OUT_DIR, help='output directory')
    parser.add_argument('--analyze', action='store_true',
                        help='只打印感知描述子（不做优化、不写文件）')
    args = parser.parse_args(argv)
    names = [n.strip() for n in args.only.split(',') if n.strip()] or list(BUILDERS)
    unknown = [n for n in names if n not in BUILDERS]
    if unknown:
        parser.error('unknown sfx: ' + ', '.join(unknown))
    os.makedirs(args.out, exist_ok=True)
    header = ('%-8s %8s %10s %9s %11s %11s %9s %9s %9s %7s'
              % ('name', 'dur/s', 'TP/dBTP', 'LUFS', 'cAtk/Hz', 'cLate/Hz',
                 'flatness', 'attack/ms', 'rough', 'loss'))
    if args.analyze:
        print(header)
        for name in names:
            dry = render_dry(name)
            final = _normalize(_shape(dry, _params_from_vector(SHAPE_X0)), TARGET_LUFS[name])
            d = _descriptors(final)
            print('%-8s %8.3f %10.2f %9.2f %11.1f %11.1f %9.5f %9.2f %9.2e %7.2f' % (
                name, d['duration'] if 'duration' in d else len(final) / SR,
                d['true_peak'], d['loudness'], d['centroid_attack'], d['centroid_late'],
                d['flatness'], d['attack_ms'], d['roughness'], 0.0))
        return 0
    print(header)
    rows = []
    for name in names:
        wav_bytes, pcm, flac_bytes, params, loss = build_one(name)
        path = os.path.join(args.out, name + '.flac')
        row = verify_one(name, wav_bytes, pcm, flac_bytes, path, params, loss)
        rows.append(row)
        print('%-8s %8.3f %10.2f %9.2f %11.1f %11.1f %9.5f %9.2f %9.2e %7.2f' % (
            row['name'], row['duration'], row['true_peak'], row['lufs'],
            row['centroid_attack'], row['centroid_late'], row['flatness'],
            row['attack_ms'], row['roughness'], row['loss']))
    print('ok: %d file(s) → %s' % (len(rows), args.out))
    return 0


if __name__ == '__main__':
    sys.exit(main())


