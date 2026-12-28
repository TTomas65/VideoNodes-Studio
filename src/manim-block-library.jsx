import { useState } from 'react';
import { ArrowDown, ArrowUp, Box, ChevronDown, Image, Plus, Shapes, Sigma, Spline, Trash2, Type, Upload, X } from 'lucide-react';
import { t } from './i18n';
import { manimTemplates } from './manim-examples';
import { bulletMarkers, captionDefaults, lowerExits, lowerPanels, textEffects } from './manim-captions';
import { controls, LatexFields, SamplePicker } from './manim-controls';
import ManimFontField from './manim-font-field';
import {
  derivationCode, derivationModes, derivationSamples, formulaCode, formulaDefaults, formulaEffects, formulaSamples,
} from './manim-formulas';
import {
  graphCode, graphDefaults, graphKinds, graphSamples, riemannCode, riemannMethods, riemannSamples, tangentCode, tangentSamples,
} from './manim-graphs';
import {
  arrowCode, braceCode, ellipseCode, flatShapeCode, flatShapes, frameCode, markCode,
  shapeStyles, solidShapeCode, solidShapes, underlineCode,
} from './manim-shapes';
import { extensionDefaults, manimExtensions, setManimExtension, useManimExtensions } from './manim-extensions';
import { extensionIcons, extensionPanels } from './manim-extension-rows';
import { manimImageAccept, readManimImageFile } from './manim-images';
import { pictureCode, pictureDefaults, pictureEffects, pictureExits } from './manim-picture';

export const manimDragType = 'application/x-videonodes-manim';

const paint = { style: 'faces', opacity: 0.85, color: '#3b82f6', second: '#facc15', edge: '#ffffff', size: 1.5 };
const defaults = {
  arrow: { angle: 315, color: '#ff4d4d', length: 3, thickness: 10 },
  frame: { width: 6, height: 2.5, radius: 0.3, thickness: 6, color: '#facc15', filled: false, fill: '#3b82f6', fillOpacity: 0.3 },
  ellipse: { width: 4.5, height: 2.5, thickness: 8, color: '#ff4d4d', filled: false, fill: '#facc15', fillOpacity: 0.25 },
  underline: { length: 6, thickness: 8, color: '#facc15', style: 'straight' },
  brace: { length: 5, color: '#ffffff', direction: 'down', label: 'a + b' },
  mark: { kind: 'check', size: 2.5, thickness: 14, color: '#22c55e' },
  flat: { ...paint, shape: 'square' },
  solid: { ...paint, shape: 'cube', size: 1, rotate: true },
  ...captionDefaults,
  ...formulaDefaults,
  ...graphDefaults,
  picture: pictureDefaults,
  ...extensionDefaults,
};

const textAligns = { left: 'Balra', center: 'Középre', right: 'Jobbra' };
const positions = { bottom: 'Alul', top: 'Felül' };
const maxSteps = 8;

const braceSides = { down: 'Lefelé', up: 'Felfelé', left: 'Balra', right: 'Jobbra' };
const underlineStyles = { straight: 'Egyenes', double: 'Dupla', wavy: 'Hullámos' };
const marks = { check: 'Pipa', cross: 'Kereszt' };

const points = (list, scale) => list.map(([x, y]) => `${x * scale},${-y * scale}`).join(' ');

/** A dial for the direction an arrow points to, counterclockwise from the right. */
function AngleDial({ value, color, onChange }) {
  const set = (angle) => onChange(((Math.round(angle) % 360) + 360) % 360);
  const point = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const angle = Math.atan2(box.top + box.height / 2 - event.clientY, event.clientX - box.left - box.width / 2) * 180 / Math.PI;
    // The main directions attract the pointer.
    const near = Math.round(angle / 45) * 45;
    set(Math.abs(near - angle) < 4 ? near : angle);
  };
  return <div className="manim-dial">
    <svg viewBox="-60 -60 120 120" role="slider" tabIndex={0} aria-label={t('A nyíl iránya')}
      aria-valuemin={0} aria-valuemax={359} aria-valuenow={value}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); point(event); }}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event); }}
      onKeyDown={(event) => {
        const step = { ArrowLeft: 5, ArrowUp: 5, ArrowRight: -5, ArrowDown: -5 }[event.key];
        if (!step) return;
        event.preventDefault();
        set(value + step);
      }}>
      <circle r={52} />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => <line key={angle} className="manim-dial-mark"
        x1={47} x2={52} transform={`rotate(${-angle})`} />)}
      <g transform={`rotate(${-value})`} stroke={color} fill={color}>
        <line x1={-34} x2={28} strokeWidth={6} />
        <path d="M44 0 24 -10 24 10Z" stroke="none" />
      </g>
    </svg>
    <label className="field">{t('Irány (fok)')}
      <input type="number" min={0} max={359} value={value} onChange={(event) => set(Number(event.target.value) || 0)} />
    </label>
  </div>;
}

