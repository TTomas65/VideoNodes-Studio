import { CanvasTexture, RepeatWrapping, sRGBEncoding } from 'three';
import { FlakesTexture } from 'three/examples/jsm/textures/FlakesTexture.js';

const cache = new Map();
const size = 256;
const tau = Math.PI * 2;
const fract = (value) => value - Math.floor(value);
const smooth = (value) => value * value * (3 - 2 * value);
const clamp = (value) => Math.max(0, Math.min(1, value));
const wrap = (value, limit) => (value % limit + limit) % limit;

function hash(x, y) {
  const bits = Math.imul(x ^ 5179, 0x45d9f3b) ^ Math.imul(y ^ 811, 0x119de1f3);
  return ((Math.imul(bits ^ (bits >>> 16), 0x45d9f3b) ^ (bits >>> 13)) >>> 0) / 4294967296;
}

function grain(x, y, cols, rows = cols) {
  const u = x * cols;
  const v = y * rows;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = smooth(u - i);
  const b = smooth(v - j);
  const left = wrap(i, cols), right = (left + 1) % cols;
  const top = wrap(j, rows), bottom = (top + 1) % rows;
  return (hash(left, top) * (1 - a) + hash(right, top) * a) * (1 - b) +
    (hash(left, bottom) * (1 - a) + hash(right, bottom) * a) * b;
}

const grit = (x, y) => hash(Math.floor(x * size), Math.floor(y * size));
const cloud = (x, y) => .50 * grain(x, y, 7) + .32 * grain(x, y, 23) + .18 * grain(x, y, 81);
const pores = (x, y) => .7 * grain(x, y, 59, 81) + .3 * grit(x, y);
const grout = (distance, width) => smooth(clamp(distance / width));

function masonry(x, y, alternating = false) {
  const v = y * 4;
  const row = Math.floor(v);
  const u = x * 4 + (row % 2 ? .5 : 0);
  const column = Math.floor(u);
  const a = fract(u), b = fract(v);
  const divider = alternating && (column + row) % 2 === 0 ? Math.abs(a - .52) : 1;
  const distance = Math.min(a, 1 - a, b, 1 - b, divider);
  return { joint: grout(distance, .026), tint: hash(wrap(column, 4), row) };
}

function windmill(x, y) {
  let u = fract(x * 3);
  let v = fract(y * 3);
  let sector = 0;
  // Rotate each quadrant into the top-left one to give the seams a pinwheel shape.
  if (u > .5 && v < .5) { [u, v] = [v, 1 - u]; sector = 1; }
  else if (u > .5 && v > .5) { u = 1 - u; v = 1 - v; sector = 2; }
  else if (v > .5) { [u, v] = [1 - v, u]; sector = 3; }
  const joint = grout(Math.min(u, v, Math.abs(u - .34), Math.abs(v - .34)), .014);
  const tint = hash(Math.floor(x * 3) * 5 + sector, Math.floor(y * 3) + Number(u < .34) + Number(v < .34) * 3);
  return { joint, tint };
}

function hexagon(x, y) {
  const u = x * 6;
  const v = y * 6;
  let nearest = Infinity;
  let second = Infinity;
  let tint = 0;
  for (let row = Math.floor(v) - 1; row <= Math.floor(v) + 1; row++) {
    for (let column = Math.floor(u) - 1; column <= Math.floor(u) + 1; column++) {
      const dx = u - column - .5 * (row & 1);
      const dy = (v - row) * .866;
      const distance = dx * dx + dy * dy;
      if (distance < nearest) { second = nearest; nearest = distance; tint = hash(wrap(column, 6), wrap(row, 6)); }
      else if (distance < second) second = distance;
    }
  }
  return { joint: grout(second - nearest, .052), tint };
}

const tiled = (layout, paleJoint = false) => (x, y) => {
  const { joint, tint } = layout(x, y);
  const surface = cloud(x, y);
  const tone = .65 + .22 * tint + .21 * surface;
  const seam = paleJoint ? 1 : .40;
  return [seam + (tone - seam) * joint, .08 * surface + .28 * joint];
};

function timber(x, y, oak) {
  const plank = oak ? 4 : 2;
  const warp = grain(x, y, 3, 5) * 1.1 + grain(x, y, 6, 12) * .23;
  const rings = Math.sin(tau * (y * 17 + warp + .1 * Math.sin(x * tau)));
  const fibers = grain(x, y, 8, 160);
  const seam = grout(Math.min(fract(y * plank), 1 - fract(y * plank)), .013);
  const contrast = oak ? .17 : .26;
  const tone = (.79 + contrast * rings + .20 * fibers + .09 * grain(x, y, 5)) * (.68 + .32 * seam);
  return [tone, .11 * rings + .12 * fibers + .12 * seam];
}

