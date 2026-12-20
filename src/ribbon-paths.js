import { Quaternion, Vector3 } from 'three';
import { makeRibbonClearance } from './ribbon-clearance';

const front = new Vector3(0, 0, 1);
const up = new Vector3(0, 1, 0);
const clamp = (value) => Math.max(0, Math.min(1, value));
const radians = (value) => value * Math.PI / 180;
const ease = (value) => value * value * (3 - 2 * value);

// The long supporting runs form a few families of parallel curves. The
// horizontal coordinate is relative to the half-width of the lettering.
// The other two coordinates are in letter heights, independent of title width.
const runs = {
  sweep: [[-2.1, .10, -.8], [-1.22, .10, -.8], [-.72, .20, -.7], [-.36, .58, 0],
    [.48, .58, 0], [.98, .16, -.55], [1.84, .16, -.6]],
  fold: [[-1.42, 2.9, -.9], [-1.42, .24, -.9], [-.86, .24, -.9], [-.86, .24, .38],
    [.30, .24, .38], [.73, .67, -.18], [1.72, .67, -.18]],
  return: [[2.10, .48, -1.35], [.72, .48, -1.35], [-.65, .48, -.85],
    [-.85, .48, -.10], [-.62, .48, .62], [.12, .48, .62], [.12, 1.48, .62]],
  lift: [[-2.1, .36, -1], [-.98, .36, -1], [-.32, .36, .18], [.72, .36, .18],
    [1.13, .86, -.24], [1.13, 2.38, -.24]],
  wave: [[-2.1, .2, -.8], [-1.2, .2, -.8], [-.6, .99, -.4], [.08, .02, .44],
    [.82, .88, -.26], [1.77, .12, -.77]],
  steps: [[-2, .16, -1], [-.82, .16, -1], [-.82, .74, -1], [.43, .74, -.12],
    [.43, .18, -.12], [1.30, .18, -.12], [1.30, 2.35, -.12]],
};

// Path, side of the title, lateral offset, width, finish, and tip.
const arrangements = {
  arrows: [
    ['sweep', -1, -.12, .32, 3], ['fold', 1, .02, .25, 0], ['sweep', -1, .22, .14, 0],
    ['return', 1, .12, .15, 2, true], ['lift', -1, .55, .19, 3], ['lift', 1, .60, .12, 1, true],
  ],
  wave: [
    ['wave', 1, -.12, .29, 0], ['wave', -1, -.12, .27, 3], ['wave', 1, .24, .12, 1],
    ['wave', -1, .22, .18, 0], ['sweep', 1, .61, .10, 2, true],
  ],
  contour: [
    ['steps', -1, -.06, .20, 0], ['steps', 1, .04, .20, 3], ['steps', 1, .32, .10, 0],
    ['steps', -1, .24, .12, 2], ['lift', 1, .79, .16, 1, true], ['fold', -1, .71, .12, 3],
  ],
  pulse: [
    ['lift', -1, -.14, .26, 0], ['sweep', 1, -.03, .17, 3], ['lift', -1, .13, .10, 2],
    ['sweep', 1, .21, .14, 0], ['lift', -1, .39, .13, 3], ['sweep', 1, .41, .09, 1],
    ['return', 1, .82, .13, 0, true],
  ],
};

function roundedPath(points, corner) {
  const smooth = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const previous = points[i - 1], at = points[i], next = points[i + 1];
    const incoming = previous.distanceTo(at), outgoing = next.distanceTo(at);
    const radius = Math.min(corner, incoming * .43, outgoing * .43);
    if (radius < .0001) { smooth.push(at); continue; }
    const start = at.clone().lerp(previous, radius / incoming);
    const end = at.clone().lerp(next, radius / outgoing);
    smooth.push(start);
    for (let step = 1; step <= 7; step++) {
      const t = step / 7, s = 1 - t;
      smooth.push(start.clone().multiplyScalar(s * s).addScaledVector(at, 2 * s * t).addScaledVector(end, t * t));
    }
  }
  smooth.push(points.at(-1));
  return smooth;
}

