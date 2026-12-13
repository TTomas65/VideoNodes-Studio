import { lightGradients } from './light-streaks-settings.js';

export const halftoneEngine = 'halftone-shapes';
export const halftoneRippleLifetime = 3;
export const halftoneMaxRipples = 8;

export const halftoneModes = {
  halftone: 'Halftone átmenet', radial: 'Radiális', rings: 'Gyűrűk', waves: 'Hullámok', interference: 'Interferencia',
  spiral: 'Spirál', noise: 'Áramló zaj', pulse: 'Pulzálás', diamond: 'Gyémánthullám',
};
export const halftoneShapes = {
  triangle: 'Háromszög', circle: 'Kör', square: 'Négyzet', diamond: 'Rombusz',
  hexagon: 'Hatszög', cross: 'Kereszt', ring: 'Gyűrű', star: 'Csillag',
};
export const halftoneGrids = { triangle: 'Háromszögrács', square: 'Négyzetrács', hexagon: 'Hatszögrács' };

const pairs = {
  js: ['JS sárga – fekete', '#f7df1e', '#1e1a23', '#ffffff'],
  mono: ['Fehér – fekete', '#f2f2f2', '#111111', '#888888'],
  neon: ['Neonzöld', '#39ff14', '#071a0b', '#c8ffc0'],
  pink: ['Pink – lila', '#ff4fa3', '#2a0f3d', '#ffd6ec'],
  ocean: ['Kék – narancs', '#ff8a1f', '#0c2a52', '#ffffff'],
  red: ['Piros – fekete', '#ff2b3a', '#120607', '#ffffff'],
  mint: ['Menta – sötétkék', '#7affd4', '#0d1b2e', '#e8fff7'],
};

const presets = {
  original: { name: 'Eredeti (kép)' },
  breathe: { name: 'Lélegző', mode: 'pulse', zoomPulse: 0.12, waveAmp: 0.05 },
  waves: { name: 'Hullámzó tenger', mode: 'waves', waveAmp: 0.15, warp: 0.45, split: false, freq: 5 },
  vortex: { name: 'Örvény', mode: 'spiral', twist: 2.5, split: false, rotByField: 0.4, freq: 5 },
  noise: { name: 'Áramló zaj', mode: 'noise', rotByField: 0.6, freq: 5, waveAmp: 0, split: false },
  interference: { name: 'Interferencia', mode: 'interference', shape: 'circle', grid: 'hexagon', freq: 6, waveAmp: 0, split: false },
  rings: { name: 'Pulzáló gyűrűk', mode: 'rings', rotSpeed: 0.6, freq: 6, split: false },
  diamond: { name: 'Gyémántalagút', mode: 'diamond', shape: 'diamond', grid: 'square', zoomPulse: 0.08, freq: 7, split: false },
  stars: { name: 'Csillagpor', mode: 'radial', shape: 'star', grid: 'hexagon', rotSpeed: 0.8, twist: 1.2, cellSize: 30 },
  rainbow: { name: 'Szivárványdiszkó', mode: 'interference', rainbow: true, freq: 5, split: false },
  drift: { name: 'Sodródó rács', panX: 40, panY: 18, splitSway: 12, waveAmp: 0.12 },
};

const choice = (group, key, label, initial, options) => ({ group, key, label, initial, type: 'choice', options });
const range = (group, key, label, initial, min, max, step, unit = '') => ({ group, key, label, initial, type: 'range', min, max, step, unit });
const toggle = (group, key, label, initial) => ({ group, key, label, initial, type: 'toggle' });
const color = (key, label, initial) => ({ group: 'Színek', key, label, initial, type: 'color' });

