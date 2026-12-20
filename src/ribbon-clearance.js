import { Vector3 } from 'three';

const cellSize = .75;
const gap = .028;
const clamp = (value) => Math.max(0, Math.min(1, value));
const soften = (t) => t * t * (3 - 2 * t);

function visitCells(a, b, padding, visit) {
  const left = Math.floor((Math.min(a.x, b.x) - padding) / cellSize);
  const right = Math.floor((Math.max(a.x, b.x) + padding) / cellSize);
  const bottom = Math.floor((Math.min(a.y, b.y) - padding) / cellSize);
  const top = Math.floor((Math.max(a.y, b.y) + padding) / cellSize);
  const near = Math.floor((Math.min(a.z, b.z) - padding) / cellSize);
  const far = Math.floor((Math.max(a.z, b.z) + padding) / cellSize);
  for (let x = left; x <= right; x++) {
    for (let y = bottom; y <= top; y++) {
      for (let z = near; z <= far; z++) visit(`${x}:${y}:${z}`);
    }
  }
}

function segmentDistances() {
  const u = new Vector3(), v = new Vector3(), w = new Vector3(), delta = new Vector3();
  function toSegment(chord, chordLength, offset) {
    if (!chordLength) return offset.lengthSq();
    return delta.copy(offset).addScaledVector(chord, -clamp(chord.dot(offset) / chordLength)).lengthSq();
  }
  return (a, b, c, d) => {
    u.subVectors(b, a);
    v.subVectors(d, c);
    w.subVectors(a, c);
    const uu = u.lengthSq(), vv = v.lengthSq(), uv = u.dot(v);
    const determinant = uu * vv - uv * uv;
    if (determinant > uu * vv * 1e-10) {
      const uw = u.dot(w), vw = v.dot(w);
      const s = (uv * vw - vv * uw) / determinant;
      const t = (uu * vw - uv * uw) / determinant;
      if (s >= 0 && s <= 1 && t >= 0 && t <= 1) return delta.copy(w).addScaledVector(u, s).addScaledVector(v, -t).lengthSq();
    }
    return Math.min(toSegment(v, vv, w), toSegment(v, vv, w.subVectors(b, c)),
      toSegment(u, uu, w.subVectors(c, a)), toSegment(u, uu, w.subVectors(d, a)));
  };
}

// Each swept segment is contained in a capsule, even while the arrowhead
// widens and rotates. A route is inserted only after its full path is clear.
export function makeRibbonClearance() {
  const cells = new Map();
  const visited = new Set();
  const distanceSq = segmentDistances();
  let floor = Infinity;

  function intersections(points, radius) {
    const hits = [];
    for (let index = 0; index + 1 < points.length; index++) {
      const a = points[index], b = points[index + 1];
      let below = Infinity, above = -Infinity;
      visited.clear();
      visitCells(a, b, radius + gap, key => {
        for (const segment of cells.get(key) ?? []) {
          if (visited.has(segment)) continue;
          visited.add(segment);
          const reach = radius + segment.radius + gap;
          if (distanceSq(a, b, segment.a, segment.b) >= reach * reach) continue;
          below = Math.min(below, segment.a.z - reach, segment.b.z - reach);
          above = Math.max(above, segment.a.z + reach, segment.b.z + reach);
        }
      });
      if (below < Infinity) hits.push({ index, below, above });
    }
    return hits;
  }

  // Take one broad bend around a group of obstacles. Always re-fit it to
  // the *original* curve, so extra contacts cannot stack up little bumps.
  // A letter's final stroke (from seam onwards) can only move as a unit.
  function avoid(points, radius, seam) {
    let path = points;
    let hits = intersections(points, radius);
    if (!hits.length) return points;
    const distances = [0];
    for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + points[i - 1].distanceTo(points[i]));
    const join = distances[seam] ?? Infinity;
    let start = Infinity, end = 0, drop = 0, plane = 0;
    for (let pass = 0; pass < 12; pass++) {
      for (const { index, below } of hits) {
        const clearance = Math.max(points[index].z, points[index + 1].z) - below + .012;
        if (distances[index + 1] > join - .65) {
          plane = Math.max(plane, clearance);
        } else {
          start = Math.min(start, distances[index]);
          end = Math.max(end, distances[index + 1]);
          drop = Math.max(drop, clearance);
        }
      }
      const rise = Math.max(0, drop - plane);
      const reach = Math.max(1.05, rise * 2.1, radius * 5);
      path = points.map((point, i) => {
        const d = distances[i];
        const weight = d < start ? (d - start) / reach : (end - d) / Math.min(reach, join - end);
        return new Vector3(point.x, point.y, point.z - plane - rise * soften(clamp(1 + weight)));
      });
      hits = intersections(path, radius);
      if (!hits.length) return path;
    }
    // A dense cluster may block both local exits. Use the closest available
    // rear lane that clears all earlier ribbons along the entire route.
    const top = points.reduce((limit, point) => Math.max(limit, point.z), -Infinity);
    const offset = floor - top - radius - gap;
    return points.map(point => new Vector3(point.x, point.y, point.z + offset));
  }

  return function reserve(points, radius, seam) {
    const path = avoid(points, radius, seam);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const segment = { a, b, radius };
      floor = Math.min(floor, a.z - radius, b.z - radius);
      visitCells(a, b, radius, key => {
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(segment);
      });
    }
    return path;
  };
}
