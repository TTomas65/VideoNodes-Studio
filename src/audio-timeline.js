const minClipLength = .01;
const epsilon = 1e-7;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const byStart = (left, right) => left.start - right.start;
export const audioFadeCurves = {
  linear: { label: 'Egyenletes', filter: 'tri', gain: (value) => value },
  smooth: { label: 'Simított', filter: 'hsin', gain: (value) => (1 - Math.cos(Math.PI * value)) / 2 },
  equalPower: { label: 'Egyenlő teljesítményű', filter: 'qsin', gain: (value) => Math.sin(Math.PI * value / 2) },
};

function readFade(fade) {
  return Number.isFinite(fade?.start) && fade.start >= 0 && Number.isFinite(fade.length) && fade.length > 0 &&
    Number.isSafeInteger(Math.ceil((fade.start + fade.length) * 48000))
    ? { start: fade.start, length: fade.length }
    : undefined;
}

export function readAudioEdits(value, count) {
  if (!value || typeof value !== 'object') return undefined;
  const entries = {};
  for (const [key, edit] of Object.entries(value)) {
    const port = Number(key);
    if (!Number.isSafeInteger(port) || String(port) !== key || port < 0 || port >= count ||
      typeof edit?.fileId !== 'string' || !Array.isArray(edit.clips)) continue;
    const ids = new Set();
    const clips = [];
    for (const clip of edit.clips) {
      if (typeof clip?.id !== 'string' || !clip.id || ids.has(clip.id) || !Number.isFinite(clip.start) || clip.start < 0 ||
        !Number.isFinite(clip.offset) || clip.offset < 0 || !Number.isFinite(clip.duration) || clip.duration <= 0 ||
        !Number.isSafeInteger(Math.ceil((clip.start + clip.duration + clip.offset) * 48000))) continue;
      ids.add(clip.id);
      const fadeIn = readFade(clip.fadeIn);
      const fadeOut = readFade(clip.fadeOut);
      clips.push({ id: clip.id, start: clip.start, offset: clip.offset, duration: clip.duration,
        ...(fadeIn && { fadeIn }), ...(fadeOut && { fadeOut }) });
    }
    entries[port] = { fileId: edit.fileId, clips: clips.sort(byStart) };
  }
  return Object.keys(entries).length ? entries : undefined;
}

export function makeAudioTracks(inputs, edits) {
  let defaultStart = 0;
  return inputs.map(({ data, port }) => {
    const length = data.file && data.duration > 0 ? data.duration : 0;
    const edit = edits?.[port];
    const original = length ? [{ id: 'original', start: defaultStart, offset: 0, duration: length }] : [];
    const stored = length && edit?.fileId === data.file.id ? edit.clips : original;
    const clips = [];
    for (const clip of stored) {
      const duration = Math.min(clip.duration, length - clip.offset);
      if (duration <= 0 || clip.start + epsilon < (clips.at(-1)?.end ?? 0)) continue;
      clips.push({ ...clip, duration, port, data, end: clip.start + duration });
    }
    defaultStart += length;
    return { data, port, clips };
  });
}

export function storeAudioTrack(edits, track, clips) {
  return { ...edits, [track.port]: { fileId: track.data.file.id,
    clips: clips.slice().sort(byStart).map(({ id, start, offset, duration, fadeIn, fadeOut }) =>
      ({ id, start, offset, duration, ...(fadeIn && { fadeIn }), ...(fadeOut && { fadeOut }) })) } };
}

export function splitAudioClip(clip, at, nextId) {
  const length = at - clip.start;
  if (length < minClipLength || clip.duration - length < minClipLength) return null;
  return [{ ...clip, duration: length }, { ...clip, id: nextId, start: at, offset: clip.offset + length, duration: clip.duration - length }];
}

export function moveAudioClip(track, clip, position) {
  if (!Number.isFinite(position) || !Number.isSafeInteger(Math.ceil((position + clip.duration + clip.offset) * 48000))) return null;
  const requested = Math.max(0, Math.round(position * 1000) / 1000);
  let left = 0;
  let start = Infinity;
  function consider(right) {
    if (right + epsilon < left) return;
    const candidate = clamp(requested, left, Math.max(left, right));
    if (Math.abs(candidate - requested) < Math.abs(start - requested)) start = candidate;
  }
  for (const other of track.clips) {
    if (other.id === clip.id) continue;
    consider(other.start - clip.duration);
    left = other.end;
  }
  consider(Infinity);
  return Math.abs(start - clip.start) < epsilon ? null : { ...clip, start };
}

export function setAudioFade(clip, key, value) {
  const length = clamp(Number(value) || 0, 0, clip.duration);
  return { ...clip, [key]: length > 0 ? { start: clip.offset + (key === 'fadeIn' ? 0 : clip.duration - length), length } : undefined };
}

export function audioGain(clip, time) {
  const at = clip.offset + time - clip.start;
  const { fadeIn, fadeOut } = clip;
  const enter = fadeIn ? audioFadeCurves[fadeIn.curve ?? 'linear'].gain(clamp((at - fadeIn.start) / fadeIn.length, 0, 1)) : 1;
  const exit = fadeOut ? audioFadeCurves[fadeOut.curve ?? 'linear'].gain(clamp(1 - (at - fadeOut.start) / fadeOut.length, 0, 1)) : 1;
  return enter * exit * (clip.gain ?? 1);
}
