import { mergeManimFonts, readManimFonts } from './manim-fonts';
import { mergeManimImages, readManimImages } from './manim-images';
import { pictureExits } from './manim-picture';

// Data model of the AI ManimGX card: independent code blocks, and the background cards
// wired into it, placed on layered tracks.
export const manimFrame = 1 / 30;
export const maxManimBlocks = 60;
export const maxManimTracks = 12;
export const maxManimPorts = 8;
export const maxManimCode = 20000;
export const maxManimSeconds = 600;
export const defaultManimSeconds = 4;

export const defaultManim = { ports: 1, tracks: 3, blocks: [] };

const number = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const text = (value, length, fallback = '') => typeof value === 'string' ? value.slice(0, length) : fallback;

// Only the angles that are set are kept.
const turns = (value, limits) => Object.fromEntries(Object.entries(limits)
  .map(([key, limit]) => [key, Math.round(number(value?.[key], -limit, limit, 0))])
  .filter(([, angle]) => angle));

// How the block leaves at the end of its time.
const readExit = (value) => value?.effect !== 'none' && Object.hasOwn(pictureExits, value?.effect ?? '')
  ? { effect: value.effect, time: number(value.time, 0.2, 5, 1) } : null;

// The settings a library block was made from (see manim-presets).
const readPreset = (value) => typeof value?.kind === 'string' && typeof value.of === 'string'
  && value.values && typeof value.values === 'object' && JSON.stringify(value.values).length <= maxManimCode
  ? { kind: value.kind.slice(0, 20), values: value.values, of: value.of.slice(0, 32) } : null;

export function readManimBlock(value, id = value?.id) {
  // A wired input has no code of its own; without a set duration it lasts as long as the animation.
  const linked = typeof value?.port === 'string' && typeof value.sourceId === 'string';
  const exit = readExit(value?.exit);
  const preset = linked ? null : readPreset(value?.preset);
  // What the block was before its controls changed it, to go back to.
  const was = value?.original;
  const original = !linked && typeof was?.code === 'string' && { code: text(was.code, maxManimCode),
    ...(readPreset(was.preset) && { preset: readPreset(was.preset) }),
    ...(typeof was.font === 'string' && was.font && { font: was.font.slice(0, 100) }) };
  return {
    id: typeof id === 'string' && id ? id : crypto.randomUUID(),
    name: text(value?.name, 80, 'Blokk') || 'Blokk',
    code: linked ? '' : text(value?.code, maxManimCode),
    ...(!linked && typeof value?.font === 'string' && value.font && { font: value.font.slice(0, 100) }),
    ...(linked && { port: value.port.slice(0, 16), sourceId: value.sourceId.slice(0, 128) }),
    track: Math.round(number(value?.track, 0, maxManimTracks - 1, 0)),
    start: number(value?.start, 0, maxManimSeconds, 0),
    duration: linked && !Number.isFinite(value.duration) ? null
      : number(value?.duration, manimFrame, maxManimSeconds, defaultManimSeconds),
    // Offsets are fractions of the frame, so a layout survives any output resolution.
    x: number(value?.x, -1.5, 1.5, 0),
    y: number(value?.y, -1.5, 1.5, 0),
    scale: number(value?.scale, 0.05, 5, 1),
    opacity: number(value?.opacity, 0, 1, 1),
    // Degrees. The block leans in the frame (rotate) or, for a 3D one, its camera moves (view).
    ...turns(value, { rotateX: 75, rotateY: 75, rotateZ: 180, viewTurn: linked ? 0 : 180, viewRise: linked ? 0 : 90 }),
    ...(exit && { exit }),
    ...(preset && { preset }),
    ...(original && { original }),
    ...(!linked && value?.tune === true && { tune: true }),
    ...(value?.hidden === true && { hidden: true }),
  };
}

export function readManim(value) {
  const ids = new Set();
  const blocks = (Array.isArray(value?.blocks) ? value.blocks : []).slice(0, maxManimBlocks).map((item) => {
    const block = readManimBlock(item, ids.has(item?.id) ? undefined : item?.id);
    ids.add(block.id);
    return block;
  });
  const used = blocks.reduce((count, block) => Math.max(count, block.track + 1), 1);
  const fonts = readManimFonts(value?.fonts);
  const images = readManimImages(value?.images);
  return {
    ...(fonts.length && { fonts }),
    ...(images.length && { images }),
    ports: Math.round(number(value?.ports, 1, maxManimPorts, defaultManim.ports)),
    tracks: Math.round(number(value?.tracks, used, maxManimTracks, Math.max(used, defaultManim.tracks))),
    blocks,
  };
}

