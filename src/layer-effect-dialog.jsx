import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Aperture, CloudRain, Droplets, Layers3, Move, ScanLine, Triangle, Waves, X } from 'lucide-react';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { Color, Select } from './fields';
import { formatNumber, t } from './i18n';
import { defaultLayerEffect, layerEffectArea, layerEffectOptions, layerEffects, readLayerEffect } from './layer-effect-settings';
import { drawLayerEffect, paintLayerEffectSample } from './layer-effect-render';
import { PlaybackButtons, usePlayback } from './playback';
import { Preview } from './preview';
import { RangeInput } from './range-input';
import { makeTimeline } from './timeline';
import './layer-effect.css';

const icons = { striped: ScanLine, liquid: Droplets, warp: Waves, frost: Layers3, prism: Triangle, ripples: Aperture, rain: CloudRain };

function EffectIcon({ effect, source }) {
  const image = useRef(null);
  const Icon = icons[effect];
  useEffect(() => {
    const context = image.current.getContext('2d');
    const settings = { ...defaultLayerEffect, effect };
    if (effect !== 'rain') { drawLayerEffect(context, source, settings, .8); return; }
    // Drops are too fine for a thumbnail, so it shows a magnified part of a larger frame.
    const large = Object.assign(document.createElement('canvas'), { width: source.width * 3, height: source.height * 3 });
    const sample = Object.assign(document.createElement('canvas'), { width: large.width, height: large.height });
    paintLayerEffectSample(sample.getContext('2d'));
    drawLayerEffect(large.getContext('2d'), sample, { ...settings, tuning: { rain: { size: 90, blur: 10, fog: 10 } } }, .8);
    context.drawImage(large, source.width, source.height, source.width, source.height, 0, 0, source.width, source.height);
  }, [effect, source]);
  return <span className="layer-effect-icon" aria-hidden="true"><canvas ref={image} width={source.width} height={source.height} /><Icon size={16} /></span>;
}

