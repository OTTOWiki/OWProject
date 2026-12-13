"""下载锁定的 PD/CC0 原图；仅 --refresh 重新选 URL 并发布一套新的清单、证据与字节。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen


def download(url):
    req = Request(url, headers={'User-Agent': 'OWProject-assets/1.0 (public-domain art research)'})
    for attempt in range(8):
        try:
            with urlopen(req, timeout=120) as response:
                return response.read()
        except OSError:
            if attempt == 7:
                raise
            time.sleep(2 + attempt)


def provider(row):
    if 'kind' in row:
        kind = row['kind']
        field = {'commons': 'title', 'met': 'object_id', 'nasa': 'nasa_id'}[kind]
        return kind, str(row[field])
    museum = row['institution']
    if museum.startswith('Wikimedia Commons'):
        kind = 'commons'
    elif museum == 'Cleveland Museum of Art':
        kind = 'cma'
    elif museum == 'The Metropolitan Museum of Art':
        kind = 'met'
    else:
        raise ValueError(f'unknown institution: {museum}')
    return kind, str(row['objectId'])


def evidence_url(kind, ident, background):
    if kind == 'commons':
        return 'https://commons.wikimedia.org/w/api.php?' + urlencode({
            'action': 'query', 'format': 'json', 'titles': ident,
            'prop': 'imageinfo', 'iiprop': 'url|size|extmetadata',
            'iiurlwidth': '2000' if background else '3840',
        })
    if kind == 'met':
        return 'https://collectionapi.metmuseum.org/public/collection/v1/objects/' + ident
    if kind == 'cma':
        return 'https://openaccess-api.clevelandart.org/api/artworks/' + ident
    return 'https://images-api.nasa.gov/search?' + urlencode({'q': ident, 'media_type': 'image'})


def licensed_image(row, raw, background):
    """确认对象身份和授权；返回可供显式刷新使用的地址，不改变锁定下载地址。"""
    data = json.loads(raw)
    kind, ident = provider(row)
    if kind == 'commons':
        page = next(iter(data['query']['pages'].values()))
        info = page['imageinfo'][0]
        license_name = info['extmetadata']['LicenseShortName']['value'].strip().lower()
        if page['title'].replace('_', ' ') == ident.replace('_', ' ') and license_name in ('public domain', 'cc0'):
            if not background and info.get('thumburl'):
                return info['thumburl']
            return info['url']
    elif kind == 'met':
        if str(data['objectID']) == ident and data.get('isPublicDomain') is True:
            return data['primaryImage']
    elif kind == 'cma':
        item = data['data']
        if str(item['id']) == ident and item.get('share_license_status') == 'CC0':
            return item['images']['print']['url']
    elif kind == 'nasa':
        for item in data['collection']['items']:
            if item['data'][0].get('nasa_id') == ident:
                # NASA search 是来源证据，不提供固定的 ~large 规格下载地址。
                return row['image_url']
    raise ValueError(f'{row["key"]}: object or PD/CC0 license mismatch')


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as src:
        for block in iter(lambda: src.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def dimensions(path):
    if not shutil.which('magick'):
        return ''
    return subprocess.check_output(['magick', 'identify', '-format', '%wx%h', str(path) + '[0]'],
                                   text=True).strip()


def publish(staged, tmp):
    """先备份再逐文件原子替换，清单最后发布；中途失败恢复已替换的文件。"""
    replaced = []
    try:
        for target, src in staged.items():
            target.parent.mkdir(parents=True, exist_ok=True)
            backup = None
            if target.exists():
                backup = tmp / f'old-{len(replaced)}'
                shutil.copy2(target, backup)
            os.replace(src, target)
            replaced.append((target, backup))
    except OSError:
        for target, backup in reversed(replaced):
            if backup is None:
                target.unlink()
            else:
                os.replace(backup, target)
        raise


def fetch(root, group, *, refresh=False, force=False, request=download):
    background = group == 'bg-assets'
    scratch = root / '.scratch' / group
    manifest = root / 'tools' / group / 'sources.json'
    data = json.loads(manifest.read_bytes())
    if background:
        rows, base = data, scratch
        url_field, file_field, evidence_field = 'imageUrl', 'file', 'licenseEvidence'
    else:
        rows, base = data['sources'], root
        url_field, file_field, evidence_field = 'image_url', 'local', 'evidence'
    if not refresh:
        for row in rows:
            expected = row.get('sha256')
            if not isinstance(expected, str) or not re.fullmatch('[0-9a-f]{64}', expected):
                raise ValueError(f'{row["key"]}: missing or invalid locked SHA-256')
    cache = scratch / 'evidence/source-cache.json'
    try:
        previous = json.loads(cache.read_bytes())
        if not isinstance(previous, dict):
            previous = {}
    except (FileNotFoundError, ValueError):
        previous = {}
    records = {}
    report = ['key\tsha256\tbytes\tpixels\tlocal']
    scratch.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch) as directory:
        tmp = Path(directory)
        staged = {}

        def stage(target, payload):
            if target in staged:
                raise ValueError(f'duplicate output: {target}')
            path = tmp / f'new-{len(staged)}{target.suffix}'
            path.write_bytes(payload)
            staged[target] = path
            return path

        for row in rows:
            key = row['key']
            if key in records:
                raise ValueError(f'duplicate key: {key}')
            api = evidence_url(*provider(row), background)
            evidence = base / row[evidence_field]
            local = base / row[file_field]
            for target in (local, evidence):
                if scratch.resolve() not in target.resolve().parents:
                    raise ValueError(f'{key}: invalid scratch path {target}')
            saved = previous.get(key, {})
            hit = (not refresh and not force and isinstance(saved, dict) and saved.get('api') == api
                   and 'pixels' in saved
                   and saved.get('url') == row[url_field] and saved.get('local') == row[file_field]
                   and evidence.is_file() and digest(evidence) == saved.get('evidence_sha256')
                   and saved.get('sha256') == row['sha256']
                   and local.is_file() and digest(local) == row['sha256'])
            raw = evidence.read_bytes() if hit else request(api)
            candidate = licensed_image(row, raw, background)
            if refresh:
                if not candidate:
                    raise ValueError(f'{key}: missing image URL')
                row[url_field] = candidate
                if row.get('kind') == 'commons':
                    ext = Path(urlparse(candidate).path).suffix.lower()
                    local = local.with_suffix('.jpg' if ext in ('', '.jpeg') else ext)
                    row[file_field] = local.relative_to(base).as_posix()
            if hit:
                sha, pixels = saved['sha256'], saved['pixels']
                size = local.stat().st_size
            else:
                stage(evidence, raw)
                image = request(row[url_field])
                size = len(image)
                if size < 1024:
                    raise ValueError(f'{key}: image too small ({size} bytes)')
                sha = hashlib.sha256(image).hexdigest()
                if not refresh and sha != row['sha256']:
                    raise ValueError(f'{key}: locked SHA-256 mismatch')
                pixels = dimensions(stage(local, image))
            if refresh:
                row['sha256'] = sha
                if background:
                    if not pixels:
                        raise ValueError('magick required to refresh background dimensions')
                    row['dimensions'] = pixels
            records[key] = dict(api=api, url=row[url_field], local=row[file_field], sha256=sha,
                                evidence_sha256=hashlib.sha256(raw).hexdigest(), pixels=pixels)
            report.append(f'{key}\t{sha}\t{size}\t{pixels}\t{local.relative_to(root).as_posix()}')
            print('cached' if hit else 'fetched', key, size)

        stage(cache, json.dumps(records, indent=2).encode())
        stage(scratch / 'evidence/source-hashes.txt', ('\n'.join(report) + '\n').encode())
        if refresh:
            stage(manifest, (json.dumps(data, ensure_ascii=False, indent=2) + '\n').encode())
        publish(staged, tmp)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('group', choices=['bg-assets', 'bullet-assets'])
    parser.add_argument('--refresh', action='store_true', help='重新下载并更新清单')
    args = parser.parse_args()
    fetch(Path(__file__).resolve().parents[1], args.group, refresh=args.refresh,
          force=os.environ.get('FORCE') == '1')
