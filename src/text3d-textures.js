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

function stoneStrata(x, y, limestone) {
  const ripple = y * 5 + .32 * grain(x, y, 4, 7) + .09 * grain(x, y, 9, 20);
  const layers = Math.sin(tau * ripple);
  const body = cloud(x, y);
  const fine = grain(x, y, 83, 106) * .68 + grit(x, y) * .32;
  const pit = grout(grain(x, y, 31, 56) * .55 + fine * .45 - .58, .25);
  return limestone
    ? [.70 + .29 * body + .05 * layers - .36 * pit, .19 * body + .058 * layers - .46 * pit + .12 * fine]
    : [.62 + .25 * body + .13 * layers + .08 * fine, .20 * body + .12 * layers - .20 * pit + .15 * fine];
}

function circularGrid(x, y, columns, rows) {
  const v = y * rows;
  const row = Math.floor(v + .5);
  const u = x * columns + (row & 1) * .5;
  return Math.hypot(u - Math.round(u), (v - row) * .86);
}

function chips(x, y, count) {
  const u = x * count, v = y * count;
  const column = wrap(Math.floor(u), count), row = wrap(Math.floor(v), count);
  const seed = hash(column + 75, row);
  const angle = tau * hash(column, row + 83);
  const a = fract(u) - .34 - .32 * hash(column, row), b = fract(v) - .34 - .32 * hash(row + 5, column);
  const dx = a * Math.cos(angle) - b * Math.sin(angle), dy = a * Math.sin(angle) + b * Math.cos(angle);
  const radius = .045 + .26 * seed * seed;
  const edge = Math.max(dx * 1.15 + dy * .4, -dx + dy * .7, -dy) * (1.22 + .24 * seed);
  return (1 - grout(edge - radius * .77, .035)) * seed;
}

function metalPanel(x, y, rhombus, dark) {
  const across = rhombus ? 16 : dark ? 13 : 26;
  const down = rhombus ? 23 : across;
  const u = x * across;
  const column = Math.floor(u);
  const a = fract(u);
  const slope = column & 1 ? a : 1 - a;
  const v = y * down + (rhombus ? .48 * slope : 0);
  const row = Math.floor(v);
  const b = fract(v);
  const seed = hash(wrap(column, across), wrap(row, down));
  const tilt = hash(wrap(column, across) + 27, wrap(row, down));
  const seam = grout(Math.min(a, 1 - a, b, 1 - b), rhombus ? .082 : .061);
  const oxide = grain(x, y, 41) * .7 + cloud(x, y) * .3;
  const brushed = grain(x, y, 105, 18);
  const tone = .18 + seam * (.28 + .36 * seed + .12 * oxide + .10 * brushed);
  const height = seam * (.19 + .56 * seed + (b - .5) * (tilt - .5) * .48 + .065 * brushed);
  return [dark ? [tone * (1.02 + .12 * oxide), tone * 1.02, tone * (.94 + .24 * tilt)] : tone, height];
}

function spangle(x, y) {
  const count = 38;
  const u = x * count, v = y * count;
  const i = Math.floor(u), j = Math.floor(v);
  let distance = Infinity, tint = 0, radial = 0;
  for (let row = j - 1; row <= j + 1; row++) {
    for (let column = i - 1; column <= i + 1; column++) {
      const a = wrap(column, count), b = wrap(row, count);
      const dx = u - column - .16 - .68 * hash(a, b + 32);
      const dy = v - row - .16 - .68 * hash(a + 53, b);
      const d = dx * dx + dy * dy;
      if (d >= distance) continue;
      distance = d;
      tint = hash(a, b);
      radial = Math.cos(7 * Math.atan2(dy, dx) + tint * tau) * Math.min(1, d * 18);
    }
  }
  return [.48 + .38 * tint + .08 * radial, .045 * tint + .011 * radial];
}

function granitic(x, y, polished) {
  const grainSize = polished ? 119 : 87;
  const grains = grain(x, y, grainSize) * .78 + grit(x, y) * .22;
  const speck = grout(grains - (polished ? .46 : .54), .24);
  return [(.72 + .26 * grit(x, y)) * (1 - (polished ? .69 : .43) * speck), polished ? .048 * grains : .23 * grains];
}

