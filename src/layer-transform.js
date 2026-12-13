export const defaultLayerTransform = { x: 0, y: 0, scale: 1, rotation: 0 };

const limit = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function readLayerTransform(value) {
  const { x, y, scale, rotation } = value ?? defaultLayerTransform;
  return {
    x: limit(x, -4, 4, 0), y: limit(y, -4, 4, 0),
    scale: limit(scale, .05, 8, 1),
    rotation: Number.isFinite(rotation) ? ((rotation % 360 + 540) % 360) - 180 : 0,
  };
}

export function isDefaultLayerTransform({ x, y, scale, rotation }) {
  return x === 0 && y === 0 && scale === 1 && rotation === 0;
}
