import { createContext, useContext, useState } from 'react';
import { Maximize2, Minimize2, Undo2 } from 'lucide-react';
import { t } from './i18n';

export const EditorNavigationContext = createContext(null);

export function useEditorSize(initial = false) {
  const [expanded, setExpanded] = useState(initial);
  return { expanded: expanded || undefined, toggle: () => setExpanded((current) => !current) };
}

export function EditorSizeButton({ size, disabled }) {
  const title = t(size.expanded ? 'Szerkesztő visszaállítása alapméretre' : 'Szerkesztő teljes képernyőn');
  const Icon = size.expanded ? Minimize2 : Maximize2;
  return <button type="button" className="icon-button" aria-label={title} title={title} disabled={disabled}
    onClick={size.toggle}><Icon size={17} /></button>;
}

export function EditorLink({ name, onClick, className = '' }) {
  const title = t('{0} szerkesztőjének megnyitása', name);
  return <button type="button" className={`icon-button editor-link ${className}`} aria-label={title} title={title}
    aria-haspopup="dialog" onClick={onClick}><Undo2 size={16} /></button>;
}

export function EditorHeading({ id, children, beforeOpen }) {
  const navigation = useContext(EditorNavigationContext);
  return <div className="editor-heading">
    <h2 id={id}>{children}</h2>
    {navigation?.destinations.length > 0 && <span className="editor-return-links">
      {navigation.destinations.map(({ id, name }) => <EditorLink key={id} name={name} onClick={async () => {
        if (await beforeOpen?.() !== false) navigation.open(id);
      }} />)}
    </span>}
  </div>;
}
