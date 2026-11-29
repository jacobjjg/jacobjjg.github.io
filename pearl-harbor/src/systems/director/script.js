// PEARL HARBOR - 7 DECEMBER 1941.  THE FILM.
//
// The director loads this module in place of script_demo.js.  Twelve chapters, about 23 minutes:
//   0 cold open · 1 the road to war · 2 Kido Butai · 3 first shots · 4 launch · 5 a blip at Opana ·
//   6 Tora, Tora, Tora · 7 Battleship Row · 8 the airfields · 9 fighting back · 10 the second wave · 11 aftermath
// Shots live in script_part1.js (chapters 0 - 6) and script_part2.js (7 - 11); helpers in script_lib.js.
//
// Rules this script keeps (checked by tools/script-check.mjs):
//   * every camera is framed on registry entities (ships, flights, places, vignettes) or on impacts of the
//     battle plan - never on hard-coded coordinates of things that have entities - so the film survives
//     berth corrections and re-timed plans;
//   * times of hits come from the plan (event references) where a shot is cut on an explosion;
//   * narration: present tense, <= 30 words a line, 2.6 words/s plus a breath, no overlaps
//     (laid out by finalize()); every factual line is traced to the research in docs/SOURCES.md.
//
// RECONSTRUCTION: ship positions, times of hits and unit routes follow the record (research/*.md);
// the exact path of each aircraft and the movements of individual people are interpolated between
// documented events.  The closing card says so on screen.
import part1 from './script_part1.js';
import part2 from './script_part2.js';
import { finalize } from './script_lib.js';

const script = {
  meta: { title: 'Pearl Harbor - 7 December 1941', version: 1, narrationRate: 2.6 },

  defaults: { letterbox: 1, shake: 1, clock: true },

  // roles with a fallback: the radar system registers the operations van and its two men in the browser (bt5); the node
  // tools build the registry without the site, so there the role falls back to the radar station itself
  cast: { opana_men: ['opana_operators', 'opana_radar'] },

  chapters: [
    { id: 'cold_open', title: 'Sunday Morning', kicker: 'OAHU · 7 DECEMBER 1941', sub: '07:46' },
    { id: 'road', title: 'The Road to War', kicker: 'PART ONE', sub: '1931 – 1941' },
    { id: 'kido', title: 'Kido Butai', kicker: 'PART TWO', sub: '26 November – 6 December 1941' },
    { id: 'first_shots', title: 'First Shots', kicker: 'PART THREE', sub: '03:42 – 07:40' },
    { id: 'launch', title: 'Launch', kicker: 'PART FOUR', sub: '06:00' },
    { id: 'opana', title: 'A Blip at Opana', kicker: 'PART FIVE', sub: '07:02' },
    { id: 'tora', title: 'Tora, Tora, Tora', kicker: 'PART SIX', sub: '07:40 – 07:53' },
    { id: 'row', title: 'Battleship Row', kicker: 'PART SEVEN', sub: '07:55' },
    { id: 'airfields', title: 'The Airfields', kicker: 'PART EIGHT', sub: 'Wheeler · Hickam · Ewa · Kaneohe' },
    { id: 'back', title: 'Fighting Back', kicker: 'PART NINE', sub: '08:00 – 08:45' },
    { id: 'second', title: 'The Second Wave', kicker: 'PART TEN', sub: '08:54' },
    { id: 'aftermath', title: 'Aftermath', kicker: 'PART ELEVEN', sub: 'The toll, and what was not hit' },
  ],

  shots: finalize([...part1, ...part2]),
};

export default script;