export const halftoneControls = [
  choice('Előbeállítás', 'effect', 'Effekt', 'original', Object.fromEntries(Object.entries(presets).map(([key, { name }]) => [key, name]))),
  choice('Mintázat', 'mode', 'Mozgásminta', 'halftone', halftoneModes),
  choice('Mintázat', 'shape', 'Forma', 'triangle', halftoneShapes),
  choice('Mintázat', 'grid', 'Rács', 'triangle', halftoneGrids),
  range('Mintázat', 'cellSize', 'Cellaméret', 26, 8, 90, 1, ' px'),
  range('Mintázat', 'minSize', 'Legkisebb méret', 0.06, 0, 1, 0.01),
  range('Mintázat', 'maxSize', 'Legnagyobb méret', 0.82, 0.1, 1.8, 0.01),
  range('Mintázat', 'contrast', 'Kontraszt', 1, 0.3, 3, 0.05),
  range('Mintázat', 'freq', 'Minta sűrűsége', 4, 1, 15, 0.1),
  toggle('Mintázat', 'invertSize', 'Méret megfordítása', false),
  range('Animáció', 'speed', 'Sebesség', 1, 0, 3, 0.05, '×'),
  range('Animáció', 'waveAmp', 'Hullámzás erőssége', 0.08, 0, 0.6, 0.01),
  range('Animáció', 'waveFreq', 'Hullámhossz', 3, 0, 20, 0.1),
  range('Animáció', 'waveAngle', 'Hullám iránya', 0, 0, 360, 1, '°'),
  range('Animáció', 'waveSpeed', 'Hullám sebessége', 1.5, 0, 6, 0.05),
  range('Animáció', 'zoomPulse', 'Nagyítás pulzálása', 0, 0, 0.5, 0.01),
  range('Animáció', 'panX', 'Rács mozgása X', 0, -120, 120, 1, ' px/s'),
  range('Animáció', 'panY', 'Rács mozgása Y', 0, -120, 120, 1, ' px/s'),
  range('Forgatás', 'rotation', 'Elforgatás', 0, 0, 360, 1, '°'),
  range('Forgatás', 'rotSpeed', 'Forgási sebesség', 0, -3, 3, 0.05),
  range('Forgatás', 'rotByField', 'Forgás méret szerint', 0, 0, 2, 0.01),
  range('Effektek', 'twist', 'Örvény', 0, 0, 6, 0.05),
  range('Effektek', 'warp', 'Rácstorzítás', 0, 0, 1.5, 0.01),
  toggle('Effektek', 'rainbow', 'Szivárványos színezés', false),
  choice('Hullámok és egérhatás', 'pointerMode', 'Egérhatás forrása', 'preview', {
    preview: 'Egér az előnézetben', center: 'Rögzített középpont', orbit: 'Keringő középpont', off: 'Ki',
  }),
  range('Hullámok és egérhatás', 'mouseStrength', 'Egérhatás erőssége', 0.5, -1, 1, 0.01),
  range('Hullámok és egérhatás', 'mouseRadius', 'Egérhatás sugara', 160, 40, 500, 5, ' px'),
  toggle('Hullámok és egérhatás', 'ripples', 'Kattintási hullámok', true),
  toggle('Hullámok és egérhatás', 'autoRipples', 'Automatikus hullámok', false),
  range('Hullámok és egérhatás', 'rippleInterval', 'Hullámok időköze', 1.5, 0.3, 6, 0.1, ' s'),
  toggle('Felosztás', 'split', 'Kettéosztás', true),
  range('Felosztás', 'splitAngle', 'Dőlésszög', 18, -60, 60, 1, '°'),
  range('Felosztás', 'splitPos', 'Pozíció', 0.52, 0, 1, 0.01),
  range('Felosztás', 'splitSway', 'Lengés', 0, 0, 30, 0.5, '°'),
  range('Felosztás', 'falloff', 'Átmenet szélessége', 1.1, 0.2, 2, 0.01),
  range('Felosztás', 'divider', 'Elválasztó vastagsága', 12, 0, 40, 1, ' px'),
  toggle('Színek', 'invert', 'Inverz színek', false),
  choice('Színek', 'colorPair', 'Színpár', 'js', { ...Object.fromEntries(Object.entries(pairs).map(([key, [name]]) => [key, name])), custom: 'Egyéni' }),
  color('colorA', 'Forma / világos szín', pairs.js[1]),
  color('colorB', 'Háttér / sötét szín', pairs.js[2]),
  color('dividerColor', 'Elválasztó színe', pairs.js[3]),
  choice('Színátmenet', 'gradMode', 'Színátmenet iránya', 'off', { off: 'Ki', horizontal: 'Vízszintes', vertical: 'Függőleges', field: 'Formaméret szerint' }),
  choice('Színátmenet', 'gradPreset', 'Színátmenet palettája', 'pair', {
    pair: 'Aktuális színpár', ...Object.fromEntries(Object.entries(lightGradients).map(([key, { name }]) => [key, name])), custom: 'Egyéni',
  }),
  { group: 'Színátmenet', key: 'gradStops', label: 'Egyéni színpontok', type: 'stops', initial: [{ color: pairs.js[1], at: 0 }, { color: pairs.js[2], at: 100 }] },
  range('Színátmenet', 'gradMix', 'Átmenet erőssége', 1, 0, 1, 0.01),
  range('Színátmenet', 'gradSpeed', 'Átmenet mozgása', 0, -0.5, 0.5, 0.01),
  range('Rajzolás', 'quality', 'Belső rajzolási felbontás', 1, 0.25, 1, 0.05, '×'),
];

