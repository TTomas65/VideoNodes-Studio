import { t } from './i18n';
import { useLayoutEffect, useRef, useState } from 'react';
import { Check, Menu, Ungroup, X } from 'lucide-react';
import { ViewportPortal } from '@xyflow/react';
import { cardGroupBounds } from './graph-layout';
import { groupColors, maxGroupNameLength, maxGroupOpacity, minGroupOpacity } from './card-groups';
import { RangeInput } from './range-input';

function GroupFrame({ group, cards, flow, onMove, onMoveEnd, onOpen, selecting }) {
  const drag = useRef(null);
  if (!cards.length) return null;
  const { x, y, width, height } = cardGroupBounds(cards);

  const point = (event) => flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });

  function startDrag(event) {
    if (selecting || event.shiftKey || !event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { start: point(event), positions: new Map(cards.map(({ id, position }) => [id, position])), moved: false };
  }

  function move(event) {
    if (!drag.current) return;
    const { start, positions, moved } = drag.current;
    const { x, y } = point(event);
    const dx = Math.round(x - start.x);
    const dy = Math.round(y - start.y);
    if (!moved && !dx && !dy) return;
    drag.current.moved = true;
    onMove(positions, dx, dy);
  }

  return <div className="card-group-frame" style={{ left: x, top: y, width, height,
    '--group-color': groupColors[group.color][1], '--group-opacity': `${group.opacity}%` }}>
    <div className="card-group-heading nodrag nopan" onPointerDown={startDrag} onPointerMove={move} onLostPointerCapture={() => {
      if (drag.current?.moved) onMoveEnd();
      drag.current = null;
    }}>
      <span className="brand-name card-group-name" title={group.name}>{group.name}</span>
      <button type="button" className="icon-button card-group-menu-button nokey" title={t("Csoport beállításai")}
        aria-label={t("{0} beállításai", group.name)} aria-haspopup="dialog"
        onClick={(event) => { event.stopPropagation(); onOpen(group.id, event.currentTarget); }}><Menu size={17} /></button>
    </div>
  </div>;
}

export function CardGroupOverlay({ groups, nodes, flow, onMove, onMoveEnd, onOpen, selecting }) {
  if (!groups.length) return null;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return <ViewportPortal>{groups.map((group) => <GroupFrame key={group.id} group={group}
    cards={group.members.map((id) => byId.get(id)).filter(Boolean)} flow={flow} onMove={onMove} onMoveEnd={onMoveEnd}
    onOpen={onOpen} selecting={selecting} />)}</ViewportPortal>;
}

export function CardGroupDialog({ group, anchor, onClose, onApply, onDissolve }) {
  const dialog = useRef(null);
  const [name, setName] = useState(group.name);
  const [color, setColor] = useState(group.color);
  const [opacity, setOpacity] = useState(group.opacity);

  useLayoutEffect(() => {
    const element = dialog.current;
    function place() {
      const trigger = anchor.getBoundingClientRect();
      const gap = 10;
      const left = Math.min(window.innerWidth - element.offsetWidth - gap, trigger.right - element.offsetWidth);
      const top = trigger.bottom + element.offsetHeight + gap * 2 <= window.innerHeight
        ? trigger.bottom + gap
        : Math.min(trigger.top - element.offsetHeight - gap, window.innerHeight - element.offsetHeight - gap);
      element.style.left = `${Math.max(gap, left)}px`;
      element.style.top = `${Math.max(gap, top)}px`;
    }
    element.showModal();
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor]);

  return <dialog ref={dialog} className="card-group-dialog" aria-labelledby="card-group-title" onClose={onClose}
    onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <form onSubmit={(event) => { event.preventDefault(); onApply(group.id, { name: name.trim(), color, opacity }); dialog.current.close(); }}>
      <header><h2 id="card-group-title">{t("Csoport beállításai")}</h2><button type="button" className="icon-button" title={t("Bezárás")}
        aria-label={t("Bezárás")} onClick={() => dialog.current.close()}><X size={16} /></button></header>
      <label className="card-group-field">{t("Csoport neve")}<input value={name} maxLength={maxGroupNameLength} onChange={(event) => setName(event.target.value)} required autoFocus /></label>
      <fieldset><legend>{t("Háttérszín")}</legend><div className="card-group-swatches">
        {Object.entries(groupColors).map(([key, [label, hex]]) => <button key={key} type="button" title={t(label)} aria-label={t(label)}
          aria-pressed={color === key} style={{ '--swatch': hex }} onClick={() => setColor(key)}>{color === key && <Check size={15} />}</button>)}
      </div></fieldset>
      <label className="card-group-field"><span>{t("Háttér fedettsége")} <output>{opacity}%</output></span>
        <RangeInput min={minGroupOpacity} max={maxGroupOpacity} value={opacity} onChange={(event) => setOpacity(Number(event.target.value))} />
      </label>
      <footer><button type="button" className="button card-group-dissolve" onClick={() => { dialog.current.close(); onDissolve(group.id); }}><Ungroup size={15} /> {t("Csoport feloldása")}</button>
        <button type="submit" className="button" disabled={!name.trim()}><Check size={15} /> {t("Alkalmaz")}</button></footer>
    </form>
  </dialog>;
}
