// The settings of every kind of library block: shown in the library before a block is added,
// and in the block inspector afterwards.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Upload, X } from 'lucide-react';
import { t } from './i18n';
import { bulletMarkers, lowerPanels, textEffects } from './manim-captions';
import { controls, LatexFields, SamplePicker } from './manim-controls';
import { extensionPanels } from './manim-extension-rows';
import ManimFontField from './manim-font-field';
import { derivationModes, derivationSamples, formulaEffects, formulaSamples } from './manim-formulas';
import { graphKinds, graphSamples, riemannMethods, riemannSamples, tangentSamples } from './manim-graphs';
import { manimImageAccept, readManimImageFile } from './manim-images';
import { pictureEffects, pictureExits } from './manim-picture';
import { flatShapes, shapeStyles, solidShapes } from './manim-shapes';

const textAligns = { left: 'Balra', center: 'Középre', right: 'Jobbra' };
const positions = { bottom: 'Alul', top: 'Felül' };
const maxSteps = 8;

const braceSides = { down: 'Lefelé', up: 'Felfelé', left: 'Balra', right: 'Jobbra' };
const underlineStyles = { straight: 'Egyenes', double: 'Dupla', wavy: 'Hullámos' };
const marks = { check: 'Pipa', cross: 'Kereszt' };

const points = (list, scale) => list.map(([x, y]) => `${x * scale},${-y * scale}`).join(' ');

/** How the block leaves: the effect and, unless there is none, its length. */
export function ExitFields({ effect, time, onChange }) {
  const ui = controls({ time }, ({ time: next }) => onChange({ effect, time: next }));
  return <>
    <label className="field">{t('Eltűnés effektje')}
      <select value={effect} onChange={(event) => onChange({ effect: event.target.value, time })}>
        {Object.entries(pictureExits).map(([value, name]) => <option key={value} value={value}>{t(name)}</option>)}
      </select>
    </label>
    {effect !== 'none' && ui.slider('time', t('Az eltűnés hossza (mp)'), 0.2, 5, 0.1)}
  </>;
}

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

