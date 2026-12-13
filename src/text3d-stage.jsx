import { useEffect, useRef, useState } from 'react';
import { Layers2, Lightbulb, Move3D } from 'lucide-react';
import { formatNumber, t } from './i18n';
import { RangeInput } from './range-input';
import { defaultText3DLight, defaultText3DShadow, text3DLightIntensity, text3DScale, text3DShadowFields } from './text3d-settings';

const lightNames = { studio: 'Stúdiófény', key: 'Reflektor', rim: 'Peremfény' };
const wrapAngle = (angle) => ((Math.round(angle) % 360 + 540) % 360) - 180;
const positionOffset = (value) => Math.max(-100, Math.min(100, Math.round(value)));
const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function lightSettings(data, light) {
  return data.lighting?.[light] ?? defaultText3DLight;
}

function setLightSettings(data, light, patch) {
  return { ...data, lighting: { ...data.lighting, [light]: { ...lightSettings(data, light), ...patch } } };
}

function rotate(data, mode, light, origin, x, y) {
  if (mode === 'object') {
    return { ...data, position: { ...data.position, rx: wrapAngle(origin.rx + y), ry: wrapAngle(origin.ry + x) } };
  }
  return setLightSettings(data, light, { tilt: wrapAngle(origin.tilt + y), turn: wrapAngle(origin.turn + x) });
}

function moveText(data, origin, x, y) {
  return { ...data, position: { ...data.position, x: positionOffset(origin.x + x), y: positionOffset(origin.y + y) } };
}

function resize(data, mode, light, factor) {
  if (mode === 'object') {
    const scale = text3DScale(Math.round(data.position.scale * factor));
    return { ...data, position: { ...data.position, scale } };
  }
  const current = lightSettings(data, light);
  const intensity = text3DLightIntensity(Math.round((current.intensity || (factor > 1 ? .05 : 0)) * factor * 100) / 100);
  return setLightSettings(data, light, { intensity });
}

function LightControls({ draft, setDraft, light, onSelect }) {
  const settings = lightSettings(draft, light);
  const set = (key, value) => setDraft((current) => setLightSettings(current, light, { [key]: value }));
  return <div className="text3d-light-controls">
    <div className="text3d-light-selection" role="group" aria-label={t('Fényforrás kiválasztása')}>
      {Object.entries(lightNames).map(([id, name]) =>
        <button className="button" type="button" key={id} aria-pressed={light === id} onClick={() => onSelect(id)}>{t(name)}</button>)}
    </div>
    <div className="text3d-light-fields">
      {[
        ['turn', 'Fény vízszintes szöge', -180, 180, settings.turn, '°'],
        ['tilt', 'Fény függőleges szöge', -180, 180, settings.tilt, '°'],
        ['intensity', 'Fényerő', 0, 400, Math.round(settings.intensity * 100), '%'],
      ].map(([key, label, min, max, value, unit]) => <label key={key} className="background-slider">
        <span>{t(label)}<span>{formatNumber(value)}{unit}</span></span>
        <RangeInput aria-label={t(label)} min={min} max={max} value={value}
          onChange={(event) => set(key, Number(event.target.value) / (key === 'intensity' ? 100 : 1))} />
      </label>)}
    </div>
    {light === 'studio' && <div className="text3d-light-actions">
      <label className="pattern-toggle"><input type="checkbox" checked={Boolean(settings.directed)}
        onChange={(event) => set('directed', event.target.checked)} />{t('Irányított stúdiófény')}</label>
      <button className="button" type="button" onClick={() => setDraft((current) => ({ ...current, lighting: {
        studio: { ...defaultText3DLight, turn: 180, directed: true }, key: { ...defaultText3DLight, intensity: 0 },
        rim: { ...defaultText3DLight, intensity: 0 },
      } }))}>{t('Hátsó világítás')}</button>
      <button className="button" type="button" onClick={() => setDraft((current) => ({ ...current, lighting: undefined }))}>
        {t('Világítás alaphelyzetbe')}</button>
    </div>}
  </div>;
}

function ShadowControls({ shadow, onChange }) {
  return <div className="text3d-shadow-controls">
    <label className="pattern-toggle">
      <input type="checkbox" checked={shadow.enabled} onChange={(event) => onChange('enabled', event.target.checked)} />
      {t('Vetett árnyék')}
    </label>
    {shadow.enabled && <div className="text3d-shadow-fields">
        {Object.entries(text3DShadowFields).map(([key, { label, max, step, unit }]) => (
          <label className="background-slider" key={key}>
            <span>{t(label)}<span>{formatNumber(shadow[key], { maximumFractionDigits: 1 })}{unit}</span></span>
            <RangeInput aria-label={t(label)} max={max} step={step} value={shadow[key]}
              onChange={(event) => onChange(key, Number(event.target.value))} />
          </label>
        ))}
    </div>}
  </div>;
}

