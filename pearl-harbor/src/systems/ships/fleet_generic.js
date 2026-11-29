// Ships system - generic kit specs (plain data, renderer-free).
//
// The class catalogues in classes/*.js are written by other agents; until a class exists there, the ships
// system draws the ship from one of these parametric stand-ins: a kit-built hull of the true length and beam
// with the superstructure arrangement typical of the type (funnel count, turret layout, flight deck, island
// side ...).  They are deliberately light (far LOD ~200-500 triangles) and honest: `spec.generic = true`.
//
//   genericSpec(rec)      rec = a record of data/ships.json  ->  kit spec ({ name, key, palette, hull, parts })
//   fallbackAnchors(rec)  model-space anchors derived from dimensions only (node / before the model exists)
//
// Layout fractions are along the hull from the bow (0) to the stern (1).  Sources for the arrangements: general
// knowledge of the classes (funnels, turrets, island side from research/kido_butai.json); nothing is measured.

const lerp = (a, b, k) => a + (b - a) * k;
/** rectangle outline in the kit's winding (port-fore, starboard-fore, starboard-aft, port-aft) */
const rectXZ = (xa, xb, z0, z1) => { const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb); return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; };
function tableAt(tbl, f) { if (f <= tbl[0][0]) return tbl[0][1]; for (let i = 1; i < tbl.length; i++) if (f <= tbl[i][0]) return lerp(tbl[i - 1][1], tbl[i][1], (f - tbl[i - 1][0]) / (tbl[i][0] - tbl[i - 1][0])); return tbl[tbl.length - 1][1]; }

/** context shared by the templates: Z(f), deck height, part list */
function begin(rec, o) {
  const L = rec.length, B = rec.beam, D = rec.draught || Math.max(1.2, B * 0.3);
  const fb = o.fb ?? Math.max(1.2, Math.min(8, L * 0.042));
  const sheer = o.sheer || [[0, fb * (o.bowRise ?? 1.32)], [0.28, fb * 1.02], [1, fb * (o.sternRise ?? 0.96)]];
  const brk = o.brk || null;
  const hull = {
    length: L, beam: B, draught: D, freeboard: sheer, ...(brk ? { break: brk } : {}),
    bow: o.bow || { type: 'raked', overhang: L * 0.028, forefoot: Math.min(3, D * 0.6) },
    stern: o.stern || { type: 'cruiser', overhang: L * 0.015, cutaway: L * 0.08 },
    entrance: o.entrance ?? 0.4, entranceN: 1.8, run: o.run ?? 0.34, deckEntrance: o.deckEntrance ?? 0.34, deckEntranceN: 2.2, deckRun: o.deckRun ?? 0.3,
    bilge: o.bilge ?? 3.2, flare: o.flare ?? 1.6, tumblehome: o.tumblehome ?? 0.1,
    shafts: o.shafts ?? 2, propDia: o.propDia ?? Math.max(0.6, Math.min(4.2, D * 0.62)), rudders: 1, deck: 'steel', boot: { lo: -0.3, hi: Math.min(0.35, fb * 0.2) },
    ...(o.bilgeKeel === false ? {} : { bilgeKeel: { t0: 0.38, t1: 0.62, depth: Math.min(0.6, B * 0.04) } }),
  };
  const Z = (f) => (f - 0.5) * L;
  const deckY = (f) => tableAt(sheer, f) - (brk && f > brk.t ? brk.drop : 0);
  const c = { rec, L, B, D, fb, Z, deckY, hull, parts: [], jp: rec.side === 'jp' };
  c.add = (...p) => { c.parts.push(...p); return c; };
  /** superstructure block from f0 to f1, half width w, on y0 (default deck), height h; returns its top y */
  c.house = (f0, f1, w, h, o2 = {}) => { const y0 = o2.y0 ?? deckY((f0 + f1) / 2) - 0.12; c.parts.push({ kind: 'deckhouse', shape: { z0: Z(f0), z1: Z(f1), w, front: o2.front || 'flat', back: o2.back || 'flat', rf: o2.rf, rb: o2.rb }, y0, h: h + (o2.y0 == null ? 0.12 : 0), far: o2.far !== false, doors: o2.doors, windows: o2.windows, portholes: o2.portholes, rail: o2.rail, top: o2.top, walk: o2.walk, part: o2.part }); return y0 + h + (o2.y0 == null ? 0.12 : 0); };
  c.funnel = (f, h, rx, rz, o2 = {}) => c.parts.push({ kind: 'funnel', part: o2.part, at: [o2.x || 0, o2.y ?? null, Z(f)], height: h, rx, rz, rake: o2.rake ?? 3, casing: { h: Math.min(1.2, h * 0.15), grow: 0.3 }, cap: o2.cap });
  c.mast = (f, y, h, o2 = {}) => c.parts.push({ kind: 'mast_pole', part: o2.part, at: [o2.x || 0, y, Z(f)], height: h, r: o2.r ?? Math.max(0.12, h * 0.014), rake: o2.rake ?? 2, crow: o2.crow ? { y: h * 0.55, r: 0.6 } : undefined, yards: o2.yards === false ? undefined : [{ y: h * 0.72, span: o2.span ?? Math.min(8, B * 0.5) }], gaff: o2.gaff ? { y: h * 0.6, len: 2.6 } : undefined });
  c.gun = (type, f, o2 = {}) => c.parts.push({ kind: 'gun', type, at: [o2.x || 0, o2.y ?? null, Z(f)], train: o2.train ?? (f > 0.5 ? 180 : 0), mirror: o2.mirror, tub: o2.tub });
  c.turret = (f, y, train, guns, cal, size, o2 = {}) => c.parts.push({ kind: 'turret', at: [0, y ?? deckY(f) + (o2.up || 0.4), Z(f)], train, guns, caliber: cal, size, barbette: o2.barbette ?? { r: size.w * 0.4 }, rangefinder: o2.rangefinder, spacing: o2.spacing });
  c.boats = (f, type = 'whaleboat26', y) => { const x = B * 0.33; c.parts.push({ kind: 'boat', type, at: [x, y ?? null, Z(f)] }, { kind: 'boat', type, at: [-x, y ?? null, Z(f)] }); };
  c.finish = (o2 = {}) => {
    if (o2.rails !== false) c.parts.push({ kind: 'rail', deckEdge: [Z(0.02), Z(brk ? brk.t - 0.005 : 0.99)] }, ...(brk ? [{ kind: 'rail', deckEdge: [Z(brk.t + 0.005), Z(0.99)] }] : []));
    if (o2.tackle !== false && L > 40) c.parts.push({ kind: 'groundTackle', z: Z(0.05), capstanZ: Z(0.085), lockerZ: Z(0.105) }, { kind: 'bitts', zs: [Z(0.08), Z(0.5), Z(0.93)], inset: 0.8 });
    if (o2.flags !== false && rec.options.commissioned !== false) {
      const flag = c.jp ? 'ijn' : 'us48', s = Math.max(0.8, Math.min(2.4, L / 70));
      c.parts.push({ kind: 'flagstaff', at: [0, null, Z(0.992)], height: 2.2 + s, rake: 10, flag, size: [1.9 * s, 1.0 * s], flagPart: 'ensign' });
      if (!c.jp && L > 60) c.parts.push({ kind: 'flagstaff', at: [0, null, Z(0.012)], height: 2 + s * 0.6, rake: -6, flag: 'jack48', size: [1.3 * s, 0.9 * s], flagPart: 'jack' });
    }
    return { name: rec.classId, key: rec.classId, generic: true, palette: rec.options.palette || (c.jp ? 'ijn_kure' : 'us_ms1'), hull: c.hull, parts: c.parts };
  };
  return c;
}

