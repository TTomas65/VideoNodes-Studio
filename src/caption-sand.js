const sweepDuration = 0.68;
const clamp = (value) => Math.max(0, Math.min(1, value));

function seededRandom() {
  let state = 0x42e157d9;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function sampleCaption(ctx, layout) {
  const [left, top, width, height] = layout.inkBounds ?? layout.wipe;
  const pad = Math.max(2, layout.fontSize * 0.16);
  const x = left - pad;
  const y = top - pad;
  const scale = Math.min(1, 1280 / (Math.max(width, height) + 2 * pad));
  const mask = document.createElement('canvas');
  mask.width = Math.ceil((width + 2 * pad) * scale);
  mask.height = Math.ceil((height + 2 * pad) * scale);
  const maskContext = mask.getContext('2d', { willReadFrequently: true });
  maskContext.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
  layout.draw(undefined, 0, undefined, 0, maskContext);
  const { data } = maskContext.getImageData(0, 0, mask.width, mask.height);

  const ink = [];
  let minX = mask.width, minY = mask.height, maxX = 0, maxY = 0;
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] < 48) continue;
    ink.push(index);
    const row = Math.floor(index / 4 / mask.width);
    const column = index / 4 % mask.width;
    minX = Math.min(minX, column);
    minY = Math.min(minY, row);
    maxX = Math.max(maxX, column);
    maxY = Math.max(maxY, row);
  }
  if (!ink.length) return null;

  const random = seededRandom();
  const colors = new Map();
  const size = Math.max(0.56, Math.min(ctx.canvas.height, ctx.canvas.width) * 0.0019);
  const budget = Math.min(16000, 1500 + 12 * Math.min(ctx.canvas.height, ctx.canvas.width));
  const count = Math.min(budget, Math.round(1.6 * ink.length / (size * scale) ** 2));
  for (let rank = 0; rank < count; rank += 1) {
    const index = ink[Math.floor(random() * ink.length)];
    const [r, g, b] = [data[index], data[index + 1], data[index + 2]];
    const key = (r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3);
    if (!colors.has(key)) {
      const highlight = [r, g, b].map((channel) => Math.round(channel + (255 - channel) * 0.24)).join(', ');
      colors.set(key, { rgb: `${r}, ${g}, ${b}`, highlight, grains: [] });
    }
    colors.get(key).grains.push({
      rank,
      x: x + (index / 4 % mask.width + random()) / scale,
      y: y + (Math.floor(index / 4 / mask.width) + random()) / scale,
      size: size * (0.52 + random() * 1.15),
      alpha: (0.42 + random() * 0.58) * data[index + 3] / 255,
      wind: 0.55 + random() * 2.9,
      lift: -0.24 + random() * 2.02,
      life: 0.33 + random() * 0.50,
      curl: random() * 2 * Math.PI,
    });
  }
  const corners = [minX - 2, maxX + 3].flatMap((column) => [minY - 2, maxY + 3].map((row) =>
    [x + column / scale, y + row / scale]));
  return { colors, count, corners };
}

function configureSweep({ colors, corners }, direction, fontSize) {
  const angle = direction * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const across = (x, y) => x * cos + y * sin;
  const along = (x, y) => -x * sin + y * cos;
  const distances = corners.map(([x, y]) => across(x, y));
  const edges = corners.map(([x, y]) => along(x, y));
  const roughness = fontSize * 0.12;
  const rough = (v) => roughness * (0.60 * Math.sin(v / (fontSize * 0.14)) + 0.40 * Math.sin(v / (fontSize * 0.044) + 1.3));
  const start = Math.min(...distances) - roughness;
  const end = Math.max(...distances) + roughness;
  const span = end - start;
  for (const { grains } of colors.values()) {
    for (const grain of grains) grain.release = sweepDuration * (across(grain.x, grain.y) - rough(along(grain.x, grain.y)) - start) / span;
  }
  return { cos, sin, rough, start, end, span, top: Math.min(...edges), bottom: Math.max(...edges) };
}

function paintSolid(ctx, sweep, progress, draw) {
  const { cos, sin, start, end, span, rough, top, bottom } = sweep;
  const front = start + span * progress / sweepDuration;
  const point = (u, v) => ctx.lineTo(u * cos - v * sin, u * sin + v * cos);
  const steps = Math.max(2, Math.min(250, Math.ceil((bottom - top) / 2)));
  ctx.save();
  ctx.beginPath();
  for (let step = 0; step <= steps; step += 1) {
    const v = top + (bottom - top) * step / steps;
    point(front + rough(v), v);
  }
  point(end + 1, bottom);
  point(end + 1, top);
  ctx.closePath();
  ctx.clip();
  draw();
  ctx.restore();
}

function haloSprite({ rgb, highlight }) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(12, 12, 0, 12, 12, 12);
  glow.addColorStop(0, `rgba(${highlight}, 0.9)`);
  glow.addColorStop(0.29, `rgba(${rgb}, 0.46)`);
  glow.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 24, 24);
  return canvas;
}

export function makeCaptionSand(ctx, layout) {
  let sample;
  let direction;
  let sweep;
  return (progress, options, draw) => {
    if (progress < 1e-6) { draw(); return; }
    if (progress >= 1) return;
    if (sample === undefined) sample = sampleCaption(ctx, layout);
    if (!sample) {
      ctx.save();
      ctx.globalAlpha *= 1 - progress;
      draw();
      ctx.restore();
      return;
    }
    if (direction !== options.detail) {
      direction = options.detail;
      sweep = configureSweep(sample, direction, layout.fontSize);
    }
    if (progress < sweepDuration) paintSolid(ctx, sweep, progress, draw);

    const { cos, sin } = sweep;
    const spread = options.intensity * layout.fontSize / 100;
    const glow = options.glow / 100;
    const grainCount = sample.count * options.density / 160;
    const fade = clamp((progress - 0.72) / 0.28);
    const opacity = ctx.globalAlpha * (1 - fade * fade * (3 - 2 * fade));
    ctx.save();
    for (const color of sample.colors.values()) {
      ctx.fillStyle = `rgb(${color.rgb})`;
      for (const grain of color.grains) {
        const age = (progress - grain.release) / grain.life;
        if (age < 0 || age >= 1 || grain.rank >= grainCount) continue;
        const wind = spread * grain.wind * age * (0.52 + age * 0.48);
        const curl = 0.16 * (Math.sin(grain.curl + age * 6) - Math.sin(grain.curl));
        const lift = spread * age * (grain.lift + curl);
        const x = grain.x - wind * cos + lift * sin;
        const y = grain.y - wind * sin - lift * cos;
        const size = grain.size * (1 - age * 0.32);
        const life = 1 - age;
        const alpha = opacity * grain.alpha * life ** 0.86;
        if (grain.rank % 7 === 0) {
          color.halo ??= haloSprite(color);
          const radius = layout.fontSize * (0.095 + age * 0.22);
          ctx.globalAlpha = opacity * grain.alpha * (0.19 * life + glow * 0.81 * life ** 2);
          ctx.drawImage(color.halo, x - radius, y - radius, radius * 2, radius * 2);
        }
        ctx.globalAlpha = alpha;
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
    }
    ctx.restore();
  };
}
