import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';

const epsilon = .00001;
const tolerance = .00135;

function polygons(path, size, dx, dy) {
  const outlines = [];
  let contour;
  for (const { command, args } of path.commands) {
    const points = [];
    for (let i = 0; i < args.length; i += 2) points.push(new Vector2(args[i] * size + dx, args[i + 1] * size + dy));
    if (command === 'moveTo') { contour = [points[0]]; outlines.push(contour); continue; }
    if (!contour || command === 'closePath') continue;
    if (points.length === 1) { contour.push(points[0]); continue; }
    const origin = contour.at(-1);
    const [a, b, c] = points;
    const curvature = c ? Math.max(origin.clone().addScaledVector(a, -2).add(b).length(), a.clone().addScaledVector(b, -2).add(c).length())
      : origin.clone().addScaledVector(a, -2).add(b).length();
    const steps = Math.max(2, Math.min(32, Math.ceil(Math.sqrt(curvature / tolerance))));
    for (let index = 1; index <= steps; index++) {
      const t = index / steps;
      const u = 1 - t;
      contour.push(c ? origin.clone().multiplyScalar(u ** 3).addScaledVector(a, 3 * t * u * u)
        .addScaledVector(b, 3 * t * t * u).addScaledVector(c, t ** 3)
        : origin.clone().multiplyScalar(u * u).addScaledVector(a, 2 * t * u).addScaledVector(b, t * t));
    }
  }
  return outlines.flatMap((points) => {
    const clean = [];
    for (const point of points) if (!clean.length || point.distanceToSquared(clean.at(-1)) > epsilon ** 2) clean.push(point);
    if (clean.length > 1 && clean[0].distanceToSquared(clean.at(-1)) <= epsilon ** 2) clean.pop();
    return clean.length >= 3 && Math.abs(ShapeUtils.area(clean)) > epsilon ** 2 ? [clean] : [];
  });
}

function contains(poly, { x, y }) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function shapesFor(outlines) {
  const sorted = outlines.map((points) => ({ points, area: ShapeUtils.area(points) }))
    .sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  const shapes = new Map();
  for (const [index, outline] of sorted.entries()) {
    const parent = sorted.slice(0, index).findLast(({ points }) => contains(points, outline.points[0]));
    outline.hole = parent && !parent.hole && Math.sign(parent.area) !== Math.sign(outline.area);
    const ccw = !outline.hole;
    const oriented = (outline.area > 0) === ccw ? outline.points : [...outline.points].reverse();
    if (outline.hole) shapes.get(parent).push(oriented);
    else shapes.set(outline, [oriented]);
  }
  return shapes.values();
}

function insetDirections(contour) {
  return contour.map((point, index) => {
    const before = point.clone().sub(contour[(index + contour.length - 1) % contour.length]).normalize();
    const after = contour[(index + 1) % contour.length].clone().sub(point).normalize();
    const denominator = Math.max(.085, 1 + before.dot(after));
    return new Vector2(-before.y - after.y, before.x + after.x).divideScalar(denominator).clampLength(0, 3);
  });
}

const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
function crosses(a, b, c, d) {
  return Math.max(a.x, b.x) > Math.min(c.x, d.x) && Math.max(c.x, d.x) > Math.min(a.x, b.x) &&
    Math.max(a.y, b.y) > Math.min(c.y, d.y) && Math.max(c.y, d.y) > Math.min(a.y, b.y) &&
    turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

function insetIsValid(rings) {
  for (const [index, ring] of rings.entries()) {
    if (ShapeUtils.area(ring) * (index ? -1 : 1) <= epsilon ** 2 || index && !contains(rings[0], ring[0])) return false;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      for (let j = i + 2; j < ring.length - Number(i === 0); j++) if (crosses(a, b, ring[j], ring[(j + 1) % ring.length])) return false;
      for (const other of rings.slice(0, index)) {
        for (let j = 0; j < other.length; j++) if (crosses(a, b, other[j], other[(j + 1) % other.length])) return false;
      }
    }
  }
  return true;
}

function profileCurve(kind, start, end) {
  const span = end[0] - start[0];
  const z = end[1] - start[1];
  if (kind === 'square') return [[start[0], end[1]], end];
  if (kind === 'step') return [[start[0], start[1] + z * .5], [start[0] + span * .55, start[1] + z * .5],
    [start[0] + span * .55, end[1]], end];
  if (kind === 'round') return Array.from({ length: 5 }, (_, i) => {
    const t = (i + 1) / 5 * Math.PI / 2;
    return [start[0] + span * (1 - Math.cos(t)), start[1] + z * Math.sin(t)];
  });
  return [end];
}

function endProfile(edge, edgeProfile, half, cut, rim, recessProfile) {
  const outside = [0, half - edge];
  const lip = [edge, half];
  const mouth = [edge + (cut ? rim : 0), half];
  const wallWidth = recessProfile === 'square' ? 0 : Math.min(.13, Math.abs(cut) * .7);
  const floor = [mouth[0] + wallWidth, half - cut];
  return { floor, walls: [
    [outside, ...profileCurve(edgeProfile, outside, lip)],
    [lip, mouth],
    [mouth, ...profileCurve(recessProfile, mouth, floor)],
  ] };
}

