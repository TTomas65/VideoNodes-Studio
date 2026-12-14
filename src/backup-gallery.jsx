import { formatDate, locale, t } from './i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FolderOpen, LayoutTemplate, Search, Upload, X } from 'lucide-react';
import { listProjectBackups, openProjectBackup, starterBackup } from './project-storage';
import { LibraryImport } from './save-library-controls';
import { useLibraryFolder } from './save-library';

const dateOptions = { dateStyle: 'medium', timeStyle: 'short' };
function entryTitle(entry) {
  if (entry.source === 'starter' || entry.source === 'bundled') return t(entry.title);
  return (typeof entry.data?.name === 'string' && entry.data.name.trim()) || entry.title?.trim() || t('Mentett projekt');
}

export function BackupGallery({ onSelect, onImportFile, onClose }) {
  const dialog = useRef(null);
  const title = useId();
  const [query, setQuery] = useState('');
  const [entries, setEntries] = useState([starterBackup]);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const folder = useLibraryFolder();
  const visible = entries.filter((entry) => entryTitle(entry).toLocaleLowerCase(locale()).includes(query.trim().toLocaleLowerCase(locale())));

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    listProjectBackups().then(({ entries, error }) => {
      if (!active) return;
      setEntries(entries);
      setError(error ?? '');
      setLoading(false);
    });
    return () => { active = false; };
  }, [revision, folder]);

  async function select(entry) {
    setOpening(true);
    setError('');
    try {
      const project = await openProjectBackup(entry);
      if (dialog.current?.open && onSelect(project, entry)) dialog.current.close();
    } catch (issue) {
      setError(issue.uiMessage ?? issue.message);
    } finally {
      setOpening(false);
    }
  }

  return createPortal(<dialog ref={dialog} className="backup-dialog" aria-labelledby={title} onClose={onClose} onKeyDown={(event) => event.stopPropagation()}>
    <header>
      <FolderOpen size={19} />
      <h2 id={title}>{t("Projekt importálása")}</h2>
      <button type="button" className="icon-button" aria-label={t("Projektválasztó bezárása")} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="backup-tools">
      <label className="backup-search"><Search size={16} /><input aria-label={t("Projekt keresése")} placeholder={t("Projekt keresése…")} value={query}
        onChange={(event) => setQuery(event.target.value)} /></label>
      <button type="button" className="button" onClick={() => { dialog.current.close(); onImportFile(); }}><Upload size={15} /> {t("Projektfájl megnyitása")}</button>
      <LibraryImport kinds={['project']} foldersOnly onRefresh={() => setRevision((value) => value + 1)} />
    </div>
    {error && <p className="backup-message" role="alert">{t(error)}</p>}
    <div className="backup-grid backup-project-grid" aria-busy={loading || opening}>
      {visible.map((entry) => {
        const name = entryTitle(entry);
        return <button type="button" className="backup-card backup-project-card" key={entry.id} disabled={opening} onClick={() => select(entry)}>
          <span className="backup-project-preview" aria-hidden="true">
            <LayoutTemplate size={32} />
            {entry.preview && <img src={entry.preview} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} />}
          </span>
          <span className="backup-project-info" title={name}>
            <strong className="backup-project-name">{name}</strong>
            <small>{entry.source === 'starter' ? t("Kezdőprojekt") : entry.source === 'bundled' ? t('Beépített sablonok') : formatDate(entry.at, dateOptions)}</small>
          </span>
        </button>;
      })}
      {visible.length === 0 && <p className="backup-message">{loading ? t("Mentések betöltése…") : t("Nincs találat.")}</p>}
    </div>
  </dialog>, document.body);
}
