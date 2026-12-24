import { countLabel, formatNumber, t } from './i18n';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Contrast, Focus, FolderOpen, Grid3X3, Image, ImagePlus, Maximize, Palette, Pause, Play, Plus, RotateCcw, Save, Sparkles, Sun, Trash2, Waves, X, ZoomIn } from 'lucide-react';
import { gradientMotion, gradientShapes, imageFits, loadImage, movingBackground, prepareImage, presets, usableBackground } from './background';
import { defaultImageEffect, hasImageTransparency, imageEffectMoves, imageEffectOptions, imageEffects, prepareImageBackground } from './background-image-effects';
import { imageGridTiming } from './background-image-grid';
import { backgroundPattern, backgroundPatternLabel, backgroundPatterns, defaultPattern, readBackgroundPattern } from './background-patterns';
import { Color, GradientPalette, Seconds, Select } from './fields';
import { Preview } from './preview';
import { resolutions, withBackgroundUnderlay } from './project';
import { RangeInput } from './range-input';
import { backgroundCapabilityIssue } from './browser-capabilities';
import { CapabilityWarning } from './system-diagnostics';
import { activeBackgroundExtension, backgroundExtensionInstance, backgroundModes, setBackgroundExtension } from './background-extension';
import { applyBackgroundEntry, previewBackgroundExtension } from './background-library';
import { BackgroundLibraryDialog } from './background-library-dialog';
import { changeLightStreakSetting, lightStreakGradientStops, lightStreaksEngine } from './light-streaks-settings';
import { changeHalftoneSetting, halftoneEngine, halftoneGradientStops, halftoneMaxRipples, halftoneRippleLifetime, randomHalftoneSettings } from './halftone-settings';
import { changeSurgeSetting, surgeEngine } from './surge-settings';
import { surgePointerLifetime } from './surge-pointer';
import { listBundledLibraryFiles } from './save-library';
import midnightBlue from '../presets/bundled/blue.background.videonodes.json';

const gradientPresets = [...presets, { ...midnightBlue.data.settings.gradient, label: midnightBlue.title }];

function Slider({ label, unit = '%', min = 0, max = 100, step = 1, value, onChange, disabled }) {
  return <label className="background-slider">
    <span>{label}<span>{formatNumber(value)}{unit}</span></span>
    <RangeInput min={min} max={max} step={step} value={value} disabled={disabled} aria-label={label} onChange={(event) => onChange(Number(event.target.value))} />
  </label>;
}

function BackgroundImageUpload({ data, linkedImage, underlay, onImage }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);

  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      onImage(await prepareImage(file));
    } catch (issue) {
      setError(issue.uiMessage ?? issue.message);
    } finally {
      setUploading(false);
    }
  }

  return <>
    <input type="file" hidden ref={input} accept="image/*,.avif,.webp,.svg,.bmp" onChange={upload} />
    {data.image && <div className="background-image-name"><Image size={14} /><span title={data.image.name}>{data.image.name}</span>
      <button type="button" className="icon-button" title={t("Háttérkép eltávolítása")} aria-label={t("Háttérkép eltávolítása")} disabled={uploading} onClick={() => { onImage(null); setError(''); }}><Trash2 size={14} /></button>
    </div>}
    {!data.image && linkedImage && <div className="background-image-name">
      <Sparkles size={14} /><span title={linkedImage.name}>{t('AI-képről betöltve')}</span>
    </div>}
    {underlay && <div className="background-image-name"><Image size={14} /><span>{t('Bekötött háttér')}</span></div>}
    <button type="button" className="button" disabled={uploading} onClick={() => input.current.click()}><ImagePlus size={15} /> {uploading ? t("Kép előkészítése…") : data.image ? t("Kép cseréje") : t("Kép feltöltése")}</button>
    {error && <p className="background-error" role="alert">{t(error)}</p>}
  </>;
}

function BackgroundImagePlacement({ data, set, showMatte }) {
  return <>
    <label className="field">{t("Illesztés")}<Select aria-label={t("Kép illesztése")} value={data.fit} onChange={(event) => set('fit', event.target.value)}>
      {Object.entries(imageFits).map(([value, name]) => <option key={value} value={value}>{t(name)}</option>)}
    </Select></label>
    <div className="fields-two">
      <Slider label={t("Vízszintes")} value={data.x} onChange={(value) => set('x', value)} />
      <Slider label={t("Függőleges")} value={data.y} onChange={(value) => set('y', value)} />
    </div>
    <Slider label={t("Nagyítás")} min={100} max={220} value={data.zoom} onChange={(value) => set('zoom', value)} />
    <Slider label={t("Átlátszatlanság")} value={data.opacity} onChange={(value) => set('opacity', value)} />
    {showMatte && <label className="field field-inline">{t("Alapszín")}<Color label={t("Kép alapszíne")} value={data.matte} onChange={(value) => set('matte', value)} /></label>}
  </>;
}

