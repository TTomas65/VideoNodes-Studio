import { audioVisualOptions } from './audio-visual-settings.js';
import { sampleLevels } from './audio-visual-analysis';

const tau = Math.PI * 2;
const hash = (value) => {
  const n = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function palette(options) {
  const stops = [options.color1, options.color2, options.color3].map(channels);
  const rgba = (rgb, alpha) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
  function at(t) {
    const p = Math.max(0, Math.min(1, t)) * 2;
    const i = Math.min(1, Math.floor(p));
    return stops[i].map((value, c) => Math.round(value + (stops[i + 1][c] - value) * (p - i)));
  }
  // t: helyzet a teljes alakzaton (0–1), index: az elem sorszáma a váltakozó színekhez
  const color = (t, index = 0, alpha = 1) => rgba(options.colorMode === 'single' ? stops[0]
    : options.colorMode === 'multi' ? stops[index % 3] : at(t), alpha);
  function across(context, from, to, index = 0, alpha = 1) {
    if (options.colorMode !== 'gradient') return color(0, index, alpha);
    const gradient = context.createLinearGradient(from, 0, to, 0);
    stops.forEach((stop, i) => gradient.addColorStop(i / 2, rgba(stop, alpha)));
    return gradient;
  }
  return { color, across };
}

function curve(context, points, smooth = true) {
  context.moveTo(...points[0]);
  if (!smooth) {
    for (const point of points) context.lineTo(...point);
    return;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    context.quadraticCurveTo(x, y, (x + points[i + 1][0]) / 2, (y + points[i + 1][1]) / 2);
  }
  context.lineTo(...points.at(-1));
}

function dot(context, x, y, radius) {
  if (radius < 1.6) context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  else {
    context.beginPath();
    context.arc(x, y, radius, 0, tau);
    context.fill();
  }
}

const painters = {
  bars({ context, box, options, colors, levels }) {
    const { x, y, width, height } = box;
    const count = options.count;
    const values = levels(count);
    const peaks = options.peaks === 'on' ? levels(count, .022) : null;
    const slot = width / count;
    const bar = Math.max(1, slot * (1 - options.gap / 100));
    const mirrored = options.anchor === 'center';
    const reflection = mirrored ? 0 : options.reflection / 100;
    const base = mirrored ? y + height / 2 : y + height * (reflection ? .72 : 1);
    const reach = mirrored ? height / 2 : base - y;
    const segmented = options.style !== 'solid';
    const size = options.style === 'led' ? Math.max(2, Math.min(bar * .42, height / 26)) : Math.max(2, Math.min(bar, height / 10));
    const pitch = size * 1.32;
    function column(left, value, direction, alpha, scale = 1) {
      context.globalAlpha = alpha;
      const length = value * reach * scale;
      if (!segmented) {
        const h = Math.max(2, length);
        context.beginPath();
        context.roundRect(left, direction < 0 ? base - h : base, bar, h, Math.min(bar / 3, 6));
        context.fill();
        return;
      }
      const total = Math.max(1, Math.round(length / pitch));
      for (let step = 0; step < total; step++) {
        const near = base + direction * (step * pitch + (mirrored ? pitch * .15 : 0));
        const top = direction < 0 ? near - size : near;
        if (options.style === 'dots') dot(context, left + bar / 2, top + size / 2, Math.min(bar, size) / 2);
        else context.fillRect(left, top, options.style === 'squares' ? Math.min(bar, size) : bar, size);
      }
    }
    for (let i = 0; i < count; i++) {
      const left = x + i * slot + (slot - bar) / 2;
      context.fillStyle = colors.color(i / Math.max(1, count - 1), i);
      column(left, values[i], -1, 1);
      if (mirrored) column(left, values[i], 1, .85);
      else if (reflection) column(left, values[i], 1, reflection * .6, .4);
      if (peaks) {
        context.globalAlpha = .9;
        const cap = Math.max(2, height * .008);
        const rise = Math.max(peaks[i] * reach, segmented ? pitch : 2) + cap * 2.4;
        context.fillRect(left, base - rise, bar, cap);
        if (mirrored) context.fillRect(left, base + rise - cap, bar, cap);
      }
    }
  },

  needles({ context, box, options, colors, levels }) {
    const { x, y, width, height } = box;
    const count = options.count;
    const mirrored = options.order === 'center';
    const values = levels(mirrored ? Math.ceil(count / 2) : count);
    const middle = y + height / 2;
    const slot = width / count;
    const thickness = Math.max(1, slot * options.thickness / 100 * 1.6);
    const jitter = options.jitter / 100;
    if (options.axis === 'on') {
      context.fillStyle = colors.across(context, x, x + width);
      context.fillRect(x, middle - Math.max(1, height * .004), width, Math.max(2, height * .008));
    }
    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count - 1);
      const index = mirrored ? Math.min(values.length - 1, Math.floor(Math.abs(i - (count - 1) / 2))) : i;
      const spike = 1 - jitter * (.15 + .75 * hash(i + 1));
      const reach = Math.max(height * .008, values[index] * spike * height / 2);
      const left = x + (i + .5) * slot;
      context.fillStyle = colors.color(t, Math.floor(t * 9));
      if (options.style === 'spindles') {
        for (const [wide, tall, alpha] of [[3.2, .7, .16], [1.9, .88, .3], [1, 1, .9]]) {
          context.globalAlpha = alpha;
          context.beginPath();
          context.ellipse(left, middle, thickness * wide / 2, reach * tall, 0, 0, tau);
          context.fill();
        }
      } else if (options.style === 'dots') {
        const step = Math.max(3, thickness * 1.7);
        for (let offset = 0; offset <= reach; offset += step) {
          context.globalAlpha = 1 - .65 * offset / Math.max(step, reach);
          dot(context, left, middle - offset, thickness / 2);
          if (offset) dot(context, left, middle + offset, thickness / 2);
        }
      } else {
        context.globalAlpha = .32;
        context.fillRect(left - thickness / 4, middle - reach * 1.4, thickness / 2, reach * 2.8);
        context.globalAlpha = 1;
        context.fillRect(left - thickness / 2, middle - reach, thickness, reach * 2);
      }
    }
  },

  ribbons({ context, box, options, colors, levels, time }) {
    const { x, y, width, height } = box;
    const values = levels(24);
    const energy = values.reduce((sum, value) => sum + value, 0) / values.length;
    const middle = y + height / 2;
    const points = 90;
    const drift = time * options.speed / 100;
    const line = Math.max(1, height * options.thickness / 100 * .016);
    function shape(layer, shift) {
      return Array.from({ length: points + 1 }, (_, i) => {
        const u = i / points;
        const band = Math.abs(((u * 1.6 + layer * .17) % 2) - 1);
        const at = band * (values.length - 1), low = Math.floor(at);
        const level = values[low] + (values[Math.min(values.length - 1, low + 1)] - values[low]) * (at - low);
        const wave = .62 * Math.sin(u * options.waves * (2.4 + layer * .43) + drift * (2 + layer * .3) + layer * 2.1 + shift)
          + .38 * Math.sin(u * options.waves * (5.1 - layer * .31) - drift * 3.1 + layer + shift * 1.7);
        const envelope = Math.sin(Math.PI * u) ** .7;
        return [x + u * width, middle + wave * envelope * height / 2 * (.06 + level * .8 + energy * .14)];
      });
    }
    context.lineWidth = line;
    context.lineJoin = 'round';
    for (let layer = 0; layer < options.layers; layer++) {
      const first = shape(layer, 0);
      const paint = colors.across(context, x, x + width, layer);
      context.strokeStyle = paint;
      context.fillStyle = paint;
      if (options.style === 'threads') {
        const second = shape(layer, 1.25);
        context.lineWidth = line * .45;
        for (let thread = 0; thread <= 14; thread++) {
          const mix = thread / 14;
          context.globalAlpha = thread % 14 ? .34 : .9;
          context.beginPath();
          curve(context, first.map(([px, py], i) => [px, py + (second[i][1] - py) * mix]));
          context.stroke();
        }
        continue;
      }
      if (options.style === 'filled') {
        context.globalAlpha = .28;
        context.beginPath();
        curve(context, first);
        context.lineTo(x + width, middle);
        context.lineTo(x, middle);
        context.closePath();
        context.fill();
      }
      context.globalAlpha = .95;
      context.beginPath();
      curve(context, first);
      context.stroke();
    }
  },

  particles({ context, box, options, colors, levels, time }) {
    const { x, y, width, height } = box;
    const { columns, rows } = options;
    const values = levels(32);
    const drift = time * options.speed / 100;
    const size = Math.max(.7, Math.min(width, height * 2) / columns * options.dot / 100);
    const sample = (u) => {
      const at = Math.abs(((u * 2 + .5) % 2) - 1) * (values.length - 1);
      const low = Math.floor(at);
      return values[low] + (values[Math.min(values.length - 1, low + 1)] - values[low]) * (at - low);
    };
    for (let column = 0; column < columns; column++) {
      const u = column / (columns - 1);
      const level = sample(u);
      context.fillStyle = colors.color(u, Math.floor(u * 6));
      for (let row = 0; row < rows; row++) {
        const v = row / (rows - 1);
        if (options.style === 'ribbon') {
          const center = y + height / 2 + Math.sin(u * 8.5 + drift * 2.1) * height * (.07 + level * .16);
          const thickness = height * (.05 + level * .42) * Math.cos(u * 7 - drift * 1.6);
          const offset = (v - .5) * thickness;
          context.globalAlpha = .3 + .7 * Math.abs(v - .5) * 2;
          dot(context, x + u * width + Math.sin(v * 5 + drift + u * 11) * width * .012,
            center + offset + Math.sin(u * 23 + v * 3 - drift * 3) * height * .018, size * (.55 + level * .7));
        } else {
          const depth = .35 + v * .65;
          const wave = Math.sin(u * 13 + v * 6 - drift * 3) * .5 + Math.sin(u * 5 - v * 9 + drift * 1.7) * .5;
          const lift = sample(u * .8 + v * .2) * height * .5 * depth * (.65 + .35 * wave);
          const ground = y + height * (.34 + v * .6);
          context.globalAlpha = .22 + .78 * v;
          dot(context, x + width / 2 + (u - .5) * width * (.55 + v * .65), ground - lift + wave * height * .045 * depth,
            size * depth);
        }
      }
    }
  },

  neon({ context, box, options, colors, levels, time }) {
    const { x, y, width, height } = box;
    const points = options.points;
    const values = levels(points);
    const reflection = options.reflection / 100;
    const middle = y + height * (reflection ? .42 : .5);
    const reach = height * (reflection ? .4 : .48);
    const drift = time * options.speed / 100;
    const line = Math.max(1.2, height * options.thickness / 100 * .03);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (let index = 0; index < options.lines; index++) {
      const shape = Array.from({ length: points + 2 }, (_, i) => {
        const inner = i > 0 && i <= points;
        const level = inner ? values[(i - 1 + index * 3) % points] : 0;
        const swing = Math.sin(i * 2.3 + index * 2.6 + drift * (2.2 + index * .35));
        return [x + i / (points + 1) * width, middle + swing * reach * (inner ? .08 + level * .92 : 0)];
      });
      context.strokeStyle = colors.across(context, x, x + width, index);
      context.beginPath();
      curve(context, shape, options.style === 'smooth');
      for (const [wide, alpha] of [[3.6, .14], [1.8, .35], [.75, 1]]) {
        context.lineWidth = line * wide;
        context.globalAlpha = alpha;
        context.stroke();
      }
      context.lineWidth = line * .22;
      context.strokeStyle = '#fff';
      context.globalAlpha = .7;
      context.stroke();
      if (reflection) {
        context.save();
        context.translate(0, y + height * .94);
        context.scale(1, -.28);
        context.translate(0, -middle);
        context.strokeStyle = colors.across(context, x, x + width, index);
        context.lineWidth = line * 5;
        context.globalAlpha = reflection * .35;
        context.beginPath();
        curve(context, shape, options.style === 'smooth');
        context.stroke();
        context.restore();
      }
    }
  },

  radial({ context, box, options, colors, levels, time }) {
    const { x, y, width, height } = box;
    const cx = x + width / 2, cy = y + height / 2;
    const unit = Math.min(width, height) / 2;
    const count = options.count;
    const half = levels(Math.ceil(count / 2) + 1);
    const level = (i) => half[Math.min(half.length - 1, i <= count / 2 ? i : count - i)];
    const inner = unit * options.radius / 100 * .9;
    const reach = (unit - inner * (options.direction === 'in' ? 0 : 1)) * options.length / 100;
    const turn = time * options.rotation / 100 * 1.5 - Math.PI / 2;
    const outward = options.direction !== 'in', inward = options.direction !== 'out';
    const thickness = Math.max(1, tau * inner / count * options.thickness / 100);
    if (options.sides === 'on') {
      const waves = levels(24);
      for (const side of [-1, 1]) {
        for (let layer = 0; layer < 3; layer++) {
          context.fillStyle = colors.color(side < 0 ? layer / 4 : 1 - layer / 4, layer, .2);
          context.beginPath();
          context.moveTo(cx + side * inner, cy);
          for (const mirror of [1, -1]) {
            for (let n = 0; n <= 24; n++) {
              const i = mirror > 0 ? n : 24 - n;
              const u = i / 24;
              const value = waves[(i + layer * 5) % 24] * (1 - u) * (1 - layer * .22);
              context.lineTo(cx + side * (inner + u * (width / 2 - inner)), cy - mirror * value * unit * .5);
            }
          }
          context.fill();
        }
      }
    }
    if (options.style === 'ring') {
      context.lineJoin = 'round';
      for (let ring = 0; ring < 5; ring++) {
        context.beginPath();
        for (let i = 0; i <= count; i++) {
          const angle = turn + i / count * tau;
          const swell = level(i % count) * reach * (1 - ring * .17) * (.75 + .25 * Math.sin(i * .9 + ring * 2 + time * 3));
          const radius = inner + ring * unit * .012 + (outward ? swell : -swell * .6) * (ring ? 1 : .12)
            * (options.direction === 'both' && ring % 2 ? -.6 : 1);
          context[i ? 'lineTo' : 'moveTo'](cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
        }
        context.closePath();
        context.globalAlpha = ring ? .75 - ring * .13 : 1;
        context.lineWidth = Math.max(1, unit * options.thickness / 100 * (ring ? .014 : .055));
        context.strokeStyle = colors.across(context, cx - inner - reach, cx + inner + reach, ring);
        context.stroke();
      }
      return;
    }
    for (let i = 0; i < count; i++) {
      const angle = turn + i / count * tau;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const value = level(i);
      const from = inner - (inward ? value * Math.min(reach, inner * .85) : 0);
      const to = inner + (outward ? value * reach : 0) + thickness;
      const t = i <= count / 2 ? i / (count / 2) : (count - i) / (count / 2);
      context.fillStyle = colors.color(t, Math.floor(i / count * 6));
      context.strokeStyle = context.fillStyle;
      if (options.style === 'dots') {
        const step = Math.max(3, thickness * 1.35);
        for (let radius = from; radius <= to; radius += step) {
          const grow = .35 + .65 * Math.min(1, radius / (inner + reach));
          context.globalAlpha = .45 + .55 * grow;
          dot(context, cx + cos * radius, cy + sin * radius, Math.max(.7, thickness * grow / 1.7));
        }
      } else {
        context.lineWidth = thickness;
        context.lineCap = 'round';
        context.beginPath();
        context.moveTo(cx + cos * from, cy + sin * from);
        context.lineTo(cx + cos * to, cy + sin * to);
        context.stroke();
      }
    }
  },

  orb({ context, box, options, colors, levels, time }) {
    const { x, y, width, height } = box;
    const values = levels(16);
    const energy = values.reduce((sum, value) => sum + value, 0) / values.length;
    const cx = x + width / 2, cy = y + height / 2;
    const unit = Math.min(width, height) / 2;
    const radius = unit * options.radius / 100 * (.88 + energy * .25);
    const deform = options.deform / 100;
    const spin = time * options.speed / 100;
    const golden = Math.PI * (3 - Math.sqrt(5));
    const size = Math.max(.6, unit * options.dot / 100 * .016);
    for (let i = 0; i < options.points; i++) {
      const py = 1 - (i + .5) / options.points * 2;
      const ring = Math.sqrt(1 - py * py);
      const angle = i * golden;
      const px = Math.cos(angle) * ring, pz = Math.sin(angle) * ring;
      const band = Math.min(15, Math.floor(Math.abs(py) * 16));
      const noise = Math.sin(px * 3.1 + time * 1.9) * Math.sin(py * 3.7 - time * 1.4) * Math.sin(pz * 2.9 + time * 2.2);
      const swell = 1 + deform * (noise * (.25 + energy * 1.5) + values[band] * .16 * Math.sin(angle * 3 + time * 4));
      const cos = Math.cos(spin), sin = Math.sin(spin);
      const rx = px * cos + pz * sin, rz = pz * cos - px * sin;
      const ry = py * .94 - rz * .34, depth = rz * .94 + py * .34;
      const perspective = 1 + depth * .18;
      context.fillStyle = colors.color((ry + 1) / 2, Math.floor((py + 1) * 4.5));
      context.globalAlpha = .28 + .72 * (depth + 1) / 2;
      dot(context, cx + rx * radius * swell * perspective, cy + ry * radius * swell * perspective,
        size * (.55 + (depth + 1) * .45));
    }
  },

  aurora({ context, box, options, colors, levels, time }) {
    const { x, y, width, height } = box;
    const count = options.count;
    const values = levels(count);
    const slot = width / count;
    const soft = options.softness / 100;
    const drift = time * options.speed / 100;
    function ray(left, wide, top, core, bottom, paint, alpha) {
      for (const [spread, strength] of [[1, .35], [.5, .5], [.18, .8]]) {
        const gradient = context.createLinearGradient(0, top, 0, bottom);
        gradient.addColorStop(0, paint(0));
        gradient.addColorStop(Math.max(.05, Math.min(.95, (core - top) / Math.max(1, bottom - top))), paint(1));
        gradient.addColorStop(1, paint(0));
        context.fillStyle = gradient;
        context.globalAlpha = alpha * strength;
        context.fillRect(left - wide * spread / 2, top, wide * spread, bottom - top);
      }
    }
    if (options.style === 'northern') {
      const strips = count * 2;
      for (let layer = 0; layer < 3; layer++) {
        for (let i = 0; i < strips; i++) {
          const u = i / (strips - 1);
          const level = values[Math.min(count - 1, Math.floor(u * count))];
          const base = y + height * (.56 + layer * .11
            + .14 * Math.sin(u * 7 + drift * (1.4 + layer * .5) + layer * 2) + .06 * Math.sin(u * 17 - drift * 2.3));
          const tall = height * (.14 + level * .5) * (.75 + .25 * hash(i + layer * 97));
          ray(x + (i + .5) * width / strips, width / strips * (1.4 + soft * 3), base - tall, base, base + height * .08,
            (a) => colors.color(u, layer, a), .42);
        }
      }
      return;
    }
    const middle = y + height / 2;
    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count - 1);
      const shimmer = .65 + .35 * Math.sin(hash(i + 3) * tau + drift * (2 + hash(i) * 3));
      const reach = height / 2 * Math.min(1, .08 + values[i] * shimmer * 1.05);
      ray(x + (i + .5) * slot, slot * (.8 + soft * 3.4), middle - reach, middle, middle + reach,
        (a) => colors.color(t, Math.floor(t * 6), a), .45 + .55 * values[i]);
    }
  },
};

