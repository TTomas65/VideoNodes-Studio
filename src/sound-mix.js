// Mixes the sounds of a timeline into one WAV file, in the browser's own audio engine. The sound
// effects card hands this file to whatever it is wired into, like an Audio card hands on its upload.
import { localizedError } from './i18n';
import { readLayerFile } from './layer-media';
import { soundRate } from './sound-kit';
import { soundHash, wavBlob } from './three-sound-render';

const kept = 8;
const blobs = new Map();
const files = new Map();

// A fade of its own for each end, so that the two may overlap.
function ramp(context, node, from, to, start, length) {
  const gain = context.createGain();
  gain.gain.setValueAtTime(from, Math.max(0, start));
  gain.gain.linearRampToValueAtTime(to, Math.max(0, start) + length);
  node.connect(gain);
  return gain;
}

/** One stereo WAV of `duration` seconds from clips on a common clock (see threeSoundClips). */
export async function mixSoundClips(clips, duration) {
  if (!clips.length || !(duration > 0)) throw localizedError('Az idővonalon nincs hallható hang.');
  const context = new OfflineAudioContext(2, Math.ceil(duration * soundRate), soundRate);
  const decoded = new Map();
  for (const { data: { file } } of clips) {
    if (!decoded.has(file)) {
      decoded.set(file, readLayerFile(file).then((blob) => blob.arrayBuffer()).then((bytes) => context.decodeAudioData(bytes)));
    }
  }
  await Promise.all(decoded.values());
  for (const clip of clips) {
    const buffer = await decoded.get(clip.data.file);
    const source = context.createBufferSource();
    source.buffer = buffer;
    let node = context.createGain();
    node.gain.value = clip.gain ?? 1;
    source.connect(node);
    if (clip.fadeIn) node = ramp(context, node, 0, 1, clip.start, clip.fadeIn.length);
    if (clip.fadeOut) node = ramp(context, node, 1, 0, clip.end - clip.fadeOut.length, clip.fadeOut.length);
    node.connect(context.destination);
    if (clip.loopDuration) {
      source.loop = true;
      source.loopEnd = Math.min(buffer.duration, clip.loopDuration);
      source.start(clip.start, clip.offset % source.loopEnd);
      source.stop(clip.end);
    } else source.start(clip.start, clip.offset, clip.duration);
  }
  const mixed = await context.startRendering();
  const [left, right] = [mixed.getChannelData(0), mixed.getChannelData(1)];
  // Sounds that add up beyond full scale are turned down together, so that nothing clips.
  let peak = 0;
  for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  if (peak > 0.98) {
    for (let i = 0; i < left.length; i++) {
      left[i] *= 0.98 / peak;
      right[i] *= 0.98 / peak;
    }
  }
  return wavBlob(left, right);
}

/**
 * The mix as a file that is made when first read. The same sounds give the same id, so that what is
 * kept about a file (waveforms, trims) stays until the sound changes.
 */
export function soundMixFile(clips, duration, name) {
  const spec = JSON.stringify([duration, clips.map(({ data, start, offset, duration: length, gain, fadeIn, fadeOut, loopDuration }) =>
    [data.file.id, start, offset, length, gain, fadeIn?.length ?? 0, fadeOut?.length ?? 0, loopDuration ?? 0])]);
  const id = `mix-${soundHash(spec)}-${spec.length}`;
  // Kept by name too: the editor's preview and the card's output name the same mix differently.
  const key = `${id}|${name}`;
  let file = files.get(key);
  if (!file) {
    file = { id, name, load: () => {
      let blob = blobs.get(id);
      if (!blob) {
        blob = mixSoundClips(clips, duration);
        blobs.set(id, blob);
        blob.catch(() => blobs.delete(id));
        if (blobs.size > kept) blobs.delete(blobs.keys().next().value);
      }
      return blob;
    } };
    files.set(key, file);
    if (files.size > 100) files.delete(files.keys().next().value);
  }
  return file;
}