// ---------------------------------------------------------------------------------------------------------
function destroyer(rec) {
  const o = rec.options, flush = !!o.flush, n = o.funnels || (flush ? 4 : 2);
  const c = begin(rec, flush ? { fb: 3.3, bowRise: 1.5, sternRise: 0.8, stern: { type: 'cruiser', overhang: 1, cutaway: 8 } }
    : { fb: 4.7, bowRise: 1.3, brk: { t: 0.34, drop: 2.2 }, stern: { type: 'transom', overhang: 0.6, cutaway: 9, width: 0.72 } });
  const { B, Z, deckY } = c;
  if (c.jp) { // Kagero / Asashio / Fubuki: three twin 12.7 cm gunhouses (one forward, two aft), two raked funnels, two quad / triple torpedo mounts
    const S = { w: 3.3, l: 4.4, h: 2.3 };
    c.turret(0.13, deckY(0.13) + 0.3, 0, 2, 5, S, { barbette: false, spacing: 1.1 });
    const y1 = c.house(0.2, 0.33, B * 0.3, 2.4, { front: 'round', rf: 2.6 }), y2 = c.house(0.235, 0.32, B * 0.27, 2.4, { y0: y1, front: 'round', rf: 2.2, windows: [{ y: 1.2, h: 0.7 }], rail: 'dodger' });
    c.add({ kind: 'director', type: 'box', at: [0, y2, Z(0.28)] }); c.mast(0.325, y1, 16, { rake: 4, crow: true });
    c.funnel(0.41, 8.2, 1.5, 2.9, { rake: 9, part: 'funnel1' }); c.funnel(0.55, 7.4, 1.3, 2.4, { rake: 9, part: 'funnel2' });
    c.house(0.36, 0.64, B * 0.2, 2.1, { far: false, walk: false });
    for (const f of [0.48, 0.63]) c.add({ kind: 'box', at: [0, deckY(f) + 2.2, Z(f)], size: [2.6, 1.3, 7.6], obstacle: true });
    c.gun('25mm_twin', 0.52, { x: B * 0.3, y: deckY(0.52) + 2.3, mirror: true, train: 90 });
    const y3 = c.house(0.68, 0.8, B * 0.24, 2.2, {}); c.mast(0.69, y3, 9, { rake: 4, yards: false });
    c.turret(0.76, y3 + 0.3, 180, 2, 5, S, { barbette: false, spacing: 1.1 }); c.turret(0.88, deckY(0.88) + 0.3, 180, 2, 5, S, { barbette: false, spacing: 1.1 });
    c.boats(0.6, 'cutter9m');
    return c.finish();
  }
  if (flush) { // Wickes / Clemson flush-deckers (DD, DM, DMS, AVD): four thin funnels (AVD two), 4in/50 or 3in/50 guns, galley deckhouse and after deckhouse
    const g = o.gun || '4in50';
    c.gun(g, 0.1);
    const y1 = c.house(0.19, 0.27, B * 0.36, 2.3, { front: 'round', rf: 2 }), y2 = c.house(0.2, 0.26, B * 0.36, 2.2, { y0: y1, front: 'round', rf: 2, windows: [{ y: 1.1, h: 0.7 }], rail: 'dodger' });
    c.mast(0.27, y1, 15, { rake: 3, crow: true }); void y2;
    const fs = n === 4 ? [0.34, 0.415, 0.5, 0.575] : n === 3 ? [0.36, 0.45, 0.54] : [0.44, 0.54];
    fs.forEach((f, i) => c.funnel(f, 6.6, 0.95, 1.15, { rake: 2, part: 'funnel' + (i + 1) }));
    if (n < 4) c.house(0.29, 0.4, B * 0.36, 2.3, {});
    const yg = c.house(0.3, 0.33, B * 0.42, 2.1, { far: false }); if (n === 4) c.gun(g, 0.315, { x: B * 0.3, y: yg, mirror: true, train: 90 });
    const y3 = c.house(0.66, 0.76, B * 0.26, 2.1, {}); c.gun(o.dms ? '3in50' : g, 0.71, { y: y3, train: 180 }); c.mast(0.64, deckY(0.64), 10, { rake: 3, yards: false });
    c.gun('3in23', 0.93, { train: 180 }); c.gun('.50', 0.6, { x: B * 0.3, mirror: true, train: 90 });
    c.boats(0.6); if (o.dm) c.add({ kind: 'box', at: [0, deckY(0.86), Z(0.86)], size: [2.2, 0.5, 22], obstacle: true });
    return c.finish();
  }
  // 1930s US destroyers: Farragut / Mahan (five guns), Bagley (four guns, one big trunked funnel), Porter / Sampson (leaders: four twin gunhouses)
  const leader = !!o.leader, guns = o.guns || 4;
  if (leader) { const S = { w: 4, l: 5, h: 2.5 }; c.turret(0.11, deckY(0.11) + 0.3, 0, 2, 5, S, { barbette: false, spacing: 1.2 }); }
  else c.gun('5in38', 0.12);
  const y1 = c.house(0.2, 0.33, B * 0.33, 2.4, { front: 'round', rf: 3, portholes: [{ y: 1.4, spacing: 2.2 }], doors: 1 });
  if (leader) c.turret(0.215, y1 + 0.3, 0, 2, 5, { w: 4, l: 5, h: 2.5 }, { barbette: false, spacing: 1.2 }); else c.gun('5in38', 0.215, { y: y1 });
  const y2 = c.house(0.25, 0.32, B * 0.3, 2.3, { y0: y1, front: 'round', rf: 2.6, windows: [{ y: 1.1, h: 0.7 }], rail: 'dodger' });
  c.add({ kind: 'director', type: 'mk33', at: [0, y2, Z(0.285)] }); c.mast(0.325, y1, 15, { rake: 3, crow: true });
  if (n === 1) c.funnel(0.43, 8.8, 1.9, 3.6, { rake: 5, part: 'funnel1' }); else { c.funnel(0.41, 8.4, 1.4, 2.5, { rake: 5, part: 'funnel1' }); c.funnel(0.52, 8, 1.3, 2.3, { rake: 5, part: 'funnel2' }); }
  const ym = c.house(0.36, 0.64, B * 0.24, 2.2, { doors: 2, walk: false });
  for (const f of [0.57, 0.65]) c.add({ kind: 'box', at: [n === 1 ? B * 0.26 : 0, deckY(f) + (n === 1 ? 0 : 2.2), Z(f)], size: [2.2, 1.1, 7], mirror: n === 1, obstacle: true });
  c.boats(0.47); c.gun('.50', 0.34, { x: B * 0.3, mirror: true, train: 90 }); c.gun('.50', 0.67, { x: B * 0.3, mirror: true, train: 90 });
  if (guns >= 5 && !leader) c.gun('5in38open', 0.6, { y: ym, train: 180 });
  const y3 = c.house(0.71, 0.81, B * 0.24, 2.2, { doors: 1 }); c.mast(0.7, y3, 8, { rake: 3, yards: false });
  if (leader) { const S = { w: 4, l: 5, h: 2.5 }; c.turret(0.765, y3 + 0.3, 180, 2, 5, S, { barbette: false, spacing: 1.2 }); c.turret(0.88, deckY(0.88) + 0.3, 180, 2, 5, S, { barbette: false, spacing: 1.2 }); }
  else { c.gun('5in38open', 0.765, { y: y3, train: 180 }); c.gun('5in38open', 0.88, { train: 180 }); }
  return c.finish();
}

