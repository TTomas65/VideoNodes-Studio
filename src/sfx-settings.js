// The data of the sound effects card: sounds on sound tracks, the same sounds the AI Three.js card
// has (see three-sounds). Towards other cards it is a single sound file, the mix of its timeline.
import { t } from './i18n';
import { soundMixFile } from './sound-mix';
import { synthFile } from './three-sound-render';
import {
  maxSoundPorts, maxSoundTracks, maxThreeSounds, readThreeSound, readThreeSounds, soundInputKey, soundsEnd,
  storedThreeSound, threeSoundClips, threeSoundScene,
} from './three-sounds';

export const defaultSfx = { soundPorts: 1, soundTracks: 3, sounds: [] };

export function readSfx(data) {
  const { sounds, soundTracks } = readThreeSounds(data);
  return { sounds,
    soundTracks: Number.isFinite(data?.soundTracks) ? soundTracks : Math.max(defaultSfx.soundTracks, soundTracks),
    soundPorts: Number.isFinite(data?.soundPorts) ? Math.min(maxSoundPorts, Math.max(1, Math.round(data.soundPorts))) : 1 };
}

// Where the sounds that have a length of their own end, and recordings played to their end.
function timelineEnd(data, inputs) {
  const wired = new Map(inputs.map((input) => [soundInputKey(input), input]));
  const placed = new Set();
  let end = 0;
  for (const sound of data.sounds ?? []) {
    if (sound.port) {
      if (!wired.has(soundInputKey(sound))) continue;
      placed.add(soundInputKey(sound));
    }
    if (sound.hidden) continue;
    const length = sound.port ? wired.get(soundInputKey(sound)).duration : sound.length;
    const rest = sound.duration ?? (sound.loop ? 0 : Math.max(0, (length ?? 0) - (sound.offset ?? 0)));
    end = Math.max(end, sound.start + rest);
  }
  for (const input of inputs) if (!placed.has(soundInputKey(input))) end = Math.max(end, input.duration || 0);
  return end;
}

/** The sounds as they play, with their files: see threeSoundScene. */
export const sfxScene = (data, inputs) => ({ soundPorts: data.soundPorts ?? 1,
  ...threeSoundScene(data, inputs, timelineEnd(data, inputs), synthFile) });

export const storedSfxScene = (scene) => ({ soundTracks: scene.soundTracks, sounds: scene.sounds.map(storedThreeSound) });

/** What the card is to other cards: its scene and, once something is audible, one file with a length. */
export function sfxSettings(data, inputs) {
  const scene = sfxScene(data, inputs);
  const clips = threeSoundClips(scene.sounds);
  const duration = clips.length ? soundsEnd(scene.sounds) : 0;
  return { ...scene, duration, file: duration ? soundMixFile(clips, duration, `${t('Hangeffektek')}.wav`) : null };
}

/** The settings with a saved timeline loaded: it replaces the own sounds, the wired inputs stay. */
export function withSfxTimeline(data, timeline) {
  const current = readSfx(data);
  const saved = readThreeSounds(timeline);
  const wired = current.sounds.filter((sound) => sound.port);
  // The wired inputs move below the tracks of the saved timeline.
  const moved = wired.map((sound, index) => readThreeSound(
    { ...sound, track: Math.min(maxSoundTracks - 1, saved.soundTracks + index) }, sound.id));
  const sounds = [...saved.sounds.filter((sound) => !sound.port).map((sound) => readThreeSound(sound, crypto.randomUUID())),
    ...moved].slice(0, maxThreeSounds);
  return { ...current, sounds, soundTracks: sounds.reduce((count, sound) => Math.max(count, sound.track + 1), saved.soundTracks) };
}

/** The settings with a saved sound added after the last one. */
export function withSfxSound(data, sound) {
  const current = readSfx(data);
  if (current.sounds.length >= maxThreeSounds) return current;
  const start = current.sounds.reduce((end, item) => Math.max(end, item.start + (item.duration ?? item.length ?? 1)), 0);
  return { ...current, sounds: [...current.sounds, readThreeSound({ ...sound, start, track: 0 }, crypto.randomUUID())] };
}
