import { useSyncExternalStore } from 'react';
import { accessBrowserStore } from './browser-store';
import { localizedError } from './i18n';
import { readBackgroundExtension } from './background-extension';
import { readTextExtension } from './caption-extension';
import { isTexturedPreset, packLibraryArchive, projectArchiveSuffix, readLibraryArchive, texturedPresetKinds } from './project-archive';
import { collectLayerAssets } from './project-layer-assets';
import bundledBackgroundExtensions from '../presets/extensions/background/index.js';

const folderKey = 'videonodes:folder';
const downloadFolderKey = 'videonodes:download-folder';
const fileKey = 'videonodes:file:';
const hiddenKey = 'videonodes:hidden:';
const format = 'VideoNodes';
const maxPresetFileSize = 42_000_000;
const cardKinds = ['text3d', 'ribbonText', 'background', 'aiImage', 'texture', 'layerEditor', 'layerEffect', 'audioVisual', 'manim', 'threejs', 'sfx', 'mediaMotion', 'transition', 'audio', 'render', 'video', 'html'];
const fileKinds = ['project', 'text-style', 'text-card', 'text-extension', 'text3d-shape', 'manim-timeline', 'manim-block', 'three-timeline', 'three-block', 'sfx-timeline', 'sfx-block', ...cardKinds, 'background-extension'];
const nodeKinds = new Set(['text', 'diffusion', ...cardKinds]);
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const projectShape = (value) => value?.version === 1 && Array.isArray(value.nodes) && Array.isArray(value.edges) &&
  value.nodes.every((node) => typeof node?.id === 'string' && nodeKinds.has(node.type));
const validPreview = (value) => typeof value === 'string' && value.length < 2_000_000 &&
  /^data:image\/jpeg;base64,[a-z\d+/]+=*$/i.test(value) ? value : undefined;
const revision = (file) => `${file.name}:${file.size}:${file.lastModified}`;

const listeners = new Set();
let directory = null;
let downloadDirectory = null;
const ready = accessBrowserStore('readonly', (store) => {
  const saved = store.get(folderKey);
  const downloads = store.get(downloadFolderKey);
  return () => [saved.result, downloads.result];
}).then(([saved, downloads]) => {
  directory = saved?.kind === 'directory' ? saved : null;
  downloadDirectory = downloads?.kind === 'directory' ? downloads : null;
  notifyFolders();
}).catch(() => {});

