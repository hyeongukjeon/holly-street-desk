// Small, dependency-free geometry helpers (lon/lat in degrees; distances in metres).

const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;

export function distanceM([lon1, lat1], [lon2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function pointInPolygon([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Block that contains the point, else the block whose centroid is nearest (within maxM). */
export function blockForPoint(point, blocks, maxM = 250) {
  const hit = blocks.find((b) => pointInPolygon(point, b.polygon));
  if (hit) return hit;
  let best = null;
  for (const b of blocks) {
    const d = distanceM(point, b.centroid);
    if (!best || d < best.d) best = { b, d };
  }
  return best && best.d <= maxM ? best.b : null;
}

/** Nearest asset, optionally restricted to some asset types and/or one block. */
export function nearestAsset(point, assets, { types, block, maxM = 60 } = {}) {
  let best = null;
  for (const a of assets) {
    if (types && !types.includes(a.type)) continue;
    if (block && a.block !== block) continue;
    const d = distanceM(point, a.lonlat);
    if (d <= maxM && (!best || d < best.d)) best = { asset: a, d };
  }
  return best;
}
