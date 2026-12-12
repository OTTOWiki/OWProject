#!/usr/bin/env python3
# =============================================================================
# OWProject — 界面与战斗音效（assets/sfx/*.flac，48 kHz 立体声 16-bit）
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
import os
import struct
import sys

# runpy / importlib 直接加载带连字符的入口时，不会自动添加脚本目录。
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    from sfx_codec import SR, decode_flac, encode_flac, to_wav_bytes, wav_to_pcm
    from sfx_synthesis import (
        BUILDERS, TARGETS, TRUE_PEAK_CEILING_DBTP, _as_array, _descriptors,
        _lufs, _true_peak_dbtp, analyze, master, render_dry,
    )
finally:
    sys.path.pop(0)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT_DIR = os.path.join(ROOT, 'assets', 'sfx')


def build_one(name, optimize_=True):
    """合成 → 感知目标反解 → 塑形/归一化 → 中/侧立体声化 → WAV → 立体声 FLAC。"""
    left, right, params, loss = master(name, render_dry(name), optimize_)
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
            d = analyze(name, render_dry(name))
            print('%-8s %8.3f %10.2f %9.2f %11.1f %11.1f %9.5f %9.2f %9.2e %7.2f' % (
                name, d['duration'],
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
