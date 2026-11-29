#!/usr/bin/env python3
# =============================================================================
# OWProject — 弹幕写实/超写实贴图构建（numpy + PIL → AVIF）
#
# 产物（assets/bullets/，AVIF sRGB+alpha，straight alpha）：
#   <type>.avif     灰度弹体（R=G=B），运行时 body × 弹色（multiply）
#   <type>-hi.avif  灰度高光/自发光层，运行时 hi × 高光色（screen）
#   talisman-seal.avif  唯一彩色叠加层（朱印，不参与 tint）
#   halo.avif       通用写实散景光晕（灰度 + alpha，满幅径向衰减）
#
# 素材：只用 Public Domain / CC0（清单与许可证证据见 sources.json /
#       fetch-sources.sh）。源图在 .scratch/bullet-assets/sources/（不入库），
#       中间产物在 .scratch/bullet-assets/work/（不入库）。
# 审查图：.local-evidence/bullet-art/contact-sheet.png
#        （深色底，按 js/draw/bulletArt.js 合成链路模拟：halo×弹色 → body×弹色
#         → seal（不 tint）→ hi screen；每类 3 色 × 实际显示尺寸 1x + 4x）
#
# 运行：python3 tools/bullet-assets/build-bullets.py
#       python3 tools/bullet-assets/build-bullets.py --skip-encode  # 只出审查图
#       python3 tools/bullet-assets/build-bullets.py --only dot,large
# =============================================================================
from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, '.scratch/bullet-assets/sources')
WORK = os.path.join(ROOT, '.scratch/bullet-assets/work')
OUT = os.path.join(ROOT, 'assets/bullets')
EVID = os.path.join(ROOT, '.local-evidence/bullet-art')

# 与 js/draw/bulletArt.js 一致：显示尺寸（逻辑 px）与内部合成倍率
SS = 3
VISUAL = {
    'dot': {'w': 12, 'h': 12, 'halo': 30},
    'rice': {'w': 9, 'h': 18, 'halo': 32},
    'talisman': {'w': 13, 'h': 24, 'halo': 34},
    'medium': {'w': 22, 'h': 22, 'halo': 42},
    'large': {'w': 40, 'h': 40, 'halo': 76},
    'shot': {'w': 12, 'h': 26, 'halo': 34},
    'option': {'w': 16, 'h': 16, 'halo': 32},
    'bomb': {'w': 50, 'h': 50, 'halo': 96},
}
CANVAS = {
    'dot': (96, 96), 'rice': (128, 256), 'talisman': (160, 288),
    'medium': (128, 128), 'large': (224, 224), 'laser': (160, 640),
    'shot': (128, 288), 'option': (96, 96), 'bomb': (320, 320),
    'halo': (256, 256),
}
LASER_LEN = 160          # 审查图里激光代表长度（逻辑 px）
LASER_DISPLAY_W = 20     # 与 bulletArt.js laserVisualWidth() 一致（逻辑 px）
MAX_FILE_KB = 120
MAX_TOTAL_KB = 1600
BODY_MEAN_LO, BODY_MEAN_HI = 0.55, 0.80   # lead 实测修正：body 明度决定 tint 亮度

# 审查图配色（游戏内 6 色族：粉/天蓝/紫/金/绿/红）
PALETTE = [
    ('pink', (0.976, 0.541, 0.796)),    # #f98acb
    ('sky', (0.435, 0.812, 0.980)),     # #6fcffa
    ('violet', (0.729, 0.478, 0.969)),  # #ba7af7
    ('gold', (0.984, 0.749, 0.141)),    # #fbbf24
    ('green', (0.400, 0.910, 0.510)),   # #66e882
    ('red', (0.980, 0.435, 0.435)),     # #fa6f6f
]


# =============================================================================
# 基础工具
# =============================================================================
def clip01(a):
    return np.clip(a, 0.0, 1.0)


def lum(rgb):
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def _box_blur(a, r):
    """可分离盒式模糊（cumsum，边界 clamp）。r 为半径像素。"""
    if r < 0.5:
        return a
    k = int(round(r))
    out = a
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (k + 1, k)
        p = np.pad(out, pad, mode='edge')
        cs = np.cumsum(p, axis=axis, dtype=np.float64)
        n = out.shape[axis]
        if axis == 0:
            out = ((cs[2 * k + 1:2 * k + 1 + n] - cs[:n]) / (2 * k + 1))
        else:
            out = ((cs[:, 2 * k + 1:2 * k + 1 + n] - cs[:, :n]) / (2 * k + 1))
        out = out.astype(np.float32)
    return out


def _box_blur_axis(a, r, axis):
    if r < 0.5:
        return a
    k = int(round(r))
    pad = [(0, 0), (0, 0)]
    pad[axis] = (k + 1, k)
    p = np.pad(a, pad, mode='edge')
    cs = np.cumsum(p, axis=axis, dtype=np.float64)
    n = a.shape[axis]
    if axis == 0:
        return ((cs[2 * k + 1:2 * k + 1 + n] - cs[:n]) / (2 * k + 1)).astype(np.float32)
    return ((cs[:, 2 * k + 1:2 * k + 1 + n] - cs[:, :n]) / (2 * k + 1)).astype(np.float32)


def blur_xy(a, rx, ry):
    """各向异性高斯近似模糊（3 次盒模糊；laser 纵向拉丝用）。"""
    out = a
    for _ in range(3):
        if rx > 0.4:
            out = _box_blur_axis(out, max(0.6, rx * 0.62), 1)
        if ry > 0.4:
            out = _box_blur_axis(out, max(0.6, ry * 0.62), 0)
    return out


def blur(a, radius):
    """float 单通道高斯近似模糊（3 次盒模糊）。"""
    if radius <= 0.4:
        return a
    r = max(0.6, radius * 0.62)
    out = a
    for _ in range(3):
        out = _box_blur(out, r)
    return out


def resize_f(a, w, h, resample=Image.LANCZOS):
    """float 单通道 resize（各通道独立调用；RGBA 用 premul 版本）。"""
    im = Image.fromarray(np.clip(a, 0, 1).astype(np.float32), mode='F')
    return np.asarray(im.resize((int(w), int(h)), resample)).astype(np.float32)


def load_img(key, size=None):
    """按 sources.json 的 local 读取源图为 float RGB (0..1)。"""
    man = _manifest()
    local = next(s['local'] for s in man['sources'] if s['key'] == key)
    im = Image.open(os.path.join(ROOT, local)).convert('RGB')
    if size:
        im = im.resize(size, Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255.0


_MANIFEST = None


def _manifest():
    global _MANIFEST
    if _MANIFEST is None:
        with open(os.path.join(ROOT, 'tools/bullet-assets/sources.json'),
                  encoding='utf-8') as f:
            _MANIFEST = json.load(f)
    return _MANIFEST


_CACHE = {}


def cached(key, fn):
    if key not in _CACHE:
        _CACHE[key] = fn()
    return _CACHE[key]


def norm01(a, lo=None, hi=None):
    if lo is None:
        lo = float(np.percentile(a, 2))
    if hi is None:
        hi = float(np.percentile(a, 98))
    return clip01((a - lo) / max(hi - lo, 1e-4))


def smoothstep(e0, e1, x):
    """e0→e1 平滑过渡（允许 e0>e1 表示反向）。"""
    den = e1 - e0
    if abs(den) < 1e-6:
        return (x >= e0).astype(np.float32)
    t = clip01((x - e0) / den)
    return t * t * (3 - 2 * t)


def gauss(x, y, cx, cy, sx, sy, rot=0.0):
    ca, sa = math.cos(rot), math.sin(rot)
    dx, dy = x - cx, y - cy
    u = ca * dx + sa * dy
    v = -sa * dx + ca * dy
    return np.exp(-0.5 * ((u / sx) ** 2 + (v / sy) ** 2))


def soft_rect(u, v, hw, hh, soft):
    """软边矩形（局部坐标），1=内，0=外。"""
    return (smoothstep(hw + soft, hw - soft, np.abs(u)) *
            smoothstep(hh + soft, hh - soft, np.abs(v)))


def fbm(h, w, seed, octaves=5, persistence=0.55, base=4):
    """分形值噪声 0..1（随机格点 + 双三次上采样）。"""
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp = 1.0
    total = 0.0
    for o in range(octaves):
        res = base * (2 ** o)
        g = rng.random((res, res)).astype(np.float32)
        up = np.asarray(Image.fromarray(g, mode='F').resize(
            (w, h), Image.BICUBIC)).astype(np.float32)
        out += up * amp
        total += amp
        amp *= persistence
    return out / total


def sample(img, u, v):
    """双线性采样：u,v ∈ [0,1]（超界 clamp）。"""
    h, w = img.shape[:2]
    x = np.clip(u * (w - 1), 0, w - 1)
    y = np.clip(v * (h - 1), 0, h - 1)
    x0 = np.floor(x).astype(np.int32)
    y0 = np.floor(y).astype(np.int32)
    x1 = np.minimum(x0 + 1, w - 1)
    y1 = np.minimum(y0 + 1, h - 1)
    fx = (x - x0)[..., None] if img.ndim == 3 else (x - x0)
    fy = (y - y0)[..., None] if img.ndim == 3 else (y - y0)
    a = img[y0, x0]
    b = img[y0, x1]
    c = img[y1, x0]
    d = img[y1, x1]
    return (a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) +
            c * (1 - fx) * fy + d * fx * fy)


