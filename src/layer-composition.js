import { captionDuration } from './caption-motion.js';
import { isDefaultLayerTransform, readLayerTransform } from './layer-transform.js';
import { isSpatialText, spatialTextDuration } from './spatial-text.js';
import { readLayerEffects } from './layer-effects';

export const compositionFps = 30;
export const clipFrame = 1 / compositionFps;
export const defaultMaskFeather = 12;
export const defaultLayerEditor = { ports: 3, clips: [] };
export const layerPort = (index) => `layer-${String(index + 1).padStart(2, '0')}`;
export const layerTrackId = (clip) => clip.trackId ?? clip.id;
export const isVisualLayer = ({ kind, adjustment }) =>
  !adjustment && (isSpatialText(kind) || ['image', 'video', 'text', 'background', 'mediaMotion', 'layerEffect', 'effectSample', 'audioVisual', 'manim', 'threejs'].includes(kind));
export const compositionLayers = (composition) => (composition?.layers ?? []).flatMap((clip) =>
  clip.disabled ? [] : clip.composition ? compositionLayers(clip.composition) : [clip]);

const seconds = (value, fallback = 0) => Number.isFinite(value) ? Math.min(86400, Math.max(0, value)) : fallback;
const fileTypes = ['image', 'video', 'audio'];

function readMediaInfo(value) {
  if (!value || typeof value !== 'object') return undefined;
  const phrase = (text) => typeof text === 'string' ? text.slice(0, 60) : undefined;
  const positive = (number) => Number.isFinite(number) && number > 0 ? number : undefined;
  return {
    format: phrase(value.format), videoCodec: phrase(value.videoCodec), audioCodec: phrase(value.audioCodec),
    width: positive(value.width), height: positive(value.height), fps: positive(value.fps),
    channels: positive(value.channels), sampleRate: positive(value.sampleRate), bytes: positive(value.bytes),
  };
}

export function readLayerEditor(value) {
  const ports = Math.max(1, Math.min(100, Number.isInteger(value.ports) ? value.ports : defaultLayerEditor.ports));
  const validPorts = new Set(Array.from({ length: ports }, (_, index) => layerPort(index)));
  const ids = new Set();
  const clips = (Array.isArray(value.clips) ? value.clips : []).flatMap((clip) => {
    if (!clip || typeof clip.id !== 'string' || ids.has(clip.id)) return [];
    const { file, port, sourceId } = clip;
    const link = validPorts.has(port) && typeof sourceId === 'string';
    const stored = typeof file?.id === 'string' && typeof file.name === 'string' && fileTypes.includes(file.kind);
    if (!link && !stored) return [];
    ids.add(clip.id);
    const mask = stored && (file.kind === 'video' || file.kind === 'image') && typeof clip.mask?.id === 'string' && clip.mask.id
      ? { id: clip.mask.id, feather: Math.min(100, seconds(clip.mask.feather, defaultMaskFeather)) } : null;
    const transform = readLayerTransform(clip.transform);
    const effects = readLayerEffects(clip.effects);
    return [{
      id: clip.id, ...(typeof clip.trackId === 'string' && { trackId: clip.trackId }),
      ...(mask && { mask }),
      ...(clip.disabled === true && { disabled: true }),
      ...(typeof clip.audioMuted === 'boolean' && { audioMuted: clip.audioMuted }),
      ...(typeof clip.audioTrackId === 'string' && { audioTrackId: clip.audioTrackId }),
      ...(effects && { effects }),
      ...(!isDefaultLayerTransform(transform) && { transform }),
      start: seconds(clip.start), offset: seconds(clip.offset),
      duration: clip.duration == null ? null : Math.max(clipFrame, seconds(clip.duration, clipFrame)),
      ...(link ? { port, sourceId } : { file: {
        id: file.id, name: file.name, kind: file.kind,
        duration: seconds(file.duration), hasAudio: file.hasAudio === true, info: readMediaInfo(file.info),
      } }),
    }];
  });
  return { ports, clips };
}

export const canSplitLayer = (kind) => kind === 'audio' || kind === 'video' || kind === 'audioVisual' || kind === 'manim' || kind === 'threejs';
export const isSoundClip = (kind) => kind === 'audio' || kind === 'audioVisual';

const cache = new WeakMap();

