import { useEffect, useRef, useState } from 'react';
import { t } from './i18n';
import { createLayerMedia } from './layer-media';
import { scaledMaskPath } from './video-mask';

function sourcePoint(canvas, event) {
  const box = canvas.getBoundingClientRect();
  const scale = Math.min(box.width / canvas.width, box.height / canvas.height);
  const width = canvas.width * scale;
  const height = canvas.height * scale;
  return {
    x: (event.clientX - box.left - (box.width - width) / 2) / width,
    y: (event.clientY - box.top - (box.height - height) / 2) / height,
  };
}

const inside = ({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1;
const clamp = (value) => Math.max(0, Math.min(1, value));

export function MaskSourcePreview({ clip, time, outline, points, mode, operation, radius, busy, onPoint, onStroke, feather }) {
  const canvas = useRef(null);
  const media = useRef(null);
  const frame = useRef(null);
  const drawing = useRef(null);
  const [revision, updateFrame] = useState(0);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState(null);
  const [frameTime, setFrameTime] = useState(null);
  const ready = frameTime === time && !error;
  const sourceLabel = t(clip.kind === 'image' ? 'Maszkolás · forráskép' : 'Maszkolás · forrásvideó');

  useEffect(() => {
    const reader = createLayerMedia();
    const state = { reader, active: true, reading: false, next: null };
    media.current = state;
    return () => { state.active = false; state.next = null; reader.close(); };
  }, []);

  useEffect(() => {
    const state = media.current;
    state.next = { clip, time };
    if (state.reading) return;
    state.reading = true;
    async function readLatest() {
      try {
        while (state.active && state.next) {
          const current = state.next;
          state.next = null;
          try {
            const value = await state.reader.frame(current.clip, current.time, 0);
            if (!state.active || state.next) continue;
            frame.current = value;
            setError(null);
            setFrameTime(value ? current.time : null);
            updateFrame((version) => version + 1);
          } catch (issue) {
            if (state.active && !state.next) setError(issue.uiMessage ?? 'A kijelölési képkocka nem olvasható.');
          }
        }
      } finally {
        state.reading = false;
      }
    }
    void readLatest();
  }, [clip, time]);

  useEffect(() => {
    const image = frame.current;
    if (!image) return;
    const node = canvas.current;
    const width = image.videoWidth ?? image.width;
    const height = image.videoHeight ?? image.height;
    const scale = Math.min(1, 960 / Math.max(width, height));
    node.width = Math.max(1, Math.round(width * scale));
    node.height = Math.max(1, Math.round(height * scale));
    const context = node.getContext('2d');
    const w = node.width;
    const h = node.height;
    context.drawImage(image, 0, 0, w, h);
    if (outline) {
      context.save();
      context.fillStyle = '#1fddf16e';
      if (feather) context.filter = `blur(${Math.min(w, h) * feather / 10000}px)`;
      const path = scaledMaskPath(outline, 0, 0, w, h);
      context.fill(path, 'evenodd');
      context.filter = 'none';
      context.lineWidth = 1.2;
      context.strokeStyle = '#a1f4ffcb';
      context.stroke(path);
      context.restore();
    }
    if (draft) {
      context.beginPath();
      const [first, ...rest] = draft.points;
      context.moveTo(first.x * w, first.y * h);
      if (!rest.length) context.lineTo(first.x * w + .1, first.y * h);
      else for (const point of rest) context.lineTo(point.x * w, point.y * h);
      context.strokeStyle = draft.label ? '#35e4f586' : '#ff80958c';
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.lineWidth = draft.radius * h * 2;
      context.stroke();
    }
    for (const point of points) {
      const x = point.x * w;
      const y = point.y * h;
      const radius = Math.max(5, Math.min(9, h / 60));
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fillStyle = point.label ? '#55f0ff' : '#ff8b9b';
      context.strokeStyle = '#101826';
      context.lineWidth = 1.3;
      context.fill();
      context.stroke();
      context.beginPath();
      context.moveTo(x - radius * .52, y);
      context.lineTo(x + radius * .52, y);
      if (point.label) {
        context.moveTo(x, y - radius * .52);
        context.lineTo(x, y + radius * .52);
      }
      context.stroke();
    }
  }, [revision, outline, points, draft, feather]);

  return <div className="mask-source-preview">
    <canvas ref={canvas} aria-label={sourceLabel} data-ready={ready}
      onPointerDown={(event) => {
        if (event.button !== 0 || busy || !ready) return;
        const point = sourcePoint(event.currentTarget, event);
        if (!inside(point)) return;
        if (mode === 'point') {
          onPoint({ ...point, label: operation });
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        drawing.current = { label: operation, radius, points: [point] };
        setDraft(drawing.current);
      }} onPointerMove={(event) => {
        if (!drawing.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const { x, y } = sourcePoint(event.currentTarget, event);
        drawing.current = { ...drawing.current, points: [...drawing.current.points, { x: clamp(x), y: clamp(y) }] };
        setDraft(drawing.current);
      }} onPointerUp={() => {
        const completed = drawing.current;
        drawing.current = null;
        setDraft(null);
        if (completed) onStroke(completed);
      }} onLostPointerCapture={() => { drawing.current = null; setDraft(null); }} />
    <span className="mask-preview-tag">{sourceLabel}</span>
    {error && <span className="preview-status" role="status">{t(error)}</span>}
  </div>;
}