const patterns = {
  hexStone: tiled(hexagon, true),
  masonry: tiled(masonry), concrete: tiled((x, y) => masonry(x, y, true)), windmill: tiled(windmill),
  limestone: (x, y) => { const n = cloud(x, y); return [.44 + .73 * n, .34 * n + .1 * pores(x, y)]; },
  marble: (x, y) => {
    const body = cloud(x, y);
    const vein = 1 - smooth(clamp(Math.abs(Math.sin(tau * (2 * x + y + grain(x, y, 6) * .72))) * 7));
    return [.77 + body * .20 - vein * (.17 + body * .23), .10 * body - .032 * vein];
  },
  granite: (x, y) => {
    const chip = grain(x, y, 136) * .70 + .30 * grit(x, y);
    return [.38 + .62 * smooth(chip), .24 * chip];
  },
  carpet: (x, y) => { const p = pores(x, y); return [.57 + .39 * p, .61 * p]; },
  cork: (x, y) => {
    const p = pores(x, y), n = grain(x, y, 29, 42);
    return [.51 + .33 * n + .29 * p, .34 * p + .17 * n];
  },
  walnut: (x, y) => timber(x, y, false), oak: (x, y) => timber(x, y, true),
  plaster: (x, y) => { const n = cloud(x, y); return [.69 + .27 * n, .22 * n + .15 * pores(x, y)]; },
  clay: (x, y) => { const p = pores(x, y); return [.81 + .16 * p, .34 * p]; },
  glaze: (x, y) => {
    const p = pores(x, y), speck = p > .79 ? (p - .79) * 2.4 : 0;
    return [.74 + .28 * cloud(x, y) - speck, .13 * p - speck * .12];
  },
};

const heights = {
  brushed: (x, y) => .17 * Math.sin(tau * (y * 51 + x + grain(x, y, 4) * .35)) + .07 * grain(x, y, 50),
  hammered: (x, y) => .7 * grain(x, y, 12) ** 2 + .12 * grain(x, y, 35),
  stone: (x, y) => .62 * grain(x, y, 17) + .27 * grain(x, y, 71) + .1 * grain(x, y, 127),
  weave: (x, y) => {
    const alongX = (Math.floor(x * 16) + Math.floor(y * 16)) % 2 === 0;
    return .55 * Math.cos(tau * (alongX ? y : x) * 16) + .14 * Math.cos(tau * (alongX ? x : y) * 64);
  },
  wood: (x, y) => .34 * Math.sin(tau * (y * 12 + grain(x, y, 6) * .65)) + .14 * grain(x, y, 32),
  ripples: (x, y) => .24 * grain(x, y, 9, 13) + .08 * grain(x, y, 57, 48),
};

function canvasTexture(canvas) {
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

export function text3DTextureSet(id) {
  if (cache.has(id)) return cache.get(id);
  if (id === 'flakes') {
    const normal = canvasTexture(new FlakesTexture(1024, 1024));
    normal.repeat.set(3, 3);
    const maps = { normal };
    cache.set(id, maps);
    return maps;
  }

  const context = () => Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d');
  const pattern = patterns[id];
  const colorContext = pattern && context();
  const colors = colorContext?.createImageData(size, size);
  const normalContext = context();
  const normals = normalContext.createImageData(size, size);
  const relief = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = y * size + x;
      const u = x / size, v = y / size;
      if (!pattern) { relief[index] = heights[id](u, v); continue; }
      const [tone, height] = pattern(u, v);
      relief[index] = height;
      colors.data.fill(clamp(tone) * 255, index * 4, index * 4 + 3);
      colors.data[index * 4 + 3] = 255;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (relief[y * size + wrap(x - 1, size)] - relief[y * size + wrap(x + 1, size)]) * 2;
      const dy = (relief[wrap(y + 1, size) * size + x] - relief[wrap(y - 1, size) * size + x]) * 2;
      const scale = 127 / Math.hypot(dx, dy, 1);
      const index = (y * size + x) * 4;
      normals.data[index] = 128 + dx * scale;
      normals.data[index + 1] = 128 + dy * scale;
      normals.data[index + 2] = 128 + scale;
      normals.data[index + 3] = 255;
    }
  }
  normalContext.putImageData(normals, 0, 0);
  const maps = { normal: canvasTexture(normalContext.canvas) };
  if (colors) {
    colorContext.putImageData(colors, 0, 0);
    maps.color = canvasTexture(colorContext.canvas);
    maps.color.encoding = sRGBEncoding;
  }
  cache.set(id, maps);
  return maps;
}
