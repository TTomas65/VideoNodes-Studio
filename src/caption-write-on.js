import { seededRandom } from './background-random.js';

const clamp = (value) => Math.max(0, Math.min(1, value));
const sampleCount = 768;
const feather = 0.008;

function inkBands(data, width, height, gap) {
  const bands = [];
  for (let y = 0; y < height; y++) {
    let left = width;
    let right = -1;
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = x;
    }
    if (right < 0) continue;
    const previous = bands.at(-1);
    if (previous && y - previous.bottom <= gap) {
      previous.bottom = y;
      previous.left = Math.min(previous.left, left);
      previous.right = Math.max(previous.right, right);
    } else bands.push({ top: y, bottom: y, left, right });
  }
  return bands;
}

function strokeTiming(data, width, height, em, reverse) {
  const bands = inkBands(data, width, height, Math.max(2, Math.ceil(em * 0.16)));
  const reserve = Math.max(1, em * 0.16);
  const length = bands.reduce((sum, { left, right }) => sum + right - left + 1 + reserve, 0);
  const visits = new Uint32Array(width * height);
  const component = new Uint32Array(visits.length);
  const timing = new Float32Array(visits.length).fill(-1);
  const nibs = new Int32Array(sampleCount).fill(-1);
  let start = 0;

  for (const { top, bottom, left, right } of bands) {
    const edge = reverse ? right : left;
    const direction = reverse ? -1 : 1;
    for (let column = 0; column <= right - left; column++) {
      const x = edge + direction * column;
      for (let y = bottom; y >= top; y--) {
        const seed = y * width + x;
        if (visits[seed] || !data[seed * 4 + 3]) continue;
        // Grow inside the rendered ink, so loops and joints reveal along the glyph rather than across its bounds.
        component[0] = seed;
        visits[seed] = 1;
        let count = 1;
        let reach = 0;
        let depth = 1;
        for (let index = 0; index < count; index++) {
          const pixel = component[index];
          const px = pixel % width;
          const py = Math.floor(pixel / width);
          reach = Math.max(reach, Math.abs(px - x));
          depth = visits[pixel];
          for (let ny = Math.max(top, py - 1); ny <= Math.min(bottom, py + 1); ny++) {
            for (let nx = Math.max(left, px - 1); nx <= Math.min(right, px + 1); nx++) {
              const next = ny * width + nx;
              if (!visits[next] && data[next * 4 + 3]) {
                visits[next] = depth + 1;
                component[count++] = next;
              }
            }
          }
        }
        const strokeLength = Math.max(reach, Math.min(reserve, depth * 0.6));
        for (let index = 0; index < count; index++) {
          const pixel = component[index];
          const at = (start + column + (visits[pixel] - 1) / Math.max(1, depth - 1) * strokeLength) / length;
          timing[pixel] = at;
          const step = Math.round(at * (sampleCount - 1));
          if (nibs[step] < 0 || data[pixel * 4 + 3] > data[nibs[step] * 4 + 3]) nibs[step] = pixel;
        }
      }
    }
    start += right - left + 1 + reserve;
  }

  // Extend the mask to the anti-aliased edge of the full-resolution glyph when upscaling.
  for (let pixel = 0; pixel < timing.length; pixel++) {
    if (timing[pixel] < 0) continue;
    const x = pixel % width;
    for (const offset of [x > 0 ? -1 : 0, x < width - 1 ? 1 : 0, -width, width]) {
      const neighbor = pixel + offset;
      if (timing[neighbor] === -1) timing[neighbor] = -2 - timing[pixel];
    }
  }
  for (let pixel = 0; pixel < timing.length; pixel++) {
    if (timing[pixel] <= -2) timing[pixel] = -2 - timing[pixel];
  }
  let first = -1;
  for (let step = 0; step < nibs.length; step++) {
    if (nibs[step] < 0) continue;
    const gap = step - first;
    if (first >= 0 && gap <= 12) {
      for (let at = first + 1; at < step; at++) nibs[at] = at - first < gap / 2 ? nibs[first] : nibs[step];
    }
    first = step;
  }
  return { timing, nibs };
}