def grid(n, m=3.0):
    """像素中心坐标 → 归一化圆盘坐标（silhouette 半径恰在 m px 边距）。"""
    c = (n - 1) / 2.0
    rad = c - m
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    dx = (xx - c) / rad
    dy = (yy - c) / rad
    r = np.hypot(dx, dy)
    return dx, dy, r, rad


def gray_rgba(gray, alpha):
    g = gray if gray.ndim == 3 else np.dstack([gray, gray, gray])
    return np.dstack([g[..., 0], g[..., 1], g[..., 2], alpha])


def disc_alpha(r, rad):
    """圆盘轮廓 AA（1.2px 过渡）。"""
    return clip01((1.0 - r) * rad / 1.2)


def save_layer(gray, alpha, path):
    """灰度+alpha → RGBA PNG（straight alpha，R=G=B）。

    全透明像素 RGB 清零：straight alpha 下透明区残留亮色会在二次缩放/合成时
    变成脏边（浏览器解码后虽然会 premultiply，但素材本身应保持干净）。
    """
    a = (clip01(alpha) * 255.0 + 0.5).astype(np.uint8)
    g = (clip01(gray) * 255.0 + 0.5).astype(np.uint8)
    g = np.where(a > 1, g, 0).astype(np.uint8)   # α≤1/255 视为全透明（AV1 alpha 量化会归零）
    rgba = np.dstack([g, g, g, a])
    Image.fromarray(rgba, 'RGBA').save(path)


def save_rgba_img(rgba, path):
    u8 = (clip01(rgba) * 255.0 + 0.5).astype(np.uint8)
    u8[..., 3][u8[..., 3] == 0] = 0
    u8[..., :3] = np.where(u8[..., 3:4] > 1, u8[..., :3], 0)
    Image.fromarray(u8, 'RGBA').save(path)


# ----- premultiplied resize（模拟 canvas drawImage 的 alpha 处理） -----
def resize_rgba(rgba, w, h, resample=None):
    """straight RGBA → premultiplied resize → straight（预乘只发生一次）。

    输入必须是 straight；Pillow 在 premultiplied 域缩放后只做一次 unpremultiply，
    避免先直通缩放再除 alpha 造成边缘暗边。下采样用 area（BOX）近似 Chromium
    drawImage 的盒式/多项式过滤；上采样用双线性。
    """
    w, h = max(1, int(round(w))), max(1, int(round(h)))
    if resample is None:
        resample = (Image.BOX if (w <= rgba.shape[1] and h <= rgba.shape[0])
                    else Image.BILINEAR)
    prem = rgba.copy()
    prem[..., :3] *= prem[..., 3:4]
    u8 = (np.clip(prem, 0, 1) * 255.0 + 0.5).astype(np.uint8)
    im = Image.fromarray(u8, 'RGBA').resize((w, h), resample)
    out = np.asarray(im).astype(np.float32) / 255.0
    a = out[..., 3:4]
    out[..., :3] = np.where(a > 1e-5, out[..., :3] / np.maximum(a, 1e-5), 0)
    return out


# ----- 来源纹理 -----
def env_lum(key, size=1400, crop=None):
    """星云环境图 → 归一化亮度贴图（可裁方形区域）。"""
    rgb = load_img(key)
    if crop:
        x0, y0, x1, y1 = crop
        rgb = rgb[y0:y1, x0:x1]
    h, w = rgb.shape[:2]
    side = min(h, w)
    # 取中心方形（或指定 crop 后中心）
    y0 = (h - side) // 2
    x0 = (w - side) // 2
    rgb = rgb[y0:y0 + side, x0:x0 + side]
    l = lum(rgb)
    l = norm01(l, float(np.percentile(l, 1)), float(np.percentile(l, 99)))
    return resize_f(l, size, size)


def bokeh_lum(size=1024):
    rgb = load_img('bokeh-color')
    l = norm01(lum(rgb), float(np.percentile(lum(rgb), 20)),
               float(np.percentile(lum(rgb), 99.7)))
    return resize_f(l, size, size)


def stars_mask(size=1024):
    """星点亮度（高亮保留，>阈值）。"""
    l = env_lum('stars-omega', size)
    pts = clip01((l - 0.72) / 0.25) ** 1.5
    return pts


def sparkle_lum(size=1200):
    rgb = load_img('sparkler')
    l = lum(rgb)
    p99 = float(np.percentile(l, 99.9))
    return resize_f(clip01((l - p99 * 0.45) / max(p99 * 0.55, 1e-4)), size, size)


def streak_lum(size=(1600, 1100)):
    rgb = load_img('lightpainting')
    l = lum(rgb)
    l = norm01(l, float(np.percentile(l, 55)), float(np.percentile(l, 99.9)))
    return resize_f(l, size[0], size[1])


def paper_base(size, seed=3):
    """和纸基底：老化纤维 + 斑点 + 皱褶（Met 纸本水墨空白区）。"""
    n_w, n_h = size
    met = load_img('paper-washi')
    # 空白纸区（画面左侧大面积留白），保留纤维/霉斑
    h, w = met.shape[:2]
    crop = met[int(h * 0.30):int(h * 0.62), int(w * 0.10):int(w * 0.44)]
    base = lum(crop)
    base = resize_f(norm01(base, *np.percentile(base, [1, 99]).tolist()),
                    n_w, n_h)
    # 大尺度明暗（纸张不均匀）
    low = blur(base, n_w * 0.06)
    base = 0.62 + 0.38 * base
    base *= 0.90 + 0.20 * norm01(low)
    # 纸纤维高频（Commons 纸纹理）
    fiber = lum(load_img('paper-texture'))
    fiber = resize_f(norm01(fiber, *np.percentile(fiber, [30, 99.5]).tolist()),
                     n_w, n_h)
    base *= 0.88 + 0.26 * (fiber - 0.5)
    # 皱褶：长条软阴影 + 高光
    yy, xx = np.mgrid[0:n_h, 0:n_w].astype(np.float32) / max(n_w, n_h)
    creases = np.zeros((n_h, n_w), np.float32)
    for (kx, ky, ph, amp, wdt) in [
            (2.2, 1.0, 0.4, 1.00, 0.012), (1.2, -1.7, 2.1, 0.75, 0.009),
            (3.4, 2.6, 1.2, 0.55, 0.008), (0.7, 2.9, 3.0, 0.45, 0.010)]:
        d = np.abs(np.sin(xx * kx * 3.1 + yy * ky * 2.7 + ph))
        creases += amp * np.exp(-((d / wdt) ** 2)) * smoothstep(
            0.0, 0.4, fbm(n_h, n_w, seed + int(ph * 10), 3))
    base *= 0.82 + 0.30 * creases
    # 斑点（霉斑）：极稀疏深色小点
    spots = clip01((fbm(n_h, n_w, seed + 7, 6) - 0.80) / 0.14) ** 2
    base *= 1.0 - 0.45 * blur(spots, 1.2)
    return clip01(base)


def ink_from_calligraphy(w, h, seed=2):
    """真实毛笔墨书 → 灰度 ink（1=墨浓），取自月山道宗行草书卷。"""
    cal = load_img('calligraphy')
    cal_l = lum(cal)
    # 整卷最浓的几列：先粗定位墨迹列，再取一列做竖排经文
    dark = (cal_l < 0.34).astype(np.float32)
    colsum = dark.sum(0)
    # 卷面局部：筛掉装裱暗带，取行区间内
    row_lo, row_hi = 300, 1860
    colsum = dark[row_lo:row_hi].sum(0)
    # 找宽度 >=60px 且墨量高的连续列段
    segs = []
    on = False
    for i, v in enumerate(colsum > 12):
        if v and not on:
            st, on = i, True
        elif not v and on:
            if i - st >= 48:
                segs.append((st, i))
            on = False
    if on and len(colsum) - st >= 48:
        segs.append((st, len(colsum)))
    # 按墨量排序取最优列
    segs.sort(key=lambda s: -colsum[s[0]:s[1]].sum())
    x0, x1 = segs[0]
    pad = 8
    x0, x1 = max(0, x0 - pad), min(cal.shape[1], x1 + pad)
    strip = cal_l[row_lo:row_hi, x0:x1]
    strip = strip[int(strip.shape[0] * 0.03):int(strip.shape[0] * 0.97)]
    # 纸局部分离：除以大尺度纸亮度，再取暗度
    paper = blur(strip, max(8, strip.shape[1] * 0.25))
    ink = clip01((paper - strip) / np.maximum(paper - 0.08, 1e-3))
    ink = clip01((ink - 0.18) / 0.62) ** 0.85
    ink = resize_f(ink, w, h)
    return ink


