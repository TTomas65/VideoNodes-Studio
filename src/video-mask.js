import { MaskFile } from '../vendor/video-mask/mask';
import { traceMask } from '../vendor/video-mask/mask-outline';
import { accessBrowserStore } from './browser-store';
import { localizedError } from './i18n';

export const maskBlockFrames = 60;

export const videoMaskStorageKey = (id) => `layer-editor/masks/${id}`;

export async function saveVideoMask(asset) {
  const id = crypto.randomUUID();
  await accessBrowserStore('readwrite', (store) => { store.put(asset, videoMaskStorageKey(id)); });
  return id;
}

async function openVideoMask(id) {
  const asset = await accessBrowserStore('readonly', (store) => {
    const request = store.get(videoMaskStorageKey(id));
    return () => request.result;
  });
  if (!asset) throw localizedError('A mentett objektummaszk nem található ebben a böngészőben.');
  return makeMaskReader(asset);
}

export function maskOutline(field, width, height) {
  const path = new Path2D();
  traceMask(field, width, height, path);
  return { path, width, height };
}

export function makeMaskReader({ first, rate, count, blocks, blockFrames = maskBlockFrames, still = false }) {
  const loaded = new Map();
  let latest;
  return async (time) => {
    const index = still ? 0 : Math.floor((time - first) * rate + 1e-6);
    if (index < 0 || index >= count) return null;
    if (latest?.index === index) return latest.outline;
    const block = Math.floor(index / blockFrames);
    if (!loaded.has(block)) {
      if (loaded.size >= 2) loaded.delete(loaded.keys().next().value);
      loaded.set(block, MaskFile.read(blocks[block]));
    }
    const mask = await loaded.get(block);
    const { gridWidth, gridHeight } = mask.header;
    const values = new Int8Array(gridWidth * gridHeight).fill(-127);
    const at = index % blockFrames;
    const outline = mask.has(at) && mask.score(at) > 0 && mask.field(at, values)
      ? maskOutline(values, gridWidth, gridHeight) : null;
    latest = { index, outline };
    return outline;
  };
}

export function createVideoMaskReaders(embedded) {
  const assets = new Map();
  return {
    async at(id, time) {
      if (!assets.has(id)) assets.set(id, embedded ? makeMaskReader(embedded.get(id)) : openVideoMask(id));
      const read = await assets.get(id);
      return read(time);
    },
    close() {
      assets.clear();
    },
  };
}

export function scaledMaskPath({ path, width, height }, x, y, w, h) {
  const scaled = new Path2D();
  scaled.addPath(path, new DOMMatrix([w / width, 0, 0, h / height, x, y]));
  return scaled;
}

export function paintMaskedVideo(target, scratch, source, outline, bounds, feather) {
  if (!outline) return;
  const { width, height } = scratch;
  const context = scratch.getContext('2d');
  context.clearRect(0, 0, width, height);
  context.save();
  context.fillStyle = '#fff';
  if (feather) context.filter = `blur(${Math.min(width, height) * feather / 10000}px)`;
  context.fill(scaledMaskPath(outline, ...bounds), 'evenodd');
  context.restore();
  context.globalCompositeOperation = 'source-in';
  context.drawImage(source, ...bounds);
  context.globalCompositeOperation = 'source-over';
  target.drawImage(scratch, 0, 0);
}
