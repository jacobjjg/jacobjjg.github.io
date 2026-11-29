// Frame-time governor and first-run tier choice.  Renderer-free and import-free: it only turns frame intervals
// into decisions, so it runs in node (tools/pf-gov-check.mjs simulates slow GPUs, CPU-bound machines, vsync
// quantisation, hitches and cuts against it).  src/core/app.js feeds it and applies what it decides.
//
// What it controls (resolution and detail only - never what is in the picture):
//   k          linear render scale 0.5 .. 1 relative to the tier's pixel ceiling.  Steps down when more than a
//              fifth of the frames in the last second were slower than ~49 fps, steps back up after sustained
//              headroom, with exponential back-off after an up-step that did not hold (no oscillation).
//   liveTier   when the resolution floor is reached (or resolution proved useless: CPU / geometry bound) and the
//              film still runs below ~28 fps, the tier is stepped down LIVE: lower pixel ceilings, a lower floor
//              for k and the app.quality.dyn multipliers.  Fields that systems read once at init (shadows,
//              particle pools, crowd, foliage, cloud march ...) need a reload: the lower tier is remembered
//              (`recommend`) and becomes the starting tier of the next session.
// Never acts in the first second of a shot (tier) / the first 0.4 s after a cut or seek (scale): cuts are seeks,
// and their hitch frames say nothing about the steady frame rate.

export const TIER_ORDER = ['low', 'medium', 'high', 'ultra'];

