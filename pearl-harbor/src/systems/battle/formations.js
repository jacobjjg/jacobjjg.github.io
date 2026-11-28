// Formation slot generators.  A formation is an array of slots, one per member, slot 0 = the leader:
//   slot = [right, up, back]   metres in the leader's levelled heading frame (back > 0 = behind the leader)
// Feed slots to FlightBuilder.followLeader(leader, slot, ...) - or keyframes built with transition() / weave()
// to reshape a formation over time.  Pure data: no three.js, no randomness.
//
// Spacings are centre-to-centre and derive from the wing span so that the same generator serves a 12 m Zero and a
// 15.5 m Kate.  IJN practice in 1941 (shotai of three, chutai of nine, tight vics; the level bombers' five-plane
// arrowheads introduced for this operation) follows research/wave1.json "formationEnroute" / "formationAttack";
// the metre values are estimates from formation photographs - see README "Reconstruction notes".

const S = (o, k, d) => (o && o[k] != null ? o[k] : d);

/**
 * n-plane vic (V).  Member 1 is on the LEFT of the leader, member 2 on the right (IJN shotai convention:
 * No. 2 left rear, No. 3 right rear), 3 further left, 4 further right ...
 * @param {number} n
 * @param {object} [o]  span (m, default 15.5), side (m between neighbours across, default 1.7 span), back (m, default 1.35 span),
 *                      up (m step per rank, default +1.5: wingmen stepped slightly above the leader)
 */
export function vic(n = 3, o = {}) {
  const span = S(o, 'span', 15.5), side = S(o, 'side', 1.7 * span), back = S(o, 'back', 1.35 * span), up = S(o, 'up', 1.5);
  const out = [[0, 0, 0]];
  for (let i = 1; i < n; i++) {
    const rank = Math.ceil(i / 2), sgn = i % 2 === 1 ? -1 : 1;
    out.push([sgn * side * rank, up * rank, back * rank]);
  }
  return out;
}
/** Three-plane shotai. */
export const shotai = (o = {}) => vic(3, o);

/** Place whole sub-formations (arrays of slots) at leader positions; returns one flat array. */
export function compose(subs, anchors) {
  const out = [];
  subs.forEach((sub, k) => { const a = anchors[k] || [0, 0, 0]; for (const s of sub) out.push([s[0] + a[0], s[1] + a[1], s[2] + a[2]]); });
  return out;
}
/** Translate a formation. */
export const offset = (slots, d) => slots.map((s) => [s[0] + d[0], s[1] + d[1], s[2] + d[2]]);

/**
 * Chutai: a vic of shotai (nine aircraft; eight or seven when short - the last shotai is short).
 * @param {number} [n=9]
 * @param {object} [o]  span, shotaiSide (m between shotai leaders across, default 5.2 span), shotaiBack (default 4.6 span), shotaiUp (default 4), + vic options
 */
export function chutai(n = 9, o = {}) {
  const span = S(o, 'span', 15.5);
  const lead = vic(Math.ceil(n / 3), { side: S(o, 'shotaiSide', 5.2 * span), back: S(o, 'shotaiBack', 4.6 * span), up: S(o, 'shotaiUp', 4) });
  const subs = [];
  let left = n;
  for (let k = 0; k < lead.length; k++) { const m = Math.min(3, left); subs.push(vic(m, o)); left -= m; }
  return compose(subs, lead);
}

/** Five-plane arrowhead of the level bombers (the lead bombardier's aircraft at the point). */
export function arrowhead(n = 5, o = {}) {
  const span = S(o, 'span', 15.5);
  return vic(n, { span, side: S(o, 'side', 1.55 * span), back: S(o, 'back', 1.2 * span), up: S(o, 'up', 0) });
}

/**
 * Sub-formations in column (line astern of groups).
 * @param {Array<Array>} subs   e.g. [arrowhead(5), arrowhead(5), arrowhead(4)]
 * @param {object} [o]  gap (m between the rear of one group and the lead of the next, default 150), step (m of height per group, default 0)
 */
export function column(subs, o = {}) {
  const gap = S(o, 'gap', 150), step = S(o, 'step', 0), anchors = [];
  let back = 0;
  subs.forEach((sub, k) => {
    anchors.push([0, step * k, back]);
    back += Math.max(...sub.map((s) => s[2])) + gap;
  });
  return compose(subs, anchors);
}

/**
 * Level-bomber group: five-plane arrowheads in column (research: "three chutai of five ... chutai in column").
 * @param {number[]} counts  aircraft per chutai, e.g. [5, 5, 5] or [5, 5, 4]
 * @param {object} [o]  gap (default 200 m), + arrowhead options
 */
export function levelBomberGroup(counts = [5, 5, 5], o = {}) {
  return column(counts.map((n) => arrowhead(n, o)), { gap: S(o, 'gap', 200), step: S(o, 'step', 0) });
}

