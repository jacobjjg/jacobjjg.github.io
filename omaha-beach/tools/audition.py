#!/usr/bin/env python3
"""audition.py - a reel of the sound takes, one after another, each under a card with its letter and name.

  python3 omaha-beach/tools/audition.py OUT.mp4 [SPEC.json]

Nobody in the build can listen, so the takes are judged by ear by the user: they play the reel and answer with the
letters that are good or bad.  SPEC.json is a list of [label, sound name, {kwargs}, seconds] (names as in
soundmix.py; "raw:<file>" plays a take as it is); without it the reel is REEL below (Omaha Beach's takes).
"""
import json, os, subprocess, sys, tempfile, wave
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import soundmix
from board import font

REEL = [
    ['MG 42 burst (the one over the bluff shot)', 'mg42', dict(len=0.95), 2.6],
    ['MG 42 as it now plays in the beach shots (further off, echo)', 'mg42', dict(len=0.6, gain=-2, far=0.3, echo=0.24), 2.6],
    ['M1 rifle, new take: three shots', 'm1x3', {}, 3.2],
    ['M1 rifle, first take', 'raw:m1_garand_shots', {}, 4.0],
    ['Shell burst, new heavy take', 'shell', {}, 3.6],
    ['Mortar burst, first take', 'mortar', {}, 3.4],
    ['Landing craft engine, then the ramp drops', 'ramp', {}, 5.2],
    ['Burning landing craft', 'fire', dict(len=3.5), 3.8],
    ['Background bed (wind, surf, distant battle)', 'amb', dict(len=5.0, gain=-6), 5.2],
    ['Rounds coming in (now removed from the cut)', 'incoming', dict(len=1.2), 2.4],
    ['"Distant MG 42" take (slow: 11 rounds a second, not used)', 'mg42_distant', dict(len=1.6), 3.2],
]
W, H, SR = 960, 540, soundmix.SR


def main():
    out = sys.argv[1]
    reel = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else REEL
    tmp = tempfile.mkdtemp()
    t, cues, n = 0.0, [], 0
    for i, (label, name, kw, sec) in enumerate(reel):
        letter = chr(65 + i)
        if name == 'm1x3':
            cues += [(t + 0.3 + 0.75 * j, 'm1', {}) for j in range(3)]
        else:
            cues.append((t + 0.3 + soundmix.LEAD.get(name, 0.0), name, kw))
        im = Image.new('RGB', (W, H), (10, 10, 10))
        d = ImageDraw.Draw(im)
        d.text((60, 150), letter, fill=(235, 200, 90), font=font(150))
        d.text((60, 350), label, fill=(225, 225, 225), font=font(28))
        d.text((60, 400), f'{i + 1} of {len(reel)}', fill=(130, 130, 130), font=font(22))
        for _ in range(int(round(sec * 24))):
            im.save(os.path.join(tmp, f'f_{n:05d}.png')); n += 1
        t += sec
    # each take alone, each card's sound cut off at the next card
    m = np.zeros((int(t * SR), 2))
    ends = np.cumsum([r[3] for r in reel])
    for k, (tc, name, kw) in enumerate(cues):
        s = soundmix.sound(name, k, **kw)
        end = next(e for e in ends if e > tc)
        i = int((tc - soundmix.LEAD.get(name, 0.0)) * SR)
        s = s[:max(0, int((end - 0.05) * SR) - i)]
        s = soundmix.fade(s, 0.002, 0.08)
        m[i:i + len(s)] += s
    m = np.clip(m * 0.85, -1, 1)
    wav = os.path.join(tmp, 'a.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((m * 32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '24', '-i', os.path.join(tmp, 'f_%05d.png'),
                    '-i', wav, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-c:a', 'aac', '-b:a', '192k',
                    '-shortest', out], check=True)
    print('audition', out, f'{t:.1f} s', ' '.join(f'{chr(65 + i)}@{e - r[3]:.1f}' for i, (r, e) in enumerate(zip(reel, ends))))


if __name__ == '__main__':
    main()
