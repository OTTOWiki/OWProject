#!/usr/bin/env bash
# =============================================================================
# OWProject — 弹幕写实贴图素材：PD/CC0 源图 + 许可证证据 下载（可复现）
#
# 素材清单是数据驱动的（本脚本无需为新素材改逻辑）：v3 追加了 gold-nugget /
# gold-leaf 两条（金米弹金属材质），以及此前的 NASA 星云、博物馆和纸、散景/火花等。
#
# 依据 tools/bullet-assets/sources.json（机器可读清单）下载：
#   .scratch/bullet-assets/sources/<key>.<ext>   源图（不入库）
#   .scratch/bullet-assets/licenses/<key>.json   许可证证据本体（Wikimedia
#                                                imageinfo extmetadata / NASA
#                                                images-api 元数据；勿改）
#   .scratch/bullet-assets/evidence/source-hashes.txt  sha256 + 字节 + 像素尺寸
#
# 授权规则（硬性）：只收 Public Domain / CC0，且以 Commons extmetadata 的
#   LicenseShortName ∈ {Public domain, CC0} 或 NASA 官方 PD 政策为证据。
#   不接受 CC-BY/CC-BY-SA、stock 聚合站、「免费商用」说辞或来源不明素材。
#
# 运行：bash tools/bullet-assets/fetch-sources.sh            （已存在则跳过）
#       FORCE=1 bash tools/bullet-assets/fetch-sources.sh    （强制重下）
# 依赖：python3（urllib；网络偶发 SSL EOF 已内置重试）；magick 可选
#
# 注：Wikimedia / NASA 在本机偶发 TLS "unexpected eof while reading"，
#     python urllib 每 URL 最多重试 8 次；仍失败请隔几秒重跑（断点续传：
#     已存在的非空文件会跳过）。
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

python3 - "$@" <<'PY'
import hashlib, json, os, ssl, sys, time, urllib.parse, urllib.request

ROOT = os.getcwd()
S = os.path.join(ROOT, '.scratch/bullet-assets')
SRC = os.path.join(S, 'sources')
LIC = os.path.join(S, 'licenses')
EVI = os.path.join(S, 'evidence')
for d in (SRC, LIC, EVI):
    os.makedirs(d, exist_ok=True)

FORCE = os.environ.get('FORCE') == '1'
UA = ('OWProject-bullet-assets/1.0 (public-domain art research for a free fan '
      'game; repo maintainer contact)')
CTX = ssl.create_default_context()
ALLOWED = {'public domain', 'cc0'}


def req(url, tries=8):
    """GET with retry (Termux/Android TLS 偶发 EOF)。"""
    last = None
    for i in range(tries):
        try:
            r = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(r, timeout=120, context=CTX) as resp:
                return resp.read()
        except Exception as e:  # noqa: BLE001
            last = e
            print(f'    retry {i + 1}/{tries}: {type(e).__name__}')
            time.sleep(2 + i)
    raise SystemExit(f'FAIL {url}: {last}')


def save(url, path):
    if not FORCE and os.path.exists(path) and os.path.getsize(path) > 1024:
        print(f'  skip {os.path.relpath(path, ROOT)}')
        return False
    data = req(url)
    if len(data) < 1024:
        raise SystemExit(f'FAIL too small {url} ({len(data)}B)')
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(data)
    os.replace(tmp, path)
    print(f'  ok   {os.path.relpath(path, ROOT)} ({len(data) // 1024}KB)')
    return True


