// pp2: print the film's shot list (doc start, duration, id, chapter, sim, rig target) - for picking --doc times of people shots
import script from '../src/systems/director/script.js';
const shots = script.shots || [];
let t = 0;
for (const s of shots) {
  const st = s.start != null ? s.start : t;
  const tgt = s.rig && (typeof s.rig.target === 'string' ? s.rig.target : JSON.stringify(s.rig.target || s.rig.entity || s.rig.pos || '')).slice(0, 60);
  console.log(st.toFixed(1).padStart(7), String(s.dur).padStart(5), s.id.padEnd(22), (s.chapter || '').padEnd(12), JSON.stringify(s.sim).slice(0, 40).padEnd(40), tgt);
  t = st + s.dur;
}
