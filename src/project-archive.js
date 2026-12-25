// A manifest followed by raw media. Blob parts and slices keep media out of the JSON heap.
const magic = new TextEncoder().encode('VNSTUDIO1');
const headerSize = magic.length + 8;
const mime = 'application/vnd.videonodes.project';
const inlineAsset = '$videonodesMedia';
export const projectArchiveSuffix = '.videonodes';
export const libraryFileAccept = '.json,.videonodes,application/json';
export const texturedPresetKinds = new Set(['text3d', 'text3d-shape']);
export const isTexturedPreset = (entry) => {
  const settings = entry?.data?.settings;
  return texturedPresetKinds.has(entry?.kind) && Boolean(settings?.embeddedMaterial ||
    (Array.isArray(settings?.textureInputs) && settings.textureInputs.some(input => input?.embeddedMaterial)));
};

export function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function packLibraryArchive(document, assets) {
  const parts = [];
  const slices = [];
  const inline = [];
  function add(value, type) {
    const index = parts.push(value) - 1;
    slices.push({ type, size: value instanceof Blob ? value.size : 0 });
    return index;
  }
  const layerAssets = assets && {
    media: Object.fromEntries(assets.files.map(([id, blob]) => [id, add(blob, blob.type)])),
    masks: Object.fromEntries(assets.cutouts.map(([id, { blocks, ...timing }]) =>
      [id, { ...timing, blocks: blocks.map((blob) => add(blob, blob.type)) }])),
  };
  const metadata = JSON.stringify(document, (key, value) => {
    if (key !== 'src' || typeof value !== 'string') return value;
    const type = /^data:([\w.+-]+\/[\w.+-]+);base64,/.exec(value)?.[1];
    if (!type) return value;
    const index = add(value, type);
    inline.push(index);
    return { [inlineAsset]: index };
  });
  for (const index of inline) {
    const blob = await (await fetch(parts[index])).blob();
    parts[index] = blob;
    slices[index].size = blob.size;
  }
  if (!parts.length) return { blob: new Blob([metadata], { type: 'application/json' }), archive: false };
  const manifest = new Blob(['{"document":', metadata, ',"inline":', JSON.stringify(inline),
    ',"slices":', JSON.stringify(slices), layerAssets ? `,"layerAssets":${JSON.stringify(layerAssets)}` : '', '}']);
  const header = new Uint8Array(headerSize);
  header.set(magic);
  new DataView(header.buffer).setFloat64(magic.length, manifest.size);
  return { blob: new Blob([header, manifest, ...parts], { type: mime }), archive: true };
}

export async function readLibraryArchive(file) {
  const header = new Uint8Array(await file.slice(0, headerSize).arrayBuffer());
  if (!magic.every((byte, index) => byte === header[index])) return null;
  const size = header.length === headerSize && new DataView(header.buffer).getFloat64(magic.length);
  if (!Number.isSafeInteger(size) || size <= 0 || size > file.size - headerSize) throw new SyntaxError('Invalid project archive');
  let start = headerSize + size;
  const { document, layerAssets, inline, slices } = JSON.parse(await file.slice(headerSize, start).text());
  const parts = slices.map(({ size, type }) => {
    if (!Number.isSafeInteger(size) || size < 0 || size > file.size - start || typeof type !== 'string') {
      throw new SyntaxError('Invalid project archive');
    }
    const blob = file.slice(start, start + size, type);
    start += size;
    return blob;
  });
  const project = document?.kind === 'project';
  if (start !== file.size || !document?.data || (!project && (!isTexturedPreset(document) || layerAssets))) {
    throw new SyntaxError('Invalid archive');
  }
  function blob(index) {
    if (!Number.isInteger(index) || !parts[index]) throw new SyntaxError('Invalid project archive');
    return parts[index];
  }
  if (layerAssets) {
    document.data.layerAssets = {
      media: Object.fromEntries(Object.entries(layerAssets.media).map(([id, index]) => [id, blob(index)])),
      masks: Object.fromEntries(Object.entries(layerAssets.masks).map(([id, mask]) => [id, { ...mask, blocks: mask.blocks.map(blob) }])),
    };
  }
  document.data.inlineAssets = Object.fromEntries(inline.map((index) => [index, blob(index)]));
  if (!project) document.data = await restoreInlineAssets(document.data);
  return document;
}

export async function restoreInlineAssets(snapshot) {
  const { inlineAssets, layerAssets, ...data } = snapshot;
  if (!inlineAssets || !Object.keys(inlineAssets).length) return snapshot;
  // Only metadata is cloned. Layer media and masks remain Blob slices.
  const restored = {};
  for (const [index, blob] of Object.entries(inlineAssets)) restored[index] = await dataUrl(blob);
  return { ...JSON.parse(JSON.stringify(data), (key, value) => {
    if (key === 'src' && Number.isInteger(value?.[inlineAsset])) {
      if (!Object.hasOwn(restored, value[inlineAsset])) throw new SyntaxError('Invalid project archive');
      return restored[value[inlineAsset]];
    }
    return value;
  }), layerAssets };
}
