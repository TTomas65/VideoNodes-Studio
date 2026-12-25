import { useId, useRef, useState } from 'react';
import { FolderOpen, RotateCcw, Upload } from 'lucide-react';
import { localizedError, message, t } from './i18n';
import { chooseSaveFolder, clearSaveFolder, connectDownloadFolder, directoryPickerAvailable, importLibraryFiles, requestReadFolder, useLibraryFolder, useSaveFolder } from './save-library';
import { libraryFileAccept, texturedPresetKinds } from './project-archive';

export function LibraryImport({ kinds, onRefresh, foldersOnly = false, matches = () => true }) {
  const folder = useLibraryFolder();
  const saveFolder = useSaveFolder();
  const canConnectDownloads = !saveFolder && directoryPickerAvailable();
  const acceptsArchives = kinds.some(kind => kind === 'project' || texturedPresetKinds.has(kind));
  const filesInput = useRef(null);
  const folderInput = useRef(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function importFiles(event) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length) return;
    setNotice(null);
    setBusy(true);
    try {
      const entries = await importLibraryFiles(files);
      onRefresh?.();
      const count = entries.filter((entry) => (!kinds || kinds.includes(entry.kind)) && matches(entry)).length;
      setNotice(count ? message('Beolvasott találatok száma: {0}', count) : message('A kiválasztott fájlok között nincs ide illő VideoNodes Studio-mentés.'));
    } catch {
      setNotice(message('A böngésző nem tudta eltárolni a beolvasott fájlokat.'));
    } finally {
      setBusy(false);
    }
  }

  async function openFolder() {
    setNotice(null);
    setBusy(true);
    try {
      if (!await requestReadFolder()) throw localizedError('A mentési mappa olvasásához engedély szükséges.');
      onRefresh?.();
    } catch (issue) {
      setNotice(issue.uiMessage);
    } finally {
      setBusy(false);
    }
  }

  async function connectDownloads() {
    setNotice(null);
    setBusy(true);
    try {
      await connectDownloadFolder();
    } catch (issue) {
      if (issue.name !== 'AbortError') setNotice(message('A letöltési mappa nem csatlakoztatható. A Mappa beolvasása gombbal választhatod ki.'));
    } finally {
      setBusy(false);
    }
  }

  return <div className="library-import">
    <div className="library-actions">
      {folder && <button type="button" className="button" disabled={busy} onClick={openFolder}>
        <FolderOpen size={15} /> {t(saveFolder ? 'Mentési mappa frissítése' : 'Letöltési mappa frissítése')}
      </button>}
      {canConnectDownloads && <button type="button" className="button" disabled={busy} onClick={connectDownloads}>
        <FolderOpen size={15} /> {t('Letöltési mappa csatlakoztatása')}
      </button>}
      {!saveFolder && <button type="button" className="button" disabled={busy} onClick={() => folderInput.current.click()}>
        <FolderOpen size={15} /> {t('Mappa beolvasása')}
      </button>}
      {!foldersOnly && <button type="button" className="button" disabled={busy} onClick={() => filesInput.current.click()}>
        <Upload size={15} /> {t('Fájlok beolvasása')}
      </button>}
    </div>
    <input hidden ref={filesInput} type="file" accept={acceptsArchives ? libraryFileAccept : '.json,application/json'} multiple onChange={importFiles} />
    <input hidden ref={folderInput} type="file" webkitdirectory="" multiple onChange={importFiles} />
    {notice && <small className="library-note" role="status">{t(notice)}</small>}
  </div>;
}

export function SaveLibrarySettings() {
  const folder = useSaveFolder();
  const available = directoryPickerAvailable();
  const help = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function change(action) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (issue) {
      if (issue.name !== 'AbortError') setError('A mentési mappát nem sikerült beállítani.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="library-settings">
    <label className="field">{t('Mentések és visszatöltések')}
      <input readOnly aria-describedby={help} value={folder?.name ?? ''} placeholder={t('A böngésző letöltési mappálya')} title={folder?.name} />
    </label>
    <div className="library-actions">
      <button className="button" type="button" disabled={!available || busy} aria-describedby={help} onClick={() => change(chooseSaveFolder)}>
        <FolderOpen size={15} /> {t('A mappa kiválasztása')}
      </button>
      {folder && <button className="button" type="button" disabled={busy} onClick={() => change(clearSaveFolder)}
        title={t('Alapértelmezett letöltési hely')} aria-label={t('Alapértelmezett letöltési hely')}><RotateCcw size={15} /></button>}
    </div>
    <small id={help} className="library-note">{t(available
      ? 'A böngésző megjegyzi a mappát, és szükség esetén újra engedélyt kér.'
      : 'A mentési mappát a böngésző Letöltések beállításainál adhatod meg.')}</small>
    {error && <small className="library-note" role="alert">{t(error)}</small>}
  </section>;
}
