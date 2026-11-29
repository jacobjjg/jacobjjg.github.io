import { build, clock } from '/home/user/jacobjjg.github.io/pearl-harbor/tools/bt5-lib.mjs';
const { plan } = await build();
for (const id of process.argv.slice(2)) {
  const f = plan.flightById.get(id);
  console.log('##', id, clock(f.t0), clock(f.t1), JSON.stringify(f.fate), Object.keys(f).join(','));
  const segs = f.segs || f.segments || f._segs || [];
  for (const s of segs) console.log('  ', s.constructor.name, clock(s.t0), clock(s.t1), s.phase || s.kind || '', s.label || s.note || '', s.path ? s.path.constructor.name : '');
  if (f.events) console.log('  events', JSON.stringify(f.events).slice(0, 300));
}