export function BackgroundFields({ data, linkedImage, underlay, settings, capabilities, set, onImage, editing, onEdit, onApply, onClose }) {
  const imageMode = data.mode === 'image';
  const patternMode = data.mode === 'pattern';
  const pattern = data.pattern ?? defaultPattern;
  const extension = activeBackgroundExtension(data);
  const display = withBackgroundUnderlay(imageMode && !data.image && linkedImage ? { ...data, image: linkedImage } : data, underlay);
  return <>
    <label className="field">{t("Háttér típusa")}<Select aria-label={t("Háttér típusa")} value={data.mode} onChange={(event) => set('mode', event.target.value)}>
      {Object.entries(backgroundModes).map(([mode, label]) => <option key={mode} value={mode}>{t(label)}</option>)}
    </Select></label>
    {usableBackground(display) && !backgroundCapabilityIssue(display, capabilities)?.blocking && <div className="background-thumbnail" data-alpha-preview={imageMode}>
      <Preview settings={settings} background={display} time={0} size={320} transparent={imageMode} label={t("Háttér bélyegképe")} /></div>}
    {imageMode ? <>
      <BackgroundImageUpload data={data} linkedImage={linkedImage} underlay={underlay} onImage={onImage} />
      {(display.image || extension) && <div className="background-summary">
        <span>{t(extension?.definition.title ?? imageEffects[data.imageEffect?.effect ?? 'none'].label)}</span>
        <span>{movingBackground(display) ? t("Animált") : t("Statikus")}</span>
      </div>}
    </> :
      <div className="background-summary">
        <span>{extension ? t(extension.definition.title) : patternMode ? backgroundPatternLabel(pattern) : t(gradientShapes[data.gradient.shape])}</span>
        <span>{extension || patternMode ? t((extension ? movingBackground(data) : pattern.animated) ? 'Animált' : 'Statikus') : t(gradientMotion[data.gradient.motion])}</span>
      </div>}
    <button type="button" className="button" aria-haspopup="dialog" onClick={onEdit}><Palette size={15} /> {t("Háttér szerkesztése")}</button>
    {editing && (imageMode
      ? <BackgroundImageDialog value={data} linkedImage={linkedImage} underlay={underlay} settings={settings}
        previewIssue={backgroundCapabilityIssue(display, capabilities)} onApply={onApply} onClose={onClose} />
      : patternMode
        ? <PatternDialog value={data} settings={settings} capabilities={capabilities} onApply={onApply} onClose={onClose} />
        : <GradientDialog value={data} settings={settings} onApply={onApply} onClose={onClose} />)}
  </>;
}

function previewPoint(event) {
  const canvas = event.currentTarget;
  const bounds = canvas.getBoundingClientRect();
  const scale = Math.min(bounds.width / canvas.width, bounds.height / canvas.height);
  const width = canvas.width * scale;
  const height = canvas.height * scale;
  const x = (event.clientX - bounds.left - (bounds.width - width) / 2) / width;
  const y = (event.clientY - bounds.top - (bounds.height - height) / 2) / height;
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
}

function GradientMonitor({ background, settings, running, size, halftone, surge }) {
  const [frame, setFrame] = useState({ time: 0, now: 0 });
  const [pointer, setPointer] = useState(null);
  const [waves, setWaves] = useState([]);
  const elapsed = useRef(0);
  const pendingSurge = useRef(null);
  const surgeMoveFrame = useRef(null);
  const lastWave = halftone?.ripples ? waves.at(-1) : null;
  const manualSurge = surge?.manualPointer && surge.pointerStrength > 0;
  const lastPointer = manualSurge ? pointer : null;
  const drawing = running || Boolean(lastWave || lastPointer);
  useEffect(() => {
    if (!drawing) return;
    const start = performance.now() - elapsed.current * 1000;
    let animation;
    function tick(now) {
      if (running) elapsed.current = Math.max(0, (now - start) / 1000);
      setFrame({ time: elapsed.current, now: now / 1000 });
      animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation);
  }, [drawing, running]);

  useEffect(() => {
    if (!waves.length) return;
    const expires = waves.at(-1).start + halftoneRippleLifetime;
    const timer = setTimeout(() => setWaves([]), Math.max(0, expires * 1000 - performance.now()));
    return () => clearTimeout(timer);
  }, [waves]);

  useEffect(() => {
    if (!lastPointer) return;
    const timer = setTimeout(() => setPointer(current => current === lastPointer ? null : current),
      Math.max(0, (lastPointer.at + surgePointerLifetime) * 1000 - performance.now()));
    return () => clearTimeout(timer);
  }, [lastPointer]);
  useEffect(() => () => cancelAnimationFrame(surgeMoveFrame.current), []);

  const interaction = halftone ? { pointer, waves, now: Math.max(frame.now, lastWave?.start ?? 0) }
    : manualSurge && { surgePointer: lastPointer, now: Math.max(frame.now, lastPointer?.at ?? 0) };
  function moveSurge(event) {
    const point = previewPoint(event);
    if (!point) return;
    pendingSurge.current = { ...point, at: performance.now() / 1000 };
    if (surgeMoveFrame.current !== null) return;
    surgeMoveFrame.current = requestAnimationFrame(() => {
      surgeMoveFrame.current = null;
      setPointer(pendingSurge.current);
    });
  }
  const canvasEvents = halftone ? {
    onPointerMove: (event) => {
      if (halftone.pointerMode === 'preview') setPointer(previewPoint(event));
    },
    onPointerLeave: () => setPointer(null),
    onPointerDown: (event) => {
      if (!halftone.ripples || event.button !== 0) return;
      const point = previewPoint(event);
      if (point) {
        const start = performance.now() / 1000;
        setWaves((current) => [...current.slice(1 - halftoneMaxRipples), { ...point, start }]);
      }
    },
  } : manualSurge && {
    className: 'surge-pointer-surface',
    onPointerMove: moveSurge,
    onPointerDown: (event) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      moveSurge(event);
    },
  };
  return <Preview settings={settings} background={background} time={frame.time} interaction={interaction} canvasEvents={canvasEvents}
    size={size} transparent={background.mode === 'image'} label={t("Háttér élő előnézete")} />;
}

