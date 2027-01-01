// What the AI chats that make sounds share: the AI Three.js card and the sound effects card.
import { generateAiAudio } from './ai-connections';
import { localizedError, t } from './i18n';
import { renderSound, soundErrorText, soundFileSeconds } from './three-sound-render';
import { maxSoundData, maxThreeSounds, readThreeSound } from './three-sounds';

const soundDefaults = async (code) => Object.fromEntries((await renderSound({ code, duration: 0.5 })).controls
  .map(({ key, initial }) => [key, initial]));
// What the model may set on any sound; the code and its values belong to synthesised ones alone.
const placing = ['name', 'track', 'start', 'duration', 'offset', 'volume', 'fadeIn', 'fadeOut', 'loop'];
const pick = (value, keys) => Object.fromEntries(keys.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]));
const samePlug = (a, b) => a.port && a.port === b.port && a.sourceId === b.sourceId;

/**
 * The sounds with an answer worked in. `wanted` are the recordings an audio model is still to make,
 * `changed` the synthesised sounds to try out.
 */
export async function mergeThreeSounds(sounds, { sounds: answered = [], remove = [] }, audio = {}) {
  const gone = new Set(remove);
  // A wired input keeps at least one clip: only further copies of it can be removed.
  const kept = sounds.filter((sound) => !gone.has(sound.id)
    || (sound.port && !sounds.some((other) => other.id !== sound.id && samePlug(sound, other) && !gone.has(other.id))));
  const next = new Map(kept.map((sound) => [sound.id, sound]));
  const changed = [];
  const wanted = [];
  for (const raw of answered) {
    const prior = next.get(raw.id);
    const copied = prior ? null : sounds.find((sound) => sound.id === raw.copyOf);
    const base = prior ?? copied;
    const { generate } = raw;
    if (!prior && generate && typeof generate.text === 'string' && generate.text.trim() && audio[generate.kind]) {
      wanted.push({ kind: generate.kind, text: generate.text.trim().slice(0, 2000), placement: pick(raw, placing) });
      continue;
    }
    const recorded = Boolean(base && (base.port || base.file));
    if (!base && typeof raw.code !== 'string') continue;
    const change = pick(raw, placing);
    if (!recorded) {
      if (typeof raw.code === 'string') change.code = raw.code;
      let values = { ...base?.values, ...raw.values };
      if (base?.values && change.code !== undefined && change.code !== base.code) {
        const [before, after] = await Promise.all([base.code, change.code].map(soundDefaults));
        values = { ...Object.fromEntries(Object.entries(base.values).filter(([key]) => before[key] === after[key])), ...raw.values };
      }
      change.values = values;
    }
    const id = prior ? prior.id : crypto.randomUUID();
    const merged = readThreeSound({ ...base, ...change }, id);
    next.set(id, merged);
    if (!recorded && (!prior || ['code', 'values', 'duration'].some((key) => raw[key] !== undefined))) changed.push(merged);
  }
  return { sounds: [...next.values()].slice(0, maxThreeSounds), changed, wanted };
}

// Runs the synthesised sounds that were made or changed.
export async function checkSounds(run, sounds, progress) {
  return run.timed(async () => {
    const found = [];
    for (const [index, sound] of sounds.entries()) {
      progress({ stage: 'check', checked: index + 1, total: sounds.length, block: sound.name });
      let error = null;
      try {
        const result = await renderSound(sound);
        error = result.error ? soundErrorText(result.error)
          : result.peak < 0.01 ? 'The sound is silent: nothing is audible in it.' : null;
      } catch (issue) { error = issue.uiMessage ?? issue.message; }
      if (error) found.push({ id: sound.id, name: sound.name, error });
    }
    return found;
  });
}

const dataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

// Has the audio models make the music and speech the answer asked for.
export async function record(wanted, audio, sounds, { signal, progress }) {
  const made = [];
  const failed = [];
  for (const [index, { kind, text, placement }] of wanted.entries()) {
    signal?.throwIfAborted();
    const name = String(placement.name || t(kind === 'speech' ? 'Beszéd' : 'Zene'));
    progress({ stage: 'sound', checked: index + 1, total: wanted.length, block: name });
    try {
      const blob = await generateAiAudio({ kind, ...audio[kind], text, signal });
      const src = await dataUrl(blob);
      if (src.length > maxSoundData) throw localizedError('A hangfájl túl nagy.');
      const length = await soundFileSeconds(blob);
      const sound = readThreeSound({
        // Speech is heard to its end; music ends with the picture and fades out.
        ...(kind === 'music' && { fadeOut: 1.5, volume: 0.4 }), ...placement, name,
        duration: kind === 'speech' ? null : placement.duration, file: { src, name }, length, prompt: text,
      }, crypto.randomUUID());
      made.push(kind === 'speech' ? { ...sound, duration: length } : sound);
    } catch (issue) {
      if (signal?.aborted) throw issue;
      failed.push({ name, error: issue.uiMessage ? t(issue.uiMessage) : issue.message });
    }
  }
  return { sounds: [...sounds, ...made].slice(0, maxThreeSounds), ids: made.map(({ id }) => id), failed };
}

// `lengths` are the lengths of the recordings and how long each plays, which the stored form lacks.
export const soundsForModel = (sounds, lengths) => sounds.filter((sound) => !sound.hidden)
  .map(({ id, name, port, file, prompt, code, values, track, start, duration, offset, volume, fadeIn, fadeOut, loop }) => ({
    id, name, track, start, duration: duration ?? lengths.get(id)?.duration, volume, fadeIn, fadeOut,
    ...(port && { wired: true }), ...(file && { recording: true, ...(prompt && { prompt }) }),
    ...((port || file) && { offset, length: lengths.get(id)?.length, ...(loop && { loop }) }),
    ...(code && { code }), ...(values && { values }),
  }));
