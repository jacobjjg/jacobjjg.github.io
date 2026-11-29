// What the finished plan says about individual aircraft beyond their tracks (run by buildPlan after freeze, renderer-free):
//
//   * Drop tanks: every Japanese A6M2 carries its 330-litre centre-line tank (state(t).load === 'tank') from the deck until
//     it lets it go before combat; then load is null.  info.tankRelease = that time (null: kept for the whole sortie), and a
//     'drop_tank' event at it.  research/environment.json: "330-litre centre-line tank ... carried by the first wave and
//     dropped before combat".  No time is recorded, so the tank goes TANK_LEAD s before the flight's first attack phase or
//     first burst of fire, whichever is earlier (the aircraft renderer's convention, kept so the picture does not change).
//     The second wave's Zeros flew the same distance and are given the tank as well (interpolated; the dossier is silent).
//   * Command: info.command 'hikotaicho' | 'buntaicho' | 'shotaicho' on the leaders the dossiers name (research/wave1.json
//     group leaders, research/wave2.md unit table), with info.commandNote.  Every other aircraft has no info.command.
//
// The flight kit's performance model does not know a 'tank' load (perf.js LOADS), so stall and climb limits are unchanged.

export const TANK_LEAD = 40;      // s before the first attack phase / first gunfire

// rank and post as the dossiers give them; ids are the plan's stable flight ids (the surname is checked against the flight's name)
const COMMAND = [
  ['w1_akagi_level_01', 'hikotaicho', 'Fuchida', 'Cdr Mitsuo Fuchida, Akagi air group commander and leader of the whole strike; first wave, level bombers'],
  ['w1_akagi_torp_01', 'hikotaicho', 'Murata', 'Lt Cdr Shigeharu Murata, overall torpedo leader (observer)'],
  ['w1_akagi_fighter_01', 'hikotaicho', 'Itaya', 'Lt Cdr Shigeru Itaya, overall fighter leader, first wave'],
  ['w1_shokaku_dive_01', 'hikotaicho', 'Takahashi', 'Lt Cdr Kakuichi Takahashi, overall dive-bomber leader, first wave'],
  ['w1_kaga_level_01', 'hikotaicho', 'Hashiguchi', 'Lt Cdr Takashi Hashiguchi, Kaga level bombers'],
  ['w1_hiryu_level_01', 'hikotaicho', 'Kusumi', 'Lt Cdr Tadashi Kusumi, Hiryu level bombers'],
  ['w2_zuikaku_level_01', 'hikotaicho', 'Shimazaki', 'Lt Cdr Shigekazu Shimazaki, commander of the second wave, Zuikaku level bombers'],
  ['w2_soryu_dive_01', 'hikotaicho', 'Egusa', 'Lt Cdr Takashige Egusa, overall dive-bomber leader, second wave'],
  ['w1_kaga_torp_01', 'buntaicho', 'Kitajima', 'Lt Kazuyoshi Kitajima, Kaga torpedo bombers'],
  ['w1_soryu_torp_01', 'buntaicho', 'Nagai', 'Lt Tsuyoshi Nagai, Soryu torpedo bombers'],
  ['w1_hiryu_torp_01', 'buntaicho', 'Matsumura', 'Lt Heita Matsumura, Hiryu torpedo bombers'],
  ['w1_soryu_level_01', 'buntaicho', 'Abe', 'Lt Heijiro Abe, Soryu level bombers'],
  ['w1_zuikaku_dive_01', 'buntaicho', 'Sakamoto', 'Lt Akira Sakamoto, Zuikaku dive bombers'],
  ['w1_kaga_fighter_01', 'buntaicho', 'Shiga', 'Lt Yoshio Shiga, Kaga fighters'],
  ['w1_soryu_fighter_01', 'buntaicho', 'Suganami', 'Lt Masaji Suganami, Soryu fighters'],
  ['w1_hiryu_fighter_01', 'buntaicho', 'Okajima', 'Lt Kiyokuma Okajima, Hiryu fighters'],
  ['w1_shokaku_fighter_01', 'buntaicho', 'Kaneko', 'Lt Tadashi Kaneko, Shokaku fighters'],
  ['w1_zuikaku_fighter_01', 'buntaicho', 'Sato', 'Lt Masao Sato, Zuikaku fighters'],
  ['w2_shokaku_level_01', 'buntaicho', 'Ichihara', 'Lt Tatsuo Ichihara, Shokaku level bombers (Kaneohe)'],
  ['w2_shokaku_level_19', 'buntaicho', 'Irikiin', 'Lt Yoshiaki Irikiin (unverified), Shokaku third division (Ford Island)'],
  ['w2_hiryu_dive_01', 'buntaicho', 'Kobayashi', 'Lt Michio Kobayashi, Hiryu dive bombers'],
  ['w2_akagi_dive_01', 'buntaicho', 'Chihaya', 'Lt Takehiko Chihaya, Akagi dive bombers'],
  ['w2_akagi_dive_10', 'buntaicho', 'Abe', 'Lt Zenji Abe, Akagi dive bombers, second chutai'],
  ['w2_kaga_dive_01', 'buntaicho', 'Makino', 'Lt Saburo Makino, Kaga dive bombers (killed)'],
  ['w2_akagi_ftr_01', 'buntaicho', 'Shindo', 'Lt Saburo Shindo, overall fighter leader, second wave'],
  ['w2_kaga_ftr_01', 'buntaicho', 'Nikaido', 'Lt Yasushi Nikaido, Kaga fighters'],
  ['w2_soryu_ftr_01', 'buntaicho', 'Iida', 'Lt Fusata Iida, Soryu fighters (killed at Kaneohe)'],
  ['w2_hiryu_ftr_01', 'buntaicho', 'Nono', 'Lt Sumio Nono, Hiryu fighters'],
  ['w2_soryu_ftr_04', 'shotaicho', 'Fujita', 'Lt (jg) Iyozo Fujita, Soryu fighters; led them home after Iida was lost'],
];

