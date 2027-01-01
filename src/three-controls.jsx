// The controls of an AI Three.js block: those its params() declares, its font, and how it is lit.
import { useEffect, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { formatNumber, t } from './i18n';
import { manimFontAccept, maxManimFonts, readManimFontFile } from './manim-fonts';
import { manimImageAccept, readManimImageFile } from './manim-images';
import { RangeInput } from './range-input';
import { describeThreeBlock, threeErrorText } from './three-runtime';
import { threeEnvironments } from './three-settings';

const short = (value) => formatNumber(value, { maximumFractionDigits: 2 });
const problemText = (issue) => issue.uiMessage ? t(issue.uiMessage) : issue.message;

/** What a block declares, asked from the renderer whenever its code changes. */
export function useThreeDescription(code, assets, width, height) {
  const [found, setFound] = useState({ code: null, controls: [], seeThrough: false, error: null });
  useEffect(() => {
    let current = true;
    if (!code) {
      setFound({ code, controls: [], seeThrough: false, error: null });
      return undefined;
    }
    // A short wait, so that a code being typed is not built at every key.
    const timer = setTimeout(() => {
      describeThreeBlock({ code, duration: 4 }, assets, width, height).then((info) => {
        if (current) setFound({ code, ...info, error: info.error ? threeErrorText(info.error) : null });
      }, (issue) => { if (current) setFound({ code, controls: [], seeThrough: false, error: problemText(issue) }); });
    }, 120);
    return () => { clearTimeout(timer); current = false; };
  }, [code, assets.fonts?.length, assets.images?.length]);
  // While the new code is looked at, the controls of the previous one stay.
  return { ...found, loading: found.code !== code };
}

function ImageControl({ label, value, images, onChange, onUpload }) {
  const input = useRef(null);
  const [error, setError] = useState(null);
  const chosen = images.find((image) => image.id === value);
  async function upload(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const image = await readManimImageFile(file);
      onUpload(image);
      onChange(image.id);
    } catch (issue) { setError(problemText(issue)); }
  }
  return <div className="three-image">
    <label className="field">{label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('Nincs kép')}</option>
        {images.map((image) => <option key={image.id} value={image.id}>{image.name || image.id}</option>)}
      </select>
    </label>
    {chosen && <img src={chosen.data} alt={chosen.name} />}
    <button type="button" className="button" onClick={() => input.current.click()}><Upload size={14} /> {t('Kép feltöltése')}</button>
    <input ref={input} type="file" hidden accept={manimImageAccept} onChange={upload} />
    {error && <p className="manim-error" role="alert">{error}</p>}
  </div>;
}

/** The controls a block declares. `values` are the ones changed by the user; `onChange` takes one of them. */
export function ThreeParams({ controls, values, images, onChange, onUpload }) {
  return controls.map((control) => {
    const own = values?.[control.key];
    const value = own !== undefined && typeof own === typeof control.initial ? own : control.initial;
    const change = (next) => onChange(control.key, next);
    const { key, type, label } = control;
    if (type === 'number') return <label className="background-slider" key={key}>
      <span>{label}<span>{short(value)}</span></span>
      <RangeInput min={control.min} max={control.max} step={control.step} value={value} aria-label={label}
        onChange={(event) => change(Number(event.target.value))} />
    </label>;
    if (type === 'check') return <label className="manim-check" key={key}>
      <input type="checkbox" checked={Boolean(value)} onChange={(event) => change(event.target.checked)} />
      <span>{label}</span>
    </label>;
    if (type === 'color') return <label className="manim-color" key={key}>
      <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'} onChange={(event) => change(event.target.value)} />
      <span>{label}</span>
    </label>;
    if (type === 'select') return <label className="field" key={key}>{label}
      <select value={value} onChange={(event) => change(typeof control.initial === 'number' ? Number(event.target.value) : event.target.value)}>
        {control.options.map(([option, name]) => <option key={option} value={option}>{name}</option>)}
      </select>
    </label>;
    if (type === 'image') return <ImageControl key={key} label={label} value={value} images={images} onChange={change} onUpload={onUpload} />;
    if (type === 'lines') return <label className="field" key={key}>{label}
      <textarea rows={Math.min(8, Math.max(2, String(value).split('\n').length + 1))} value={value} maxLength={2000}
        onChange={(event) => change(event.target.value)} />
    </label>;
    return <label className="field" key={key}>{label}
      <input value={value} maxLength={400} onChange={(event) => change(event.target.value)} />
    </label>;
  });
}

