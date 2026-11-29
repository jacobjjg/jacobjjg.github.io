"""Machine 'listening' check of the recorded narration.

  pip install --target /some/dir pocketsphinx        # bundles a US-English model; no download at run time
  PH_PY=/some/dir python3 tools/narrate-listen.py assets/audio/narration out.json [n_001,n_006,...]


For every clip: free recognition with pocketsphinx's bundled US-English model, compared word by word with the
spoken text; forced alignment of the spoken text to find words squeezed into the clip's end (a clip cut short);
leading / trailing silence and the level of the last 60 ms from ffmpeg.  Weak recogniser: read the outliers."""
import json, os, re, subprocess, sys, difflib
if os.environ.get('PH_PY'): sys.path.insert(0, os.environ['PH_PY'])   # a pip --target folder
from pocketsphinx import Decoder
ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = 'x x twenty thirty forty fifty sixty seventy eighty ninety'.split()
def num2words(n):
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + ('' if n % 10 == 0 else ' ' + ONES[n % 10])
    if n < 1000: return ONES[n // 100] + ' hundred' + ('' if n % 100 == 0 else ' ' + num2words(n % 100))
    if 1900 <= n <= 1999: return num2words(n // 100) + ' ' + (num2words(n % 100) if n % 100 >= 10 else 'oh ' + ONES[n % 100])
    if n < 1000000: return num2words(n // 1000) + ' thousand' + ('' if n % 1000 == 0 else ' ' + num2words(n % 1000))
    return str(n)
NAR = sys.argv[1]; OUT = sys.argv[2]; only = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
L = json.load(open(os.path.join(NAR, 'lines.json')))['lines']; M = json.load(open(os.path.join(NAR, 'manifest.json')))['files']
def norm(s):
    s = s.replace('-', ' ').replace('—', ' ').replace('–', ' ')
    s = re.sub(r'(\d),(\d)', r'\1\2', s)
    s = re.sub(r'\d+', lambda m: ' ' + num2words(int(m.group(0))) + ' ', s)
    s = s.replace('-', ' ')
    return [w for w in re.sub(r"[^a-z' ]", ' ', s.lower()).split() if w]
def pcm(f):
    return subprocess.run(['ffmpeg', '-v', 'quiet', '-i', f, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], capture_output=True).stdout
def silences(f):
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', f, '-af', 'silencedetect=n=-40dB:d=0.12', '-f', 'null', '-'], capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', r)]; en = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r)]
    dur = float(re.search(r'Duration: (\d+):(\d+):([\d.]+)', r).groups()[2]) + 60 * float(re.search(r'Duration: (\d+):(\d+):([\d.]+)', r).groups()[1])
    return st, en, dur
dec = Decoder(); res = []
for ln in L:
    if only and ln['id'] not in only: continue
    f = os.path.join(NAR, M[ln['id']]); raw = pcm(f); text = ln.get('spoken') or ln['text']; ref = norm(text)
    dec.start_utt(); dec.process_raw(raw, full_utt=True); dec.end_utt(); hyp = (dec.hyp().hypstr if dec.hyp() else '').split()
    sm = difflib.SequenceMatcher(a=ref, b=hyp, autojunk=False); match = sum(b.size for b in sm.get_matching_blocks())
    tail_ref = ref[-3:]; tail_hit = sum(1 for w in tail_ref if w in hyp[-6:])
    # forced alignment
    al = None
    try:
        dec.set_align_text(' '.join(ref)); dec.start_utt(); dec.process_raw(raw, full_utt=True); dec.end_utt()
        segs = [(s.word, s.start_frame / 100.0, (s.end_frame - s.start_frame + 1) / 100.0) for s in dec.seg() if s.word not in ('<sil>', '<s>', '</s>', '(NULL)')]
        al = segs
    except Exception as e:
        al = 'align failed: ' + str(e)[:80]
        dec = Decoder()
    if isinstance(al, list):
        dec = Decoder()   # back to free recognition for the next clip
    st, en, dur = silences(f)
    lead = en[0] if st and st[0] < 0.01 and en else 0.0
    trail = (dur - st[-1]) if st and (not en or st[-1] > en[-1] - 1e-6 or len(st) > len(en)) else 0.0
    tail = raw[-int(0.06 * 32000):]; import array, math
    a = array.array('h', tail); rms = math.sqrt(sum(x * x for x in a) / max(1, len(a))) if a else 0
    last_db = 20 * math.log10(max(rms, 1) / 32768)
    r = {'id': ln['id'], 'text': text, 'dur': round(dur, 2), 'slot': ln.get('slot'), 'words': len(ref), 'hyp': ' '.join(hyp),
         'recall': round(match / max(1, len(ref)), 2), 'extra': max(0, len(hyp) - len(ref)), 'tailHit': f'{tail_hit}/{len(tail_ref)}',
         'lead': round(lead, 2), 'trail': round(trail, 2), 'lastDb': round(last_db, 1),
         'align': al if isinstance(al, str) else [[w, round(s, 2), round(d, 2)] for w, s, d in al[-4:]],
         'alignedWords': None if isinstance(al, str) else len(al)}
    res.append(r); print(r['id'], r['recall'], r['tailHit'], 'trail', r['trail'], 'lastDb', r['lastDb'], '|', r['hyp'][-70:], flush=True)
json.dump(res, open(OUT, 'w'), indent=1)