/**
 * Dive-bomber group of up to 27: three chutai (each a vic of three shotai), the chutai themselves in a vic
 * ('vic', default) or in column ('column').
 * @param {number[]} counts  aircraft per chutai, e.g. [9, 9, 8]
 */
export function diveBomberGroup(counts = [9, 9, 9], o = {}) {
  const span = S(o, 'span', 14.4), subs = counts.map((n) => chutai(n, { span, ...o }));
  if (S(o, 'arrangement', 'vic') === 'column') return column(subs, { gap: S(o, 'gap', 180), step: S(o, 'step', 0) });
  const lead = vic(counts.length, { side: S(o, 'chutaiSide', 17 * span), back: S(o, 'chutaiBack', 14 * span), up: S(o, 'chutaiUp', 8) });
  return compose(subs, lead);
}

/**
 * Fighter escort: shotai in loose vics, the shotai in a wider vic, stepped up.
 * @param {number} n  aircraft (3 per shotai; the last shotai may be short)
 */
export function fighterGroup(n = 9, o = {}) {
  const span = S(o, 'span', 12);
  return chutai(n, { span, side: S(o, 'side', 3.2 * span), back: S(o, 'back', 2.6 * span), up: S(o, 'up', 3), shotaiSide: S(o, 'shotaiSide', 14 * span), shotaiBack: S(o, 'shotaiBack', 11 * span), shotaiUp: S(o, 'shotaiUp', 12) });
}

/**
 * Line astern (attack string).  @param {object} [o] interval (m between aircraft, default 500), step (m of height per aircraft, default 0),
 *   stagger (m alternately right / left of the leader's track, default 0)
 */
export function lineAstern(n, o = {}) {
  const d = S(o, 'interval', 500), step = S(o, 'step', 0), st = S(o, 'stagger', 0), out = [];
  for (let i = 0; i < n; i++) out.push([i === 0 ? 0 : (i % 2 ? st : -st), step * i, d * i]);
  return out;
}

/** Echelon to one side (the formation dive bombers and fighters peel off from). */
export function echelon(n, o = {}) {
  const span = S(o, 'span', 14.4), sgn = S(o, 'side', 'right') === 'left' ? -1 : 1;
  const side = S(o, 'spacing', 1.8 * span), back = S(o, 'back', 1.4 * span), up = S(o, 'up', 1.5), out = [];
  for (let i = 0; i < n; i++) out.push([sgn * side * i, up * i, back * i]);
  return out;
}

/**
 * Peel-off schedule from an echelon or a vic: the leader goes first, then the aircraft in formation order.
 * @returns {number[]} delay in seconds for each member index
 */
export function peelOff(n, interval = 2.5, o = {}) {
  const groupOf = S(o, 'groupOf', 0), groupGap = S(o, 'groupGap', 0), out = [];
  for (let i = 0; i < n; i++) out.push(i * interval + (groupOf ? Math.floor(i / groupOf) * groupGap : 0));
  return out;
}

/** US two-plane element: wingman off one quarter. */
export function pair(o = {}) {
  const span = S(o, 'span', 11.4), sgn = S(o, 'side', 'right') === 'left' ? -1 : 1;
  return [[0, 0, 0], [sgn * S(o, 'spacing', 4 * span), S(o, 'up', 2), S(o, 'back', 3.5 * span)]];
}
/** Four aircraft as two elements ("finger four" geometry; in 1941 flown by few US units - use for ad-hoc pairs of pairs). */
export function fingerFour(o = {}) {
  const span = S(o, 'span', 11.4), d = S(o, 'spacing', 4 * span), b = S(o, 'back', 3.5 * span);
  return [[0, 0, 0], [-d, 2, b], [d, 2, b], [2 * d, 4, 2 * b]];
}
/** US Navy / Army three-plane section (a vic, looser than the Japanese). */
export const section = (o = {}) => vic(3, { span: S(o, 'span', 12.7), side: S(o, 'side', 2.6 * S(o, 'span', 12.7)), back: S(o, 'back', 2.2 * S(o, 'span', 12.7)), up: S(o, 'up', 2) });

// ---- reshaping over time -------------------------------------------------------------------------------------
const sm = (u) => { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); };
/** Interpolate two formations (same member count): u = 0 -> a, u = 1 -> b, eased. */
export function interpolate(a, b, u) {
  const k = sm(u), n = Math.min(a.length, b.length), out = [];
  for (let i = 0; i < n; i++) out.push([a[i][0] + (b[i][0] - a[i][0]) * k, a[i][1] + (b[i][1] - a[i][1]) * k, a[i][2] + (b[i][2] - a[i][2]) * k]);
  return out;
}
/**
 * Slot keyframes for member i changing from formation a to formation b between t0 and t1
 * (pass the result as the `slot` of followLeader).  Further stages can be appended: transition(a, b, t0, t1, i).concat(...).
 */
