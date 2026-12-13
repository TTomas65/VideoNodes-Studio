import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { t } from './i18n';
import { deleteTextPreset } from './text-presets';

export function TextPresetDelete({ entry, disabled, onDeleted }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const dialog = useRef(null);
  const heading = useId();
  const description = useId();

  useEffect(() => {
    if (confirming) dialog.current.showModal();
  }, [confirming]);

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteTextPreset(entry);
      dialog.current.close();
      onDeleted(entry);
    } catch (issue) {
      if (issue.name !== 'AbortError') setError(issue.uiMessage ?? 'A szövegmentést nem sikerült törölni.');
    } finally { setBusy(false); }
  }

  return <>
    <button className="icon-button text-preset-trash" type="button" disabled={disabled}
      aria-haspopup="dialog" title={t('{0} törlése', entry.title)} aria-label={t('{0} törlése', entry.title)}
      onClick={() => { setError(null); setConfirming(true); }}><Trash2 size={14} /></button>
    {confirming && createPortal(<dialog ref={dialog} className="backup-dialog library-dialog text-preset-confirm"
      aria-labelledby={heading} aria-describedby={description}
      onClose={(event) => { event.stopPropagation(); setConfirming(false); }}
      onCancel={(event) => { event.stopPropagation(); if (busy) event.preventDefault(); }}
      onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
      <header><Trash2 size={18} /><h2 id={heading}>{t('Mentés törlése')}</h2></header>
      <div className="library-dialog-body">
        <p id={description}>{t('Végleg törlöd ezt a mentést a számítógépről? „{0}”', entry.title)}</p>
        {error && <p className="text-preset-error" role="alert">{t(error)}</p>}
        <div className="library-actions">
          <button type="button" className="button" autoFocus disabled={busy} onClick={() => dialog.current.close()}>{t('Mégse')}</button>
          <button type="button" className="button danger" disabled={busy} onClick={remove}><Trash2 size={14} />{t('Végleges törlés')}</button>
        </div>
      </div>
    </dialog>, document.body)}
  </>;
}