/** The headings and rows of the block library. A row either adds a block or opens its settings. */
export default function ManimBlockLibrary({ fonts, onUploadFont, onRemoveFont, onAdd, onAddEmpty }) {
  const [open, setOpen] = useState(null);
  // Only what the user changed is kept, so sample texts follow the language of the app.
  const [texts, setTexts] = useState({});
  const [options, setOptions] = useState(defaults);
  // The uploaded picture waits here until its block is added.
  const [image, setImage] = useState(null);
  const [imageError, setImageError] = useState(null);
  const loaded = useManimExtensions();

  const text = (key, sample) => texts[key] ?? sample;
  const set = (key, change) => setOptions((current) => ({ ...current, [key]: { ...current[key], ...change } }));

  const row = (key, name, Icon, source, settings, unload) => <div className="manim-item" key={key}>
    <div className="manim-entry-line"><button type="button" className="manim-entry" draggable={Boolean(source)} aria-expanded={settings ? open === key : undefined}
      title={settings ? undefined : t('Kattints, vagy húzd az idővonalra')}
      onClick={() => settings ? setOpen(open === key ? null : key) : onAdd(source())}
      onDragStart={(event) => {
        const block = source();
        if (!block) return event.preventDefault();
        event.dataTransfer.setData(manimDragType, JSON.stringify(block));
        event.dataTransfer.effectAllowed = 'copy';
      }}>
      <Icon size={15} aria-hidden="true" /><span>{name}</span>{settings && <ChevronDown size={14} aria-hidden="true" />}
    </button>
    {unload && <button type="button" className="icon-button" onClick={unload} aria-label={t('{0} levétele a blokktárból', name)}
      title={t('Levétel a blokktárból')}><Trash2 size={14} /></button>}</div>
    {settings && open === key && <form className="manim-config" onSubmit={(event) => {
      event.preventDefault();
      const block = source();
      if (block) onAdd(block);
    }}>
      {settings}
      <button type="submit" className="button primary" aria-label={t('{0} blokk hozzáadása', name)} disabled={!source()}>
        <Plus size={14} /> {t('Hozzáadás')}</button>
    </form>}
  </div>;

  const panel = (key) => controls(options[key], (change) => set(key, change));

  // A caption: its text, the settings of its kind, then what every caption has.
  const caption = (key, label, sizes, extra) => {
    const { name, text: sample, build } = manimTemplates.find((item) => item.key === key);
    const value = text(key, t(sample));
    const values = options[key];
    const ui = panel(key);
    return row(key, t(name), Type, () => value.trim() ? { name: t(name), code: build(value, values), font: values.font } : null, <>
      <label className="field">{t(label)}
        <textarea rows={4} value={value} maxLength={1000} spellCheck={false}
          onChange={(event) => setTexts((current) => ({ ...current, [key]: event.target.value }))} />
      </label>
      {ui.select('effect', t('Megjelenítés módja'), textEffects)}
      {ui.color('color', t('Betűszín'))}
      <ManimFontField value={values.font} fonts={fonts} onChange={(font) => set(key, { font })}
        onUpload={(font) => { onUploadFont(font); set(key, { font: font.family }); }}
        onRemove={(family) => { onRemoveFont(family); set(key, { font: '' }); }} />
      {ui.slider('size', t('Betűméret'), ...sizes, 1)}
      {extra(ui, values)}
      {ui.slider('hold', t('Kitartás a végén (mp)'), 0, 10, 0.5)}
    </>);
  };

  const formula = () => {
    const values = options.formula;
    const ui = panel('formula');
    const latex = values.latex ?? formulaSamples[values.sample].latex;
    const name = t('Képlet kiírása');
    return row('formula', name, Sigma, () => latex.trim() ? { name, code: formulaCode(latex, values) } : null, <>
      <SamplePicker label={t('Mintaképlet')} samples={formulaSamples} value={values.sample}
        onChange={(sample) => set('formula', { sample, latex: undefined })} />
      <LatexFields>
        <label className="field">{t('LaTeX-képlet')}
          <textarea rows={3} data-latex value={latex} maxLength={1000} spellCheck={false}
            onChange={(event) => set('formula', { latex: event.target.value })} />
        </label>
      </LatexFields>
      {ui.select('effect', t('Megjelenítés módja'), formulaEffects)}
      {ui.color('color', t('Képlet színe'))}
      {ui.slider('size', t('Méret'), 50, 300, 10, 100, '%')}
      {ui.check('boxed', t('Keret a képlet köré'))}
      {values.boxed && ui.color('boxColor', t('A keret színe'))}
      {ui.slider('hold', t('Kitartás a végén (mp)'), 0, 10, 0.5)}
    </>);
  };

  const derivation = () => {
    const values = options.derivation;
    const ui = panel('derivation');
    const steps = values.steps
      ?? derivationSamples[values.sample].steps.map(([latex, note]) => ({ latex, note: t(note) }));
    const change = (next) => set('derivation', { steps: next });
    const edit = (index, part) => change(steps.map((step, at) => at === index ? { ...step, ...part } : step));
    const move = (index, by) => {
      const next = [...steps];
      next.splice(index + by, 0, ...next.splice(index, 1));
      change(next);
    };
    const name = t('Képletlevezetés');
    return row('derivation', name, Sigma,
      () => steps.some(({ latex }) => latex.trim()) ? { name, code: derivationCode(steps, values) } : null, <>
        <SamplePicker label={t('Mintalevezetés')} samples={derivationSamples} value={values.sample}
          onChange={(sample) => set('derivation', { sample, steps: undefined })} />
        <LatexFields>
          <ol className="manim-steps">{steps.map((step, index) => <li key={index}>
            <div>
              <strong>{t('{0}. lépés', index + 1)}</strong>
              <button type="button" className="icon-button" aria-label={t('{0}. lépés feljebb', index + 1)} disabled={!index}
                onClick={() => move(index, -1)}><ArrowUp size={13} /></button>
              <button type="button" className="icon-button" aria-label={t('{0}. lépés lejjebb', index + 1)} disabled={index === steps.length - 1}
                onClick={() => move(index, 1)}><ArrowDown size={13} /></button>
              <button type="button" className="icon-button" aria-label={t('{0}. lépés törlése', index + 1)} disabled={steps.length < 2}
                onClick={() => change(steps.filter((_, at) => at !== index))}><X size={13} /></button>
            </div>
            <input data-latex value={step.latex} maxLength={300} spellCheck={false} aria-label={t('{0}. lépés képlete', index + 1)}
              placeholder="LaTeX" onChange={(event) => edit(index, { latex: event.target.value })} />
            <input className="manim-note" value={step.note} maxLength={80} aria-label={t('{0}. lépés magyarázata', index + 1)}
              placeholder={t('Magyarázat (elhagyható)')} onChange={(event) => edit(index, { note: event.target.value })} />
          </li>)}</ol>
        </LatexFields>
        <button type="button" className="button" disabled={steps.length >= maxSteps}
          onClick={() => change([...steps, { latex: steps.at(-1).latex, note: '' }])}><Plus size={13} /> {t('Új lépés')}</button>
        {ui.select('mode', t('Megjelenítés módja'), derivationModes)}
        {ui.color('color', t('Képletek színe'))}
        {ui.color('resultColor', t('Végeredmény színe'))}
        {ui.color('noteColor', t('Magyarázat színe'))}
        {ui.check('boxed', t('Végeredmény bekeretezése'))}
        {ui.slider('size', t('Méret'), 50, 250, 10, 100, '%')}
        {ui.slider('pause', t('Szünet a lépések között (mp)'), 0.2, 5, 0.1)}
      </>);
  };

  const graph = () => {
    const values = options.graph;
    const ui = panel('graph');
    const { kind } = values;
    const name = t('Függvénygrafikon');
    const pick = (next, sample) => {
      const { name: _, ...fields } = graphSamples[next][sample];
      set('graph', { kind: next, sample, ...fields });
    };
    return row('graph', name, Spline, () => ({ name, code: graphCode(values) }), <>
      <label className="field">{t('Típus')}
        <select value={kind} onChange={(event) => pick(event.target.value, Object.keys(graphSamples[event.target.value])[0])}>
          {Object.entries(graphKinds).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </select>
      </label>
      <SamplePicker label={t('Mintafüggvény')} samples={graphSamples[kind]} value={values.sample} onChange={(sample) => pick(kind, sample)} />
      {kind === 'curve' && <>
        {ui.expression('expr', 'f(x) =')}
        <div className="manim-row">{ui.number('from', t('x-től'))}{ui.number('to', t('x-ig'))}</div>
        {ui.color('color', t('A görbe színe'))}
        {ui.slider('thickness', t('Vastagság'), 1, 14, 1)}
        {ui.check('label', t('Képlet felirata'))}
        {ui.check('grid', t('Rácsvonalak'))}
        {ui.check('area', t('Görbe alatti terület'))}
        {values.area && ui.color('areaColor', t('Terület színe'))}
      </>}
      {kind === 'surface' && <>
        {ui.expression('expr', 'z = f(x, y) =')}
        {ui.slider('range', t('Értelmezési tartomány (±)'), 1, 6, 0.5)}
        {ui.color('color', t('Első négyzetszín'))}
        {ui.color('second', t('Második négyzetszín'))}
        {ui.slider('opacity', t('Felület átlátszatlansága'), 10, 100, 1, 100, '%')}
        {ui.slider('detail', t('Felbontás'), 10, 45, 1)}
      </>}
      {kind === 'space' && <>
        {ui.expression('x', 'x(t) =')}
        {ui.expression('y', 'y(t) =')}
        {ui.expression('z', 'z(t) =')}
        <div className="manim-row">{ui.number('from', t('t-től (·π)'))}{ui.number('to', t('t-ig (·π)'))}</div>
        {ui.color('color', t('A görbe színe'))}
        {ui.slider('thickness', t('Vastagság'), 1, 14, 1)}
      </>}
      {kind !== 'curve' && <>
        {ui.check('axes', t('Tengelyek'))}
        {ui.check('rotate', t('Forogjon a nézet'))}
      </>}
    </>);
  };

  // Tangent and Riemann sums share how a function is chosen.
  const analysis = (key, label, samples, build, extra) => {
    const values = options[key];
    const ui = panel(key);
    const name = t(label);
    return row(key, name, Spline, () => values.expr.trim() ? { name, code: build(values) } : null, <>
      <SamplePicker label={t('Mintafüggvény')} samples={samples} value={values.sample}
        onChange={(sample, { name: _, ...fields }) => set(key, { sample, ...fields })} />
      {ui.expression('expr', 'f(x) =')}
      <div className="manim-row">{ui.number('from', t('x-től'))}{ui.number('to', t('x-ig'))}</div>
      {extra(ui)}
    </>);
  };

  const upload = async (file) => {
    setImageError(null);
    try { setImage(await readManimImageFile(file)); }
    catch (issue) { setImageError(issue.uiMessage ?? issue.message); }
  };

  const picture = () => {
    const values = options.picture;
    const ui = panel('picture');
    const name = t('Kép megjelenítése');
    return row('picture', name, Image, () => image ? { name, code: pictureCode(image, values), images: [image] } : null, <>
      <label className="button manim-upload"><Upload size={14} /> {t(image ? 'Másik kép választása' : 'Kép feltöltése')}
        <input type="file" accept={manimImageAccept} onChange={(event) => {
          const [file] = event.target.files;
          event.target.value = '';
          if (file) upload(file);
        }} />
      </label>
      {imageError && <p className="manim-error" role="alert">{t(imageError)}</p>}
      {image && <figure className="manim-picture">
        <img src={image.data} alt={image.name} style={{ opacity: values.opacity,
          transform: `perspective(300px) rotateZ(${-values.rz}deg) rotateY(${values.ry}deg) rotateX(${-values.rx}deg)` }} />
        <figcaption>{image.name}</figcaption>
      </figure>}
      {ui.slider('size', t('Méret a képhez képest'), 10, 100, 1, 100, '%')}
      {ui.select('enter', t('Megjelenés effektje'), pictureEffects)}
      {values.enter !== 'none' && ui.slider('enterTime', t('A megjelenés hossza (mp)'), 0.2, 5, 0.1)}
      {ui.slider('hold', t('A kép kitartása (mp)'), 0.5, 30, 0.5)}
      {ui.select('exit', t('Eltűnés effektje'), pictureExits)}
      {values.exit !== 'none' && ui.slider('exitTime', t('Az eltűnés hossza (mp)'), 0.2, 5, 0.1)}
      {ui.slider('opacity', t('Átlátszatlanság'), 5, 100, 1, 100, '%')}
      {ui.slider('rx', t('Forgatás X tengely körül'), -75, 75, 1, 1, '°')}
      {ui.slider('ry', t('Forgatás Y tengely körül'), -75, 75, 1, 1, '°')}
      {ui.slider('rz', t('Forgatás Z tengely körül'), -180, 180, 1, 1, '°')}
      {ui.check('border', t('Keret a kép körül'))}
      {values.border && <>
        {ui.color('borderColor', t('A keret színe'))}
        {ui.slider('borderWidth', t('A keret vastagsága'), 1, 30, 1)}
      </>}
    </>);
  };

  const extensions = (group) => loaded.filter((id) => manimExtensions[id].group === group).map((id) => {
    const name = t(manimExtensions[id].name);
    const { block, settings } = extensionPanels[id];
    // Sample texts follow the language of the app until the user writes their own.
    const sample = Object.fromEntries(Object.entries(extensionPanels[id].sample ?? {}).map(([field, value]) => [field, t(value)]));
    const values = { ...options[id], ...Object.fromEntries(Object.entries(sample).map(([field, value]) => [field, options[id][field] ?? value])) };
    const source = () => {
      const made = block(values);
      return made && { name, ...made };
    };
    return row(id, name, extensionIcons[id], source,
      settings(values, controls(values, (change) => set(id, change))), () => setManimExtension(id, false));
  });

  const shape = (key, name, Icon, code, settings) => row(key, name, Icon, () => ({ name, code: code(options[key]) }), settings);

  const slider = (key, ...args) => panel(key).slider(...args);
  const color = (key, ...args) => panel(key).color(...args);
  const check = (key, ...args) => panel(key).check(...args);
  const select = (key, ...args) => panel(key).select(...args);
  const background = (key) => <>
    {check(key, 'filled', t('Legyen háttere'))}
    {options[key].filled && <>
      {color(key, 'fill', t('Háttér színe'))}
      {slider(key, 'fillOpacity', t('Háttér átlátszatlansága'), 0, 100, 1, 100, '%')}
    </>}
  </>;

  const surface = (key) => {
    const { style, color: main, second, edge, opacity } = options[key];
    return <>
      {select(key, 'style', t('Megjelenítés módja'), shapeStyles)}
      {color(key, 'edge', t('Élek színe'))}
      {style !== 'edges' && <>
        {color(key, 'color', t(style === 'checker' ? 'Első négyzetszín' : 'Felület színe'))}
        {style === 'checker' && color(key, 'second', t('Második négyzetszín'))}
        {slider(key, 'opacity', t('Felület átlátszatlansága'), 5, 100, 1, 100, '%')}
      </>}
      <span className="manim-swatch" aria-hidden="true" style={{
        borderColor: edge, opacity: style === 'edges' ? 1 : Math.max(0.2, opacity),
        background: style === 'edges' ? 'transparent' : style === 'faces' ? main
          : `repeating-conic-gradient(${main} 0% 25%, ${second} 0% 50%) 0 0 / 16px 16px`,
      }} />
    </>;
  };

  const { frame, ellipse } = options;
  const corner = Math.min(frame.radius, frame.width / 2, frame.height / 2);

  return <section>
    <h3>{t('Blokktár')}</h3>
    <div className="manim-item"><button type="button" className="manim-entry" onClick={onAddEmpty}>
      <Plus size={15} aria-hidden="true" /><span>{t('Üres blokk')}</span></button></div>

    <h4>{t('Feliratok')}</h4>
    {caption('title', 'A címfelirat szövege', [32, 120], (ui, values) => <>
      {ui.check('underline', t('Aláhúzás'))}
      {values.underline && ui.color('underlineColor', t('Aláhúzás színe'))}
    </>)}
    {caption('textbox', 'A szövegmező szövege', [20, 80], (ui) => ui.select('align', t('Igazítás'), textAligns))}
    {caption('bullets', 'Felsorolás (soronként egy elem)', [20, 80], (ui) => ui.select('marker', t('Felsorolásjel'), bulletMarkers))}
    {caption('lower', 'Az alsó felirat szövege', [20, 70], (ui, values) => <>
      {ui.select('position', t('Elhelyezés'), positions)}
      {ui.select('align', t('Igazítás'), textAligns)}
      {ui.select('panel', t('A háttér stílusa'), lowerPanels)}
      {(values.panel === 'box' || values.panel === 'bar') && <>
        {ui.color('panelColor', t('Háttér színe'))}
        {ui.slider('panelOpacity', t('Háttér átlátszatlansága'), 0, 100, 1, 100, '%')}
      </>}
      {values.panel !== 'none' && ui.color('accent', t('Díszítő szín'))}
      {values.panel === 'box' && ui.slider('radius', t('Lekerekítés'), 0, 0.8, 0.05)}
      {ui.select('exit', t('Eltűnés módja'), lowerExits)}
    </>)}

    <h4>{t('Képek')}</h4>
    {picture()}

    <h4>{t('Képletek')}</h4>
    {formula()}
    {derivation()}

    <h4>{t('Alakzatok')}</h4>
    {shape('arrow', t('Rámutató nyíl'), Shapes, arrowCode, <>
      <AngleDial value={options.arrow.angle} color={options.arrow.color} onChange={(angle) => set('arrow', { angle })} />
      {color('arrow', 'color', t('A nyíl színe'))}
      {slider('arrow', 'length', t('Hosszúság'), 1, 8, 0.1)}
      {slider('arrow', 'thickness', t('Vastagság'), 2, 30, 1)}
    </>)}
    {shape('frame', t('Kiemelő keret'), Shapes, frameCode, <>
      <svg className="manim-shape-preview" viewBox="-70 -40 140 80" aria-hidden="true">
        <rect x={-frame.width * 5} y={-frame.height * 5} width={frame.width * 10} height={frame.height * 10} rx={corner * 10}
          stroke={frame.color} strokeWidth={frame.thickness / 3} fill={frame.filled ? frame.fill : 'none'} fillOpacity={frame.fillOpacity} />
      </svg>
      {slider('frame', 'width', t('Hosszúság'), 1, 13, 0.1)}
      {slider('frame', 'height', t('Magasság'), 0.5, 7, 0.1)}
      {slider('frame', 'radius', t('Lekerekítés'), 0, 3.5, 0.05)}
      {slider('frame', 'thickness', t('Vastagság'), 1, 30, 1)}
      {color('frame', 'color', t('A keret színe'))}
      {background('frame')}
    </>)}
    {shape('ellipse', t('Bekarikázás'), Shapes, ellipseCode, <>
      <svg className="manim-shape-preview" viewBox="-70 -40 140 80" aria-hidden="true">
        <ellipse rx={ellipse.width * 5} ry={ellipse.height * 5} stroke={ellipse.color} strokeWidth={ellipse.thickness / 3}
          fill={ellipse.filled ? ellipse.fill : 'none'} fillOpacity={ellipse.fillOpacity} />
      </svg>
      {slider('ellipse', 'width', t('Hosszúság'), 1, 13, 0.1)}
      {slider('ellipse', 'height', t('Magasság'), 0.5, 7, 0.1)}
      {slider('ellipse', 'thickness', t('Vastagság'), 1, 30, 1)}
      {color('ellipse', 'color', t('A vonal színe'))}
      {background('ellipse')}
    </>)}
    {shape('underline', t('Aláhúzás'), Shapes, underlineCode, <>
      {select('underline', 'style', t('Vonal típusa'), underlineStyles)}
      {slider('underline', 'length', t('Hosszúság'), 1, 13, 0.1)}
      {slider('underline', 'thickness', t('Vastagság'), 1, 30, 1)}
      {color('underline', 'color', t('A vonal színe'))}
    </>)}
    {shape('brace', t('Kapcsos zárójel'), Shapes, braceCode, <>
      {select('brace', 'direction', t('A csúcs iránya'), braceSides)}
      {slider('brace', 'length', t('Hosszúság'), 1, 7, 0.1)}
      <label className="field">{t('Felirat (elhagyható)')}
        <input value={options.brace.label} maxLength={80} onChange={(event) => set('brace', { label: event.target.value })} />
      </label>
      {color('brace', 'color', t('Szín'))}
    </>)}
    {shape('mark', t('Pipa és kereszt'), Shapes, markCode, <>
      {select('mark', 'kind', t('Jel'), marks)}
      {slider('mark', 'size', t('Méret'), 0.5, 6, 0.1)}
      {slider('mark', 'thickness', t('Vastagság'), 4, 40, 1)}
      {color('mark', 'color', t('Szín'))}
    </>)}
    {extensions('shape')}

    <h4>{t('Függvények')}</h4>
    {graph()}
    {analysis('tangent', 'Mozgó érintő', tangentSamples, tangentCode, (ui) => <>
      {ui.color('color', t('A görbe színe'))}
      {ui.color('line', t('Az érintő színe'))}
      {ui.color('point', t('A pont színe'))}
      {ui.check('slope', t('Meredekség kiírása'))}
      {ui.check('triangle', t('Meredekségi háromszög'))}
      {ui.check('normal', t('Normális egyenes'))}
      {ui.slider('seconds', t('A mozgás hossza (mp)'), 2, 15, 0.5)}
    </>)}
    {analysis('riemann', 'Riemann-összegek', riemannSamples, riemannCode, (ui) => <>
      {ui.select('method', t('Közelítés módja'), riemannMethods)}
      {ui.slider('count', t('Téglalapok száma az elején'), 2, 20, 1)}
      {ui.slider('refinements', t('Finomítások (megduplázás)'), 0, 4, 1)}
      {ui.color('line', t('A görbe színe'))}
      {ui.color('color', t('Téglalapok kezdőszíne'))}
      {ui.color('second', t('Téglalapok zárószíne'))}
      {ui.check('sum', t('Közelítő összeg kiírása'))}
    </>)}

    <h4>{t('2D és 3D térbeli alakzatok')}</h4>
    {shape('flat', t('2D alapformák'), Box, flatShapeCode, <>
      <div className="manim-shapes" role="radiogroup" aria-label={t('Alakzat')}>
        {Object.entries(flatShapes).map(([value, { label, points: outline }]) => <button type="button" role="radio" key={value}
          aria-checked={options.flat.shape === value} aria-label={t(label)} title={t(label)} onClick={() => set('flat', { shape: value })}>
          <svg viewBox="-17 -17 34 34" aria-hidden="true"><polygon points={points(outline, 10)} /></svg>
        </button>)}
      </div>
      {surface('flat')}
      {slider('flat', 'size', t('Méret'), 0.5, 2.5, 0.1)}
    </>)}
    {shape('solid', t('3D alapformák'), Box, solidShapeCode, <>
      <div className="manim-shapes manim-solids" role="radiogroup" aria-label={t('Alakzat')}>
        {Object.entries(solidShapes).map(([value, { label }]) => <button type="button" role="radio" key={value}
          aria-checked={options.solid.shape === value} onClick={() => set('solid', { shape: value })}>{t(label)}</button>)}
      </div>
      {surface('solid')}
      {slider('solid', 'size', t('Méret'), 0.5, 1.8, 0.1)}
      {check('solid', 'rotate', t('Forogjon a nézet'))}
    </>)}
    {extensions('space')}
  </section>;
}