function densify(points, spacing) {
  const samples = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], distance = a.distanceTo(b);
    if (distance < .000001) continue;
    const steps = Math.ceil(distance / spacing);
    for (let step = 1; step < steps; step++) samples.push(a.clone().lerp(b, step / steps));
    samples.push(b);
  }
  return samples;
}

// Approach in a broad bank from a common incoming direction, then turn
// tangent to the first pen stroke. Even a crossbar or an accent has a full
// flight. The last control handle is in the plane of the finished letter.
function approachTo(line, layout, depth, order) {
  const end = line[0];
  const back = end.clone().sub(line[1]).normalize();
  const side = Math.abs(back.y) > .25 ? Math.sign(back.y) : (end.y < 0 ? -1 : 1);
  const direction = Math.abs(back.x) > .45 ? Math.sign(back.x) : -1;
  const reach = 3.8 + Math.min(4, layout.width * .38);
  const lift = 1.45 + .55 * order;
  const first = end.clone().add(new Vector3(direction * reach, side * lift, -depth * 2.7));
  const a = first.clone().add(new Vector3(-direction * reach * .62, 0, 0));
  const b = end.clone().addScaledVector(back, Math.abs(back.y) > .25 ? 1.48 : 1.08);
  const curve = [];
  for (let i = 0; i < 36; i++) {
    const t = i / 36, u = 1 - t;
    curve.push(first.clone().multiplyScalar(u ** 3).addScaledVector(a, 3 * t * u * u)
      .addScaledVector(b, 3 * u * t * t).addScaledVector(end, t ** 3));
  }
  return curve;
}

function makeRoute(points, description, corner, reserve, leadCount = 0) {
  const spread = Math.max(...points.map(point => point.x)) - Math.min(...points.map(point => point.x));
  const spacing = Math.max(.18, spread / 105);
  const approach = leadCount ? densify(points.slice(0, leadCount + 1), spacing) : [];
  const stroke = densify(roundedPath(points.slice(leadCount), corner), spacing);
  const centerline = approach.length ? [...approach, ...stroke.slice(1)] : stroke;
  const { width, thickness, arrowScale } = description;
  const radius = Math.hypot(width * arrowScale * .5, thickness * .51);
  const seam = Math.max(0, approach.length - 1);
  const path = reserve(centerline, radius, seam || undefined);
  let length = 0;
  const stations = path.map((point, index) => {
    if (index) length += path[index - 1].distanceTo(point);
    const tangent = path[Math.min(index + 1, path.length - 1)].clone().sub(path[Math.max(0, index - 1)]).normalize();
    return { point, tangent, length, side: new Vector3() };
  });
  const lead = stations[seam].length;
  const rotation = new Quaternion();
  function setSide(index, previous) {
    const station = stations[index];
    if (previous) {
      station.side.copy(previous.side).applyQuaternion(rotation.setFromUnitVectors(previous.tangent, station.tangent));
    } else {
      station.side.copy(Math.abs(station.tangent.dot(front)) < .98 ? front : up).cross(station.tangent).normalize();
    }
  }
  // Keep the finished glyph facing forward and transport its frame backward
  // along its approach. Freestanding ribbons transport from their starting end.
  for (let index = seam; index < stations.length; index++) {
    setSide(index, !description.letter && index ? stations[index - 1] : null);
  }
  for (let index = seam - 1; index >= 0; index--) setSide(index, stations[index + 1]);
  const pitch = description.letter ? .075 : .10;
  const steps = Math.min(270, Math.max(2, Math.ceil(length / pitch)));
  const span = (length - lead) * (description.letter ? 1 : description.tail);
  return { ...description, stations, length, steps, lead, span, radius };
}

