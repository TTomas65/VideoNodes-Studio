import { isLegacyExample, makeExample, readProject, storageKey } from './project';
import { listDiskBackups, readDiskBackup } from './backups';
import { accessBrowserStore } from './browser-store';
import { listLibraryFiles, makeLibraryDocument, saveLibraryDocument } from './save-library';
import { restoreLayerAssets } from './project-layer-assets';
import { restoreInlineAssets } from './project-archive';
import starter from '../backups/starter.json';
import starterPreview from '../backups/starter.png';

const previousStarterKey = `${storageKey}-previous-starter`;
const previewKey = 'gallery:';
const projectKey = 'archive:';
export const starterBackup = { id: 'starter', source: 'starter', title: starter.name, preview: starterPreview };

export async function saveProject(snapshot, preview, previousStarterSnapshot, folder) {
  const document = makeLibraryDocument('project', snapshot.name, snapshot, preview);
  const destination = await saveLibraryDocument(document, folder);
  const { id, title, at } = document;
  const remembered = await accessBrowserStore('readwrite', (store) => {
    if (previousStarterSnapshot) {
      const backup = store.get(previousStarterKey);
      backup.onsuccess = () => {
        if (!readSnapshot(backup.result)) store.put(previousStarterSnapshot, previousStarterKey);
      };
    }
    store.put(snapshot, storageKey);
    if (destination === 'download') {
      store.put(snapshot, `${projectKey}${id}`);
      store.put({ id, title, at, preview, source: 'browser' }, `${previewKey}${id}`);
    }
    return () => true;
  }).catch(() => false);
  return { destination, remembered };
}

export async function listProjectBackups() {
  const [library, disk, browser] = await Promise.allSettled([
    listLibraryFiles(['project']),
    listDiskBackups(),
    accessBrowserStore('readonly', (store) => {
      const request = store.getAll(IDBKeyRange.bound(previewKey, `${previewKey}\uffff`));
      return () => request.result;
    }),
  ]);
  const entries = [
    ...(disk.status === 'fulfilled' ? disk.value ?? [] : []),
    ...(browser.status === 'fulfilled' ? browser.value : []),
  ].sort((a, b) => b.at - a.at);
  const error = disk.status === 'rejected' ? disk.reason.message : null;
  const files = library.status === 'fulfilled' ? library.value : [];
  const seen = new Set(files.map(({ id }) => id));
  return { entries: [starterBackup, ...files, ...entries.filter(({ id }) => !seen.has(id))], error };
}

export async function openProjectBackup(entry) {
  if (entry.source === 'starter') return makeExample();
  const snapshot = entry.data ?? (entry.source === 'disk' ? await readDiskBackup(entry.id) : await accessBrowserStore('readonly', (store) => {
    const request = store.get(`${projectKey}${entry.id}`);
    return () => request.result;
  }));
  if (!snapshot) throw new Error('Ez a mentés nem található.');
  return readPortableProject(snapshot);
}

export async function readPortableProject(snapshot) {
  const data = await restoreInlineAssets(snapshot);
  return restoreLayerAssets(readProject(data), data.layerAssets);
}

function readSnapshot(snapshot) {
  if (!snapshot) return null;
  try { return readProject(snapshot); } catch { return null; }
}

function readLocalSnapshot() {
  try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; }
}

export async function getInitialProject() {
  const [current, backup] = await accessBrowserStore('readonly', (store) => {
    const active = store.get(storageKey);
    const previous = store.get(previousStarterKey);
    return () => [active.result, previous.result];
  }).catch(() => []);

  let snapshot = current;
  let saved = readSnapshot(snapshot);
  if (!saved) {
    snapshot = readLocalSnapshot();
    saved = readSnapshot(snapshot);
  }
  const previousStarter = readSnapshot(backup);
  if (!previousStarter && isLegacyExample(saved)) {
    return { ...makeExample(), previousStarter: saved, previousStarterSnapshot: snapshot };
  }
  return { ...(saved ?? makeExample()), saved: Boolean(saved), previousStarter };
}
