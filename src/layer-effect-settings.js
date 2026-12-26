export const layerEffectInput = 'effect-source';

const slider = (key, label, min, max, initial, unit = '%') => ({ key, label, min, max, initial, unit });
const tint = (initial) => ({ key: 'tint', label: 'Árnyalat', initial, color: true });
const speed = slider('speed', 'Mozgás sebessége', -150, 150, 35);
const angle = slider('angle', 'Forgatási szög', -180, 180, 25, '°');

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
};

export const layerEffectArea = [
  slider('width', 'Hatásterület szélessége', 1, 100, 100), slider('height', 'Hatásterület magassága', 1, 100, 100),
  slider('x', 'Középpont vízszintesen', 0, 100, 50), slider('y', 'Középpont függőlegesen', 0, 100, 50),
  slider('feather', 'Hatásterület lágy széle', 0, 40, 4), slider('opacity', 'Effekt erőssége', 0, 100, 100),
];

function readFields(fields, values) {
  return Object.fromEntries(fields.map(({ key, color, min, max, initial }) => {
    const value = values?.[key];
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
