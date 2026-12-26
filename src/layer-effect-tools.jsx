import { ChevronDown, ChevronsLeft, ChevronsRight, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { audioFadeCurves } from './audio-timeline';
import { Seconds, Select } from './fields';
import { t } from './i18n';
import { isSoundClip } from './layer-composition';
import { canAnimateClip, clipEffectName, clipPhase, clipPhases, clipTransitions } from './layer-effects';
import { curveField, transitionFields, transitionOptions } from './transitions';

const audioIcons = { entrance: TrendingUp, exit: TrendingDown };
const videoIcons = { entrance: ChevronsRight, exit: ChevronsLeft };
const audioChoices = Object.fromEntries(Object.entries(audioFadeCurves).map(([id, { label }]) => [id, label]));
const secondsLabel = 'Effekt hossza';

export function ClipEffectMarker({ clip, phase, selected, onSelect }) {
  const effect = clipPhase(clip, phase);
  if (!effect) return null;
  const Icon = (isSoundClip(clip.kind) ? audioIcons : videoIcons)[phase];
  const label = t(clipEffectName(clip, phase));
  return <button type="button" className="layer-effect-marker" data-phase={phase} aria-pressed={selected}
    aria-label={t('{0} szerkesztése az idővonalon', label)} title={label}
    style={{ width: `${100 * effect.seconds / clip.duration}%` }}
    onPointerDown={(event) => event.stopPropagation()} onClick={onSelect}>
    <Icon size={12} aria-hidden="true" />
  </button>;
}

function EffectField({ field, value, onChange }) {
  const { label, choices, min, max, unit } = field;
  return <label className="mask-field">
    <span>{t(label)}{unit && <span>{unit.trim()}</span>}</span>
    {choices ? <Select value={value} onChange={(event) => onChange(event.target.value)}>
      {Object.entries(choices).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
    </Select> : <input key={value} type="number" min={min} max={max} step={1} defaultValue={value}
      onBlur={(event) => {
        const number = event.currentTarget.valueAsNumber;
        const next = Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : value;
        event.currentTarget.value = next;
        if (next !== value) onChange(next);
      }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />}
  </label>;
}

export function ClipEffectTools({ clip, activePhase, onOpen, onChange }) {
  if (!isSoundClip(clip?.kind) && !(clip && canAnimateClip(clip))) return null;
  const audio = isSoundClip(clip.kind);
  return clipPhases.map((phase) => {
    const Icon = (audio ? audioIcons : videoIcons)[phase];
    const effect = clipPhase(clip, phase);
    const open = activePhase === phase;
    const other = clipPhase(clip, phase === 'entrance' ? 'exit' : 'entrance');
    const max = clip.duration - (other?.seconds ?? 0);
    const min = Math.min(max, .01);
    const options = !audio && effect ? transitionOptions(effect.effect, effect.options) : null;
    return <div key={phase} className="layer-effect-tool">
      <button type="button" className="button mask-toggle" aria-expanded={open}
        data-applied={Boolean(effect)} onClick={() => onOpen(phase)}>
        <Icon size={16} aria-hidden="true" />{t(clipEffectName(clip, phase))}
        <ChevronDown className="mask-chevron" size={14} aria-hidden="true" />
      </button>
      {open && effect && <div className="mask-tool-controls">
        <label className="mask-field"><span>{t(secondsLabel)}</span>
          <Seconds label={t(secondsLabel)} value={Number(effect.seconds.toFixed(3))} min={min} max={max}
            onChange={(seconds) => {
              if (Math.abs(seconds - effect.seconds) >= .0005) onChange(phase, { ...effect, seconds });
            }} />
        </label>
        <EffectField field={audio ? { label: 'Időgörbe', choices: audioChoices } : { label: 'Effekt típusa', choices: clipTransitions }}
          value={effect.effect} onChange={(name) => onChange(phase, { seconds: effect.seconds, effect: name })} />
        {options && [curveField, ...transitionFields[effect.effect]].map((field) => <EffectField key={field.key}
          field={field} value={options[field.key]}
          onChange={(value) => onChange(phase, { ...effect, options: { ...options, [field.key]: value } })} />)}
        <button type="button" className="mask-control" onClick={() => onChange(phase, null)}>
          <Trash2 size={14} aria-hidden="true" />{t('Effekt eltávolítása')}
        </button>
      </div>}
    </div>;
  });
}
