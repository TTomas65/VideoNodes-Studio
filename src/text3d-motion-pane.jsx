import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { Euler, Vector3 } from 'three';
import { makeCaptionSand } from './caption-sand';
import { LinePresentationFields } from './caption-line-fields';
import { Seconds, Select } from './fields';
import { formatNumber, t } from './i18n';
import { usePlayback } from './playback';
import { RangeInput } from './range-input';
import {
  letterMotionContext, MIDDLE_STYLES, prepareLetterMotion, spatialScrollModes, spatialScrollOrder,
  STYLES, text3DExitEffects, text3DMiddleEffects, text3DScrollDirections, text3DScrollMotions, text3DTravelDirections,
} from './text3d-motion';
import { defaultText3DMotion } from './text3d-settings';

const phases = { entrance: 'Megjelenés', middle: 'Köztes', exit: 'Eltűnés' };
const timeFields = { entrance: 'entranceTime', middle: 'middleTime', exit: 'exitTime' };
const samples = ['A', 'a', '3', 'D'].map((char, index, list) => ({ char, x: (index - 1.5) * .68,
  context: letterMotionContext({ x: (index - 1.5) * .68, y: 0, w: .65, h: .8, d: .14 }, index, list.length, 2.7, .8) }));
const miniLetters = samples.map(({ context }) => context);
const sampleAngles = { right: 0, left: 180, up: 270, down: 90 };

function makeSample(id, phase, scroll, sand) {
  const motion = { ...defaultText3DMotion, scroll, sand, entrance: 'none', middle: 'none', exit: 'none', float: false,
    entranceTime: 1.35, middleTime: 1.35, hold: phase === 'middle' ? 1.35 : .2, exitTime: 1.35, [phase]: id };
  return prepareLetterMotion({ motion }, miniLetters);
}

function drawMotionSample(ctx, frame) {
  ctx.font = '800 31px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const scroll = frame.scroll;
  const shift = scroll ? 2 * scroll.progress - 1 : 0;
  const rotation = scroll?.rotation && new Euler(...scroll.rotation, spatialScrollOrder);
  const direction = scroll && new Vector3(...scroll.vector);
  if (rotation) direction.applyEuler(rotation);
  const perspective = 1 / (1 - (direction?.z ?? 0) * shift * .72);
  const horizontal = rotation && new Vector3(1, 0, 0).applyEuler(rotation);
  const vertical = rotation && new Vector3(0, 1, 0).applyEuler(rotation);
  for (const [index, letter] of samples.entries()) {
    const pose = frame.letter(index);
    if (pose.sx <= .001 || pose.sy <= .001 || pose.z > 3.9) continue;
    const pixels = 33 * 4 / (4 - pose.z) / (1 + frame.zoom) * perspective;
    ctx.save();
    ctx.translate(104 + (direction?.x ?? 0) * shift * 160 * perspective, 58 - (direction?.y ?? 0) * shift * 95 * perspective);
    if (rotation) ctx.transform(horizontal.x, -horizontal.y, -vertical.x, vertical.y, 0, 0);
    ctx.translate((letter.x + pose.x) * pixels, -pose.y * pixels);
    ctx.rotate(-pose.rz);
    ctx.scale(Math.cos(pose.ry) * pose.sx * pixels / 33, Math.cos(pose.rx) * pose.sy * pixels / 33);
    ctx.fillStyle = '#6f492d';
    for (let depth = 4; depth > 0; depth--) ctx.fillText(letter.char, depth * .7, depth);
    if (pose.glow > .001) {
      ctx.shadowBlur = 20 * pose.glow;
      ctx.shadowColor = frame.glow ?? '#ffcd85';
    }
    ctx.fillStyle = Math.cos(pose.ry) < 0 ? '#a67443' : '#f3d9a8';
    ctx.fillText(letter.char, 0, 0);
    ctx.restore();
  }
}