export function manimDuration(data) {
  let end = 0;
  let open = null;
  for (const block of data?.blocks ?? []) {
    if (block.hidden) continue;
    if (block.duration == null) open = Math.max(open ?? 0, block.start);
    else end = Math.max(end, block.start + block.duration);
  }
  if (open === null) return end;
  return Math.max(end || defaultManimSeconds, open + 1);
}

const inputKey = ({ port, sourceId }) => `${port}:${sourceId}`;

/**
 * The card as it plays: only wired inputs remain, newly wired ones appear on the lowest free
 * track, and every block has a length. `inputs` are the cards wired into the ports.
 */
export function manimScene(data, inputs) {
  const wired = new Map(inputs.map((input) => [inputKey(input), input]));
  const blocks = data.blocks.filter((block) => !block.port || wired.has(inputKey(block)));
  const placed = new Set(blocks.filter((block) => block.port).map(inputKey));
  let tracks = data.tracks;
  for (const input of inputs) {
    if (placed.has(inputKey(input))) continue;
    let track = tracks - 1;
    while (track >= 0 && blocks.some((block) => block.track === track)) track--;
    if (track < 0) track = tracks < maxManimTracks ? tracks++ : tracks - 1;
    blocks.push(readManimBlock({ port: input.port, sourceId: input.sourceId, name: input.name, track, duration: null },
      `input:${inputKey(input)}`));
  }
  const total = manimDuration({ blocks });
  return {
    ...data,
    tracks,
    blocks: blocks.map((block) => {
      if (!block.port) return block;
      const open = block.duration == null;
      return { ...block, open, duration: open ? Math.max(manimFrame, total - block.start) : block.duration,
        background: wired.get(inputKey(block)).background };
    }),
  };
}

/** A block of a scene in the form that is saved. */
export function storedManimBlock({ open, background, ...block }) {
  return open ? { ...block, duration: null } : block;
}

// The first track is the top row of the timeline, so it is painted last.
export const manimPaintOrder = (blocks) => [...blocks].sort((a, b) => b.track - a.track || a.start - b.start);

export const manimBlocksAt = (data, time) => manimPaintOrder(data.blocks).filter((block) =>
  !block.hidden && block.start <= time + 1e-7 && block.start + block.duration > time + 1e-7);

/** Replaces the code blocks with those of a timeline. Wired inputs stay, below them. */
export function withManimTimeline(data, timeline) {
  const blocks = readManim(timeline).blocks.filter((block) => !block.port)
    .map((block) => ({ ...block, id: crypto.randomUUID() }));
  const used = blocks.reduce((count, block) => Math.max(count, block.track + 1), 0);
  const inputs = data.blocks.filter((block) => block.port)
    .map((block, index) => ({ ...block, track: Math.min(maxManimTracks - 1, used + index) }));
  const all = [...blocks, ...inputs].slice(0, maxManimBlocks);
  const fonts = mergeManimFonts(data.fonts, timeline?.fonts);
  const images = mergeManimImages(data.images, timeline?.images);
  return { ports: data.ports, tracks: readManim({ blocks: all }).tracks, blocks: all,
    ...(fonts.length && { fonts }), ...(images.length && { images }) };
}

/**
 * Puts the parts of a split block in its place, each on a track of its own, the later ones on
 * top as they were drawn. Returns null if there is no room for them.
 */
export function withSplitManimBlock(data, id, parts) {
  const original = data.blocks.find((block) => block.id === id);
  const kept = parts.filter((part) => original && part.start < original.duration - 1e-3);
  const extra = kept.length - 1;
  if (extra < 0 || data.tracks + extra > maxManimTracks || data.blocks.length + extra > maxManimBlocks) return null;
  const others = data.blocks.filter((block) => block.id !== id)
    .map((block) => block.track >= original.track ? { ...block, track: block.track + extra } : block);
  const added = kept.map((part, index) => readManimBlock({
    ...original,
    name: part.name,
    code: part.code,
    track: original.track + extra - index,
    start: original.start + part.start,
    duration: part.lasts ? original.duration - part.start : Math.min(part.duration, original.duration - part.start),
  }, crypto.randomUUID()));
  return { ...data, tracks: data.tracks + extra, blocks: [...others, ...added] };
}

/** Adds a saved block after everything else, on the top track. */
export function withManimBlock(data, block) {
  if (data.blocks.length >= maxManimBlocks) return data;
  const start = Math.min(maxManimSeconds, manimDuration({ blocks: data.blocks.filter((item) => !item.port) }));
  const fonts = mergeManimFonts(data.fonts, block.fonts);
  const images = mergeManimImages(data.images, block.images);
  return { ...data, ...(fonts.length && { fonts }), ...(images.length && { images }),
    blocks: [...data.blocks, readManimBlock({ ...block, start, track: 0 }, crypto.randomUUID())] };
}
