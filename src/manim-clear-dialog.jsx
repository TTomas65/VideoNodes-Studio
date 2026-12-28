import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Save, Trash2, X } from 'lucide-react';
import { t } from './i18n';

/** Offers to save a timeline that would otherwise be lost by clearing it. */
export default function ManimClearDialog({ onSave, onDiscard, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  useEffect(() => { dialog.current.showModal(); }, []);
  const choose = (action) => () => { dialog.current.close(); action(); };

  return createPortal(<dialog ref={dialog} className="new-workflow-dialog" aria-labelledby={heading}
    onClose={(event) => { event.stopPropagation(); onClose(); }} onCancel={(event) => event.stopPropagation()}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header><h2 id={heading}><Trash2 size={17} aria-hidden="true" /> {t('Az idővonal még nincs elmentve')}</h2>
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={() => dialog.current.close()}><X size={16} /></button></header>
    <p>{t('Elmented a blokkokat, mielőtt törlöd az idősávot?')}</p>
    <footer>
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t('Mégse')}</button>
      <button type="button" className="button new-workflow-discard" onClick={choose(onDiscard)}><Trash2 size={14} aria-hidden="true" /> {t('Törlés mentés nélkül')}</button>
      <button type="button" className="button primary" autoFocus onClick={choose(onSave)}><Save size={14} aria-hidden="true" /> {t('Mentés, majd törlés')}</button>
    </footer>
  </dialog>, document.body);
}
