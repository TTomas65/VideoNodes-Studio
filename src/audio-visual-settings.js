export const audioVisualInput = 'visual-audio';

const slider = (key, label, min, max, initial, unit = '%') => ({ key, label, min, max, initial, unit });
const choice = (key, label, choices, initial = Object.keys(choices)[0]) => ({ key, label, choices, initial });
const color = (key, label, initial) => ({ key, label, initial, color: true });

const colorFields = (mode, first, second, third) => [
  choice('colorMode', 'Színezés', { single: 'Egyszínű', multi: 'Többszínű', gradient: 'Színátmenet' }, mode),
  color('color1', '1. szín', first), color('color2', '2. szín', second), color('color3', '3. szín', third),
];

const layoutFields = ({ width = 90, height = 60, y = 50, glow = 40 } = {}) => [
  slider('sensitivity', 'Érzékenység', 20, 300, 100), slider('smoothing', 'Mozgás simítása', 0, 100, 50),
  slider('width', 'Megjelenítés szélessége', 10, 100, width), slider('height', 'Megjelenítés magassága', 10, 100, height),
  slider('x', 'Középpont vízszintesen', 0, 100, 50), slider('y', 'Középpont függőlegesen', 0, 100, y),
  slider('glow', 'Ragyogás', 0, 100, glow), slider('opacity', 'Átlátszatlanság', 0, 100, 100),
];

const onOff = (key, label, initial = 'on') => choice(key, label, { on: 'Bekapcsolva', off: 'Kikapcsolva' }, initial);

