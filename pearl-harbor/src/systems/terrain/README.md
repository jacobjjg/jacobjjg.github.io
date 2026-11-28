# terrain

Oahu from the baked rasters in `assets/geo/` (USGS 3DEP elevation, Sentinel-2 colour; see `terrain_meta.json`).

- **Geometry**: two tile sets with distance LODs and skirts — ISLAND (32 m raster, 16 x 12 tiles) and HARBOR (8 m raster, 8 x 8 tiles,
  replaces the island tiles inside `RECT_HARBOR`). Vertex heights come from `app.height.at()`, so the mesh agrees with every other
  system's placement. The sea floor is drawn too (reefs show through the ocean's transparent shallows).
- **Shading**: `MeshStandardMaterial` + `onBeforeCompile`: satellite albedo, a baked world-space normal map, procedural close-range
  detail, and a CPU-baked **mountain shadow map** (horizon march over the height raster, re-baked when the sun has moved ~0.6 deg) so
  the Koolau and Waianae ranges throw their long morning shadows. Receives the scene shadow map; does not cast.
- **1941 repaint**: the base imagery is present-day. Modern built-up land (class raster >= 6) that lies outside the 1941 towns and
  bases (polygons `urban_1941` / `military` and town landmarks in `research/geography.json`) is repainted procedurally as sugar cane
  (research `sugar_cane` polygons), pineapple (`pineapple` polygons) or scrub; polygons listed under `notIn1941` are never kept.
  This is an approximation of 1941 land cover, not a survey.

API: `getClassAt(x, z)` (0 deep water, 1 shallow, 2 beach, 3 forest, 4 grass/scrub, 5 bare soil, 6 built-up, 7 pavement),
`getColorTexture('island'|'harbor')`, `sunShadowAt(x, z)` (0 shadow .. 1 lit), `stats`.
Budget measured (software GL, low tier): ~90-210 draw calls with sky + ocean, 350-460 k triangles.
Not done: vegetation instances, dry-dock cut-outs, cloud shadows.