function cruiser(rec) {
  const o = rec.options, lay = o.layout || 'brooklyn';
  const c = begin(rec, { fb: lay === 'omaha' ? 5.6 : 6.6, bowRise: 1.38, sternRise: lay === 'brooklyn' ? 1.0 : 0.82, shafts: 4,
    bow: { type: lay === 'omaha' ? 'straight' : 'raked', overhang: rec.length * 0.03, forefoot: 3.5 },
    stern: lay === 'brooklyn' ? { type: 'transom', overhang: 1, cutaway: 14, width: 0.8 } : { type: 'cruiser', overhang: 2.5, cutaway: 15 } });
  const { B, Z, deckY } = c;
  const T6 = { w: 6.2, l: 7.4, h: 2.7 }, T8 = { w: 7.2, l: 8.6, h: 3.0 }, T2 = { w: 5.6, l: 6.8, h: 2.7 };
  const tower = (f0, f1, levels, w) => { let y = null, top = 0; for (let i = 0; i < levels; i++) { const k = i / Math.max(1, levels); top = c.house(lerp(f0, f0 + 0.02, k), lerp(f1, f1 - 0.03, k), w * (1 - 0.16 * i), 2.6, { y0: y ?? undefined, front: 'round', rf: 3, windows: i === levels - 1 ? [{ y: 1.2, h: 0.8 }] : undefined, portholes: i < levels - 1 ? [{ y: 1.5, spacing: 2.4 }] : undefined, rail: i === levels - 1 ? 'dodger' : true }); y = top; } return top; };
  if (lay === 'tone') { // Tone / Chikuma: all four twin 20 cm turrets forward, aircraft deck aft
    c.turret(0.115, null, 0, 2, 8, T2); c.turret(0.17, deckY(0.17) + 2.8, 0, 2, 8, T2); c.turret(0.225, null, 180, 2, 8, T2); c.turret(0.275, null, 180, 2, 8, T2);
    const yb = tower(0.315, 0.41, 5, B * 0.3); c.mast(0.4, yb - 5, 14, { rake: 6 }); c.add({ kind: 'director', type: 'box', at: [0, yb, Z(0.36)] });
    c.house(0.4, 0.62, B * 0.33, 2.6, {}); c.funnel(0.47, 12.5, 2.4, 5.4, { rake: 14, part: 'funnel1' });
    c.mast(0.6, deckY(0.6) + 2.4, 19, { rake: 6 });
    for (const f of [0.44, 0.53]) c.gun('12.7cm_twin_aa', f, { x: B * 0.36, y: deckY(f) + 2.6, mirror: true, train: 90 });
    c.add({ kind: 'platform', shape: { z0: Z(0.64), z1: Z(0.9), w: B * 0.4 }, y: deckY(0.75) + 1.6, t: 0.3, rail: true, far: true });
    for (const s of [1, -1]) c.add({ kind: 'catapult', at: [s * B * 0.36, deckY(0.66) + 1.7, Z(0.66)], length: 19, train: s * 20 });
    c.boats(0.56, 'cutter9m'); return c.finish();
  }
  if (lay === 'nagara') { // Abukuma: three funnels, seven 14 cm singles, catapult aft
    c.gun('14cm', 0.1); c.gun('14cm', 0.17, { x: B * 0.3, mirror: true, train: 20 });
    const yb = tower(0.2, 0.28, 4, B * 0.3); c.mast(0.27, yb - 6, 20, { rake: 3, crow: true });
    [0.36, 0.44, 0.52].forEach((f, i) => c.funnel(f, 9.5, 1.6, 2.3, { rake: 4, part: 'funnel' + (i + 1) }));
    c.house(0.31, 0.6, B * 0.26, 2.3, { walk: false });
    c.add({ kind: 'catapult', at: [0, deckY(0.66) + 1.2, Z(0.66)], length: 19, train: 0 });
    c.gun('14cm', 0.75, { train: 180 }); c.mast(0.72, deckY(0.72), 16, { rake: 3 }); c.gun('14cm', 0.82, { y: c.house(0.79, 0.85, B * 0.24, 2.2, {}), train: 180 }); c.gun('14cm', 0.9, { train: 180 });
    c.boats(0.57, 'cutter9m'); return c.finish();
  }
  if (lay === 'omaha') { // Omaha class (Raleigh, Detroit): four funnels, twin 6in gunhouses fore and aft, casemates in the corners of the superstructure, tripod foremast
    c.turret(0.1, null, 0, 2, 6, { w: 4.8, l: 5.6, h: 2.5 }, { spacing: 1.4 });
    const y1 = c.house(0.15, 0.3, B * 0.42, 2.6, { front: 'bevel', rf: 3 }), y2 = c.house(0.17, 0.29, B * 0.4, 2.6, { y0: y1, front: 'bevel', rf: 3 });
    const y3 = c.house(0.2, 0.27, B * 0.26, 2.4, { y0: y2, front: 'round', rf: 2, windows: [{ y: 1.1, h: 0.8 }], rail: 'dodger' });
    c.add({ kind: 'mast_tripod', part: 'foremast', at: [0, y3, Z(0.265)], height: 20, legR: 0.3, strutR: 0.2, spread: [2.6, 4], top: { levels: [{ w: 3.6, d: 3.6, h: 2.2, shape: 'oct' }] }, yards: [{ y: 14, span: 9 }] });
    for (const f of [0.16, 0.28]) c.gun('5in51', f, { x: B * 0.4, y: y1, mirror: true, train: f < 0.2 ? 20 : 150 });
    [0.355, 0.42, 0.485, 0.55].forEach((f, i) => c.funnel(f, 10.5, 1.5, 2.0, { rake: 3, part: 'funnel' + (i + 1) }));
    c.house(0.32, 0.6, B * 0.24, 2.3, { walk: false });
    for (const f of [0.45, 0.52]) c.gun('3in50', f, { x: B * 0.36, mirror: true, train: 90 });
    for (const s of [1, -1]) c.add({ kind: 'catapult', at: [s * B * 0.3, deckY(0.64) + 2.4, Z(0.64)], length: 18, train: s * 10 });
    const ya = c.house(0.7, 0.84, B * 0.36, 2.5, {}); c.mast(0.72, ya, 17, { rake: 3 }); c.gun('5in51', 0.82, { x: B * 0.33, y: deckY(0.82), mirror: true, train: 160 });
    c.turret(0.88, null, 180, 2, 6, { w: 4.8, l: 5.6, h: 2.5 }, { spacing: 1.4 });
    c.boats(0.6, 'launch36'); return c.finish();
  }
  if (lay === 'new_orleans') { // New Orleans / San Francisco: three triple 8in turrets, two funnels, hangar amidships
    c.turret(0.15, null, 0, 3, 8, T8); c.turret(0.215, deckY(0.215) + 3.0, 0, 3, 8, T8);
    const yb = tower(0.27, 0.36, 4, B * 0.36); c.mast(0.35, yb - 2.6, 17, { rake: 2, crow: true }); c.add({ kind: 'director', type: 'mk33', at: [0, yb, Z(0.3)] });
    c.funnel(0.41, 12.5, 2.2, 3.4, { rake: 3, part: 'funnel1' }); c.funnel(0.5, 12, 2.1, 3.2, { rake: 3, part: 'funnel2' });
    const ym = c.house(0.37, 0.53, B * 0.36, 2.6, {});
    for (const f of [0.4, 0.46, 0.52, 0.61]) c.gun('5in25', f, { x: B * 0.36, y: f < 0.55 ? ym : null, mirror: true, train: 90 });
    for (const s of [1, -1]) c.add({ kind: 'catapult', at: [s * B * 0.34, deckY(0.57) + 3.4, Z(0.57)], length: 19, train: s * 12 });
    const yh = c.house(0.62, 0.72, B * 0.4, 5.2, {}); c.mast(0.7, yh, 15, { rake: 2 }); c.add({ kind: 'director', type: 'mk33', at: [0, yh, Z(0.65)] });
    c.turret(0.79, deckY(0.79) + 0.4, 180, 3, 8, T8);
    c.boats(0.6, 'launch40'); return c.finish();
  }
  // Brooklyn / St. Louis: five triple 6in turrets (three forward, two aft), two funnels, flush deck, transom stern with the hangar under the fantail
  c.turret(0.105, null, 0, 3, 6, T6); c.turret(0.16, deckY(0.16) + 2.9, 0, 3, 6, T6); c.turret(0.215, null, 180, 3, 6, T6);
  const yb = tower(0.265, 0.36, 4, B * 0.36); c.mast(0.35, yb - 2.6, 17, { rake: 2, crow: true }); c.add({ kind: 'director', type: 'mk33', at: [0, yb, Z(0.3)] });
  c.funnel(0.42, 12, 2.1, 3.2, { rake: 2, part: 'funnel1' }); c.funnel(0.5, 11.6, 2.0, 3.0, { rake: 2, part: 'funnel2' });
  const ym = c.house(0.37, 0.62, B * 0.36, 2.6, {});
  if (o.twin5) for (const f of [0.4, 0.56]) c.gun('5in38', f, { x: B * 0.34, y: ym, mirror: true, train: 90 });
  else for (const f of [0.4, 0.46, 0.53, 0.6]) c.gun('5in25', f, { x: B * 0.38, y: ym, mirror: true, train: 90 });
  const ya = c.house(0.63, 0.69, B * 0.3, 5, {}); c.mast(0.68, ya, 14, { rake: 2 }); c.add({ kind: 'director', type: 'mk33', at: [0, ya, Z(0.65)] });
  c.turret(0.745, deckY(0.745) + 2.9, 180, 3, 6, T6); c.turret(0.8, null, 180, 3, 6, T6);
  for (const s of [1, -1]) c.add({ kind: 'catapult', at: [s * B * 0.36, deckY(0.93) + 1.6, Z(0.93)], length: 18, train: s * 8 });
  c.add({ kind: 'crane', type: 'aircraft', at: [0, null, Z(0.975)], post: 9, jib: 9, jibAngle: 40, train: 180 });
  c.boats(0.56, 'launch40'); return c.finish();
}