function notifyFolders() {
  for (const listener of listeners) listener();
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getFolder = () => directory;
const getLibraryFolder = () => directory ?? downloadDirectory;
export const useSaveFolder = () => useSyncExternalStore(subscribe, getFolder);
export const useLibraryFolder = () => useSyncExternalStore(subscribe, getLibraryFolder);
export const directoryPickerAvailable = () => window.isSecureContext && window.top === window &&
  typeof window.showDirectoryPicker === 'function';

export async function chooseSaveFolder() {
  const folder = await window.showDirectoryPicker({
    id: 'videonodes-library', mode: 'readwrite', startIn: directory ?? 'downloads',
  });
  await ready;
  await accessBrowserStore('readwrite', (store) => { store.put(folder, folderKey); });
  directory = folder;
  notifyFolders();
}

export async function connectDownloadFolder() {
  const folder = await window.showDirectoryPicker({
    id: 'videonodes-downloads', mode: 'read', startIn: 'downloads',
  });
  await ready;
  await accessBrowserStore('readwrite', (store) => { store.put(folder, downloadFolderKey); });
  downloadDirectory = folder;
  notifyFolders();
}

export async function clearSaveFolder() {
  await accessBrowserStore('readwrite', (store) => { store.delete(folderKey); });
  directory = null;
  notifyFolders();
}

async function accessibleFolder(mode, ask) {
  // Use the current handle synchronously when asking so the browser sees the click.
  if (!ask) await ready;
  const folder = mode === 'readwrite' ? directory : getLibraryFolder();
  if (!folder) return null;
  try {
    const options = { mode };
    const permission = ask ? await folder.requestPermission(options) : await folder.queryPermission(options);
    return permission === 'granted' ? folder : null;
  } catch {
    return null;
  }
}

export async function requestSaveFolder() {
  const selected = directory;
  const folder = await accessibleFolder('readwrite', true);
  if (selected && !folder) throw localizedError('A mentési mappa írásához engedély szükséges.');
  return folder;
}

export const requestReadFolder = () => accessibleFolder('read', true);

export async function requestLibraryEditFolder() {
  let folder = getLibraryFolder();
  if (!folder) {
    if (!directoryPickerAvailable()) throw localizedError('Ez a böngésző nem ad írási hozzáférést a fájl mappájához.');
    folder = await window.showDirectoryPicker({ id: 'videonodes-library-edit', mode: 'readwrite', startIn: 'downloads' });
  }
  if (await folder.requestPermission({ mode: 'readwrite' }) !== 'granted') {
    throw localizedError('A mentési mappa írásához engedély szükséges.');
  }
  return folder;
}

function readDocument(value, file) {
  if (!object(value)) return null;
  const legacyId = file && `legacy:${revision(file)}`;
  if (value.format === format) {
    if (value.version !== 1 || !fileKinds.includes(value.kind) || typeof value.id !== 'string' || !value.id.trim() ||
      typeof value.title !== 'string' || !value.title.trim() || !object(value.data)) return null;
    if (value.kind === 'project' && !projectShape(value.data)) return null;
    let data = value.data;
    if (value.kind === 'background-extension') {
      data = readBackgroundExtension({ ...data, id: value.id, title: value.title });
      if (!data) return null;
    } else if (value.kind === 'text-extension') {
      data = readTextExtension({ ...data, id: value.id, title: value.title });
      if (!data) return null;
    } else if (value.kind === 'text-style' || value.kind === 'text-card') {
      if (`text-${value.data.kind}` !== value.kind || typeof value.data.caption?.text !== 'string') return null;
    } else if (value.kind !== 'project' && !object(value.data.settings)) return null;
    return { id: value.id.slice(0, 256), kind: value.kind, title: value.title.slice(0, 128),
      at: Number.isFinite(value.at) && Math.abs(value.at) <= 8.64e15 ? value.at : 0,
      preview: validPreview(value.preview), data };
  }
  if (legacyId && projectShape(value)) {
    return { id: legacyId, kind: 'project', title: typeof value.name === 'string' ? value.name.slice(0, 128) : file.name,
      at: file.lastModified, data: value };
  }
  if (legacyId && value.version === 1 && ['style', 'card'].includes(value.kind) && typeof value.caption?.text === 'string') {
    return { id: legacyId, kind: `text-${value.kind}`, title: typeof value.name === 'string' ? value.name.slice(0, 128) : file.name,
      at: file.lastModified, data: value };
  }
  return null;
}

export const makeLibraryDocument = (kind, title, data, preview) =>
  ({ format, version: 1, id: crypto.randomUUID(), kind, title, at: Date.now(), preview, data });

async function readFile(file) {
  if (!libraryFileName(file.name)) return null;
  try {
    return await readLibraryFile(file);
  } catch {
    return null;
  }
}

const libraryFileName = (name) => /\.(?:json|videonodes)$/i.test(name);
async function readLibraryFile(file) {
  const archive = await readLibraryArchive(file);
  const entry = readDocument(archive ?? JSON.parse(await file.text()), file);
  return archive || entry?.kind === 'project' || file.size <= maxPresetFileSize ? entry : null;
}

export async function readProjectFile(file) {
  const entry = await readLibraryFile(file).catch((issue) => {
    if (issue instanceof SyntaxError) throw localizedError('A fájl nem érvényes VideoNodes Studio-projekt.');
    throw issue;
  });
  if (entry?.kind !== 'project') throw localizedError('A fájl nem érvényes VideoNodes Studio-projekt.');
  return entry.data;
}

export function downloadDocument(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function rememberFiles(entries) {
  await accessBrowserStore('readwrite', (store) => {
    for (const entry of entries) store.put(entry, `${fileKey}${entry.kind}:${entry.id}`);
  });
}

export async function saveLibraryDocument(document, folder) {
  const name = document.title.trim().replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 64) || 'VideoNodes-Studio';
  const project = document.kind === 'project';
  const { blob, archive } = project || isTexturedPreset(document)
    ? await packLibraryArchive(document, project ? await collectLayerAssets(document.data) : undefined)
    : { blob: new Blob([JSON.stringify(document)], { type: 'application/json' }) };
  const filename = `${name}-${document.id}.${document.kind}${projectArchiveSuffix}${archive ? '' : '.json'}`;
  if (!project && !archive && blob.size > maxPresetFileSize) throw localizedError('A mentés túl nagy.');
  if (folder) {
    try {
      const file = await folder.getFileHandle(filename, { create: true });
      const writer = await file.createWritable();
      try {
        await writer.write(blob);
        await writer.close();
      } catch (error) {
        await writer.abort().catch(() => {});
        await folder.removeEntry(filename).catch(() => {});
        throw error;
      }
      return 'folder';
    } catch (error) {
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError') throw localizedError('A mentési mappa írásához engedély szükséges.');
      throw localizedError('A kijelölt mappába nem sikerült menteni.');
    }
  }
  downloadDocument(blob, filename);
  if (document.kind !== 'project') await rememberFiles([readDocument(document)]).catch(() => {});
  return 'download';
}

const underPrefix = (prefix) => IDBKeyRange.bound(prefix, `${prefix}\uffff`);
const bundledPresets = Object.values(import.meta.glob('../presets/bundled/**/*.json', { eager: true, import: 'default' }));
const bundledTextExtensions = Object.values(import.meta.glob('../presets/extensions/text/*.text-extension.videonodes.json', { eager: true, import: 'default' }));
const bundled = [...bundledPresets, ...bundledBackgroundExtensions, ...bundledTextExtensions].map((value) => readDocument(value)).filter(Boolean);

export const listBundledLibraryFiles = (kinds) => bundled.filter(({ kind }) => kinds.includes(kind))
  .map((item) => ({ ...item, source: 'bundled', hidden: false }));

export async function importLibraryFiles(files) {
  const entries = [];
  for (const file of files) {
    const entry = await readFile(file);
    if (entry) entries.push({ ...entry, fileName: file.name });
  }
  if (entries.length) await rememberFiles(entries);
  return entries;
}

export function setLibraryFileHidden(id, hidden) {
  return accessBrowserStore('readwrite', (store) => {
    if (hidden) store.put(id, hiddenKey + id);
    else store.delete(hiddenKey + id);
  });
}

export function legacyPresetVisibility(entries) {
  if (!entries.length) return [];
  return accessBrowserStore('readonly', (store) => {
    const requests = entries.map(({ id }) => store.get(hiddenKey + `legacy-preset:${id}`));
    return () => entries.map((entry, index) => requests[index].result ?? Boolean(entry.hidden));
  }).catch(() => entries.map(({ hidden }) => Boolean(hidden)));
}

export function setLegacyPresetHidden(id, hidden) {
  return accessBrowserStore('readwrite', (store) => { store.put(hidden, hiddenKey + `legacy-preset:${id}`); });
}

export async function editLibraryFile(entry, folder, replacement) {
  const blob = replacement && new Blob([JSON.stringify({ ...replacement, id: entry.id })], { type: 'application/json' });
  if (blob?.size > maxPresetFileSize) throw localizedError('A mentés túl nagy.');
  // The chosen file may have moved or been replaced since the gallery was opened.
  const files = entry.fileName ? [await folder.getFileHandle(entry.fileName).catch((issue) => {
    if (issue.name !== 'NotFoundError' && issue.name !== 'TypeMismatchError') throw issue;
    return null;
  })] : folder.values();
  let edited = false;
  for await (const handle of files) {
    if (handle?.kind !== 'file' || !/\.json$/i.test(handle.name)) continue;
    const file = await handle.getFile();
    const current = await readFile(file);
    if (current?.id !== entry.id || current.kind !== entry.kind ||
      (entry.fileRevision && entry.fileRevision !== revision(file))) continue;
    if (blob) {
      const writer = await handle.createWritable();
      try {
        await writer.write(blob);
        await writer.close();
      } catch (issue) {
        await writer.abort().catch(() => {});
        throw issue;
      }
    } else {
      await folder.removeEntry(handle.name);
    }
    edited = true;
    break;
  }
  if (!edited) throw localizedError('A mentés eredeti fájlja nem található a mappában, vagy időközben megváltozott.');
  await accessBrowserStore('readwrite', (store) => {
    const key = `${fileKey}${entry.kind}:${entry.id}`;
    if (replacement && entry.source === 'library') {
      store.put({ ...readDocument({ ...replacement, id: entry.id }), fileName: entry.fileName }, key);
    } else {
      store.delete(key);
    }
    if (!replacement) store.delete(hiddenKey + entry.id);
  });
}

async function readFolder(kinds) {
  const folder = await accessibleFolder('read', false);
  const entries = [];
  if (!folder) return entries;
  const wantsArchive = kinds.has('project') || [...texturedPresetKinds].some(kind => kinds.has(kind));
  for await (const handle of folder.values()) {
    if (handle.kind !== 'file' || !libraryFileName(handle.name)) continue;
    if (handle.name.toLowerCase().endsWith(projectArchiveSuffix) && !wantsArchive) continue;
    const suffix = /\.([a-z\d-]+)\.videonodes(?:\.json)?$/i.exec(handle.name)?.[1];
    const namedKind = fileKinds.find((kind) => kind.toLowerCase() === suffix?.toLowerCase());
    if (namedKind && !kinds.has(namedKind)) continue;
    const file = await handle.getFile().catch(() => null);
    const entry = file && await readFile(file);
    if (entry && kinds.has(entry.kind)) entries.push({ ...entry, fileName: file.name, fileRevision: revision(file) });
  }
  return entries;
}

export async function listLibraryFiles(requestedKinds) {
  const selected = new Set(requestedKinds);
  const [folder, browser] = await Promise.all([
    readFolder(selected).catch(() => []),
    accessBrowserStore('readonly', (store) => {
      const files = requestedKinds.map((kind) => store.getAll(underPrefix(`${fileKey}${kind}:`)));
      const hidden = store.getAll(underPrefix(hiddenKey));
      return () => [files.flatMap((request) => request.result), new Set(hidden.result)];
    }).catch(() => [[], new Set()]),
  ]);
  const [files, hidden] = browser;
  const seen = new Set();
  const entries = [];
  for (const [source, items] of [['bundled', bundled], ['folder', folder], ['library', files]]) {
    for (const item of [...items].sort((a, b) => b.at - a.at)) {
      const key = `${item.kind}:${item.id}`;
      if (!selected.has(item.kind) || seen.has(key)) continue;
      seen.add(key);
      entries.push({ ...item, source, hidden: source !== 'bundled' && hidden.has(item.id) });
    }
  }
  return entries;
}
