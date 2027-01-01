// Position points of a block on the AI Three.js timeline: the pose at given moments, with smooth
// motion in between. The user sets them; neither the block's code nor the AI is involved.

export const maxThreeKeys = 60;

// What a point stores, with the value of a block that has none and the limits of each.
const fields = {
  x: [0, -1.5, 1.5], y: [0, -1.5, 1.5], scale: [1, 0.05, 5], opacity: [1, 0, 1],
  rotateX: [0, -360, 360], rotateY: [0, -360, 360], rotateZ: [0, -360, 360], viewTurn: [0, -360, 360], viewRise: [0, -80, 80],
};
export const threeKeyFields = Object.keys(fields);

// Points closer together than this are the same moment.
const sameMoment = 1 / 20;

/** The turning limits of a wired background, which is a flat picture. */
const flat = { rotateX: 75, rotateY: 75, viewTurn: 0, viewRise: 0 };

const limited = (key, value, linked) => {
  const [fallback, min, max] = fields[key];
  const limit = linked ? flat[key] : undefined;
  const number = Number.isFinite(value) ? value : fallback;
  return Math.min(limit ?? max, Math.max(limit === undefined ? min : -limit, number));
};

/** The pose of a block or of a point: every field a point stores. */
export const threePose = (source, linked = false) =>
  Object.fromEntries(threeKeyFields.map((key) => [key, limited(key, source?.[key], linked)]));

/** Stored points made safe and put in order. `at` counts seconds from the start of the block. */
export function readThreeKeys(value, linked = false, maxSeconds = 3600) {
  if (!Array.isArray(value)) return null;
  const points = value.filter((point) => Number.isFinite(point?.at)).slice(0, maxThreeKeys)
    .map((point) => ({ at: Math.round(Math.min(maxSeconds, Math.max(0, point.at)) * 1000) / 1000, ...threePose(point, linked) }))
    .sort((a, b) => a.at - b.at)
    .filter((point, index, all) => !index || point.at - all[index - 1].at >= sameMoment);
  return points.length ? points : null;
}

// Monotone cubic interpolation (Fritsch–Carlson): it eases through the points, never overshoots
// them, and holds still where two neighbours are equal. The ends start and stop gently.
function curve(points, key, at) {
  const last = points.length - 1;
  if (at <= points[0].at) return points[0][key];
  if (at >= points[last].at) return points[last][key];
  let i = 0;
  while (points[i + 1].at <= at) i++;
  const slope = (a) => (points[a + 1][key] - points[a][key]) / (points[a + 1].at - points[a].at);
  const tangent = (a) => {
    if (a === 0 || a === last) return 0;
    const before = slope(a - 1), after = slope(a);
    if (before * after <= 0) return 0;
    const first = points[a].at - points[a - 1].at, second = points[a + 1].at - points[a].at;
    return 3 * (first + second) / ((2 * second + first) / before + (second + 2 * first) / after);
  };
  const span = points[i + 1].at - points[i].at;
  const u = (at - points[i].at) / span;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * points[i][key] + (u3 - 2 * u2 + u) * span * tangent(i)
    + (3 * u2 - 2 * u3) * points[i + 1][key] + (u3 - u2) * span * tangent(i + 1);
}

/** The block as it stands `local` seconds after its start. */
export function poseThreeBlock(block, local) {
  const points = block.keys;
  if (!points?.length) return block;
  return { ...block, ...Object.fromEntries(threeKeyFields.map((key) => [key, curve(points, key, local)])) };
}

/** The index of the point at this moment, or -1. */
export const threeKeyAt = (block, local) => (block.keys ?? []).findIndex((point) => Math.abs(point.at - local) < sameMoment);

/** The points with the pose at `local` set to what the block shows then, changed by `change`. */
export function setThreeKey(block, local, change = {}) {
  const points = block.keys ?? [];
  const found = threeKeyAt(block, local);
  const point = { ...threePose(poseThreeBlock(block, found < 0 ? local : points[found].at), Boolean(block.port)), ...change,
    at: found < 0 ? local : points[found].at };
  return [...points.filter((_, index) => index !== found), point].sort((a, b) => a.at - b.at);
}

/** What is left of a block after removing points: without any, it keeps the pose of the removed one. */
export function withoutThreeKeys(block, index) {
  const points = block.keys ?? [];
  const keys = index === undefined ? [] : points.filter((_, other) => other !== index);
  if (keys.length) return { keys };
  const last = points[index ?? 0];
  return { keys: undefined, ...(last && threePose(last, Boolean(block.port))) };
}
