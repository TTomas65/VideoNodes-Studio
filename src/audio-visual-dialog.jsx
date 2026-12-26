import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AudioLines, BarChart3, CircleDashed, Globe, Grip, Pause, Play, RotateCcw, Spline, Sunrise, Waves, X } from 'lucide-react';
import { analysisRate, loadVisualAnalysis, sampleAnalysis } from './audio-visual-analysis';
import { drawAudioVisual, paintVisualBackdrop } from './audio-visual-render';
import { audioVisualOptions, audioVisuals, defaultAudioVisual, readAudioVisual } from './audio-visual-settings';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { Color, Select } from './fields';
import { formatNumber, t } from './i18n';
import { readLayerFile } from './layer-media';
import { usePlaybackFocus } from './playback';
import { resolutions } from './project';
import { RangeInput } from './range-input';
import './layer-effect.css';
import './audio-visual.css';

const icons = { bars: BarChart3, needles: AudioLines, ribbons: Waves, particles: Grip, neon: Spline, radial: CircleDashed, orb: Globe, aurora: Sunrise };

export function VisualSample({ settings, width = 160, height = 90, className }) {
  const canvas = useRef(null);
  useEffect(() => {
    const context = canvas.current.getContext('2d');
    paintVisualBackdrop(context);
    drawAudioVisual(context, settings, sampleAnalysis(), 1.05);
  }, [settings, width, height]);
  return <canvas ref={canvas} className={className} width={width} height={height} aria-hidden="true" />;
}

function EffectIcon({ effect }) {
  const Icon = icons[effect];
  const [settings] = useState(() => ({ ...defaultAudioVisual, effect }));
  return <span className="layer-effect-icon" aria-hidden="true"><VisualSample settings={settings} /><Icon size={16} /></span>;
}

