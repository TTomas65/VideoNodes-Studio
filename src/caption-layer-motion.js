import { seededRandom } from './background-random.js';
import { drawCaptionTurn } from './caption-3d-motion.js';
import { makeCaptionWriteOn } from './caption-write-on.js';

const clamp = (value) => Math.max(0, Math.min(1, value));
const linear = (start, end, amount) => start + (end - start) * amount;
const ease = (value) => value * value * (3 - 2 * value);

function layerCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function captureCaption(layout, draw) {
  const [left, top, width, height] = layout.inkBounds ?? layout.wipe;
  const pad = Math.max(2, layout.fontSize * 0.2);
  const x = Math.floor(left - pad);
  const y = Math.floor(top - pad);
  const w = Math.max(1, Math.ceil(left + width + pad) - x);
  const h = Math.max(1, Math.ceil(top + height + pad) - y);
  const density = Math.min(1, 4096 / Math.max(w, h));
  const canvas = layerCanvas(Math.ceil(w * density), Math.ceil(h * density));
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / w, 0, 0, canvas.height / h, -x * canvas.width / w, -y * canvas.height / h);
  draw(context);
  return { canvas, x, y, w, h };
}

function tintLayer(layer, color) {
  const source = layer.canvas;
  const canvas = layerCanvas(source.width, source.height);
  const context = canvas.getContext('2d');
  context.drawImage(source, 0, 0);
  context.globalCompositeOperation = 'source-in';
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

function drawPop(ctx, progress, options, pivot, draw) {
  const peak = options.peak / 100;
  const excess = options.overshoot / 100;
  const after = clamp((progress - peak) / (1 - peak));
  const scale = progress <= peak ? linear(options.scale / 100, 1 + excess, ease(progress / peak))
    : 1 + excess * (1 - after) ** 2 * Math.cos(after * Math.PI * 2 * options.rebounds);
  ctx.globalAlpha *= ease(clamp(progress / Math.min(0.55, peak)));
  ctx.translate(...pivot);
  ctx.scale(scale, scale);
  ctx.translate(-pivot[0], -pivot[1]);
  draw();
}

function drawGlitch(ctx, layer, channels, progress, options) {
  const { canvas, x, y, w, h } = layer;
  const damage = (1 - progress) ** 1.45;
  const random = seededRandom(Math.floor((1 - progress) * options.rate) * 4099 + 173);
  const distortion = damage * options.intensity * w / 1600;
  const separation = damage * options.rgb * w / 4500;
  const opacity = ctx.globalAlpha * ease(clamp(progress * 3.2));

  for (let band = 0; band < options.bands; band += 1) {
    const top = Math.floor(canvas.height * band / options.bands);
    const height = Math.floor(canvas.height * (band + 1) / options.bands) - top;
    if (!height) continue;
    const shift = (random() * 2 - 1) * distortion;
    const dropout = random() < damage * options.dropout / 100;
    const channelGain = Math.min(0.78, damage * (0.32 + options.rgb / 175));
    const place = (image, moved) => ctx.drawImage(image, 0, top, canvas.width, height,
      x + shift + moved, y + top * h / canvas.height, w, height * h / canvas.height);
    ctx.globalAlpha = opacity * (dropout ? 0.2 : 1);
    place(canvas, 0);
    if (separation >= 0.1) {
      ctx.globalAlpha = opacity * channelGain * (dropout ? 0.85 : 1);
      place(channels[0], -separation);
      place(channels[1], separation);
    }
  }
}

function drawSweep(ctx, layer, surface, progress, options) {
  const { width, height } = surface;
  const stage = surface.getContext('2d');
  const angle = options.direction * Math.PI / 180;
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  const span = (width * Math.abs(x) + height * Math.abs(y)) / 2;
  const beam = Math.max(1, span * options.beam / 100);
  const feather = Math.max(0.55, beam * options.softness / 100);
  const front = linear(-span - beam, span + beam, progress);
  const gradient = (from, to) => stage.createLinearGradient(width / 2 + x * from, height / 2 + y * from,
    width / 2 + x * to, height / 2 + y * to);

  let light;
  if (options.brightness) {
    light = gradient(front - beam, front + beam * 0.14);
    light.addColorStop(0, options.tint + '00');
    light.addColorStop(0.67, options.tint + Math.round(2.55 * options.brightness).toString(16).padStart(2, '0'));
    light.addColorStop(1, options.tint + '00');
    if (options.glow) {
      stage.globalCompositeOperation = 'copy';
      stage.drawImage(layer.canvas, 0, 0);
      stage.globalCompositeOperation = 'source-in';
      stage.fillStyle = light;
      stage.fillRect(0, 0, width, height);
      ctx.save();
      ctx.globalAlpha *= options.glow / 100;
      ctx.shadowColor = options.tint;
      ctx.shadowBlur = Math.min(35, layer.w * 0.055);
      ctx.drawImage(surface, layer.x, layer.y, layer.w, layer.h);
      ctx.restore();
    }
  }
  stage.globalCompositeOperation = 'copy';
  stage.drawImage(layer.canvas, 0, 0);
  if (light) {
    stage.globalCompositeOperation = 'source-atop';
    stage.fillStyle = light;
    stage.fillRect(0, 0, width, height);
  }
  const mask = gradient(front - feather, front + feather);
  mask.addColorStop(0, '#fff');
  mask.addColorStop(1, '#fff0');
  stage.globalCompositeOperation = 'destination-in';
  stage.fillStyle = mask;
  stage.fillRect(0, 0, width, height);
  ctx.drawImage(surface, layer.x, layer.y, layer.w, layer.h);
}

export function makeCaptionLayerMotion(ctx, layout) {
  const bounds = layout.inkBounds ?? layout.wipe;
  const [x, y, w, h] = bounds;
  const pivot = layout.pivot ?? [x + w / 2, y + h / 2];
  // The text layout is stable while each entry or exit effect is running.
  let layer;
  let channels;
  let sweep;
  let writeOn;
  return (effect, progress, options, draw, exiting = false) => {
    if (progress === 0) return;
    if (progress === 1) { draw(); return; }
    if (effect === 'overshootPop') {
      drawPop(ctx, progress, options, pivot, draw);
      return;
    }
    layer ??= captureCaption(layout, draw);
    switch (effect) {
      case 'glitchResolve':
        channels ??= [tintLayer(layer, '#ff3976'), tintLayer(layer, '#22dcff')];
        drawGlitch(ctx, layer, channels, progress, options);
        break;
      case 'rotate3dY':
        drawCaptionTurn(ctx, layer, bounds, progress, options);
        break;
      case 'lightSweepReveal':
        sweep ??= layerCanvas(layer.canvas.width, layer.canvas.height);
        drawSweep(ctx, layer, sweep, progress, options);
        break;
      case 'writeOn':
        writeOn ??= makeCaptionWriteOn(ctx, layer, layout.fontSize);
        writeOn(progress, options, exiting);
        break;
    }
  };
}
