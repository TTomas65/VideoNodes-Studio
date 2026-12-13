import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FolderOpen, Save, Type, X } from 'lucide-react';
import { captionPhases, captionTiming } from './caption-motion';
import { formatDate, t } from './i18n';
import { Preview } from './preview';
import { defaults } from './project';
import { useLibraryFolder } from './save-library';
import { LibraryImport } from './save-library-controls';
import { TextPresetDelete } from './text-preset-delete';
import { applyTextExtension, bundledTextPresets, isPersonalTextPreset, listTextPresets, openTextPreset, saveTextPreset, setTextPresetHidden } from './text-presets';

const blockKinds = ['text-style'];
const cardKinds = ['text-card'];
const extensionKinds = ['text-extension'];
const allKinds = [...cardKinds, ...blockKinds, ...extensionKinds];
const dateOptions = { dateStyle: 'short', timeStyle: 'short' };
const entryKey = (entry) => `${entry.source}:${entry.kind}:${entry.id}`;

export function TextLibraryDialog({ operation, caption, width, settings, onApply, onChanged, onClose }) {
  const saveKind = operation === 'save-block' ? 'style' : operation === 'save-card' ? 'card' : null;
  const blocksOnly = operation === 'blocks';
  const extensionsOnly = operation === 'extensions';
  const kinds = blocksOnly || saveKind === 'style' ? blockKinds : saveKind === 'card' ? cardKinds : extensionsOnly ? extensionKinds : allKinds;
  const title = saveKind === 'style' ? 'Szövegblokk mentése' : saveKind === 'card' ? 'Beállítás mentése'
    : extensionsOnly ? 'Szöveg · Külső bővítmények' : 'Mentések betöltése';
  const dialog = useRef(null);
  const heading = useId();
  const folder = useLibraryFolder();
  const [entries, setEntries] = useState(() => saveKind ? [] : bundledTextPresets(kinds));
  const [name, setName] = useState(() => caption.text.split('\n').find((line) => line.trim())?.trim().slice(0, 64) ?? '');
  const [overwrite, setOverwrite] = useState(false);
  const [targetKey, setTargetKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [revision, setRevision] = useState(0);
  const personal = saveKind ? entries.filter(isPersonalTextPreset).sort((a, b) => b.at - a.at) : [];
  const target = overwrite ? personal.find((entry) => entryKey(entry) === targetKey) : undefined;
  const canSave = !busy && (overwrite ? !loading && target : name.trim());

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    listTextPresets(controller.signal, kinds).then((files) => {
      if (!controller.signal.aborted) setEntries(files);
    }).catch(() => {
      if (!controller.signal.aborted) setFeedback({ error: true, text: 'A szövegmentéseket nem sikerült beolvasni.' });
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [kinds, revision, folder]);

  function refresh() {
    setRevision((value) => value + 1);
    onChanged?.();
  }

  async function save(event) {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setFeedback(null);
    try {
      const destination = await saveTextPreset(name, saveKind, caption, width, target);
      refresh();
      if (!overwrite) setName('');
      setFeedback({ text: {
        folder: 'A sablon a kijelölt mappába került.',
        download: 'A sablon letöltése elindult.',
        overwrite: 'A meglévő mentés frissült.',
      }[destination] });
    } catch (issue) {
      if (issue.name !== 'AbortError') setFeedback({ error: true, text: issue.uiMessage ?? 'A sablon mentése sikertelen.' });
    } finally { setBusy(false); }
  }

  function deleted(entry) {
    setEntries((files) => files.filter((item) => entryKey(item) !== entryKey(entry)));
    setFeedback({ text: 'A mentés végleg törölve.' });
    refresh();
  }

  async function apply(entry) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const preset = entry.kind === 'style' || entry.kind === 'card' ? await openTextPreset(entry) : undefined;
      if (!dialog.current?.open) return;
      if (entry.kind === 'style' && entry.hidden) await setTextPresetHidden(entry, false);
      if (!dialog.current?.open) return;
      await onApply(entry, preset);
      dialog.current.close();
    } catch (issue) {
      setFeedback({ error: true, text: issue.uiMessage ?? 'A kiválasztott mentést nem sikerült betölteni.' });
    } finally { setBusy(false); }
  }

  function group(title, category) {
    const files = entries.filter((entry) => entry.kind === category && (category !== 'style' || entry.source !== 'bundled'));
    if (category === 'card') files.sort((first, second) => Number(first.source === 'bundled') - Number(second.source === 'bundled'));
    return <section aria-busy={loading}>
      <h3>{t(title)}</h3>
      {files.length ? <div className="backup-grid">{files.map((entry) =>
        <TextLibraryTile key={entryKey(entry)} entry={entry} settings={settings} busy={busy} onApply={apply} onDeleted={deleted} />)}</div>
        : <p className="library-note">{t(loading ? 'Sablonok betöltése…' : 'Nincs betölthető elem.')}</p>}
    </section>;
  }

  return createPortal(<dialog ref={dialog} className="backup-dialog library-dialog text-library-dialog" aria-labelledby={heading}
    onClose={onClose} onClick={(event) => event.stopPropagation()} onCancel={(event) => { if (busy) event.preventDefault(); }}
    onKeyDown={(event) => event.stopPropagation()}>
    <header>
      {saveKind ? <Save size={19} /> : <FolderOpen size={19} />}<h2 id={heading}>{t(title)}</h2>
      <button type="button" className="icon-button" disabled={busy} aria-label={t('Sablonválasztó bezárása')}
        onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="library-dialog-body">
      {saveKind ? <>
        <form className="library-template-save" onSubmit={save}>
          <div className="text-save-modes">
            <label><input type="radio" name="save-mode" checked={!overwrite} disabled={busy}
              onChange={() => { setOverwrite(false); setFeedback(null); }} />{t('Mentés újként')}</label>
            <label><input type="radio" name="save-mode" checked={overwrite} disabled={busy}
              onChange={() => { setOverwrite(true); setFeedback(null); }} />{t('Meglévő felülírása')}</label>
          </div>
          {overwrite ? <label className="field">{t('Felülírandó mentés')}
            <select value={targetKey} onChange={(event) => { setTargetKey(event.target.value); setFeedback(null); }} disabled={busy || loading || !personal.length}>
              <option value="">{t(loading ? 'Sablonok betöltése…' : personal.length ? 'Válassz mentést' : 'Nincs felülírható mentés.')}</option>
              {personal.map((entry) => <option key={entryKey(entry)} value={entryKey(entry)}>
                {entry.title}{entry.at ? ` · ${formatDate(entry.at, dateOptions)}` : ''}
              </option>)}
            </select>
          </label> : <label className="field">{t('Mentés neve')}
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={64} required autoFocus disabled={busy} />
          </label>}
          <button className="button primary" type="submit" disabled={!canSave}><Save size={15} />{t(overwrite ? 'Felülírás' : 'Mentés')}</button>
        </form>
        {overwrite && !busy && <LibraryImport kinds={kinds} onRefresh={refresh} />}
      </> : <>
        <LibraryImport kinds={kinds} onRefresh={refresh} />
        {!extensionsOnly && !blocksOnly && group('Teljes szöveganimációs mentések', 'card')}
        {!extensionsOnly && group('Egyéni szövegmentések', 'style')}
        {!blocksOnly && group('Külső szövegstílus- és animációbővítmények', 'text-extension')}
      </>}
      {feedback && <p className="library-note" role={feedback.error ? 'alert' : 'status'}>{t(feedback.text)}</p>}
    </div>
  </dialog>, document.body);
}

