import { MASK_MIME_TYPE, readMaskHeader } from '../vendor/video-mask/mask';
import { accessBrowserStore } from './browser-store';
import { localizedError } from './i18n';
import { layerMediaStorageKey } from './layer-media';
import { maskBlockFrames, videoMaskStorageKey } from './video-mask';

function layerAssetIds(nodes) {
  const media = new Set();
  const masks = new Set();
  for (const { type, data } of nodes) {
    if (type === 'audio' && data.file?.id && !data.file.src) media.add(data.file.id);
    if (type !== 'layerEditor' && type !== 'mediaMotion') continue;
    for (const { file, mask } of data.clips) {
      if (file?.id && !file.src) media.add(file.id);
      if (mask?.id) masks.add(mask.id);
    }
  }
  return { media, masks };
}

export async function collectLayerAssets(snapshot) {
  const { media, masks } = layerAssetIds(snapshot.nodes);
  if (!media.size && !masks.size) return null;
  const stored = await accessBrowserStore('readonly', (store) => {
    const files = Array.from(media, (id) => [id, store.get(layerMediaStorageKey(id))]);
    const cutouts = Array.from(masks, (id) => [id, store.get(videoMaskStorageKey(id))]);
    return () => ({ files, cutouts });
  });
  const files = stored.files.map(([id, request]) => [id, request.result]);
  const cutouts = stored.cutouts.map(([id, request]) => [id, request.result]);
  if (files.some(([, blob]) => !(blob instanceof Blob)) || cutouts.some(([, value]) => !value?.blocks)) {
    throw localizedError('A projekt egyes médiafájljai vagy maszkjai hiányoznak a böngésző tárhelyéről.');
  }
  return { files, cutouts };
}

function invalidAssets() {
  return localizedError('A projekt érvénytelen beágyazott médiát vagy videómaszkot tartalmaz.');
}

async function decodeDataUrl(value, mimeIsAllowed) {
  if (value instanceof Blob) {
    if (!value.size || (value.type && !mimeIsAllowed(value.type))) throw invalidAssets();
    return value;
  }
  if (typeof value !== 'string' || !value.startsWith('data:')) throw invalidAssets();
  const separator = value.indexOf(';base64,');
  if (separator < 6 || !mimeIsAllowed(value.slice(5, separator))) throw invalidAssets();
  try {
    const response = await fetch(value);
    const blob = await response.blob();
    if (!blob.size) throw invalidAssets();
    return blob;
  } catch {
    throw invalidAssets();
  }
}

async function decodeMask(value) {
  const { first, rate, count, blocks, blockFrames = maskBlockFrames, still } = value ?? {};
  if (!Number.isFinite(first) || first < 0 || !Number.isFinite(rate) || rate <= 0 || rate > 120 ||
      !Number.isSafeInteger(count) || count < 1 || !Number.isInteger(blockFrames) || blockFrames < 1 ||
      blockFrames > maskBlockFrames || !Array.isArray(blocks) || blocks.length !== Math.ceil(count / blockFrames)) throw invalidAssets();
  const decoded = [];
  for (const [index, block] of blocks.entries()) {
    const blob = await decodeDataUrl(block, mime => mime === MASK_MIME_TYPE);
    const header = await readMaskHeader(blob).catch(() => { throw invalidAssets(); });
    if (header.frameCount !== Math.min(blockFrames, count - index * blockFrames) || header.frameRate !== rate) throw invalidAssets();
    decoded.push(blob);
  }
  return { first, rate, count, blockFrames, blocks: decoded, ...(still === true && count === 1 && { still: true }) };
}

async function embeddedId(value) {
  if (value instanceof Blob || value?.blocks?.[0] instanceof Blob) return crypto.randomUUID();
  const bytes = new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return 'embedded-' + Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function restoreLayerAssets(project, bundle) {
  if (!bundle) return project;
  const { media, masks } = layerAssetIds(project.nodes);
  const [files, cutouts] = await Promise.all([
    Promise.all([...media].filter(id => Object.hasOwn(bundle.media ?? {}, id)).map(async id => ({
      id, next: await embeddedId(bundle.media[id]),
      asset: await decodeDataUrl(bundle.media[id], mime => /^(?:image|video|audio|application)\/[a-z\d.+-]+$/i.test(mime)),
    }))),
    Promise.all([...masks].filter(id => Object.hasOwn(bundle.masks ?? {}, id)).map(async id => ({
      id, next: await embeddedId(bundle.masks[id]), asset: await decodeMask(bundle.masks[id]),
    }))),
  ]);
  if (!files.length && !cutouts.length) return project;
  await accessBrowserStore('readwrite', (store) => {
    for (const { next, asset } of files) store.put(asset, layerMediaStorageKey(next));
    for (const { next, asset } of cutouts) store.put(asset, videoMaskStorageKey(next));
  });
  const newFileIds = new Map(files.map(({ id, next }) => [id, next]));
  const newMaskIds = new Map(cutouts.map(({ id, next }) => [id, next]));
  for (const { type, data } of project.nodes) {
    if (type === 'audio' && newFileIds.has(data.file?.id)) data.file.id = newFileIds.get(data.file.id);
    if (type === 'render') {
      for (const edit of Object.values(data.audioEdits ?? {})) {
        if (newFileIds.has(edit.fileId)) edit.fileId = newFileIds.get(edit.fileId);
      }
    }
    if (type !== 'layerEditor' && type !== 'mediaMotion') continue;
    for (const { file, mask } of data.clips) {
      if (newFileIds.has(file?.id)) file.id = newFileIds.get(file.id);
      if (newMaskIds.has(mask?.id)) mask.id = newMaskIds.get(mask.id);
    }
  }
  return project;
}
