export const maxRibbonTextLength = 120;
export const ribbonPresets = {
  arrows: { label: 'Összefonódó pályák', color: '#fff5e3', accent: '#e93720', secondary: '#36aabe',
    bands: 6, angle: 6, width: 100, depth: 72, stagger: 78, rounding: 86, twist: 110, tail: 79,
    thickness: 100, metallic: 48, roughness: 32, arrowheads: true, camera: true },
  wave: { label: 'Hullámzó szalagok', color: '#defdf5', accent: '#77a1ff', secondary: '#208a84',
    bands: 5, angle: -7, width: 92, depth: 85, stagger: 70, rounding: 95, twist: 135, tail: 78,
    thickness: 86, metallic: 46, roughness: 31, arrowheads: true, camera: true },
  contour: { label: 'Derékszögű pályák', color: '#ffed91', accent: '#fb916c', secondary: '#626bd7',
    bands: 6, angle: 0, width: 86, depth: 65, stagger: 83, rounding: 26, twist: 78, tail: 77,
    thickness: 110, metallic: 68, roughness: 34, arrowheads: true, camera: false },
  pulse: { label: 'Fényáram', color: '#eaf2ff', accent: '#56a5fc', secondary: '#a270f4',
    bands: 7, angle: 11, width: 80, depth: 76, stagger: 72, rounding: 78, twist: 120, tail: 80,
    thickness: 92, metallic: 79, roughness: 19, arrowheads: true, camera: true },
};

export const ribbonPathFields = [
  { key: 'bands', label: 'Kísérőpályák száma', min: 0, max: 20 },
  { key: 'angle', label: 'Pályák dőlése', min: -35, max: 35, unit: '°' },
  { key: 'depth', label: 'Térbeli mélység', min: 0, max: 100, unit: '%' },
  { key: 'twist', label: 'Tengely körüli csavarodás', min: 0, max: 180, unit: '°' },
  { key: 'tail', label: 'Kísérőszalag hossza', min: 20, max: 90, unit: '%' },
  { key: 'rounding', label: 'Kanyarok lekerekítése', min: 10, max: 100, unit: '%' },
  { key: 'stagger', label: 'Kirajzolás késleltetése', min: 0, max: 100, unit: '%' },
];

export const ribbonSurfaceFields = [
  { key: 'width', label: 'Szalagszélesség', min: 40, max: 140, unit: '%' },
  { key: 'thickness', label: 'Szalagvastagság', min: 35, max: 180, unit: '%' },
  { key: 'metallic', label: 'Fémesség', min: 0, max: 100, unit: '%' },
  { key: 'roughness', label: 'Felületi érdesség', min: 8, max: 100, unit: '%' },
];

export const ribbonPreset = ({ label, ...settings }, effect) => ({ ...settings, effect });
const number = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function readRibbonText(value = {}) {
  const { ribbons, motion, position } = value;
  const effect = Object.hasOwn(ribbonPresets, ribbons?.effect) ? ribbons.effect : 'arrows';
  const settings = ribbonPreset(ribbonPresets[effect], effect);
  for (const { key, min, max } of [...ribbonPathFields, ...ribbonSurfaceFields]) {
    if (Number.isFinite(ribbons?.[key])) settings[key] = Math.round(Math.max(min, Math.min(max, ribbons[key])));
  }
  for (const key of ['color', 'accent', 'secondary']) {
    if (typeof ribbons?.[key] === 'string' && /^#[\da-f]{6}$/i.test(ribbons[key])) settings[key] = ribbons[key];
  }
  for (const key of ['arrowheads', 'camera']) {
    if (typeof ribbons?.[key] === 'boolean') settings[key] = ribbons[key];
  }
  return {
    text: typeof value.text === 'string' ? value.text.replace(/\r\n?/g, '\n').slice(0, maxRibbonTextLength) : 'VONALAK',
    ribbons: settings,
    motion: {
      entranceTime: number(motion?.entranceTime, .1, 30, 3.8),
      hold: number(motion?.hold, .1, 120, 2.5),
      exitTime: motion?.exit === 'none' ? 0 : number(motion?.exitTime, 0, 30, 0),
    },
    position: {
      x: number(position?.x, -85, 85, 0), y: number(position?.y, -85, 85, 0),
      rx: number(position?.rx, -75, 75, 6), ry: number(position?.ry, -75, 75, -9),
      rz: number(position?.rz, -180, 180, 0), scale: number(position?.scale, 20, 210, 105),
      tracking: number(position?.tracking, -.06, .25, .055),
    },
  };
}

export const defaultRibbonText = readRibbonText();
export const ribbonTextDuration = ({ motion }) => motion.entranceTime + motion.hold + motion.exitTime;
export const ribbonTextPosterTime = ({ motion }) => motion.entranceTime + Math.min(.25, motion.hold / 2);
