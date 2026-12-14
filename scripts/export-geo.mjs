// Exports street centerlines and building footprints around the sample district from the OSM extract.
// Used by the Street Map UI (data/geo.json is copied into the Custom UI) and by the Blender scene.
import { readFileSync, writeFileSync } from 'node:fs';
const osm = readFileSync(new URL('../data/osm-seongsu.osm', import.meta.url), 'utf8');
const district = JSON.parse(readFileSync(new URL('../app/src/data/district.json', import.meta.url)));
const pts = district.blocks.flatMap((b) => b.polygon);
const pad = 0.0035;
const box = { x0: Math.min(...pts.map((p) => p[0])) - pad, x1: Math.max(...pts.map((p) => p[0])) + pad, y0: Math.min(...pts.map((p) => p[1])) - pad, y1: Math.max(...pts.map((p) => p[1])) + pad };
const inBox = ([x, y]) => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
const nodes = new Map();
for (const m of osm.matchAll(/<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"/g)) nodes.set(m[1], [+(+m[3]).toFixed(6), +(+m[2]).toFixed(6)]);
const streets = [];
const buildings = [];
const parks = [];
const RANK = { primary: 3, secondary: 3, secondary_link: 2, tertiary: 2, residential: 1, unclassified: 1, living_street: 1, service: 0, pedestrian: 1, footway: 0 };
for (const m of osm.matchAll(/<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
  const tags = {};
  for (const t of m[2].matchAll(/<tag k="([^"]+)" v="([^"]*)"/g)) tags[t[1]] = t[2];
  const coords = [...m[2].matchAll(/<nd ref="(\d+)"/g)].map((r) => nodes.get(r[1])).filter(Boolean);
  if (coords.length < 2 || !coords.some(inBox)) continue;
  if (tags.highway in RANK && tags.tunnel !== 'yes') streets.push({ r: RANK[tags.highway], n: tags['name:en'] || tags.name || '', c: coords });
  else if (tags.building && coords.length > 3) {
    const lv = +tags['building:levels'] || (tags.height ? Math.round(+tags.height / 3.2) : 0);
    buildings.push({ l: lv || 0, t: tags.building, c: coords });
  } else if ((tags.leisure === 'park' || tags.landuse === 'grass') && coords.length > 3) parks.push({ c: coords });
}
writeFileSync(new URL('../data/geo.json', import.meta.url), JSON.stringify({ box, streets, buildings, parks, attribution: '© OpenStreetMap contributors (ODbL)' }));
console.log('streets', streets.length, 'buildings', buildings.length, 'with levels', buildings.filter((b) => b.l).length, 'parks', parks.length);
