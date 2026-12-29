// The content settings of the selected block: those it was made from, or, for other code,
// the ones found in the code itself.
import { useEffect, useMemo, useRef, useState } from 'react';
import { History } from 'lucide-react';
import { formatNumber, t } from './i18n';
import { analyzeParams, lineTitle, paramLabel, setParam } from './manim-params';
import PresetPanel from './manim-preset-panels';
import { codeHash, presetCode, presetValues } from './manim-presets';
import { RangeInput } from './range-input';

// A changed block is recorded again, so a change is passed on when the hand has stopped.
const delay = 450;

/** `apply` calls its argument after a pause; the last one still runs if the panel goes away. */
function useLater() {
  const held = useRef({ timer: null, run: null });
  const flush = () => {
    const { timer, run } = held.current;
    held.current = { timer: null, run: null };
    clearTimeout(timer);
    run?.();
  };
  useEffect(() => flush, []);
  const later = (run) => {
    clearTimeout(held.current.timer);
    held.current = { run, timer: setTimeout(flush, delay) };
  };
  later.cancel = () => {
    clearTimeout(held.current.timer);
    held.current = { timer: null, run: null };
  };
  return later;
}

/** Back to what the block was before the controls changed it. */
function Restore({ block, later, onRestore }) {
  if (!block.original || block.original.code === block.code) return null;
  return <button type="button" className="button manim-restore" onClick={() => { later.cancel(); onRestore(); }}>
    <History size={14} /> {t('Módosítás előtti állapot visszaállítása')}</button>;
}

/** For a block made by the library; `onApply` gets its new code, settings and picture. */
export function PresetSettings({ block, fonts, images, onUploadFont, onRemoveFont, onApply, onRestore }) {
  const { kind } = block.preset;
  const [values, setValues] = useState(() => block.preset.values);
  const [picture, setPicture] = useState(null);
  const applied = useRef(block.preset.of);
  const later = useLater();
  // Settings changed from outside (another block's copy, the AI) replace what is shown.
  useEffect(() => {
    if (block.preset.of === applied.current) return;
    applied.current = block.preset.of;
    setValues(block.preset.values);
  }, [block.preset.of]);
  const image = picture ?? images.find((item) => item.id === values.imageId) ?? null;

  const change = (part, chosen = image) => {
    const next = presetValues(kind, { ...values, ...part });
    setValues(next);
    const code = presetCode(kind, next, chosen);
    if (code === null) return;
    later(() => {
      applied.current = codeHash(code);
      onApply({ code, preset: { kind, values: next, of: applied.current }, ...(next.font !== undefined && { font: next.font }) },
        kind === 'picture' ? chosen : null);
    });
  };

  return <details className="manim-preset" open>
    <summary>{t('Tartalom beállításai')}</summary>
    <Restore block={block} later={later} onRestore={onRestore} />
    <div className="manim-config"><PresetPanel kind={kind} values={values} change={(part) => change(part)} fonts={fonts} onUploadFont={onUploadFont}
      onRemoveFont={onRemoveFont} image={image}
      onImage={(next) => { setPicture(next); change({ imageId: next.id }, next); }} /></div>
  </details>;
}

/** Controls made from the code: each one rewrites its own piece of it. */
export function CodeSettings({ block, onApply, onRestore }) {
  const [code, setCode] = useState(block.code);
  const applied = useRef(block.code);
  // Slider ranges stay as first seen, so that a slider does not rescale under the pointer.
  const ranges = useRef(new Map());
  const later = useLater();
  useEffect(() => {
    if (block.code === applied.current) return;
    applied.current = block.code;
    ranges.current.clear();
    setCode(block.code);
  }, [block.code]);
  const params = useMemo(() => analyzeParams(code), [code]);

  const change = (param, value) => {
    const next = setParam(code, param, value);
    setCode(next);
    later(() => {
      applied.current = next;
      onApply(next);
    });
  };

  const control = (param, index) => {
    const label = `${t(paramLabel(param))}${param.index ? ` ${param.index}.` : ''}`;
    if (param.kind === 'color') {
      return <label className="manim-color" key={index}>
        <input type="color" value={param.value} onChange={(event) => change(param, event.target.value)} />
        <span>{label}</span>
      </label>;
    }
    if (param.kind === 'bool') {
      return <label className="manim-check" key={index}>
        <input type="checkbox" checked={param.value} onChange={(event) => change(param, event.target.checked)} />
        <span>{label}</span>
      </label>;
    }
    if (param.kind === 'choice') {
      return <label className="field" key={index}>{label}
        <select value={param.value} onChange={(event) => change(param, event.target.value)}>
          {Object.entries(param.choices).map(([value, name]) => <option key={value} value={value}>{t(name)}</option>)}
        </select>
      </label>;
    }
    if (param.kind === 'text') {
      return <label className="field" key={index}>{label}
        <textarea rows={Math.min(4, param.value.split('\n').length + (param.value.length > 28 ? 1 : 0))} value={param.value}
          maxLength={600} spellCheck={false} onChange={(event) => change(param, event.target.value)} />
      </label>;
    }
    if (!ranges.current.has(index)) ranges.current.set(index, [param.min, param.max, param.step]);
    const [min, max, step] = ranges.current.get(index);
    return <label className="background-slider" key={index}>
      <span>{label}<span>{formatNumber(param.value, { maximumFractionDigits: 2 })}</span></span>
      <RangeInput min={Math.min(min, param.value)} max={Math.max(max, param.value)} step={step} value={param.value} aria-label={label}
        onChange={(event) => change(param, Number(event.target.value))} />
    </label>;
  };

  if (!params.length) return <p className="library-note">{t('Ebben a kódban nem találtam állítható értéket.')}</p>;
  const lines = [...new Set(params.map((param) => param.line))];
  return <details className="manim-preset" open>
    <summary>{t('Tartalom beállításai')}</summary>
    <Restore block={block} later={later} onRestore={onRestore} />
    <div className="manim-config">{lines.map((line) => <fieldset className="manim-params" key={line}>
      <legend>{t('{0}. sor', line + 1)} · {lineTitle(code, line)}</legend>
      {params.map((param, index) => param.line === line && control(param, index))}
    </fieldset>)}</div>
  </details>;
}