function BackgroundDialog({ background, previewBackground = background, summary, moving, size = 960, settings, previewIssue, onDraftChange, onApply, onClose, factoryPatterns, children }) {
  const dialog = useRef(null);
  const editorSize = useEditorSize();
  const surface = useRef(null);
  const title = useId();
  const [paused, setPaused] = useState(false);
  const [library, setLibrary] = useState(null);
  const [error, setError] = useState(null);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [expandedSize, setExpandedSize] = useState(null);
  const { width, height } = resolutions[settings.resolution];
  const extension = activeBackgroundExtension(background);
  const halftone = extension?.definition.engine === halftoneEngine ? extension.values : null;
  const surge = extension?.definition.engine === surgeEngine ? extension.values : null;
  const imageEffect = background.imageEffect?.effect;
  const gridBlackout = imageEffect === 'grid' && background.imageEffect.tuning?.grid?.blackout === true;
  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    if (!editorSize.expanded) return;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      const { width: availableWidth, height: availableHeight } = contentRect;
      const scale = Math.min(availableWidth / width, availableHeight / height);
      if (scale > 0) setExpandedSize(Math.max(1, Math.round(Math.max(width, height) * Math.min(1, scale * devicePixelRatio))));
    });
    observer.observe(surface.current);
    return () => observer.disconnect();
  }, [editorSize.expanded, width, height]);
  useEffect(() => { setPaused(false); }, [moving, background.gradient?.motion, background.pattern?.id, background.pattern?.style, imageEffect, gridBlackout, extension?.definition.id]);

  function change(next) {
    setError(null);
    onDraftChange(next);
  }

  function apply() {
    try {
      onApply(background);
      return true;
    } catch (issue) {
      setError(issue.uiMessage ?? issue.message);
      return false;
    }
  }

  function capturePreview() {
    if (!usableBackground(previewBackground)) return undefined;
    return surface.current?.querySelector('canvas')?.toDataURL('image/jpeg', 0.8);
  }

  return <>{createPortal(<dialog ref={dialog} className="gradient-dialog background-dialog" aria-labelledby={title} onClose={onClose} data-editor-expanded={editorSize.expanded}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header className="gradient-header"><Palette size={19} /><EditorHeading id={title} beforeOpen={apply}>{t("Háttérszerkesztő")}</EditorHeading>
      <button type="button" className="button background-load-button" aria-haspopup="dialog" onClick={() => setLibrary('load')}><FolderOpen size={15} />{t('Mentések betöltése')}</button>
      <EditorSizeButton size={editorSize} />
      <button type="button" className="icon-button" aria-label={t("Háttérszerkesztő bezárása")} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="gradient-workspace">
      <div className="gradient-preview">
        <div className="gradient-preview-bar"><strong>{t("Élő előnézet")}</strong><span>{width} × {height}</span></div>
        <div className="gradient-surface" data-alpha-preview={previewBackground.mode === 'image'} ref={surface}>{previewIssue?.blocking ? <CapabilityWarning issue={previewIssue} />
          : <GradientMonitor key={halftone ? `${extension.definition.id}:${previewRevision}` : extension?.definition.id ?? (gridBlackout ? 'grid-blackout' : imageEffect)}
            background={previewBackground} settings={settings} running={moving && !paused && !library}
            size={editorSize.expanded ? expandedSize ?? size : size} halftone={halftone} surge={surge} />}</div>
        <div className="gradient-preview-footer"><span>{extension ? t(extension.definition.title) : summary}</span>
          <div className="gradient-preview-actions">
            {halftone && !previewIssue?.blocking && document.fullscreenEnabled && <button type="button" className="icon-button"
              title={t('Teljes képernyő')} aria-label={t('Teljes képernyő')} onClick={() => surface.current.requestFullscreen().catch(() => {})}>
              <Maximize size={15} />
            </button>}
            <button type="button" className="icon-button" disabled={!moving} aria-label={paused ? t("Animáció folytatása") : t("Animáció szüneteltetése")}
              title={paused ? t("Folytatás") : t("Szünet")} onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
          </div>
        </div>
      </div>
      <div className="gradient-controls">
        {factoryPatterns}
        {(!extension || background.mode === 'image') && children}
        {extension && <ExtensionControls instance={extension}
          onChange={(instance) => change(setBackgroundExtension(background, instance))}
          onReset={() => {
            setPreviewRevision((revision) => revision + 1);
            change(setBackgroundExtension(background, backgroundExtensionInstance(extension.definition)));
          }}
          onRemove={() => change(setBackgroundExtension(background))} />}
      </div>
    </div>
    <footer className="gradient-footer">
      <button type="button" className="button background-save-button" aria-haspopup="dialog" onClick={() => setLibrary('save')}><Save size={15} />{t('Beállítás mentése')}</button>
      {error && <span className="background-error" role="alert">{t(error)}</span>}
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t("Mégse")}</button>
      <button type="button" className="button primary" onClick={() => { if (apply()) dialog.current.close(); }}>{t("Alkalmazás")}</button>
    </footer>
  </dialog>, document.body)}
  {library && <BackgroundLibraryDialog background={background} settings={settings} operation={library}
    capturePreview={capturePreview} onApply={(entry) => change(applyBackgroundEntry(background, entry))} onClose={() => setLibrary(null)} />}
  </>;
}