function addTransitionTracks(layout, transitions, byPort) {
  for (const transition of transitions) {
    let first = -1;
    let previousTrack;
    let used = false;
    let at = layout.length;
    for (const [index, edit] of layout.entries()) {
      const source = edit.file ?? byPort.get(edit.port);
      if (source?.kind === 'transition') used = true;
      if (!source || !isVisualLayer(source) || layerTrackId(edit) === previousTrack) continue;
      if (previousTrack && !used) { at = index; break; }
      if (first < 0) first = index;
      previousTrack = layerTrackId(edit);
      used = false;
    }
    if (at === layout.length && first >= 0) at = first + 1;
    layout.splice(at, 0, transition);
  }
}

const epsilon = 1e-7;
const layerAt = (clip, time) => clip.start <= time + epsilon && clip.end > time + epsilon;

export function transitionPairs(layers) {
  const tracks = [...Map.groupBy(layers, layerTrackId).values()];
  const pairs = new Map();
  const byStart = (a, b) => a.start - b.start;
  for (const [row, track] of tracks.entries()) {
    if (track[0].kind !== 'transition') continue;
    const above = tracks.slice(0, row).findLast(([clip]) => isVisualLayer(clip));
    if (!above) continue;
    const below = tracks.slice(row + 1).filter(([clip]) => isVisualLayer(clip));
    for (const clip of track) {
      // Pick the destination at the start so a nearer clip cannot take over mid-transition.
      const target = below.find((items) => items.some((item) => layerAt(item, clip.start)));
      if (!target) continue;
      const intersects = (item) => item.start <= clip.end + epsilon && item.end >= clip.start - epsilon;
      const outgoing = above.filter(intersects).sort(byStart);
      if (outgoing.length) pairs.set(clip.id, { clip, outgoing, incoming: target.filter(intersects).sort(byStart) });
    }
  }
  return pairs;
}

function transitionFrame(clips, time, fps) {
  const current = clips.find((clip) => layerAt(clip, time));
  if (current) return { clip: current, time };
  const clip = clips.findLast((clip) => clip.start <= time) ?? clips[0];
  return { clip, time: Math.max(clip.start, Math.min(time, clip.end - 1 / fps)) };
}

export function layerFramePlan(composition, time, fps) {
  const hidden = new Set();
  const reserved = new Set();
  const active = new Map();
  for (const pair of composition.transitions.values()) {
    const { clip, outgoing, incoming } = pair;
    if (time < clip.start - epsilon) continue;
    if (time >= clip.end - epsilon) {
      for (const layer of outgoing) {
        if (layer.start < clip.end - epsilon) hidden.add(layer.id);
      }
      continue;
    }
    const from = transitionFrame(outgoing, time, fps);
    const to = transitionFrame(incoming, time, fps);
    const fromTrack = layerTrackId(from.clip);
    const toTrack = layerTrackId(to.clip);
    if (reserved.has(fromTrack) || reserved.has(toTrack)) continue;
    reserved.add(fromTrack);
    reserved.add(toTrack);
    active.set(clip.id, { clip, from, to });
  }
  return composition.layers.flatMap((clip) => {
    const transition = active.get(clip.id);
    if (transition) return [transition];
    return !clip.disabled && (clip.adjustment || isVisualLayer(clip)) && !reserved.has(layerTrackId(clip)) && !hidden.has(clip.id) && layerAt(clip, time)
      ? [{ clip, time }] : [];
  });
}

