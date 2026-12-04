#!/usr/bin/env python3
"""soundmix.py - lay the weapon sounds on a cut at the frames the picture fires them.

  import soundmix
  wav = soundmix.mix(cues, total_s, out_wav, sfx_dir=None)
      cues = [(t_seconds, name, dict(len=seconds, gain=dB, far=0..1))]   names below
      -> a 48 kHz stereo WAV as long as the cut (soft-limited)

The sources are omaha-beach/audio/sfx/*.mp3 (generated with ElevenLabs sound effects v3, one take each; the
prompts are in audio/sfx/README.md).  What each name plays (onsets measured from the files):
  mg42      an MG 42 burst of `len` seconds cut from the file's one long burst (0.38-2.26 s), played 1.2 times
            faster (the take fires about 15 rounds a second, the gun fires 20), then the take's own echo tail.
            THE LEAD SOUND: it is the one take a listener has passed (clean and loud over the bluff shot), so
            every machine-gun burst in a cut is this take, in sync with the picture.  Distance is level, a mild
            low-pass and `echo` (a slapback off the bluff: seconds of delay, 0 = none), never a muffle.
  m1        one M1 shot with its echo (m1_single: the shot is 0.18 s into the take; pitch varied a little)
  shell     a heavy shell or mortar burst close by (shell_burst_heavy: the blast is at the start of the take)
  mortar    the first, thinner burst take: the blast is put AT t (0.45 s into the take); used far off
  ramp      landing-craft engine, then the ramp slamming down: the clang is put AT t (2.28 s into the take)
  fire      the burning craft, looped for `len` seconds
  amb       the bed: filtered noise (wind and surf) with the distant-battle take far under it, `len` seconds
  audition only (not used in a cut): incoming (cracks and strikes, a wall of noise), m1_old (the first M1 take,
            two shots), mg42_distant (fires 11 rounds a second: not an MG 42), raw:<file> (a take as it is)
  vo        the narrator: dict(file=path to a recorded line, gain=dB, default +7).  It is not an effect: while a
            line plays the effects are turned down 11 dB (duck_curve) and come back up after it.
far (0..1) moves a sound away: quieter and duller.  Guns keep their crack (low-pass from 12 kHz down to 3.5 kHz);
blasts go down to 1.2 kHz.  The first mix muffled the MG 42 to 1.2 kHz, 7 dB down, under the `incoming` take: the
listener's verdict was that the sound was only good where the MG 42 played clean.
Nobody in this pipeline can listen: onsets, levels, spectra and rates of fire are measured, and the takes are
judged by the user from an audition reel (tools/audition.py).
"""
import os, subprocess, wave
import numpy as np

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
SFX = os.path.join(HERE, '..', 'audio', 'sfx')
_C = {}


def load(name, sfx_dir=None):
    p = os.path.join(sfx_dir or SFX, name + '.mp3')
    if p not in _C:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'],
                             capture_output=True, check=True).stdout
        a = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)
        _C[p] = a / max(1e-6, np.abs(a).max())
    return _C[p]


def have(name, sfx_dir=None):
    return os.path.exists(os.path.join(sfx_dir or SFX, name + '.mp3'))


def seg(a, t0, t1):
    return a[int(t0 * SR):int(t1 * SR)].copy()


def fade(a, fin=0.004, fout=0.03):
    n0, n1 = min(len(a), int(fin * SR)), min(len(a), int(fout * SR))
    if n0:
        a[:n0] *= np.linspace(0, 1, n0)[:, None]
    if n1:
        a[-n1:] *= np.linspace(1, 0, n1)[:, None]
    return a


def speed(a, k):
    """Resample so the sound plays k times faster (pitch rises with it)."""
    n = int(len(a) / k)
    x = np.linspace(0, len(a) - 1, n)
    return np.stack([np.interp(x, np.arange(len(a)), a[:, c]) for c in range(2)], axis=1)


def lowpass_fft(a, fc):
    S = np.fft.rfft(a, axis=0)
    f = np.fft.rfftfreq(len(a), 1 / SR)
    S *= (1.0 / np.sqrt(1.0 + (f / fc) ** 4))[:, None]
    return np.fft.irfft(S, n=len(a), axis=0)


