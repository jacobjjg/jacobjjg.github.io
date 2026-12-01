"""Builds assets/fonts/TabiLatin-{400,700}.ttf: Latin letters with macrons and a
few symbols the Japanese UI font lacks (romaji such as "rāmen", "≈").
Source: Noto Sans variable font (OFL) from github.com/google/fonts."""
import sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

src, dst = sys.argv[1], sys.argv[2]
chars = set(range(0x100, 0x180)) | {0x2248, 0x1E24, 0x1E25, 0x2103}
for w in (400, 700):
    font = instancer.instantiateVariableFont(TTFont(src), {'wght': w, 'wdth': 100})
    opts = subset.Options()
    opts.layout_features = ['kern', 'ccmp', 'mark', 'mkmk']
    opts.notdef_outline = True
    opts.glyph_names = False
    s = subset.Subsetter(opts)
    s.populate(unicodes=chars)
    s.subset(font)
    font.save(f'{dst}/TabiLatin-{w}.ttf')
    print(w, len(font.getBestCmap()))
