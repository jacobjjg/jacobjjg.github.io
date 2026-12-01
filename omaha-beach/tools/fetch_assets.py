#!/usr/bin/env python3
"""Fetch the third-party (CC0 / free-use) source data the Omaha Beach build needs into a local cache (not in git).

  python3 omaha-beach/tools/fetch_assets.py [--cache DIR]        # default: $OMAHA_CACHE or ~/.cache/omaha-film

What it gets (both from package registries, so it works where only PyPI / npm are reachable):
  mpfb2/      MakeHuman / MPFB2 data - base mesh (hm08), 1,445 shape targets, rigs + weights, skins, poses, walk cycle.
              Licence: CC0 1.0 (anny/data/mpfb2/LICENSE.md).  Taken from the `anny` wheel on PyPI (NAVER, Apache-2.0
              code; the mpfb2 data inside is MakeHuman's CC0 data).
  cmu-mocap/  Eight CMU motion-capture clips as FBX (Keijiro Takahashi's package `jp.keijiro.cmu-mocap` on npm).
              Licence: "free to use for commercial and non-commercial purposes" (CMU Graphics Lab Motion Capture Database).
Prints the cache path; writes cache/SOURCES.json with versions, URLs and licences.
"""
import hashlib, io, json, os, sys, tarfile, urllib.request, zipfile

PYPI_WHEEL = ('anny', '0.6.2')
NPM_PKG = ('jp.keijiro.cmu-mocap', '1.0.1')


def cache_dir():
    a = sys.argv
    if '--cache' in a:
        return os.path.abspath(os.path.expanduser(a[a.index('--cache') + 1]))
    return os.path.abspath(os.path.expanduser(os.environ.get('OMAHA_CACHE', '~/.cache/omaha-film')))


def get(url):
    with urllib.request.urlopen(url, timeout=120) as r:
        return r.read()


def main():
    root = cache_dir()
    os.makedirs(root, exist_ok=True)
    sources = {}
    # ---- MPFB2 data from the anny wheel
    if not os.path.exists(os.path.join(root, 'mpfb2', '3dobjs', 'base.obj')):
        meta = json.loads(get(f'https://pypi.org/pypi/{PYPI_WHEEL[0]}/{PYPI_WHEEL[1]}/json'))
        whl = [u for u in meta['urls'] if u['filename'].endswith('.whl')][0]
        data = get(whl['url'])
        if hashlib.sha256(data).hexdigest() != whl['digests']['sha256']:
            sys.exit('anny wheel: sha256 mismatch')
        z = zipfile.ZipFile(io.BytesIO(data))
        pre = 'anny/data/mpfb2/'
        for n in z.namelist():
            if n.startswith(pre) and not n.endswith('/'):
                out = os.path.join(root, 'mpfb2', n[len(pre):])
                if not os.path.abspath(out).startswith(os.path.join(root, 'mpfb2')):
                    continue
                os.makedirs(os.path.dirname(out), exist_ok=True)
                with open(out, 'wb') as f:
                    f.write(z.read(n))
        sources['mpfb2'] = {'from': whl['url'], 'sha256': whl['digests']['sha256'], 'licence': 'CC0-1.0 (MakeHuman / MPFB2 data)'}
    # ---- CMU mocap FBX from npm
    if not os.path.exists(os.path.join(root, 'cmu-mocap', 'LICENSE')):
        meta = json.loads(get(f'https://registry.npmjs.org/{NPM_PKG[0]}/{NPM_PKG[1]}'))
        tgz = get(meta['dist']['tarball'])
        t = tarfile.open(fileobj=io.BytesIO(tgz), mode='r:gz')
        for m in t.getmembers():
            if not m.isfile() or m.name.endswith('.meta'):
                continue
            rel = m.name.split('/', 1)[1]
            out = os.path.join(root, 'cmu-mocap', rel)
            if not os.path.abspath(out).startswith(os.path.join(root, 'cmu-mocap')):
                continue
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out, 'wb') as f:
                f.write(t.extractfile(m).read())
        sources['cmu-mocap'] = {'from': meta['dist']['tarball'], 'licence': 'CMU Graphics Lab Motion Capture Database: free for commercial and non-commercial use'}
    sp = os.path.join(root, 'SOURCES.json')
    old = json.load(open(sp)) if os.path.exists(sp) else {}
    old.update(sources)
    json.dump(old, open(sp, 'w'), indent=1)
    print(root)


if __name__ == '__main__':
    main()