function drawSparks(ctx, progress, options, exiting, layer, width, height, fontSize, nibs, particles) {
  const envelope = clamp(Math.min(progress, 1 - progress) / 0.07);
  const glow = options.glow / 100;
  const spread = fontSize * options.spread / 100;
  const point = (index) => [layer.x + (index % width + 0.5) * layer.w / width,
    layer.y + (Math.floor(index / width) + 0.5) * layer.h / height];
  const index = Math.round(progress * (sampleCount - 1));
  const nib = nibs[index];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha *= envelope;
  if (nib >= 0 && glow > 0) {
    const [x, y] = point(nib);
    const radius = Math.max(1.5, fontSize * 0.24 * Math.sqrt(glow));
    const halo = ctx.createRadialGradient(x, y, 0, x, y, radius);
    halo.addColorStop(0, options.tint + 'ef');
    halo.addColorStop(0.28, options.tint + '60');
    halo.addColorStop(1, options.tint + '00');
    ctx.fillStyle = halo;
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }

  const opacity = ctx.globalAlpha;
  const count = Math.round(particles.length * options.sparkles / 150);
  for (let i = 0; i < count; i++) {
    const particle = particles[i];
    const age = ((exiting ? 1 - progress : progress) * particle.rate + particle.phase) % 1;
    const source = nibs[index + Math.round((exiting ? 1 : -1) * particle.lag * age)];
    if (!(source >= 0)) continue;
    const [x, y] = point(source);
    const travel = spread * (0.05 + 0.39 * age);
    const px = x + particle.dx * travel;
    const py = y + particle.dy * travel - age * travel * 0.22;
    const size = Math.max(0.4, fontSize * particle.size) * (1 - 0.6 * age);
    ctx.globalAlpha = opacity * (1 - age) ** 1.2 * particle.brightness;
    ctx.fillStyle = particle.brightness > 0.82 ? '#ffffff' : options.tint;
    ctx.fillRect(px - size / 2, py - size / 2, size, size);
    if (particle.brightness > 0.9 && size > 1) {
      ctx.fillRect(px - size, py - size * 0.13, size * 2, size * 0.26);
      ctx.fillRect(px - size * 0.13, py - size, size * 0.26, size * 2);
    }
  }
  ctx.restore();
}

export function makeCaptionWriteOn(ctx, layer, fontSize) {
  const source = layer.canvas;
  const scale = Math.min(1, 960 / Math.max(source.width, source.height), Math.sqrt(140000 / (source.width * source.height)));
  const mask = document.createElement('canvas');
  const width = mask.width = Math.max(1, Math.ceil(source.width * scale));
  const height = mask.height = Math.max(1, Math.ceil(source.height * scale));
  const maskContext = mask.getContext('2d');
  maskContext.drawImage(source, 0, 0, width, height);
  const ink = maskContext.getImageData(0, 0, width, height).data;
  const maskPixels = maskContext.createImageData(width, height);
  const surface = document.createElement('canvas');
  surface.width = source.width;
  surface.height = source.height;
  const stage = surface.getContext('2d');
  const orders = new Map();
  const random = seededRandom(5129);
  const particles = Array.from({ length: 144 }, () => {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random());
    return { dx: Math.cos(angle) * radius, dy: Math.sin(angle) * radius, phase: random(),
      lag: 14 + random() * 62, rate: 7 + random() * 9, size: 0.011 + random() ** 1.65 * 0.046,
      brightness: 0.3 + random() * 0.7 };
  });

  return (progress, options, exiting) => {
    const reverse = options.direction === 'rtl';
    if (!orders.has(reverse)) orders.set(reverse, strokeTiming(ink, width, height, fontSize * height / layer.h, reverse));
    const { timing, nibs } = orders.get(reverse);
    const threshold = progress * (1 + feather * 2) - feather;
    for (let pixel = 0; pixel < timing.length; pixel++) {
      maskPixels.data[pixel * 4 + 3] = timing[pixel] < 0 ? 0 : 255 * clamp(0.5 + (threshold - timing[pixel]) / feather);
    }
    maskContext.putImageData(maskPixels, 0, 0);
    stage.globalCompositeOperation = 'copy';
    stage.drawImage(source, 0, 0);
    stage.globalCompositeOperation = 'destination-in';
    stage.drawImage(mask, 0, 0, surface.width, surface.height);
    ctx.drawImage(surface, layer.x, layer.y, layer.w, layer.h);
    if (options.sparkles || options.glow) drawSparks(ctx, progress, options, exiting, layer, width, height, fontSize, nibs, particles);
  };
}
