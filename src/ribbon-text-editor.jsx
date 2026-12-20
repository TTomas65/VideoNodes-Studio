import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, AudioWaveform, ScanLine, Spline, X } from 'lucide-react';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { Color, Seconds } from './fields';
import { formatNumber, t } from './i18n';
import { PlaybackButtons, usePlayback, usePlaybackFocus } from './playback';
import { Preview } from './preview';
import { spatialTextComposition } from './project';
import { RangeInput } from './range-input';
import { maxRibbonTextLength, readRibbonText, ribbonPathFields, ribbonPreset, ribbonPresets, ribbonSurfaceFields, ribbonTextDuration } from './ribbon-text-settings';
import { ribbonLettering } from './ribbon-lettering';
import { makeTimeline } from './timeline';
import './ribbon-text.css';

const effectIcons = { arrows: ArrowRight, wave: AudioWaveform, contour: ScanLine, pulse: Spline };
const positionFields = [
  { key: 'x', label: 'Vízszintes', min: -85, max: 85, unit: '%' },
  { key: 'y', label: 'Függőleges', min: -85, max: 85, unit: '%' },
  { key: 'rx', label: 'Döntés', min: -75, max: 75, unit: '°' },
  { key: 'ry', label: 'Elfordulás', min: -75, max: 75, unit: '°' },
  { key: 'rz', label: 'Forgatás', min: -180, max: 180, unit: '°' },
  { key: 'scale', label: 'Méret', min: 20, max: 210, unit: '%' },
  { key: 'tracking', label: 'Betűköz', min: -.06, max: .25, step: .01 },
];

function Slider({ field, value, onChange }) {
  const { label, min, max, step = 1, unit = '' } = field;
  return <label className="background-slider"><span>{t(label)}<span>{formatNumber(value, { maximumFractionDigits: 2 })}{unit}</span></span>
    <RangeInput aria-label={t(label)} min={min} max={max} step={step} value={value}
      onChange={event => onChange(Number(event.target.value))} />
  </label>;
}