const builtinFonts = ['Inter', 'Poppins'];

export function ThreeFontField({ value, fonts, onChange, onUpload, onRemove }) {
  const input = useRef(null);
  const [error, setError] = useState(null);
  const own = [...new Set(fonts.map(({ family }) => family))];
  const unknown = value && !own.includes(value) && !builtinFonts.includes(value);

  async function upload(event) {
    const files = [...event.target.files];
    event.target.value = '';
    setError(null);
    try {
      for (const file of files) {
        if (fonts.length >= maxManimFonts) throw new Error(t('Legfeljebb {0} betűfájl tölthető fel.', maxManimFonts));
        onUpload(await readManimFontFile(file));
      }
    } catch (issue) { setError(problemText(issue)); }
  }

  return <div className="manim-font">
    <label className="field">{t('Betűtípus')}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Inter</option>
        <optgroup label={t('Beépített')}><option value="Poppins">Poppins</option></optgroup>
        {own.length > 0 && <optgroup label={t('Feltöltött')}>
          {own.map((family) => <option key={family} value={family}>{family}</option>)}
        </optgroup>}
        {unknown && <option value={value}>{value}</option>}
      </select>
    </label>
    <div className="manim-row">
      <button type="button" className="button" onClick={() => input.current.click()}><Upload size={14} /> {t('Betűfájl feltöltése')}</button>
      {own.includes(value) && <button type="button" className="button" onClick={() => onRemove(value)}>
        <Trash2 size={14} /> {t('Betűtípus eltávolítása')}</button>}
    </div>
    <input ref={input} type="file" hidden multiple accept={manimFontAccept} onChange={upload} />
    {error && <p className="manim-error" role="alert">{error}</p>}
  </div>;
}

/** What the user sets over the block's own stage() choices; `look` holds only what differs. */
export function ThreeLook({ look, seeThrough, onChange }) {
  const set = (key, value) => {
    const next = { ...look, [key]: value };
    if (value === undefined) delete next[key];
    onChange(Object.keys(next).length ? next : undefined);
  };
  const slider = (key, label, min, max, step, fallback) => <label className="background-slider">
    <span>{label}<span>{look?.[key] === undefined ? t('a blokk szerint') : short(look[key])}</span></span>
    <RangeInput min={min} max={max} step={step} value={look?.[key] ?? fallback} aria-label={label}
      onChange={(event) => set(key, Number(event.target.value))} />
  </label>;
  return <>
    <label className="field">{t('Környezet (tükröződések)')}
      <select value={look?.environment ?? ''} onChange={(event) => set('environment', event.target.value || undefined)}>
        <option value="">{t('A blokk beállítása szerint')}</option>
        {Object.entries(threeEnvironments).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
      </select>
    </label>
    {slider('exposure', t('Fényerő'), 0.2, 2.5, 0.05, 1)}
    {slider('bloom', t('Ragyogás'), 0, 2, 0.05, 0)}
    <label className="manim-check">
      <input type="checkbox" checked={look?.seeThrough ?? seeThrough} onChange={(event) => set('seeThrough', event.target.checked)} />
      <span>{t('Az üveg törje meg az alatta lévő rétegeket')}</span>
    </label>
    <button type="button" className="button" disabled={!look} onClick={() => onChange(undefined)}>{t('Kinézet a blokk szerint')}</button>
  </>;
}
