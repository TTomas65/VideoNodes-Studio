import { prepareImageGrid } from './background-image-grid.js';
import { seededRandom, shuffle } from './background-random.js';

const tau = 2 * Math.PI;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const range = (key, label, initial, min = 0, max = 100, step = 1, unit = '%') => ({ key, label, initial, min, max, step, unit });
const choose = (key, label, initial, choices) => ({ key, label, initial, choices });
const color = (label, initial) => ({ key: 'color', label, initial, color: true });
const angleField = (initial) => range('angle', 'Irány', initial, 0, 359, 1, '°');
const period = range('period', 'Ciklus hossza', 6, 3, 30, .1);
const intensity = (initial) => range('intensity', 'Intenzitás', initial);
const span = (initial) => range('span', 'Sáv szélessége', initial, 6, 65);

export const imageEffects = {
  none: { label: 'Nincs effekt', fields: [] },
  zoom: { label: 'Lélegző nagyítás', fields: [period, range('depth', 'Nagyítás mértéke', 18, 0, 65)] },
  wave: { label: 'Hullámzó kép', fields: [
    period, intensity(32), choose('direction', 'Irány', 'horizontal', { horizontal: 'Vízszintes', vertical: 'Függőleges' }),
    range('waves', 'Hullámok', 3, 1, 8, 1, ''),
  ] },
  light: { label: 'Fény- és színhullám', fields: [
    choose('style', 'Fényhatás', 'light', { light: 'Fényfutás', contrast: 'Kontraszthullám', color: 'Színhullám' }),
    period, intensity(55), span(46), angleField(32), { ...color('Fény színe', '#79bcff'), style: 'color' },
  ] },
  mono: { label: 'Fekete-fehér játék', fields: [
    choose('style', 'Fekete-fehér minta', 'tiles', { full: 'Teljes kép', stripes: 'Vándorló sávok', tiles: '3 × 3 mozaik' }),
    period, intensity(100), { ...span(24), style: 'stripes' }, { ...angleField(20), style: 'stripes' },
  ] },
  grid: { label: 'Vonalrács', fields: [
    choose('style', 'Rácsminta', 'diamond', { square: 'Négyzetrács', diamond: 'Ferde rács', lines: 'Párhuzamos vonalak' }),
    choose('motion', 'Kirajzolás', 'draw', { still: 'Statikus', draw: 'Vonalanként', sweep: 'Söprés', drift: 'Sodródás' }),
    period, color('Vonalak színe', '#b5d5ff'), intensity(65),
    range('spacing', 'Vonalköz', 18, 5, 36), range('thickness', 'Vonalvastagság', 1.2, .5, 3, .1, ' px'),
    { key: 'blackout', label: 'Mezők elsötétítése', initial: false, toggle: true },
    { ...choose('order', 'Mezők sorrendje', 'ordered', { ordered: 'Sorrendben', random: 'Véletlenszerűen' }), requiresBlackout: true },
    { ...range('restoreAfter', 'Visszaállítás ennyi mező után', 1, 1, 1024, 1, ''), requiresBlackout: true },
    { ...range('cellSeconds', 'Egy mező átmeneti ideje', .4, .2, 3, .05), requiresBlackout: true },
  ] },
  focus: { label: 'Mintás életlenítés', fields: [
    choose('style', 'Életlenítési minta', 'spots', { spots: 'Fókuszfoltok', stripes: 'Vándorló sávok', tiles: 'Sakktábla' }),
    period, intensity(82), range('blur', 'Elmosódás', 24, 2, 45, 1, ' px'),
    { ...span(32), style: 'stripes' }, { ...angleField(25), style: 'stripes' },
  ] },
  glints: { label: 'Felcsillanások', fields: [
    period, intensity(70), color('Csillanás színe', '#dcefff'), range('size', 'Csillanás mérete', 40),
    range('count', 'Csillanások száma', 6, 2, 12, 1, ''),
  ] },
};

export const defaultImageEffect = { effect: 'none', tuning: {} };

export function imageEffectOptions(value, effect = value?.effect ?? 'none') {
  return Object.fromEntries(imageEffects[effect].fields.map(({ key, initial }) => [key, value?.tuning?.[effect]?.[key] ?? initial]));
}