export default function RibbonTextEditor({ id, data, settings, background, previewOnly = false, onApply, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const size = useEditorSize();
  const [draft, setDraft] = useState(data);
  const previewData = useDeferredValue(draft);
  const duration = ribbonTextDuration(previewData);
  const playback = usePlayback(duration, true, false);
  const started = useRef(false);
  const focus = usePlaybackFocus(() => playback.setPlaying(false));
  const timeline = useMemo(() => makeTimeline([{ composition: spatialTextComposition({ id, type: 'ribbonText', data: previewData }), background }], settings),
    [id, previewData, background, settings]);
  const missing = useMemo(() => ribbonLettering(draft.text, draft.position.tracking).missing, [draft.text, draft.position.tracking]);
  const update = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  const patch = (section, key, value) => setDraft(current => ({ ...current, [section]: { ...current[section], [key]: value } }));
  useEffect(() => { dialog.current.showModal(); }, []);

  function restart() {
    focus();
    playback.restart();
  }
  function startPreview() {
    if (started.current) return;
    started.current = true;
    restart();
  }

  return createPortal(<dialog className="gradient-dialog ribbon-editor" aria-labelledby={heading} ref={dialog} onClose={onClose}
    data-editor-expanded={size.expanded} onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <header className="gradient-header">
      <Spline size={20} /><EditorHeading id={heading}>{t(previewOnly ? '3D szalagszöveg előnézete' : 'Szalagszöveg szerkesztése')}</EditorHeading>
      <EditorSizeButton size={size} />
      <button type="button" className="icon-button" aria-label={t('Szerkesztő bezárása')} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="ribbon-workspace" data-preview-only={previewOnly || undefined}>
      <div className="ribbon-preview">
        <div className="ribbon-stage">
          {timeline.scenes.length > 0 && <Preview timeline={timeline} settings={settings} time={playback.time}
            label={t('3D szalagszöveg előnézete')} playing={playback.playing} size={1120} onReady={startPreview} />}
        </div>
        <div className="ribbon-transport">
          <PlaybackButtons playback={{ ...playback, restart, toggle: () => { if (!playback.playing) focus(); playback.toggle(); } }} />
          <RangeInput min={0} max={duration} step="any" value={playback.time} aria-label={t('Lejátszási pozíció')}
            onChange={event => { playback.setPlaying(false); playback.seek(Number(event.target.value)); }} />
          <span>{formatNumber(playback.time, { maximumFractionDigits: 1 })} / {formatNumber(duration, { maximumFractionDigits: 1 })} {t('mp')}</span>
        </div>
      </div>
      {!previewOnly && <aside className="ribbon-controls">
        <section>
          <label className="field">{t('Szöveg')}<textarea rows={2} maxLength={maxRibbonTextLength} value={draft.text}
            onChange={event => update('text', event.target.value)} /></label>
          {missing.length > 0 && <small className="ribbon-missing" role="status">{t('Ezek a jelek kérdőjelként jelennek meg: {0}', missing.join(' '))}</small>}
          <div className="ribbon-presets" aria-label={t('Effekt')} role="group">
            {Object.entries(ribbonPresets).map(([key, preset]) => {
              const Icon = effectIcons[key];
              return <button type="button" className="button ribbon-preset" key={key} aria-pressed={draft.ribbons.effect === key}
                style={{ '--ribbon-color': preset.color, '--ribbon-accent': preset.accent }}
                onClick={() => { update('ribbons', ribbonPreset(preset, key)); restart(); }}>
                <Icon size={20} aria-hidden="true" /><span>{t(preset.label)}</span>
              </button>;
            })}
          </div>
        </section>
        <section>
          <h3>{t('Szalagok megjelenése')}</h3>
          <div className="ribbon-palette">
            {[['color', 'Felirat színe'], ['accent', 'Szalagélek színe'], ['secondary', 'Kísérőpályák színe']].map(([key, label]) => <div className="field" key={key}>{t(label)}
              <Color value={draft.ribbons[key]} label={t(label)} onChange={value => patch('ribbons', key, value)} /></div>)}
          </div>
          {ribbonSurfaceFields.map(field => <Slider key={field.key} field={field} value={draft.ribbons[field.key]}
              onChange={value => patch('ribbons', field.key, value)} />)}
        </section>
        <section>
          <h3>{t('Szalagpályák')}</h3>
          {ribbonPathFields.map(field => <Slider key={field.key} field={field} value={draft.ribbons[field.key]}
              onChange={value => patch('ribbons', field.key, value)} />)}
          <label className="pattern-toggle"><input type="checkbox" checked={draft.ribbons.arrowheads}
            onChange={event => patch('ribbons', 'arrowheads', event.target.checked)} />{t('Nyílhegyek')}</label>
          <label className="pattern-toggle"><input type="checkbox" checked={draft.ribbons.camera}
            onChange={event => patch('ribbons', 'camera', event.target.checked)} />{t('Kameramozgás')}</label>
        </section>
        <section>
          <h3>{t('Időzítés')}</h3>
          <div className="ribbon-times">
            {[['entranceTime', 'Kirajzolás'], ['hold', 'Kitartás'], ['exitTime', 'Visszahúzás']].map(([key, label]) => <label className="field" key={key}>
              {t(label)}<Seconds value={draft.motion[key]}
                label={t(label)} max={key === 'hold' ? 120 : 30} min={key === 'exitTime' ? 0 : .1}
                onChange={value => patch('motion', key, value)} />
            </label>)}
          </div>
        </section>
        <section>
          <h3>{t('Pozíció')}</h3>
          {positionFields.map(field => <Slider key={field.key} field={field} value={draft.position[field.key]}
            onChange={value => patch('position', field.key, value)} />)}
        </section>
      </aside>}
    </div>
    {!previewOnly && <footer className="gradient-footer ribbon-footer">
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t('Mégse')}</button>
      <button type="button" className="button primary" onClick={() => { onApply(readRibbonText(draft)); dialog.current.close(); }}>{t('Alkalmaz')}</button>
    </footer>}
  </dialog>, document.body);
}
