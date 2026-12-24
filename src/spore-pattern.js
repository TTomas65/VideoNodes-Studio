import { makeSporePainter } from './spore-render.js';

const field = (key, label, initial, min, max, step = .01, unit = '') => ({ key, label, initial, min, max, step, unit });
const choice = (key, label, initial, options) => ({ key, label, initial, options, type: 'options' });

const defaults = { colors: ['#0b1118', '#402514', '#ffc451', '#ffe7b0'] };

export const sporePattern = {
  id: 'spore-colony',
  label: 'Spore · Szemcseáramlás',
  originalLabel: 'Arany spóratelep',
  defaults,
  styles: [
    { id: 'dunes', label: 'Aranyló hullámfront', defaults: {
      ...defaults, shape: 'sheet', motion: 'flow', size: 133, elevation: 43, centerY: 57,
      amplitude: .78, frequency: 1.12, angle: -17, roll: -7, phase: 3.4, thickness: .57, crust: .43,
    } },
    { id: 'tide', label: 'Türkiz áramlat', defaults: {
      ...defaults, colors: ['#05171f', '#113948', '#58e1d0', '#a8fff4'], shape: 'sheet', size: 127,
      motion: 'vortex', elevation: 28, centerY: 59, angle: 13, roll: 8, frequency: 1.48,
      amplitude: .89, turbulence: .74, crust: .54, thickness: .38, flow: 1.15,
    } },
    { id: 'cinder', label: 'Parázsló örvény', defaults: {
      ...defaults, colors: ['#120b12', '#652531', '#ff6935', '#ffc281'], motion: 'vortex', size: 91,
      amplitude: .88, turbulence: .85, twist: .95, release: .52, crust: .45, beam: .26, phase: 2.1,
    } },
    { id: 'pollen', label: 'Lebegő virágpor', defaults: {
      ...defaults, colors: ['#141021', '#332653', '#bf7cfb', '#eac6ff'], motion: 'bud', size: 93,
      amplitude: .63, phase: 5.2, pulse: .76, release: .81, dust: .85, beam: .33,
    } },
    { id: 'frost', label: 'Ezüst apály', defaults: {
      ...defaults, colors: ['#0d1622', '#274352', '#b9c9e6', '#e2f5ff'], shape: 'sheet', motion: 'pulse',
      size: 124, elevation: 50, angle: -26, phase: 1.8, pulse: .92, crust: .38, beam: .61, dust: .38,
    } },
  ],
  colorLabels: ['Alapszín', 'Árnyékos szemcsék színe', 'Világos kéreg színe', 'Fényköd színe'],
  colorStrength: false,
  groups: [
    { label: 'Forma', fields: [
      choice('shape', 'Szemcsetömeg formája', 'colony', { colony: 'Lebegő gombolyag', sheet: 'Hömpölygő felület' }),
      field('size', 'Méret', 104, 35, 185, 1, '%'),
      field('amplitude', 'Alakváltozás', .62, 0, 1.35),
      field('frequency', 'Hullámok léptéke', 1.05, .45, 2.4, .01, '×'),
      field('thickness', 'Szemcseréteg vastagsága', .7, .12, 1.6),
      field('count', 'Szemcsék száma', 70000, 8000, 150000, 1000),
      field('grain', 'Szemcseméret', 1, .4, 2.5, .01, '×'),
      field('seed', 'Mintamag', 16, 0, 9999, 1),
    ] },
    { label: 'Mozgás', fields: [
      { key: 'animated', label: 'Lejátszási mód', initial: true, type: 'motion' },
      choice('motion', 'Mozgásmintázat', 'flow', {
        flow: 'Folyamatos áramlás', pulse: 'Lüktető hullámok', vortex: 'Örvénylő áramlat', bud: 'Sarjadás és leválás',
      }),
      field('speed', 'Sebesség', .73, 0, 3, .01, '×'),
      field('phase', 'Kezdőfázis', 2.8, 0, 30, .05, ' s'),
      field('flow', 'Áramlás erőssége', .75, 0, 1.7),
      field('turbulence', 'Turbulencia', .48, 0, 1.5),
      field('angle', 'Áramlás iránya', 12, -180, 180, 1, '°'),
      field('twist', 'Csavarás', .52, 0, 1.6),
      field('pulse', 'Lüktetés erőssége', .44, 0, 1.5),
      field('release', 'Leváló szemcsék', .29, 0, 1),
    ] },
    { label: 'Fény és textúra', fields: [
      field('crust', 'Világos kéreg aránya', .47, 0, 1),
      field('light', 'Fényerő', 1.06, .1, 2, .01, '×'),
      field('gloss', 'Csillogás', .43, 0, 1),
      field('scatter', 'Peremfény erőssége', .31, 0, 1),
      field('beam', 'Fénysugár erőssége', .53, 0, 1.3),
      field('beamWidth', 'Fénysugár szélessége', .8, .25, 1.9, .01, '×'),
      field('lightAngle', 'Fény iránya', 123, -180, 180, 1, '°'),
      field('dust', 'Lebegő por sűrűsége', .54, 0, 1.5),
    ] },
    { label: 'Kamera', fields: [
      field('elevation', 'Kamera emelkedési szöge', 17, -45, 75, 1, '°'),
      field('orbit', 'Kamera körbeforgatása', -9, -180, 180, 1, '°'),
      field('roll', 'Kamera dőlése', -7, -180, 180, 1, '°'),
      field('drift', 'Kameramozgás mértéke', .22, 0, 1.5),
      field('centerX', 'Vízszintes', 50, 0, 100, 1, '%'),
      field('centerY', 'Függőleges', 50, 0, 100, 1, '%'),
    ] },
  ],
  paint: makeSporePainter(),
};