export function Text3DStage({ canvas, width, height, loading, draft, setDraft, children }) {
  const [mode, setMode] = useState(null);
  const [light, setLight] = useState('studio');
  const gesture = useRef(null);
  const interactive = mode === 'lights' || mode === 'object';
  const hint = mode === 'lights' ? 'Húzd az egeret a fényirányhoz. Görgess a fényerőhöz.'
    : mode === 'object' ? 'Bal egérgombbal forgathatsz, középsővel mozgathatsz, görgővel nagyíthatsz.' : null;

  useEffect(() => {
    if (!interactive) return;
    const surface = canvas.current;
    function wheel(event) {
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? surface.clientHeight : 1);
      setDraft((current) => resize(current, mode, light, Math.exp(-Math.max(-450, Math.min(450, pixels)) * .0016)));
    }
    surface.addEventListener('wheel', wheel, { passive: false });
    return () => surface.removeEventListener('wheel', wheel);
  }, [canvas, interactive, light, mode, setDraft]);

  function choose(next) {
    gesture.current = null;
    setMode(mode === next ? null : next);
  }

  function start(event) {
    const pan = mode === 'object' && event.button === 1;
    if (!interactive || (event.button !== 0 && !pan) || gesture.current) return;
    if (pan) event.preventDefault();
    const surface = event.currentTarget;
    surface.setPointerCapture(event.pointerId);
    surface.focus({ preventScroll: true });
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, pan,
      origin: mode === 'object' ? draft.position : lightSettings(draft, light),
      width: surface.clientWidth, height: surface.clientHeight };
  }

  function move(event) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    const x = event.clientX - active.x;
    const y = event.clientY - active.y;
    const degrees = 180 / Math.max(240, active.width);
    setDraft((current) => active.pan
      ? moveText(current, active.origin, 100 * x / active.width, 100 * y / active.height)
      : rotate(current, mode, light, active.origin, x * degrees, y * degrees));
  }

  function stop(event) {
    if (gesture.current?.id === event.pointerId) gesture.current = null;
  }

  function keyboard(event) {
    if (!interactive) return;
    if (Object.hasOwn(arrows, event.key)) {
      event.preventDefault();
      const [x, y] = arrows[event.key];
      setDraft((current) => mode === 'object' && event.shiftKey
        ? moveText(current, current.position, x * 2, y * 2)
        : rotate(current, mode, light, mode === 'object' ? current.position : lightSettings(current, light), x * 5, y * 5));
    } else if (['+', '=', '-'].includes(event.key)) {
      event.preventDefault();
      setDraft((current) => resize(current, mode, light, event.key === '-' ? 1 / 1.08 : 1.08));
    }
  }

  return <>
    <div className="text3d-view-tools" role="group" aria-label={t('Előnézeti eszközök')}>
      <button className="button" type="button" aria-pressed={mode === 'object'} onClick={() => choose('object')}>
        <Move3D size={23} />{t('Mozgatás és nagyítás')}
      </button>
      <button className="button" type="button" aria-pressed={mode === 'lights'} onClick={() => choose('lights')}>
        <Lightbulb size={23} />{t('Fények beállítása')}
      </button>
      <button className="button" type="button" aria-pressed={mode === 'shadow'} onClick={() => choose('shadow')}>
        <Layers2 size={23} />{t('Árnyék beállításai')}
      </button>
    </div>
    {mode === 'lights' && <LightControls draft={draft} setDraft={setDraft} light={light} onSelect={setLight} />}
    {mode === 'shadow' && <ShadowControls shadow={draft.shadow ?? defaultText3DShadow} onChange={(key, value) =>
      setDraft((current) => ({ ...current, shadow: { ...(current.shadow ?? defaultText3DShadow), [key]: value } }))} />}
    <div className="text3d-stage" aria-busy={loading} style={{ '--preview-aspect': width / height }}>
      {children}
      <canvas ref={canvas} width={width} height={height} aria-label={t('3D szöveg előnézete')} data-interaction={interactive ? mode : undefined}
        title={hint && t(hint)} tabIndex={interactive ? 0 : undefined} onPointerDown={start} onPointerMove={move}
        onAuxClick={(event) => { if (mode === 'object' && event.button === 1) event.preventDefault(); }}
        onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onKeyDown={keyboard} />
    </div>
  </>;
}