/** `values` are all the settings of the kind, `change` takes the ones that differ. */
export default function PresetPanel({ kind, values, change, fonts, onUploadFont, onRemoveFont, image, onImage }) {
  const [imageError, setImageError] = useState(null);
  const ui = controls(values, change);
  const { slider, color, check, select } = ui;

  const caption = (label, sizes, extra) => <>
    <label className="field">{t(label)}
      <textarea rows={4} value={values.text} maxLength={1000} spellCheck={false}
        onChange={(event) => change({ text: event.target.value })} />
    </label>
    {select('effect', t('Megjelenítés módja'), textEffects)}
    {color('color', t('Betűszín'))}
    <ManimFontField value={values.font} fonts={fonts} onChange={(font) => change({ font })}
      onUpload={(font) => { onUploadFont(font); change({ font: font.family }); }}
      onRemove={(family) => { onRemoveFont(family); change({ font: '' }); }} />
    {slider('size', t('Betűméret'), ...sizes, 1)}
    {extra}
    {slider('hold', t('Kitartás a végén (mp)'), 0, 10, 0.5)}
  </>;

  const background = () => <>
    {check('filled', t('Legyen háttere'))}
    {values.filled && <>
      {color('fill', t('Háttér színe'))}
      {slider('fillOpacity', t('Háttér átlátszatlansága'), 0, 100, 1, 100, '%')}
    </>}
  </>;

  const surface = () => {
    const { style, color: main, second, edge, opacity } = values;
    return <>
      {select('style', t('Megjelenítés módja'), shapeStyles)}
      {color('edge', t('Élek színe'))}
      {style !== 'edges' && <>
        {color('color', t(style === 'checker' ? 'Első négyzetszín' : 'Felület színe'))}
        {style === 'checker' && color('second', t('Második négyzetszín'))}
        {slider('opacity', t('Felület átlátszatlansága'), 5, 100, 1, 100, '%')}
      </>}
      <span className="manim-swatch" aria-hidden="true" style={{
        borderColor: edge, opacity: style === 'edges' ? 1 : Math.max(0.2, opacity),
        background: style === 'edges' ? 'transparent' : style === 'faces' ? main
          : `repeating-conic-gradient(${main} 0% 25%, ${second} 0% 50%) 0 0 / 16px 16px`,
      }} />
    </>;
  };

  // Tangent and Riemann sums share how a function is chosen.
  const analysis = (samples, extra) => <>
    <SamplePicker label={t('Mintafüggvény')} samples={samples} value={values.sample}
      onChange={(sample, { name: _, ...fields }) => change({ sample, ...fields })} />
    {ui.expression('expr', 'f(x) =')}
    <div className="manim-row">{ui.number('from', t('x-től'))}{ui.number('to', t('x-ig'))}</div>
    {extra}
  </>;

  if (extensionPanels[kind]) return extensionPanels[kind].settings(values, ui);
  if (kind === 'title') {
    return caption('A címfelirat szövege', [32, 120], <>
      {check('underline', t('Aláhúzás'))}
      {values.underline && color('underlineColor', t('Aláhúzás színe'))}
    </>);
  }
  if (kind === 'textbox') return caption('A szövegmező szövege', [20, 80], select('align', t('Igazítás'), textAligns));
  if (kind === 'bullets') {
    return caption('Felsorolás (soronként egy elem)', [20, 80], select('marker', t('Felsorolásjel'), bulletMarkers));
  }
  if (kind === 'lower') {
    return caption('Az alsó felirat szövege', [20, 70], <>
      {select('position', t('Elhelyezés'), positions)}
      {select('align', t('Igazítás'), textAligns)}
      {select('panel', t('A háttér stílusa'), lowerPanels)}
      {(values.panel === 'box' || values.panel === 'bar') && <>
        {color('panelColor', t('Háttér színe'))}
        {slider('panelOpacity', t('Háttér átlátszatlansága'), 0, 100, 1, 100, '%')}
      </>}
      {values.panel !== 'none' && color('accent', t('Díszítő szín'))}
      {values.panel === 'box' && slider('radius', t('Lekerekítés'), 0, 0.8, 0.05)}
    </>);
  }
  if (kind === 'picture') {
    const upload = async (file) => {
      setImageError(null);
      try { onImage(await readManimImageFile(file)); }
      catch (issue) { setImageError(issue.uiMessage ?? issue.message); }
    };
    return <>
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
      {slider('size', t('Méret a képhez képest'), 10, 100, 1, 100, '%')}
      {select('enter', t('Megjelenés effektje'), pictureEffects)}
      {values.enter !== 'none' && slider('enterTime', t('A megjelenés hossza (mp)'), 0.2, 5, 0.1)}
      {slider('hold', t('A kép kitartása (mp)'), 0.5, 30, 0.5)}
      {select('exit', t('Eltűnés effektje'), pictureExits)}
      {values.exit !== 'none' && slider('exitTime', t('Az eltűnés hossza (mp)'), 0.2, 5, 0.1)}
      {slider('opacity', t('Átlátszatlanság'), 5, 100, 1, 100, '%')}
      {slider('rx', t('Forgatás X tengely körül'), -75, 75, 1, 1, '°')}
      {slider('ry', t('Forgatás Y tengely körül'), -75, 75, 1, 1, '°')}
      {slider('rz', t('Forgatás Z tengely körül'), -180, 180, 1, 1, '°')}
      {check('border', t('Keret a kép körül'))}
      {values.border && <>
        {color('borderColor', t('A keret színe'))}
        {slider('borderWidth', t('A keret vastagsága'), 1, 30, 1)}
      </>}
    </>;
  }
  if (kind === 'formula') {
    return <>
      <SamplePicker label={t('Mintaképlet')} samples={formulaSamples} value={values.sample}
        onChange={(sample) => change({ sample, latex: undefined })} />
      <LatexFields>
        <label className="field">{t('LaTeX-képlet')}
          <textarea rows={3} data-latex value={values.latex} maxLength={1000} spellCheck={false}
            onChange={(event) => change({ latex: event.target.value })} />
        </label>
      </LatexFields>
      {select('effect', t('Megjelenítés módja'), formulaEffects)}
      {color('color', t('Képlet színe'))}
      {slider('size', t('Méret'), 50, 300, 10, 100, '%')}
      {check('boxed', t('Keret a képlet köré'))}
      {values.boxed && color('boxColor', t('A keret színe'))}
      {slider('hold', t('Kitartás a végén (mp)'), 0, 10, 0.5)}
    </>;
  }
  if (kind === 'derivation') {
    const { steps } = values;
    const setSteps = (next) => change({ steps: next });
    const edit = (index, part) => setSteps(steps.map((step, at) => at === index ? { ...step, ...part } : step));
    const move = (index, by) => {
      const next = [...steps];
      next.splice(index + by, 0, ...next.splice(index, 1));
      setSteps(next);
    };
    return <>
        <SamplePicker label={t('Mintalevezetés')} samples={derivationSamples} value={values.sample}
          onChange={(sample) => change({ sample, steps: undefined })} />
        <LatexFields>
          <ol className="manim-steps">{steps.map((step, index) => <li key={index}>
            <div>
              <strong>{t('{0}. lépés', index + 1)}</strong>
              <button type="button" className="icon-button" aria-label={t('{0}. lépés feljebb', index + 1)} disabled={!index}
                onClick={() => move(index, -1)}><ArrowUp size={13} /></button>
              <button type="button" className="icon-button" aria-label={t('{0}. lépés lejjebb', index + 1)} disabled={index === steps.length - 1}
                onClick={() => move(index, 1)}><ArrowDown size={13} /></button>
              <button type="button" className="icon-button" aria-label={t('{0}. lépés törlése', index + 1)} disabled={steps.length < 2}
                onClick={() => setSteps(steps.filter((_, at) => at !== index))}><X size={13} /></button>
            </div>
            <input data-latex value={step.latex} maxLength={300} spellCheck={false} aria-label={t('{0}. lépés képlete', index + 1)}
              placeholder="LaTeX" onChange={(event) => edit(index, { latex: event.target.value })} />
            <input className="manim-note" value={step.note} maxLength={80} aria-label={t('{0}. lépés magyarázata', index + 1)}
              placeholder={t('Magyarázat (elhagyható)')} onChange={(event) => edit(index, { note: event.target.value })} />
          </li>)}</ol>
        </LatexFields>
        <button type="button" className="button" disabled={steps.length >= maxSteps}
          onClick={() => setSteps([...steps, { latex: steps.at(-1).latex, note: '' }])}><Plus size={13} /> {t('Új lépés')}</button>
        {select('mode', t('Megjelenítés módja'), derivationModes)}
        {color('color', t('Képletek színe'))}
        {color('resultColor', t('Végeredmény színe'))}
        {color('noteColor', t('Magyarázat színe'))}
        {check('boxed', t('Végeredmény bekeretezése'))}
        {slider('size', t('Méret'), 50, 250, 10, 100, '%')}
        {slider('pause', t('Szünet a lépések között (mp)'), 0.2, 5, 0.1)}
    </>;
  }
  if (kind === 'graph') {
    const { kind: type } = values;
    const pick = (next, sample) => {
      const { name: _, ...fields } = graphSamples[next][sample];
      change({ kind: next, sample, ...fields });
    };
    return <>
      <label className="field">{t('Típus')}
        <select value={type} onChange={(event) => pick(event.target.value, Object.keys(graphSamples[event.target.value])[0])}>
          {Object.entries(graphKinds).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </select>
      </label>
      <SamplePicker label={t('Mintafüggvény')} samples={graphSamples[type]} value={values.sample} onChange={(sample) => pick(type, sample)} />
      {type === 'curve' && <>
        {ui.expression('expr', 'f(x) =')}
        <div className="manim-row">{ui.number('from', t('x-től'))}{ui.number('to', t('x-ig'))}</div>
        {color('color', t('A görbe színe'))}
        {slider('thickness', t('Vastagság'), 1, 14, 1)}
        {check('label', t('Képlet felirata'))}
        {check('grid', t('Rácsvonalak'))}
        {check('area', t('Görbe alatti terület'))}
        {values.area && color('areaColor', t('Terület színe'))}
      </>}
      {type === 'surface' && <>
        {ui.expression('expr', 'z = f(x, y) =')}
        {slider('range', t('Értelmezési tartomány (±)'), 1, 6, 0.5)}
        {color('color', t('Első négyzetszín'))}
        {color('second', t('Második négyzetszín'))}
        {slider('opacity', t('Felület átlátszatlansága'), 10, 100, 1, 100, '%')}
        {slider('detail', t('Felbontás'), 10, 45, 1)}
      </>}
      {type === 'space' && <>
        {ui.expression('x', 'x(t) =')}
        {ui.expression('y', 'y(t) =')}
        {ui.expression('z', 'z(t) =')}
        <div className="manim-row">{ui.number('from', t('t-től (·π)'))}{ui.number('to', t('t-ig (·π)'))}</div>
        {color('color', t('A görbe színe'))}
        {slider('thickness', t('Vastagság'), 1, 14, 1)}
      </>}
      {type !== 'curve' && <>
        {check('axes', t('Tengelyek'))}
        {check('rotate', t('Forogjon a nézet'))}
      </>}
    </>;
  }
  if (kind === 'tangent') {
    return analysis(tangentSamples, <>
      {color('color', t('A görbe színe'))}
      {color('line', t('Az érintő színe'))}
      {color('point', t('A pont színe'))}
      {check('slope', t('Meredekség kiírása'))}
      {check('triangle', t('Meredekségi háromszög'))}
      {check('normal', t('Normális egyenes'))}
      {slider('seconds', t('A mozgás hossza (mp)'), 2, 15, 0.5)}
    </>);
  }
  if (kind === 'riemann') {
    return analysis(riemannSamples, <>
      {select('method', t('Közelítés módja'), riemannMethods)}
      {slider('count', t('Téglalapok száma az elején'), 2, 20, 1)}
      {slider('refinements', t('Finomítások (megduplázás)'), 0, 4, 1)}
      {color('line', t('A görbe színe'))}
      {color('color', t('Téglalapok kezdőszíne'))}
      {color('second', t('Téglalapok zárószíne'))}
      {check('sum', t('Közelítő összeg kiírása'))}
    </>);
  }
  if (kind === 'arrow') {
    return <>
      <AngleDial value={values.angle} color={values.color} onChange={(angle) => change({ angle })} />
      {color('color', t('A nyíl színe'))}
      {slider('length', t('Hosszúság'), 1, 8, 0.1)}
      {slider('thickness', t('Vastagság'), 2, 30, 1)}
    </>;
  }
  if (kind === 'frame') {
    const corner = Math.min(values.radius, values.width / 2, values.height / 2);
    return <>
      <svg className="manim-shape-preview" viewBox="-70 -40 140 80" aria-hidden="true">
        <rect x={-values.width * 5} y={-values.height * 5} width={values.width * 10} height={values.height * 10} rx={corner * 10}
          stroke={values.color} strokeWidth={values.thickness / 3} fill={values.filled ? values.fill : 'none'} fillOpacity={values.fillOpacity} />
      </svg>
      {slider('width', t('Hosszúság'), 1, 13, 0.1)}
      {slider('height', t('Magasság'), 0.5, 7, 0.1)}
      {slider('radius', t('Lekerekítés'), 0, 3.5, 0.05)}
      {slider('thickness', t('Vastagság'), 1, 30, 1)}
      {color('color', t('A keret színe'))}
      {background()}
    </>;
  }
  if (kind === 'ellipse') {
    return <>
      <svg className="manim-shape-preview" viewBox="-70 -40 140 80" aria-hidden="true">
        <ellipse rx={values.width * 5} ry={values.height * 5} stroke={values.color} strokeWidth={values.thickness / 3}
          fill={values.filled ? values.fill : 'none'} fillOpacity={values.fillOpacity} />
      </svg>
      {slider('width', t('Hosszúság'), 1, 13, 0.1)}
      {slider('height', t('Magasság'), 0.5, 7, 0.1)}
      {slider('thickness', t('Vastagság'), 1, 30, 1)}
      {color('color', t('A vonal színe'))}
      {background()}
    </>;
  }
  if (kind === 'underline') {
    return <>
      {select('style', t('Vonal típusa'), underlineStyles)}
      {slider('length', t('Hosszúság'), 1, 13, 0.1)}
      {slider('thickness', t('Vastagság'), 1, 30, 1)}
      {color('color', t('A vonal színe'))}
    </>;
  }
  if (kind === 'brace') {
    return <>
      {select('direction', t('A csúcs iránya'), braceSides)}
      {slider('length', t('Hosszúság'), 1, 7, 0.1)}
      <label className="field">{t('Felirat (elhagyható)')}
        <input value={values.label} maxLength={80} onChange={(event) => change({ label: event.target.value })} />
      </label>
      {color('color', t('Szín'))}
    </>;
  }
  if (kind === 'mark') {
    return <>
      {select('kind', t('Jel'), marks)}
      {slider('size', t('Méret'), 0.5, 6, 0.1)}
      {slider('thickness', t('Vastagság'), 4, 40, 1)}
      {color('color', t('Szín'))}
    </>;
  }
  if (kind === 'flat') {
    return <>
      <div className="manim-shapes" role="radiogroup" aria-label={t('Alakzat')}>
        {Object.entries(flatShapes).map(([value, { label, points: outline }]) => <button type="button" role="radio" key={value}
          aria-checked={values.shape === value} aria-label={t(label)} title={t(label)} onClick={() => change({ shape: value })}>
          <svg viewBox="-17 -17 34 34" aria-hidden="true"><polygon points={points(outline, 10)} /></svg>
        </button>)}
      </div>
      {surface()}
      {slider('size', t('Méret'), 0.5, 2.5, 0.1)}
    </>;
  }
  if (kind === 'solid') {
    return <>
      <div className="manim-shapes manim-solids" role="radiogroup" aria-label={t('Alakzat')}>
        {Object.entries(solidShapes).map(([value, { label }]) => <button type="button" role="radio" key={value}
          aria-checked={values.shape === value} onClick={() => change({ shape: value })}>{t(label)}</button>)}
      </div>
      {surface()}
      {slider('size', t('Méret'), 0.5, 1.8, 0.1)}
      {check('rotate', t('Forogjon a nézet'))}
    </>;
  }
  return null;
}