manifest = json.load(open('tools/bullet-assets/sources.json', encoding='utf-8'))
rows = []
for s in manifest['sources']:
    key = s['key']
    print(f'[{key}] {s["title"]}')
    ev_path = os.path.join(ROOT, s['evidence'])
    if s['kind'] == 'commons':
        q = urllib.parse.urlencode({
            'action': 'query', 'format': 'json', 'titles': s['title'],
            'prop': 'imageinfo', 'iiprop': 'url|size|extmetadata',
            'iiurlwidth': '3840',
        })
        raw = req('https://commons.wikimedia.org/w/api.php?' + q)
        open(ev_path + '.tmp', 'wb').write(raw)
        info = json.loads(raw)
        pages = info.get('query', {}).get('pages', {})
        if not pages:
            raise SystemExit(f'{key}: no Commons page for {s["title"]}')
        page = next(iter(pages.values()))
        ii = (page.get('imageinfo') or [{}])[0]
        em = ii.get('extmetadata') or {}
        lic = (em.get('LicenseShortName') or {}).get('value', '')
        if lic.strip().lower() not in ALLOWED:
            raise SystemExit(f'{key}: license {lic!r} is not PD/CC0 — refusing')
        os.replace(ev_path + '.tmp', ev_path)
        url = ii.get('thumburl') or ii.get('url')
        ext = os.path.splitext(urllib.parse.urlparse(url).path)[1].lower()
        ext = {'': '.jpg', '.jpeg': '.jpg'}.get(ext, ext)
        # 记录实际下载 URL（thumb 优先 3840px），回填 manifest 视图
        local = os.path.join(ROOT, os.path.splitext(s['local'])[0] + ext)
        s['image_url'] = url
        save(url, local)
        s['local_actual'] = os.path.relpath(local, ROOT)
    elif s['kind'] == 'met':
        # 证据 = Met Open Access 对象 JSON（isPublicDomain = true）
        q = urllib.parse.urlencode({'q': ''})
        raw = req('https://collectionapi.metmuseum.org/public/collection/v1/'
                  f'objects/{s["object_id"]}')
        open(ev_path + '.tmp', 'wb').write(raw)
        info = json.loads(raw)
        if info.get('isPublicDomain') is not True:
            raise SystemExit(f'{key}: Met {s["object_id"]} is not public domain')
        os.replace(ev_path + '.tmp', ev_path)
        s['image_url'] = info.get('primaryImage')
        if not s['image_url']:
            raise SystemExit(f'{key}: Met {s["object_id"]} has no primaryImage')
        save(s['image_url'], os.path.join(ROOT, s['local']))
    elif s['kind'] == 'nasa':
        # 证据 = images-api 元数据（title/description/center），NASA 官方 PD 政策
        q = urllib.parse.urlencode({'q': s['nasa_id'], 'media_type': 'image'})
        raw = req('https://images-api.nasa.gov/search?' + q)
        open(ev_path + '.tmp', 'wb').write(raw)
        info = json.loads(raw)
        hit = [it for it in info['collection']['items']
               if it['data'][0].get('nasa_id') == s['nasa_id']]
        if not hit:
            raise SystemExit(f'{key}: NASA search has no {s["nasa_id"]}')
        os.replace(ev_path + '.tmp', ev_path)
        save(s['image_url'], os.path.join(ROOT, s['local']))
    else:
        raise SystemExit(f'{key}: unknown kind {s["kind"]!r}')
    rows.append((key, s['license'], s.get('local_actual') or s['local'],
                 s['image_url']))

# 哈希清单（证据）：sha256 + 字节数 + 像素尺寸（magick 可用时）
lines = ['key\tsha256\tbytes\tpixels\tlocal']
for key, lic, local, url in rows:
    p = os.path.join(ROOT, local)
    h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
    px = ''
    try:
        import subprocess
        px = subprocess.run(['magick', 'identify', '-format',
                             '%wx%h', p], capture_output=True, text=True,
                            check=False).stdout.strip()
    except Exception:  # noqa: BLE001
        pass
    lines.append(f'{key}\t{h}\t{os.path.getsize(p)}\t{px}\t{local}')
open(os.path.join(EVI, 'source-hashes.txt'), 'w', encoding='utf-8').write(
    '\n'.join(lines) + '\n')

# 回填后写回清单（image_url = 实际下载 URL；local = 实际文件名）
man_path = 'tools/bullet-assets/sources.json'
man = json.load(open(man_path, encoding='utf-8'))
by_key = {r[0]: r for r in rows}
for s in man['sources']:
    r = by_key[s['key']]
    s['image_url'] = r[3]
    s['local'] = r[2]
with open(man_path, 'w', encoding='utf-8') as f:
    f.write(json.dumps(man, ensure_ascii=False, indent=2) + '\n')

print(f'\n{len(rows)} sources ready -> .scratch/bullet-assets/sources/')
PY