export function makeLayerComposition(settings, sources) {
  const previous = cache.get(settings);
  if (previous?.sources.length === sources.length && sources.every((source, index) => {
    const old = previous.sources[index];
    return source.port === old.port && source.id === old.id && source.data === old.data &&
      source.background === old.background && source.backgroundId === old.backgroundId &&
      source.composition === old.composition && source.adjustment === old.adjustment;
  })) return previous.composition;

  const byPort = new Map(sources.map((source) => [source.port, source]));
  const stored = (settings.clips ?? []).filter((clip) => clip.file || byPort.get(clip.port)?.id === clip.sourceId);
  const known = new Set(stored.map(({ port }) => port));
  const newClips = sources.filter(({ port }) => !known.has(port)).map(({ port, id, kind }) => ({
    kind, clip: { id: `${port}:${id}`, port, sourceId: id, start: 0, offset: 0, duration: null },
  }));
  const layout = [...newClips.filter(({ kind }) => kind !== 'background' && kind !== 'transition').map(({ clip }) => clip),
    ...stored, ...newClips.filter(({ kind }) => kind === 'background').map(({ clip }) => clip)];
  addTransitionTracks(layout, newClips.filter(({ kind }) => kind === 'transition').map(({ clip }) => clip), byPort);
  const clips = layout.flatMap((edit) => {
    const { file, start, offset } = edit;
    const source = byPort.get(edit.port);
    const kind = file?.kind ?? source?.kind;
    const data = source?.data;
    const composition = source?.composition;
    if (source?.adjustment) {
      const duration = edit.duration ?? 4;
      return [{ ...edit, edit, kind, adjustment: source.adjustment, duration, end: start + duration }];
    }
    if (composition) {
      if (!composition.duration) return [];
      const duration = edit.duration ?? composition.duration;
      return [{ ...edit, edit, kind, data, composition, duration, end: start + duration }];
    }
    if ((kind === 'text' || isSpatialText(kind)) && !data.text.trim()) return [];
    const length = file?.duration ?? (kind === 'text' ? captionDuration(data)
      : isSpatialText(kind) ? spatialTextDuration(kind, data) : isSoundClip(kind) || kind === 'manim' || kind === 'threejs' ? data.duration : kind === 'transition' ? data.seconds : 0);
    const timedMedia = canSplitLayer(kind);
    const available = length - offset;
    if (timedMedia && (available <= 0 || (isSoundClip(kind) && !file && !data.file))) return [];
    const duration = timedMedia ? Math.min(available, edit.duration ?? available)
      : edit.duration ?? (kind === 'text' || isSpatialText(kind) || kind === 'transition' ? Math.max(clipFrame, length) : kind === 'image' ? 4 : 0);
    return [{ ...edit, edit, kind, data, background: source?.background, backgroundId: source?.backgroundId, duration, end: start + duration }];
  });
  const foregroundEnd = clips.reduce((end, clip) => clip.duration && clip.kind !== 'transition' ? Math.max(end, clip.end) : end, 0);
  const soundClock = ({ file, start, offset }) => JSON.stringify([file.id, Math.round((offset - start) * 1e6)]);
  const originalVideo = Map.groupBy(clips.filter(clip => !clip.mask && hasVideoSound(clip)), soundClock);
  const layers = clips.map((clip) => {
    if (clip.mask && clip.audioTrackId == null && hasVideoSound(clip)) {
      const source = originalVideo.get(soundClock(clip))?.find(original => original.end > clip.start && original.start < clip.end);
      if (source) return { ...clip, audioTrackId: source.audioTrackId ?? layerTrackId(source) };
    }
    if (clip.duration) return clip;
    const duration = Math.max(4, foregroundEnd - clip.start);
    return { ...clip, duration, end: clip.start + duration };
  });
  const duration = layers.reduce((end, clip) => Math.max(end, clip.end), 0);
  const composition = { layout, layers, duration, transitions: transitionPairs(layers.filter(clip => !clip.disabled)) };
  cache.set(settings, { sources, composition });
  return composition;
}

export function layerSound(clip) {
  if (hasVideoSound(clip) && !videoSoundMuted(clip)) return { file: clip.file };
  if (clip.kind === 'audio' && !clip.disabled) return clip.file ? { file: clip.file } : clip.data;
  if (clip.kind === 'audioVisual' && !videoSoundMuted(clip) && clip.data.file) return { file: clip.data.file };
  return null;
}

export const hasVideoSound = (clip) => clip.kind === 'video' && clip.file?.hasAudio === true;
// Azok a klipek, amelyek hangja a sáv hangszóró gombjával némítható.
export const hasMutableSound = (clip) => hasVideoSound(clip) || clip.kind === 'audioVisual'
  || (clip.kind === 'threejs' && Boolean(clip.data?.sounds?.length));
export const videoSoundMuted = (clip) => clip.audioMuted ?? Boolean(clip.mask);

export function makeMaskedLayer(clip, { id, mask, start, duration, feather }) {
  return { id, file: clip.file, start: clip.start + start, offset: clip.offset + start, duration,
    transform: clip.transform, effects: clip.effects, mask: { id: mask, feather },
    ...(hasVideoSound(clip) && { audioMuted: true, audioTrackId: clip.audioTrackId ?? layerTrackId(clip) }) };
}

export function splitLayer(clip, time, id) {
  const cut = time - clip.start;
  if (!canSplitLayer(clip.kind) || cut < clipFrame - 1e-7 || clip.duration - cut < clipFrame - 1e-7) return null;
  return [
    { ...clip.edit, duration: cut, effects: clip.effects?.entrance ? { entrance: clip.effects.entrance } : undefined },
    { ...clip.edit, id, trackId: clip.trackId ?? clip.id, start: time, offset: clip.offset + cut, duration: clip.duration - cut,
      effects: clip.effects?.exit ? { exit: clip.effects.exit } : undefined },
  ];
}