# =============================================================================
# 球类：玻璃/水晶球（dot / medium / large / bomb / option）
# =============================================================================
def build_orb(size, variant='medium', seed=11):
    """玻璃/水晶球：球透镜折射星云 + 真实微距摄影式高光/边缘/焦散。

    观感依据：真玻璃球微距摄影的三件套 —— 太阳/柔光箱镜面高光、玻璃壳
    菲涅尔亮边 + 内侧暗环、底部透射焦散；内部用星云照片做球透镜折射内容
    （中心放大、边缘压缩），而不是放射状花纹。
    """
    n = size
    dx, dy, r, rad = grid(n, m=3.0)
    alpha = disc_alpha(r, rad)
    z = np.sqrt(clip01(1.0 - r * r))
    ang = np.arctan2(dy, dx)
    warpn = fbm(n, n, seed, 5) - 0.5
    warp2 = fbm(n, n, seed + 31, 5) - 0.5

    # 各弹种观感差异
    P = {
        'dot':    dict(core=0.62, limb=0.22, rim=0.85, sun=1.00, sb=0.72, glow=0.55, det=0.5, hicore=0.42),
        'option': dict(core=0.56, limb=0.34, rim=0.90, sun=0.95, sb=0.55, glow=0.60, det=0.7, hicore=0.50),
        'medium': dict(core=0.52, limb=0.58, rim=0.95, sun=0.90, sb=0.75, glow=0.85, det=1.0, hicore=0.78),
        'large':  dict(core=0.46, limb=0.66, rim=1.00, sun=0.85, sb=0.85, glow=0.85, det=1.3, hicore=0.90),
        'bomb':   dict(core=0.38, limb=0.72, rim=1.00, sun=0.68, sb=0.60, glow=0.92, det=1.6, hicore=1.00),
    }[variant]

    envA = cached('env-carina', lambda: env_lum('nebula-carina', 1400))
    envB = cached('env-orion', lambda: env_lum('nebula-orion', 1400))

    # ---- 1) 球透镜内部：星云照片（旋转/微畸变的平铺映射，避免放射状花纹）----
    #     真实玻璃球里是「背景的一幅倒像」，因此内部有亮脊 + 暗尘带 + 明确层次，
    #     而不是一圈圈同心发光。
    th = 0.55 + 0.35 * warp2
    ca, sa = np.cos(th), np.sin(th)
    ux = ca * dx - sa * dy
    uy = sa * dx + ca * dy
    u = 0.5 + 0.44 * ux + 0.045 * warpn
    v = 0.5 + 0.42 * uy + 0.045 * warp2
    gas = sample(envA, u, v)
    th2 = -0.95 + 0.30 * warpn
    ca2, sa2 = np.cos(th2), np.sin(th2)
    u2 = 0.5 + 0.40 * (ca2 * dx - sa2 * dy) + 0.05 * warp2
    v2 = 0.5 + 0.38 * (sa2 * dx + ca2 * dy) - 0.05 * warpn
    gas2 = sample(envB, u2, v2)
    gas = clip01(0.58 * gas + 0.42 * gas2)
    # 强对比 HDR 化：亮脊压亮、尘带压暗，保留星云层次
    gas = clip01((gas - 0.20) / 0.66) ** 0.80
    # 局部锐化（玻璃球里的折射像有明确细节，不是一团奶白）
    gas = clip01(gas + 0.9 * (gas - blur(gas, max(1.2, n * 0.006))))
    gas = clip01(0.5 + (gas - 0.5) * (1.45 if variant in ('medium', 'large', 'bomb') else 1.0))
    gas = clip01(gas * (0.66 + 0.46 * norm01(warpn * 0.5 + 0.5)))
    # 中心亮核（发光弹幕需要中心白热）
    core = np.exp(-(r / P['core']) ** 1.6)
    trans = 0.55 + 0.45 * z ** 0.60
    gas = 0.26 + 0.74 * gas          # 内部材质底子（暗尘带允许压暗，避免奶白）
    body = gas * trans * 0.82 + P['glow'] * 0.34 * core * (0.5 + 0.5 * z)

    # ---- 2) 玻璃壳：内侧暗环 + 菲涅尔亮边（宽度按在游戏内可见设计）----
    body *= 1.0 - P['limb'] * np.exp(-((r - 0.87) / 0.080) ** 2)
    rim = np.exp(-((r - 0.972) / 0.042) ** 2)
    # 真实玻璃球：光从左上来 → 对侧（右下）边缘全反射最亮，左上边缘较弱
    rim_light = (0.08 +
                 0.62 * clip01(0.22 + dx * 0.58 + dy * 0.48) ** 1.5 +
                 0.30 * clip01(0.30 - dx * 0.45 - dy * 0.40) ** 1.8)
    body += P['rim'] * 0.92 * rim * rim_light
    fres = clip01((r - 0.55) / 0.45) ** 2.2
    body += 0.20 * fres * (0.35 + 0.65 * z)

    # ---- 3) 主高光：柔和光箱反射 + 锐利太阳高光（+ 轻微镜头泛光）----
    rot = -0.72
    c3, s3 = math.cos(rot), math.sin(rot)
    lx, ly = dx + 0.36, dy + 0.33
    uu = c3 * lx + s3 * ly
    vv = -s3 * lx + c3 * ly
    softbox = soft_rect(uu, vv, 0.15, 0.105, 0.050) * P['sb']
    sun = gauss(dx, dy, -0.40, -0.36, 0.072, 0.068) * P['sun']
    sun_hot = gauss(dx, dy, -0.41, -0.37, 0.026, 0.024) * P['sun']
    pin = gauss(dx, dy, 0.55, -0.50, 0.020, 0.017) * P['sun'] * 0.9
    pin2 = gauss(dx, dy, -0.60, -0.18, 0.014, 0.012) * P['sun'] * 0.8
    # 右缘/下缘的小反射高光（第二光源）
    rim_refl = (gauss(dx, dy, 0.74, -0.30, 0.075, 0.12, rot=0.55) * 0.45 +
                gauss(dx, dy, 0.28, 0.80, 0.14, 0.06) * 0.25) * fres
    hilights = softbox + sun + sun_hot + pin + pin2 + rim_refl
    body += hilights
    body += 0.16 * blur(hilights, max(1.2, n * 0.028))   # 镜头 bloom

    # ---- 4) 底部透射焦散 ----
    caustic = (gauss(dx, dy, 0.04, 0.62, 0.30, 0.16) * 0.34 +
               gauss(dx, dy, 0.00, 0.80, 0.14, 0.09) * 0.38)
    body += caustic * (0.55 + 0.45 * z)

    # ---- 5) 内部微气泡（玻璃瑕疵：亮环 + 暗心）----
    bubbles = np.zeros((n, n), np.float32)
    rng = np.random.default_rng(seed + 101)
    nb = {'dot': 3, 'option': 4, 'medium': 6, 'large': 9, 'bomb': 7}[variant]
    for _ in range(nb):
        a0 = rng.uniform(0, math.tau)
        rr0 = rng.uniform(0.12, 0.70)
        bx, by = rr0 * math.cos(a0), rr0 * math.sin(a0)
        br = rng.uniform(0.010, 0.038)
        dist = np.hypot(dx - bx, dy - by)
        bubbles += np.exp(-((dist - br) / (br * 0.40)) ** 2) * rng.uniform(0.25, 0.55)
        body -= np.exp(-(dist / (br * 0.9)) ** 2) * 0.08
    body += bubbles

    # ---- 6) 内部星点（真实星团微光 + 少量 4 芒星）----
    pts = cached('stars900', lambda: stars_mask(900))
    stars = np.zeros((n, n), np.float32)
    rng = np.random.default_rng(seed + 202)
    bright = np.argwhere(pts > 0.55)
    if len(bright):
        sel = bright[rng.choice(len(bright), min(len(bright), 22), replace=False)]
        for (sy, sx) in sel:
            a0 = rng.uniform(0, math.tau)
            rr0 = rng.uniform(0.05, 0.82)
            px, py = rr0 * math.cos(a0), rr0 * math.sin(a0)
            b = rng.uniform(0.35, 1.0)
            s0 = rng.uniform(0.006, 0.016)
            stars += np.exp(-(((dx - px) ** 2 + (dy - py) ** 2) / (s0 * s0))) * b
            if b > 0.9:
                stars += 0.30 * (np.exp(-((dx - px) ** 2 / (s0 * 8) ** 2)) +
                                 np.exp(-((dy - py) ** 2 / (s0 * 8) ** 2))) *                     np.exp(-(((dx - px) ** 2 + (dy - py) ** 2) / (s0 * 5) ** 2))
    body += stars * 0.45 * P['det'] * (0.35 + 0.65 * z)

    # ---- 7) 表面映出的环境细节（弱，只出现在边缘）----
    refl = sample(envA, 0.5 + 0.17 * dx, 0.5 + 0.17 * dy)
    body += 0.10 * refl * fres

    # ---- 8) 高光软压缩 + 明度归一（lead 实测：body 平均 0.55–0.8 才不发暗）----
    body = clip01(body)
    body = body / (1.0 + 0.30 * body)      # filmic 肩部：避免中心一片死白
    m = float((body * (r < 0.98)).sum() / max((r < 0.98).sum(), 1))
    target = {'dot': 0.76, 'option': 0.74, 'medium': 0.72,
              'large': 0.70, 'bomb': 0.68}[variant]
    body = clip01(body * (target / max(m, 1e-3)) ** 0.85)
    body = body ** 0.92
    grain = (np.random.default_rng(seed + 301).random((n, n)) - 0.5) * 0.010
    body = clip01(body + grain) * (alpha > 0)

    # ---- hi：局部锐高光 / 白热核（screen 叠加，不整弹洗白）----
    hi_core = np.exp(-(r / (P['core'] * 0.48)) ** 2) * P['hicore']
    hi = (1.05 * sun_hot + 0.55 * pin + 0.45 * pin2 + 0.80 * sun + 0.55 * softbox ** 1.3 +
          0.55 * rim * rim_light + 0.55 * hi_core +
          0.45 * bubbles + 0.40 * stars * P['det'] +
          0.35 * caustic * (0.6 + 0.4 * z))
    if variant in ('dot', 'option'):
        spark = gauss(dx, dy, 0.42, -0.55, 0.012, 0.010) * 1.25 + \
            gauss(dx, dy, -0.30, 0.42, 0.010, 0.009) * 0.8
        body = clip01(body + 0.55 * spark) * (alpha > 0)
        hi = clip01(hi + 0.85 * spark)
    if variant == 'bomb':
        fil = fbm(n, n, seed + 77, 5) - 0.5
        fil = clip01(fil * 2.2 + 0.35) * np.exp(-(r / 0.66) ** 1.6)
        # 环状能量弧（不规则断环，像球内被约束的等离子环）
        ring_r = 0.56
        ring = np.exp(-((r - ring_r) / 0.045) ** 2)
        seg = clip01(0.35 + 1.4 * np.cos(3.0 * ang + 0.8) *
                     (0.55 + 0.45 * norm01(warpn * 0.5 + 0.5)))
        arc = ring * seg
        body = clip01(body + 0.22 * fil + 0.30 * arc) * (alpha > 0)
        hi = clip01(hi + 0.28 * fil + 0.30 * arc)
    hi = clip01(hi) * (alpha > 0)
    return dict(body=body, hi=hi, alpha=alpha)