export const audioVisuals = {
  bars: { label: 'Oszlopos equalizer', fields: [
    choice('style', 'Oszlopok formája', { solid: 'Tömör oszlopok', led: 'LED-szegmensek', dots: 'Pontoszlopok', squares: 'Négyzetrács' }, 'led'),
    choice('anchor', 'Elrendezés', { bottom: 'Alapvonalról felfelé', center: 'Középre tükrözve' }),
    slider('count', 'Sávok száma', 8, 128, 40, ''), slider('gap', 'Sávköz', 0, 80, 28),
    onOff('peaks', 'Csúcsjelzők'), slider('reflection', 'Tükröződés', 0, 100, 35),
  ], colors: colorFields('gradient', '#27d9ff', '#a35bff', '#ff4fa3'), layout: layoutFields({ y: 55 }) },
  needles: { label: 'Tűs hullámforma', fields: [
    choice('style', 'Vonalak formája', { needles: 'Vékony tűk', spindles: 'Lágy orsók', dots: 'Pontozott vonalak' }),
    choice('order', 'Frekvenciák elrendezése', { center: 'Középről tükrözve', linear: 'Balról jobbra' }),
    slider('count', 'Vonalak száma', 24, 240, 120, ''), slider('thickness', 'Vonalvastagság', 10, 100, 38),
    slider('jitter', 'Tüskésség', 0, 100, 55), onOff('axis', 'Fénylő középvonal'),
  ], colors: colorFields('gradient', '#ffb13b', '#ff36c8', '#2fd6ff'), layout: layoutFields({ glow: 60 }) },
  ribbons: { label: 'Szalaghullámok', fields: [
    choice('style', 'Szalagok formája', { threads: 'Hálós szálak', filled: 'Áttetsző felületek', lines: 'Tiszta vonalak' }),
    slider('layers', 'Szalagok száma', 1, 8, 4, ''), slider('waves', 'Hullámok sűrűsége', 1, 12, 4, ''),
    slider('speed', 'Mozgás sebessége', -200, 200, 60), slider('thickness', 'Vonalvastagság', 5, 100, 30),
  ], colors: colorFields('multi', '#ff6a1f', '#1f8bff', '#ff3d6e'), layout: layoutFields({ width: 100, glow: 35 }) },
  particles: { label: 'Részecskehullám', fields: [
    choice('style', 'Részecskék formája', { surface: 'Térbeli felület', ribbon: 'Csavart szalag' }),
    slider('columns', 'Vízszintes sűrűség', 30, 180, 110, ''), slider('rows', 'Sorok száma', 6, 40, 22, ''),
    slider('dot', 'Pontméret', 10, 100, 35), slider('speed', 'Mozgás sebessége', -200, 200, 55),
  ], colors: colorFields('gradient', '#ff9b2f', '#ff1fbd', '#3b55ff'), layout: layoutFields({ width: 100, height: 70, y: 56 }) },
  neon: { label: 'Neonvonalak', fields: [
    choice('style', 'Görbék formája', { smooth: 'Lágy hullám', sharp: 'Éles törések' }),
    slider('lines', 'Vonalak száma', 1, 6, 3, ''), slider('points', 'Csomópontok száma', 4, 32, 11, ''),
    slider('thickness', 'Vonalvastagság', 5, 100, 35), slider('speed', 'Mozgás sebessége', -200, 200, 40),
    slider('reflection', 'Tükröződés', 0, 100, 30),
  ], colors: colorFields('multi', '#8a2bff', '#ff1f6b', '#ff5ad1'), layout: layoutFields({ width: 100, height: 55, glow: 75 }) },
  radial: { label: 'Kör equalizer', fields: [
    choice('style', 'Kör formája', { lines: 'Sugárvonalak', dots: 'Pontkoszorú', ring: 'Hullámzó gyűrűk' }),
    choice('direction', 'Kilengés iránya', { out: 'Kifelé', in: 'Befelé', both: 'Mindkét irányba' }),
    slider('count', 'Sugarak száma', 24, 200, 96, ''), slider('radius', 'Belső kör sugara', 10, 85, 46),
    slider('length', 'Kilengés hossza', 5, 100, 55), slider('thickness', 'Vonalvastagság', 10, 100, 45),
    slider('rotation', 'Forgás sebessége', -100, 100, 8), onOff('sides', 'Oldalsó hullámok', 'off'),
  ], colors: colorFields('gradient', '#22e6c4', '#3d7bff', '#e23cff'), layout: layoutFields({ height: 88, glow: 45 }) },
  orb: { label: 'Pontgömb', fields: [
    slider('points', 'Pontok száma', 300, 3000, 1500, ''), slider('radius', 'Gömb mérete', 20, 90, 62),
    slider('deform', 'Alakváltozás', 0, 100, 55), slider('dot', 'Pontméret', 10, 100, 40),
    slider('speed', 'Forgás sebessége', -200, 200, 35),
  ], colors: colorFields('gradient', '#ff2fb0', '#b21fff', '#3a2bff'), layout: layoutFields({ height: 88, glow: 55 }) },
  aurora: { label: 'Fényfüggöny', fields: [
    choice('style', 'Fények formája', { columns: 'Függőleges fénycsíkok', northern: 'Sarki fény' }),
    slider('count', 'Fénycsíkok száma', 12, 160, 56, ''), slider('softness', 'Fények szélessége', 10, 100, 55),
    slider('speed', 'Mozgás sebessége', -200, 200, 30),
  ], colors: colorFields('gradient', '#36f2a0', '#22b7ff', '#b14bff'), layout: layoutFields({ width: 100, height: 75 }) },
};

export const audioVisualFields = (effect) => {
  const { fields, colors, layout } = audioVisuals[effect];
  return [...fields, ...colors, ...layout];
};

function readFields(fields, values) {
  return Object.fromEntries(fields.map(({ key, color: isColor, choices, min, max, initial }) => {
    const value = values?.[key];
    if (isColor) return [key, typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : initial];
    if (choices) return [key, typeof value === 'string' && Object.hasOwn(choices, value) ? value : initial];
    return [key, Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : initial];
  }));
}

export const defaultAudioVisual = { effect: 'bars', tuning: {} };

export function readAudioVisual(data) {
  return {
    effect: typeof data?.effect === 'string' && Object.hasOwn(audioVisuals, data.effect) ? data.effect : defaultAudioVisual.effect,
    tuning: Object.fromEntries(Object.keys(audioVisuals).flatMap((effect) =>
      data?.tuning?.[effect] ? [[effect, readFields(audioVisualFields(effect), data.tuning[effect])]] : [])),
  };
}

export const audioVisualOptions = (data) => readFields(audioVisualFields(data.effect), data.tuning?.[data.effect]);