function kongo(rec) { // Hiei / Kirishima: four twin 36 cm turrets, pagoda foremast, two funnels, casemate secondaries
  const c = begin(rec, { fb: 6.8, bowRise: 1.36, sternRise: 0.86, shafts: 4, bilge: 4, bow: { type: 'clipper', overhang: 6, forefoot: 3.5 }, stern: { type: 'cruiser', overhang: 3, cutaway: 18 } });
  const { B, Z, deckY } = c, S = { w: 9, l: 10.6, h: 3.1 };
  c.turret(0.16, null, 0, 2, 14, S); c.turret(0.225, deckY(0.225) + 3.2, 0, 2, 14, S);
  let y = c.house(0.27, 0.6, B * 0.36, 2.8, { portholes: [{ y: 1.6, spacing: 2.6 }] }); const y1 = y;
  for (let i = 0; i < 9; i++) y = c.house(0.285 + i * 0.002, 0.345 - i * 0.003, B * (0.2 - i * 0.008), 2.9, { y0: y, front: 'round', rf: 2.4, windows: i > 4 ? [{ y: 1.2, h: 0.9 }] : undefined, rail: i % 2 ? 'dodger' : false, part: i === 0 ? undefined : undefined });
  c.add({ kind: 'director', type: 'box', at: [0, y, Z(0.315)] }); c.mast(0.33, y - 3, 9, { rake: 3 });
  c.funnel(0.4, 13.5, 2.6, 4.2, { y: y1, rake: 4, part: 'funnel1' }); c.funnel(0.48, 13, 2.6, 4.0, { y: y1, rake: 4, part: 'funnel2' });
  for (const f of [0.31, 0.37, 0.43, 0.49, 0.55]) c.gun('15cm', f, { x: B * 0.45, y: deckY(f) + 0.2, mirror: true, train: 90 });
  for (const f of [0.38, 0.52]) c.gun('12.7cm_twin_aa', f, { x: B * 0.3, y: y1, mirror: true, train: 90 });
  const ya = c.house(0.54, 0.6, B * 0.2, 6, { y0: y1 }); c.add({ kind: 'mast_tripod', part: 'mainmast', at: [0, ya, Z(0.58)], height: 22, legR: 0.4, strutR: 0.26, spread: [3, 5], yards: [{ y: 15, span: 10 }] });
  c.turret(0.66, deckY(0.66) + 0.5, 180, 2, 14, S); c.turret(0.82, null, 180, 2, 14, S);
  c.add({ kind: 'catapult', at: [0, deckY(0.74) + 1.4, Z(0.74)], length: 19, train: 30 });
  c.boats(0.56, 'cutter9m'); return c.finish();
}

