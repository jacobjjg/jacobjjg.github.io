"""Subset the bundled CJK fonts to kana + JIS X 0208 (levels 1 and 2) + Latin + symbols.

Usage: python3 tool/subset_fonts.py <dir with full TTFs> assets/fonts
Full fonts come from github.com/google/fonts (OFL). Rare kanji fall back to the system font.
"""
import sys
from fontTools import subset
from fontTools.ttLib import TTFont

src, dst = sys.argv[1], sys.argv[2]
chars = set(range(0x20, 0x7F)) | set(range(0xA0, 0x180))
chars |= set(range(0x2000, 0x2070)) | set(range(0x2190, 0x2200)) | set(range(0x2460, 0x2474))
chars |= set(range(0x3000, 0x3100)) | set(range(0xFF00, 0xFFF0))
chars |= {0x20AC, 0x2122, 0x2260, 0x2264, 0x2265, 0x2248, 0x25CF, 0x25CB, 0x2605, 0x2606, 0x266A}
for hi in range(0xA1, 0xFF):  # every JIS X 0208 cell, via EUC-JP
    for lo in range(0xA1, 0xFF):
        try:
            chars.add(ord(bytes([hi, lo]).decode('euc_jp')))
        except (UnicodeDecodeError, TypeError):
            pass
jobs = {'ZenKaku-400.ttf': 'ZenKaku-400.ttf', 'ZenKaku-500.ttf': 'ZenKaku-500.ttf', 'ZenKaku-700.ttf': 'ZenKaku-700.ttf',
        'Shippori-600.ttf': 'Shippori-600.ttf', 'BIZUDP-700.ttf': 'BizUD-700.ttf'}
for a, b in jobs.items():
    opts = subset.Options()
    opts.layout_features = ['kern', 'liga', 'palt', 'tnum', 'pnum', 'lnum', 'vert', 'locl', 'ccmp']
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    opts.glyph_names = False
    font = TTFont(f'{src}/{a}')
    s = subset.Subsetter(opts)
    s.populate(unicodes=chars)
    s.subset(font)
    font.save(f'{dst}/{b}')
    print(b, 'ok')
