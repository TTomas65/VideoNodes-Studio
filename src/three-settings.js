// Data model of the AI Three.js card: independent code blocks, and the background cards wired
// into it, placed on layered tracks. It follows the AI ManimGX card (see manim-settings).
// Its sounds, on tracks of their own, are described in three-sounds.
import { readValues } from './block-params';
import { mergeManimFonts, readManimFonts } from './manim-fonts';
import { mergeManimImages, readManimImages } from './manim-images';
import { pictureExits } from './manim-picture';
import { readThreeKeys } from './three-keys';
import { synthFile } from './three-sound-render';
import {
  isSoundPort, maxSoundPorts, maxSoundTracks, maxThreeSounds, readThreeSound, readThreeSounds, soundsEnd, storedThreeSound, threeSoundScene,
} from './three-sounds';
import { defaultManimSeconds, manimDuration, maxManimPorts, maxManimSeconds, maxManimTracks } from './manim-settings';

export const maxThreeBlocks = 60;
export const maxThreeCode = 30000;

export const defaultThree = { ports: 1, soundPorts: 1, tracks: 3, blocks: [] };

export const threeEnvironments = {
  studio: 'Stúdió', softbox: 'Fénydobozok', room: 'Szoba', white: 'Fehér', warm: 'Meleg', cool: 'Hűvös',
  sunset: 'Naplemente', neon: 'Neon', night: 'Éjszaka',
};

const number = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const text = (value, length, fallback = '') => typeof value === 'string' ? value.slice(0, length) : fallback;

const turns = (value, limits) => Object.fromEntries(Object.entries(limits)
  .map(([key, limit]) => [key, Math.round(number(value?.[key], -limit, limit, 0))])
  .filter(([, angle]) => angle));

const readExit = (value) => value?.effect !== 'none' && Object.hasOwn(pictureExits, value?.effect ?? '')
  ? { effect: value.effect, time: number(value.time, 0.2, 5, 1) } : null;

/** What the user set over the block's own stage() choices. */
function readLook(value) {
  const look = {
    ...(Object.hasOwn(threeEnvironments, value?.environment ?? '') && { environment: value.environment }),
    ...(Number.isFinite(value?.exposure) && { exposure: number(value.exposure, 0.1, 3, 1) }),
    ...(Number.isFinite(value?.bloom) && { bloom: number(value.bloom, 0, 2, 0) }),
    ...(typeof value?.seeThrough === 'boolean' && { seeThrough: value.seeThrough }),
  };
  return Object.keys(look).length ? look : null;
}

export function readThreeBlock(value, id = value?.id) {
  const linked = typeof value?.port === 'string' && typeof value.sourceId === 'string';
  const exit = readExit(value?.exit);
  const values = linked ? null : readValues(value?.values);
  const look = linked ? null : readLook(value?.look);
  const keys = readThreeKeys(value?.keys, linked, maxManimSeconds);
  return {
    id: typeof id === 'string' && id ? id : crypto.randomUUID(),
    name: text(value?.name, 80, 'Blokk') || 'Blokk',
    code: linked ? '' : text(value?.code, maxThreeCode),
    ...(!linked && typeof value?.font === 'string' && value.font && { font: value.font.slice(0, 100) }),
    ...(values && { values }),
    ...(look && { look }),
    ...(linked && { port: value.port.slice(0, 16), sourceId: value.sourceId.slice(0, 128) }),
    track: Math.round(number(value?.track, 0, maxManimTracks - 1, 0)),
    start: number(value?.start, 0, maxManimSeconds, 0),
    duration: linked && !Number.isFinite(value.duration) ? null
      : number(value?.duration, 1 / 30, maxManimSeconds, defaultManimSeconds),
    x: number(value?.x, -1.5, 1.5, 0),
    y: number(value?.y, -1.5, 1.5, 0),
    scale: number(value?.scale, 0.05, 5, 1),
    opacity: number(value?.opacity, 0, 1, 1),
    // Degrees. A 3D block turns its objects (rotate) or moves its camera (view).
    ...turns(value, { rotateX: linked ? 75 : 360, rotateY: linked ? 75 : 360, rotateZ: 360,
      viewTurn: linked ? 0 : 360, viewRise: linked ? 0 : 80 }),
    // Position points set by the user: the pose above then gives way to the moving one.
    ...(keys && { keys }),
    ...(exit && { exit }),
    ...(value?.hidden === true && { hidden: true }),
  };
}

export function readThree(value) {
  const ids = new Set();
  const blocks = (Array.isArray(value?.blocks) ? value.blocks : []).slice(0, maxThreeBlocks).map((item) => {
    const block = readThreeBlock(item, ids.has(item?.id) ? undefined : item?.id);
    ids.add(block.id);
    return block;
  });
  const used = blocks.reduce((count, block) => Math.max(count, block.track + 1), 1);
  const fonts = readManimFonts(value?.fonts);
  const images = readManimImages(value?.images);
  const { sounds, soundTracks } = readThreeSounds(value);
  return {
    ...(fonts.length && { fonts }),
    ...(images.length && { images }),
    ports: Math.round(number(value?.ports, 1, maxManimPorts, defaultThree.ports)),
    soundPorts: Math.round(number(value?.soundPorts, 1, maxSoundPorts, defaultThree.soundPorts)),
    tracks: Math.round(number(value?.tracks, used, maxManimTracks, Math.max(used, defaultThree.tracks))),
    blocks,
    ...(sounds.length && { sounds }),
    ...((sounds.length || soundTracks > 1) && { soundTracks }),
  };
}

const inputKey = ({ port, sourceId }) => `${port}:${sourceId}`;

/** How long the card plays: to the end of its last block or sound. */
export const threeDuration = (scene) => Math.max(manimDuration(scene), soundsEnd(scene.sounds));

