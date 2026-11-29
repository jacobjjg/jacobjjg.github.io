// Layout arithmetic of the film presentation (renderer-free, no DOM): where the subtitle band, the lower third and the title
// cards go at a given viewport, how many characters fit two subtitle lines, whether a card fits above the band.
// hud.js / dochud.js turn these numbers into CSS variables; tools/mu2-check.mjs asserts them for every card and narration
// line of the film.  The formulas mirror css/hud.css (font clamps) - change both together.

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** The UI unit in CSS px (--ph-em): 12 px on a phone ... 30 px on a very large display. */
export const uiEm = (w, h) => Math.round(clamp(8.5 + 0.0025 * w + 0.0025 * h, 12, 30) * 4) / 4;
/** 'narrow' (portrait phone), 'short' (phone landscape), 'wide'. */
export const shapeOf = (w, h) => (w < 560 ? 'narrow' : h < 480 ? 'short' : 'wide');
/** Portrait: the viewport is taller than wide and narrow enough to be a phone held upright. */
export const isPortraitPhone = (w, h) => w < 560 && h > w * 1.2;

/**
 * The post system's matte (post/index.js, composite shader): picture ratio mix(0.8, 2.39, smoothstep(0.6, 1.2, aspect)) -
 * 2.39:1 on every landscape screen, easing to 4:5 on portrait screens (a 390 x 844 phone gets a 488 px picture with 178 px
 * of black above and below).  Keep the two formulas identical.
 */
export function matteRatio(w, h) {
  const t = clamp((w / Math.max(1, h) - 0.6) / 0.6, 0, 1);
  return 0.8 + (2.39 - 0.8) * t * t * (3 - 2 * t);
}
/** Height (CSS px, unrounded) of each bar post draws at letterbox amount 0..1. */
export function matteBarPx(w, h, amount = 1) {
  return Math.max(0, (h - w / matteRatio(w, h)) / 2) * clamp(amount, 0, 1);
}
/**
 * Does the film furniture (subtitles, lower third, clock) go INTO the black bars instead of inside the picture above them?
 * Yes on every screen narrower than 1.2:1 (portrait phones and tablets: the matte eases toward 4:5 and leaves tall bars) and
 * wherever the full bars are more than 16 % of the height (4:3, 5:4, 16:10 - as before).  16:9 and wider: no.
 */
export function furnitureInBars(w, h) {
  return w / Math.max(1, h) < 1.2 || matteBarPx(w, h, 1) > h * 0.16;
}
/**
 * Height of the letterbox bar the HUD lays its furniture out against (CSS px) at letterbox amount 0..1: the post matte's bar
 * (same formula, matteBarPx) where the furniture sits inside the picture just above / below the bars, 0 where it goes into
 * the bars themselves (furnitureInBars: the clock then sits at the top of the screen and filmLayout centres the subtitle band
 * and the lower third in the bottom bar).
 */
export function letterboxPx(w, h, amount = 1) {
  return furnitureInBars(w, h) ? 0 : Math.round(matteBarPx(w, h, amount));
}
/** Height (px) of the lower third (.ph-lower: serif line 1.55 em / 1.35 em on a narrow screen at line-height 1.2, then the 0.78 em small-caps line). */
export const lowerThirdPx = (w, h) => uiEm(w, h) * ((shapeOf(w, h) === 'narrow' ? 1.35 : 1.55) * 1.2 + 0.78 * (0.4 + 1.4));

/** Subtitle type: { font (px, never below 15), lineH, bandH (two lines + plate padding), maxWidth, chars (budget of one two-line chunk) }. */
export function subtitleBudget(w, h) {
  const em = uiEm(w, h);
  const font = Math.max(15, Math.min(1.42 * em, 0.05 * w));
  const maxWidth = Math.min(0.9 * w, 35 * font);
  const lineH = font * 1.5;
  // average glyph of the sans face is about 0.5 em; 1.1 em of plate padding; 12 % held back so that two balanced lines always suffice
  const chars = Math.max(36, Math.floor(((maxWidth - 1.1 * font) / (font * 0.5)) * 2 * 0.88));
  return { font, lineH, bandH: 2 * lineH + 0.4 * font, maxWidth, chars };
}

