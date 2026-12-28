import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Blocks, Plus, X } from 'lucide-react';
import { t } from './i18n';
import { manimExtensions, setManimExtension, useManimExtensions } from './manim-extensions';
import { extensionIcons, extensionHeadings } from './manim-extension-rows';
import './manim.css';

/** The extra blocks not loaded yet; loading one puts it under its heading in the block library. */
export default function ManimStoreDialog({ onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const loaded = useManimExtensions();
  const groups = Object.entries(extensionHeadings).map(([group, name]) => [name,
    Object.entries(manimExtensions).filter(([id, item]) => item.group === group && !loaded.includes(id))])
    .filter(([, items]) => items.length);
  useEffect(() => { dialog.current.showModal(); }, []);

  return createPortal(<dialog ref={dialog} className="backup-dialog library-dialog manim-library-dialog" aria-labelledby={heading}
    onClose={(event) => { event.stopPropagation(); onClose(); }} onClick={(event) => event.stopPropagation()}
    onKeyDown={(event) => event.stopPropagation()}>
    <header>
      <Blocks size={19} /><h2 id={heading}>{t('Blokkbővítmények')}</h2>
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="library-dialog-body">
      <p className="library-note">{t('A betöltött blokk a blokktár megfelelő csoportjába kerül, és a kuka ikonnal vehető le onnan.')}</p>
      {groups.map(([name, items]) => <section key={name}>
        <h3>{t(name)}</h3>
        <div className="backup-grid">{items.map(([id, item]) => {
          const Icon = extensionIcons[id];
          return <button type="button" className="backup-card" key={id} aria-label={t('{0} betöltése', t(item.name))}
            onClick={() => setManimExtension(id, true)}>
            <span className="library-thumbnail" aria-hidden="true"><Icon size={30} /></span>
            <span><strong>{t(item.name)}</strong><small>{t(item.description)}</small></span>
            <span className="manim-store-add" aria-hidden="true"><Plus size={13} /> {t('Betöltés')}</span>
          </button>;
        })}</div>
      </section>)}
      {!groups.length && <p className="library-note">{t('Minden bővítmény be van töltve.')}</p>}
    </div>
  </dialog>, document.body);
}
