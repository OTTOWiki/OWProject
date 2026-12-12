"""离线微型夹具：python3 -B tools/test_tooling.py；仅使用现有生成期依赖。"""
from contextlib import redirect_stdout
import hashlib
import io
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

import asset_sources

TOOLS = Path(__file__).resolve().parent


class Tooling(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='OW tools ')
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_ecl_requires_valid_input_and_replaces_output(self):
        folder = self.root / 'input [1]'
        output = self.root / 'shots.json'
        output.write_bytes(b'previous')
        old = self.root / 'previous'
        os.link(output, old)
        cmd = [sys.executable, '-B', '-X', 'utf8', str(TOOLS.parent / '.scratch/v3.py'),
               '--ecl', str(folder), '--out', str(output)]
        source = folder / 'test.ecl.txt'
        for content in (None, '', 'unknown', 'void f() {}', 'ins_601();', 'ins_601(1);\nins_601(2'):
            if content is not None:
                folder.mkdir(exist_ok=True)
                source.write_text(content, encoding='utf-8')
            result = subprocess.run(cmd, capture_output=True)
            self.assertNotEqual(result.returncode, 0, content)
            self.assertEqual(output.read_bytes(), b'previous')
        source.write_text('void f() {\nins_606(1, 3, 4);\nins_601(1);\nins_23(7);\n}\n', encoding='utf-8')
        subprocess.run(cmd, check=True, capture_output=True)
        event, = json.loads(output.read_bytes())['events']
        self.assertEqual((event['sub'], event['count'], event['rows'], event['wait_after']), ('f', 3, 4, 7))
        self.assertEqual(old.read_bytes(), b'previous')

    def test_brightness_diagnostic_and_exit(self):
        # 小型无损 RGBA，按文件签名解码；不需要 AVIF 编码器，也不执行生成和预览。
        entry = runpy.run_path(str(TOOLS / 'bullet-assets/build-bullets.py'))
        verify = sys.modules['bullet_verify']
        for name, lo, hi in [('dot', .55, .80), ('laser', .50, .95)]:
            for value in (lo, hi):
                self.assertEqual(verify.brightness_error(name, value), '')
            for gray in (102, 166, 230, 250):
                with self.subTest(name=name, gray=gray):
                    for suffix, level in [('', gray), ('-hi', 10)]:
                        im = Image.new('RGBA', (2, 1), (level, level, level, 255))
                        im.putpixel((1, 0), (0, 0, 0, 0))
                        im.save(self.root / f'{name}{suffix}.avif', format='PNG')
                    log = io.StringIO()
                    with patch.dict(verify.CANVAS, {name: (2, 1)}), redirect_stdout(log):
                        passed = entry['validate']({name}, out=self.root)
                    self.assertEqual(passed, lo <= gray / 255 <= hi)
                    self.assertEqual('BRIGHTNESS!' in log.getvalue(), not passed)
                    self.assertTrue(log.getvalue().rstrip().endswith('OK' if passed else 'FAIL'))

    def test_stereo_codec(self):
        entry = runpy.run_path(str(TOOLS / 'sfx-assets/build-sfx.py'))
        left = [0, .25, -.5, .125, -.25, 0] * 8
        wav = entry['to_wav_bytes']([left, left[::-1]])
        pcm = entry['wav_to_pcm'](wav)
        self.assertEqual(pcm[:4], [0, 0, 8192, -8192])
        flac = entry['encode_flac']([pcm[::2], pcm[1::2]])
        info, samples, sizes = entry['decode_flac'](flac)
        self.assertEqual(samples, pcm)
        self.assertEqual((info['channels'], info['rate'], info['total']), (2, 48000, 48))
        self.assertEqual(info['min_frame'], min(sizes))
        with self.assertRaises(AssertionError):
            entry['decode_flac'](flac[:-1] + bytes([flac[-1] ^ 1]))

    def test_locked_and_refreshed_sources(self):
        for group in ['bullet-assets', 'bg-assets']:
            with self.subTest(group=group), patch.object(asset_sources, 'dimensions', return_value='2x1'):
                self.exercise_fetch(group)

    def test_manifest_locks(self):
        locks = {}
        for group in ('bg-assets', 'bullet-assets'):
            data = json.loads((TOOLS / group / 'sources.json').read_bytes())
            rows = data if group == 'bg-assets' else data['sources']
            for row in rows:
                url = row.get('imageUrl') or row['image_url']
                with self.subTest(group=group, key=row['key']):
                    self.assertRegex(row['sha256'], r'^[0-9a-f]{64}$')
                    self.assertEqual(locks.setdefault(url, row['sha256']), row['sha256'])

    def exercise_fetch(self, group):
        manifest = self.root / 'tools' / group / 'sources.json'
        manifest.parent.mkdir(parents=True)
        scratch = self.root / '.scratch' / group
        local = scratch / 'sources/x.jpg'
        old_url = 'https://fixture.invalid/old.jpg'
        new_url = 'https://fixture.invalid/new.jpg'
        if group == 'bullet-assets':
            row = dict(key='x', kind='met', object_id=123, image_url=old_url,
                       local='.scratch/bullet-assets/sources/x.jpg', evidence='.scratch/bullet-assets/licenses/x.json')
            data = {'sources': [row]}
        else:
            row = dict(key='x', institution='The Metropolitan Museum of Art', objectId=123,
                       imageUrl=old_url, file='sources/x.jpg', licenseEvidence='licenses/x.json')
            data = [row]
        unlocked = json.dumps(data, indent=4).encode()
        manifest.write_bytes(unlocked)
        images = {old_url: b'a' * 1025, new_url: b'b' * 1025}
        seen = []

        def request(url):
            seen.append(url)
            if url.endswith('/objects/123'):
                return json.dumps(dict(objectID=123, isPublicDomain=True, primaryImage=new_url)).encode()
            return images[url]

        def fetch(**options):
            seen.clear()
            with redirect_stdout(io.StringIO()):
                asset_sources.fetch(self.root, group, request=request, **options)

        with self.assertRaisesRegex(ValueError, 'missing or invalid locked SHA-256'):
            fetch()
        self.assertEqual(seen, [])
        self.assertEqual(manifest.read_bytes(), unlocked)
        self.assertFalse(local.exists())
        row['sha256'] = hashlib.sha256(images[old_url]).hexdigest()
        original = json.dumps(data, indent=4).encode()
        manifest.write_bytes(original)
        images[old_url] = b'z' * 1025
        with self.assertRaisesRegex(ValueError, 'locked SHA-256 mismatch'):
            fetch()
        self.assertFalse(local.exists())
        self.assertEqual(manifest.read_bytes(), original)
        images[old_url] = b'a' * 1025
        fetch()
        self.assertEqual(local.read_bytes(), images[old_url])
        self.assertEqual(manifest.read_bytes(), original)
        fetch()
        self.assertEqual(seen, [])
        local.write_bytes(b'c' * 1025)
        fetch()
        self.assertEqual(local.read_bytes(), images[old_url])
        other = old_url.replace('old', 'other')
        images[other] = b'd' * 1025
        row['imageUrl' if group == 'bg-assets' else 'image_url'] = other
        row['sha256'] = hashlib.sha256(images[other]).hexdigest()
        edited = json.dumps(data, indent=4).encode()
        manifest.write_bytes(edited)
        fetch()
        self.assertEqual(local.read_bytes(), images[other])
        self.assertEqual(manifest.read_bytes(), edited)
        images[new_url] = b''
        with self.assertRaises(ValueError):
            fetch(refresh=True)
        self.assertEqual(manifest.read_bytes(), edited)
        self.assertEqual(local.read_bytes(), images[other])
        images[new_url] = b'b' * 1025
        fetch(refresh=True)
        updated = json.loads(manifest.read_bytes())
        current = updated[0] if group == 'bg-assets' else updated['sources'][0]
        self.assertEqual(current.get('imageUrl') or current.get('image_url'), new_url)
        self.assertEqual(local.read_bytes(), images[new_url])
        self.assertEqual(current['sha256'], hashlib.sha256(images[new_url]).hexdigest())
        fetch()
        self.assertEqual(seen, [])
        images[new_url] = b'f' * 1025
        with self.assertRaisesRegex(ValueError, 'SHA-256'):
            fetch(force=True)
        self.assertEqual(local.read_bytes(), b'b' * 1025)

    def test_layer_cache_tracks_recipe_source_and_outputs(self):
        tools = self.root / 'tools/bg-assets'
        tools.mkdir(parents=True)
        scratch = self.root / '.scratch/bg-assets'
        layer = scratch / 'work/tex/crop.png'
        layer.parent.mkdir(parents=True)
        (layer.parent / '.ready').touch()
        source = scratch / 'input with spaces'
        source.write_bytes(b'ABCD')
        recipe = tools / 'build-assets.sh'
        recipe.write_bytes(b'1')
        manifest = tools / 'sources.json'
        manifest.write_text(json.dumps([dict(key='x', file=source.name, imageUrl='a')]))
        script = tools / 'layer_cache.py'
        script.write_bytes((TOOLS / 'bg-assets/layer_cache.py').read_bytes())

        def cache(*args):
            return subprocess.check_output([sys.executable, '-B', str(script), *args], cwd=self.root).decode().splitlines()

        def crop(expected):
            key, state, path = cache('x')
            self.assertEqual(state, expected)
            if state == 'cold':
                offset = int(recipe.read_bytes())
                layer.write_bytes((self.root / path).read_bytes()[offset:offset + 2])
                cache('record', key)
            return layer.read_bytes()

        self.assertEqual(crop('cold'), b'BC')
        self.assertEqual(crop('hot'), b'BC')
        source.write_bytes(b'WXYZ')
        self.assertEqual(crop('cold'), b'XY')
        manifest.write_bytes(manifest.read_bytes().replace(b'"a"', b'"b"'))
        self.assertEqual(crop('cold'), b'XY')
        recipe.write_bytes(b'2')
        self.assertEqual(crop('cold'), b'YZ')
        layer.write_bytes(b'XX')
        self.assertEqual(crop('cold'), b'YZ')
        layer.unlink()
        self.assertEqual(crop('cold'), crop('hot'))


if __name__ == '__main__':
    unittest.main()
