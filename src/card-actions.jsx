import { useLayoutEffect, useRef } from 'react';
import { Copy, FilePlus2, Pin, PinOff, Save, Trash2, X } from 'lucide-react';
import { t } from './i18n';

export function CardContextMenu({ x, y, title, pinned, onDuplicate, onDelete, onPin, onClose }) {
  const menu = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const element = menu.current;
    const gap = 8;
    element.style.left = `${Math.max(gap, Math.min(x, window.innerWidth - element.offsetWidth - gap))}px`;
    element.style.top = `${Math.max(gap, Math.min(y, window.innerHeight - element.offsetHeight - gap))}px`;
    element.querySelector('button:not(:disabled)').focus({ preventScroll: true });
    const dismiss = () => close.current();
    const outside = (event) => { if (!element.contains(event.target)) dismiss(); };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('wheel', outside, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('blur', dismiss);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('wheel', outside, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('blur', dismiss);
    };
  }, [x, y]);

  function keydown(event) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const items = [...menu.current.querySelectorAll('button:not(:disabled)')];
    items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
  }

  const item = (Icon, text, action, props) => <button type="button" role="menuitem" onClick={() => { onClose(); action(); }} {...props}>
    <Icon size={15} aria-hidden="true" /><span>{text}</span>
  </button>;

  return <div ref={menu} className="card-menu" role="menu" aria-label={title} onKeyDown={keydown} onContextMenu={(event) => event.preventDefault()}>
    <div className="card-menu-title">{title}</div>
    {item(Copy, t('Duplikálás'), onDuplicate)}
    {item(Pin, t('Rögzítés'), () => onPin(true), { disabled: pinned })}
    {item(PinOff, t('Rögzítés feloldása'), () => onPin(false), { disabled: !pinned })}
    <hr />
    {item(Trash2, t('Törlés'), onDelete, { className: 'card-menu-delete' })}
  </div>;
}

export function NewWorkflowDialog({ onSave, onDiscard, onClose }) {
  const dialog = useRef(null);
  useLayoutEffect(() => dialog.current.showModal(), []);
  const choose = (action) => () => { dialog.current.close(); action(); };

  return <dialog ref={dialog} className="new-workflow-dialog" aria-labelledby="new-workflow-title" onClose={onClose}>
    <header><h2 id="new-workflow-title"><FilePlus2 size={17} aria-hidden="true" /> {t('Új munkafolyamat')}</h2>
      <button type="button" className="icon-button" title={t('Bezárás')} aria-label={t('Bezárás')} onClick={() => dialog.current.close()}><X size={16} /></button></header>
    <p>{t('A jelenlegi munkafolyamat még nincs elmentve. Elmentsük, mielőtt törlöd a vásznat?')}</p>
    <footer>
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t('Mégse')}</button>
      <button type="button" className="button new-workflow-discard" onClick={choose(onDiscard)}><Trash2 size={14} aria-hidden="true" /> {t('Törlés mentés nélkül')}</button>
      <button type="button" className="button primary" autoFocus onClick={choose(onSave)}><Save size={14} aria-hidden="true" /> {t('Mentés, majd új')}</button>
    </footer>
  </dialog>;
}