function ExtensionControls({ instance, onChange, onReset, onRemove }) {
  const { definition, values } = instance;
  const lightStreaks = definition.engine === lightStreaksEngine;
  const halftone = definition.engine === halftoneEngine;
  const surge = definition.engine === surgeEngine;
  const gradientStops = lightStreaks ? lightStreakGradientStops : halftone ? halftoneGradientStops : null;
  const set = (key, value) => onChange({ ...instance, values: lightStreaks ? changeLightStreakSetting(values, key, value)
    : halftone ? changeHalftoneSetting(values, definition.initial, key, value)
      : surge ? changeSurgeSetting(values, key, value) : { ...values, [key]: value } });
  const groups = new Map();
  for (const field of definition.controls) {
    if (gradientStops && field.group === 'Színátmenet' && field.key !== 'gradMode' &&
      (values.gradMode === 'off' || (field.type === 'stops' && values.gradPreset !== 'custom'))) continue;
    if (halftone && field.key === 'rippleInterval' && !values.autoRipples) continue;
    if (surge && (field.group === 'Automatikus egérmozgás' && !values.autoPointer ||
      field.type === 'color' && values.paletteMode === 'gradient' || field.key === 'paletteStops' && values.paletteMode !== 'gradient')) continue;
    const group = field.group ?? definition.title;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(field);
  }
  return <>{(lightStreaks || halftone) && <section>
    <h3>{t(definition.title)}</h3>
    <button className="button" type="button" onClick={() => onChange({
      ...instance, values: halftone ? randomHalftoneSettings(values) : { ...values, randomLayout: true, seed: (Math.round(values.seed) + 1) % 10000 },
    })}><Sparkles size={14} />{t(halftone ? 'Véletlen mintázat' : 'Fénysávok újragenerálása')}</button>
    <button className="button" type="button" onClick={onReset}><RotateCcw size={14} />{t('Effekt alapértékei')}</button>
  </section>}
  {[...groups].map(([group, fields]) => <section key={group}><h3>{t(group)}</h3>
    {gradientStops && group === 'Színátmenet' && <GradientPalette maxStops={8} showAngle={false}
      value={{ stops: [...gradientStops(values)].sort((a, b) => a.at - b.at) }}
      onChange={({ stops }) => onChange({ ...instance, values: { ...values, gradStops: stops, gradPreset: 'custom',
        gradMode: values.gradMode === 'off' ? 'horizontal' : values.gradMode } })} />}
    {fields.map(({ key, label, type, min, max, step, unit, options }) => {
      const update = (value) => set(key, value);
      if (type === 'color') return <label className="field field-inline" key={key}>{t(label)}
        <Color label={t(label)} value={values[key]} onChange={update} />
      </label>;
      if (type === 'toggle') return <label className="pattern-toggle" key={key}>
        <input type="checkbox" checked={values[key]} onChange={(event) => update(event.target.checked)} />{t(label)}
      </label>;
      if (type === 'choice') return <label className="field" key={key}>{t(label)}
        <Select aria-label={t(label)} value={values[key]} onChange={(event) => update(event.target.value)}>
          {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
        </Select>
      </label>;
      if (surge && key === 'paletteStops') {
        const stops = [...values[key]].sort((a, b) => a.at - b.at);
        const ramp = stops.map(({ color, at }) => `${color} ${at}%`).join(', ');
        return <div key={key} className="surge-color-ramp">
          <div className="gradient-ramp" style={{ background: `linear-gradient(90deg, ${ramp})` }} />
          <GradientPalette maxStops={8} showAngle={false} value={{ stops }} onChange={({ stops }) => update(stops)} />
        </div>;
      }
      if (type === 'stops') return <ExtensionStops key={key} label={label} stops={values[key]} onChange={update} />;
      return <Slider key={key} label={t(label)} min={min} max={max} step={step} unit={unit} value={values[key]} onChange={update} />;
    })}
  </section>)}
  <section>
    <button className="button" type="button" onClick={onRemove}><RotateCcw size={14} />{t('Beépített háttér visszaállítása')}</button>
  </section></>;
}

function ExtensionStops({ label, stops, onChange }) {
  const sorted = [...stops].sort((a, b) => a.at - b.at);
  const ramp = sorted.map(({ color, at }) => `${color} ${at}%`).join(', ');
  const update = (index, patch) => onChange(stops.map((stop, i) => i === index ? { ...stop, ...patch } : stop));
  return <>
    <strong>{t(label)}</strong><div className="gradient-ramp" style={{ background: `linear-gradient(90deg, ${ramp})` }} />
    {stops.map(({ color, at }, index) => <div className="gradient-stop" key={index}>
      <Color label={t('{0}. szín', index + 1)} value={color} onChange={(value) => update(index, { color: value })} />
      <Slider label={t('{0}. szín helye', index + 1)} value={at} onChange={(value) => update(index, { at: value })} />
      <button type="button" className="icon-button" disabled={stops.length <= 2} aria-label={t('{0}. szín törlése', index + 1)}
        onClick={() => onChange(stops.filter((_, i) => i !== index))}><X size={14} /></button>
    </div>)}
    <button type="button" className="button" disabled={stops.length >= 8}
      onClick={() => onChange([...stops, nextColorStop(stops)])}><Plus size={14} />{t('Szín hozzáadása')}</button>
  </>;
}

const effectIcons = { none: Image, zoom: ZoomIn, wave: Waves, light: Sun, mono: Contrast, grid: Grid3X3, focus: Focus, glints: Sparkles };

function useUploadedImage(src) {
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    let active = true;
    if (src) loadImage(src).then((image) => {
      if (active) setLoaded({ src, image });
    }).catch(() => {});
    else setLoaded(null);
    return () => { active = false; };
  }, [src]);
  return loaded?.src === src ? loaded?.image : null;
}