function EffectField({ field, value, onChange }) {
  const label = t(field.label);
  if (field.choices) return <label className="field">{label}<Select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
    {Object.entries(field.choices).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
  </Select></label>;
  if (field.color) return <label className="field field-inline">{label}<Color label={label} value={value} onChange={onChange} /></label>;
  return <label className="background-slider">
    <span>{label}<span>{value}{field.unit}</span></span>
    <RangeInput min={field.min} max={field.max} step={1} value={value} aria-label={label}
      onChange={(event) => onChange(Number(event.target.value))} />
  </label>;
}

function EffectRegion({ area, onMove }) {
  const gesture = useRef(null);
  const label = t('Hatásterület mozgatása');
  const clamp = value => Math.round(Math.max(0, Math.min(100, value)));
  function start(event) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const box = event.currentTarget.parentElement.getBoundingClientRect();
    gesture.current = { px: event.clientX, py: event.clientY, x: area.x, y: area.y, w: box.width, h: box.height };
  }
  function move(event) {
    if (!gesture.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { px, py, x, y, w, h } = gesture.current;
    onMove(clamp(x + (event.clientX - px) / w * 100), clamp(y + (event.clientY - py) / h * 100));
  }
  function key(event) {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 5 : 1;
    onMove(clamp(area.x + delta[0] * step), clamp(area.y + delta[1] * step));
  }
  const left = Math.max(0, area.x - area.width / 2), right = Math.min(100, area.x + area.width / 2);
  const top = Math.max(0, area.y - area.height / 2), bottom = Math.min(100, area.y + area.height / 2);
  return <button type="button" className="layer-effect-region" aria-label={label} title={label}
    style={{ left: `${left}%`, top: `${top}%`, width: `${right - left}%`, height: `${bottom - top}%` }}
    onPointerDown={start} onPointerMove={move} onLostPointerCapture={() => { gesture.current = null; }} onKeyDown={key}>
    <Move size={15} />
  </button>;
}

export default function LayerEffectDialog({ data, editor, composition, settings, onApply, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const editorSize = useEditorSize();
  const [draft, setDraft] = useState(data);
  const effect = editor ? draft : data;
  const timeline = useMemo(() => makeTimeline([{ composition }], settings), [composition, settings]);
  const playback = usePlayback(timeline.duration, true, true);
  const thumbnail = useMemo(() => {
    if (!editor) return null;
    const image = Object.assign(document.createElement('canvas'), { width: 144, height: 81 });
    paintLayerEffectSample(image.getContext('2d'));
    return image;
  }, [editor]);
  const options = layerEffectOptions(effect);
  const animationKey = effect.effect === 'frost' ? 'frostAnimated' : 'animated';

  useEffect(() => { dialog.current.showModal(); }, []);
  const apply = () => onApply(readLayerEffect(draft));
  const area = (next) => setDraft(current => ({ ...current, area: { ...current.area, ...next } }));
  const tune = (key, value, preset) => setDraft(current => ({ ...current,
    tuning: { ...current.tuning, [current.effect]: { ...current.tuning[current.effect], ...preset, [key]: value } },
  }));

  return createPortal(<dialog ref={dialog} className="gradient-dialog layer-effect-dialog" aria-labelledby={heading}
    data-editor-expanded={editorSize.expanded} data-editor={editor} onClose={onClose}
    onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <header className="gradient-header">
      <Layers3 size={19} /><EditorHeading id={heading} beforeOpen={editor ? apply : undefined}>
        {t(editor ? 'Rétegeffekt szerkesztése' : 'Rétegeffekt előnézete')}
      </EditorHeading>
      <EditorSizeButton size={editorSize} />
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="gradient-workspace layer-effect-workspace">
      <div className="gradient-preview layer-effect-monitor">
        <div className="gradient-preview-bar"><strong>{t(layerEffects[effect.effect].label)}</strong></div>
        <div className="layer-effect-stage">
          <div className="layer-effect-image">
            <Preview timeline={timeline} settings={settings} time={playback.time} size={editorSize.expanded ? 1440 : 880}
              playing={playback.playing} displayEffect={effect} label={t('Rétegeffekt előnézete')} />
            {editor && <EffectRegion area={draft.area} onMove={(x, y) => area({ x, y })} />}
          </div>
        </div>
        <div className="gradient-preview-footer transition-stage-controls">
          <PlaybackButtons playback={playback} />
          <RangeInput aria-label={t('Előnézet pozíciója')} min={0} max={timeline.duration} step={.001} value={playback.time}
            onChange={(event) => { playback.setPlaying(false); playback.seek(Number(event.target.value)); }} />
          <span className="transition-time">{formatNumber(playback.time, { maximumFractionDigits: 2 })} / {formatNumber(timeline.duration, { maximumFractionDigits: 2 })} {t('mp')}</span>
        </div>
      </div>
      {editor && <div className="gradient-controls layer-effect-controls">
        <section>
          <h3>{t('Rétegeffektek')}</h3>
          <div className="transition-effect-grid">{Object.entries(layerEffects).map(([id, { label }]) =>
            <button type="button" key={id} aria-pressed={draft.effect === id} onClick={() => setDraft(current => ({ ...current, effect: id }))}>
              <EffectIcon source={thumbnail} effect={id} /><span>{t(label)}</span>
            </button>,
          )}</div>
        </section>
        <section>
          <h3>{t('Effekt beállításai')}</h3>
          {Object.hasOwn(options, 'speed') && <label className="layer-effect-check">
            <input type="checkbox" checked={draft[animationKey]} onChange={event => setDraft(current => ({ ...current, [animationKey]: event.target.checked }))} />{t('Animált effekt')}
          </label>}
          {layerEffects[draft.effect].fields.map(field => <EffectField key={field.key} field={field} value={options[field.key]}
            onChange={value => tune(field.key, value, field.presets?.[value])} />)}
        </section>
        <section>
          <h3>{t('Hatásterület')}</h3>
          {layerEffectArea.map(field => <EffectField key={field.key} field={field} value={draft.area[field.key]}
            onChange={value => area({ [field.key]: value })} />)}
          <button type="button" className="button" onClick={() => area(defaultLayerEffect.area)}>{t('Teljes kép visszaállítása')}</button>
        </section>
      </div>}
    </div>
    {editor && <footer className="gradient-footer">
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t('Mégse')}</button>
      <button type="button" className="button primary" onClick={() => { apply(); dialog.current.close(); }}>{t('Alkalmazás')}</button>
    </footer>}
  </dialog>, document.body);
}