function letterMeshGeometry(outlines, shape) {
  const { depth, bevel, recess, rim, edgeProfile, recessProfile } = shape;
  const linked = shape.backEdgeLinked !== false;
  const backProfile = linked ? edgeProfile : shape.backEdgeProfile;
  const backBevel = linked ? bevel : shape.backBevel;
  const edge = edgeProfile === 'square' ? 0 : Math.min(bevel, depth * .45);
  const backEdge = backProfile === 'square' ? 0 : Math.min(backBevel, depth * .45);
  const cut = Math.min(recess, linked ? depth * .47 : Math.min(depth * .86, depth - backEdge - epsilon));
  const half = depth / 2;
  const front = endProfile(edge, edgeProfile, half, cut, rim, recessProfile);
  const back = linked ? front : endProfile(backEdge, backProfile, half, 0, rim, recessProfile);
  const positions = [];
  const uvs = [];
  const indices = [];
  const groups = [];
  const vertex = (x, y, z, u = x, v = y) => {
    positions.push(x, y, z);
    uvs.push(u, v);
  };
  const section = (material, build) => {
    const start = indices.length;
    build();
    if (indices.length > start) groups.push([start, indices.length - start, material]);
  };
  function cap(rings, z, front) {
    const start = positions.length / 3;
    const [outer, ...holes] = rings;
    const faces = ShapeUtils.triangulateShape(outer, holes);
    const vertices = rings.flat();
    for (const { x, y } of vertices) vertex(x, y, z);
    for (const [a, b, c] of faces) {
      if ((turn(vertices[a], vertices[b], vertices[c]) > 0) === front) indices.push(start + a, start + b, start + c);
      else indices.push(start + a, start + c, start + b);
    }
  }
  for (const contours of shapesFor(outlines)) {
    const directions = contours.map(insetDirections);
    const inset = (amount) => contours.map((contour, index) => contour.map((point, i) => point.clone().addScaledVector(directions[index][i], amount)));
    let reduction = 1;
    const outerLimit = Math.max(front.floor[0], back.floor[0]);
    if (outerLimit) {
      // Narrow strokes and accents can only accept an inset that keeps their rings open.
      while (reduction > .025 && !insetIsValid(inset(outerLimit * reduction))) reduction *= .62;
      if (reduction <= .025) reduction = 0;
    }
    function wall(stations, material) {
      const clean = stations.filter(([x, z], i) => i === 0 ||
        Math.abs(x - stations[i - 1][0]) > epsilon || Math.abs(z - stations[i - 1][1]) > epsilon);
      if (clean.length < 2) return;
      const rings = clean.map(([offset]) => inset(offset * reduction));
      section(material, () => {
        contours.forEach((base, contourIndex) => {
          const stride = base.length + 1;
          const start = positions.length / 3;
          let u = 0;
          const distances = Array.from({ length: stride }, (_, index) => {
            if (index) u += base[index - 1].distanceTo(base[index % base.length]);
            return u;
          });
          clean.forEach(([, z], index) => {
            const ring = rings[index][contourIndex];
            distances.forEach((distance, i) => {
              const { x, y } = ring[i % ring.length];
              vertex(x, y, z, distance, z);
            });
          });
          for (let row = 1; row < clean.length; row++) {
            for (let i = 0; i < base.length; i++) {
              const a = start + (row - 1) * stride + i;
              const b = a + stride;
              indices.push(a, a + 1, b + 1, a, b + 1, b);
            }
          }
        });
      });
    }
    section(3, () => cap(inset(back.floor[0] * reduction), -back.floor[1], false));
    // Reverse the mirrored stations to keep the back wall normals facing outward.
    for (const stations of [...back.walls].reverse()) wall(stations.map(([x, z]) => [x, -z]).reverse(), 1);
    wall([[0, -half + backEdge], [0, half - edge]], 2);
    for (const stations of front.walls) wall(stations, 1);
    section(0, () => cap(inset(front.floor[0] * reduction), front.floor[1], true));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('uv2', geometry.getAttribute('uv'));
  geometry.setIndex(indices);
  groups.forEach((group) => geometry.addGroup(...group));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

export function makeGlyphOutline(font, cluster, profile, italic = false) {
  const glyphRun = font.layout(cluster, { liga: false, clig: false, dlig: false });
  const unit = 1 / font.unitsPerEm;
  let advance = 0;
  const contours = glyphRun.glyphs.flatMap((glyph, index) => {
    const { xOffset, yOffset, xAdvance } = glyphRun.positions[index];
    const rings = polygons(glyph.path, unit, (advance + xOffset) * unit, yOffset * unit);
    advance += xAdvance;
    return rings;
  });
  if (!contours.length) return { advance: advance * unit };
  if (italic) for (const contour of contours) for (const point of contour) point.x += point.y * .19;
  const geometry = letterMeshGeometry(contours, profile);
  const { min, max } = geometry.boundingBox;
  const x = (min.x + max.x) / 2;
  const y = (min.y + max.y) / 2;
  const w = max.x - min.x;
  const h = max.y - min.y;
  geometry.translate(-x, -y, 0);
  return { geometry, x, y, w, h, advance: advance * unit };
}