def build_rice(w=128, h=256, seed=21):
    """rice：抛光黄金/金属米粒（长轴=Y）。

    金属观感：单一左偏的宽反射亮带（覆盖中轴，避免两瓣/中缝）+ 一条锐利细长
    镜面白热芯 + 右缘暗侧腹与亮 Fresnel 刃口；真实金箔/金块微距做纵向拉丝与
    碎晶高光；灰度 body 只编码反射亮度，运行时按弹色 tint。
    """
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    ny = (yy - (h - 1) / 2) / ((h - 1) / 2 - 3.0)
    nx = (xx - (w - 1) / 2) / ((w - 1) / 2 - 3.0)
    ay = np.abs(ny)
    half = np.maximum(1.0 - ay ** 2.4, 0.0) ** 0.56 + 1e-4
    half *= 0.94 * (1.0 + 0.05 * np.exp(-((ny / 0.22) ** 2)))
    q = np.abs(nx) / np.maximum(half, 1e-3)
    alpha = clip01((1.0 - q) * (w * 0.5) / 1.2)
    alpha *= clip01((1.0 - ay) * h * 0.30 + 1.0)
    qc = np.minimum(q, 1.0)
    z = np.sqrt(clip01(1.0 - qc * qc))

    # ---------- 真实金箔（竖向箔纹）+ 金块碎晶 → 各向异性拉丝 ----------
    leaf = load_img('gold-leaf')
    lf = lum(leaf[260:1160, 200:1100])
    lf = norm01(lf, *np.percentile(lf, [2, 98]).tolist())
    lf = resize_f(lf, w, h)
    brush = lf - blur_xy(lf, 0.55, 13.0)
    brush = norm01(brush, *np.percentile(brush, [5, 95]).tolist())
    brush = clip01(0.5 + (brush - 0.5) * 0.95)
    nug = lum(load_img('gold-nugget'))
    nug = norm01(nug, *np.percentile(nug, [3, 99.5]).tolist())
    nug = resize_f(nug, w, h)
    facets = clip01((nug - blur(nug, 1.6)) * 3.0)
    facets = blur_xy(facets, 0.5, 1.6)

    # ---------- 环境反射（真实散景灯光）→ 金属反射细节 ----------
    env = cached('bokeh1024', lambda: bokeh_lum(1024))
    ww = fbm(h, w, seed, 4) - 0.5
    refl = sample(env, 0.5 + 0.40 * np.clip(nx * 1.1, -1, 1) + 0.03 * ww,
                  0.5 + 0.36 * np.clip(ny * 0.85, -1, 1) +
                  0.03 * (fbm(h, w, seed + 2, 4) - 0.5))
    refl = clip01((refl - 0.28) / 0.72)
    refl = blur_xy(refl, 1.3, 3.2)

    # ---------- 基础金属反射：单一大亮瓣（偏左、覆盖中轴）+ 球面明暗 ----------
    lobe = np.exp(-(((nx + 0.16) / 0.66) ** 2))
    body = 0.18 + 0.34 * z + 0.40 * lobe * (0.45 + 0.55 * z)
    body += 0.22 * refl * (0.4 + 0.6 * z)
    body *= 0.88 + 0.22 * brush
    # 右缘暗侧腹（只在边缘一侧，不与亮瓣形成双瓣）
    body *= 1.0 - 0.44 * clip01(nx * 1.2 + 0.05) * np.exp(-((q - 0.80) / 0.20) ** 2)
    body += 0.13 * facets * (0.35 + 0.65 * z)

    # ---------- 一条锐利细长镜面（白热芯）----------
    rot = -0.10
    c3, s3 = math.cos(rot), math.sin(rot)
    length_env = smoothstep(1.02, 0.58, ay)
    band_var = 0.90 + 0.14 * np.sin(ny * 6.2 + 0.5)
    spec_long = (soft_rect(c3 * (nx + 0.20) + s3 * ny,
                           -s3 * (nx + 0.20) + c3 * ny,
                           0.060, 0.47, 0.045) * 0.55 * length_env * band_var)
    spec_hot = gauss(nx, ny, -0.205, -0.05, 0.032, 0.45) * 1.38 * length_env
    hilights = spec_long + spec_hot
    body += hilights
    body += 0.20 * blur_xy(hilights, 1.6, 6.0)

    # ---------- 右缘刃口反光（细线，紧贴轮廓）+ 尖端反光 ----------
    rim_light = 0.30 + 0.70 * clip01(0.55 - nx * 0.55 - ny * 0.30)
    rim = np.exp(-((q - 0.958) / 0.045) ** 2)
    body += 0.85 * rim * rim_light
    tip = (gauss(nx, ny, 0.0, -0.94, 0.11, 0.035) * 0.9 +
           gauss(nx, ny, 0.0, 0.93, 0.11, 0.035) * 0.9)
    body += tip

    # ---------- 明度归一（0.5–0.78）----------
    sel = q < 0.98
    body = clip01(body)
    m = float((body * sel).sum() / max(sel.sum(), 1))
    body = clip01(body * (0.66 / max(m, 1e-3)) ** 0.85)
    body = body ** 0.95
    grain = (np.random.default_rng(seed + 4).random((h, w)) - 0.5) * 0.008
    body = clip01(body + grain) * (alpha > 0)

    # ---------- hi：白热镜面（细长芯 + 热点 + 刃口 + 尖端）----------
    hot_glints = (gauss(nx, ny, -0.21, -0.40, 0.026, 0.045) * 1.30 +
                  gauss(nx, ny, -0.19, 0.10, 0.022, 0.036) * 1.05 +
                  gauss(nx, ny, -0.23, 0.52, 0.020, 0.032) * 0.90)
    hi = (1.00 * clip01(spec_hot * 1.55) +
          0.55 * clip01(spec_long ** 1.3) +
          1.10 * hot_glints +
          0.55 * rim * clip01(0.35 + 0.65 * clip01(0.55 - nx * 0.6 - ny * 0.3)) +
          0.55 * tip +
          0.30 * facets * (0.4 + 0.6 * z))
    hi = clip01(hi) * (alpha > 0)
    return dict(body=body, hi=hi, alpha=alpha)

