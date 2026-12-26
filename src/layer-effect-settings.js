export const layerEffectInput = 'effect-source';

const slider = (key, label, min, max, initial, unit = '%') => ({ key, label, min, max, initial, unit });
const tint = (initial) => ({ key: 'tint', label: 'Árnyalat', initial, color: true });
const speed = slider('speed', 'Mozgás sebessége', -150, 150, 35);
const angle = slider('angle', 'Forgatási szög', -180, 180, 25, '°');

const choice = (key, label, choices, presets) => ({ key, label, choices, presets, initial: Object.keys(choices)[0] });

// A rain mode sets these together; each stays adjustable afterwards.
const rainPreset = (amount, size, droplets, trail, meander, wind, refraction, shine, blur, fog, splash, lightning, speed) =>
  ({ amount, size, droplets, trail, meander, wind, refraction, shine, blur, fog, splash, lightning, speed });
const rainPresets = {
  window: rainPreset(55, 45, 55, 55, 55, 4, 60, 65, 30, 25, 35, 0, 60),
  drizzle: rainPreset(10, 22, 90, 25, 35, 0, 50, 55, 22, 32, 20, 0, 30),
  storm: rainPreset(95, 55, 70, 80, 45, 18, 70, 70, 40, 18, 80, 70, 140),
  streams: rainPreset(80, 55, 30, 70, 75, 3, 75, 75, 20, 15, 10, 0, 85),
  misty: rainPreset(40, 55, 30, 100, 60, 2, 65, 55, 55, 85, 10, 0, 40),
};
const rainSlider = (key, label, min = 0, max = 100, unit = '%') => slider(key, label, min, max, rainPresets.window[key], unit);

export const layerEffects = {
  striped: { code: 0, label: 'Csíkozott üveg', fields: [
    slider('frequency', 'Csíkok sűrűsége', 2, 65, 12, ''), angle,
    slider('bend', 'Üveggörbület', 8, 300, 58), slider('refraction', 'Fénytörés', 0, 100, 45),
    slider('edge', 'Csíkél szélessége', 0, 28, 8), slider('shine', 'Élfény', 0, 100, 42),
    slider('dispersion', 'Színszórás', 0, 100, 21), speed,
  ] },
  liquid: { code: 1, label: 'Folyékony üveg', fields: [
    slider('frequency', 'Folyadékminta sűrűsége', 2, 24, 8, ''), slider('thickness', 'Folyadék vastagsága', 0, 100, 50),
    slider('refraction', 'Fénytörés', 0, 100, 53), slider('shine', 'Fényfodrok', 0, 100, 46), tint('#b8e4fa'), speed,
  ] },
  warp: { code: 2, label: 'Hullámtorzítás', fields: [
    slider('frequency', 'Hullámok sűrűsége', 1, 25, 6, ''), angle, slider('amplitude', 'Hullám amplitúdója', 0, 100, 42),
    slider('complexity', 'Másodlagos hullám', 0, 100, 36), slider('sharpness', 'Hullámsávok élessége', 1, 20, 2, ''), speed,
  ] },
  frost: { code: 3, label: 'Tejüveg', fields: [
    slider('blur', 'Üveg életlensége', 0, 100, 52), slider('grain', 'Üvegszemcsék', 0, 100, 30),
    slider('veiling', 'Tejüveg fátyla', 0, 100, 34), tint('#d7e7f2'),
    slider('flow', 'Áramlás erőssége', 0, 100, 55), slider('frequency', 'Tejüvegfoltok sűrűsége', 1, 16, 5, ''), angle, speed,
  ] },
  prism: { code: 4, label: 'Színprizma', fields: [
    angle, slider('dispersion', 'Színszórás', 0, 100, 45), slider('refraction', 'Fénytörés', 0, 100, 28),
    slider('frequency', 'Prizmaosztás', 2, 22, 6, ''), speed,
  ] },
  ripples: { code: 5, label: 'Vízgyűrűk', fields: [
    slider('frequency', 'Gyűrűk sűrűsége', 1, 22, 7, ''), slider('amplitude', 'Hullám amplitúdója', 0, 100, 39),
    slider('shine', 'Fényfodrok', 0, 100, 27), speed,
  ] },
  rain: { code: 6, label: 'Esőcseppek az üvegen', fields: [
    choice('rainMode', 'Eső módja', { window: 'Eső az ablakon', drizzle: 'Szitáló permet', storm: 'Zivatar',
      streams: 'Csorgó vízfolyamok', misty: 'Párás ablak' }, rainPresets),
    rainSlider('amount', 'Lecsorgó cseppek mennyisége'), rainSlider('size', 'Cseppek mérete'),
    rainSlider('droplets', 'Megtapadt cseppek'), rainSlider('trail', 'Vízcsík hossza'),
    rainSlider('meander', 'Kanyargás'), rainSlider('wind', 'Szél dőlése', -45, 45, '°'),
    rainSlider('refraction', 'Fénytörés'), rainSlider('shine', 'Csillogás'),
    rainSlider('blur', 'Háttér életlensége'), rainSlider('fog', 'Pára az üvegen'),
    rainSlider('splash', 'Becsapódás gyűrűi'), rainSlider('lightning', 'Villámlás'),
    tint('#c4d6e6'), rainSlider('speed', 'Esés sebessége', 0, 200),
  ] },
};

export const layerEffectArea = [
  slider('width', 'Hatásterület szélessége', 1, 100, 100), slider('height', 'Hatásterület magassága', 1, 100, 100),
  slider('x', 'Középpont vízszintesen', 0, 100, 50), slider('y', 'Középpont függőlegesen', 0, 100, 50),
  slider('feather', 'Hatásterület lágy széle', 0, 40, 4), slider('opacity', 'Effekt erőssége', 0, 100, 100),
];

function readFields(fields, values) {
  return Object.fromEntries(fields.map(({ key, color, choices, min, max, initial }) => {
    const value = values?.[key];
    if (choices) return [key, typeof value === 'string' && Object.hasOwn(choices, value) ? value : initial];
    return [key, color ? (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : initial)
      : Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : initial];
  }));
}

export const defaultLayerEffect = { effect: 'striped', animated: true, frostAnimated: false, area: readFields(layerEffectArea), tuning: {} };

export function readLayerEffect(data) {
  return {
    effect: typeof data?.effect === 'string' && Object.hasOwn(layerEffects, data.effect) ? data.effect : defaultLayerEffect.effect,
    animated: data?.animated !== false,
    frostAnimated: data?.frostAnimated === true,
    area: readFields(layerEffectArea, data?.area),
    tuning: Object.fromEntries(Object.entries(layerEffects).flatMap(([key, { fields }]) =>
      data?.tuning?.[key] ? [[key, readFields(fields, data.tuning[key])]] : [])),
  };
}

export const layerEffectOptions = (data) => readFields(layerEffects[data.effect].fields, data.tuning?.[data.effect]);