const surfaces = new Map();
function surface(name, width, height) {
  if (!surfaces.has(name)) surfaces.set(name, document.createElement('canvas'));
  const canvas = surfaces.get(name);
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, width, height);
  return context;
}

// Átlátszó rétegre rajzol: a meglévő képet nem törli, csak a vizualizációt teszi rá.
export function drawAudioVisual(target, settings, analysis, time, { gain = 1, frameWidth = target.canvas.width, frameHeight = target.canvas.height } = {}) {
  const options = audioVisualOptions(settings);
  if (!options.opacity) return;
  // A mintaképek kis mérete miatt külön munkafelület, hogy a két méret ne váltogassa egymást.
  const bucket = Math.max(frameWidth, frameHeight) <= 320 ? 'tile' : 'frame';
  const context = surface(`${bucket}-shape`, frameWidth, frameHeight);
  const box = { width: frameWidth * options.width / 100, height: frameHeight * options.height / 100 };
  box.x = frameWidth * options.x / 100 - box.width / 2;
  box.y = frameHeight * options.y / 100 - box.height / 2;
  context.save();
  painters[settings.effect]({ context, box, options, colors: palette(options), time,
    levels: (count, fall) => sampleLevels(analysis, time, count, { ...options, gain }, fall) });
  context.restore();
  target.save();
  target.globalAlpha *= options.opacity / 100;
  if (options.glow) {
    const small = (name, source, divide) => {
      const result = surface(name, Math.max(1, Math.round(frameWidth / divide)), Math.max(1, Math.round(frameHeight / divide)));
      result.drawImage(source, 0, 0, result.canvas.width, result.canvas.height);
      return result.canvas;
    };
    const quarter = small(`${bucket}-quarter`, context.canvas, 4);
    const tight = small(`${bucket}-eighth`, quarter, 8);
    const wide = small(`${bucket}-wide`, tight, 20);
    // A három elmosást negyed méretben vonja össze, így csak egyszer kell teljes képre nagyítani.
    const bloom = surface(`${bucket}-bloom`, quarter.width, quarter.height);
    for (const layer of [wide, tight, quarter]) bloom.drawImage(layer, 0, 0, quarter.width, quarter.height);
    const alpha = target.globalAlpha;
    target.globalAlpha = alpha * options.glow / 100;
    target.drawImage(bloom.canvas, 0, 0, frameWidth, frameHeight);
    target.globalAlpha = alpha;
  }
  target.drawImage(context.canvas, 0, 0);
  target.restore();
}

export function paintVisualBackdrop(context) {
  const { width, height } = context.canvas;
  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#0b1024');
  gradient.addColorStop(.55, '#0a0d1a');
  gradient.addColorStop(1, '#170b24');
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  for (const [x, y, color] of [[.2, .25, '#1d3f7a'], [.82, .8, '#4a1c63']]) {
    const light = context.createRadialGradient(width * x, height * y, 0, width * x, height * y, width * .48);
    light.addColorStop(0, `${color}99`);
    light.addColorStop(1, `${color}00`);
    context.fillStyle = light;
    context.fillRect(0, 0, width, height);
  }
}