export function ribbonRoutes(layout, settings) {
  const depth = settings.depth / 100;
  const width = settings.width / 100;
  const thickness = settings.thickness / 100;
  const spread = settings.stagger / 100;
  const twist = radians(settings.twist) * depth;
  const half = Math.max(1.95, layout.width * .5);
  const border = Math.max(.5, layout.height * .5);
  const heading = Math.tan(radians(settings.angle)) * .39;
  const reserve = makeRibbonClearance();
  const result = [];
  // Plan the outlines first. Small joining strokes yield to those outlines,
  // irrespective of which letter is the first to appear on screen.
  const strokes = [...layout.routes].sort((a, b) => a.stroke - b.stroke);
  const count = strokes.filter(s => !s.stroke).length;
  const orderByLetter = new Map();
  let rear = 0;
  for (const { points, row, stroke, index } of strokes) {
    const id = row + ':' + index;
    if (!stroke) orderByLetter.set(id, orderByLetter.size);
    const order = orderByLetter.get(id) / Math.max(1, count - 1);
    const line = points.map(([x, y, z]) => new Vector3(x, y, z));
    const prefix = approachTo(line, layout, depth, order);
    const delay = .10 + spread * (.57 * order + Math.min(.09, stroke * .044));
    const speed = .86 - spread * .53;
    const path = makeRoute([...prefix, ...line], {
      letter: true, width: (stroke ? .145 : .195) * width,
      thickness: (.066 + depth * .047) * width * thickness,
      delay, speed, twist: twist * (line[0].y < 0 ? -.68 : .68),
      palette: 0, arrowScale: settings.arrowheads ? 1.48 : 1,
    }, .068 + settings.rounding * .0026, reserve, prefix.length);
    rear = Math.min(rear, path.stations.at(-1).point.z - path.radius);
    result.push(path);
  }

  const family = arrangements[settings.effect];
  for (let i = 0; i < settings.bands; i++) {
    const [name, side, offset, size, palette, pointed] = family[i % family.length];
    const group = Math.floor(i / family.length);
    const sign = settings.effect === 'wave' || settings.effect === 'contour' ? side : 1;
    const points = runs[name].map(([u, v, w]) => {
      const x = u * half * sign;
      const y = side * (border + v + offset + group * .29) + x * heading;
      const z = rear - .38 + (w - .65) * depth - group * .33;
      return new Vector3(x, y, z);
    });
    result.push(makeRoute(points, {
      width: size * width, thickness: (.048 + depth * .058) * thickness,
      delay: (i % family.length) * .028 * spread, speed: .60 + i % 3 * .075,
      tail: settings.tail / 100, twist: twist * side * (i % 2 ? .82 : 1),
      phase: (i % 3) * .075, palette, arrowScale: settings.arrowheads && pointed ? 1.85 : 1,
    }, .17 + settings.rounding * (name === 'wave' ? .016 : .008), reserve));
  }
  return result;
}

export function ribbonRoll(path, distance) {
  if (!path.twist) return 0;
  if (path.letter) return path.twist * (1 - ease(clamp(distance / path.lead)));
  const u = distance / path.length - path.phase;
  return path.twist * (ease(clamp((u - .16) / .32)) - ease(clamp((u - .50) / .34)));
}

// Cruise at a steady speed along arc length and brake only near the end.
// Short marks borrow a longer trailing ribbon, pulled into the final stroke
// as its nose comes to rest. No new mesh appears at the writing plane.
export function ribbonWindow(path, opening, closing) {
  const t = clamp((opening - path.delay) / Math.min(path.speed, 1 - path.delay));
  const brake = .28;
  const progress = (t < 1 - brake ? t : 1 - brake / 2 - (1 - t) ** 2 / (2 * brake)) / (1 - brake / 2);
  const head = path.length * progress;
  const extra = path.letter ? Math.max(0, 2.55 - path.span) * ease(clamp((path.length - head) / 2.6)) : 0;
  const traveled = Math.max(0, head - path.span - extra);
  const tail = traveled + (head - traveled) * ease(closing);
  return { head, tail };
}
