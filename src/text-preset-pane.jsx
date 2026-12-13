import { useEffect, useState } from 'react';
import { FolderOpen, Save, Type, X } from 'lucide-react';
import { formatDate, t } from './i18n';
import { useLibraryFolder } from './save-library';
import { TextPresetDelete } from './text-preset-delete';
import { bundledTextPresets, listTextPresets, openTextPreset, setTextPresetHidden } from './text-presets';

const kinds = ['text-style'];
const dateOptions = { dateStyle: 'short', timeStyle: 'short' };

export function TextPresetPane({ revision, onLoad, onLibrary, children }) {
  const [entries, setEntries] = useState(() => bundledTextPresets(kinds));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const folder = useLibraryFolder();
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    listTextPresets(controller.signal, kinds).then((files) => {
      if (!controller.signal.aborted) setEntries(files);
    }).catch(() => {
      if (!controller.signal.aborted) setError('A szövegmentéseket nem sikerült beolvasni.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [revision, folder]);

  async function perform(action) {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch (issue) { setError(issue.uiMessage ?? 'A szövegmentés művelete sikertelen.'); }
    finally { setBusy(false); }
  }

  function tile(entry) {
    const builtIn = entry.source === 'bundled';
    const title = builtIn ? t(entry.title) : entry.title;
    return <article className="text-preset-card" key={`${entry.source}:${entry.id}`}>
      <button className="text-preset-preview" type="button" disabled={busy}
        aria-label={t('{0} betöltése', title)} onClick={() => perform(async () => onLoad(entry, await openTextPreset(entry)))}>
        {entry.preview ? <img src={entry.preview} alt="" loading="lazy" width="480" height="270" /> :
          <div className="library-thumbnail" aria-hidden="true"><Type size={22} /> <span>{entry.data?.caption?.text}</span></div>}
        <strong title={title}>{title}</strong>
        {!builtIn && <small>{formatDate(entry.at, dateOptions)}</small>}
      </button>
      {!builtIn && <div className="text-preset-actions">
        <button className="button text-preset-visibility" type="button" disabled={busy}
          aria-label={t('{0} levétele', title)} onClick={() => perform(async () => {
            await setTextPresetHidden(entry, true);
            setEntries((files) => files.filter((item) => item !== entry));
          })}><X size={13} /> {t('Levétel')}</button>
        <TextPresetDelete entry={entry} disabled={busy}
          onDeleted={() => setEntries((files) => files.filter((item) => item !== entry))} />
      </div>}
    </article>;
  }

  const bundled = entries.filter((entry) => entry.source === 'bundled');
  const saved = entries.filter((entry) => entry.source !== 'bundled' && !entry.hidden);
  return <div className="text-preset-pane">
    <section className="text-preset-list">
      <h3>{t('Stílusminták')}</h3>
      {bundled.length > 0 && <div className="text-preset-grid">{bundled.map(tile)}</div>}
      {children}
    </section>
    <section className="text-preset-list" aria-busy={loading || busy}>
      <h3>{t('Egyéni szövegmentések')}</h3>
      <div className="text-preset-tools">
        <button type="button" className="button" aria-haspopup="dialog" disabled={busy} onClick={() => onLibrary('save-block')}><Save size={14} />{t('Szövegblokk mentése')}</button>
        <button type="button" className="button" aria-haspopup="dialog" disabled={busy} onClick={() => onLibrary('blocks')}><FolderOpen size={14} />{t('Mentések betöltése')}</button>
      </div>
      {error && <p className="text-preset-error" role="alert">{t(error)}</p>}
      {!saved.length && !error && <p className="text-preset-status">{t(loading ? 'Sablonok betöltése…' : 'Itt jelennek meg a saját mentéseid.')}</p>}
      {saved.length > 0 && <div className="text-preset-grid">{saved.map(tile)}</div>}
    </section>
  </div>;
}
