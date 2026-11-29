// Small authoring helpers for the film script (script.js and its parts).  Pure data in, pure data out.
//
//   chapter('row', [shot, shot, ...])       tags every shot with its chapter id
//   say('text', at?)  /  shot.say = [...]   narration lines; ids, durations and start times are laid out by finalize()
//   finalize(shots)                         -> shots with `narration: [{ id, at, text, dur }]`, no overlaps inside the film
//
// Narration timing rule (brief): about 2.6 words per second plus a breath.  A spoken clock time ("07:55",
// "08:06") or a figure counts as the words a narrator would actually say.

export const WORDS_PER_SECOND = 2.6;
export const BREATH = 0.45;        // s added to every line
export const GAP = 0.4;            // s between two lines

/** How many spoken words a line of narration is (figures and clock times read out). */
export function spokenWords(text) {
  let n = 0;
  for (const raw of String(text).split(/\s+/)) {
    const w = raw.replace(/^[^\w]+|[^\w]+$/g, '');
    if (!w) continue;
    if (/^\d{1,2}:\d{2}$/.test(w)) n += 3;                       // "oh-seven fifty-five"
    else if (/^\d{1,3}(,\d{3})+$/.test(w)) n += 5;               // "two thousand four hundred and three"
    else if (/^\d{3,4}$/.test(w)) n += 3;                        // "one eighty-three", "nineteen forty-one"
    else if (/^\d+(\.\d+)?$/.test(w)) n += 1;
    else n += w.split(/[-–—]/).filter(Boolean).length;
  }
  return n;
}

/**
 * Seconds a line needs: 2.6 words per second plus a breath, plus the pauses a narrator makes inside a line of
 * several sentences (0.3 s for every sentence break / colon after the first, 0.1 s for every comma after the
 * first) - measured on the recorded voice (assets/audio/narration/README.md): lines of two or three sentences
 * otherwise overrun their slot by up to a second.
 */
export function lineDur(text) {
  const t = String(text).replace(/(\d),(\d)/g, '$1$2').replace(/(\d)[.:](\d)/g, '$1$2');
  const breaks = (t.replace(/[.!?:;"\u201d]+\s*$/, '').match(/[.!?:;]+["\u201d]?\s/g) || []).length;
  const commas = (t.match(/,\s/g) || []).length;
  const pauses = 0.3 * Math.max(0, breaks - 1) + 0.1 * Math.max(0, commas - 1);
  return Math.max(1.6, Math.round((spokenWords(text) / WORDS_PER_SECOND + BREATH + pauses) * 10) / 10);
}

/** Tag shots with a chapter id. */
export const chapter = (id, shots) => shots.map((s) => ({ ...s, chapter: id }));

/**
 * Turn every shot's `say` (a string, or an array of strings / [at, text] pairs / { at, text, dur }) into
 * `narration`, laid out so that no two lines of the film overlap: a line starts at its own `at` (seconds into
 * the shot; default 0.7 for the first line of a shot) or right after the previous line, whichever is later.
 * A line may start in its shot and run past the cut.  Returns new shot objects (the input is not modified).
 */
export function finalize(shots, { prefix = 'n_' } = {}) {
  let t = 0, busyUntil = -1, k = 0;
  const out = [];
  for (const s of shots) {
    const { say, ...rest } = s;
    const lines = say == null ? [] : Array.isArray(say) && !(say.length === 2 && typeof say[0] === 'number') ? say : [say];
    const narration = [];
    let cursor = 0.7;
    for (const l of lines) {
      const o = typeof l === 'string' ? { text: l } : Array.isArray(l) ? { at: l[0], text: l[1] } : { ...l };
      const dur = o.dur != null ? o.dur : lineDur(o.text);
      let at = o.at != null ? o.at : cursor;
      at = Math.max(at, cursor, busyUntil + GAP - t);
      at = Math.round(at * 10) / 10;
      k += 1;
      narration.push({ id: `${prefix}${String(k).padStart(3, '0')}`, at, text: o.text, dur });
      cursor = at + dur + GAP;
      busyUntil = t + at + dur;
    }
    out.push(narration.length ? { ...rest, narration } : rest);
    t += s.dur;
  }
  return out;
}

// ---- small rig shorthands (plain objects; everything else is written out in the shots) ---------------
export const orbit = (target, dist, az, el, fov = 35, extra = {}) => ({ type: 'orbit', target, dist, az, el, fov, ...extra });
export const chase = (entity, back, up, side = 0, extra = {}) => ({ type: 'chase', entity, back, up, side, ...extra });
/** An orbit that uses the camera hint a vignette carries (people system: entity.info.camera), written out here. */
export const vig = (id, dist, az, el, fov = 30, extra = {}) => ({ type: 'orbit', target: `vig_${id}`, dist, az, el, fov, ...extra });
