import { useLayoutEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { loadCaptionFonts } from './caption-fonts';
import { t } from './i18n';
import { defaultLayerTransform, readLayerTransform } from './layer-transform';
import { layerBounds } from './scene';

const corners = ['nw', 'ne', 'sw', 'se'];
const arrowOffsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function LayerTransformControls({ stage, clip, width, height, edit, onPreview, onCommit }) {
  const frame = useRef(null);
  const drag = useRef(null);
  const [size, setSize] = useState(null);
  const [textBounds, setTextBounds] = useState(null);
  const text = clip.kind === 'text' ? clip.data : null;
  const duration = clip.duration;
  const transform = edit?.id === clip.id ? edit.transform : clip.transform ?? defaultLayerTransform;

  useLayoutEffect(() => {
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width: availableWidth, height: availableHeight } = entry.contentRect;
      const scale = Math.min(availableWidth / width, availableHeight / height);
      setSize({ width: width * scale, height: height * scale });
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stage, width, height]);

  useLayoutEffect(() => {
    if (!text) return;
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const measure = () => setTextBounds(layerBounds(canvas, { kind: 'text', data: text, duration }));
    let active = true;
    measure();
    void loadCaptionFonts([text]).then(() => { if (active) measure(); }).catch(() => {});
    return () => { active = false; };
  }, [text, duration, width, height]);

  if (!size || text && !textBounds) return null;
  const [left, top, w, h] = text ? textBounds : [0, 0, width, height];
  const centerX = ((left + w / 2) / width + transform.x) * size.width;
  const centerY = ((top + h / 2) / height + transform.y) * size.height;

  function gestures(mode) {
    return {
      onPointerDown(event) {
        if (event.button !== 0 || drag.current) return;
        const rect = frame.current.getBoundingClientRect();
        const x = event.clientX - rect.left - centerX;
        const y = event.clientY - rect.top - centerY;
        drag.current = { id: event.pointerId, x, y, pivotX: rect.left + centerX, pivotY: rect.top + centerY,
          width: rect.width, height: rect.height, origin: transform, next: null };
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const action = drag.current;
        if (action?.id !== event.pointerId) return;
        const x = event.clientX - action.pivotX;
        const y = event.clientY - action.pivotY;
        const dx = x - action.x;
        const dy = y - action.y;
        if (!action.next && Math.hypot(dx, dy) < 2) return;
        const next = { ...action.origin };
        if (mode === 'move') {
          next.x += dx / action.width;
          next.y += dy / action.height;
        } else if (mode === 'scale') {
          next.scale *= (x * action.x + y * action.y) / (action.x ** 2 + action.y ** 2);
        } else {
          next.rotation += (Math.atan2(y, x) - Math.atan2(action.y, action.x)) * 180 / Math.PI;
          if (event.shiftKey) next.rotation = Math.round(next.rotation / 15) * 15;
        }
        action.next = readLayerTransform(next);
        onPreview({ id: clip.id, transform: action.next, pointerId: action.id });
      },
      onPointerUp(event) {
        const action = drag.current;
        if (action?.id !== event.pointerId) return;
        drag.current = null;
        if (action.next) onCommit(clip.id, action.next);
      },
      onLostPointerCapture(event) {
        if (drag.current?.id !== event.pointerId) return;
        drag.current = null;
        onPreview(null);
      },
      onKeyDown(event) {
        if (!Object.hasOwn(arrowOffsets, event.key)) return;
        event.preventDefault();
        const [dx, dy] = arrowOffsets[event.key];
        const amount = event.shiftKey ? 5 : 1;
        const next = { ...transform };
        if (mode === 'move') {
          next.x += dx * .01 * amount;
          next.y += dy * .01 * amount;
        } else if (mode === 'scale') next.scale += (dx - dy) * .05 * amount;
        else next.rotation += (dx - dy) * amount * 3;
        onCommit(clip.id, readLayerTransform(next));
      },
    };
  }

  return <div ref={frame} className="layer-transform-frame" style={size}>
    <div className="layer-transform-box" style={{ left: centerX, top: centerY,
      width: Math.max(26, w / width * size.width * transform.scale),
      height: Math.max(26, h / height * size.height * transform.scale),
      transform: `translate(-50%, -50%) rotate(${transform.rotation}deg)` }}>
      <button type="button" className="layer-transform-move" aria-label={t('Klip mozgatása')} title={t('Klip mozgatása')} {...gestures('move')} />
      {corners.map((corner) => <button key={corner} type="button" className="layer-transform-scale" data-corner={corner}
        tabIndex={corner === 'se' ? 0 : -1} aria-label={t('Klip méretezése')} title={t('Klip méretezése')} {...gestures('scale')} />)}
      <button type="button" className="layer-transform-rotate" aria-label={t('Klip forgatása')} title={t('Klip forgatása')} {...gestures('rotate')}>
        <RotateCw size={12} />
      </button>
    </div>
  </div>;
}