function carrier(rec) { // IJN fleet carriers: hangar box, wooden flight deck, small island (side per ship), starboard funnels trunked outboard and down
  const o = rec.options, fd = o.flightDeck || {}, c = begin(rec, { fb: o.hullFb || 7.2, bowRise: 1.3, sternRise: 0.9, shafts: 4, bilge: 3.6, bow: { type: 'raked', overhang: rec.length * 0.03, forefoot: 3.5 }, stern: { type: 'cruiser', overhang: 3, cutaway: 20 } });
  const { L, B, Z, deckY } = c;
  const dl = fd.length || L * 0.95, dw = (fd.width || B * 0.97) / 2, Y = fd.height || 14, f0 = o.deckStart ?? 0.035, f1 = Math.min(0.995, f0 + dl / L);
  c.house(0.13, 0.94, B * 0.47, Y - 1.2 - deckY(0.5), { y0: deckY(0.5) - 0.3, front: 'bevel', rf: 4, back: 'bevel', rb: 3, portholes: [{ y: 1.6, spacing: 3 }], walk: false, rail: false, top: 'none' });
  c.add({ kind: 'deckhouse', part: 'flightdeck', shape: { z0: Z(f0), z1: Z(f1), w0: dw * 0.62, w1: dw * 0.8, front: 'bevel', rf: 3, back: 'round', rb: 4 }, y0: Y - 0.7, h: 0.7, top: 'wood', rail: false, far: true, walk: false });
  c.add({ kind: 'deckhouse', shape: { z0: Z(f0 + 0.1), z1: Z(f1 - 0.07), w: dw }, y0: Y - 0.72, h: 0.72, top: 'wood', rail: false, far: true });
  for (const f of [f0 + 0.03, f1 - 0.02]) for (const s of [1, -1]) c.add({ kind: 'cyl', at: [s * dw * 0.5, deckY(f), Z(f)], r: 0.45, h: Y - 0.7 - deckY(f), obstacle: false, lod: 1 });
  const side = o.islandSide === 'port' ? -1 : 1, fi = o.islandF ?? 0.36, ix = side * (dw - 2.3);
  let y = Y; for (let i = 0; i < 3; i++) { c.add({ kind: 'deckhouse', part: 'island', outline: [[ix - 2.1 + i * 0.2, Z(fi - 0.028 + i * 0.004)], [ix + 2.1 - i * 0.2, Z(fi - 0.028 + i * 0.004)], [ix + 2.1 - i * 0.2, Z(fi + 0.028 - i * 0.006)], [ix - 2.1 + i * 0.2, Z(fi + 0.028 - i * 0.006)]], y0: y, h: 2.5, far: true, windows: i === 2 ? [{ y: 1.1, h: 0.8 }] : undefined, rail: i === 2 ? 'dodger' : false, walk: false }); y += 2.5; }
  c.mast(fi + 0.02, y - 2.5, 11, { x: ix, rake: 3, part: 'island_mast' });
  for (const f of (o.funnelsAt || [0.47])) { // funnel: a trunk out of the starboard side under the flight-deck edge, mouth turned down
    c.add({ kind: 'box', part: 'funnel1', at: [B * 0.5 + 1.6, Y - 7.2, Z(f)], size: [4.2, 4.6, L * (o.funnelLen || 0.05)], color: 0x2c2f31, obstacle: false });
    c.add({ kind: 'anchor', name: 'funnels', at: [B * 0.5 + 3.4, Y - 7.4, Z(f)] });
  }
  const guns = o.heavyAA || 6;
  for (let i = 0; i < guns / 2; i++) { const f = lerp(0.22, 0.8, (i + 0.5) / (guns / 2)); for (const s of [1, -1]) { if (s === 1 && (o.funnelsAt || [0.47]).some((ff) => Math.abs(ff - f) < 0.05)) continue; c.add({ kind: 'platform', outline: rectXZ(s * (dw - 0.5), s * (dw + 4.2), Z(f) - 3.2, Z(f) + 3.2), y: Y - 2.6, t: 0.25, rail: true, walk: false }, { kind: 'gun', type: '12.7cm_twin_aa', at: [s * (dw + 1.9), Y - 2.6, Z(f)], train: s * 90 }); } }
  for (const f of [0.16, 0.5, 0.88]) for (const s of [1, -1]) c.add({ kind: 'gun', type: '25mm_triple', at: [s * (dw + 0.9), Y - 1.9, Z(f + 0.03)], train: s * 90, tub: { r: 1.5, h: 1.1 } });
  c.add({ kind: 'anchor', name: 'flightDeck', at: [0, Y, 0] });
  return c.finish({ rails: false });
}