def loop(a, dur, xf=0.25):
    n, x = int(dur * SR), int(xf * SR)
    out = np.zeros((n + len(a), 2))
    pos = 0
    while pos < n:
        b = a.copy()
        b[:x] *= np.linspace(0, 1, x)[:, None]
        b[-x:] *= np.linspace(1, 0, x)[:, None]
        out[pos:pos + len(b)] += b
        pos += len(a) - x
    return out[:n]


def sound(name, k, sfx_dir=None, **kw):
    ln, far = kw.get('len', 1.0), kw.get('far', 0.0)
    if name == 'mg42':
        a = load('mg42_bursts', sfx_dir)
        want = min(ln * 1.2, 1.80)                                  # seconds of the take needed
        off = 0.38 + (k * 0.137) % max(0.01, 1.84 - want)           # a different stretch of the burst each time
        body = fade(seg(a, off, off + want), 0.002, 0.012)
        tail = fade(seg(a, 2.20, 3.6), 0.012, 0.5)
        out = np.zeros((len(body) + len(tail), 2))
        out[:len(body)] += body
        out[len(body) - int(0.012 * SR):len(body) - int(0.012 * SR) + len(tail)] += tail * 0.9
        out = speed(out, 1.2)
        ech = kw.get('echo', 0.0)
        if ech > 0:                                                 # slapback off the bluff
            d = int(ech * SR)
            e = lowpass_fft(out, 2500.0) * 0.32
            out = np.concatenate([out, np.zeros((d, 2))])
            out[d:] += e
    elif name == 'incoming':
        a = load('incoming_rounds', sfx_dir)
        off = 0.30 + (k * 0.211) % max(0.01, 2.1 - ln)
        out = fade(seg(a, off, off + ln + 0.5), 0.003, 0.5)
    elif name == 'm1':
        out = fade(seg(load('m1_single', sfx_dir), 0.165, 1.35), 0.001, 0.75)
        out = speed(out, 0.93 + 0.035 * (k % 5))
    elif name == 'm1_old':
        a = load('m1_garand_shots', sfx_dir)
        out = fade(seg(a, 0.0, 1.5) if k % 2 == 0 else seg(a, 1.95, 3.6), 0.001, 0.6)
    elif name == 'mg42_distant':
        out = fade(seg(load('mg42_distant', sfx_dir), 0.35, 0.40 + ln + 1.2), 0.002, 0.8)
    elif name.startswith('raw:'):
        out = fade(load(name[4:], sfx_dir).copy(), 0.002, 0.05)
    elif name == 'shell':
        out = fade(load('shell_burst_heavy', sfx_dir).copy(), 0.001, 0.8)
    elif name == 'naval_gun':                                       # a 5-inch gun heard from the beach
        if have('naval_gun_5in', sfx_dir):
            g = load('naval_gun_5in', sfx_dir)
            on = int(np.argmax(np.abs(g).max(axis=1) > 0.25 * np.abs(g).max()))     # the take's report
            out = fade(g[max(0, on - int(0.01 * SR)):].copy(), 0.002, 0.9)
        else:
            out = speed(fade(load('shell_burst_heavy', sfx_dir).copy(), 0.001, 0.9), 0.82)
    elif name == 'engine':                                          # a landing craft's diesel in a seaway
        if have('lcvp_engine', sfx_dir):
            out = fade(loop(load('lcvp_engine', sfx_dir), ln, 0.5), 0.5, 0.6)
        else:                                                       # (a stand-in: a throb on low-passed noise)
            n = int(ln * SR)
            t = np.arange(n) / SR
            nz = lowpass_fft(np.random.default_rng(11).standard_normal((n, 2)), 260.0) * 2.2
            throb = 0.55 + 0.45 * np.clip(np.sin(2 * np.pi * 11.5 * t), 0, 1) ** 2
            out = fade((nz + 0.2 * np.sin(2 * np.pi * 46.0 * t)[:, None]) * throb[:, None], 0.5, 0.6)
    elif name == 'mortar':
        out = fade(load('mortar_burst', sfx_dir).copy(), 0.01, 1.0)
    elif name == 'ramp':
        out = fade(load('ramp_drop', sfx_dir).copy(), 0.4, 1.0)
    elif name == 'fire':
        out = fade(loop(load('craft_fire', sfx_dir), ln), 0.3, 0.4)
    elif name == 'amb':                                             # the bed: surf and wind, the battle far under it
        out = loop(load('battle_ambience', sfx_dir), ln, 0.5) * kw.get('battle', 0.2)
        if have('sea_surf', sfx_dir):
            sea = loop(load('sea_surf', sfx_dir), ln, 1.0)
            out = out + sea[:len(out)] / max(1e-6, np.abs(sea).max()) * kw.get('surf', 0.4)
        else:
            rs = np.random.default_rng(7)
            nz = rs.standard_normal((len(out), 2))
            nz = lowpass_fft(nz, 420.0)
            swell = 0.6 + 0.4 * np.sin(np.linspace(0, ln / 7.0 * 2 * np.pi, len(out)))[:, None]
            out = out + nz / max(1e-6, np.abs(nz).max()) * 0.35 * swell
        out = fade(out, 0.5, 0.8)
    else:
        raise KeyError(name)
    if far > 0:
        guns = name in ('mg42', 'm1', 'm1_old', 'mg42_distant')
        out = lowpass_fft(out, (12000.0 * (1 - far) + 3500.0 * far) if guns else (6000.0 * (1 - far) + 1200.0 * far))
    return out * 10 ** (kw.get('gain', 0.0) / 20.0)