function Field({ field, value, onChange }) {
  const label = t(field.label);
  if (field.color) return <label className="field field-inline">{label}<Color label={label} value={value} onChange={onChange} /></label>;
  if (field.choices) return <label className="field">{label}
    <Select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      {Object.entries(field.choices).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
    </Select>
  </label>;
  return <label className="background-slider">
    <span>{label}<span>{value}{field.unit}</span></span>
    <RangeInput min={field.min} max={field.max} step={1} value={value} aria-label={label}
      onChange={(event) => onChange(Number(event.target.value))} />
  </label>;
}

// A hang a mesteróra; feltöltött fájl nélkül egy néma, ismétlődő mintajel fut.
function useVisualPlayer(source) {
  const media = useRef(null);
  const [state, setState] = useState(() => ({ analysis: source ? null : sampleAnalysis(), error: null }));
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0);
  const position = useRef(0);
  const claim = usePlaybackFocus(() => setPlaying(false));
  const duration = source ? source.duration : sampleAnalysis().frames / analysisRate;

  useEffect(() => {
    if (!source) {
      setState({ analysis: sampleAnalysis(), error: null });
      return;
    }
    let current = true;
    let url;
    const audio = new Audio();
    audio.loop = true;
    media.current = audio;
    setState({ analysis: null, error: null });
    Promise.all([loadVisualAnalysis(source), readLayerFile(source.file)]).then(([analysis, blob]) => {
      if (!current) return;
      url = URL.createObjectURL(blob);
      audio.src = url;
      audio.currentTime = position.current;
      setState({ analysis, error: null });
    }).catch((issue) => { if (current) setState({ analysis: null, error: issue.uiMessage ?? issue.message }); });
    return () => {
      current = false;
      audio.pause();
      media.current = null;
      if (url) URL.revokeObjectURL(url);
    };
  }, [source?.file.id]);

  useEffect(() => {
    const audio = media.current;
    if (!playing || !state.analysis) {
      audio?.pause();
      return;
    }
    claim();
    audio?.play().catch(() => setPlaying(false));
    let frame;
    let previous = performance.now();
    function tick(now) {
      position.current = audio ? audio.currentTime : (position.current + (now - previous) / 1000) % duration;
      previous = now;
      setTime(position.current);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, state.analysis, duration]);

  function seek(value) {
    position.current = value;
    if (media.current) media.current.currentTime = value;
    setTime(value);
  }
  return { ...state, time, duration, playing, setPlaying, seek };
}

export default function AudioVisualDialog({ data, editor, source, settings, onApply, onClose }) {
  const dialog = useRef(null);
  const canvas = useRef(null);
  const heading = useId();
  const editorSize = useEditorSize();
  const [draft, setDraft] = useState(data);
  const effect = editor ? draft : data;
  const options = audioVisualOptions(effect);
  const player = useVisualPlayer(source);
  const resolution = resolutions[settings.resolution];
  const size = editorSize.expanded ? 1440 : 960;
  const width = Math.round(size * Math.min(1, resolution.width / resolution.height));
  const height = Math.round(width * resolution.height / resolution.width);

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    const context = canvas.current.getContext('2d');
    paintVisualBackdrop(context);
    if (player.analysis) drawAudioVisual(context, effect, player.analysis, player.time);
  }, [effect, player.analysis, player.time, width, height]);

  const apply = () => onApply(readAudioVisual(draft));
  const tune = (key, value) => setDraft((current) => ({ ...current,
    tuning: { ...current.tuning, [current.effect]: { ...audioVisualOptions(current), [key]: value } },
  }));
  const reset = () => setDraft((current) => {
    const tuning = { ...current.tuning };
    delete tuning[current.effect];
    return { ...current, tuning };
  });
  const groups = audioVisuals[draft.effect];
  const visibleColors = { single: 1, multi: 3, gradient: 3 }[options.colorMode];
  const fieldsOf = (fields) => fields.map((field) => <Field key={field.key} field={field}
    value={audioVisualOptions(draft)[field.key]} onChange={(value) => tune(field.key, value)} />);
  const clock = (value) => formatNumber(value, { maximumFractionDigits: 1 });

  return createPortal(<dialog ref={dialog} className="gradient-dialog layer-effect-dialog audio-visual-dialog" aria-labelledby={heading}
    data-editor-expanded={editorSize.expanded} data-editor={editor} onClose={onClose}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header className="gradient-header">
      <AudioLines size={19} /><EditorHeading id={heading} beforeOpen={editor ? apply : undefined}>
        {t(editor ? 'Hangvizualizáló szerkesztése' : 'Hangvizualizáló előnézete')}
      </EditorHeading>
      <EditorSizeButton size={editorSize} />
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="gradient-workspace layer-effect-workspace">
      <div className="gradient-preview layer-effect-monitor">
        <div className="gradient-preview-bar"><strong>{t(audioVisuals[effect.effect].label)}</strong>
          <span>{source ? source.file.name : t('Mintajel hang nélkül')}</span></div>
        <div className="layer-effect-stage">
          <div className="layer-effect-image"><canvas ref={canvas} width={width} height={height} aria-label={t('Hangvizualizáló előnézete')} /></div>
        </div>
        {!player.analysis && <p className="audio-visual-status" role="status">{t(player.error ?? 'A hang elemzése folyamatban…')}</p>}
        <div className="gradient-preview-footer transition-stage-controls">
          <div className="transition-playback-buttons">
            <button type="button" className="icon-button" aria-label={t(player.playing ? 'Szünet' : 'Lejátszás')}
              onClick={() => player.setPlaying(!player.playing)}>
              {player.playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
            </button>
            <button type="button" className="icon-button" aria-label={t('Újrajátszás')}
              onClick={() => { player.seek(0); player.setPlaying(true); }}><RotateCcw size={15} /></button>
          </div>
          <RangeInput aria-label={t('Előnézet pozíciója')} min={0} max={player.duration} step={.01} value={Math.min(player.time, player.duration)}
            onChange={(event) => player.seek(Number(event.target.value))} />
          <span className="transition-time">{clock(player.time)} / {clock(player.duration)} {t('mp')}</span>
        </div>
      </div>
      {editor && <div className="gradient-controls layer-effect-controls">
        <section>
          <h3>{t('Vizualizációk')}</h3>
          <div className="transition-effect-grid">{Object.entries(audioVisuals).map(([id, { label }]) =>
            <button type="button" key={id} aria-pressed={draft.effect === id} onClick={() => setDraft((current) => ({ ...current, effect: id }))}>
              <EffectIcon effect={id} /><span>{t(label)}</span>
            </button>,
          )}</div>
        </section>
        <section><h3>{t('Effekt beállításai')}</h3>{fieldsOf(groups.fields)}</section>
        <section><h3>{t('Színek')}</h3>{fieldsOf(groups.colors.slice(0, 1 + visibleColors))}</section>
        <section>
          <h3>{t('Hang és elhelyezés')}</h3>
          {fieldsOf(groups.layout)}
          <button type="button" className="button" onClick={reset}>{t('Alapbeállítások visszaállítása')}</button>
        </section>
      </div>}
    </div>
    {editor && <footer className="gradient-footer">
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t('Mégse')}</button>
      <button type="button" className="button primary" onClick={() => { apply(); dialog.current.close(); }}>{t('Alkalmazás')}</button>
    </footer>}
  </dialog>, document.body);
}
