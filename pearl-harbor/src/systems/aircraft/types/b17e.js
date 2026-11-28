// Boeing B-17E - the 88th Reconnaissance Squadron's aircraft (and two of the 38th's) that arrived unarmed during the attack.
// Length 22.5 m, large dorsal fin, tail gun position, dorsal and ventral turrets.  Factory olive drab over neutral gray.
import { usArmyMarks } from '../planekit_parts.js';
import { buildB17 } from './_b17.js';

export const meta = {
  id: 'b17e', name: 'Boeing B-17E Flying Fortress', side: 'us', nat: 'army', defaultUnit: '',
  span: 31.62, length: 22.5, height: 5.84, cruiseKn: 195, maxKn: 276, crew: 10, gearTrack: 6.44, propDiameter: 3.53, engines: 4,
  schemes: ['army_od'],
  loads: {},
  panel: [0.9, 0.6, 0.8],
  wreck: { rootX: 1.2, zA: -3.0, zB: 4.6 },
  marks: usArmyMarks({ wing: [12.8, 0.75, 1.05], fus: [7.9, 0.15, 0.62], army: [9.8, 0.8, 1.0], fin: [12.3, 2.9, 0.3] }),
};
export function build(k) { buildB17(k, true); }
