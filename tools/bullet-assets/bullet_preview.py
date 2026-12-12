"""模拟运行时的 tint / 混合 / 缩放，生成弹幕审查图。"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from bullet_verify import CANVAS, ORDER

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
LASER_LEN = 160          # 审查图里激光代表长度（逻辑 px）
LASER_DISPLAY_W = 20     # 与 bulletArt.js laserVisualWidth() 一致（逻辑 px）

# 审查图配色（游戏内 6 色族：粉/天蓝/紫/金/绿/红）
PALETTE = [
    ('pink', (0.976, 0.541, 0.796)),    # #f98acb
    ('sky', (0.435, 0.812, 0.980)),     # #6fcffa
    ('violet', (0.729, 0.478, 0.969)),  # #ba7af7
    ('gold', (0.984, 0.749, 0.141)),    # #fbbf24
    ('green', (0.400, 0.910, 0.510)),   # #66e882
    ('red', (0.980, 0.435, 0.435)),     # #fa6f6f
]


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
