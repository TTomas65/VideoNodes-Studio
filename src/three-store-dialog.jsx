import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Blocks, Plus, X } from 'lucide-react';
import { t } from './i18n';
import { threeIcons } from './three-block-library';
import { threeCategories, threeExtensions } from './three-blocks';
import { setThreeExtension, useThreeExtensions } from './three-extensions';
import './manim.css';

/** The extra blocks not loaded yet; loading one puts it under its heading in the block library. */
export default function ThreeStoreDialog({ onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const loaded = useThreeExtensions();
  const groups = Object.entries(threeCategories).map(([category, name]) => [name,
    threeExtensions.filter((item) => item.category === category && !loaded.includes(item.key))]).filter(([, items]) => items.length);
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
        <div className="backup-grid">{items.map((item) => {
          const Icon = threeIcons[item.icon];
          return <button type="button" className="backup-card" key={item.key} aria-label={t('{0} betöltése', t(item.name))}
            onClick={() => setThreeExtension(item.key, true)}>
            <span className="library-thumbnail" aria-hidden="true"><Icon size={30} /></span>
            <span><strong>{t(item.name)}</strong><small>{t(item.note)}</small></span>
            <span className="manim-store-add" aria-hidden="true"><Plus size={13} /> {t('Betöltés')}</span>
          </button>;
        })}</div>
      </section>)}
      {!groups.length && <p className="library-note">{t('Minden bővítmény be van töltve.')}</p>}
    </div>
  </dialog>, document.body);
}
