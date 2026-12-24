import { mixColor } from './palette.js';

export const surgeEngine = 'surge-wave';
const range = (group, key, label, initial, min, max, step = .01, unit = '') =>
  ({ group, key, label, type: 'range', initial, min, max, step, unit });
const toggle = (group, key, label, initial) => ({ group, key, label, type: 'toggle', initial });
const choice = (group, key, label, initial, options) => ({ group, key, label, type: 'choice', initial, options });
const colors = [
  { key: 'background', label: 'Háttérszín', initial: '#0d2065', at: 28 },
  { key: 'shade', label: 'Szemcsék árnyékszíne', initial: '#0b124c', at: 0 },
  { key: 'body', label: 'Szemcsék alapszíne', initial: '#425ede', at: 62 },
  { key: 'rim', label: 'Taraj és permet színe', initial: '#b9c9ff', at: 100 },
];
const defaultStops = colors.map(({ initial, at }) => ({ color: initial, at })).sort((a, b) => a.at - b.at);
const mouse = 'Egérhatás';
const autoMouse = 'Automatikus egérmozgás';

export const surgeControls = [
  { group: 'Kamera', key: 'camera', label: 'Kameranézet', type: 'choice', initial: 'crest',
    options: { crest: 'Hullámtaraj', drift: 'Oldalnézet', macro: 'Makró', wide: 'Totál', overhead: 'Felülnézet' } },
  range('Kamera', 'size', 'Nagyítás', 1, .4, 2.45, .01, '×'),
  range('Kamera', 'panX', 'Kamera vízszintes eltolása', 0, -100, 100, 1, '%'),
  range('Kamera', 'panY', 'Kamera függőleges eltolása', 0, -100, 100, 1, '%'),
  range('Kamera', 'yaw', 'Kamera körbeforgatása', 0, -180, 180, 1, '°'),
  range('Kamera', 'roll', 'Kamera dőlése', 0, -60, 60, 1, '°'),
  range('Kamera', 'focus', 'Térmélységi életlenség', .17, 0, 1),
  range('Hullám', 'amplitude', 'Hullámmagasság', 1.07, .15, 1.8, .01, '×'),
  range('Hullám', 'curl', 'Taraj átbukása', .57, 0, 1.4),
  range('Hullám', 'speed', 'Sebesség', .75, 0, 2.6, .01, '×'),
  range('Hullám', 'phase', 'Kezdőfázis', 0, 0, 22, .05, ' s'),
  range('Szemcsék', 'count', 'Szemcsék száma', 450000, 40000, 640000, 10000),
  range('Szemcsék', 'grain', 'Szemcseméret', 1, .4, 2.4, .01, '×'),
  range('Szemcsék', 'spray', 'Permet mennyisége', .68, 0, 1),
  range('Szemcsék', 'streak', 'Mozgáselmosás', .35, 0, 1),
  toggle(mouse, 'manualPointer', 'Egér az előnézetben', true),
  range(mouse, 'pointerStrength', 'Egérhatás erőssége', 1, 0, 4),
  range(mouse, 'pointerRadius', 'Egérhatás sugara', 2.6, .35, 7, .05),
  toggle(mouse, 'autoPointer', 'Automatikus egérmozgás', false),
  choice(autoMouse, 'pointerPath', 'Egérmozgás pályája', 'sweep',
    { sweep: 'Söprés', orbit: 'Ellipszis', eight: 'Nyolcas' }),
  range(autoMouse, 'pointerPeriod', 'Egérmozgás ciklusideje', 4.5, .6, 24, .1, ' s'),
  range(autoMouse, 'pointerWidth', 'Egérmozgás szélessége', 64, 0, 100, 1, '%'),
  range(autoMouse, 'pointerHeight', 'Egérmozgás magassága', 46, 0, 100, 1, '%'),
  range(autoMouse, 'pointerX', 'Egérpálya középpontja X', 4, -100, 100, 1, '%'),
  range(autoMouse, 'pointerY', 'Egérpálya középpontja Y', -8, -100, 100, 1, '%'),
  range('Fény', 'light', 'Fényerő', 1.04, .25, 2, .01, '×'),
  range('Fény', 'direction', 'Fény iránya', 64, -180, 180, 1, '°'),
  range('Fény', 'shadow', 'Árnyék mélysége', .69, 0, 1),
  range('Fény', 'glints', 'Csillogás', .44, 0, 1),
  choice('Színek', 'paletteMode', 'Színezés módja', 'individual', { individual: 'Egyéni színek', gradient: 'Színátmenet' }),
  ...colors.map(({ key, label, initial }) => ({ key, label, initial, group: 'Színek', type: 'color' })),
  { group: 'Színek', type: 'stops', key: 'paletteStops', label: 'Színátmenet palettája', initial: defaultStops },
];

export function surgeColors(settings) {
  if (settings.paletteMode !== 'gradient') return settings;
  const stops = [...settings.paletteStops].sort((a, b) => a.at - b.at);
  const last = stops.at(-1);
  return { ...settings, ...Object.fromEntries(colors.map(({ key, at }) => {
    const index = stops.findIndex(stop => stop.at >= at);
    if (index <= 0) return [key, index === 0 ? stops[0].color : last.color];
    const [left, right] = [stops[index - 1], stops[index]];
    return [key, mixColor(left.color, right.color, (at - left.at) / (right.at - left.at))];
  })) };
}

export function changeSurgeSetting(settings, key, value) {
  const next = { ...settings, [key]: value };
  if (key !== 'paletteMode' || value !== 'gradient') return next;
  if (settings.paletteStops.length === defaultStops.length && settings.paletteStops.every(
    (stop, i) => stop.at === defaultStops[i].at && stop.color === defaultStops[i].color,
  )) next.paletteStops = colors.map(({ key, at }) => ({ at, color: settings[key] })).sort((a, b) => a.at - b.at);
  return next;
}
