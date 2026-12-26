import { useEffect, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';
import { EditorLink } from './editor-navigation';
import { formatNumber, t } from './i18n';
import { loadLayerFileInfo, mediaFileFormat } from './layer-media';

const dragType = 'application/x-videonodes-track';
const codecLabel = (codec) => codec && ({ avc: 'H.264', hevc: 'H.265', av1: 'AV1', ac3: 'AC-3', eac3: 'E-AC-3' }[codec] ?? codec.toUpperCase());
const number = (value) => formatNumber(value, { maximumFractionDigits: 2 });

function MediaDetails({ clip }) {
  const file = clip.file ?? (clip.kind === 'audio' || clip.kind === 'audioVisual' ? clip.data.file : null)
    ?? (clip.kind === 'background' && clip.background?.mode === 'image' ? clip.background.image : null);
  const kind = clip.kind === 'background' ? 'image' : clip.kind === 'audioVisual' ? 'audio' : clip.kind;
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    if (!file || file.info) return;
    let active = true;
    void loadLayerFileInfo(file, kind).then((info) => { if (active) setLoaded({ file, info }); });
    return () => { active = false; };
  }, [file, kind]);

  if (!file) return null;
  const info = file.info ?? (loaded?.file === file ? loaded.info : null);
  const { width, height, videoCodec, audioCodec, fps, channels, sampleRate, bytes } = info ?? {};
  const channelLabel = channels === 1 ? t('Monó') : channels === 2 ? t('Sztereó') : channels && t('{0} csatorna', channels);
  const duration = clip.file?.duration || (kind === 'audio' ? clip.data.duration : 0);
  const rows = [
    ['Formátum', info?.format ?? mediaFileFormat(file.name, file.src?.match(/^data:([^;,]+)/)?.[1])],
    ['Felbontás', width && height ? `${width} × ${height}` : null],
    ['Videókódolás', codecLabel(videoCodec)],
    ['Képkocka/mp', Number.isFinite(fps) && fps > 0 ? number(fps) : null],
    ['Hangkódolás', codecLabel(audioCodec)],
    ['Csatornák', channelLabel ?? (kind === 'video' && file.hasAudio === false ? t('Hang nélkül') : null)],
    ['Mintavétel', sampleRate && `${number(sampleRate / 1000)} kHz`],
    ['Időtartam', duration > 0 ? t('{0} mp', number(duration)) : null],
    ['Fájlméret', bytes && (bytes >= 1e6 ? `${number(bytes / 1e6)} MB` : `${number(bytes / 1000)} kB`)],
  ].filter(([, value]) => value);
  if (!rows.length) return null;
  return <dl className="layer-bin-details">
    {rows.map(([name, value]) => <div key={name}><dt>{t(name)}</dt><dd>{value}</dd></div>)}
  </dl>;
}

export function LayerMediaBin({ items, selected, onSelect, onReorder, onEditSource }) {
  const dragging = useRef(null);
  const [drop, setDrop] = useState(null);
  const [dragged, setDragged] = useState(null);
  const reorderLabel = t('Húzd a rétegsorrendhez, vagy használd az Alt + fel/le nyilakat.');

  function finish() {
    dragging.current = null;
    setDragged(null);
    setDrop(null);
  }

  function dropAt(event, index) {
    const box = event.currentTarget.getBoundingClientRect();
    return { index, after: event.clientY > box.top + box.height / 2 };
  }

  return <div className="video-media-library layer-bin-list" role="list">
    {items.map(({ id, clip, name, kind, Icon }, index) => <div className="layer-bin-card" key={id} role="listitem"
      data-kind={clip.kind} data-masked={Boolean(clip.mask)} data-dragged={dragged === id}
      data-drop={drop?.index === index && dragged !== id ? (drop.after ? 'after' : 'before') : undefined}
      draggable onDragStart={(event) => {
        if (event.target.closest('.layer-bin-source')) { event.preventDefault(); return; }
        event.dataTransfer.setData(dragType, id);
        event.dataTransfer.effectAllowed = 'move';
        dragging.current = id;
        setDragged(id);
      }} onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(dragType) || !dragging.current) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'move';
        const next = dropAt(event, index);
        if (next.index !== drop?.index || next.after !== drop?.after) setDrop(next);
      }} onDrop={(event) => {
        if (!event.dataTransfer.types.includes(dragType) || !dragging.current) return;
        event.preventDefault();
        event.stopPropagation();
        const from = items.findIndex((item) => item.id === dragging.current);
        const { after } = dropAt(event, index);
        const insert = index + Number(after);
        if (from >= 0) onReorder(from, insert - Number(from < insert));
        finish();
      }} onDragEnd={finish}>
      <button type="button" className="layer-bin-item" aria-pressed={selected === id} title={reorderLabel}
        onClick={() => onSelect(clip)} onKeyDown={(event) => {
          if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
          event.preventDefault();
          const to = index + (event.key === 'ArrowUp' ? -1 : 1);
          if (to >= 0 && to < items.length) onReorder(index, to);
        }}>
        <span className="video-source-icon"><Icon size={16} /></span>
        <span className="video-source-name"><strong title={name}>{name}</strong><span>{kind}</span></span>
        <GripVertical className="layer-bin-grip" size={14} aria-hidden="true" />
      </button>
      <MediaDetails clip={clip} />
      {clip.sourceId && <div className="layer-bin-source">
        <EditorLink name={name} onClick={() => onEditSource(clip.sourceId)} />
      </div>}
    </div>)}
  </div>;
}