def build_talisman(w=160, h=288, seed=31):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    margin = 5.0
    # 纸边微抖动（手工裁切/毛边）
    wob_x = (1.3 * np.sin(yy * 0.055 + 0.7) + 0.75 * np.sin(yy * 0.021 + 2.1) +
             0.35 * np.sin(yy * 0.14 + 0.3))
    wob_y = (1.3 * np.sin(xx * 0.047 + 1.3) + 0.75 * np.sin(xx * 0.019 + 0.2) +
             0.35 * np.sin(xx * 0.13 + 1.1))
    left = margin + wob_x
    right = w - margin + wob_x
    top = margin + wob_y
    bot = h - margin + wob_y
    inside = (xx >= left) & (xx <= right) & (yy >= top) & (yy <= bot)
    # 1.4px 抗锯齿
    d_edge = np.minimum.reduce([xx - left, right - xx, yy - top, bot - yy])
    alpha = clip01(d_edge / 1.4) * inside

    # 纸基底（归一化到较亮的纸面，tint 后是鲜艳纸符）
    paper = paper_base((w, h), seed)
    paper = 0.74 + 0.22 * norm01(paper, *np.percentile(paper, [2, 98]).tolist())
    # 边缘透光：靠近轮廓更亮（薄纸透光）
    edge_band = 1.0 - smoothstep(0.0, 0.10, np.minimum.reduce(
        [xx - left, right - xx, yy - top, bot - yy]) / max(w, h))
    paper = clip01(paper * (0.95 + 0.05 * edge_band))
    # 纸张中间略亮（弧面）
    paper *= 0.96 + 0.06 * np.exp(-(((xx - w / 2) / (w * 0.45)) ** 2))

    # ---- 墨书：真实毛笔竖排（列取自月山道宗行草，2~3 字竖列）----
    ink_col = ink_from_calligraphy(int(w * 0.50), int(h * 0.56), seed)
    ink_full = np.zeros((h, w), np.float32)
    ih, iw = ink_col.shape
    ox = (w - iw) // 2
    oy = int(h * 0.10)
    ink_full[oy:oy + ih, ox:ox + iw] = ink_col

    # 干笔/飞白：用纸纤维局部调制
    dryness = norm01(blur(fbm(h, w, seed + 12, 5), 0.7))
    ink_full *= 0.82 + 0.38 * dryness
    # 洇墨：墨沿纸纤维向外轻微扩散，边缘不再是矢量般干净
    ink_full = clip01(ink_full + 0.22 * blur(ink_full, 1.1) + 0.08 * blur(ink_full, 3.0))
    ink_full = clip01((ink_full - 0.06) / 0.92) ** 0.92
    # 墨色（略偏冷灰，body 灰度）
    paper = paper * (1.0 - 0.97 * ink_full)

    # 细墨框（符纸常见的双线边）——取自同一墨迹纹理调制
    bx = np.minimum.reduce([xx - left, right - xx, yy - top, bot - yy])
    frame = np.exp(-((bx - 9.0) / 1.3) ** 2) * 0.60 + \
        np.exp(-((bx - 13.0) / 0.8) ** 2) * 0.28
    frame *= 0.45 + 0.75 * dryness
    frame *= smoothstep(0.0, 6.0, bx)
    paper = paper * (1.0 - 0.80 * clip01(frame))

    body = clip01(paper) * (alpha > 0)

    # ---- hi：纸边透光 + 皱褶反光 + 墨迹边缘微光 ----
    hi = (0.65 * edge_band * (0.5 + 0.5 * dryness) +
          0.35 * clip01(ink_full) * edge_band +
          0.22 * norm01(blur(paper * 0 + fbm(h, w, seed + 44, 3), 1.0)) *
          edge_band)
    hi = clip01(hi) * (alpha > 0)

    # ---- talisman-seal：朱印（不 tint 的唯一彩色层）----
    seal_rgba = build_seal(w, h)
    return dict(body=body, hi=hi, alpha=alpha, seal=seal_rgba)


def build_seal(w, h, seed=7):
    """朱印：真实朱文印（伴信友藏书印），保留印泥纹理与不均匀；不参与 tint。"""
    src = load_img('seal-red')
    # 印章上半部（圆形纹 + 篆书），裁成近方形
    box = src[0:200, 0:200]
    red = clip01((box[..., 0] - np.maximum(box[..., 1], box[..., 2])) * 3.0)
    # 印泥颗粒：轻微噪声让边缘不呆板（真实盖章的缺墨）
    grain = fbm(box.shape[0], box.shape[1], seed + 5, 4) - 0.5
    alpha = clip01(red * (1.0 + 0.18 * grain))
    rgb = np.stack([
        0.88 + 0.06 * (fbm(*alpha.shape, seed, 4) - 0.5),
        0.10 + 0.04 * (fbm(*alpha.shape, seed + 1, 4) - 0.5),
        0.06 + 0.03 * (fbm(*alpha.shape, seed + 2, 4) - 0.5),
    ], axis=-1)
    # 缩小到印章尺寸（约 0.34w），放在符纸下方
    tw = int(w * 0.47)
    th = tw
    seal_a = resize_f(alpha, tw, th, Image.LANCZOS)
    seal_rgb = np.stack([resize_f(rgb[..., i], tw, th, Image.LANCZOS)
                         for i in range(3)], axis=-1)
    out = np.zeros((h, w, 4), np.float32)
    ox = (w - tw) // 2
    oy = int(h * 0.755) - th // 2
    out[oy:oy + th, ox:ox + tw, :3] = seal_rgb
    out[oy:oy + th, ox:ox + tw, 3] = seal_a * 0.95
    return out

def build_laser(w=160, h=640, seed=41):
    """laser：白热细芯 + 很淡的雾状外沿（加色绘制下像光束，不是玻璃管）。

    renderer 以 lighter 加色、按 laserVisualWidth 宽、纵向压到 laserLen，
    因此轮廓 alpha 决定"光束"宽度：核心 alpha≈1，外沿 alpha ≤0.25。
    """
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx - (w - 1) / 2) / ((w - 1) / 2 - 2.0)
    v = yy / (h - 1)          # 0=顶(尖端) → 1=底(发射端)

    st = cached('streak_big', lambda: streak_lum((1920, 1280)))
    # 纵向丝状纹理：只取列剖面，避免纵向压缩后出现横向条纹
    st_small = resize_f(st, w, h)
    col_profile = st_small.mean(axis=0)              # 横向（列）亮度剖面
    row_profile = st_small.mean(axis=1)              # 纵向低频起伏
    fil = (0.62 + 0.55 * (col_profile[None, :] - 0.5) +
           0.35 * (blur(row_profile[:, None], 8.0) - 0.5))
    fil = np.clip(fil, 0.2, 1.4)

    fade = smoothstep(0.0, 0.14, v)                  # 顶端柔和收口
    emitter = (np.exp(-(((v - 0.982) / 0.014) ** 2)) *
               np.exp(-(nx / 0.85) ** 2) * 0.95 +
               np.exp(-(((v - 0.972) / 0.045) ** 2)) *
               np.exp(-(nx / 1.10) ** 2) * 0.40)

    # 核心（细）与雾状外沿（宽、淡）
    core = np.exp(-(nx / 0.115) ** 2) * fade
    mist = np.exp(-(nx / 0.62) ** 2) * fade
    # 火花：稀疏亮点（乘 core/mist），再沿 Y 拉成短丝
    sp = cached('sparkle1400', lambda: sparkle_lum(1400))
    spark_raw = sample(sp, 0.5 + nx * 0.20, 0.1 + v * 0.8)
    spark_raw = clip01((spark_raw - 0.55) / 0.45)
    sparks = blur_xy(spark_raw * mist, 0.6, 4.5)

    body = 0.94 * core * (0.88 + 0.16 * fil) + 0.42 * mist * (0.75 + 0.35 * fil)
    body += 0.85 * emitter
    body += 0.55 * sparks
    body = clip01(body)
    alpha = clip01(1.10 * core + 0.24 * mist + 1.0 * emitter)
    alpha *= 1.0 - smoothstep(0.70, 0.995, np.abs(nx))
    alpha *= clip01((yy - 2.0) / 3.0) * clip01((h - 2.0 - yy) / 3.0)
    # 中心白热：核心亮度抬到接近 1（tint 后中心仍白）
    body = clip01(body + 0.34 * core ** 1.5)
    body *= (alpha > 0)

    hi = (1.10 * core + 0.85 * emitter + 0.55 * sparks +
          0.35 * np.exp(-(nx / 0.05) ** 2) * fade)
    hi = clip01(hi) * (alpha > 0)
    return dict(body=body, hi=hi, alpha=alpha)

def build_shot(w=128, h=288, seed=51):
    """shot：自机弹（长轴=Y，顶=弹头）——白热等离子弹头 + 渐隐尾焰。

    剪影是实心水滴/纺锤（判定视觉=亮核），靠亮度而不是暗环塑形；
    外圈柔光由通用 halo 层提供。
    """
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx - (w - 1) / 2) / ((w - 1) / 2 - 2.0)
    v = yy / (h - 1)          # 0=弹头（顶） → 1=尾部

    nose_v = 0.18
    # 弹头：半球；尾部：缓收尖（速度前快的指数锥）
    head_prof = np.sqrt(np.clip(1.0 - ((v - nose_v) / nose_v) ** 2, 0, 1))
    tail_prof = np.clip(1.0 - (v - nose_v) / (1.0 - nose_v), 0, 1) ** 0.72
    width = 0.94 * np.where(v < nose_v, head_prof, tail_prof)
    width = np.clip(width, 0.03, 1.0)
    q = np.abs(nx) / width
    alpha = clip01((1.0 - q) * (w * 0.5) / 1.25)
    alpha *= clip01((yy - 2.0) / 3.0) * clip01((h - 2.0 - yy) / 3.0)

    st = cached('streak_big', lambda: streak_lum((1920, 1280)))
    st = resize_f(st, w, h)
    sp = cached('sparkle1400', lambda: sparkle_lum(1400))
    spark = sample(sp, 0.5 + nx * 0.24, 0.2 + v * 0.65)
    warp = fbm(h, w, seed, 5) - 0.5

    head = np.exp(-(((v - nose_v) / 0.17) ** 2))          # 弹头亮区
    axis_core = np.exp(-(q / 0.40) ** 2)                  # 轴向灯芯
    tail_fade = (1.0 - v) ** 0.9

    body = 0.40 + 0.62 * axis_core * (0.55 + 0.45 * head)
    body += 0.65 * head * np.exp(-(q / 0.85) ** 2)
    body *= 0.86 + 0.26 * (st - 0.5) + 0.10 * warp
    body *= 0.42 + 0.58 * (0.35 + 0.65 * tail_fade)
    body += 0.25 * spark * tail_fade * axis_core
    # 玻璃弹头壳：极轻的内收 + 边缘亮线（只在弹头段）
    body *= 1.0 - 0.10 * np.exp(-((q - 0.88) / 0.10) ** 2)
    body += 0.30 * np.exp(-((q - 0.965) / 0.045) ** 2) * head
    # 尾端拉丝亮点
    body += 0.20 * np.exp(-(q / 0.22) ** 2) * smoothstep(0.86, 1.0, v)

    sel = alpha > 0.5
    m = float((body * sel).sum() / max(sel.sum(), 1e-3))
    body = clip01(body * (0.70 / max(m, 1e-3)) ** 0.8)
    grain = (np.random.default_rng(seed + 5).random((h, w)) - 0.5) * 0.010
    body = clip01(body + grain) * (alpha > 0)

    hi = (0.85 * head * np.exp(-(q / 0.75) ** 2) +
          0.90 * axis_core * (0.6 + 0.4 * head) +
          0.25 * spark * tail_fade +
          0.25 * np.exp(-((q - 0.965) / 0.045) ** 2) * head)
    hi = clip01(hi) * (alpha > 0)
    return dict(body=body, hi=hi, alpha=alpha)