export function readImageEffect(value) {
  if (!value || !Object.hasOwn(imageEffects, value.effect)) return undefined;
  const tuning = {};
  for (const [effect, { fields }] of Object.entries(imageEffects)) {
    const saved = value.tuning?.[effect];
    if (!saved) continue;
    const options = {};
    for (const { key, choices, color, toggle, min, max, step } of fields) {
      const option = saved[key];
      if ((choices && Object.hasOwn(choices, option)) || (color && typeof option === 'string' && /^#[a-f\d]{6}$/i.test(option)) ||
          (toggle && typeof option === 'boolean')) {
        options[key] = option;
      } else if (!choices && !color && !toggle && Number.isFinite(option)) {
        options[key] = clamp(step === 1 ? Math.round(option) : option, min, max);
      }
    }
    if (Object.keys(options).length) tuning[effect] = options;
  }
  return { effect: value.effect, tuning };
}

export function imageEffectMoves(value) {
  const effect = value?.effect;
  if (effect === 'grid') {
    const { motion, blackout } = imageEffectOptions(value);
    return motion !== 'still' || blackout;
  }
  return Boolean(effect && effect !== 'none');
}

function surface(width, height, options) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', options);
}

const imageTransparency = new WeakMap();

export function hasImageTransparency(image) {
  if (imageTransparency.has(image)) return imageTransparency.get(image);
  const { naturalWidth: width, naturalHeight: height } = image;
  const block = Math.min(height, 128);
  const ctx = surface(width, block, { willReadFrequently: true });
  let transparent = false;
  for (let top = 0; top < height && !transparent; top += block) {
    const rows = Math.min(block, height - top);
    ctx.clearRect(0, 0, width, rows);
    ctx.drawImage(image, 0, top, width, rows, 0, 0, width, rows);
    const { data } = ctx.getImageData(0, 0, width, rows);
    for (let alpha = 3; alpha < data.length; alpha += 4) {
      if (data[alpha] < 255) { transparent = true; break; }
    }
  }
  imageTransparency.set(image, transparent);
  return transparent;
}

function paintPhoto(ctx, width, height, background, image, useMatte, extraZoom = 1) {
  const { matte, fit, zoom, x, y, opacity } = background;
  if (useMatte) {
    ctx.fillStyle = matte;
    ctx.fillRect(0, 0, width, height);
  }
  const ratios = [width / image.naturalWidth, height / image.naturalHeight];
  const scale = fit === 'contain' ? Math.min(...ratios) : Math.max(...ratios);
  const w = (fit === 'stretch' ? width : image.naturalWidth * scale) * zoom / 100 * extraZoom;
  const h = (fit === 'stretch' ? height : image.naturalHeight * scale) * zoom / 100 * extraZoom;
  ctx.save();
  ctx.globalAlpha = opacity / 100;
  ctx.drawImage(image, (width - w) * x / 100, (height - h) * y / 100, w, h);
  ctx.restore();
}

const pulse = (progress) => (1 - Math.cos(progress * tau)) / 2;

function layer(base, monochrome, blur) {
  const { width, height } = base;
  const ctx = surface(width, height);
  if (monochrome) {
    ctx.drawImage(base, 0, 0);
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = '#777';
    ctx.fillRect(0, 0, width, height);
  } else {
    const radius = Math.max(.5, blur * height / 1080);
    if ('filter' in ctx) ctx.filter = `blur(${radius}px)`;
    if (ctx.filter && ctx.filter !== 'none') {
      const pad = Math.ceil(radius * 3);
      // Extend the border by clamping to the image edges, so the blur has no transparent fringe.
      const extended = surface(width + pad * 2, height + pad * 2);
      extended.drawImage(base, 0, 0, width, height, pad, pad, width, height);
      for (const [sx, sy, sw, sh, dx, dy, dw, dh] of [
        [0, 0, width, 1, pad, 0, width, pad],
        [0, height - 1, width, 1, pad, pad + height, width, pad],
        [0, 0, 1, height, 0, pad, pad, height],
        [width - 1, 0, 1, height, pad + width, pad, pad, height],
        [0, 0, 1, 1, 0, 0, pad, pad],
        [width - 1, 0, 1, 1, pad + width, 0, pad, pad],
        [0, height - 1, 1, 1, 0, pad + height, pad, pad],
        [width - 1, height - 1, 1, 1, pad + width, pad + height, pad, pad],
      ]) extended.drawImage(base, sx, sy, sw, sh, dx, dy, dw, dh);
      ctx.drawImage(extended.canvas, -pad, -pad);
    } else {
      const reduced = surface(Math.max(1, Math.round(width / radius)), Math.max(1, Math.round(height / radius)));
      reduced.imageSmoothingQuality = 'high';
      reduced.drawImage(base, 0, 0, reduced.canvas.width, reduced.canvas.height);
      ctx.drawImage(reduced.canvas, 0, 0, width, height);
    }
  }
  return ctx.canvas;
}

function wave(ctx, base, progress, options) {
  const { width, height } = base;
  const horizontal = options.direction === 'horizontal';
  const length = horizontal ? height : width;
  const pad = (horizontal ? width : height) * options.intensity / 100 * .075;
  const strip = Math.max(1, Math.ceil(length / 80));
  for (let at = 0; at < length; at += strip) {
    const size = Math.min(strip, length - at);
    const shift = pad * Math.sin((at / length * options.waves - progress) * tau);
    if (horizontal) ctx.drawImage(base, 0, at, width, size, shift - pad, at, width + pad * 2, size);
    else ctx.drawImage(base, at, 0, size, height, at, shift - pad, size, height + pad * 2);
  }
}

