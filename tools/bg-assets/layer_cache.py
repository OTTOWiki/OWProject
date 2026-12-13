"""背景共享图层及 master 的输入和产物指纹。只在整组生成成功后发布。"""
import hashlib
import json
from pathlib import Path
import sys


SCRATCH = Path('.scratch/bg-assets')
TOOLS = Path('tools/bg-assets')
WORK = SCRATCH / 'work'
STAMP = WORK / 'layers.json'


def sha(path):
    with path.open('rb') as src:
        digest = hashlib.sha256()
        for chunk in iter(lambda: src.read(1024 * 1024), b''):
            digest.update(chunk)
        return digest.hexdigest()


def inputs(keys):
    manifest = TOOLS / 'sources.json'
    sources = {row['key']: row for row in json.loads(manifest.read_bytes())}
    paths = [SCRATCH / sources[key]['file'] for key in keys]
    # 裁切、调色、随机种子和共享函数都在同一个配方脚本里。
    recipe = [manifest, TOOLS / 'build-assets.sh', TOOLS / 'layer_cache.py']
    hashes = [sha(path) for path in recipe + paths]
    signature = hashlib.sha256(''.join(hashes).encode()).hexdigest()
    return signature, paths


def outputs():
    return {p.relative_to(WORK).as_posix(): sha(p)
            for folder in ('tex', 'masters') for p in (WORK / folder).glob('*.png')}


def reusable(signature):
    try:
        cached = json.loads(STAMP.read_bytes())
    except (FileNotFoundError, ValueError):
        return False
    return (cached.get('inputs') == signature and bool(cached.get('outputs'))
            and cached['outputs'] == outputs())


def record(signature):
    result = {'inputs': signature, 'outputs': outputs()}
    tmp = STAMP.with_suffix('.tmp')
    tmp.write_text(json.dumps(result, indent=2), encoding='utf-8')
    tmp.replace(STAMP)


if __name__ == '__main__':
    if sys.argv[1] == 'record':
        record(sys.argv[2])
    else:
        signature, paths = inputs(sys.argv[1:])
        # Git Bash + Windows Python：固定 LF，路径按行输出，不经 shell 求值。
        plan = [signature, 'hot' if reusable(signature) else 'cold', *(p.as_posix() for p in paths)]
        sys.stdout.buffer.write(('\n'.join(plan) + '\n').encode())