function TextLibraryTile({ entry, settings, busy, onApply, onDeleted }) {
  const title = entry.source === 'bundled' ? t(entry.title) : entry.title;
  const textAddon = entry.kind === 'text-extension';
  const personal = isPersonalTextPreset(entry);
  const sample = t(textAddon && entry.data.type === 'style' ? entry.data.caption.text : 'Mintaszöveg');
  const text = useMemo(() => textAddon ? applyTextExtension(entry.data, { ...defaults.text, text: sample, effect: 'fade', seconds: 0.3 }) : undefined,
    [textAddon, entry, sample]);
  const detail = textAddon
    ? t(entry.data.type === 'animation' ? captionPhases[entry.data.phase].label : 'Szövegstílus')
    : entry.at ? formatDate(entry.at, dateOptions) : t('Beépített sablon');
  return <article className={`text-library-tile${personal ? ' has-trash' : ''}`}>
    <button className="backup-card background-library-tile" type="button" disabled={busy}
      aria-label={t('{0} betöltése', title)} onClick={() => onApply(entry)}>
      {entry.preview ? <img src={entry.preview} alt="" loading="lazy" /> : textAddon
        ? <div className="background-library-thumb"><Preview text={text} settings={settings}
          size={240} time={captionTiming(text).duration * (entry.data.type === 'animation' ? 0.45 : 1)} /></div>
        : <div className="library-thumbnail" aria-hidden="true"><Type size={22} />
          {entry.data?.caption?.text && <span>{entry.data.caption.text}</span>}</div>}
      <span><strong>{title}</strong><small>{detail}</small></span>
    </button>
    {personal && <TextPresetDelete entry={entry} disabled={busy} onDeleted={onDeleted} />}
  </article>;
}