function sweep(width, height, progress, degrees, amount) {
  const angle = degrees * Math.PI / 180;
  const reach = (width * Math.abs(Math.cos(angle)) + height * Math.abs(Math.sin(angle))) / 2;
  const span = reach * amount / 100;
  return { angle, span, center: (2 * progress - 1) * (reach + span), height: Math.hypot(width, height) };
}

function light(ctx, width, height, progress, options) {
  const { angle, span, center, height: reach } = sweep(width, height, progress, options.angle, options.span);
  ctx.translate(width / 2, height / 2);
  ctx.rotate(angle);
  const band = ctx.createLinearGradient(center - span, 0, center + span, 0);
  const tint = options.style === 'color' ? options.color : '#ffffff';
  band.addColorStop(0, options.style === 'contrast' ? '#00000000' : tint + '00');
  if (options.style === 'contrast') band.addColorStop(.24, '#000000d0');
  band.addColorStop(options.style === 'contrast' ? .65 : .5, tint);
  band.addColorStop(1, tint + '00');
  ctx.globalCompositeOperation = options.style === 'contrast' ? 'overlay' : options.style === 'color' ? 'soft-light' : 'screen';
  ctx.globalAlpha = options.intensity / 100;
  ctx.fillStyle = band;
  ctx.fillRect(center - span, -reach, span * 2, reach * 2);
}

function drawMasked(ctx, prepared, alpha, path) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  path(ctx);
  ctx.clip();
  ctx.drawImage(prepared, 0, 0);
  ctx.restore();
}

function patternedLayer(ctx, prepared, progress, options, mono) {
  const { width, height } = prepared;
  const amount = options.intensity / 100;
  if (options.style === 'full') {
    ctx.globalAlpha = amount * pulse(progress);
    ctx.drawImage(prepared, 0, 0);
    return;
  }
  if (options.style === 'stripes') {
    const { angle, span, center, height: reach } = sweep(width, height, progress, options.angle, options.span);
    drawMasked(ctx, prepared, amount, (path) => {
      path.save();
      path.translate(width / 2, height / 2);
      path.rotate(angle);
      if (mono) {
        for (let index = -1; index <= 1; index += 1) path.rect(center + (index * .77 - .2) * span, -reach, span * .4, reach * 2);
      } else path.rect(center - span, -reach, span * 2, reach * 2);
      path.restore();
    });
    return;
  }
  if (options.style === 'spots') {
    const radius = Math.min(width, height) * .18;
    drawMasked(ctx, prepared, amount * Math.sin(progress * Math.PI), (path) => {
      for (let index = 0; index < 4; index += 1) {
        const phase = (progress + index / 4) * tau;
        const x = width * (.5 + .34 * Math.cos(phase));
        const y = height * (.5 + .26 * Math.sin(phase));
        path.moveTo(x + radius, y);
        path.arc(x, y, radius, 0, tau);
      }
    });
    return;
  }
  const cellWidth = width / 3;
  const cellHeight = height / 3;
  for (let index = 0; index < 9; index += 1) {
    const offset = mono ? (index * 5 % 9) / 9 : index % 2 / 2;
    const phase = (progress + 1 - offset) % 1;
    const opacity = mono ? Math.sin(Math.PI * clamp(phase * 3.1, 0, 1)) ** 2 : pulse(phase);
    drawMasked(ctx, prepared, amount * opacity, (path) => path.rect(index % 3 * cellWidth, Math.floor(index / 3) * cellHeight, cellWidth, cellHeight));
  }
  if (mono) {
    ctx.lineWidth = Math.max(.55, height / 1080);
    ctx.strokeStyle = '#000';
    ctx.beginPath();
    for (const index of [1, 2]) {
      ctx.moveTo(index * cellWidth, 0); ctx.lineTo(index * cellWidth, height);
      ctx.moveTo(0, index * cellHeight); ctx.lineTo(width, index * cellHeight);
    }
    ctx.stroke();
  }
}

function glintLayout(count, cycle) {
  const random = seededRandom(Math.imul(cycle + 1, 0x9e3779b9) + count * 103);
  const rows = Math.max(2, cycle % 2 ? Math.floor(Math.sqrt(count)) : Math.ceil(Math.sqrt(count)));
  const points = [];
  for (let row = 0; row < rows; row += 1) {
    const columns = Math.floor((row + 1) * count / rows) - Math.floor(row * count / rows);
    for (let column = 0; column < columns; column += 1) {
      const horizontal = count === 2 ? ((row + cycle) % 2 + .13 + .74 * random()) / 2
        : (column + .13 + .74 * random()) / columns;
      const vertical = (row + .13 + .74 * random()) / rows;
      points.push([.025 + .95 * horizontal, .025 + .95 * vertical]);
    }
  }
  return shuffle(points, random);
}

