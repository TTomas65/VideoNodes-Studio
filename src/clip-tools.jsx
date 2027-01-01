// Copy, paste and duplicate on the timeline editors: keyboard, buttons and the menu of the right
// mouse button.
import { useEffect, useRef } from 'react';
import { ClipboardPaste, Copy, CopyPlus } from 'lucide-react';
import { t } from './i18n';

const typing = 'textarea, select, [contenteditable="true"], input:not([type=range]):not([type=color]):not([type=checkbox]):not([type=radio])';

/** Ctrl+C, Ctrl+X, Ctrl+V and Ctrl+D in the editor of `dialog`, except where they belong to a text. */
export function useClipShortcuts(dialog, actions) {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const listen = (event) => {
      if (!latest.current || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.repeat) return;
      const key = event.key.toLowerCase();
      const action = { c: latest.current.copy, x: latest.current.cut, v: latest.current.paste, d: latest.current.duplicate }[key];
      const { target } = event;
      // A dialog opened over the editor keeps its keys.
      if (!action || (target !== document.body && target.closest?.('dialog') !== dialog.current)) return;
      if (target.matches?.(typing) || ((key === 'c' || key === 'x') && String(window.getSelection()))) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, []);
}

/** The three buttons of the transport bar. */
export function ClipButtons({ canCopy, canPaste, onCopy, onPaste, onDuplicate }) {
  const button = (label, keys, Icon, enabled, run) => <button type="button" className="icon-button" aria-label={t(label)}
    title={`${t(label)} (${keys})`} disabled={!enabled} onClick={run}><Icon size={15} /></button>;
  return <div className="clip-buttons">
    {button('Másolás a vágólapra', 'Ctrl+C', Copy, canCopy, onCopy)}
    {button('Beillesztés a lejátszófejhez', 'Ctrl+V', ClipboardPaste, canPaste, onPaste)}
    {button('Duplikálás', 'Ctrl+D', CopyPlus, canCopy, onDuplicate)}
  </div>;
}

/** The menu of the right mouse button. `items`: {label, keys, icon, disabled, run}. */
export function ClipMenu({ at, items, onClose }) {
  const menu = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const element = menu.current;
    // A popover is drawn above the dialog and is not clipped by the timeline.
    element.showPopover?.();
    const { width, height } = element.getBoundingClientRect();
    element.style.left = `${Math.max(4, Math.min(at.x, window.innerWidth - width - 6))}px`;
    element.style.top = `${Math.max(4, Math.min(at.y, window.innerHeight - height - 6))}px`;
    element.querySelector('button:not(:disabled)')?.focus();
    const outside = (event) => { if (!element.contains(event.target)) close.current(); };
    const escape = (event) => {
      if (event.key !== 'Escape') return;
      // Without this the editor itself would close as well.
      event.preventDefault();
      event.stopPropagation();
      close.current();
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, [at]);
  return <div ref={menu} className="card-menu clip-menu" popover="manual" role="menu" aria-label={t('Klip műveletei')}
    onContextMenu={(event) => event.preventDefault()}>
    {items.map(({ label, keys, icon: Icon, disabled, run }) => <button type="button" role="menuitem" key={label} disabled={disabled}
      onClick={() => { close.current(); run(); }}><Icon size={14} aria-hidden="true" /><span>{t(label)}</span><kbd>{keys}</kbd></button>)}
  </div>;
}