function ImageEffectGallery({ background, image, selected, onSelect }) {
  const canvases = useRef({});
  const progress = useRef(.48);
  const [running, setRunning] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const { fit, x, y, zoom, opacity, matte, underlay } = background;

  useEffect(() => {
    if (!image) return;
    const previews = Object.entries(canvases.current).flatMap(([effect, canvas]) => {
      if (!canvas) return [];
      const imageEffect = { effect, tuning: {} };
      const sample = { fit, x, y, zoom, opacity, matte, underlay, imageEffect };
      const context = canvas.getContext('2d');
      const paint = prepareImageBackground(context, canvas.width, canvas.height, sample, image);
      const draw = (time) => { context.clearRect(0, 0, canvas.width, canvas.height); paint(time); };
      const period = imageEffectOptions(imageEffect).period;
      draw((period ?? 0) * progress.current);
      return imageEffectMoves(imageEffect) ? [{ draw, period }] : [];
    });
    if (!running) return;
    const start = performance.now() - progress.current * 4000;
    const timer = setInterval(() => {
      progress.current = (performance.now() - start) / 4000;
      for (const { draw, period } of previews) draw(progress.current * period);
    }, 65);
    return () => clearInterval(timer);
  }, [image, fit, x, y, zoom, opacity, matte, underlay, running]);

  return <section>
    <div className="image-effects-heading">
      <h3>{t('Képeffektek')}</h3>
      <button className="icon-button" type="button" disabled={!image} onClick={() => setRunning(!running)}
        aria-label={running ? t('Mozgásminták szüneteltetése') : t('Mozgásminták lejátszása')}>
        {running ? <Pause size={15} /> : <Play size={15} />}
      </button>
    </div>
    <div className="image-effect-gallery" role="group" aria-label={t('Képeffektek')}>
      {Object.entries(imageEffects).map(([id, { label }]) => {
        const Icon = effectIcons[id];
        return <button key={id} className="image-effect-tile" type="button" aria-pressed={id === selected}
          onClick={() => onSelect(id)}>
          <span className="image-effect-sample" aria-hidden="true">
            {image && <canvas width={144} height={81} ref={(canvas) => { canvases.current[id] = canvas; }} />}
            <span className="image-effect-icon"><Icon size={image ? 13 : 20} /></span>
          </span>
          <span>{t(label)}</span>
        </button>;
      })}
    </div>
  </section>;
}

