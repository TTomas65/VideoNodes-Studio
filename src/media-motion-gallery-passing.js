import { galleryFocal, galleryGrid, writeGalleryVertices } from './media-motion-gallery-surface.js';

const verticalTracks = new Set(['flipIndex', 'waterfall', 'hourglass', 'tiltedWall']);
const mesh = new Float64Array(25 * 9 * 3);

function envelope(surface, along, sign) {
  const [cols, rows] = surface.warp ? galleryGrid(surface) : [1, 1];
  writeGalleryVertices(surface, cols, rows, mesh);
  let low = Infinity, high = -Infinity, crossLow = Infinity, crossHigh = -Infinity;
  let far = Infinity, near = -Infinity;
  for (let i = 0; i < (cols + 1) * (rows + 1) * 3; i += 3) {
    const z = mesh[i + 2], zoom = galleryFocal / (galleryFocal - z);
    const u = mesh[i + along] * sign * zoom;
    const v = mesh[i + 1 - along] * zoom;
    low = Math.min(low, u); high = Math.max(high, u);
    crossLow = Math.min(crossLow, v); crossHigh = Math.max(crossHigh, v);
    far = Math.min(far, z); near = Math.max(near, z);
  }
  return { low, high, crossLow, crossHigh, far, near,
    minZoom: galleryFocal / (galleryFocal - far), maxZoom: galleryFocal / (galleryFocal - near) };
}

function approach(clearance, lead) {
  const t = Math.max(0, Math.min(1, 1 - clearance / lead));
  return t * t * (3 - 2 * t);
}

// Keep the anchor at its authored position and place each neighbour outside all
// closer neighbours. Projected rigid translations are bounded by the nearest
// and farthest mesh vertices, including the curled edges of a gallery panel.
function routeFrom(anchor, bounds, weights, gap) {
  const count = bounds.length;
  const offsets = new Float64Array(count);
  let left = anchor, right = anchor;
  function place(index, sign) {
    const b = bounds[index];
    let move = 0;
    for (let j = left; j <= right; j++) {
      const weight = weights[index * count + j];
      if (!weight) continue;
      const obstacle = bounds[j], offset = offsets[j] * sign;
      const shift = offset * (offset > 0 ? obstacle.maxZoom : obstacle.minZoom);
      const overlap = sign > 0 ? obstacle.high - b.low : b.high - obstacle.low;
      move = Math.max(move, weight * (shift + overlap + gap) / b.minZoom);
    }
    offsets[index] = sign * move;
  }
  while (left > 0 || right + 1 < count) {
    if (left > 0) { place(left - 1, -1); left--; }
    if (right + 1 < count) { place(right + 1, 1); right++; }
  }
  return offsets;
}

export function routeGalleryCards(cards, effect, direction, turn, progress, aspect) {
  if (cards.length < 2) return;
  const along = verticalTracks.has(effect) ? 1 : 0;
  const sign = direction === 'right' && effect !== 'tiltedWall' ? -1 : 1;
  const bounds = cards.map(({ surface }) => envelope(surface, along, sign));
  const gap = .015 * Math.min(aspect, 1);
  const count = cards.length, weights = new Float64Array(count * count);
  for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
    const a = bounds[i], b = bounds[j];
    const depthGap = Math.max(a.far - b.near, b.far - a.near);
    const crossGap = Math.max(a.crossLow - b.crossHigh, b.crossLow - a.crossHigh);
    const lead = .07 + .24 * Math.min(cards[i].surface.h, cards[j].surface.h);
    // At depth exchange the projected silhouettes must already be apart.
    // Ahead of it, ease into the detour while there is still empty space.
    const weight = approach(depthGap - gap, lead) * approach(crossGap - gap, lead * .65);
    weights[i * count + j] = weights[j * count + i] = weight;
  }
  const anchor = Math.max(0, Math.min(count - 1, turn - cards[0].slot));
  const from = routeFrom(anchor, bounds, weights, gap);
  const to = progress && anchor + 1 < count ? routeFrom(anchor + 1, bounds, weights, gap) : from;
  // Both placements satisfy the same linear separation constraints. Blending
  // them keeps the exchange smooth, including at the boundary of two holds.
  const t = progress * progress * (3 - 2 * progress);
  for (let i = 0; i < count; i++) {
    const offset = sign * (from[i] + (to[i] - from[i]) * t);
    if (along) cards[i].surface.y += offset;
    else cards[i].surface.x += offset;
  }
}
