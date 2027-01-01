// The sound effect generator: pick a family, roll a variant, tune it and put it on the timeline.
// No AI and no network is involved.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dices, Play, Plus, RotateCcw, Save, Shuffle, Square, Wand2, X } from 'lucide-react';
import { formatNumber, t } from './i18n';
import { RangeInput } from './range-input';
import { generatorCode, generatorDefaults, generatorKinds, mutateSound } from './sound-generator';
import { localizedThreeCode } from './three-blocks';
import { renderSound, soundErrorText } from './three-sound-render';
import './sfx.css';

const groups = [
  ['Alapok', ['wave', 'toneLevel', 'from', 'to', 'shape', 'voices']],
  ['Burkológörbe', ['attack', 'release', 'punch']],
  ['Moduláció', ['vibrato', 'vibratoRate', 'jump', 'jumpAt', 'repeat', 'fm', 'fmRatio']],
  ['Zaj és szűrő', ['noise', 'color', 'filter', 'cutoff', 'cutoffEnd', 'q']],
  ['Effektek és tér', ['drive', 'echo', 'echoTime', 'reverb', 'reverbDecay', 'panFrom', 'panTo']],
];
// Pitches are heard by ratio: their sliders move evenly in octaves.
const octaves = new Set(['from', 'to', 'cutoff', 'cutoffEnd']);
const short = (value) => formatNumber(value, { maximumFractionDigits: 3 });

function Control({ control, value, onChange }) {
  const { key, label, min, max, step, options, type } = control;
  if (type === 'select') return <label className="field">{label}
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map(([option, name]) => <option key={option} value={option}>{name}</option>)}
    </select>
  </label>;
  const even = octaves.has(key);
  return <label className="background-slider">
    <span>{label}<span>{short(value)}</span></span>
    <RangeInput aria-label={label} min={even ? 0 : min} max={even ? 1000 : max} step={even ? 1 : step}
      value={even ? Math.round(1000 * Math.log(value / min) / Math.log(max / min)) : value}
      onChange={(event) => onChange(even ? Math.round(min * (max / min) ** (Number(event.target.value) / 1000)) : Number(event.target.value))} />
  </label>;
}

// The wave of the sound, drawn from the file that is heard.
function Wave({ blob }) {
  const canvas = useRef(null);
  useEffect(() => {
    if (!blob) return undefined;
    let current = true;
    blob.arrayBuffer().then((bytes) => {
      if (!current) return;
      // The synthesiser's own 16 bit stereo WAV: no decoder is needed.
      const samples = new Int16Array(bytes, 44);
      const { width, height } = canvas.current;
      const context = canvas.current.getContext('2d');
      context.clearRect(0, 0, width, height);
      context.fillStyle = '#e8c27a';
      for (let x = 0; x < width; x++) {
        const from = Math.floor(x / width * samples.length);
        const to = Math.max(from + 1, Math.floor((x + 1) / width * samples.length));
        let low = 0, high = 0;
        for (let i = from; i < to; i++) {
          low = Math.min(low, samples[i]);
          high = Math.max(high, samples[i]);
        }
        context.fillRect(x, height / 2 - high / 32768 * height / 2, 1, Math.max(1, (high - low) / 32768 * height / 2));
      }
    });
    return () => { current = false; };
  }, [blob]);
  return <canvas ref={canvas} className="sfx-generator-wave" width={640} height={110} aria-label={t('A hang hullámformája')} />;
}

/**
 * `initial` is the block being edited ({name, values, duration}), if any. `onAdd` puts a new block
 * on the timeline, `onUpdate` rewrites the edited one, `onSave` keeps the block in the user's saves.
 */
