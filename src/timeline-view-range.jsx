import { useRef } from 'react';
import { t, formatNumber } from './i18n';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function TimelineViewRange({ controls, extent, start, visible, minimum, onView }) {
  const rail = useRef(null);
  const thumb = useRef(null);
  const drag = useRef(null);
  const end = start + visible;
  const remaining = Math.max(0, extent - visible);
  const keyboardStep = Math.max(1 / 30, visible / 12);
  const label = (seconds) => t('{0} mp', formatNumber(seconds, { maximumFractionDigits: 2 }));

  function moveRange(value, width = visible) {
    const from = clamp(value, 0, extent - width);
    onView(from, from + width);
  }

  function resize(edge, value, left = start, right = end) {
    if (edge === 'start') onView(clamp(value, 0, right - minimum), right);
    else onView(left, clamp(value, left + minimum, extent));
  }

  function dragEvents(mode) {
    return {
      onPointerDown(event) {
        if (event.button !== 0 || !event.isPrimary) return;
        event.stopPropagation();
        const width = rail.current.clientWidth;
        const travel = Math.max(1, width - thumb.current.offsetWidth);
        drag.current = { x: event.clientX, start, end, size: visible,
          factor: mode === 'move' ? remaining / travel : extent / Math.max(1, width) };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        if (!event.currentTarget.hasPointerCapture(event.pointerId) || !drag.current) return;
        event.stopPropagation();
        const action = drag.current;
        const delta = (event.clientX - action.x) * action.factor;
        if (mode === 'move') moveRange(action.start + delta, action.size);
        else resize(mode, action[mode] + delta, action.start, action.end);
      },
      onLostPointerCapture(event) {
        event.stopPropagation();
        drag.current = null;
      },
    };
  }

  function handle(edge) {
    const left = edge === 'start';
    const value = left ? start : end;
    const min = left ? 0 : start + minimum;
    const max = left ? end - minimum : extent;
    const name = t(left ? 'Látható időtartomány eleje' : 'Látható időtartomány vége');
    return <div role="slider" tabIndex={0} className="layer-view-grip" data-edge={edge}
      title={name} aria-label={name} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={label(value)}
      {...dragEvents(edge)} onKeyDown={(event) => {
        const next = { ArrowLeft: value - keyboardStep, ArrowRight: value + keyboardStep, Home: min, End: max }[event.key];
        if (next === undefined) return;
        event.stopPropagation();
        event.preventDefault();
        resize(edge, next);
      }} />;
  }

  return <div ref={rail} className="layer-view-rail" onPointerDown={(event) => {
    if (event.target !== event.currentTarget || event.button !== 0) return;
    const { left, width } = rail.current.getBoundingClientRect();
    moveRange((event.clientX - left) / width * extent - visible / 2);
  }}>
    <div ref={thumb} className="layer-view-thumb"
      style={{ '--view-size': `${visible / extent * 100}%`, '--view-pan': remaining ? start / remaining : 0 }}>
      {handle('start')}
      <div role="scrollbar" tabIndex={0} aria-controls={controls} className="layer-view-scroll" aria-orientation="horizontal"
        aria-label={t('Látható időtartomány görgetése')} aria-valuemin={0} aria-valuemax={remaining} aria-valuenow={start}
        aria-valuetext={`${label(start)} – ${label(end)}`} {...dragEvents('move')} onKeyDown={(event) => {
          const next = { ArrowLeft: start - keyboardStep, ArrowRight: start + keyboardStep,
            PageUp: start - visible, PageDown: start + visible, Home: 0, End: remaining }[event.key];
          if (next === undefined) return;
          event.stopPropagation();
          event.preventDefault();
          moveRange(next);
        }} />
      {handle('end')}
    </div>
  </div>;
}
