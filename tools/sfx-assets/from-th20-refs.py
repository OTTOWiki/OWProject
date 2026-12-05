#!/usr/bin/env python3
# =============================================================================
# OWProject — 战斗音效重制：从 TH20 原作 SE 加工（切片/重采样/立体声/电平归一）
#
# 产物（assets/sfx/*.flac，48 kHz 立体声 16-bit）：
#   graze / shot-a / shot-b / enemy-a / enemy-b / enemy-c
#
# 参考素材为 TH20 原作 SE（版权归上海爱丽丝幻乐团，不随仓库分发）。
# 通过 --ref-dir 指定本地拆包目录；处理只做裁剪、重采样、去直流、淡入淡出、
# 中/侧立体声化与 BS.1770 电平归一，不加合成层。
#
# 运行：
#   python3 tools/sfx-assets/from-th20-refs.py --ref-dir ~/th20dat
# =============================================================================
from __future__ import annotations

import argparse
import importlib.util
import math
import os
import struct
import sys
import wave

import numpy as np
from scipy import signal as sps

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT_DIR = os.path.join(ROOT, 'assets', 'sfx')
BUILD_SFX = os.path.join(ROOT, 'tools', 'sfx-assets', 'build-sfx.py')


def _load_build_module():
    spec = importlib.util.spec_from_file_location('sfxbuild', BUILD_SFX)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


m = _load_build_module()

# 产物 → (源文件, 起点 s, 时长 s, 变调系数)
# 自机弹 B 由同一玩家弹源降速/降调得到；敌弹 A/B/C 对应 TH20 三种弹型 SE。
SOURCES = {
    'graze': ('se_graze.wav', 0.0, 0.100, 1.00),
    'shot-a': ('se_plst00.wav', 0.0, 0.090, 1.00),
    'shot-b': ('se_plst00.wav', 0.0, 0.090, 0.82),
    'enemy-a': ('se_tan00.wav', 0.0, 0.100, 1.00),
    'enemy-b': ('se_tan01.wav', 0.0, 0.100, 1.00),
    'enemy-c': ('se_tan02.wav', 0.0, 0.130, 1.00),
}

# 与现有游戏混音保持一致（K 加权短时 RMS 目标）
TARGET_LUFS = {
    'graze': -24.7,
    'shot-a': -24.2,
    'shot-b': -24.7,
    'enemy-a': -26.3,
    'enemy-b': -25.6,
    'enemy-c': -23.6,
}

STEREO_WIDTH = {
    'graze': 0.10, 'shot-a': 0.08, 'shot-b': 0.12,
    'enemy-a': 0.12, 'enemy-b': 0.16, 'enemy-c': 0.18,
}


def read_reference(path):
    with wave.open(path, 'rb') as w:
        channels = w.getnchannels()
        width = w.getsampwidth()
        rate = w.getframerate()
        raw = w.readframes(w.getnframes())
    if width == 1:
        data = np.frombuffer(raw, dtype=np.uint8).astype(np.float64)
        data = (data - 128.0) / 128.0
    elif width == 2:
        data = np.frombuffer(raw, dtype='<i2').astype(np.float64) / 32768.0
    elif width == 4:
        data = np.frombuffer(raw, dtype='<i4').astype(np.float64) / 2147483648.0
    else:
        raise ValueError('unsupported sample width %d: %s' % (width, path))
    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)
    if data.size == 0:
        raise ValueError('empty wav: ' + path)
    return data, rate