function MotionSample({ at, animate, sand }) {
  const canvas = useRef(null);
  const particles = useRef(null);
  useEffect(() => {
    const surface = canvas.current;
    const ctx = surface.getContext('2d');
    const frame = animate(at);
    ctx.clearRect(0, 0, surface.width, surface.height);
    if (frame.sand > 0) {
      particles.current ??= makeCaptionSand(ctx, {
        inkBounds: [53, 38, 104, 40], fontSize: 31,
        draw: (_x, _y, _z, _rotation, context) => drawMotionSample(context, frame),
      });
      particles.current(frame.sand, { intensity: 95, density: sand.density, glow: 20, detail: sampleAngles[sand.direction] },
        () => drawMotionSample(ctx, frame));
    } else {
      drawMotionSample(ctx, frame);
    }
  }, [at, animate, sand]);
  return <canvas ref={canvas} width={208} height={117} aria-hidden="true" />;
}

export function Text3DMotionPane({ motion, presentation, duration, onChange, onPresentation, onPlay, playable }) {
  const [selectedPhase, setPhase] = useState('entrance');
  const onlyScroll = motion.entrance === 'scroll';
  const phase = onlyScroll ? 'entrance' : selectedPhase;
  const cards = useMemo(() => (phase === 'middle' ? MIDDLE_STYLES : STYLES)
    .filter(({ id }) => phase !== 'exit' || id !== 'scroll')
    .map(({ id, name, exitName }) => ({ id, name: phase === 'exit' ? exitName ?? name : name,
      animate: makeSample(id, phase, motion.scroll, motion.sand) })), [phase, motion.scroll, motion.sand]);
  const clock = usePlayback(2.15, true, true);
  const time = Math.max(0, Math.floor(clock.time * 20) / 20 - .18) + (phase === 'exit' ? .2 : 0);
  const timeKey = timeFields[phase];
  const current = motion[phase];
  const middle = phase === 'middle';
  const intensity = middle ? 'middleIntensity' : 'intensity';
  const travel = current === 'scroll' || current === 'sand' ? current : null;
  const rotationKey = travel === 'scroll' && spatialScrollModes[motion.scroll.direction];
  const set = (key, value) => onChange({ ...motion, [key]: value });
  const setTravel = (key, value) => set(travel, { ...motion[travel], [key]: value });
  function choose(id) {
    onChange({ ...motion, [phase]: id, hold: middle && id !== 'none' ? Math.max(motion.hold, motion.middleTime) : motion.hold });
  }
  function setTime(next) {
    onChange({ ...motion, [timeKey]: next, hold: middle ? Math.max(motion.hold, next) : motion.hold });
  }
  return <>
    <div className="caption-phase-tabs" role="group" aria-label={t('Animációs fázis')}>
      {Object.entries(phases).map(([id, label]) => <button type="button" className="button" key={id}
        aria-pressed={phase === id} disabled={onlyScroll && id !== 'entrance'} onClick={() => setPhase(id)}>{t(label)}</button>)}
    </div>
    <div className="caption-panel-bar"><h3>{t('Animációminták')}</h3>
      <button type="button" className="icon-button" aria-label={t(clock.playing ? 'Mozgásminták szüneteltetése' : 'Mozgásminták lejátszása')}
        onClick={clock.toggle}>{clock.playing ? <Pause size={15} /> : <Play size={15} />}</button>
    </div>
    <div className="caption-effect-controls">
      {phase === 'entrance' && <LinePresentationFields value={presentation} middleEffects={text3DMiddleEffects} exitEffects={text3DExitEffects}
        maxSeconds={30} traversal={onlyScroll} onChange={onPresentation} />}
      <label className="field">{t(phases[phase])}
        <Select aria-label={t(phases[phase])} value={current} onChange={(event) => choose(event.target.value)}>
          {cards.map(({ id, name }) => <option value={id} key={id}>{t(name)}</option>)}
        </Select>
      </label>
      <label className="field field-inline">{t('Effekt hossza')}
        <Seconds label={t('Effekt hossza')} disabled={current === 'none'} min={current === 'none' ? 0 : .1}
          max={middle ? 120 : 30} value={current === 'none' ? 0 : motion[timeKey]} onChange={setTime} />
      </label>
      {middle && <label className="field field-inline">{t('Köztes teljes ideje')}
        <Seconds label={t('Köztes teljes ideje')} min={current === 'none' ? .1 : motion.middleTime} max={120}
          value={motion.hold} onChange={(next) => set('hold', next)} />
      </label>}
      {middle && current !== 'none' && motion.hold > motion.middleTime &&
        <p className="caption-timing-note">{formatNumber(motion.hold - motion.middleTime)} {t('mp a köztes effekt után')}</p>}
      {travel && <label className="field">{t(travel === 'scroll' ? 'Görgetés iránya' : 'Szemcsemozgás iránya')}
        <Select aria-label={t(travel === 'scroll' ? 'Görgetés iránya' : 'Szemcsemozgás iránya')} value={motion[travel].direction}
          onChange={(event) => setTravel('direction', event.target.value)}>
          {Object.entries(travel === 'scroll' ? text3DScrollDirections : text3DTravelDirections)
            .map(([id, name]) => <option value={id} key={id}>{t(name)}</option>)}
        </Select>
      </label>}
      {rotationKey && Object.entries({ x: 'Térbeli dőlés (X)', y: 'Térbeli fordítás (Y)', z: 'Térbeli forgatás (Z)' }).map(([axis, label]) => {
        const rotation = motion.scroll[rotationKey];
        return <label className="background-slider" key={axis}>
          <span>{t(label)} <span>{rotation[axis]}°</span></span>
          <RangeInput aria-label={t(label)} min={0} max={360} step={1} value={rotation[axis]}
            onChange={(event) => setTravel(rotationKey, { ...rotation, [axis]: Number(event.target.value) })} />
        </label>;
      })}
      {travel === 'scroll' && <label className="field">{t('Betűmozgás görgetés közben')}
        <Select aria-label={t('Betűmozgás görgetés közben')} value={motion.scroll.effect}
          onChange={(event) => setTravel('effect', event.target.value)}>
          {Object.entries(text3DScrollMotions).map(([id, name]) => <option value={id} key={id}>{t(name)}</option>)}
        </Select>
      </label>}
      {travel === 'sand' && <label className="background-slider">
        <span>{t('Szemcsesűrűség')} <span>{motion.sand.density}%</span></span>
        <RangeInput aria-label={t('Szemcsesűrűség')} min={20} max={100} value={motion.sand.density}
          onChange={(event) => setTravel('density', Number(event.target.value))} />
      </label>}
      {[
        [intensity, 'Intenzitás', 2], ...(!middle && !travel ? [['stagger', 'Betűk késleltetése', 3]] : []),
      ].map(([key, label, max]) => <label className="background-slider" key={key}>
        <span>{t(label)}<span>{formatNumber(motion[key])}</span></span>
        <RangeInput aria-label={t(label)} max={max} step={.05} value={motion[key]} onChange={(event) => set(key, Number(event.target.value))} />
      </label>)}
      {middle && <label className="pattern-toggle"><input type="checkbox" checked={motion.float}
        onChange={(event) => set('float', event.target.checked)} />{t('Finom lebegés')}</label>}
      {onlyScroll && <p className="caption-timing-note">{t('Az átgördülés a teljes 3D jelenetet lefedi.')}</p>}
      <div className="caption-effect-actions">
        <button type="button" className="button" disabled={!playable} onClick={() => onPlay(null)}><Play size={14} fill="currentColor" />{t('Teljes animáció')}</button>
        <button type="button" className="button" disabled={!playable || current === 'none'}
          onClick={() => onPlay(phase)}><Play size={14} fill="currentColor" />{t('Effekt animáció')}</button>
      </div>
      <p className="caption-timing-note">{t('Teljes előnézet')} {formatNumber(duration)} {t('mp')}</p>
    </div>
    <div className="caption-sample-grid text3d-motion-grid">
      {cards.map(({ id, name, animate }) => <button type="button" key={`${phase}-${id}`} aria-label={t(name)}
        aria-pressed={current === id} onClick={() => choose(id)}><MotionSample at={time} animate={animate} sand={motion.sand} /><span>{t(name)}</span></button>)}
    </div>
  </>;
}