function auxiliary(rec) {
  const o = rec.options, lay = o.layout || 'tender', c = begin(rec, { fb: o.fb || (lay === 'oiler' ? 4.2 : Math.min(8, rec.length * 0.05)), bowRise: 1.35, sternRise: 1.0, shafts: 1, bilge: 4.5, entrance: 0.3, run: 0.28, deckEntrance: 0.24, deckRun: 0.22,
    bow: { type: o.clipper ? 'clipper' : 'straight', overhang: o.clipper ? 5 : 1.2, forefoot: 2.5 }, stern: { type: 'counter', overhang: rec.length * 0.03, cutaway: rec.length * 0.07 } });
  const { L, B, Z, deckY } = c, h = 2.6;
  const post = (f, hh = 15) => { c.mast(f, deckY(f), hh, { r: 0.28, rake: 0, span: B * 0.55, gaff: true }); };
  if (lay === 'oiler') { // bridge island forward of amidships, machinery and funnel aft, kingposts between
    c.house(0.02, 0.14, B * 0.42, 2.4, { front: 'bevel', rf: 3 });
    const y1 = c.house(0.3, 0.39, B * 0.4, h, { portholes: [{ y: 1.5, spacing: 2.4 }] }), y2 = c.house(0.305, 0.385, B * 0.36, h, { y0: y1 }), y3 = c.house(0.31, 0.37, B * 0.3, 2.4, { y0: y2, front: 'round', rf: 2, windows: [{ y: 1.1, h: 0.8 }], rail: 'dodger' });
    c.mast(0.38, y2, 12, {}); void y3;
    const ya = c.house(0.74, 0.96, B * 0.42, h, { portholes: [{ y: 1.5, spacing: 2.4 }], back: 'round', rb: 4 }), yb = c.house(0.77, 0.9, B * 0.3, h, { y0: ya });
    c.funnel(0.84, 9, 2, 2.8, { y: yb, rake: 2, part: 'funnel1' });
    post(0.2); post(0.56); post(0.68, 12);
    c.add({ kind: 'box', at: [0, deckY(0.5), Z(0.52)], size: [1.6, 2.2, L * 0.34], obstacle: true }); // fore-and-aft catwalk / pipe trunk
    c.gun(c.jp ? '14cm' : '5in51', 0.07, { y: deckY(0.07) + 2.4 }); c.gun(c.jp ? '25mm_twin' : '3in50', 0.93, { y: ya, train: 180 });
    c.boats(0.8, c.jp ? 'cutter9m' : 'whaleboat26', ya);
    return c.finish();
  }
  if (lay === 'liner') { // hospital ship Solace (ex-liner Iroquois): long white superstructure, two funnels
    const y1 = c.house(0.2, 0.84, B * 0.44, h, { portholes: [{ y: 1.5, spacing: 2.4 }], front: 'round', rf: 3 }), y2 = c.house(0.24, 0.8, B * 0.4, h, { y0: y1, portholes: [{ y: 1.5, spacing: 2.4 }] });
    c.house(0.25, 0.32, B * 0.34, 2.4, { y0: y2, front: 'round', rf: 2.4, windows: [{ y: 1.1, h: 0.8 }], rail: 'dodger' });
    c.funnel(0.42, 10, 2.2, 2.8, { y: y2, part: 'funnel1' }); c.funnel(0.56, 10, 2.2, 2.8, { y: y2, part: 'funnel2' });
    c.mast(0.14, deckY(0.14), 20, { crow: true }); c.mast(0.88, deckY(0.88), 18, {});
    for (const f of [0.38, 0.5, 0.62, 0.72]) c.boats(f, 'launch36', y2);
    return c.finish();
  }
  // tenders, repair ships, cargo and stores ships: forecastle, long midships house with the bridge at its fore end, one tall funnel, masts with cargo booms
  const f0 = o.houseF0 ?? 0.3, f1 = o.houseF1 ?? 0.72;
  c.house(0.02, 0.15, B * 0.43, 2.5, { front: 'bevel', rf: 3 });
  const y1 = c.house(f0, f1, B * 0.44, h, { portholes: [{ y: 1.5, spacing: 2.4 }], doors: 3 }), y2 = c.house(f0 + 0.01, f1 - 0.04, B * 0.38, h, { y0: y1, portholes: [{ y: 1.5, spacing: 2.4 }] });
  const y3 = c.house(f0 + 0.015, f0 + 0.09, B * 0.34, 2.5, { y0: y2, front: 'round', rf: 2.4, windows: [{ y: 1.1, h: 0.8 }], rail: 'dodger' });
  c.funnel(o.funnelF ?? (f0 + f1) / 2 + 0.02, o.funnelH || 11, 2.0, 2.6, { y: y2, rake: 1, part: 'funnel1' });
  post(0.2, 17); post(o.aftPost ?? 0.82, 16); c.mast(f0 + 0.08, y3, 9, { yards: true, span: 6 });
  c.house(0.88, 0.97, B * 0.36, 2.4, { back: 'round', rb: 3 });
  for (const f of [f0 + 0.16, f0 + 0.26]) c.boats(f, 'launch36', y2);
  if (o.crane) c.add({ kind: 'crane', type: 'aircraft', at: [0, deckY(0.9) + 2.4, Z(0.92)], post: 12, jib: 14, jibAngle: 35, train: 180 });
  if (o.armed !== false) { c.gun('5in51', 0.08, { y: deckY(0.08) + 2.5 }); c.gun('5in51', 0.925, { y: deckY(0.92) + 2.4, train: 180 }); for (const f of [f0 + 0.03, f1 - 0.08]) c.gun('3in50', f, { x: B * 0.3, y: y2, mirror: true, train: 90 }); }
  return c.finish();
}