function ImageEffectControls({ value, settings, onChange }) {
  const { effect, tuning } = value;
  const { label, fields } = imageEffects[effect];
  if (!fields.length) return null;
  const options = imageEffectOptions(value);
  const { width, height } = resolutions[settings.resolution];
  const sequence = options.blackout ? imageGridTiming(width, height, options) : null;
  const update = (key, value) => onChange({ effect, tuning: { ...tuning, [effect]: { ...tuning[effect], [key]: value } } });
  return <section>
    <div className="image-effects-heading"><h3>{t(label)}</h3>
      <button className="icon-button" type="button" aria-label={t('Effekt alapértékei')} onClick={() => {
        const next = { ...tuning };
        delete next[effect];
        onChange({ effect, tuning: next });
      }}><RotateCcw size={15} /></button>
    </div>
    {fields.map(({ key, label, min, max, step, unit, choices, color, style, toggle, requiresBlackout }) => {
      if ((style && options.style !== style) || (requiresBlackout && !sequence) ||
          (key === 'period' && options.motion === 'still' && !sequence)) return null;
      const change = (next) => update(key, next);
      if (toggle) return <label className="pattern-toggle" key={key}>
        <input type="checkbox" checked={options[key]} onChange={(event) => change(event.target.checked)} />{t(label)}
      </label>;
      if (choices) return <label className="field" key={key}>{t(label)}
        <Select aria-label={t(label)} value={options[key]} onChange={(event) => change(event.target.value)}>
          {Object.entries(choices).map(([value, name]) => <option key={value} value={value}>{t(name)}</option>)}
        </Select>
      </label>;
      if (color) return <label className="field field-inline" key={key}>{t(label)}
        <Color label={t(label)} value={options[key]} onChange={change} />
      </label>;
      if (key === 'period') {
        const periodLabel = t(sequence ? 'Rács animációs ideje' : label);
        return <label className="field field-inline" key={key}>{periodLabel}
          <Seconds label={periodLabel} min={min} max={max} value={options[key]} onChange={change} />
        </label>;
      }
      if (key === 'restoreAfter') return <Slider key={key} label={t(label)} unit="" min={1} max={sequence.count}
        value={sequence.restoreAfter} onChange={change} />;
      if (key === 'cellSeconds') return <Slider key={key} label={t(label)} unit={` ${t('mp')}`}
        value={options[key]} min={min} max={max} step={step} onChange={change} />;
      return <Slider key={key} label={t(label)} unit={unit} value={options[key]} min={min} max={max} step={step} onChange={change} />;
    })}
    {sequence && <div className="background-summary">
      <span>{countLabel(sequence.count, '{0} mező', '{0} mező (többes)')}</span>
      <span>{t('Teljes ciklus · {0} mp', formatNumber(sequence.duration, { maximumFractionDigits: 2 }))}</span>
    </div>}
  </section>;
}

function BackgroundImageDialog({ value, linkedImage, underlay, settings, previewIssue, onApply, onClose }) {
  const [draft, setDraft] = useState(value);
  const effect = draft.imageEffect ?? defaultImageEffect;
  const tune = (key, next) => setDraft((current) => ({ ...current, [key]: next }));
  const display = withBackgroundUnderlay(!draft.image && linkedImage ? { ...draft, image: linkedImage } : draft, underlay);
  const image = useUploadedImage(display.image?.src);

  return <BackgroundDialog background={draft} previewBackground={display} settings={settings} summary={display.image ? t(imageEffects[effect.effect].label) : t("Képfeltöltés")}
    moving={movingBackground(display)} previewIssue={previewIssue} onDraftChange={setDraft} onApply={onApply} onClose={onClose}>
    <section><h3>{t("Háttérkép")}</h3><BackgroundImageUpload data={draft} linkedImage={linkedImage} underlay={underlay} onImage={(image) => tune('image', image)} /></section>
    {!activeBackgroundExtension(draft) && <>
      <ImageEffectGallery background={display} image={image} selected={effect.effect} onSelect={(next) => {
        if (next !== effect.effect) tune('imageEffect', { ...effect, effect: next });
      }} />
      <ImageEffectControls value={effect} settings={settings} onChange={(next) => tune('imageEffect', next)} />
    </>}
    {display.image && <section><h3>{t('Kép elhelyezése')}</h3>
      <BackgroundImagePlacement data={draft} set={tune} showMatte={!underlay && image && !hasImageTransparency(image)} /></section>}
  </BackgroundDialog>;
}

function nextColorStop(stops) {
  const positions = [0, ...stops.map(({ at }) => at).sort((a, b) => a - b), 100];
  let start = 0;
  let largest = 0;
  for (let index = 1; index < positions.length; index += 1) {
    const gap = positions[index] - positions[index - 1];
    if (gap > largest) { largest = gap; start = positions[index - 1]; }
  }
  return { color: '#f0b8b5', at: Math.round(start + largest / 2) };
}