LEAD = dict(mortar=0.45, ramp=2.28, shell=0.01)                                  # seconds into the take of the event itself


def load_file(path):
    """Any audio file as it is (48 kHz stereo, not normalised): the narrator's lines."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)


DUCK_DB = -11.0                                                      # the effects under the narrator


def duck_curve(vo, depth_db=DUCK_DB):
    """1 where nobody speaks, 10^(depth/20) under the narrator: down 0.15 s before a line, up over 0.4 s after."""
    blk = 480                                                        # 10 ms
    nb = len(vo) // blk
    e = np.abs(vo[:nb * blk]).max(axis=1).reshape(nb, blk).max(axis=1)
    act = (e > 0.01).astype(float)
    k = 30                                                           # bridge the pauses inside a line (0.3 s)
    act = np.array([act[max(0, i - k):i + 15].max() for i in range(nb)])
    act = np.convolve(act, np.ones(25) / 25.0, 'same')
    g = 1.0 - (1.0 - 10 ** (depth_db / 20.0)) * act
    return np.interp(np.arange(len(vo)), (np.arange(nb) + 0.5) * blk, g)


def mix(cues, total_s, out_wav, sfx_dir=None):
    n = int(total_s * SR)
    m = np.zeros((n, 2))
    vo = np.zeros((n, 2))
    for k, (t, name, kw) in enumerate(sorted(cues, key=lambda c: c[0])):
        if name == 'vo':                                             # the narrator: dict(file=path, gain=dB)
            s = load_file(kw['file']) * 10 ** (kw.get('gain', 7.0) / 20.0)
            i = max(0, int(t * SR))
            s = s[:max(0, n - i)]
            vo[i:i + len(s)] += s
            continue
        s = sound(name, k, sfx_dir, **(kw or {}))
        i = int((t - LEAD.get(name, 0.0)) * SR)
        if i < 0:
            s, i = s[-i:], 0
        s = s[:max(0, n - i)]
        pan = (kw or {}).get('pan', 0.0)                             # -1 left .. +1 right
        s = s * np.array([min(1.0, 1 - pan), min(1.0, 1 + pan)])[None, :]
        m[i:i + len(s)] += s
    if np.abs(vo).max() > 0:
        m = m * duck_curve(vo)[:, None] + np.tanh(vo)                # the voice's own peaks rounded off
    # soft limiter with a real ceiling of 0.89 (-1 dBFS): unchanged below 0.6, a tanh knee above it.  (The first
    # version, tanh(0.8 m) / tanh(0.8) * 0.89, let loud moments run to 1.34 and clip in the WAV.)
    m = m * 1.07
    a = np.abs(m)
    m = np.where(a < 0.6, m, np.sign(m) * (0.6 + 0.29 * np.tanh((a - 0.6) / 0.29)))
    with wave.open(out_wav, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(m, -1, 1) * 32767).astype('<i2').tobytes())
    return out_wav
