// The rows and settings of the loaded extensions in the block library.
import { BrainCircuit, Gauge, Lightbulb, MessageSquare, Workflow } from 'lucide-react';
import { locale, t } from './i18n';
import {
  calloutCode, calloutDirections, neuralCode, neuralLayers, neuronShapes, processCode, processDirections, progressCode,
  progressStyles, spotlightCode, spotlightShapes,
} from './manim-extensions';

export const extensionHeadings = { shape: 'Alakzatok', space: '2D és 3D térbeli alakzatok' };
export const extensionIcons = { spotlight: Lightbulb, callout: MessageSquare, process: Workflow, progress: Gauge, neural: BrainCircuit };

/**
 * For each extension: the block its settings make (null if they are not usable) and its
 * controls. `ui` are the controls of its panel, `values` its settings, `set` changes them.
 */
export const extensionPanels = {
  spotlight: {
    block: (values) => ({ code: spotlightCode(values) }),
    settings: (values, ui) => <>
      {ui.select('shape', t('A kivágás alakja'), spotlightShapes)}
      <svg className="manim-shape-preview" viewBox="-71 -40 142 80" aria-hidden="true">
        <path fill="#000" fillOpacity={values.dark} fillRule="evenodd" d={`M-71-40H71V40H-71Z ${values.shape === 'circle'
          ? `M${values.x * 10 - values.width * 5} ${-values.y * 10}a${values.width * 5} ${values.height * 5} 0 1 0 ${values.width * 10} 0a${values.width * 5} ${values.height * 5} 0 1 0 ${-values.width * 10} 0`
          : `M${values.x * 10 - values.width * 5} ${-values.y * 10 - values.height * 5}h${values.width * 10}v${values.height * 10}h${-values.width * 10}z`}`} />
      </svg>
      {ui.slider('x', t('Vízszintes hely'), -6, 6, 0.1)}
      {ui.slider('y', t('Függőleges hely'), -3.5, 3.5, 0.1)}
      {ui.slider('width', t('Szélesség'), 0.8, 10, 0.1)}
      {ui.slider('height', t('Magasság'), 0.8, 7, 0.1)}
      {ui.slider('dark', t('Sötétítés'), 20, 100, 1, 100, '%')}
      {ui.check('ring', t('Keret a fény körül'))}
      {values.ring && ui.color('ringColor', t('A keret színe'))}
      {ui.slider('seconds', t('Kitartás a végén (mp)'), 0.5, 10, 0.5)}
    </>,
  },
  callout: {
    sample: { text: 'Itt a lényeg!' },
    block: (values) => values.text.trim() ? { code: calloutCode(values) } : null,
    settings: (values, ui) => <>
      {ui.area('text', t('A buborék szövege'))}
      {ui.select('direction', t('A csúcs iránya'), calloutDirections)}
      {ui.color('color', t('A buborék színe'))}
      {ui.color('border', t('A keret színe'))}
      {ui.color('textColor', t('Betűszín'))}
      {ui.slider('size', t('Betűméret'), 20, 70, 1)}
    </>,
  },
  process: {
    sample: { text: 'Adatgyűjtés\nTanítás\nKiértékelés' },
    block: (values) => values.text.trim() ? { code: processCode(values) } : null,
    settings: (values, ui) => <>
      {ui.area('text', t('Lépések (soronként egy, legfeljebb 8)'))}
      {ui.select('direction', t('Elrendezés'), processDirections)}
      {ui.check('numbered', t('Számozás'))}
      {ui.color('color', t('A dobozok színe'))}
      {ui.color('textColor', t('Betűszín'))}
      {ui.color('arrow', t('A nyilak színe'))}
      {ui.slider('pause', t('Szünet a lépések között (mp)'), 0.1, 3, 0.1)}
    </>,
  },
  progress: {
    sample: { label: 'Elkészült' },
    block: (values) => ({ code: progressCode(values) }),
    settings: (values, ui) => <>
      {ui.select('style', t('Megjelenítés módja'), progressStyles)}
      {ui.slider('value', t('Érték (%)'), 0, 100, 1)}
      <label className="field">{t('Felirat (elhagyható)')}
        <input value={values.label} maxLength={80} onChange={(event) => ui.change({ label: event.target.value })} />
      </label>
      {ui.color('color', t('A mutató színe'))}
      {ui.color('track', t('A háttérpálya színe'))}
      {ui.color('textColor', t('Betűszín'))}
      {ui.slider('thickness', t('Vastagság'), 8, 50, 1)}
      {ui.slider('seconds', t('A pörgés hossza (mp)'), 0.5, 8, 0.5)}
    </>,
  },
  neural: {
    sample: { title: 'Mesterséges neurális hálózat' },
    block: (values) => neuralLayers(values.layers) ? { code: neuralCode({ ...values, language: locale().slice(0, 2) }) } : null,
    settings: (values, ui) => <>
      {ui.expression('layers', t('Rétegek (sor×oszlop, vesszővel elválasztva)'))}
      {!neuralLayers(values.layers) && <p className="manim-error" role="alert">{t('2–7 réteget adj meg, összesen legfeljebb 130 neuronnal, például: 5x5, 4x4, 1x4')}</p>}
      {ui.select('node', t('A neuronok alakja'), neuronShapes)}
      {ui.slider('density', t('Kapcsolatok sűrűsége'), 5, 100, 5, 100, '%')}
      {ui.color('nodeColor', t('Neuronok színe'))}
      {ui.color('activeColor', t('Aktív neuron színe'))}
      {ui.color('lineColor', t('Kapcsolatok színe'))}
      {ui.color('signalColor', t('A jelek színe'))}
      {ui.slider('passes', t('Végigfutó jelhullámok'), 1, 6, 1)}
      {ui.check('plates', t('Mátrixkeretek a rétegek mögött'))}
      {ui.check('labels', t('Rétegfeliratok'))}
      <label className="field">{t('Cím (elhagyható)')}
        <input value={values.title} maxLength={80} onChange={(event) => ui.change({ title: event.target.value })} />
      </label>
      {ui.check('rotate', t('Forogjon a nézet'))}
    </>,
  },
};
