// installations / layout - renderer-free placement logic (ARCHITECTURE section 11).
//
// The site modules (sites/*.js) describe Oahu's 1941 buildings and base works with this builder; the builder
// samples the terrain (app.height) for ground levels, rejects dry buildings that would stand in water, fits the
// researched aircraft parking blocks onto free ground and assembles the exports other systems use.
// tools/ins-check.mjs runs it in node and bakes the result into data/installations.json, which is what the
// renderer (index.js) loads - so the JSON is exactly what is drawn.
import { toWorld, toLatLon, DEG } from '../../core/geo.js';

export const r1 = (v) => Math.round(v * 10) / 10;

/** deterministic hash -> [0,1) */
export function hash(a, b = 0, c = 0) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647 - 1640531535)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h | 0; }

/** unit vector along a heading, and its right-hand normal */
export const dirOf = (hdg) => [Math.sin(hdg * DEG), -Math.cos(hdg * DEG)];
export const rightOf = (hdg) => [Math.cos(hdg * DEG), Math.sin(hdg * DEG)];

/** corners of an oriented rectangle (L along heading, W across) */
export function corners(x, z, L, W, hdg) {
  const [ax, az] = dirOf(hdg), [bx, bz] = rightOf(hdg), l = L / 2, w = W / 2;
  return [[x + ax * l + bx * w, z + az * l + bz * w], [x + ax * l - bx * w, z + az * l - bz * w], [x - ax * l - bx * w, z - az * l - bz * w], [x - ax * l + bx * w, z - az * l + bz * w]];
}
/** point in oriented rectangle */
export function inRect(px, pz, o, margin = 0) {
  const [ax, az] = dirOf(o.h || 0), dx = px - o.x, dz = pz - o.z;
  const u = dx * ax + dz * az, v = -dx * az + dz * ax;
  return Math.abs(u) <= o.L / 2 + margin && Math.abs(v) <= o.W / 2 + margin;
}
/** oriented-rectangle overlap (separating axes) */
export function overlap(a, b, margin = 0) {
  const ca = corners(a.x, a.z, a.L + margin, a.W + margin, a.h || 0), cb = corners(b.x, b.z, b.L + margin, b.W + margin, b.h || 0);
  for (const hdg of [a.h || 0, (a.h || 0) + 90, b.h || 0, (b.h || 0) + 90]) {
    const [ax, az] = dirOf(hdg);
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const c of ca) { const p = c[0] * ax + c[1] * az; a0 = Math.min(a0, p); a1 = Math.max(a1, p); }
    for (const c of cb) { const p = c[0] * ax + c[1] * az; b0 = Math.min(b0, p); b1 = Math.max(b1, p); }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}

// object types that are structures standing on dry ground (checked against water and each other)
export const SOLID = new Set(['hangar', 'hangar2', 'shed', 'saw', 'block', 'hipblock', 'house', 'tent', 'tank', 'tower', 'quad']);
export const DECAL = new Set(['apron', 'runway', 'field']);
const TARGET_KINDS = new Set(['hangar', 'barracks', 'tank', 'shop', 'warehouse', 'hospital', 'tower', 'building', 'hq']);