function GradientDialog({ value, settings, onApply, onClose }) {
  const [background, setBackground] = useState(value);
  const draft = background.gradient;
  const setDraft = (change) => setBackground((old) => ({ ...old, gradient: change(old.gradient) }));
  const set = (key, next) => setDraft((old) => ({ ...old, [key]: next }));
  const moving = draft.motion !== 'still';
  const ramp = [...draft.stops].sort((a, b) => a.at - b.at).map(({ color, at }) => `${color} ${at}%`).join(', ');

  function editStop(index, key, next) {
    setDraft((old) => ({ ...old, stops: old.stops.map((stop, i) => i === index ? { ...stop, [key]: next } : stop) }));
  }

  return <BackgroundDialog background={background} settings={settings} moving={movingBackground(background)}
    summary={`${t(gradientShapes[draft.shape])} · ${t(gradientMotion[draft.motion])}`} onDraftChange={setBackground} onApply={onApply} onClose={onClose}>
        <section><h3>{t("Minták")}</h3><div className="gradient-presets">{gradientPresets.map(({ label, shape, stops, angle }) => <button type="button" key={label} onClick={() => setDraft((old) => ({ ...old, shape, stops, ...(angle !== undefined && { angle }) }))}>
          <span style={{ background: `linear-gradient(125deg, ${stops.map(({ color }) => color).join(', ')})` }} />{t(label)}
        </button>)}</div></section>
        <section><h3>{t("Színek")}</h3><div className="gradient-ramp" style={{ background: `linear-gradient(90deg, ${ramp})` }} />
          {draft.stops.map(({ color, at }, index) => <div className="gradient-stop" key={index}>
            <Color label={t("{0}. szín", index + 1)} value={color} onChange={(next) => editStop(index, 'color', next)} />
            {draft.shape === 'lights' && index === 0 ? <span className="gradient-base-label">{t("Alapszín")}</span>
              : <Slider label={draft.shape === 'lights' ? t("{0}. fény mérete", index) : t("{0}. szín helye", index + 1)} value={at} onChange={(next) => editStop(index, 'at', next)} />}
            <button type="button" className="icon-button" aria-label={t("{0}. szín törlése", index + 1)} disabled={draft.stops.length <= 2} onClick={() => set('stops', draft.stops.filter((_, i) => i !== index))}><X size={14} /></button>
          </div>)}
          <div className="gradient-color-actions">
            <button type="button" className="button add-gradient-color" disabled={draft.stops.length >= 5} onClick={() => set('stops', [...draft.stops, nextColorStop(draft.stops)])}><Plus size={14} /> {t("Szín hozzáadása")}</button>
            <GradientPalette value={{ ...draft, stops: [...draft.stops].sort((a, b) => a.at - b.at) }}
              onChange={(next) => setDraft((old) => ({ ...old, ...next }))} />
          </div>
        </section>
        <section><h3>{t("Forma")}</h3>
          <label className="field">{t("Színátmenet típusa")}<Select aria-label={t("Színátmenet típusa")} value={draft.shape} onChange={(event) => set('shape', event.target.value)}>
            {Object.entries(gradientShapes).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
          </Select></label>
          <Slider label={t("Irány")} unit="°" max={359} value={draft.angle} onChange={(next) => set('angle', next)} />
          <Slider label={t("Méret")} min={50} max={160} value={draft.scale} onChange={(next) => set('scale', next)} />
        </section>
        <section><h3>{t("Mozgás")}</h3>
          <label className="field">{t("Animáció")}<Select aria-label={t("Háttér animációja")} value={draft.motion} onChange={(event) => set('motion', event.target.value)}>
            {Object.entries(gradientMotion).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
          </Select></label>
          {moving && <><label className="field field-inline">{t("Ciklus hossza")}<Seconds value={draft.period} min={0.5} max={20} onChange={(next) => set('period', next)} /></label>
            <Slider label={t("Intenzitás")} value={draft.intensity} onChange={(next) => set('intensity', next)} /></>}
        </section>
  </BackgroundDialog>;
}

const templateTiles = Object.values(backgroundPatterns).map(({ id, label, styles, family, originalLabel = 'Eredeti beállítás' }) => {
  const background = { mode: 'pattern', pattern: readBackgroundPattern({ id }) };
  return { id, label, background, family, styles: styles.length ? [
    { id: 'original', label: originalLabel, background },
    ...styles.map(({ id: style, label }) => ({
      id: style, label, background: { mode: 'pattern', pattern: readBackgroundPattern({ id, style }) },
    })),
  ] : [] };
});
const generatedTiles = templateTiles.filter(({ family }) => !family);
const vantaTiles = templateTiles.filter(({ family }) => family === 'vanta');
const factoryPatternTiles = listBundledLibraryFiles(['background-extension'])
  .filter(({ data }) => data.mode === 'pattern')
  .map((entry) => ({ id: entry.id, label: entry.title, background: previewBackgroundExtension(entry) }));

function PatternTiles({ items, selected, settings, capabilities, onSelect, time = 0 }) {
  return <div className="pattern-library">
    {items.map(({ id, label, background }) => {
      const issue = backgroundCapabilityIssue(background, capabilities);
      return <button key={id} type="button" className="button" title={issue?.blocking ? t(issue.notice) : undefined}
      aria-label={t(label)} aria-pressed={selected === id} onClick={() => { if (selected !== id) onSelect(background); }}>
      {issue?.blocking ? <div className="pattern-unavailable" aria-hidden="true"><Image size={14} /></div>
        : <Preview settings={settings} background={background} time={time} size={144} />}
      <span>{t(label)}</span>
      </button>;
    })}
  </div>;
}

function PatternDialog({ value, settings, capabilities, onApply, onClose }) {
  const [background, setBackground] = useState(() => value.pattern ? value : { ...value, pattern: defaultPattern });
  const draft = background.pattern;
  const setDraft = (next) => setBackground((old) => ({ ...old, pattern: typeof next === 'function' ? next(old.pattern) : next }));
  const pickPattern = ({ pattern }) => setDraft(pattern);
  const template = backgroundPattern(draft);
  const styles = templateTiles.find(({ id }) => id === template.id).styles;
  const set = (key, next) => setDraft((old) => ({ ...old, [key]: next }));

  function setColor(key, index, next) {
    setDraft((old) => ({ ...old, [key]: old[key].map((item, i) => i === index ? next : item) }));
  }

  const issue = backgroundCapabilityIssue(background, capabilities);
  return <BackgroundDialog background={background} settings={settings} moving={movingBackground(background) && !issue?.blocking} size={640} previewIssue={issue}
    summary={`${backgroundPatternLabel(draft)} · ${draft.animated ? t("Animált") : t("Statikus")}`} onDraftChange={setBackground} onApply={onApply} onClose={onClose}
    factoryPatterns={<section><h3>{t('Gyári bővítmények')}</h3>
      <PatternTiles items={factoryPatternTiles} selected={activeBackgroundExtension(background)?.definition.id} settings={settings} capabilities={capabilities} time={1}
        onSelect={(sample) => setBackground((current) => setBackgroundExtension(current, activeBackgroundExtension(sample)))} />
    </section>}>
    <section><h3>Vanta.js</h3>
      {issue && !issue.blocking && <CapabilityWarning issue={issue} />}
      <PatternTiles items={vantaTiles} selected={draft.id} settings={settings} capabilities={capabilities} onSelect={pickPattern} />
    </section>
    <section><h3>{t("Generált minták")}</h3>
      <PatternTiles items={generatedTiles} selected={draft.id} settings={settings} onSelect={pickPattern} />
    </section>
    {styles.length > 0 && <section><h3>{t("Stílusok")}</h3>
      <PatternTiles items={styles} selected={draft.style ?? 'original'} settings={settings} onSelect={pickPattern} />
    </section>}
    <section><h3>{t("Színek")}</h3>
      {template.colorLabels.map((label, index) => <div key={label} className="pattern-color">
        <Color label={t(label)} value={draft.colors[index]} onChange={(next) => setColor('colors', index, next)} />
        {index === 0 || template.colorStrength === false ? <span>{t(label)}</span> : <Slider label={t('{0} erőssége', t(label))} min={0} max={1} step={0.01} unit=""
          value={draft.lightOpacity[index - 1]} onChange={(next) => setColor('lightOpacity', index - 1, next)} />}
      </div>)}
    </section>
    {template.groups.map(({ label, fields, toggle }) => <section key={label}><h3>{t(label)}</h3>
      {fields.filter(({ key }) => !toggle || draft[toggle] || key === toggle).map(({ key, label, type, min, max, step, unit, options }) => {
        if (type === 'motion') return <label className="field" key={key}>{t(label)}
          <Select aria-label={t(label)} value={draft[key] ? 'animated' : 'still'} onChange={(event) => set(key, event.target.value === 'animated')}>
            <option value="animated">{t("Animált")}</option><option value="still">{t("Statikus")}</option>
          </Select>
        </label>;
        if (type === 'toggle') return <label key={key} className="pattern-toggle">
          <input type="checkbox" checked={draft[key]} onChange={(event) => set(key, event.target.checked)} />{t(label)}
        </label>;
        if (type === 'options') return <label className="field" key={key}>{t(label)}
          <Select aria-label={t(label)} value={draft[key]} onChange={(event) => set(key, event.target.value)}>
            {Object.entries(options).map(([value, title]) => <option key={value} value={value}>{t(title)}</option>)}
          </Select>
        </label>;
        return <Slider key={key} label={t(label)} value={draft[key]} min={min} max={max} step={step} unit={unit}
          disabled={key === 'speed' && !draft.animated} onChange={(next) => set(key, next)} />;
      })}
    </section>)}
    <section><button type="button" className="button" onClick={() => setDraft(readBackgroundPattern({ id: draft.id, style: draft.style }))}>{t("Minta alaphelyzetbe állítása")}</button></section>
  </BackgroundDialog>;
}