function prepareGlints(ctx, width, height, options) {
  const radius = Math.min(width, height) * (.018 + .085 * options.size / 100);
  const layouts = new Map();
  const rays = [[.045, -.045], [.63, 0], [.045, .045], [0, .55], [-.045, .045], [-.63, 0], [-.045, -.045]];
  return (time) => {
    const clock = time / options.period;
    const cycle = Math.floor(clock);
    for (const key of layouts.keys()) if (key < cycle || key > cycle + 1) layouts.delete(key);
    ctx.globalCompositeOperation = 'screen';
    for (let index = 0; index < options.count; index += 1) {
      const position = clock + index / options.count;
      const appearance = Math.floor(position);
      const phase = position - appearance;
      const glow = Math.sin(Math.PI * clamp(phase * 2.5, 0, 1)) ** 4 * options.intensity / 100;
      if (glow <= .001) continue;
      // Each point changes location only once its light has faded, including across cycle boundaries.
      if (!layouts.has(appearance)) layouts.set(appearance, glintLayout(options.count, appearance));
      const [px, py] = layouts.get(appearance)[index];
      const x = width * px;
      const y = height * py;
      const paint = ctx.createRadialGradient(x, y, 0, x, y, radius);
      paint.addColorStop(0, options.color);
      paint.addColorStop(1, options.color + '00');
      ctx.globalAlpha = glow * .8;
      ctx.fillStyle = paint;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      ctx.globalAlpha = glow;
      ctx.fillStyle = options.color;
      ctx.beginPath();
      ctx.moveTo(x, y - radius * .55);
      for (const [dx, dy] of rays) ctx.lineTo(x + radius * dx, y + radius * dy);
      ctx.closePath();
      ctx.fill();
    }
  };
}

export function prepareImageBackground(ctx, width, height, background, image, paintExtension) {
  if (!image) return () => {};
  const imageEffect = paintExtension ? undefined : background.imageEffect;
  const effect = imageEffect?.effect ?? 'none';
  const options = imageEffectOptions(imageEffect);
  const preserveAlpha = Boolean(background.underlay) || hasImageTransparency(image);
  if (effect === 'zoom') return (time) => paintPhoto(ctx, width, height, background, image, !preserveAlpha,
    1 + pulse(time / options.period) * options.depth / 100);

  const base = surface(width, height);
  paintPhoto(base, width, height, background, image, !preserveAlpha);
  if (effect === 'none' && !paintExtension) return () => ctx.drawImage(base.canvas, 0, 0);
  if (effect === 'wave') return (time) => wave(ctx, base.canvas, time / options.period % 1, options);
  if (!preserveAlpha && effect === 'grid' && options.motion === 'still' && !options.blackout) {
    prepareImageGrid(base, width, height, options)(0);
    return () => ctx.drawImage(base.canvas, 0, 0);
  }

  const target = preserveAlpha ? surface(width, height) : ctx;
  let colors = base.canvas;
  if (preserveAlpha) {
    // Work on opaque colors and apply the original alpha once, including soft edges and image opacity.
    const colorLayer = surface(width, height);
    const pixels = base.getImageData(0, 0, width, height);
    for (let alpha = 3; alpha < pixels.data.length; alpha += 4) pixels.data[alpha] = 255;
    colorLayer.putImageData(pixels, 0, 0);
    colors = colorLayer.canvas;
  }
  const prepared = effect === 'mono' || effect === 'focus' ? layer(effect === 'mono' ? colors : base.canvas, effect === 'mono', options.blur) : null;
  const drawGrid = effect === 'grid' ? prepareImageGrid(target, width, height, options, options.blackout && layer(colors, true)) : null;
  const drawGlints = effect === 'glints' ? prepareGlints(target, width, height, options) : null;
  const overlay = paintExtension ? (_, time) => paintExtension(target, time) : {
    light: (progress) => light(target, width, height, progress, options),
    mono: (progress) => patternedLayer(target, prepared, progress, options, true),
    grid: (_, time) => drawGrid(time),
    focus: (progress) => patternedLayer(target, prepared, progress, options, false),
    glints: (_, time) => drawGlints(time),
  }[effect];
  return (time) => {
    target.drawImage(colors, 0, 0);
    target.save();
    overlay(time / (options.period ?? 1) % 1, time);
    target.restore();
    if (preserveAlpha) {
      target.globalCompositeOperation = 'destination-in';
      target.drawImage(base.canvas, 0, 0);
      target.globalCompositeOperation = 'source-over';
      ctx.drawImage(target.canvas, 0, 0);
    }
  };
}
