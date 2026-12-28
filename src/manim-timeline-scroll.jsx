import { useRef } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { formatNumber, t } from './i18n';

export const minTimelineView = 1;

/** The visible part of a timeline that is `total` long, kept inside it. */
export function timelineView(from, length, total) {
  const span = Math.min(total, Math.max(minTimelineView, length));
  return { from: Math.min(total - span, Math.max(0, from)), length: span };
}

/**
 * The bar under a timeline, as in video editors: dragging its thumb scrolls, dragging either end
 * of the thumb zooms. `onFit` shows everything again.
 */
export default function ManimTimelineScroll({ from, length, total, onChange, onFit }) {
  const track = useRef(null);
  const drag = useRef(null);
  const short = (value) => formatNumber(value, { maximumFractionDigits: 1 });
  const change = (nextFrom, nextLength) => {
    const view = timelineView(nextFrom, nextLength, total);
    onChange(view.from, view.length);
  };
  const zoom = (factor) => change(from + length * (1 - factor) / 2, length * factor);
  const seconds = (pixels) => pixels / track.current.clientWidth * total;

  function hold(event, part) {
    if (event.button !== 0) return;
    event.stopPropagation();
    drag.current = { part, x: event.clientX, from, length, total };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event) {
    const held = drag.current;
    if (!held) return;
    const delta = seconds(event.clientX - held.x);
    const end = held.from + held.length;
    if (held.part === 'pan') change(held.from + delta, held.length);
    else if (held.part === 'left') {
      const start = Math.min(end - minTimelineView, Math.max(0, held.from + delta));
      change(start, end - start);
    } else change(held.from, Math.max(minTimelineView, Math.min(held.total, end + delta) - held.from));
  }

  const release = () => { drag.current = null; };
  const handlers = { onPointerMove: move, onPointerUp: release, onPointerCancel: release };

  return <div className="manim-scroll">
    <button type="button" className="icon-button" aria-label={t('Idősáv kicsinyítése')} title={t('Idősáv kicsinyítése')}
      onClick={() => zoom(1.4)}><ZoomOut size={14} /></button>
    <div className="manim-scroll-track" ref={track} onPointerDown={(event) => {
      // A click beside the thumb moves the view there.
      const box = event.currentTarget.getBoundingClientRect();
      change((event.clientX - box.left) / box.width * total - length / 2, length);
    }}>
      <div className="manim-scroll-thumb" role="scrollbar" tabIndex={0} aria-orientation="horizontal"
        aria-label={t('Idősáv görgetése')} aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(from)}
        aria-valuetext={t('{0}–{1} mp látszik', short(from), short(from + length))}
        style={{ left: `${from / total * 100}%`, width: `${length / total * 100}%` }}
        onPointerDown={(event) => hold(event, 'pan')} {...handlers} onDoubleClick={onFit}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') change(from - length / 10, length);
          else if (event.key === 'ArrowRight') change(from + length / 10, length);
          else if (event.key === '+') zoom(1 / 1.4);
          else if (event.key === '-') zoom(1.4);
          else if (event.key === 'Home') onFit();
          else return;
          event.preventDefault();
        }}>
        {['left', 'right'].map((side) => <i key={side} data-side={side} aria-hidden="true" title={t('Húzd a nagyításhoz')}
          onPointerDown={(event) => hold(event, side)} {...handlers} />)}
      </div>
    </div>
    <button type="button" className="icon-button" aria-label={t('Idősáv nagyítása')} title={t('Idősáv nagyítása')}
      onClick={() => zoom(1 / 1.4)}><ZoomIn size={14} /></button>
    <button type="button" className="button" onClick={onFit}>{t('Teljes')}</button>
  </div>;
}