function carbon(x, y, twill) {
  const strands = twill ? 28 : 20;
  const u = x * strands, v = y * strands;
  const i = Math.floor(u), j = Math.floor(v);
  const horizontal = twill ? (i + j) % 4 < 3 : (i + j) % 2 === 0;
  const center = fract(horizontal ? v : u);
  const fiber = fract((horizontal ? v : u) * 5);
  const shoulder = Math.sin(Math.PI * center);
  const warp = grain(x, y, 7);
  const sheen = shoulder * (.83 + .17 * Math.cos(tau * fiber));
  return [.20 + sheen * (horizontal ? .64 : .34) + .04 * warp, .25 * shoulder + .026 * Math.cos(tau * fiber)];
}

const patterns = {
  soapstone: (x, y) => stoneStrata(x, y, false),
  ashLimestone: (x, y) => stoneStrata(x, y, true),
  flutedPolymer: (x, y) => {
    const rib = (.5 + .5 * Math.cos(tau * y * 25)) ** .68;
    return [.61 + .33 * rib + .06 * grain(x, y, 56), .58 * rib];
  },
  circlePolymer: (x, y) => {
    const recess = 1 - grout(circularGrid(x, y, 25, 30) - .19, .145);
    return [.94 - .29 * recess + .06 * cloud(x, y), -.66 * recess];
  },
  labyrinthPolymer: (x, y) => {
    const field = 3.8 * grain(x, y, 6, 6) + .55 * grain(x, y, 13, 12) + .11 * grain(x, y, 24);
    const ridge = (.5 + .5 * Math.cos(tau * field)) ** .66;
    return [.59 + .34 * ridge + .06 * cloud(x, y), .61 * ridge];
  },
  terrazzoPolymer: (x, y) => {
    const large = chips(x, y, 20);
    const small = chips(x + .37, y + .17, 47) * .77;
    const speckle = grout(Math.max(large, small) - .42, .24);
    return [.96 - .88 * speckle - .09 * grit(x, y), .10 * grit(x, y) - .10 * speckle];
  },
  sandCastAluminium: (x, y) => {
    const pits = grout(.65 * grain(x, y, 64) + .35 * pores(x, y) - .43, .22);
    const body = cloud(x, y);
    return [.70 + .26 * body - .27 * pits, .48 * body - .62 * pits + .15 * grit(x, y)];
  },
  rhombusMetal: (x, y) => metalPanel(x, y, true, false),
  oxidizedSquares: (x, y) => metalPanel(x, y, false, true),
  stainlessMosaic: (x, y) => metalPanel(x, y, false, false),
  milledAluminium: (x, y) => {
    const distance = circularGrid(x, y, 14, 16);
    const cup = 1 - grout(distance, .46);
    return [.76 + .14 * (1 - cup) + .08 * grain(x, y, 98, 21), -.85 * cup];
  },
  galvanizedSteel: (x, y) => {
    const [tone, height] = spangle(x, y);
    return [tone * (.53 + .49 * cloud(x, y)), height + .075 * cloud(x, y)];
  },
  galvanizedZinc: (x, y) => {
    const [tone, height] = spangle(y, x);
    return [.29 + .75 * tone + .04 * pores(x, y), height * 1.45];
  },
  castZinc: (x, y) => {
    const p = grain(x, y, 96) * .52 + .48 * grit(x, y);
    return [.57 + .39 * p, .42 * p + .06 * cloud(x, y)];
  },
  honedGranite: (x, y) => granitic(x, y, false),
  polishedGranite: (x, y) => granitic(x, y, true),
  carbonPlain: (x, y) => carbon(x, y, false),
  carbonTwill: (x, y) => carbon(x, y, true),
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
      if (Array.isArray(tone)) {
        for (let channel = 0; channel < 3; channel++) colors.data[index * 4 + channel] = clamp(tone[channel]) * 255;
      } else colors.data.fill(clamp(tone) * 255, index * 4, index * 4 + 3);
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