/** The card as it plays: only wired inputs remain, new ones get a clip, and every block has a length. */
export function threeScene(data, inputs) {
  const pictures = inputs.filter((input) => !isSoundPort(input.port));
  const wired = new Map(pictures.map((input) => [inputKey(input), input]));
  const blocks = data.blocks.filter((block) => !block.port || wired.has(inputKey(block)));
  const placed = new Set(blocks.filter((block) => block.port).map(inputKey));
  let tracks = data.tracks;
  for (const input of pictures) {
    if (placed.has(inputKey(input))) continue;
    let track = tracks - 1;
    while (track >= 0 && blocks.some((block) => block.track === track)) track--;
    if (track < 0) track = tracks < maxManimTracks ? tracks++ : tracks - 1;
    blocks.push(readThreeBlock({ port: input.port, sourceId: input.sourceId, name: input.name, track, duration: null },
      `input:${inputKey(input)}`));
  }
  const { sounds, soundTracks } = threeSoundScene(data, inputs.filter((input) => isSoundPort(input.port)),
    manimDuration({ blocks }), synthFile);
  // A background wired in stays up while anything is heard, too.
  const total = Math.max(manimDuration({ blocks }), soundsEnd(sounds));
  return {
    ...data,
    tracks,
    sounds,
    soundTracks,
    blocks: blocks.map((block) => {
      if (!block.port) return block;
      const open = block.duration == null;
      return { ...block, open, duration: open ? Math.max(1 / 30, total - block.start) : block.duration,
        background: wired.get(inputKey(block)).background };
    }),
  };
}

/** The card as it is stored, from the scene an editor works on. */
export const storedThreeScene = (scene) => ({
  tracks: scene.tracks,
  blocks: scene.blocks.map(storedThreeBlock),
  soundTracks: scene.soundTracks,
  sounds: scene.sounds.map(storedThreeSound),
});

export function storedThreeBlock({ open, background, ...block }) {
  return open ? { ...block, duration: null } : block;
}

/** Replaces the code blocks and sounds with those of a timeline. Wired inputs stay, below them. */
export function withThreeTimeline(data, timeline) {
  const next = readThree(timeline);
  const blocks = next.blocks.filter((block) => !block.port).map((block) => ({ ...block, id: crypto.randomUUID() }));
  const used = blocks.reduce((count, block) => Math.max(count, block.track + 1), 0);
  const inputs = data.blocks.filter((block) => block.port)
    .map((block, index) => ({ ...block, track: Math.min(maxManimTracks - 1, used + index) }));
  const all = [...blocks, ...inputs].slice(0, maxThreeBlocks);
  const own = (next.sounds ?? []).filter((sound) => !sound.port).map((sound) => ({ ...sound, id: crypto.randomUUID() }));
  const heard = own.reduce((count, sound) => Math.max(count, sound.track + 1), 0);
  const sounds = [...own, ...(data.sounds ?? []).filter((sound) => sound.port)
    .map((sound, index) => ({ ...sound, track: Math.min(maxSoundTracks - 1, heard + index) }))].slice(0, maxThreeSounds);
  const fonts = mergeManimFonts(data.fonts, timeline?.fonts);
  const images = mergeManimImages(data.images, timeline?.images);
  const merged = readThree({ ports: data.ports, soundPorts: data.soundPorts, blocks: all, sounds });
  return { ports: data.ports, soundPorts: data.soundPorts ?? defaultThree.soundPorts, tracks: merged.tracks, blocks: all,
    ...(sounds.length && { sounds, soundTracks: merged.soundTracks }),
    ...(fonts.length && { fonts }), ...(images.length && { images }) };
}

/** Adds a saved block after everything else, on the top track. */
export function withThreeBlock(data, block) {
  if (data.blocks.length >= maxThreeBlocks) return data;
  const start = Math.min(maxManimSeconds, manimDuration({ blocks: data.blocks.filter((item) => !item.port) }));
  const fonts = mergeManimFonts(data.fonts, block.fonts);
  const images = mergeManimImages(data.images, block.images);
  return { ...data, ...(fonts.length && { fonts }), ...(images.length && { images }),
    blocks: [...data.blocks, readThreeBlock({ ...block, start, track: 0 }, crypto.randomUUID())] };
}

/** Adds a saved sound after the last one. */
export function withThreeSound(data, sound) {
  const sounds = data.sounds ?? [];
  if (sounds.length >= maxThreeSounds) return data;
  const start = sounds.reduce((end, item) => Math.max(end, item.start + (item.duration ?? item.length ?? 1)), 0);
  return { ...data, soundTracks: data.soundTracks ?? 1,
    sounds: [...sounds, readThreeSound({ ...sound, start, track: 0 }, crypto.randomUUID())] };
}

/** The pictures a block shows: chosen in its controls or named in its code. */
export function threeBlockImages(block, images) {
  const chosen = new Set(Object.values(block.values ?? {}));
  return (images ?? []).filter((image) => chosen.has(image.id) || block.code?.includes(image.id));
}

export function usedThreeImages(blocks, images) {
  return (images ?? []).filter((image) => blocks.some((block) => threeBlockImages(block, [image]).length));
}

/** The uploaded fonts a block needs: the chosen one, and those its code or controls name. */
export function threeBlockFonts(block, fonts) {
  const text = `${block.code ?? ''}\n${Object.values(block.values ?? {}).join('\n')}`.toLowerCase();
  return (fonts ?? []).filter(({ family }) => family === block.font || text.includes(family.toLowerCase()));
}

export function usedThreeFonts(blocks, fonts) {
  const used = new Set(blocks.flatMap((block) => threeBlockFonts(block, fonts)));
  return (fonts ?? []).filter((font) => used.has(font));
}