export function transition(a, b, t0, t1, i) {
  return [[t0, a[i].slice()], [t1, b[i].slice()]];
}
/**
 * Weaving keyframes: the slot swings from side to side (fighters holding station above slower bombers).
 * @param {number[]} slot  base slot   @param {object} o  t0, t1, amp (m, default 250), period (s, default 70), phase (0..1), every (s between keys, default period / 8)
 */
export function weave(slot, o) {
  const amp = S(o, 'amp', 250), period = S(o, 'period', 70), phase = S(o, 'phase', 0), every = S(o, 'every', period / 8), keys = [];
  const n = Math.max(1, Math.ceil((o.t1 - o.t0) / every));
  for (let i = 0; i <= n; i++) {
    const t = o.t0 + ((o.t1 - o.t0) * i) / n;
    // ease the weave in and out so the slot is the plain one at both ends
    const env = Math.min(1, (t - o.t0) / period, (o.t1 - t) / period);
    keys.push([t, [slot[0] + amp * Math.max(0, env) * Math.sin(2 * Math.PI * ((t - o.t0) / period + phase)), slot[1], slot[2]]]);
  }
  return keys;
}

// ---- measures (used by the validator and the node check) ---------------------------------------------------------
/** Smallest centre-to-centre distance between any two slots. */
export function minSpacing(slots) {
  let m = Infinity;
  for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) m = Math.min(m, Math.hypot(slots[i][0] - slots[j][0], slots[i][1] - slots[j][1], slots[i][2] - slots[j][2]));
  return m;
}
/** Bounding size: { width (across), depth (along), height }. */
export function extent(slots) {
  const mm = (k) => [Math.min(...slots.map((s) => s[k])), Math.max(...slots.map((s) => s[k]))];
  const [x0, x1] = mm(0), [y0, y1] = mm(1), [z0, z1] = mm(2);
  return { width: x1 - x0, height: y1 - y0, depth: z1 - z0 };
}

// ---- parking patterns ----------------------------------------------------------------------------------------
/**
 * Deck park for a launch: aircraft ranged aft in take-off order (index 0 goes first and stands furthest forward;
 * the last stands at the stern), wings spread, in staggered columns.
 * @param {{y:number,xMin:number,xMax:number,zMin:number,zMax:number}} deck  flight deck in ship model space (bow at zMin)
 * @param {number[]} lengths  fuselage length of each aircraft in take-off order (or a count)
 * @param {object} [o]  cols (default 3), aft (m clear of the round-down, default 8), rowPitch (m, default longest + 0.8), colGap (m, default from deck width)
 * @returns {Array<{spot:number[], heading:number}>}  spot = [x, y, z] where the wheels stand
 */
export function deckPark(deck, lengths, o = {}) {
  const L = typeof lengths === 'number' ? new Array(lengths).fill(10.3) : lengths;
  const n = L.length, cols = S(o, 'cols', 3), rows = Math.ceil(n / cols);
  const pitch = S(o, 'rowPitch', Math.max(...L) + 0.8);
  const width = deck.xMax - deck.xMin, xc = 0.5 * (deck.xMax + deck.xMin);
  const colGap = S(o, 'colGap', Math.min(9.6, (width - 9) / Math.max(1, cols - 1)));
  const zLast = deck.zMax - S(o, 'aft', 8) - pitch * 0.5;
  const out = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols), col = i % cols;
    const inRow = Math.min(cols, n - row * cols);
    const x = xc + (col - (inRow - 1) / 2) * colGap;
    // stagger the columns fore and aft so that spread wings interleave instead of touching
    const z = zLast - (rows - 1 - row) * pitch - (inRow > 1 ? (col % 2) * pitch * 0.42 : 0);
    out.push({ spot: [x, deck.y, z], heading: 0 });
  }
  return out;
}
/**
 * A line of parked aircraft on the ground (flight lines at Wheeler, Hickam, Ewa ...).
 * @param {number[]} start [x, z]   @param {number} lineHeading  direction the line runs (deg)   @param {number} n
 * @param {object} [o] spacing (m, default 14), facing (deg the aircraft point; default lineHeading + 90), rows (default 1), rowGap (m, default 22)
 * @returns {Array<{pos:number[], heading:number}>}  pos = [x, z]
 */
export function flightLine(start, lineHeading, n, o = {}) {
  const sp = S(o, 'spacing', 14), rows = S(o, 'rows', 1), rowGap = S(o, 'rowGap', 22), facing = S(o, 'facing', lineHeading + 90);
  const r = (lineHeading * Math.PI) / 180, dx = Math.sin(r), dz = -Math.cos(r), px = Math.cos(r), pz = Math.sin(r);
  const per = Math.ceil(n / rows), out = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / per), k = i % per;
    out.push({ pos: [start[0] + dx * sp * k + px * rowGap * row, start[1] + dz * sp * k + pz * rowGap * row], heading: ((facing % 360) + 360) % 360 });
  }
  return out;
}