/**
 * Vertical layout of the film furniture, all in CSS px measured from the bottom edge unless noted.
 * opts: { lbx (letterbox bar px), barPx (measured height of the transport bar box, 0 when hidden), narr (subtitles showing) }
 * -> { em, shape, inBars (furniture in the black bars, see furnitureInBars), subsBase (resting bottom of the subtitle band), subsBottom (now), lift (px the band is raised by the bar),
 *      bandH, bandTop, lowerBottom, reserved (px at the bottom a title card must stay clear of), room (px a card may use) }
 */
export function filmLayout(w, h, opts = {}) {
  const em = uiEm(w, h), shape = shapeOf(w, h), lbx = opts.lbx || 0, sub = subtitleBudget(w, h);
  // furniture in the bars (portrait, 4:3 ...): the subtitle band and the lower third above it are centred in the full bottom
  // bar (its height at letterbox 1, so nothing moves while the bars ease in); never closer than 0.6 em to the screen edge
  const inBars = furnitureInBars(w, h);
  const subsBase = inBars ? Math.max(0.6 * em, (matteBarPx(w, h, 1) - (sub.bandH + 0.9 * em + lowerThirdPx(w, h))) / 2)
    : shape === 'short' ? Math.max(1.1 * em, lbx + 0.6 * em) : Math.max(0.055 * h, 2 * em, lbx + 0.9 * em);
  // the bar box starts with a transparent gradient (its padding-top): subtitles sit just above the scrubber row
  const barSolid = opts.barPx > 0 ? Math.max(0, opts.barPx - (shape === 'short' ? 1.5 : 2.4) * em) : 0;
  const subsBottom = Math.max(subsBase, barSolid + 0.35 * em);
  const bandTop = subsBottom + sub.bandH;
  const lowerBottom = bandTop + 0.9 * em;
  const reserved = Math.max(lbx, opts.narr ? bandTop + 0.5 * em : 0, barSolid);
  const room = h - lbx - reserved - 1.2 * em;
  return { em, shape, inBars, subsBase, subsBottom, lift: subsBottom - subsBase, bandH: sub.bandH, bandTop, lowerBottom, reserved, room };
}

/** Estimated height (px) of a title card: kicker, title line(s), rule, sub text.  dense: the compact variant (.ph-title-dense). */
export function cardHeight(w, h, { textLen = 16, subLen = 0, kicker = true } = {}, dense = false) {
  const em = uiEm(w, h), shape = shapeOf(w, h), long = textLen > 26, wordy = subLen > 120;
  let title = shape === 'narrow' ? clamp(0.084 * w, 1.9 * em, 3.4 * em) : long ? clamp(0.039 * w, 1.6 * em, 4.6 * em) : clamp(0.054 * w, 1.9 * em, 6.2 * em);
  if (dense) title *= 0.72;
  const titleChars = (0.86 * w) / (title * 0.78);                      // upper case, tracked 0.15 em
  const titleLines = Math.max(1, Math.ceil(textLen / titleChars));
  const subFont = wordy ? clamp(0.013 * w, 1.1 * em, 1.5 * em) : clamp(0.0155 * w, 1.1 * em, 1.8 * em);
  const subWidth = Math.min((wordy ? 46 : 34) * subFont, 0.86 * w);
  const subLines = subLen ? Math.ceil((subLen * subFont * 0.47) / subWidth) : 0;
  const tight = dense || shape === 'short';
  return (kicker ? 0.9 * em * 1.4 + (dense ? 0.5 : tight ? 0.9 : 1.5) * em : 0)
    + titleLines * title * 1.1
    + (subLen ? (dense ? 1.05 : tight ? 1.8 : 3.05) * em + 1 + subLines * subFont * (dense ? 1.36 : 1.45) : 0);
}

/**
 * Does the card fit above what must stay clear at the bottom?  -> { cls: '' | 'ph-title-dense', px, room, hideSubs }
 * hideSubs: not even the compact card fits above the subtitle band - the subtitles give way while this card is up
 * (the card carries the text to read).
 */
