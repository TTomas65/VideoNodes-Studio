import { audioFadeCurves } from './audio-timeline';
import { isSoundClip } from './layer-composition.js';
import { readTransitionTuning, transitionEffects } from './transitions';

export const clipPhases = ['entrance', 'exit'];
export const canAnimateClip = ({ kind }) => kind === 'video' || kind === 'image';
export const clipEffectName = (clip, phase) => isSoundClip(clip.kind)
  ? (phase === 'entrance' ? 'Hang felerősödése' : 'Hang lehalkulása')
  : (phase === 'entrance' ? 'Megjelenés' : 'Eltűnés');
export const clipTransitions = Object.fromEntries(
  ['dissolve', 'push', 'wipe', 'iris', 'spin', 'zoom'].map(effect => [effect, transitionEffects[effect]]),
);

export function readLayerEffects(value) {
  const effects = {};
  for (const phase of clipPhases) {
    const saved = value?.[phase];
    if (!Number.isFinite(saved?.seconds) || saved.seconds <= 0) continue;
    const { effect } = saved;
    const seconds = Math.min(86400, saved.seconds);
    if (Object.hasOwn(audioFadeCurves, effect)) effects[phase] = { effect, seconds };
    else if (Object.hasOwn(clipTransitions, effect)) {
      effects[phase] = { effect, seconds, options: readTransitionTuning({ [effect]: saved.options })[effect] };
    }
  }
  return Object.keys(effects).length ? effects : undefined;
}

export function clipPhase(clip, phase) {
  const choices = isSoundClip(clip.kind) ? audioFadeCurves : canAnimateClip(clip) ? clipTransitions : null;
  const settings = clip.effects?.[phase];
  if (!settings || !choices || !Object.hasOwn(choices, settings.effect)) return null;
  const opposite = clip.effects?.[phase === 'entrance' ? 'exit' : 'entrance'];
  const total = settings.seconds + (opposite && Object.hasOwn(choices, opposite.effect) ? opposite.seconds : 0);
  return { ...settings, seconds: settings.seconds * Math.min(1, clip.duration / total) };
}

// A hangklip be- és lekeverésének pillanatnyi szorzója a klip elejétől mérve.
export function clipSoundGain(clip, elapsed) {
  const enter = clipPhase(clip, 'entrance');
  const exit = clipPhase(clip, 'exit');
  const ramp = (phase, value) => audioFadeCurves[phase.effect].gain(Math.max(0, Math.min(1, value)));
  return (enter ? ramp(enter, elapsed / enter.seconds) : 1) * (exit ? ramp(exit, (clip.duration - elapsed) / exit.seconds) : 1);
}

export function clipVisualEffect(clip, time, fps) {
  if (!clip.effects || !canAnimateClip(clip)) return null;
  const elapsed = Math.max(0, time - clip.start);
  const enter = clipPhase(clip, 'entrance');
  if (enter && elapsed < enter.seconds) return { ...enter, progress: 1 - elapsed / enter.seconds };
  const exit = clipPhase(clip, 'exit');
  if (!exit || elapsed < clip.duration - exit.seconds) return null;
  const last = Math.max(0, (Math.ceil(clip.end * fps - 1e-8) - 1) / fps - (clip.end - exit.seconds));
  const progress = last < 1e-7 ? 1 : Math.min(1, (elapsed - (clip.duration - exit.seconds)) / last);
  return { ...exit, progress };
}