def _resample(x, src_rate, dst_rate):
    if src_rate == dst_rate:
        return x
    g = math.gcd(int(src_rate), int(dst_rate))
    return sps.resample_poly(x, dst_rate // g, src_rate // g)


def _fade(x, fade_in=0.001, fade_out=0.008, sr=48000):
    y = np.array(x, dtype=np.float64)
    for count, edge in ((min(len(y), int(fade_in * sr)), 'in'),
                        (min(len(y), int(fade_out * sr)), 'out')):
        if count <= 1:
            continue
        ramp = 0.5 - 0.5 * np.cos(np.pi * np.arange(count) / (count - 1))
        if edge == 'in':
            y[:count] *= ramp
        else:
            y[-count:] *= ramp[::-1]
    return y


def process(key, ref_dir):
    filename, start, duration, pitch = SOURCES[key]
    src_path = os.path.join(ref_dir, filename)
    if not os.path.isfile(src_path):
        raise FileNotFoundError(src_path)
    x, rate = read_reference(src_path)
    x = x - float(np.mean(x))
    x = _resample(x, rate, 48000)
    if abs(pitch - 1.0) > 1e-6:
        factor = int(round(1000 / pitch))
        x = sps.resample_poly(x, factor, 1000)
    start_n = int(round(start * 48000))
    count = int(round(duration * 48000))
    segment = x[start_n:start_n + count]
    if segment.size < count:
        segment = np.pad(segment, (0, count - segment.size))
    segment = _fade(segment)
    mid = m._normalize(segment, TARGET_LUFS[key])
    left, right = m._stereoize(mid, STEREO_WIDTH[key])
    true_peak = m._true_peak_dbtp(np.vstack([left, right]))
    if true_peak > m.TRUE_PEAK_CEILING_DBTP:
        scale = 10.0 ** ((m.TRUE_PEAK_CEILING_DBTP - true_peak) / 20.0)
        left *= scale
        right *= scale
    wav_bytes = m.to_wav_bytes([left, right])
    pcm = m.wav_to_pcm(wav_bytes)
    flac_bytes = m.encode_flac([pcm[0::2], pcm[1::2]])
    return flac_bytes, pcm, filename


def verify(key, flac_bytes, pcm, filename, path):
    meta, decoded, frame_sizes = m.decode_flac(flac_bytes)
    if decoded != pcm:
        raise AssertionError(key + ': FLAC round-trip mismatch')
    if meta['channels'] != 2 or meta['rate'] != 48000:
        raise AssertionError(key + ': expected 48 kHz stereo FLAC')
    stereo = m._as_array([v / 32768.0 for v in pcm]).reshape(-1, 2).T
    mid = (stereo[0] + stereo[1]) * 0.5
    lufs = m._lufs(mid)
    true_peak = m._true_peak_dbtp(stereo)
    if true_peak > m.TRUE_PEAK_CEILING_DBTP + 0.05:
        raise AssertionError(key + ': true peak above ceiling')
    with open(path, 'wb') as handle:
        handle.write(flac_bytes)
    return {
        'key': key, 'source': filename, 'duration': mid.size / 48000,
        'lufs': lufs, 'true_peak': true_peak, 'bytes': len(flac_bytes),
        'frames': len(frame_sizes),
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description='Process TH20 reference SE into game SFX FLACs.')
    parser.add_argument('--ref-dir', required=True, help='directory with TH20 se_*.wav files')
    parser.add_argument('--only', default='', help='comma separated subset')
    parser.add_argument('--out', default=OUT_DIR)
    args = parser.parse_args(argv)
    names = [n.strip() for n in args.only.split(',') if n.strip()] or list(SOURCES)
    unknown = [n for n in names if n not in SOURCES]
    if unknown:
        parser.error('unknown sfx: ' + ', '.join(unknown))
    os.makedirs(args.out, exist_ok=True)
    print('%-8s %-14s %8s %10s %8s %9s' % (
        'name', 'source', 'dur/s', 'TP/dBTP', 'LUFS', 'FLAC/B'))
    rows = []
    for key in names:
        flac_bytes, pcm, filename = process(key, args.ref_dir)
        path = os.path.join(args.out, key + '.flac')
        row = verify(key, flac_bytes, pcm, filename, path)
        rows.append(row)
        print('%-8s %-14s %8.3f %10.2f %8.2f %9d' % (
            row['key'], row['source'], row['duration'], row['true_peak'],
            row['lufs'], row['bytes']))
    print('ok: %d file(s) → %s' % (len(rows), args.out))
    return 0


if __name__ == '__main__':
    sys.exit(main())