def build_halo(n=256, seed=61):
    """通用写实散景光晕：中心峰值 → 平滑衰减到 0（无环形/硬边）。"""
    c = (n - 1) / 2.0
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    d = np.hypot(xx - c, yy - c) / c
    # 单一平滑径向衰减：d=0 峰值 1，d=1 精确 0（解析归零，导数连续）
    g = np.exp(-(d / 0.33) ** 1.7)
    c0 = np.exp(-(1 / 0.33) ** 1.7)
    falloff = clip01((g - c0) / (1.0 - c0))
    # 真实散景细节：只做极低幅调制，不破坏中心亮
    bok = cached('bokeh1024', lambda: bokeh_lum(1024))
    bx = 0.5 + (xx - c) / n * 1.6
    by = 0.5 + (yy - c) / n * 1.6
    bok_patch = sample(bok, bx, by)
    bok_patch = clip01((bok_patch - 0.62) / 0.38)
    bok_patch = blur(bok_patch, 1.0)
    dither = (np.random.default_rng(seed).random((n, n)) - 0.5) * (1.6 / 255)
    alpha = clip01(falloff * (0.80 + 0.12 * bok_patch * (1 - falloff)) +
                   dither * falloff)
    # RGB 接近白（tint 后保留弹色），中心略亮、带散景微结构
    rgb = clip01(0.80 + 0.16 * falloff + 0.05 * bok_patch)
    return dict(body=rgb, hi=None, alpha=alpha)

BUILDERS = {
    'dot': lambda: build_orb(CANVAS['dot'][0], 'dot', seed=11),
    'option': lambda: build_orb(CANVAS['option'][0], 'option', seed=12),
    'medium': lambda: build_orb(CANVAS['medium'][0], 'medium', seed=13),
    'large': lambda: build_orb(CANVAS['large'][0], 'large', seed=14),
    'bomb': lambda: build_orb(CANVAS['bomb'][0], 'bomb', seed=15),
    'rice': lambda: build_rice(),
    'talisman': lambda: build_talisman(),
    'laser': lambda: build_laser(),
    'shot': lambda: build_shot(),
}
ORDER = ['dot', 'rice', 'talisman', 'medium', 'large', 'laser', 'shot',
         'option', 'bomb']


def encode_avif(png, avif, gray=True, q=62):
    os.makedirs(os.path.dirname(avif), exist_ok=True)
    cmd = ['avifenc', '-s', '6', '-q', str(q), '--qalpha', '95']
    if gray:
        cmd += ['--yuv', '400']
    else:
        cmd += ['--yuv', '444']
    cmd += [png, avif]
    subprocess.run(cmd, check=True, capture_output=True)
    return os.path.getsize(avif)


def load_work_layer(t):
    """从 .scratch work 目录加载已生成的 body/hi（与已编码资产同源）。"""
    body = np.asarray(Image.open(os.path.join(WORK, f'{t}-body.png'))
                      .convert('RGBA')).astype(np.float32) / 255
    hi = np.asarray(Image.open(os.path.join(WORK, f'{t}-hi.png'))
                    .convert('RGBA')).astype(np.float32) / 255
    res = dict(body=body[..., 0], hi=hi[..., 0], alpha=body[..., 3],
               body_rgba=body, hi_rgba=hi)
    if t == 'talisman':
        seal_path = os.path.join(WORK, 'talisman-seal.png')
        if os.path.exists(seal_path):
            res['seal'] = np.asarray(Image.open(seal_path)
                                     .convert('RGBA')).astype(np.float32) / 255
    return res


