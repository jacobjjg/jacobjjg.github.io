// installations dev fixture: a fake battle plan with bomb hits on Hickam and Ford Island buildings, to test the
// stateless burn-out (roofless sooted shell from the impact time on).  ?scene=dev/scenes/ins_damage.js
import { T } from '../../src/core/timeutil.js';
export default async (app) => {
  const ins = app.getSystem('installations'); if (!ins) return;
  const hit = (id, time, dx = 0, dz = 0) => { const o = ins.getObject(id); return { id: 'fx_' + id, t: T(time), kind: 'bomb_hit', pos: [o.x + dx, o.y + o.H, o.z + dz], targetId: null, surface: 'building', size: 1 }; };
  app.plan = { flights: [], parked: [], ordnance: [], fires: [], strafes: [], aa: [], flightById: new Map(),
    impacts: [hit('hickam_hangar_7_9', '08:00'), hit('hickam_hangar_11_13', '08:02'), hit('hickam_barracks_mess_hall', '08:05'), hit('hickam_barracks_wing_4', '08:05'), hit('ford_hangar_6', '07:57'), hit('wheeler_hangar_3', '07:55'), hit('kaneohe_hangar_1', '09:00')],
    impactsBetween() { return []; }, firesActive() { return []; } };
};