export function cardFit(w, h, subLen, narr, barPx = 0, textLen = 16, lbxAmount = 1) {
  const lbx = letterboxPx(w, h, lbxAmount);
  const L = filmLayout(w, h, { lbx, barPx, narr });
  let px = cardHeight(w, h, { textLen, subLen }, false);
  if (px <= L.room) return { cls: '', px, room: L.room, hideSubs: false, reserved: L.reserved, lbx };
  px = cardHeight(w, h, { textLen, subLen }, true);
  if (px <= L.room || !narr) return { cls: 'ph-title-dense', px, room: L.room, hideSubs: false, reserved: L.reserved, lbx };
  const L2 = filmLayout(w, h, { lbx, barPx, narr: false });
  return { cls: 'ph-title-dense', px, room: L2.room, hideSubs: true, reserved: L2.reserved, lbx };
}

/** Split narration into chunks that fit two subtitle lines; returns [{ text, w (cumulative weight 0..1) }]. */
export function chunkNarration(text, budget) {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ');
  const chunks = [];
  let cur = '', quote = false;
  const push = () => { if (cur) chunks.push(cur); cur = ''; };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (cur && cur.length + 1 + w.length > budget) push();
    cur = cur ? `${cur} ${w}` : w;
    for (const ch of w) { if (ch === '"') quote = !quote; else if (ch === '\u201c') quote = true; else if (ch === '\u201d') quote = false; }
    // prefer to break after a sentence end once the chunk is reasonably full - but not inside an open quotation
    if (!quote && /[.!?;:]["'\u201d\u2019)]?$/.test(w) && cur.length > budget * 0.55 && i < words.length - 1) push();
  }
  push();
  // avoid a tiny orphan at the end: rebalance the last two chunks, at the word break nearest the middle, and preferring a
  // break after punctuation (so "in plain / language: ..." becomes "in plain language: / ...")
  if (chunks.length > 1 && chunks[chunks.length - 1].length < budget * 0.22) {
    const all = `${chunks[chunks.length - 2]} ${chunks[chunks.length - 1]}`.split(' ');
    const full = all.join(' ').length, half = full / 2;
    let best = -1, bestScore = Infinity, len = 0;
    for (let k = 1; k < all.length; k++) {
      len += (k > 1 ? 1 : 0) + all[k - 1].length;                 // length of all[0..k-1] joined
      const rest = full - len - 1;
      if (len > budget || rest > budget) continue;
      const punct = /[.,;:!?]["'\u201d\u2019)]?$/.test(all[k - 1]);
      const score = Math.abs(len - half) + (punct ? 0 : budget * 0.3);
      if (score < bestScore) { bestScore = score; best = k; }
    }
    if (best > 0) { chunks[chunks.length - 2] = all.slice(0, best).join(' '); chunks[chunks.length - 1] = all.slice(best).join(' '); }
  }
  const total = chunks.reduce((s, c) => s + c.length + 12, 0);
  let acc = 0;
  return chunks.map((c) => { acc += (c.length + 12) / total; return { text: c, w: acc }; });
}

/** Keyboard: which chapter a key jumps to.  1 - 9, then 0, - and = (the keys to the right of 9) for chapters 10, 11, 12; -1 otherwise. */
export function chapterKeyIndex(code) {
  const m = /^(?:Digit|Numpad)([0-9])$/.exec(code || '');
  if (m) return m[1] === '0' ? 9 : +m[1] - 1;
  if (code === 'Minus' || code === 'NumpadSubtract') return 10;
  if (code === 'Equal' || code === 'NumpadAdd') return 11;
  return -1;
}
/** The key cap shown beside chapter i (0-based) in the chapter menu. */
export const chapterKeyCap = (i) => (i < 9 ? String(i + 1) : i === 9 ? '0' : i === 10 ? '-' : i === 11 ? '=' : '');

/**
 * Display form of film text (subtitles, lower thirds, cards; the narration text itself is frozen): a hyphen between a letter
 * or digit and a digit ('P-40', 'B-17', 'SBD-3', 'YNg-17', 'F-2') is followed by U+2060 WORD JOINER, so a line never breaks
 * inside an aircraft or hull designation ('two P-' / '40 fighters').  The word joiner is invisible and keeps the font's own
 * hyphen glyph (U+2011 would fall back to another font where the face lacks it).
 */
export function keepDesignations(text) {
  return String(text).replace(/([A-Za-z0-9])-(?=\d)/g, '$1-\u2060');
}
