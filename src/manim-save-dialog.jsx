import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Save, X } from 'lucide-react';
import { t } from './i18n';

/** Asks for a name and saves under it. `save(name)` resolves to where the file went. */
export default function ManimSaveDialog({ title, initial = '', save, onSaved, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { dialog.current.showModal(); }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const destination = await save(name);
      onSaved(destination);
      dialog.current?.close();
    } catch (issue) {
      setError(issue.uiMessage ?? 'A sablon mentése sikertelen.');
      setBusy(false);
    }
  }

  return createPortal(<dialog ref={dialog} className="backup-dialog manim-save-dialog" aria-labelledby={heading}
    onClose={(event) => { event.stopPropagation(); onClose(); }} onCancel={(event) => event.stopPropagation()}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header>
      <Save size={18} /><h2 id={heading}>{t(title)}</h2>
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={() => dialog.current.close()}><X size={17} /></button>
    </header>
    <form className="library-template-save" onSubmit={submit}>
      <label className="field">{t('Név')}
        <input value={name} maxLength={64} required autoFocus disabled={busy} onFocus={(event) => event.target.select()}
          onChange={(event) => setName(event.target.value)} />
      </label>
      <button type="submit" className="button primary" disabled={!name.trim() || busy}><Save size={15} /> {t('Mentés')}</button>
      {error && <p className="library-note" role="alert">{t(error)}</p>}
    </form>
  </dialog>, document.body);
}
