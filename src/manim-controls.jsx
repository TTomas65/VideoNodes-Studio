// The controls of the block library's settings panels.
import { useRef } from 'react';
import { formatNumber, t } from './i18n';
import { RangeInput } from './range-input';
import { latexSnippets } from './manim-formulas';

const short = (value) => formatNumber(value, { maximumFractionDigits: 2 });

/** The controls of one panel: `values` are its settings, `change` takes the ones that differ. */
export function controls(values, change) {
  return {
    change,
    area: (field, label) => <label className="field">{label}
      <textarea rows={3} value={values[field]} maxLength={600} spellCheck={false} onChange={(event) => change({ [field]: event.target.value })} />
    </label>,
    slider: (field, label, min, max, step, factor = 1, unit = '') => <label className="background-slider">
      <span>{label}<span>{short(values[field] * factor)}{unit}</span></span>
      <RangeInput min={min} max={max} step={step} value={values[field] * factor} aria-label={label}
        onChange={(event) => change({ [field]: Number(event.target.value) / factor })} />
    </label>,
    color: (field, label) => <label className="manim-color">
      <input type="color" value={values[field]} onChange={(event) => change({ [field]: event.target.value })} />
      <span>{label}</span>
    </label>,
    check: (field, label) => <label className="manim-check">
      <input type="checkbox" checked={values[field]} onChange={(event) => change({ [field]: event.target.checked })} />
      <span>{label}</span>
    </label>,
    select: (field, label, choices) => <label className="field">{label}
      <select value={values[field]} onChange={(event) => change({ [field]: event.target.value })}>
        {Object.entries(choices).map(([value, name]) => <option key={value} value={value}>{t(name)}</option>)}
      </select>
    </label>,
    number: (field, label) => <label className="field">{label}
      <input type="number" step="any" value={values[field]} onChange={(event) => change({ [field]: event.target.value })} />
    </label>,
    expression: (field, label) => <label className="field">{label}
      <input value={values[field]} spellCheck={false} maxLength={200} onChange={(event) => change({ [field]: event.target.value })} />
    </label>,
  };
}

/** Chooses one of the ready-made examples. */
export function SamplePicker({ label, samples, value, onChange }) {
  return <label className="field">{label}
    <select value={value} onChange={(event) => onChange(event.target.value, samples[event.target.value])}>
      {Object.entries(samples).map(([key, { name }]) => <option key={key} value={key}>{t(name)}</option>)}
    </select>
  </label>;
}

/** Buttons that put a piece of LaTeX where the cursor last was among the `data-latex` fields inside. */
export function LatexFields({ children }) {
  const last = useRef(null);
  const insert = (snippet) => {
    const field = last.current;
    if (!field?.isConnected) return;
    const { selectionStart: from, selectionEnd: to, value } = field;
    // React only notices a value set the way typing sets it.
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value.slice(0, from) + snippet + value.slice(to));
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
    field.setSelectionRange(from + snippet.length, from + snippet.length);
  };
  return <div className="manim-latex" onFocus={(event) => { if (event.target.dataset.latex) last.current = event.target; }}>
    <div className="manim-keys" role="toolbar" aria-label={t('LaTeX-elemek beszúrása')}>
      {latexSnippets.map(([name, snippet]) => <button type="button" key={name} title={snippet}
        onMouseDown={(event) => event.preventDefault()} onClick={() => insert(snippet)}>{name}</button>)}
    </div>
    {children}
  </div>;
}
