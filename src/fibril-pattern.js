import { createFibril, palettes, presets } from '../vendor/fibril-motion/fibril.js';

const backgrounds = [
  ['undertow', 'Visszaáramlás', 5.62],
  ['tide', 'Árapály', 1.48],
  ['surge', 'Kereszthullám', 1.3],
  ['breaker', 'Hullámtörés', 2.4],
  ['spring', 'Feltörő hullám', .465],
  ['gyre', 'Örvénylő áramlat', 2.2],
  ['rain', 'Esőcseppek', 1.5],
  ['corona', 'Fénykorona', .205],
  ['spiral', 'Fényspirál', 2],
  ['satin', 'Szaténredők', 1.8],
  ['orbit', 'Fénygyűrűk', 1.4],
  ['signal', 'Jelhullám', 1.7],
  ['knot', 'Fénycsomó', 1.2],
  ['medusa', 'Medúza', 1.2],
  ['twist', 'Kettős hélix', 1.3],
  ['shell', 'Redőzött kagyló', 1.4],
  ['crown', 'Redőzött korona', 1.1],
  ['aurora', 'Sarki fény', 1.4],
];

const slider = (key, label, min, max, step = .01, unit = '') => ({ key, label, min, max, step, unit });
const motion = [
  { key: 'animated', label: 'Lejátszási mód', initial: true, type: 'motion' },
  slider('speed', 'Sebesség', 0, 4, .01, '×'),
  slider('phase', 'Kezdőfázis', 0, 12, .005, ' s'),
];
const threads = [
  slider('amplitude', 'Hullámmagasság', 0, 2.5),
  slider('scale', 'Hullámok léptéke', .25, 4, .01, '×'),
  slider('density', 'Szálak sűrűsége', .4, 2, .005, '×'),
  slider('tension', 'Szálak íveltsége', 0, 1),
  slider('sweep', 'Szálvégek elnyúlása', -2, 2),
  slider('fray', 'Szálak szétválása', 0, 2, .001),
  slider('turbulence', 'Turbulencia', 0, 2, .001),
  slider('coupling', 'Háló együttmozgása', 0, 1),
  slider('value', 'Forma intenzitása', 0, 1),
];
const light = [
  slider('web', 'Szálháló erőssége', 0, 3),
  slider('crest', 'Hullámél erőssége', 0, 3),
  slider('silk', 'Szálak fénye', 0, 4),
  slider('glint', 'Szálvégek csillogása', 0, 4),
  slider('beading', 'Fénycseppek erőssége', 0, 1),
  slider('backlight', 'Hátulról érkező fény', 0, 1),
  slider('bloom', 'Fényudvar', 0, 3),
  slider('aperture', 'Mélységélesség', 0, 3),
  slider('focus', 'Fókuszeltolás', -3, 3),
];
const view = [
  slider('elevation', 'Kamera emelkedési szöge', 5, 90, 1, '°'),
  slider('orbit', 'Kamera körbeforgatása', -180, 180, 1, '°'),
  slider('roll', 'Kamera dőlése', -180, 180, 1, '°'),
  slider('zoom', 'Nagyítás', .5, 4, .005, '×'),
  slider('target', 'Kamera célmagassága', -1, 2, .001),
  slider('drift', 'Kameramozgás mértéke', 0, 2),
];

const defaultsFor = ([id, , phase]) => {
  const { palette, ...material } = presets[id];
  return { ...material, phase, colors: ['#070b13', ...(palettes[palette] ?? palette)] };
};
const primary = backgrounds[0];
const defaults = defaultsFor(primary);
const materialFields = [...threads, ...light, ...view].map(({ key }) => key);
const settings = ['style', ...materialFields];
let webgl;
let canvas2d;
let gpuUnavailable = false;

function createSurface(renderer, width, height, material) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const effect = createFibril(canvas, {
    ...material, renderer, autoplay: false, resize: false, reducedMotion: 'ignore',
  });
  return { canvas, effect, gl: renderer === 'webgl2' ? canvas.getContext('webgl2') : null };
}

function sameMaterial(a, b) {
  return a && settings.every((key) => a[key] === b[key]) && a.colors.every((color, i) => color === b.colors[i]);
}

function paintSurface(surface, renderer, maxPixels, width, height, pattern, time) {
  const scale = Math.min(1, 4096 / Math.max(width, height), Math.sqrt(maxPixels / (width * height)));
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  if (!sameMaterial(surface?.pattern, pattern)) {
    const material = { preset: pattern.style ?? primary[0], background: pattern.colors[0], palette: pattern.colors.slice(1, 4) };
    for (const key of materialFields) material[key] = pattern[key];
    if (surface) surface.effect.set(material);
    else surface = createSurface(renderer, w, h, material);
    surface.pattern = pattern;
  }
  if (surface.canvas.width !== w || surface.canvas.height !== h) surface.effect.resize(w, h);
  surface.effect.seek(time);
  return surface;
}

function paint(ctx, width, height, pattern, time) {
  if (width <= 0 || height <= 0) return;
  const phase = pattern.phase + (pattern.animated && Number.isFinite(time) ? Math.max(0, time) * pattern.speed : 0);
  // A shared surface lets timelines combine multiple Fibril backgrounds
  // without allocating a browser context or a playback loop for each clip.
  if (!gpuUnavailable && !webgl?.gl.isContextLost()) {
    try {
      webgl = paintSurface(webgl, 'webgl2', 2800000, width, height, pattern, phase);
      ctx.drawImage(webgl.canvas, 0, 0, width, height);
      return;
    } catch {
      webgl?.effect.destroy();
      webgl = undefined;
      gpuUnavailable = true;
    }
  }
  canvas2d = paintSurface(canvas2d, 'canvas2d', 920000, width, height, pattern, phase);
  ctx.drawImage(canvas2d.canvas, 0, 0, width, height);
}

export const fibrilPattern = {
  id: 'fibril-motion',
  label: 'Fibril Motion',
  originalLabel: primary[1],
  defaults,
  styles: backgrounds.slice(1).map((style) => ({ id: style[0], label: style[1], defaults: defaultsFor(style) })),
  colorLabels: ['Alapszín', 'Szálháló színe', 'Szálak színe', 'Hullámél színe'],
  colorStrength: false,
  groups: [
    { label: 'Mozgás', fields: motion },
    { label: 'Szálak és hullámok', fields: threads },
    { label: 'Fények', fields: light },
    { label: 'Kamera', fields: view },
  ],
  paint,
};