export default function SoundGeneratorDialog({ initial, onAdd, onUpdate, onSave, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const [code] = useState(() => localizedThreeCode(generatorCode));
  const [values, setValues] = useState(() => ({ ...generatorDefaults, ...initial?.values }));
  const [duration, setDuration] = useState(() => initial?.duration ?? 0.5);
  const [name, setName] = useState(() => initial?.name ?? '');
  const [kind, setKind] = useState(null);
  const [result, setResult] = useState({ blob: null, controls: [], error: null });
  const [auto, setAuto] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [added, setAdded] = useState(0);
  const player = useRef(null);
  // Nothing is played until the user has changed something.
  const touched = useRef(false);

  const stop = () => {
    player.current?.audio.pause();
    if (player.current) URL.revokeObjectURL(player.current.url);
    player.current = null;
    setPlaying(false);
  };
  const play = (blob) => {
    stop();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    player.current = { audio, url };
    audio.onended = stop;
    setPlaying(true);
    audio.play().catch(() => stop());
  };

  useEffect(() => { dialog.current.showModal(); return stop; }, []);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      renderSound({ code, values, duration }).then(({ blob, controls, error }) => {
        if (!current) return;
        setResult({ blob, controls, error: error ? soundErrorText(error) : null });
        if (auto && touched.current) play(blob);
      }, (issue) => { if (current) setResult((old) => ({ ...old, error: issue.uiMessage ? t(issue.uiMessage) : issue.message })); });
    }, 130);
    return () => { current = false; clearTimeout(timer); };
  }, [values, duration]);

  const controls = useMemo(() => new Map(result.controls.map((control) => [control.key, control])), [result.controls]);
  const change = (next) => {
    touched.current = true;
    setValues(next);
  };
  const roll = (made) => {
    touched.current = true;
    setKind(made.key);
    const next = made.make();
    setValues({ ...generatorDefaults, ...next.values });
    setDuration(next.duration);
    if (!initial) setName(t(made.name));
  };
  const block = () => ({ name: name.trim() || t('Generált hang'), code, values, duration });
  const family = generatorKinds.find((item) => item.key === kind);

  return createPortal(<dialog ref={dialog} className="backup-dialog sfx-generator" aria-labelledby={heading}
    onClose={(event) => { event.stopPropagation(); onClose(); }} onCancel={(event) => event.stopPropagation()}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header>
      <Wand2 size={18} /><h2 id={heading}>{t('Hangeffekt-generátor')}</h2>
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={() => dialog.current.close()}><X size={17} /></button>
    </header>
    <div className="sfx-generator-body">
      <aside>
        <p className="library-note">{t('Válassz fajtát: minden kattintás egy új változatot készít. AI nem kell hozzá.')}</p>
        <div className="sfx-generator-kinds">
          {generatorKinds.map((item) => <button type="button" className="button" key={item.key} aria-pressed={kind === item.key}
            onClick={() => roll(item)}>{item.key === 'random' && <Dices size={13} />}{t(item.name)}</button>)}
        </div>
        <button type="button" className="button" disabled={!family} onClick={() => roll(family)}>
          <Dices size={14} /> {t('Új változat')}</button>
        <button type="button" className="button" onClick={() => change(mutateSound(values))}>
          <Shuffle size={14} /> {t('Kicsit más')}</button>
        <button type="button" className="button" onClick={() => { change({ ...generatorDefaults }); setDuration(0.5); setKind(null); }}>
          <RotateCcw size={14} /> {t('Alaphelyzet')}</button>
      </aside>
      <div className="sfx-generator-main">
        <Wave blob={result.blob} />
        <div className="manim-row">
          <button type="button" className="button primary" disabled={!result.blob} onClick={() => playing ? stop() : play(result.blob)}>
            {playing ? <Square size={14} /> : <Play size={14} />} {t(playing ? 'Leállítás' : 'Lejátszás')}</button>
          <label className="manim-check"><input type="checkbox" checked={auto} onChange={(event) => setAuto(event.target.checked)} />
            <span>{t('Változtatáskor lejátszás')}</span></label>
        </div>
        {result.error && <p className="manim-error" role="alert">{result.error}</p>}
        <div className="manim-row">
          <label className="field">{t('Név')}
            <input value={name} maxLength={64} placeholder={t('Generált hang')} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="background-slider">
            <span>{t('Hossz (mp)')}<span>{short(duration)}</span></span>
            <RangeInput aria-label={t('Hossz (mp)')} min={0.05} max={12} step={0.05} value={duration}
              onChange={(event) => { touched.current = true; setDuration(Number(event.target.value)); }} />
          </label>
        </div>
        {groups.map(([title, keys], index) => <details className="manim-preset" key={title} open={index < 2}>
          <summary>{t(title)}</summary>
          <div className="sfx-generator-controls">
            {keys.map((key) => controls.get(key) && <Control key={key} control={controls.get(key)} value={values[key]}
              onChange={(value) => change({ ...values, [key]: value })} />)}
          </div>
        </details>)}
      </div>
    </div>
    <footer>
      <span role="status">{added > 0 && t('{0} blokk került az idővonalra.', added)}</span>
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t('Bezárás')}</button>
      <button type="button" className="button" disabled={Boolean(result.error)} onClick={() => onSave(block())}>
        <Save size={14} /> {t('Mentés a blokktárba')}</button>
      {onUpdate && <button type="button" className="button primary" disabled={Boolean(result.error)}
        onClick={() => { onUpdate(block()); dialog.current.close(); }}><Wand2 size={14} /> {t('Blokk frissítése')}</button>}
      <button type="button" className={onUpdate ? 'button' : 'button primary'} disabled={Boolean(result.error)}
        onClick={() => { if (onAdd(block())) setAdded((count) => count + 1); }}>
        <Plus size={14} /> {t('Hozzáadás az idővonalhoz')}</button>
    </footer>
  </dialog>, document.body);
}