export const GOV_TUNING = {
  targetMs: 1000 / 60,   // the aim
  downMs: 20.5,          // 80th-percentile frame interval above this = too slow (100 Hz / 2 = 20 ms still passes)
  upMs: 17.6,            // 95th percentile below this = running at the target with no missed frames
  holdMs: 36,            // median above this (< 28 fps) with nothing left to give = the tier is too heavy
  stallMs: 1000,         // a longer gap is not a frame (tab hidden, debugger, system sleep)
  windowS: 1.0,          // statistics window
  evalS: 0.5,            // decide this often
  minSamples: 6,
  downWaitS: 0.9,        // too slow for this long before stepping down
  upWaitS: 4,            // headroom for this long before stepping up (doubles after a failed step, up to maxUpWaitS)
  maxUpWaitS: 128,
  failS: 8,              // an up-step followed by a down-step within this = it did not hold
  kMin: 0.5,             // resolution floor at the built tier (x0.8 per live tier step below it)
  kDown: 0.88, kDownBig: 0.75, kUp: 1.07,
  settleS: 0.5,          // ignore frames after our own change (render targets are reallocated)
  cutHoldS: 0.4,         // ignore frames after a cut / seek
  cutGuardS: 1.0,        // no tier change in the first second of a shot
  tierWaitS: 4,          // below the hold rate at the floor for this long -> tier down
  tierGapS: 8,           // minimum time between tier steps
  tierUpWaitS: 30,       // full resolution with headroom this long -> live tier back up toward the built tier
  recommendUpS: 90,      // ... this long at the built tier, never slowed down -> recommend the next tier for the next session
  uselessS: 60,          // after a descent that bought nothing, leave the resolution alone this long
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Governor {
  /** o: { tier, lockTier, enabled, k, tiers, tuning } */
  constructor(o = {}) {
    const T = (this.T = { ...GOV_TUNING, ...(o.tuning || {}) });
    this.tiers = o.tiers || TIER_ORDER;
    this.built = this.tiers.includes(o.tier) ? o.tier : 'medium';
    this.lockTier = !!o.lockTier;
    this.enabled = o.enabled !== false;
    const N = 256;
    this._iv = new Float32Array(N); this._cpu = new Float32Array(N); this._gpu = new Float32Array(N);
    this._a = new Float32Array(N); this._b = new Float32Array(N);
    this._n = 0; this._head = 0; this._acc = 0;
    this._holdUntil = 0; this._lastCut = -1e12; this._lastEval = 0;
    this._slowT = 0; this._fastT = 0; this._lowT = 0; this._headT = 0;
    this._lastUp = -1e12; this._lastDown = -1e12; this._lastTier = -1e12; this._goodK = null;
    this._descent = null; this._uselessUntil = 0; this._uselessN = 0; this._upAt = -1e12; this._downs = 0; this._recommended = false;
    this.state = {
      enabled: this.enabled, tier: this.built, liveTier: this.built, recommend: null, lockTier: this.lockTier,
      k: clamp(o.k != null ? o.k : 1, T.kMin, 1), kMin: T.kMin,
      medMs: 0, p80Ms: 0, p95Ms: 0, cpuMs: 0, gpuMs: null, fps: 0, bound: '-', timer: 'raf',
      steps: 0, tierSteps: 0, upWait: T.upWaitS, reason: 'start',
    };
  }

  /** Something happened that makes the next frames meaningless: 'cut' | 'seek' | 'resize' | 'stall' | 'change' | 'tier'. */
  note(kind, now) {
    const T = this.T;
    if (kind === 'cut' || kind === 'seek') this._lastCut = now;
    const hold = kind === 'cut' || kind === 'seek' ? T.cutHoldS : kind === 'tier' ? 2 : T.settleS;
    if (now + hold * 1000 > this._holdUntil) this._holdUntil = now + hold * 1000;
    this._n = 0; this._acc = 0;
    if (kind === 'stall') { this._slowT = this._fastT = this._lowT = 0; }
  }

  /**
   * One live frame.  now: ms clock (rAF timestamp); iv: ms since the previous frame; cpu: ms of JS for the frame;
   * gpu: GPU ms from a timer query, or a negative number when unknown.
   * Returns null or an action for the app: { type: 'scale', k } | { type: 'tier', dir, tier, live } | { type: 'recommend', tier }.
   */
  sample(now, iv, cpu = 0, gpu = -1) {
    if (!this.enabled) return null;
    const T = this.T;
    if (!(iv > 0) || iv > T.stallMs) { this.note('stall', now); return null; }
    if (now < this._holdUntil) return null;
    const N = this._iv.length, h = this._head;
    this._iv[h] = iv; this._cpu[h] = cpu; this._gpu[h] = gpu;
    this._head = (h + 1) % N;
    if (this._n < N) this._n++;
    this._acc += iv;
    if (this._acc < T.evalS * 1000 || this._n < T.minSamples) return null;
    const dt = Math.min(2.5, this._acc / 1000);
    this._acc = 0;
    return this._evaluate(now, dt);
  }

  _evaluate(now, dt) {
    const T = this.T, s = this.state, N = this._iv.length, a = this._a, b = this._b;
    // the samples of the last windowS seconds (at least minSamples)
    let m = 0, sum = 0, g = 0, cpuSum = 0;
    for (let i = 1; i <= this._n; i++) {
      const j = (this._head - i + N) % N;
      if (m >= T.minSamples && sum >= T.windowS * 1000) break;
      a[m++] = this._iv[j]; sum += this._iv[j]; cpuSum += this._cpu[j];
      if (this._gpu[j] >= 0) b[g++] = this._gpu[j];
    }
    const iv = a.subarray(0, m); iv.sort();
    const med = iv[m >> 1], p80 = iv[Math.min(m - 1, Math.floor(m * 0.8))], p95 = iv[Math.min(m - 1, Math.floor(m * 0.95))];
    let gpuMed = null;
    if (g >= 3 && g * 3 >= m) { const gs = b.subarray(0, g); gs.sort(); gpuMed = gs[g >> 1]; }
    s.medMs = med; s.p80Ms = p80; s.p95Ms = p95; s.cpuMs = cpuSum / m; s.gpuMs = gpuMed; s.fps = 1000 / med;
    s.timer = gpuMed != null ? 'gpu' : 'raf';

    const slow = p80 > T.downMs, fast = p95 <= T.upMs, veryLow = med > T.holdMs;
    // with a timer: the GPU is the limit unless it is nearly idle (vsync quantises `med`, so compare with the target, not with med)
    const gpuBound = gpuMed != null ? gpuMed > 0.4 * T.targetMs : null;  // null = cannot tell
    const gpuBudget = Math.max(4, 0.9 * (T.targetMs - s.cpuMs));         // what the GPU may spend per frame
    const useless = now < this._uselessUntil || gpuBound === false;      // resolution will not buy frame rate
    const atFloor = s.k <= s.kMin + 1e-3;
    s.bound = !slow ? (fast ? 'vsync' : '-') : gpuBound === false || now < this._uselessUntil ? 'cpu' : gpuBound ? 'gpu' : '?';
    const cutOk = now - this._lastCut >= T.cutGuardS * 1000;

    if (slow) {
      this._fastT = 0; this._headT = 0;
      this._slowT += dt;
      if (!atFloor && !useless && this._slowT >= T.downWaitS) {
        if (!this._descent) this._descent = { k: s.k, med, checked: false };
        let k;
        const failedUp = now - this._lastUp < T.failS * 1000;
        if (failedUp) {                                                  // the last step up did not hold: back to what worked, try later
          s.upWait = Math.min(T.maxUpWaitS, s.upWait * 2);
          k = this._goodK != null && this._goodK < s.k ? this._goodK : s.k * T.kDown;
          this._lastUp = -1e12;
        } else if (gpuBound && gpuMed > 0) {                             // measured: aim straight at the budget
          k = clamp(s.k * Math.sqrt(gpuBudget / gpuMed), s.k * T.kDownBig, s.k * 0.97);
        } else if (this._uselessN > 0) k = s.kMin;                         // resolution was useless before: one probe to the floor, not a staircase
        else k = s.k * (p80 > T.targetMs * 2.4 ? T.kDownBig : T.kDown);    // three or more refresh intervals per frame: big step
        this._lastDown = now; this._slowT = 0; this._downs++;
        if (this._recommended && s.recommend && this.tiers.indexOf(s.recommend) > this.tiers.indexOf(this.built)) s.recommend = null;   // the headroom did not last
        return this._setK(Math.max(s.kMin, k), now, failedUp ? 'step up did not hold' : 'slow');
      }
      if (atFloor && this._descent && !this._descent.checked) {
        this._descent.checked = true;
        if (med > this._descent.med * 0.9 && this._descent.k > s.k + 1e-3) {   // the whole descent bought < 10 %: give the pixels back
          const k = this._descent.k;
          this._descent = null; this._uselessUntil = now + T.uselessS * 1000 * Math.pow(2, Math.min(4, this._uselessN++));
          return this._setK(k, now, 'resolution does not help (CPU / geometry bound)');
        }
      }
    } else { this._slowT = 0; this._descent = null; }

    // below the hold rate with nothing left to give: the tier is too heavy for this machine
    if (veryLow && (atFloor || useless)) this._lowT += dt; else this._lowT = 0;
    if (this._lowT >= T.tierWaitS && !this.lockTier && cutOk && now - this._lastTier >= T.tierGapS * 1000) {
      const i = this.tiers.indexOf(s.liveTier);
      if (i > 0) return this._setTier(i - 1, now, -1);
      s.reason = 'at the floor of the lowest tier';
    }

    if (fast) {
      this._fastT += dt;
      if (s.k < 1 - 1e-3) {
        this._headT = 0;
        const k = Math.min(1, s.k * T.kUp);
        const ok = gpuMed != null
          ? this._fastT >= Math.min(2, s.upWait) && gpuMed * (k / s.k) * (k / s.k) <= 0.92 * gpuBudget   // measured headroom: no trial and error
          : this._fastT >= s.upWait;
        if (ok) {
          if (this._upAt > this._lastDown) s.upWait = Math.max(T.upWaitS, s.upWait / 2);   // the previous step up held: be less patient again
          this._goodK = s.k; this._lastUp = now; this._upAt = now; this._fastT = 0;
          return this._setK(k, now, 'headroom');
        }
      } else {
        this._headT += dt;
        const li = this.tiers.indexOf(s.liveTier), bi = this.tiers.indexOf(this.built);
        if (li < bi && this._headT >= T.tierUpWaitS && cutOk && now - this._lastTier >= T.tierGapS * 1000) return this._setTier(li + 1, now, +1);
        if (li === bi && bi < this.tiers.length - 1 && !this.lockTier && !this._recommended && this._downs === 0 && this._headT >= T.recommendUpS
          && (gpuMed == null || gpuMed < 0.45 * T.targetMs)) {
          this._recommended = true; s.recommend = this.tiers[bi + 1]; s.reason = 'headroom: next session may start one tier up';
          return { type: 'recommend', tier: s.recommend };
        }
      }
    } else { this._fastT = 0; if (slow) this._headT = 0; }
    return null;
  }

  _setK(k, now, reason) {
    const s = this.state;
    k = Math.round(clamp(k, s.kMin, 1) * 1000) / 1000;
    if (k > 0.985) k = 1;
    if (Math.abs(k - s.k) < 1e-3) return null;
    s.k = k; s.steps++; s.reason = reason;
    this.note('change', now);
    return { type: 'scale', k };
  }

  _setTier(index, now, dir) {
    const T = this.T, s = this.state, bi = this.tiers.indexOf(this.built);
    s.liveTier = this.tiers[index];
    s.kMin = Math.round(T.kMin * Math.pow(0.8, Math.max(0, bi - index)) * 1000) / 1000;
    if (s.k < s.kMin) s.k = s.kMin;
    if (dir < 0) { s.recommend = s.liveTier; this._downs++; }
    else if (s.recommend === this.tiers[index - 1]) s.recommend = s.liveTier === this.built ? null : s.liveTier;
    s.tierSteps++; s.reason = dir < 0 ? 'below 30 fps at the resolution floor' : 'sustained headroom';
    this._lastTier = now; this._lowT = 0; this._headT = 0; this._fastT = 0; this._slowT = 0; this._descent = null;
    this.note('tier', now);
    return { type: 'tier', dir, tier: s.liveTier, live: true, k: s.k, kMin: s.kMin };
  }
}

// ---------------------------------------------------------------------------------------------------------
// First-run tier choice.  Conservative on purpose: start lower, let the governor climb (resolution live, the
// tier itself across sessions through `stored`).
// ---------------------------------------------------------------------------------------------------------

/** 'software' | 'mobile' | 'integrated' | 'integrated-fast' | 'apple' | 'apple-pro' | 'discrete-old' | 'discrete' | 'unknown' */
export function classifyGPU(name = '', ua = '', touch = 0) {
  const n = String(name || '');
  if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render|WARP|Mesa OffScreen/i.test(n)) return 'software';
  const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/i.test(ua) && touch > 1);
  if (mobileUA || /Adreno|Mali|PowerVR|Xclipse|Tegra|Apple A\d/i.test(n)) return 'mobile';
  if (/Apple M\d+ (Pro|Max|Ultra)/i.test(n)) return 'apple-pro';
  if (/Apple/i.test(n)) return 'apple';
  if (/NVIDIA|GeForce|Quadro|\bRTX\b|\bGTX\b/i.test(n)) {
    return /\bRTX\b|GTX\s*(1[06]\d\d|10[5-8]0|9[6-9]0)|TITAN|Quadro\s*(RTX|P[2-6]\d00|T\d{3,4})/i.test(n) ? 'discrete' : 'discrete-old';
  }
  if (/Intel/i.test(n)) {
    if (/Arc(\(TM\))?\s*(Pro\s*)?[AB]\d{3}/i.test(n)) return 'discrete';
    if (/Iris(\(R\))?\s*(Xe|Plus|Pro)|\bXe\b|\bArc\b/i.test(n)) return 'integrated-fast';
    return 'integrated';
  }
  if (/Radeon|\bAMD\b|\bATI\b/i.test(n)) {
    if (/\bRX\s*\d{3,4}|Radeon\s*Pro\s*(W\d|5\d00|Vega|VII)|Radeon\s*VII|FirePro\s*W[5-9]/i.test(n)) return 'discrete';
    if (/\b[6-9]\d0M\b/i.test(n)) return 'integrated-fast';             // Radeon 680M / 780M / 890M
    if (/Vega|Radeon(\(TM\))?\s*(R\d\s*)?Graphics|\b\d{3}M\b/i.test(n)) return 'integrated';
    return 'discrete-old';
  }
  return 'unknown';
}

