// The sounds of the AI Three.js card, on sound tracks of their own. A sound is one of three kinds:
// an effect written as code and synthesised (see sound-kit), a sound file made by an audio model,
// or an Audio card wired into the card.
import { readValues } from './block-params.js';

export const maxThreeSounds = 80;
export const maxSoundTracks = 8;
export const maxSoundPorts = 8;
export const maxSynthSeconds = 60;
export const maxSoundCode = 12000;
/** Characters of the data URL of a sound file kept in the card. */
export const maxSoundData = 16 * 1024 * 1024;
const maxSeconds = 600;
const shortest = 1 / 30;

const number = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const text = (value, length, fallback = '') => typeof value === 'string' ? value.slice(0, length) : fallback;
const audioData = /^data:audio\/[a-z0-9.+-]+;base64,/i;

export const isSoundPort = (port) => typeof port === 'string' && port.startsWith('audio-');
export const soundInputKey = ({ port, sourceId }) => `${port}:${sourceId}`;

export function readThreeSound(value, id = value?.id) {
  const linked = isSoundPort(value?.port) && typeof value.sourceId === 'string';
  const own = !linked && typeof value?.file?.src === 'string' && value.file.src.length <= maxSoundData
    && audioData.test(value.file.src) ? value.file : null;
  const recorded = linked || Boolean(own);
  const values = recorded ? null : readValues(value?.values);
  const soundId = typeof id === 'string' && id ? id : crypto.randomUUID();
  return {
    id: soundId,
    name: text(value?.name, 80, 'Hang') || 'Hang',
    ...(linked && { port: value.port.slice(0, 16), sourceId: value.sourceId.slice(0, 128) }),
    ...(own && { file: { id: text(own.id, 128) || soundId, src: own.src, name: text(own.name, 160, 'Hang') },
      length: number(value.length, shortest, 3600, 1) }),
    ...(own && value.prompt && { prompt: text(value.prompt, 2000) }),
    ...(!recorded && { code: text(value?.code, maxSoundCode) }),
    ...(values && { values }),
    track: Math.round(number(value?.track, 0, maxSoundTracks - 1, 0)),
    start: number(value?.start, 0, maxSeconds, 0),
    // A recording without a length of its own plays as long as the animation, or its file, lasts.
    duration: recorded ? (Number.isFinite(value?.duration) ? number(value.duration, shortest, maxSeconds, 1) : null)
      : number(value?.duration, 0.05, maxSynthSeconds, 1),
    offset: recorded ? number(value?.offset, 0, 3600, 0) : 0,
    volume: number(value?.volume, 0, 2, 1),
    fadeIn: number(value?.fadeIn, 0, 30, 0),
    fadeOut: number(value?.fadeOut, 0, 30, 0),
    ...(recorded && value?.loop === true && { loop: true }),
    ...(value?.hidden === true && { hidden: true }),
  };
}

export function readThreeSounds(value) {
  const ids = new Set();
  const sounds = (Array.isArray(value?.sounds) ? value.sounds : []).slice(0, maxThreeSounds).map((item) => {
    const sound = readThreeSound(item, ids.has(item?.id) ? undefined : item?.id);
    ids.add(sound.id);
    return sound;
  });
  const used = sounds.reduce((count, sound) => Math.max(count, sound.track + 1), 1);
  return { sounds, soundTracks: Math.round(number(value?.soundTracks, used, maxSoundTracks, used)) };
}

// The first sound track that is free for the whole of a new sound.
export function freeSoundTrack(sounds, tracks, start, duration) {
  for (let track = 0; track < maxSoundTracks; track++) {
    if (!sounds.some((sound) => sound.track === track && sound.start < start + duration
      && sound.start + (sound.duration ?? sound.length ?? 1) > start)) return track;
  }
  return Math.max(0, tracks - 1);
}

/**
 * The sounds as they play: only wired inputs remain, new ones get a clip, and every sound has its
 * file and a length. `pictureEnd` is where the animation ends, `synthFile` renders an effect.
 */
export function threeSoundScene(data, inputs, pictureEnd, synthFile) {
  const wired = new Map(inputs.map((input) => [soundInputKey(input), input]));
  const sounds = (data.sounds ?? []).filter((sound) => !sound.port || wired.has(soundInputKey(sound)));
  const placed = new Set(sounds.filter((sound) => sound.port).map(soundInputKey));
  let soundTracks = data.soundTracks ?? 1;
  for (const input of inputs) {
    if (placed.has(soundInputKey(input))) continue;
    const track = freeSoundTrack(sounds, soundTracks, 0, Math.max(pictureEnd, input.duration || 1));
    soundTracks = Math.max(soundTracks, track + 1);
    sounds.push(readThreeSound({ port: input.port, sourceId: input.sourceId, name: input.name, track },
      `sound:${soundInputKey(input)}`));
  }
  return {
    soundTracks,
    sounds: sounds.map((sound) => {
      if (!sound.port && !sound.file) return { ...sound, length: sound.duration, file: synthFile(sound) };
      const source = sound.port ? wired.get(soundInputKey(sound)) : null;
      const file = source ? source.file : sound.file;
      const length = source ? source.duration : sound.length;
      const open = sound.duration == null;
      const rest = Math.max(0, length - sound.offset);
      let duration = sound.duration;
      if (open) {
        const until = pictureEnd > sound.start ? pictureEnd - sound.start : Infinity;
        duration = Math.min(sound.loop && Number.isFinite(until) ? Infinity : rest, until);
      } else if (!sound.loop && rest > 0) duration = Math.min(duration, rest);
      return { ...sound, open, length, file: file ?? null, duration: Math.max(shortest, duration || 1) };
    }),
  };
}

export function storedThreeSound({ open, ...sound }) {
  const kept = { ...sound };
  if (sound.port || !sound.file?.src) delete kept.file;
  if (sound.port || !kept.file) delete kept.length;
  if (open) kept.duration = null;
  return kept;
}

export const soundsEnd = (sounds) => (sounds ?? []).reduce((end, sound) =>
  sound.hidden || !sound.file ? end : Math.max(end, sound.start + sound.duration), 0);

/** The audible sounds as audio clips on the card's own clock, as the players and FFmpeg take them. */
export const threeSoundClips = (sounds) => (sounds ?? []).flatMap((sound) => {
  if (sound.hidden || !sound.file || !sound.volume) return [];
  const { offset, duration } = sound;
  const fadeIn = Math.min(sound.fadeIn, duration);
  const fadeOut = Math.min(sound.fadeOut, duration);
  return [{ id: sound.id, data: { file: sound.file }, start: sound.start, end: sound.start + duration, offset, duration,
    gain: sound.volume,
    ...(sound.loop && sound.length > 0 && { loopDuration: sound.length }),
    ...(fadeIn > 0 && { fadeIn: { start: offset, length: fadeIn } }),
    ...(fadeOut > 0 && { fadeOut: { start: offset + duration - fadeOut, length: fadeOut } }) }];
});
