// Periodic sampling, illumination removal, and height-derived maps follow
// the workflow described by Caldera (https://github.com/gokayfem/caldera).
import { studioMaterialMaps } from './studio-material-maps.js';

const sat = (value) => Math.min(1, Math.max(0, value));
const lerp = (a, b, t) => a + (b - a) * t;
const tau = 2 * Math.PI;
const linear = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
});
const srgb = (value) => {
  const x = sat(value);
  return 255 * (x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055);
};

function boxBlur(input, size, radius) {
  const mask = size - 1;
  const buffer = new Float32Array(input.length);
  const output = new Float32Array(input.length);
  const factor = 1 / (2 * radius + 1);
  for (let y = 0; y < size; y++) {
    const row = y * size;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += input[row + (k & mask)];
    for (let x = 0; x < size; x++) {
      buffer[row + x] = sum * factor;
      sum += input[row + ((x + radius + 1) & mask)] - input[row + ((x - radius) & mask)];
    }
  }
  for (let x = 0; x < size; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += buffer[(k & mask) * size + x];
    for (let y = 0; y < size; y++) {
      output[y * size + x] = sum * factor;
      sum += buffer[((y + radius + 1) & mask) * size + x] - buffer[((y - radius) & mask) * size + x];
    }
  }
  return output;
}

function unwrapLight(source, size, seamless) {
  const count = size * size;
  const pigments = new Float32Array(count * 3);
  const luminance = new Float32Array(count);
  const mask = size - 1;
  const mix = Float32Array.from({ length: size }, (_, i) => seamless ? .5 - .5 * Math.cos(tau * (i + .5) / size) : 1);
  let average = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const oppositeX = (x + size / 2) & mask;
      const oppositeY = (y + size / 2) & mask;
      const a = i * 4, b = 4 * (y * size + oppositeX);
      const c = 4 * (oppositeY * size + x), d = 4 * (oppositeY * size + oppositeX);
      for (let k = 0; k < 3; k++) {
        pigments[i * 3 + k] = lerp(lerp(linear[source[d + k]], linear[source[c + k]], mix[x]),
          lerp(linear[source[b + k]], linear[source[a + k]], mix[x]), mix[y]);
      }
      const p = i * 3;
      luminance[i] = pigments[p] * .2126 + pigments[p + 1] * .7152 + pigments[p + 2] * .0722;
      average += luminance[i];
    }
  }
  return { pigments, luminance, average: average / count };
}

function shapeField(profile, x, y, size) {
  const u = tau * x / size, v = tau * y / size;
  if (profile === 'fabric') {
    const ribX = Math.cos(72 * u), ribY = Math.cos(72 * v);
    const crossing = Math.cos(36 * u) * Math.cos(36 * v);
    return .13 * lerp(ribX, ribY, .5 + .5 * crossing);
  }
  if (profile === 'metal') return .048 * Math.sin(148 * v + .72 * Math.sin(3 * u)) + .019 * Math.cos(208 * v + Math.sin(7 * u));
  if (profile === 'stone') return .16 * Math.sin(7 * u + 2 * Math.sin(5 * v)) * Math.cos(8 * v + Math.sin(4 * u));
  if (profile === 'glazed') return .04 * Math.sin(5 * u + Math.sin(3 * v)) * Math.cos(7 * v);
  if (profile === 'glass') return .055 * Math.cos(18 * u + .3 * Math.sin(2 * v));
  return .03 * Math.sin(36 * u + 2.1 * Math.cos(21 * v)) * Math.cos(24 * v + Math.sin(19 * u));
}

function outputMaps(source, size, options) {
  const length = size * size, mask = size - 1;
  const { pigments, luminance, average } = unwrapLight(source, size, options.seamless);
  const ground = boxBlur(luminance, size, Math.max(3, size >> 4));
  const soft = boxBlur(luminance, size, Math.max(1, size >> 9));
  const values = new Float32Array(length);
  const map = Object.fromEntries(['baseColor', 'normal', 'height', 'roughness', 'metallic', 'ao']
    .map(name => [name, new Uint8ClampedArray(length * 4)]));
  const grey = (data, pos, value) => {
    data[pos] = data[pos + 1] = data[pos + 2] = value * 255;
    data[pos + 3] = 255;
  };
  for (let i = 0; i < length; i++) {
    const detail = (soft[i] - ground[i]) / (.13 + ground[i]);
    const fine = (luminance[i] - soft[i]) / (.16 + ground[i]);
    const structure = options.structure ? options.structure * shapeField(options.profile, i & mask, i / size | 0, size) : 0;
    const height = detail * options.contrast * .63 + fine * .32 + structure;
    values[i] = sat(.5 + height * (options.invert ? -1 : 1) * .55 * options.relief);
    const illumination = lerp(1, Math.min(3.2, Math.max(.31, (.10 + average) / (.10 + ground[i]))), options.delight);
    const localContrast = 1 + (options.contrast - 1) * Math.min(.42, Math.max(-.42, detail));
    const pos = i * 4;
    for (let k = 0; k < 3; k++) map.baseColor[pos + k] = srgb(pigments[i * 3 + k] * illumination * localContrast);
    map.baseColor[pos + 3] = 255;
    grey(map.height, pos, values[i]);
    const variation = options.variation * (Math.abs(fine) * .5 - detail * .21 + structure * .68);
    grey(map.roughness, pos, Math.max(.04, sat(options.roughness + variation)));
    grey(map.metallic, pos, sat(options.metalness + options.metalness * (1 - options.metalness) * detail * .21));
  }
  self.postMessage({ progress: .66 });
  const steps = [1, Math.max(2, size >> 8), Math.max(3, size >> 6), Math.max(4, size >> 4)];
  const gradient = (size / 256) * 2.7;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const pos = (row + x) * 4;
      const h = values[row + x];
      const dx = (values[row + ((x - 1) & mask)] - values[row + ((x + 1) & mask)]) * gradient;
      // Canvas rows run down, while an OpenGL tangent-space +Y points up.
      const dy = (values[((y + 1) & mask) * size + x] - values[((y - 1) & mask) * size + x]) * gradient;
      const w = 127.5 / Math.hypot(dx, dy, 1);
      map.normal[pos] = 127.5 + w * dx;
      map.normal[pos + 1] = 127.5 + w * dy;
      map.normal[pos + 2] = 127.5 + w;
      map.normal[pos + 3] = 255;
      let horizon = 0;
      if (options.occlusion > 0) {
        for (const step of steps) {
          const plus = ((y + step) & mask) * size, minus = ((y - step) & mask) * size;
          const right = (x + step) & mask, left = (x - step) & mask;
          const near = (values[row + right] + values[row + left] + values[plus + x] + values[minus + x]) * .125;
          const diagonal = (values[plus + right] + values[plus + left] + values[minus + right] + values[minus + left]) * .125;
          horizon = Math.max(horizon, (near + diagonal - h) * size / (step * 19));
        }
      }
      grey(map.ao, pos, 1 - options.occlusion * Math.min(.6, Math.max(0, horizon)));
    }
  }
  return map;
}

self.onmessage = ({ data: { bytes, size, options, studio } }) => {
  try {
    const maps = studio ? studioMaterialMaps(studio, size) : outputMaps(new Uint8ClampedArray(bytes), size, options);
    self.postMessage({ maps }, Object.values(maps).map(bytes => bytes.buffer));
  } catch {
    self.postMessage({ error: true });
  }
};