def build_all(only=None, skip_encode=False):
    os.makedirs(WORK, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(EVID, exist_ok=True)
    layers = {}
    types = [t for t in ORDER if not only or t in only]
    for t in ORDER:
        if t not in types:
            try:
                layers[t] = load_work_layer(t)
            except FileNotFoundError:
                sys.exit(f'缺少 {t}-body.png：请先完整运行一次 build-bullets.py')
            continue
        print(f'[build] {t}')
        res = BUILDERS[t]()
        res['body_rgba'] = gray_rgba(res['body'], res['alpha'])
        res['hi_rgba'] = gray_rgba(res['hi'], res['alpha'])
        layers[t] = res
        save_layer(res['body'], res['alpha'],
                   os.path.join(WORK, f'{t}-body.png'))
        save_layer(res['hi'], res['alpha'], os.path.join(WORK, f'{t}-hi.png'))
        if t == 'talisman':
            save_rgba_img(res['seal'], os.path.join(WORK, 'talisman-seal.png'))
    # halo 单独（审查图与 sprites 合成都需要，始终构建）
    print('[build] halo')
    res = build_halo()
    res['body_rgba'] = gray_rgba(res['body'], res['alpha'])
    layers['halo'] = res
    save_layer(res['body'], res['alpha'], os.path.join(WORK, 'halo.png'))

    if not skip_encode:
        print('[encode] avif')
        qmap = {'laser': 86, 'bomb': 86, 'large': 88, 'talisman': 90}
        for t in types:
            res = layers[t]
            q = qmap.get(t, 90)
            n = encode_avif(os.path.join(WORK, f'{t}-body.png'),
                            os.path.join(OUT, f'{t}.avif'), True, q)
            n2 = encode_avif(os.path.join(WORK, f'{t}-hi.png'),
                             os.path.join(OUT, f'{t}-hi.avif'), True, q)
            print(f'  {t}.avif {n / 1024:.1f}KB  {t}-hi.avif {n2 / 1024:.1f}KB')
            if t == 'talisman':
                n3 = encode_avif(os.path.join(WORK, 'talisman-seal.png'),
                                 os.path.join(OUT, 'talisman-seal.avif'),
                                 False, 88)
                print(f'  talisman-seal.avif {n3 / 1024:.1f}KB')
        if not only:
            nh = encode_avif(os.path.join(WORK, 'halo.png'),
                             os.path.join(OUT, 'halo.avif'), True, 88)
            print(f'  halo.avif {nh / 1024:.1f}KB')
    return layers


# =============================================================================
# 审查图：按 js/draw/bulletArt.js 的合成链路模拟（canvas 2D 语义）
# =============================================================================
def tinted_layer(rgba, w, h, color):
    """tintedLayer()：drawImage + multiply 纯色 + destination-in alpha。"""
    layer = resize_rgba(rgba, w, h)
    if color is not None:
        layer[..., :3] *= np.array(color, np.float32)
    return layer


def over(dst, src):
    """source-over（premultiplied 累加）→ 返回 premultiplied rgb + alpha。"""
    a = src[..., 3:4]
    dst[..., :3] = src[..., :3] * a + dst[..., :3] * (1 - a)
    dst[..., 3:4] = a + dst[..., 3:4] * (1 - a)
    return dst


def screen(dst, src, dst_alpha):
    """screen 混合（canvas BlendMode=screen + source-over），src 为 straight，dst 为 premul。

    premul 结果：Co = αs·Cs + αb·Cb − αs·αb·Cs·Cb（含 dst 未被覆盖时 αs·Cs 的贡献）。
    """
    cs = np.clip(src[..., :3], 0, 1)
    as_ = src[..., 3:4]
    ab = dst_alpha[..., None]
    cb = np.where(ab > 1e-6, dst[..., :3] / np.maximum(ab, 1e-6), 0)
    B = cb + cs - cb * cs
    Cr = (1 - ab) * as_ * cs + (1 - as_) * dst[..., :3] + ab * as_ * B
    Ar = as_ + ab * (1 - as_)
    dst[..., :3] = Cr
    dst[..., 3:4] = Ar
    return dst


def highlight_color(color2):
    """与 bulletArt.js highlightColor() 一致：向白偏移 55%。"""
    return tuple(c + (1.0 - c) * 0.55 for c in color2)


def lighten(color, f=0.5):
    return tuple(c + (1.0 - c) * f for c in color)


def compose_sprite(type_name, layers):
    """按 bulletArt.js buildBulletSprite 的 SS=3 画布语义合成一张 sprite。"""
    dims = VISUAL[type_name]
    halo = dims['halo']
    pad = max(0.0, (halo - max(dims['w'], dims['h'])) / 2)
    W = int(math.ceil((dims['w'] + pad * 2) * SS))
    H = int(math.ceil((dims['h'] + pad * 2) * SS))
    body_px_w = dims['w'] * SS
    body_px_h = dims['h'] * SS
    body_x = pad * SS
    body_y = pad * SS
    out = np.zeros((H, W, 4), np.float32)   # premultiplied
    return dict(canvas=out, W=W, H=H, pad=pad, dims=dims,
                body_px=(body_px_w, body_px_h),
                body_xy=(body_x, body_y))


def draw_layer(canvas, layer, x0, y0):
    """把 layer 直接写入 canvas 的 (x0,y0)（自动裁切超界，不做合成）。"""
    H, W = canvas.shape[:2]
    lh, lw = layer.shape[:2]
    cx0, cy0 = max(0, int(x0)), max(0, int(y0))
    cx1, cy1 = min(W, int(x0) + lw), min(H, int(y0) + lh)
    if cx1 <= cx0 or cy1 <= cy0:
        return canvas
    sx0, sy0 = cx0 - int(x0), cy0 - int(y0)
    canvas[cy0:cy1, cx0:cx1] = layer[sy0:sy0 + (cy1 - cy0),
                                     sx0:sx0 + (cx1 - cx0)]
    return canvas


def additive(dst, src, alpha_mul=1.0):
    """canvas 'lighter'（premultiplied 加色，clamp）。"""
    a = src[..., 3:4] * alpha_mul
    dst[..., :3] = np.clip(dst[..., :3] + src[..., :3] * a, 0, 1)
    dst[..., 3:4] = np.clip(dst[..., 3:4] + a, 0, 1)
    return dst


def emissive_base(alpha, color, color2):
    """与 bulletArt.js emissiveBase() 一致：用贴图 alpha 作蒙版填径向发光渐变。"""
    h, w = alpha.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx0, cy0 = w * 0.5, h * 0.42
    r1 = max(w, h) * 0.62
    t = np.clip(np.hypot(xx - cx0, yy - cy0) / max(r1, 1e-3), 0, 1)
    hi = np.array(highlight_color(color2), np.float32)
    c2 = np.array(color2, np.float32)
    c1 = np.array(color, np.float32)
    rgb = np.zeros((h, w, 3), np.float32)
    # 0 → highlight, 0.32 → color2, 0.7 → color, 1 → color
    seg1 = t <= 0.32
    u1 = np.clip(t / 0.32, 0, 1)[..., None]
    rgb = hi * (1 - u1) + c2 * u1
    seg2 = (t > 0.32) & (t <= 0.70)
    u2 = np.clip((t - 0.32) / 0.38, 0, 1)[..., None]
    mix2 = c2 * (1 - u2) + c1 * u2
    rgb = np.where(seg2[..., None], mix2, rgb)
    seg3 = t > 0.70
    rgb = np.where(seg3[..., None], np.broadcast_to(c1, rgb.shape), rgb)
    return np.dstack([np.clip(rgb, 0, 1), alpha])


def render_sprite(type_name, color, color2, layers, halo_layer):
    """复刻 bulletArt.js buildBulletSprite()（随 renderer 更新而更新）。"""
    art = layers[type_name]
    dims = VISUAL[type_name]
    halo = dims['halo']
    pad = max(0.0, (halo - max(dims['w'], dims['h'])) / 2)
    W = int(math.ceil((dims['w'] + pad * 2) * SS))
    H = int(math.ceil((dims['h'] + pad * 2) * SS))
    bw = int(round(dims['w'] * SS))
    bh = int(round(dims['h'] * SS))
    bx = int(round(pad * SS))
    by = int(round(pad * SS))
    out = np.zeros((H, W, 4), np.float32)   # premultiplied

    # 1) halo × 弹色（lighter 加色，globalAlpha 0.85）
    if halo_layer is not None and halo > 0:
        halo_px = int(math.ceil(halo * SS))
        lay = tinted_layer(halo_layer, halo_px, halo_px, color)
        hx = int(round((W - halo_px) / 2))
        hy = int(round((H - halo_px) / 2))
        patch = np.zeros((H, W, 4), np.float32)
        draw_layer(patch, lay, hx, hy)
        additive(out, patch, 0.85)

    # 2) 发光底衬（alpha 蒙版 + 径向渐变），权重与 bulletArt.js COMPOSE_ALPHA 一致
    bright_body = resize_rgba(art['body_rgba'], bw, bh)
    base = emissive_base(bright_body[..., 3], color, color2)
    alpha = {'rice': (0.55, 0.92, 0.18), 'talisman': (0.8, 0.9, 0.18)}.get(type_name, (0.62, 0.88, 0.28))
    ga = alpha[0]
    patch = np.zeros((H, W, 4), np.float32)
    draw_layer(patch, base, bx, by)
    patch[..., 3] *= ga
    over(out, patch)

    # 3) 材质 body × 弹色
    body = tinted_layer(art['body_rgba'], bw, bh, color)
    ga = alpha[1]
    patch = np.zeros((H, W, 4), np.float32)
    draw_layer(patch, body, bx, by)
    patch[..., 3] *= ga
    over(out, patch)

    # 4) body × 弹色 screen（globalAlpha 只缩 alpha；RGB 保持直通，由 screen 公式按 α 计入）
    ga = alpha[2]
    patch = np.zeros((H, W, 4), np.float32)
    draw_layer(patch, body, bx, by)
    patch[..., 3] *= ga
    screen(out, patch, out[..., 3].copy())

    # 5) talisman-seal（不 tint）
    if type_name == 'talisman' and art.get('seal') is not None:
        seal = resize_rgba(art['seal'], bw, bh)
        patch = np.zeros((H, W, 4), np.float32)
        draw_layer(patch, seal, bx, by)
        over(out, patch)

    # 6) hi × 高光色（screen）
    hi = tinted_layer(art['hi_rgba'], bw, bh, highlight_color(color2))
    prev = out[..., 3].copy()
    patch = np.zeros((H, W, 4), np.float32)
    draw_layer(patch, hi, bx, by)
    screen(out, patch, prev)
    return out, (W, H, pad)


def render_laser(color, color2, layers):
    """复刻 bulletArt.js buildLaserSprite()（emissive base + body screen + hi screen）。"""
    art = layers['laser']
    w = LASER_DISPLAY_W * SS
    h = CANVAS['laser'][1]
    body = tinted_layer(art['body_rgba'], w, h, color)
    out = np.zeros((h, w, 4), np.float32)
    body_rgba = resize_rgba(art['body_rgba'], w, h)
    base = emissive_base(body_rgba[..., 3], color, color2)
    over(out, base)
    # 激光只允许加色
    patch = body.copy()
    patch[..., 3] *= 0.85
    screen(out, patch, out[..., 3].copy())
    hi = tinted_layer(art['hi_rgba'], w, h, highlight_color(color2))
    screen(out, hi, out[..., 3].copy())
    return out


def sprite_straight(sprite_premul, dw, dh, scale):
    """premultiplied sprite → straight RGBA（输入已是 premul，不再预乘；缩放后除一次 alpha）。"""
    tw = max(1, int(round(dw * scale)))
    th = max(1, int(round(dh * scale)))
    u8 = (np.clip(sprite_premul, 0, 1) * 255.0 + 0.5).astype(np.uint8)
    im = Image.fromarray(u8, 'RGBA').resize((tw, th), Image.BILINEAR)
    arr = np.asarray(im).astype(np.float32) / 255.0
    a = arr[..., 3:4]
    rgb = np.where(a > 1e-5, arr[..., :3] / np.maximum(a, 1e-5), 0)
    return np.dstack([np.clip(rgb, 0, 1), arr[..., 3]])


def draw_contact_sheet(layers, halo_layer, path, scale4=4):
    """审查图：每类 3 色 tint × 1x + 4x；rice 行只展示黑白版（用户要求）。

    合成链路与 js/draw/bulletArt.js 一致；rice 用白色弹色（未 tint）展示材质本体。
    """
    from PIL import ImageFont
    try:
        font = ImageFont.truetype('/system/fonts/NotoSansCJK-Regular.ttc', 18)
        small = ImageFont.truetype('/system/fonts/NotoSansCJK-Regular.ttc', 13)
    except Exception:
        font = ImageFont.load_default()
        small = font
    BG = (11, 10, 16)
    label_w = 126
    gap = 20
    pad = 24
    GRAY = (1.0, 1.0, 1.0)
    LASER_SHEET_LEN = 100

    rows = []
    for ti, t in enumerate(ORDER):
        if t == 'rice':
            groups = [('grayscale', GRAY, GRAY)]      # 只留黑白版
        else:
            groups = [(PALETTE[(ti * 2 + k) % len(PALETTE)][0],
                       PALETTE[(ti * 2 + k) % len(PALETTE)][1],
                       lighten(PALETTE[(ti * 2 + k) % len(PALETTE)][1], 0.55))
                      for k in range(3)]
        cells = []
        for cname, color, color2 in groups:
            if t == 'laser':
                sprite = render_laser(color, color2, layers)
                one = sprite_straight(sprite, LASER_DISPLAY_W, LASER_SHEET_LEN, 1)
                four = sprite_straight(sprite, LASER_DISPLAY_W, LASER_SHEET_LEN, scale4)
                cells.append(dict(name=cname, one=one, four=four,
                                  disp=(LASER_DISPLAY_W, LASER_SHEET_LEN)))
            else:
                sprite, (W, H, p) = render_sprite(t, color, color2, layers,
                                                  halo_layer)
                dw = VISUAL[t]['w'] + p * 2
                dh = VISUAL[t]['h'] + p * 2
                one = sprite_straight(sprite, dw, dh, 1)
                four = sprite_straight(sprite, dw, dh, scale4)
                cells.append(dict(name=cname, one=one, four=four,
                                  disp=(dw, dh)))
        rows.append((t, cells))

    # halo 行：3 色光晕
    halo_cells = []
    hpx = VISUAL['dot']['halo']
    for k in range(3):
        cname, color = PALETTE[k]
        lay = tinted_layer(halo_layer, hpx, hpx, color)
        lay[..., 3] *= 0.9
        halo_cells.append(dict(name=cname,
                               one=resize_rgba(lay, hpx, hpx),
                               four=resize_rgba(lay, hpx * 4, hpx * 4),
                               disp=(hpx, hpx)))
    rows.append(('halo', halo_cells))

    row_w, row_h = [], []
    for t, cells in rows:
        w = sum(c['disp'][0] + gap + c['disp'][0] * scale4 + gap
                for c in cells)
        row_w.append(w)
        row_h.append(cells[0]['disp'][1] * scale4 + 34)
    W = int(max(row_w) + label_w + pad * 2)
    H = int(sum(row_h) + pad * 2 + 66)
    sheet = Image.new('RGBA', (W, H), BG + (255,))
    d = ImageDraw.Draw(sheet)
    d.text((pad, 14), 'OWProject 弹幕写实贴图 · contact sheet',
           fill=(236, 232, 244, 255), font=font)
    d.text((pad, 38), '合成=halo×弹色(lighter α0.85) → emissive 底衬(0.62) → body×弹色(0.88) '
           '→ body screen(0.28) → seal(不tint) → hi screen；每类 3 色 × 1x + 4x；'
           'rice 行=黑白版（用户要求，只留材质本体）', fill=(170, 164, 184, 255), font=small)

    y = 66 + pad
    labels = {'dot': '12px', 'rice': '9×18', 'talisman': '13×24',
              'medium': '22px', 'large': '40px', 'laser': '宽16×动态长',
              'shot': '12×26', 'option': '16px', 'bomb': '50px',
              'halo': '256² 辉光层'}
    for (t, cells), rh in zip(rows, row_h):
        d.line([(pad, y - 8), (W - pad, y - 8)], fill=(54, 49, 68, 255), width=1)
        d.text((pad, y), t, fill=(242, 238, 250, 255), font=font)
        d.text((pad, y + 24), labels[t], fill=(152, 147, 170, 255), font=small)
        d.text((pad, y + 42), '3 色 tint' if t != 'rice' else '黑白版',
               fill=(120, 116, 138, 255), font=small)
        x = pad + label_w
        base = y + 4
        block_h = cells[0]['disp'][1] * scale4
        for c in cells:
            oh, ow = c['one'].shape[:2]
            fh, fw = c['four'].shape[:2]
            d.text((x, base + block_h + 6), c['name'], fill=(150, 146, 168, 255),
                   font=small)
            sheet.alpha_composite(
                Image.fromarray((np.clip(c['one'], 0, 1) * 255).astype(np.uint8),
                                'RGBA'),
                (int(x), int(base + (block_h - oh) / 2)))
            x += ow + gap
            sheet.alpha_composite(
                Image.fromarray((np.clip(c['four'], 0, 1) * 255).astype(np.uint8),
                                'RGBA'),
                (int(x), int(base)))
            x += fw + gap
        y += rh
    sheet.convert('RGB').save(path)
    return sheet.size


# =============================================================================
# 校验
# =============================================================================
def validate(only=None):
    print('\n[validate]')
    man = _manifest()
    ok = True
    total = 0
    types = [t for t in ORDER if not only or t in only]
    for t in types:
        for suffix in ('', '-hi'):
            p = os.path.join(OUT, f'{t}{suffix}.avif')
            if not os.path.exists(p):
                print(f'  MISSING {p}')
                ok = False
                continue
            total += os.path.getsize(p)
            im = Image.open(p)
            rgba = np.asarray(im.convert('RGBA')).astype(np.float32) / 255
            w, h = im.size
            exp = CANVAS[t]
            if (w, h) != exp:
                flag_dims = f' BAD-SIZE({w}x{h} != {exp[0]}x{exp[1]})'
                ok = False
            else:
                flag_dims = ''
            gray_err = float(np.max(np.abs(rgba[..., 0] - rgba[..., 1])) +
                             np.max(np.abs(rgba[..., 1] - rgba[..., 2])))
            kb = os.path.getsize(p) / 1024
            a = rgba[..., 3]
            mean_b = float((rgba[..., 0] * (a > 0.5)).sum() /
                           max((a > 0.5).sum(), 1))
            bbox = np.argwhere(a > 0.06)
            margin = ''
            if len(bbox):
                y0, x0 = bbox.min(0)
                y1, x1 = bbox.max(0)
                margin = f'margins L{x0} R{w - 1 - x1} T{y0} B{h - 1 - y1}'
            flag = ''
            if suffix == '':
                lo, hi = (0.50, 0.95) if t == 'laser' else (BODY_MEAN_LO, BODY_MEAN_HI)
                if not (lo <= mean_b <= hi):
                    flag += f' BRIGHTNESS!({mean_b:.2f})'
                if not (0.30 <= mean_b <= 0.97):
                    ok = False
            if gray_err > 2 / 255:
                flag += f' NOT-GRAY({gray_err * 255:.1f})'
                ok = False
            if kb > MAX_FILE_KB:
                flag += f' TOO-BIG({kb:.0f}KB)'
                ok = False
            print(f'  {t}{suffix}.avif {w}x{h} exp{exp[0]}x{exp[1]} '
                  f'{kb:6.1f}KB mean={mean_b:.3f} gray_err={gray_err * 255:.1f} '
                  f'{margin}{flag}{flag_dims}')
    if not only:
        for extra in ('talisman-seal', 'halo'):
            p = os.path.join(OUT, f'{extra}.avif')
            if not os.path.exists(p):
                print(f'  MISSING {p}')
                ok = False
                continue
            total += os.path.getsize(p)
            im = Image.open(p)
            w, h = im.size
            exp = CANVAS['halo'] if extra == 'halo' else CANVAS['talisman']
            kb = os.path.getsize(p) / 1024
            dims_ok = (w, h) == exp
            print(f'  {extra}.avif {w}x{h} exp{exp[0]}x{exp[1]} {kb:.1f}KB'
                  f'{"" if dims_ok else " BAD-SIZE"}')
            if kb > MAX_FILE_KB or not dims_ok:
                ok = False
    print(f'  total {total / 1024:.1f}KB / {MAX_TOTAL_KB}KB')
    if total / 1024 > MAX_TOTAL_KB:
        ok = False
    if ok:
        print('  OK')
    else:
        print('  FAIL')
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--skip-encode', action='store_true')
    ap.add_argument('--sheet-only', action='store_true')
    ap.add_argument('--preview', action='store_true',
                    help='同时把资产复制到 .scratch/bullet-assets/work/preview/（?bulletartdir 实机 A/B 预览）')
    args = ap.parse_args()
    only = set(x for x in args.only.split(',') if x)
    if args.sheet_only:
        layers = {t: load_work_layer(t) for t in ORDER}
        halo_layer = np.asarray(
            Image.open(os.path.join(WORK, 'halo.png'))
            .convert('RGBA')).astype(np.float32) / 255
    else:
        layers = build_all(only or None, args.skip_encode)
        halo = layers['halo']
        halo_layer = np.dstack([halo['body'], halo['body'], halo['body'],
                                halo['alpha']])
    size = draw_contact_sheet(layers, halo_layer,
                              os.path.join(EVID, 'contact-sheet.png'))
    print(f'[sheet] {os.path.join(EVID, "contact-sheet.png")} {size}')
    if args.preview and not args.skip_encode:
        pdir = os.path.join(ROOT, '.scratch/bullet-assets/work/preview')
        os.makedirs(pdir, exist_ok=True)
        import shutil
        for name in os.listdir(OUT):
            if name.endswith('.avif'):
                shutil.copy2(os.path.join(OUT, name), os.path.join(pdir, name))
        print(f'[preview] {pdir}')
    if not args.sheet_only and not args.skip_encode:
        ok = validate(only or None)
        if not ok:
            sys.exit(1)


if __name__ == '__main__':
    main()
