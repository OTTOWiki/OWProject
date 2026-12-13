"""弹幕 AVIF 交付规格与解码校验；仅 body 按 α > 0.5 的区域测量亮度。"""
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets/bullets')
CANVAS = {
    'dot': (96, 96), 'rice': (128, 256), 'talisman': (160, 288),
    'medium': (128, 128), 'large': (224, 224), 'laser': (160, 640),
    'shot': (128, 288), 'option': (96, 96), 'bomb': (320, 320),
    'halo': (256, 256),
}
ORDER = [name for name in CANVAS if name != 'halo']
MAX_FILE_KB = 120
MAX_TOTAL_KB = 1600


def brightness_error(name, mean):
    lo, hi = (0.50, 0.95) if name == 'laser' else (0.55, 0.80)
    if lo <= mean <= hi:
        return ''
    return f' BRIGHTNESS!({mean:.5f} outside [{lo:.2f}, {hi:.2f}])'


def validate(only=None, out=OUT):
    import numpy as np
    from PIL import Image

    print('\n[validate]')
    ok = True
    total = 0
    types = [t for t in ORDER if not only or t in only]
    for t in types:
        for suffix in ('', '-hi'):
            p = os.path.join(out, f'{t}{suffix}.avif')
            if not os.path.exists(p):
                print(f'  MISSING {p}')
                ok = False
                continue
            total += os.path.getsize(p)
            with Image.open(p) as im:
                w, h = im.size
                rgba = np.asarray(im.convert('RGBA')).astype(np.int16)
            exp = CANVAS[t]
            if (w, h) != exp:
                flag_dims = f' BAD-SIZE({w}x{h} != {exp[0]}x{exp[1]})'
                ok = False
            else:
                flag_dims = ''
            gray_err = float(np.max(np.abs(rgba[..., 0] - rgba[..., 1])) +
                             np.max(np.abs(rgba[..., 1] - rgba[..., 2]))) / 255
            kb = os.path.getsize(p) / 1024
            a = rgba[..., 3]
            # 先对整数通道求和，最后除 255，避免恰好在门槛上的均值被 float32 推出区间。
            visible = a > 127
            mean_b = int(rgba[..., 0].sum(where=visible)) / (255 * max(int(visible.sum()), 1))
            bbox = np.argwhere(a > 0.06 * 255)
            margin = ''
            if len(bbox):
                y0, x0 = bbox.min(0)
                y1, x1 = bbox.max(0)
                margin = f'margins L{x0} R{w - 1 - x1} T{y0} B{h - 1 - y1}'
            flag = brightness_error(t, mean_b) if not suffix else ''
            if gray_err > 2 / 255:
                flag += f' NOT-GRAY({gray_err * 255:.1f})'
            if kb > MAX_FILE_KB:
                flag += f' TOO-BIG({kb:.0f}KB)'
            if flag:
                ok = False
            print(f'  {t}{suffix}.avif {w}x{h} exp{exp[0]}x{exp[1]} '
                  f'{kb:6.1f}KB mean={mean_b:.3f} gray_err={gray_err * 255:.1f} '
                  f'{margin}{flag}{flag_dims}')
    if not only:
        for extra in ('talisman-seal', 'halo'):
            p = os.path.join(out, f'{extra}.avif')
            if not os.path.exists(p):
                print(f'  MISSING {p}')
                ok = False
                continue
            total += os.path.getsize(p)
            with Image.open(p) as im:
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
