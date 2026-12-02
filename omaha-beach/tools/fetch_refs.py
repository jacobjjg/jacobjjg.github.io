#!/usr/bin/env python3
"""Download the reference frames named in omaha-beach/LOOK.md into the local cache (never into git: they are
copyrighted film stills, used here only as visual reference while building our own shots).

  python3 omaha-beach/tools/fetch_refs.py [--cache DIR]      # default: $OMAHA_CACHE or ~/.cache/omaha-film

Writes DIR/refs/spr/spr001.jpg .. spr065.jpg (film-grab.com) and DIR/refs/dday/<name>.jpg (dday-overlord.com).
Needs those two hosts to be reachable.
"""
import os, sys, time, urllib.request

UA = 'Mozilla/5.0 (X11; Linux x86_64) reference-fetch/1.0'
SPR = 'https://film-grab.com/wp-content/uploads/photo-gallery/imported_from_media_libray/savingprivateryan{:03d}.jpg'
DDAY = 'https://www.dday-overlord.com/wp-content/uploads/2016/02/saving_private_ryan_il_faut_sauver_soldat_ryan_{}-1.jpg'
DDAY_NAMES = ['barge', 'debarquement_omaha_beach', 'omaha_beach', 'omaha_debarquement', 'mitrailleuse', 'mortier',
              'charge', 'percee', 'tom_hanks_approche', 'tom_hanks_plage', 'tom_hanks_lance_debarquement',
              'tom_hanks_dune', 'tom_hanks_bunker', 'tom_hanks_lance_flamme', 'medecins', 'survivants']


def cache_dir():
    a = sys.argv
    if '--cache' in a:
        return os.path.abspath(os.path.expanduser(a[a.index('--cache') + 1]))
    return os.path.abspath(os.path.expanduser(os.environ.get('OMAHA_CACHE', '~/.cache/omaha-film')))


def get(url, out):
    if os.path.exists(out) and os.path.getsize(out) > 1000:
        return
    os.makedirs(os.path.dirname(out), exist_ok=True)
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    if data[:2] != b'\xff\xd8':
        print('not a JPEG, skipped:', url)
        return
    with open(out, 'wb') as f:
        f.write(data)
    time.sleep(0.3)


def main():
    root = os.path.join(cache_dir(), 'refs')
    for i in range(1, 66):
        get(SPR.format(i), os.path.join(root, 'spr', f'spr{i:03d}.jpg'))
    for n in DDAY_NAMES:
        get(DDAY.format(n), os.path.join(root, 'dday', f'{n}.jpg'))
    print(root)


if __name__ == '__main__':
    main()