export function createLayout(app) {
  const Hf = app.height;
  const L = {
    objects: [], sites: [], quays: [], dryDocks: [], aprons: [], parkingRows: [], runways: [], places: [], warnings: [], notes: [],
    ll(lat, lon) { const p = toWorld(lat, lon); return [p.x, p.z]; },
    isWater: (x, z) => Hf.isWater(x, z),
    hAt: (x, z) => Hf.at(x, z),

    /** ground statistics under an oriented rectangle */
    ground(x, z, Lm, Wm, hdg) {
      const [ax, az] = dirOf(hdg), [bx, bz] = rightOf(hdg);
      let min = 1e9, max = -1e9, wet = 0, n = 0;
      const nu = Math.max(2, Math.min(9, Math.ceil(Lm / 20) + 1)), nv = Math.max(2, Math.min(9, Math.ceil(Wm / 20) + 1));
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const u = (i / (nu - 1) - 0.5) * Lm, v = (j / (nv - 1) - 0.5) * Wm, px = x + ax * u + bx * v, pz = z + az * u + bz * v;
        const h = Hf.at(px, pz); min = Math.min(min, h); max = Math.max(max, h); n++;
        if (Hf.isWater(px, pz)) wet++;
      }
      return { min, max, wet: wet / n };
    },

    site(id, name, x, z, radius, info = {}) {
      const s = { id, name, x: r1(x), z: r1(z), radius, info };
      L.sites.push(s); return s;
    },
    place(id, name, x, z, info = '', radius = 300, y = null) {
      const ll = toLatLon(x, z);
      L.places.push({ id, name, x: r1(x), y: r1(y == null ? Math.max(0, Hf.at(x, z)) : y), z: r1(z), lat: +ll.lat.toFixed(5), lon: +ll.lon.toFixed(5), radius, info });
    },

    /**
     * Add an object.  o: { site, id, name?, kind, type, x, z, h (heading of the long axis, deg), L, W, H, col?, roof?, ... ,
     *                      src (research id / 'map reading' / 'interpolated'), basis }
     * Returns the stored object, or null when a dry structure would stand in water or on another building.
     */
    add(o) {
      o.h = ((o.h || 0) % 360 + 360) % 360;
      const solid = SOLID.has(o.type);
      const g = L.ground(o.x, o.z, o.L, o.W, o.h);
      if (solid) {
        if (o.optional && (g.wet > 0 || g.max - g.min > (o.maxRelief || 5))) return null;
        if (g.wet > 0) {
          // try to slide the footprint ashore (up to 60 m) before giving up
          let done = false;
          for (let r = 6; r <= 60 && !done; r += 6) for (let k = 0; k < 12 && !done; k++) {
            const a = k * 30 * DEG, nx = o.x + Math.sin(a) * r, nz = o.z - Math.cos(a) * r;
            if (L.ground(nx, nz, o.L + 6, o.W + 6, o.h).wet === 0) { L.notes.push(`${o.id}: moved ${r} m to clear the water`); o.moved = r; o.x = nx; o.z = nz; done = true; }
          }
          if (!done) { L.warnings.push(`${o.id}: in water (${(g.wet * 100).toFixed(0)}%) - dropped`); return null; }
        }
        if (!o.nocheck) for (const p of L.objects) {
          if (p.site !== o.site && Math.hypot(p.x - o.x, p.z - o.z) > 600) continue;
          if (SOLID.has(p.type) && overlap(o, p, o.gap == null ? 2 : o.gap)) {
            if (o.optional) return null;
            L.warnings.push(`${o.id}: overlaps ${p.id}`); if (!o.force) return null;
          }
        }
      }
      const gg = L.ground(o.x, o.z, o.L, o.W, o.h);
      const ll = toLatLon(o.x, o.z);
      const rec = { ...o, x: r1(o.x), z: r1(o.z), h: r1(o.h), L: r1(o.L), W: r1(o.W), H: r1(o.H || 0), lat: +ll.lat.toFixed(5), lon: +ll.lon.toFixed(5) };
      delete rec.optional; delete rec.gap; delete rec.force; delete rec.nocheck; delete rec.maxRelief;
      if (solid) { rec.y = r1(gg.max + 0.15); rec.y0 = r1(Math.min(gg.min - 0.6, gg.max - 0.4)); }
      else if (o.y == null) rec.y = r1(Math.max(gg.max, 0) + 0.15);
      rec.src = o.src || 'interpolated'; rec.basis = o.basis || 'interpolated';
      L.objects.push(rec);
      return rec;
    },

    /** scatter n small buildings inside a rectangle / ellipse on dry, free ground (deterministic) */
    scatter(base, n, cx, cz, Lr, Wr, hdg, { seed = 1, ellipse = false, ring = 0, align = null, jitter = 12, classOk = null, sizes = [[12, 9, 3.4]] } = {}) {
      const [ax, az] = dirOf(hdg), [bx, bz] = rightOf(hdg);
      let made = 0;
      for (let i = 0; i < n * 12 && made < n; i++) {
        let u = hash(seed, i, 1) - 0.5, v = hash(seed, i, 2) - 0.5;
        if (ring) { const a = hash(seed, i, 3) * Math.PI * 2, rr = 0.5 - ring * hash(seed, i, 4); u = Math.cos(a) * rr; v = Math.sin(a) * rr; }
        else if (ellipse && u * u + v * v > 0.25) continue;
        const x = cx + ax * u * Lr + bx * v * Wr, z = cz + az * u * Lr + bz * v * Wr;
        if (classOk && !classOk(x, z)) continue;
        const s = sizes[Math.floor(hash(seed, i, 5) * sizes.length)];
        const hh = align == null ? hdg + (hash(seed, i, 6) < 0.5 ? 0 : 90) + (hash(seed, i, 7) - 0.5) * jitter : align + (hash(seed, i, 7) - 0.5) * jitter;
        const o = L.add({ ...base, id: `${base.id}_${made + 1}`, x, z, h: hh, L: s[0], W: s[1], H: s[2], optional: true, gap: base.gap == null ? 6 : base.gap, v: Math.floor(hash(seed, i, 8) * 8) });
        if (o) made++;
      }
      return made;
    },

    /** rows of small buildings / tents */
    rows(base, cx, cz, hdg, nRows, perRow, dAlong, dAcross, size) {
      const [ax, az] = dirOf(hdg), [bx, bz] = rightOf(hdg);
      let k = 0;
      for (let r = 0; r < nRows; r++) for (let i = 0; i < perRow; i++) {
        const u = (i - (perRow - 1) / 2) * dAlong, v = (r - (nRows - 1) / 2) * dAcross;
        if (L.add({ ...base, id: `${base.id}_${++k}`, x: cx + ax * u + bx * v, z: cz + az * u + bz * v, h: hdg, L: size[0], W: size[1], H: size[2], optional: true, gap: 1 })) { /* placed */ }
      }
    },

    /** paved surface draped on the terrain; also exported as an apron polygon / runway */
    apron(site, id, base, x, z, Lm, Wm, hdg, extra = {}) {
      const o = L.add({ site, id, kind: extra.kind || 'apron', type: extra.type || 'apron', x, z, h: hdg, L: Lm, W: Wm, H: 0, surf: extra.surf || 'concrete', name: extra.name, src: extra.src, basis: extra.basis });
      if ((extra.kind || 'apron') === 'apron') L.aprons.push({ id, base, polygon: corners(o.x, o.z, o.L, o.W, o.h).map((c) => [r1(c[0]), r1(c[1])]), surface: o.surf });
      return o;
    },
    runway(site, id, base, x1, z1, x2, z2, width, surf, extra = {}) {
      const Lm = Math.hypot(x2 - x1, z2 - z1), hdg = (Math.atan2(x2 - x1, -(z2 - z1)) / DEG + 360) % 360;
      if (surf !== 'grass') L.add({ site, id, kind: 'runway', type: 'runway', x: (x1 + x2) / 2, z: (z1 + z2) / 2, h: hdg, L: Lm, W: width, H: 0, surf, name: extra.name, src: extra.src, basis: extra.basis });
      L.runways.push({ id, base, x1: r1(x1), z1: r1(z1), x2: r1(x2), z2: r1(z2), width, surface: surf, headingDeg: r1(hdg), basis: extra.basis || 'research' });
    },

    /**
     * Fit a researched parking block (airfields.json "parking") onto free dry ground near its researched centre.
     * Exports one parkingRows entry per row.
     */
    parking(base, type, spec, { prefer = null, clear = 10, search = 400, count = null } = {}) {
      const [cx0, cz0] = prefer || L.ll(spec.lat, spec.lon);
      if (!prefer && Hf.isWater(cx0, cz0)) {   // moored flying boats: exported as researched, afloat
        const row = { id: `${base}_${type.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}_moored`, base, type, x: r1(cx0), y: 0, z: r1(cz0), headingDeg: spec.orientationDeg, aircraftHeadingDeg: spec.noseHeadingDeg, length: r1((spec.perRow - 1) * (spec.spacingM || 0)), count: spec.perRow * (spec.rows || 1), spacing: spec.spacingM || 0, shiftM: 0, afloat: true, basis: 'research (moorings in the bay)' };
        L.parkingRows.push(row); return [row];
      }
      const [ax, az] = dirOf(spec.orientationDeg), [bx, bz] = rightOf(spec.orientationDeg);
      const rows = spec.rows || 1, per = spec.perRow, sp = spec.spacingM || 0, rsp = spec.rowSpacingM || 0;
      const spots = (cx, cz) => { const out = []; for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) { const u = (i - (per - 1) / 2) * sp, v = (r - (rows - 1) / 2) * rsp; out.push([cx + ax * u + bx * v, cz + az * u + bz * v]); } return out; };
      const solids = L.objects.filter((o) => SOLID.has(o.type) || o.type === 'drydock');
      const okAt = (cx, cz) => {
        for (const [px, pz] of spots(cx, cz)) {
          for (let k = 0; k < 8; k++) { const a = k * 45 * DEG; if (Hf.isWater(px + Math.sin(a) * clear, pz - Math.cos(a) * clear)) return false; }
          if (Hf.isWater(px, pz)) return false;
          for (const o of solids) if (Math.abs(o.x - px) < 400 && Math.abs(o.z - pz) < 400 && inRect(px, pz, o, clear)) return false;
          for (const p of L.parkingRows) if (p.base === base) { const [pax, paz] = dirOf(p.headingDeg), dx = px - p.x, dz = pz - p.z; if (Math.abs(dx * pax + dz * paz) < p.length / 2 + clear + 4 && Math.abs(-dx * paz + dz * pax) < clear + 4) return false; }
        }
        return true;
      };
      let best = null;
      for (let r = 0; r <= search && !best; r += 10) {
        const n = r === 0 ? 1 : Math.ceil(2 * Math.PI * r / 10);
        for (let k = 0; k < n && !best; k++) { const a = k / n * Math.PI * 2, cx = cx0 + Math.sin(a) * r, cz = cz0 - Math.cos(a) * r; if (okAt(cx, cz)) best = [cx, cz, r]; }
      }
      if (!best) { L.warnings.push(`parking ${base}/${type}: no free ground within ${search} m`); return null; }
      if (best[2] > 0) L.notes.push(`parking ${base}/${type}: shifted ${best[2]} m from the researched centre to clear buildings / water`);
      const made = [];
      for (let r = 0; r < rows; r++) {
        const v = (r - (rows - 1) / 2) * rsp, x = best[0] + bx * v, z = best[1] + bz * v;
        const row = { id: `${base}_${type.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}_r${r + 1 + L.parkingRows.filter((q) => q.base === base && q.type === type).length}`, base, type, x: r1(x), y: r1(Hf.at(x, z)), z: r1(z), headingDeg: spec.orientationDeg, aircraftHeadingDeg: spec.noseHeadingDeg, length: r1((per - 1) * sp), count: per, spacing: sp, shiftM: best[2], basis: best[2] > 0 ? 'research position shifted to free ground' : 'research (modelled row)' };
        L.parkingRows.push(row); made.push(row);
      }
      return made;
    },

    /** walk from (x,z) along a heading until the water state changes; returns the crossing point or null */
    shore(x, z, hdg, maxD = 400, step = 2) {
      const [ax, az] = dirOf(hdg), w0 = Hf.isWater(x, z);
      for (let d = step; d <= maxD; d += step) if (Hf.isWater(x + ax * d, z + az * d) !== w0) return [x + ax * (d - step / 2), z + az * (d - step / 2), d];
      return null;
    },
    /** direction (heading deg) and distance to the nearest land (from water) or water (from land) */
    nearest(x, z, maxR = 200) {
      const w0 = Hf.isWater(x, z);
      for (let r = 4; r <= maxR; r += 4) for (let k = 0; k < 36; k++) { const a = k * 10 * DEG; if (Hf.isWater(x + Math.sin(a) * r, z - Math.cos(a) * r) !== w0) return { hdg: k * 10, dist: r }; }
      return null;
    },

    /** final JSON */
    export(meta = {}) {
      const targets = L.objects.filter((o) => SOLID.has(o.type) && TARGET_KINDS.has(o.kind) && o.type !== 'house' && o.type !== 'tent')
        .map((o) => ({ id: o.id, base: o.site, kind: o.kind, x: o.x, y: o.y, z: o.z, headingDeg: o.h, length: o.L, width: o.W, height: o.H, name: o.name }));
      const siteOut = L.sites.map((s) => ({ ...s, count: L.objects.filter((o) => o.site === s.id).length }));
      return { meta, sites: siteOut, places: L.places, quays: L.quays, dryDocks: L.dryDocks, aprons: L.aprons, parkingRows: L.parkingRows, runways: L.runways, targets, objects: L.objects };
    },
  };
  return L;
}