export function halftoneGradientStops({ gradPreset, gradStops, colorA, colorB }) {
  if (gradPreset === 'custom') return gradStops;
  if (gradPreset === 'pair') return [{ color: colorA, at: 0 }, { color: colorB, at: 100 }];
  return lightGradients[gradPreset].stops.map(([color, position]) => ({ color, at: position * 100 }));
}

export function changeHalftoneSetting(values, defaults, key, value) {
  if (key === 'effect') {
    const { name, ...preset } = presets[value];
    const retained = halftoneControls.filter(({ group }) => ['Színek', 'Színátmenet', 'Rajzolás'].includes(group));
    return { ...defaults, ...Object.fromEntries(retained.map(({ key }) => [key, values[key]])), ...preset, effect: value };
  }
  if (key === 'colorPair' && value !== 'custom') {
    const [, colorA, colorB, dividerColor] = pairs[value];
    return { ...values, colorPair: value, colorA, colorB, dividerColor };
  }
  if (['colorA', 'colorB', 'dividerColor'].includes(key)) return { ...values, [key]: value, colorPair: 'custom' };
  if (key === 'gradPreset' && value === 'custom' && values.gradPreset !== 'custom') {
    return { ...values, gradPreset: value, gradStops: halftoneGradientStops(values) };
  }
  return { ...values, [key]: value };
}

export function randomHalftoneSettings(values) {
  const pick = (items) => items[Math.floor(Math.random() * items.length)];
  const randomStep = (min, max, step = 1) => Number((min + step * Math.floor(Math.random() * (Math.round((max - min) / step) + 1))).toFixed(2));
  return { ...values,
    effect: 'original', mode: pick(Object.keys(halftoneModes)), shape: pick(Object.keys(halftoneShapes)), grid: pick(Object.keys(halftoneGrids)),
    cellSize: randomStep(14, 44), minSize: randomStep(0, 0.2, 0.01), maxSize: randomStep(0.8, 1.3, 0.01), freq: randomStep(2, 9, 0.1),
    waveAmp: randomStep(0, 0.25, 0.01), waveAngle: randomStep(0, 360), zoomPulse: pick([0, 0, randomStep(0, 0.2, 0.01)]),
    rotSpeed: pick([0, 0, randomStep(-1.5, 1.5, 0.05)]), rotByField: pick([0, randomStep(0, 1, 0.01)]),
    twist: pick([0, 0, randomStep(0.5, 3, 0.05)]), warp: pick([0, 0, randomStep(0.1, 0.8, 0.01)]),
    panX: pick([0, 0, randomStep(-60, 60)]), panY: pick([0, 0, randomStep(-60, 60)]), split: Math.random() < 0.4, splitAngle: randomStep(-35, 35),
  };
}