/** First time a step track takes a value (or Infinity). */
function firstOf(track, value) { for (let i = 0; i < track.t.length; i++) if (track.v[i] === value) return track.t[i]; return Infinity; }

/** Drop tanks and command titles; returns a small report { tanks, kept, command, problems }. */
export function finishCrews(plan) {
  const rep = { tanks: 0, kept: 0, command: 0, problems: [] };
  for (const f of plan.flights) {
    if (f.type !== 'a6m' || f.side !== 'jp' || !f._load) continue;
    if (f._load.v.some((v) => v != null)) continue;            // something else is carried: leave it
    if (f.info && f.info.tank === false) continue;
    const gun = f.events.find((e) => e.type === 'gunfire');
    const tA = Math.min(firstOf(f._phase, 'attack'), gun ? gun.t : Infinity);
    const lift = f.events.find((e) => e.type === 'liftoff');
    let tR = Number.isFinite(tA) ? tA - TANK_LEAD : null;
    if (tR != null && lift && tR < lift.t + 60) tR = lift.t + 60;
    if (tR != null && tR >= f.t1) tR = null;
    f._load.v[0] = 'tank';
    if (tR != null) {
      f._load.set(tR, null);
      f.events.push({ t: tR, type: 'drop_tank' });
      f.events.sort((a, b) => a.t - b.t);
      rep.tanks++;
    } else rep.kept++;
    f.info = f.info || {};
    f.info.tank = true; f.info.tankRelease = tR;
    f.info.tankBasis = f.wave === 1 ? 'research: carried by the first wave and dropped before combat; time interpolated (40 s before the first attack)' : 'interpolated: the second wave flew the same distance; time 40 s before the first attack';
  }
  for (const [id, command, surname, note] of COMMAND) {
    const f = plan.flightById ? plan.flightById.get(id) : plan.flights.find((x) => x.id === id);
    if (!f) { rep.problems.push(`command: no flight ${id}`); continue; }
    if (!String(f.name || '').includes(surname) && !JSON.stringify(f.info || {}).includes(surname)) rep.problems.push(`command: ${id} is not ${surname}'s aircraft (${f.name})`);
    f.info = f.info || {};
    f.info.command = command; f.info.commandNote = note; f.info.commandBasis = 'research (wave1.json group leaders, wave2.md unit table)';
    rep.command++;
  }
  return rep;
}