function small(rec) { // minesweepers (Lapwing "bird" class and converted seiners), tugs, lighters, the dredge, the gate vessel, the hulk
  const o = rec.options, lay = o.layout || 'bird', L = rec.length;
  const c = begin(rec, { fb: o.fb || Math.max(1.3, Math.min(3.4, L * 0.055)), bowRise: lay === 'barge' ? 1.05 : 1.7, sternRise: 0.9, shafts: 1, bilge: lay === 'barge' ? 7 : 3.4, bilgeKeel: false,
    bow: { type: lay === 'barge' ? 'straight' : 'raked', overhang: L * 0.03, forefoot: 1.5 }, stern: lay === 'barge' ? { type: 'transom', overhang: 0.3, cutaway: 2, width: 0.95 } : { type: 'counter', overhang: L * 0.04, cutaway: L * 0.1 },
    ...(lay === 'barge' ? { entrance: 0.12, run: 0.1, deckEntrance: 0.1, deckRun: 0.08 } : {}) });
  const { B, Z, deckY } = c, k = Math.max(0.75, Math.min(1, L / 50));
  if (lay === 'barge') { // dredge / lighter / hulk: box hull with a big house
    const y1 = c.house(o.houseF0 ?? 0.2, o.houseF1 ?? 0.85, B * 0.4, o.houseH || 3.2, { doors: 2 });
    if (o.funnel !== false) c.funnel(0.6, 6 * k + 2, 0.8, 0.8, { y: y1, rake: 0, part: 'funnel1' });
    if (o.gantry) { c.mast(0.12, deckY(0.12), 14, { r: 0.3, rake: -20, yards: false }); c.mast(0.2, deckY(0.2), 12, { r: 0.3, rake: 0, yards: false }); }
    return c.finish({ tackle: false });
  }
  const y1 = c.house(0.26, 0.62, B * 0.33, 2.3 * k, { front: 'round', rf: 1.6, portholes: [{ y: 1.3, spacing: 2 }], doors: 1 });
  c.house(0.28, 0.4, B * 0.28, 2.2 * k, { y0: y1, front: 'round', rf: 1.4, windows: [{ y: 1.0, h: 0.7 }], rail: 'dodger' });
  c.funnel(0.48, (lay === 'tug' ? 6 : 7.5) * k, 0.9 * k, 1.1 * k, { y: y1, rake: 3, part: 'funnel1' });
  c.mast(0.24, deckY(0.24), 13 * k, { crow: lay === 'bird' }); if (lay === 'bird') { c.mast(0.7, deckY(0.7), 12 * k, { gaff: true }); c.gun('3in50', 0.14); c.gun('.50', 0.64, { x: B * 0.3, mirror: true, train: 90 }); }
  if (L > 40) c.boats(0.55, 'whaleboat26', y1);
  return c.finish({ tackle: L > 40 });
}

function submarine(rec) {
  const o = rec.options, midget = !!o.midget, L = rec.length;
  const c = begin(rec, { fb: midget ? 0.28 : 1.5, bowRise: midget ? 1 : 1.9, sternRise: midget ? 1 : 0.5, shafts: midget ? 1 : 2, bilge: 2.1, bilgeKeel: false, flare: 1, tumblehome: midget ? 0.3 : 0.6,
    entrance: 0.3, run: 0.4, deckEntrance: 0.22, deckRun: 0.42, propDia: midget ? 0.8 : 2.2,
    bow: { type: 'raked', overhang: midget ? 0.3 : 2, forefoot: midget ? 0.4 : 2 }, stern: { type: 'cruiser', overhang: midget ? 0.3 : 1, cutaway: L * 0.14 } });
  const { B, Z, deckY } = c;
  if (midget) { // Type A: 23.9 m; only the small conning tower and the net cutter show when it runs awash
    c.house(0.43, 0.51, 0.34, 1.35, { front: 'round', rf: 0.3, back: 'round', rb: 0.3, part: 'sail', walk: false, rail: false });
    c.mast(0.47, deckY(0.47) + 1.3, 1.5, { r: 0.05, rake: 0, yards: false, part: 'periscope' });
    return c.finish({ rails: false, tackle: false, flags: false });
  }
  const f0 = o.sailF ?? 0.4;
  const y1 = c.house(f0, f0 + 0.1, B * 0.2, 3.4, { front: 'round', rf: 1.4, back: 'round', rb: 1.4, part: 'sail', rail: 'dodger', walk: false });
  c.mast(f0 + 0.04, y1, 5.5, { r: 0.16, rake: 0, yards: false, part: 'periscope' }); c.mast(f0 + 0.065, y1, 4.2, { r: 0.12, rake: 0, yards: false });
  c.gun(c.jp ? '14cm' : (o.bigGun ? '5in51' : '3in50'), o.gunF ?? (c.jp ? 0.6 : 0.56), { train: (o.gunF ?? 0.6) > 0.5 ? 180 : 0 });
  if (o.bigGun) c.gun('5in51', 0.3, { train: 0 });
  if (c.jp) c.gun('25mm_twin', f0 + 0.085, { y: y1 - 1.2, train: 180 });
  return c.finish({ tackle: false });
}

