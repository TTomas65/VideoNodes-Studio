import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LayoutTemplate, Save, X } from 'lucide-react';
import { formatDate, message, t } from './i18n';
import { label, readProject } from './project';
import { listBundledLibraryFiles, listLibraryFiles, makeLibraryDocument, requestSaveFolder, saveLibraryDocument, useLibraryFolder } from './save-library';
import { LibraryImport } from './save-library-controls';
import { dataUrl } from './project-archive';
import { readLayerFile } from './layer-media';

const dateOptions = { dateStyle: 'short', timeStyle: 'short' };

export default function CardTemplateDialog({ node, icon: Icon, kind = node.type, title = t(label[node.type]), readSettings,
  capturePreview, prepareSave, catalog, previewStyle, renderPreview, canSave = true, onApply, onClose }) {
  const { type, data, width } = node;
  const dialog = useRef(null);
  const heading = useId();
  const folder = useLibraryFolder();
  const [name, setName] = useState('');
  const [revision, setRevision] = useState(0);
  const [entries, setEntries] = useState(() => listBundledLibraryFiles([kind]));
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState(null);
  const refresh = () => setRevision((value) => value + 1);
  const sections = catalog?.sections ?? [{ title: 'Beépített sablonok', entries: entries.filter((entry) => entry.source === 'bundled') }];
  const saved = entries.filter((entry) => entry.source !== 'bundled');

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    listLibraryFiles([kind]).then((files) => {
      if (active) {
        setEntries(files);
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [kind, folder, revision]);

  async function save(event) {
    event.preventDefault();
    if (busy || !canSave || !name.trim()) return;
    setBusy(true);
    setStatus(null);
    try {
      const target = await requestSaveFolder();
      const settings = prepareSave ? await prepareSave() : kind === 'audio' && data.file && !data.file.src
        ? { ...data, file: { ...data.file, src: await dataUrl(await readLayerFile(data.file)) } } : data;
      if (!settings || !dialog.current?.open) return;
      const preview = await capturePreview?.(settings);
      const template = makeLibraryDocument(kind, name.trim(), { settings, width, ...(preview && previewStyle && { previewStyle }) }, preview);
      const destination = await saveLibraryDocument(template, target);
      setName('');
      setEntries((files) => [...files.filter((entry) => entry.source === 'bundled'), template, ...files.filter((entry) => entry.source !== 'bundled')]);
      setStatus({ text: destination === 'folder' ? 'A sablon a kijelölt mappába került.' : 'A sablon letöltése elindult.' });
    } catch (issue) {
      setStatus({ error: true, text: issue.uiMessage ?? 'A sablon mentése sikertelen.' });
    } finally {
      setBusy(false);
    }
  }

  async function apply(entry) {
    if (busy) return;
    try {
      setBusy(true);
      setStatus(null);
      const data = entry.source === 'bundled' && catalog ? await catalog.read(entry) : entry.data;
      if (!dialog.current?.open) return;
      if (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) throw new TypeError();
      if (readSettings) onApply(readSettings(data.settings), data.width);
      else {
        const template = { id: node.id, type, data: data.settings, width: data.width };
        const [next] = readProject({ version: 1, nodes: [template], edges: [] }).nodes;
        onApply(next.data, next.width);
      }
      dialog.current.close();
    } catch (issue) {
      setStatus({ error: true, text: issue instanceof TypeError ? 'Ez a fájl nem érvényes kártyasablon.' : issue.uiMessage ?? issue.message });
    } finally {
      setBusy(false);
    }
  }

  function tile(entry) {
    const builtIn = entry.source === 'bundled';
    const name = builtIn ? t(entry.title) : entry.title;
    return <button className="backup-card" key={entry.id} type="button" disabled={busy}
      aria-label={t('{0} betöltése', name)} onClick={() => apply(entry)}>
      {renderPreview ? renderPreview(entry) : entry.preview ? <img src={entry.preview} alt="" loading="lazy" />
        : <div className="library-thumbnail" aria-hidden="true"><Icon size={28} /></div>}
      <span><strong>{name}</strong>{(!builtIn || !catalog) &&
        <small>{builtIn ? title : formatDate(entry.at, dateOptions)}</small>}</span>
    </button>;
  }

  return createPortal(<dialog ref={dialog} className={previewStyle ? `backup-dialog library-dialog library-${previewStyle}` : 'backup-dialog library-dialog'} aria-labelledby={heading}
    onClose={onClose} onKeyDown={(event) => event.stopPropagation()}>
    <header>
      <LayoutTemplate size={19} /><h2 id={heading}>{t('{0} · Kártyasablonok', title)}</h2>
      <button type="button" className="icon-button" aria-label={t('Sablonválasztó bezárása')} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="library-dialog-body">
      {sections.filter(({ entries }) => entries.length > 0).map(({ title, entries }) => <section key={title}>
        <h3>{t(title)}</h3>
        <div className="backup-grid">{entries.map(tile)}</div>
      </section>)}
      <section aria-busy={loading}>
        <h3>{t('Saját sablonok')}</h3>
        <LibraryImport kinds={[kind]} onRefresh={refresh} />
        {saved.length > 0 && <div className="backup-grid">{saved.map(tile)}</div>}
        {!saved.length && <p className="library-note">{t(loading ? 'Sablonok betöltése…' : 'Itt jelennek meg a saját mentéseid.')}</p>}
      </section>
      {canSave && <form className="library-template-save" onSubmit={save}>
        <label className="field">{t('Sablon neve')}
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={64} required />
        </label>
        <button className="button primary" type="submit" disabled={!name.trim() || busy || loading}><Save size={15} /> {t('Sablon mentése')}</button>
      </form>}
      {status && <p className="library-note" role={status.error ? 'alert' : 'status'}>{t(status.text)}</p>}
    </div>
  </dialog>, document.body);
}