const CLASS_TIER = { software: 'low', mobile: 'low', integrated: 'low', 'integrated-fast': 'medium', apple: 'medium', 'apple-pro': 'high', 'discrete-old': 'medium', discrete: 'high', unknown: 'medium' };
// scene pixels to START with (the governor climbs from there): about 900p for integrated / mobile, 1440p for discrete
const CLASS_START_PIXELS = { software: 0.6e6, mobile: 1.0e6, integrated: 1.0e6, 'integrated-fast': 1.5e6, apple: 2.1e6, 'apple-pro': 3.7e6, 'discrete-old': 1.5e6, discrete: 3.7e6, unknown: 1.5e6 };

/**
 * o: { renderer (unmasked string), ua, touch, dpr, w, h (CSS px), cores, memory (GB), tiers: { low: { pixelRatio, maxPixels }, ... },
 *      stored: { gpu, tier, noUp } | null (what the governor learnt in an earlier session on this GPU) }
 * Returns { tier, k, cls, why }.
 */
export function chooseTier(o = {}) {
  const cls = classifyGPU(o.renderer, o.ua, o.touch);
  let tier = CLASS_TIER[cls] || 'medium';
  const why = [`${cls} GPU -> ${tier}`];
  const idx = (t) => TIER_ORDER.indexOf(t);
  const cap = (t, reason) => { if (idx(tier) > idx(t)) { tier = t; why.push(reason); } };
  if (o.cores && o.cores <= 2) cap('low', `${o.cores} CPU cores -> low`);
  else if (o.cores && o.cores <= 4) cap('medium', `${o.cores} CPU cores -> at most medium`);
  if (o.memory && o.memory <= 2) cap('low', `${o.memory} GB memory -> low`);
  else if (o.memory && o.memory <= 4) cap('medium', `${o.memory} GB memory -> at most medium`);
  const st = o.stored;
  if (st && st.tier && idx(st.tier) >= 0 && st.gpu === (o.renderer || '') && cls !== 'software') {
    if (idx(st.tier) < idx(tier)) { tier = st.tier; why.push(`an earlier session ran below 30 fps -> ${tier}`); }
    else if (idx(st.tier) === idx(tier) + 1 && !st.noUp) { tier = st.tier; why.push(`an earlier session had headroom -> ${tier}`); }
  }
  // starting render scale: no more scene pixels than the class is trusted with before it has been measured
  let k = 1;
  const q = o.tiers && o.tiers[tier];
  if (q && o.w > 0 && o.h > 0) {
    const pr = Math.min(o.dpr || 1, q.pixelRatio);
    const px = Math.min(o.w * o.h * pr * pr, q.maxPixels);
    k = clamp(Math.sqrt((CLASS_START_PIXELS[cls] || 1.5e6) / px), GOV_TUNING.kMin, 1);
    k = Math.round(k * 100) / 100;
    if (k < 1) why.push(`${(px / 1e6).toFixed(1)} MP canvas -> start at ${Math.round(k * 100)} % resolution`);
  }
  return { tier, k, cls, why: why.join('; ') };
}
