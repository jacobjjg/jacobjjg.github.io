// Dev fixture for the map system: drives the strategic map by URL instead of the director.
//   ?scene=dev/scenes/map_demo.js&view=voyage&u=0.6            one of: pacific_overview japan_expansion voyage hawaii_approach simultaneous_ops aftermath
//   &spec={"layers":{"territory":false},"from":"1941-11-26 06:00"}   any extra map-spec fields as JSON (see src/systems/map/README.md)
//   &routes=wave1 | wave2 | id,id                               tactical route overlay in the 3D world (no view= : stays in the world)
//   &anim=20                                                    play u 0 -> 1 over this many seconds (real time), looping
// In the console: __map.show({ view: 'simultaneous_ops', u: 0.5 }), __map.hide(), __map.setOverlay({ routes: 'wave2', mode: 'flown' })
export default async (app) => {
  const P = app.params, map = app.getSystem('map');
  if (!map) throw new Error('map_demo: the map system is not loaded (add map to ?sys=)');
  window.__map = map;
  if (!P.has('view')) return;
  const spec = { view: P.str('view'), u: P.num('u', 0) };
  if (P.has('spec')) Object.assign(spec, JSON.parse(P.str('spec')));
  map.show(spec);
  const dur = P.num('anim', 0);
  if (dur > 0) {
    // dev convenience only: a real-time sweep of u.  In the film u comes from the director (a pure function of documentary time).
    const t0 = performance.now();
    const tick = () => { map.show({ ...spec, u: (((performance.now() - t0) / 1000) % dur) / dur }); requestAnimationFrame(tick); };
    tick();
  }
};