function ptBoat(rec) { // Elco 77 ft: hard-chine planing hull, low charthouse, two twin .50 turrets, four tubes
  const c = begin(rec, { fb: 1.25, bowRise: 1.7, sternRise: 0.85, shafts: 3, bilge: 6, bilgeKeel: false, flare: 2.2, propDia: 0.7, bow: { type: 'raked', overhang: 1.2, forefoot: 0.6 }, stern: { type: 'transom', overhang: 0.2, cutaway: 3, width: 0.92 }, entrance: 0.5, run: 0.12, deckEntrance: 0.45, deckRun: 0.1 });
  const { B, Z, deckY } = c;
  c.house(0.28, 0.5, B * 0.26, 1.15, { front: 'round', rf: 1, windows: [{ y: 0.55, h: 0.4 }], rail: false, walk: false });
  for (const f of [0.52, 0.78]) c.add({ kind: 'box', at: [B * 0.34, deckY(f), Z(f)], size: [0.6, 0.62, 6.2], yaw: 6, mirror: true, obstacle: true });
  c.gun('.50', 0.47, { x: B * 0.24, y: deckY(0.47) + 0.5, mirror: true, train: 90 });
  c.mast(0.42, deckY(0.42) + 1.1, 3.2, { r: 0.04, yards: false });
  return c.finish({ rails: false, tackle: false, flags: false });
}

function floatingDock(rec) { // YFD-2: a steel U - pontoon with two side walls
  const c = begin(rec, { fb: 1.0, bowRise: 1, sternRise: 1, shafts: 0, bilge: 9, bilgeKeel: false, flare: 1, tumblehome: 0, entrance: 0.03, run: 0.03, deckEntrance: 0.03, deckRun: 0.03,
    bow: { type: 'straight', overhang: 0.1, forefoot: 0.2 }, stern: { type: 'transom', overhang: 0.1, cutaway: 0.5, width: 1 } });
  const { L, B } = c, w = B / 2, t = Math.max(3.2, B * 0.1), z0 = -L * 0.485, z1 = L * 0.485, hgt = rec.options.wallH || 12.5;
  for (const s of [1, -1]) c.add({ kind: 'deckhouse', part: s > 0 ? 'wall_stbd' : 'wall_port', outline: rectXZ(s * (w - t), s * (w - 0.1), z0, z1), y0: 0.9, h: hgt, far: true, rail: true, doors: 0 });
  return c.finish({ rails: false, tackle: false, flags: false });
}

const TEMPLATES = { destroyer, cruiser, kongo, carrier, auxiliary, small, submarine, pt: ptBoat, floating_dock: floatingDock };

/** kit spec for a ship record whose class is not in the catalogue.  rec.options.template names the template. */
export function genericSpec(rec) {
  const fn = TEMPLATES[rec.options && rec.options.template] || small;
  return fn({ ...rec, options: rec.options || {} });
}

/** the last resort: hull + one deckhouse (used when a template throws). */
export function bareSpec(rec) {
  const c = begin({ ...rec, options: rec.options || {} }, {});
  c.house(0.3, 0.6, rec.beam * 0.3, 2.4, {});
  const s = c.finish({ rails: false, tackle: false, flags: false }); s.key += '_bare'; return s;
}

/** deck height above the waterline used when no model exists (per type), metres */
export function nominalFreeboard(rec) {
  const t = rec.type, o = rec.options || {};
  if (o.flightDeck && o.flightDeck.height) return o.flightDeck.height;
  if (t === 'BB') return 7; if (t === 'CA' || t === 'CL') return 6.2; if (t === 'SS') return o.midget ? 0.3 : 1.5; if (t === 'PT') return 1.2;
  return Math.max(1.2, Math.min(8, rec.length * 0.042));
}

/** anchors from dimensions only (ARCHITECTURE section 6 shape) - replaced by the kit's anchors once the model is built. */
export function fallbackAnchors(rec) {
  const L = rec.length, B = rec.beam, y = nominalFreeboard(rec), aa = [];
  const n = rec.type === 'BB' ? 8 : rec.type === 'CA' || rec.type === 'CL' ? 8 : rec.type === 'DD' || rec.type === 'DM' || rec.type === 'DMS' ? 4 : rec.type === 'CV' ? 8 : (rec.options && rec.options.armed === false) || L < 28 ? 0 : 2;
  const cal = rec.type === 'BB' || rec.type === 'CA' || rec.type === 'CL' || rec.type === 'CV' || rec.type === 'DD' ? '5in' : '3in';
  for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, f = 0.3 + 0.4 * (Math.floor(i / 2) / Math.max(1, n / 2 - 1 || 1)); aa.push({ pos: [s * B * 0.34, y + 3, (f - 0.5) * L], caliber: i < n - 2 || n <= 2 ? cal : '.50' }); }
  const moor = []; for (const [f, st] of [[0.04, 'bow'], [0.2, 'fwd'], [0.8, 'aft'], [0.965, 'stern']]) for (const s of [1, -1]) moor.push({ pos: [s * B * 0.5 * (f < 0.1 || f > 0.9 ? 0.5 : 0.95), y + 0.15, (f - 0.5) * L], side: s > 0 ? 'starboard' : 'port', station: st });
  return { bow: [0, y * 1.2, -L / 2 + 2], stern: [0, y, L / 2 - 2], bridge: [0, y + 9, -L * 0.18], funnels: [[0, y + 14, -L * 0.04]], turrets: [], masts: [], boats: [], aa, mooring: moor, flags: [],
    decks: [{ y, xMin: -B * 0.42, xMax: B * 0.42, zMin: -L * 0.46, zMax: L * 0.46 }], fallback: true };
}
