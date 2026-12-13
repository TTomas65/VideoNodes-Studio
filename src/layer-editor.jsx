import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Box, Film, FolderOpen, Image, Images, Layers3, Minus, Music2, Pause, Play, Plus, Repeat2, RotateCcw, ScanLine, Scissors, Shuffle, SkipBack, SkipForward, Trash2, Type, X } from 'lucide-react';
import { movingBackground } from './background';
import { captionPosterTime, captionTiming } from './caption-motion';
import { Seconds } from './fields';
import { countLabel, formatNumber, locale, t, useLanguage } from './i18n';
import { canSplitLayer, clipFrame, compositionFps, isVisualLayer, layerTrackId as trackId, makeLayerComposition, makeMaskedLayer, splitLayer } from './layer-composition';
import { inspectLayerFile } from './layer-media';
import { LayerMediaBin } from './layer-media-bin';
import { defaultLayerTransform, isDefaultLayerTransform } from './layer-transform';
import { LayerTransformControls } from './layer-transform-controls';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { tickLabel } from './timeline-ruler';
import { usePlayback, usePlaybackFocus } from './playback';
import { Preview } from './preview';
import { defaults, editorSignalEdges, label } from './project';
import { makeTimeline } from './timeline';
import { useTimelineAudio } from './timeline-audio';
import { transitionEffects } from './transitions';
import { text3DPosterTime } from './text3d-motion.js';
import { maskCanStart, VideoToolbox } from './video-mask-tool';
import './video-editor.css';
import './layer-editor.css';

const icons = { background: Image, image: Image, video: Film, audio: Music2, text: Type, text3d: Box, transition: Shuffle, mediaMotion: Images };
const kinds = { background: 'Háttér', image: 'Kép', video: 'Videó', audio: 'Hang', text: 'Szöveg', text3d: '3D szöveg', transition: 'Átmenet', mediaMotion: 'Kompozíció' };
const zooms = [36, 64, 100, 160, 240, 360];
const fps = compositionFps;
const monitorSize = { width: 960, height: 540 };
const snap = (value) => Math.round(value * fps) / fps;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const seconds = (value) => t('{0} mp', formatNumber(value, { maximumFractionDigits: 2 }));
const clipName = (clip) => clip.mask ? t('{0} · kivágás', clip.file.name)
  : clip.kind === 'transition' ? t(transitionEffects[clip.data.effect])
  : clip.file?.name ?? (clip.kind === 'audio' ? clip.data.file.name : null)
  ?? (clip.kind === 'background' && clip.background?.mode === 'image' ? clip.background.image?.name : null)
  ?? t(label[clip.kind]);
const clipKind = (clip) => clip.mask ? t('Kivágás') : t(kinds[clip.kind]);
const clock = (time) => {
  const frames = Math.floor(time * fps + 1e-6);
  return [Math.floor(frames / (fps * 60)), Math.floor(frames / fps) % 60, frames % fps].map((part) => String(part).padStart(2, '0')).join(':');
};

function IconButton({ icon: Icon, label: name, ...props }) {
  return <button type="button" className="icon-button" title={name} aria-label={name} {...props}><Icon size={16} /></button>;
}

function moveTrack(layout, ids, from, to) {
  if (from === to) return layout;
  const active = ids[from];
  const destination = ids[to];
  const rest = layout.filter((clip) => trackId(clip) !== active);
  const at = from < to ? rest.findLastIndex((clip) => trackId(clip) === destination) + 1
    : rest.findIndex((clip) => trackId(clip) === destination);
  return rest.toSpliced(at, 0, ...layout.filter((clip) => trackId(clip) === active));
}

function editClip(layout, clip, change) {
  return layout.map((edit) => edit.id === clip.id ? { ...edit, ...change } : edit);
}

function moveStart(track, clip, requested) {
  const start = clamp(snap(requested), 0, 86400);
  const neighbors = track.filter((item) => item.id !== clip.id).sort((a, b) => a.start - b.start);
  let best = Infinity;
  let left = 0;
  for (const neighbor of [...neighbors, { start: Infinity, end: Infinity }]) {
    const right = neighbor.start - clip.duration;
    if (right + 1e-7 >= left) {
      const option = clamp(start, left, Math.max(left, right));
      if (Math.abs(option - start) < Math.abs(best - start)) best = option;
    }
    left = neighbor.end;
  }
  return best;
}

function LayerMonitor({ timeline, time, playing, ambient, layerEdit }) {
  const animation = usePlayback(86400, true, ambient);
  useEffect(() => { animation.setPlaying(ambient); }, [ambient]);
  return <Preview timeline={timeline} settings={defaults.render} time={time} playing={playing}
    idleTime={ambient ? animation.time : undefined} size={monitorSize.width} layerEdit={layerEdit} transparent label={t('Videó előnézete')} />;
}

function LayerTimeline({ layout, layers, time, duration, zoom, selected, onSelect, onFocusClip, onSeek, onDraft, onCommit, onCancel }) {
  const scroll = useRef(null);
  const tracksRoot = useRef(null);
  const ruler = useRef(null);
  const gesture = useRef(null);
  const [width, setWidth] = useState(0);
  const [moving, setMoving] = useState(null);
  const [destinationRow, setDestinationRow] = useState(-1);
  const tracks = Map.groupBy(layers, trackId);
  const ids = [...tracks.keys()];
  const px = zooms[zoom];
  const labelWidth = 152;
  const length = Math.max(10, Math.ceil(duration + 3), Math.ceil((width - labelWidth) / px));
  const tickStep = Math.max(.25, 2 ** Math.ceil(Math.log2(Math.max(75 / px, length / 180))));
  const ticks = Array.from({ length: Math.floor(length / tickStep) + 1 }, (_, index) => index * tickStep);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(scroll.current);
    return () => observer.disconnect();
  }, []);

  function seekAt(event) {
    onSeek(snap((event.clientX - ruler.current.getBoundingClientRect().left) / px));
  }

  function drag(clip, resize = false) {
    return {
      onPointerDown(event) {
        if (event.button !== 0) return;
        const row = ids.indexOf(trackId(clip));
        gesture.current = { x: event.clientX, y: event.clientY, scroll: scroll.current.scrollLeft,
          layout, track: tracks.get(trackId(clip)), ids, row, clip, resize, next: null };
        event.currentTarget.setPointerCapture(event.pointerId);
        onSelect(clip.id);
      },
      onPointerMove(event) {
        const action = gesture.current;
        if (!action) return;
        const dx = event.clientX - action.x + scroll.current.scrollLeft - action.scroll;
        const dy = event.clientY - action.y;
        if (!action.next && Math.max(Math.abs(dx), Math.abs(dy)) < 4) return;
        setMoving(action.clip.id);
        const delta = dx / px;
        if (action.resize) {
          action.next = editClip(action.layout, action.clip, { duration: clamp(snap(action.clip.duration + delta), clipFrame, 86400) });
          onDraft(action.next);
        } else {
          const row = Array.from(tracksRoot.current.children).findIndex((item) => {
            const box = item.getBoundingClientRect();
            return event.clientY >= box.top && event.clientY < box.bottom;
          });
          const destination = row >= 0 ? row : clamp(action.row + Math.round(dy / 49), 0, action.ids.length - 1);
          setDestinationRow(destination === action.row ? -1 : destination);
          const shifted = editClip(action.layout, action.clip, {
            start: moveStart(action.track, action.clip, action.clip.start + delta),
          });
          action.next = moveTrack(shifted, action.ids, action.row, destination);
          onDraft(shifted);
        }
      },
      onPointerUp() {
        const action = gesture.current;
        gesture.current = null;
        setMoving(null);
        setDestinationRow(-1);
        if (action?.next) onCommit(action.next, action.layout);
        else if (action && !action.resize) onFocusClip(action.clip);
      },
      onLostPointerCapture() {
        if (!gesture.current) return;
        gesture.current = null;
        setMoving(null);
        setDestinationRow(-1);
        onCancel();
      },
    };
  }

  return <div ref={scroll} className="video-tracks-scroll layer-tracks-scroll">
    <div className="layer-tracks-inner" style={{ width: labelWidth + length * px, '--label-width': `${labelWidth}px` }}>
      <div className="video-ruler layer-ruler-row">
        <div className="layer-track-label video-ruler-label">{t('Időkód')}</div>
        <div ref={ruler} className="video-ruler-scale" role="slider" tabIndex={0} aria-label={t('Lejátszófej')}
          style={{ '--major-tick': `${tickStep * px}px`, '--minor-tick': `${tickStep * px / 5}px` }}
          aria-valuemin={0} aria-valuemax={duration} aria-valuenow={time} aria-valuetext={clock(time)}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            seekAt(event);
          }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) seekAt(event); }}
          onKeyDown={(event) => {
            const next = { ArrowLeft: time - clipFrame, ArrowRight: time + clipFrame, Home: 0, End: duration }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            onSeek(snap(next));
          }}>
          {ticks.map((tick) => <span key={tick} style={{ left: tick * px }}>{tickLabel(tick, tickStep)}</span>)}
          <div className="video-playhead layer-playhead-marker" aria-hidden="true" style={{ left: time * px }} />
        </div>
      </div>
      <div ref={tracksRoot}>
        {[...tracks].map(([id, track], index) => {
          const first = track[0];
          const Icon = first.mask ? ScanLine : icons[first.kind];
          return <div className="layer-track" key={id} data-kind={first.kind} data-masked={Boolean(first.mask)} data-destination={index === destinationRow}>
            <div className="layer-track-label" title={clipName(first)}>
              <span className="layer-track-number">{String(index + 1).padStart(2, '0')}</span><Icon size={15} />
              <span>{clipKind(first)}</span>
            </div>
            <div className="layer-track-lane" style={{ '--tick-spacing': `${tickStep * px}px` }}
              onPointerDown={(event) => { if (event.target === event.currentTarget && event.button === 0) seekAt(event); }}>
              {track.map((clip) => <div key={clip.id} className="layer-clip" data-selected={selected === clip.id}
                data-moving={moving === clip.id} style={{ left: clip.start * px, width: clip.duration * px }}>
                <button type="button" className="layer-clip-body" aria-pressed={selected === clip.id}
                  aria-label={t('{0} klip kiválasztása', clipName(clip))}
                  title={`${clipName(clip)} · ${seconds(clip.duration)}`} {...drag(clip)}
                  onClick={(event) => { if (event.detail === 0) onFocusClip(clip); }}>
                  <Icon size={14} /><span><strong>{clipName(clip)}</strong><small>{seconds(clip.duration)}</small></span>
                </button>
                {!canSplitLayer(clip.kind) && <button type="button" className="layer-clip-end" {...drag(clip, true)}
                  aria-label={t('{0} végének húzása', clipName(clip))} title={t('Hossz módosítása')} />}
              </div>)}
            </div>
          </div>;
        })}
      </div>
      {!ids.length && <div className="video-timeline-empty">{t('A klipek a bekötés vagy a fájlok hozzáadása után jelennek meg.')}</div>}
      <div className="video-playhead layer-playhead-line" aria-hidden="true" style={{ left: labelWidth + time * px }} />
    </div>
  </div>;
}

export default function LayerEditor({ id, composition, sources, edges, capabilities, reportSignals, onChange, onDisconnect, onEditSource, onClose }) {
  const dialog = useRef(null);
  const editorSize = useEditorSize();
  const fileInput = useRef(null);
  const title = useId();
  useLanguage();
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [layerEdit, setLayerEdit] = useState(null);
  const [loop, setLoop] = useState(false);
  const [zoom, setZoom] = useState(2);
  const [loading, setLoading] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [errors, setErrors] = useState([]);
  const [interacted, setInteracted] = useState(false);
  const [toolId, setToolId] = useState(null);
  const [maskStage, setMaskStage] = useState(null);
  const importQueue = useRef(null);
  const dragDepth = useRef(0);
  const plan = useMemo(() => draft ? makeLayerComposition({ clips: draft }, sources) : composition, [draft, sources, composition]);
  const latest = useRef(composition);
  latest.current = composition;
  const timeline = useMemo(() => makeTimeline([{ composition: plan }], defaults.render), [plan]);
  const { layers, layout, duration } = plan;
  const active = layers.find((clip) => clip.id === selected);
  const tracks = Map.groupBy(layers, trackId);
  const trackIds = [...tracks.keys()];
  const activeRow = active ? trackIds.indexOf(trackId(active)) : -1;
  const mediaBin = [...tracks].map(([id, clips]) => {
    const clip = clips.reduce((first, item) => item.start < first.start ? item : first);
    return { id, clip, name: clipName(clip), kind: clipKind(clip), Icon: clip.mask ? ScanLine : icons[clip.kind] };
  });
  const playback = usePlayback(duration, loop, false);
  const { time, playing } = playback;
  const audio = useTimelineAudio(timeline.audio, time, playing);
  const claimPlayback = usePlaybackFocus(() => { audio.pause(); playback.setPlaying(false); });
  const ambient = !interacted && layers.some((clip) => clip.start === 0 && (clip.kind === 'text' || clip.kind === 'text3d' || movingBackground(clip.background)));
  const canSplit = Boolean(active && splitLayer(active, snap(time), ''));
  const toolOpen = Boolean(active && toolId === active.id);
  const masking = toolOpen && active.kind === 'video' && !active.mask && maskCanStart(capabilities);
  const activeVisual = active && isVisualLayer(active) ? active : null;
  const missingTransitionPair = active?.kind === 'transition' && !plan.transitions.has(active.id);
  const frameTime = time >= duration ? Math.max(0, duration - clipFrame) : time;
  const showTransform = activeVisual && !masking && !playing && !draft && frameTime >= active.start && frameTime < active.end;

  useEffect(() => {
    dialog.current.showModal();
    return () => { importQueue.current = null; };
  }, []);

  useEffect(() => {
    if (!playing) return;
    reportSignals(id, new Set(editorSignalEdges(id, composition, edges)));
    return () => reportSignals(id, null);
  }, [id, playing, composition, edges, reportSignals]);

  function pause() {
    playback.setPlaying(false);
    audio.pause();
  }

  function seek(value) {
    setInteracted(true);
    pause();
    playback.seek(value);
  }

  function focusClip(clip) {
    setSelected(clip.id);
    if (clip.kind === 'audio') return;
    const showPoster = time === clip.start && (clip.kind === 'text' || clip.kind === 'text3d' || clip.kind === 'transition');
    if (time < clip.start || time >= clip.end || showPoster) {
      const local = clip.kind === 'text' ? captionPosterTime(clip.data, captionTiming(clip.data, clip.duration))
        : clip.kind === 'text3d' ? text3DPosterTime(clip.data) : clip.kind === 'transition' ? clip.duration / 2 : 0;
      seek(clip.start + clamp(local, 0, Math.max(0, clip.duration - clipFrame)));
    } else {
      setInteracted(true);
      pause();
    }
  }

  function toggle() {
    if (!duration || masking) return;
    setInteracted(true);
    if (playing) pause();
    else {
      claimPlayback();
      audio.sync(time >= duration ? 0 : time, true, true);
      playback.toggle();
    }
  }

  function commit(clips, before) {
    const previousIds = before && new Set(before.map(({ id }) => id));
    const added = previousIds ? latest.current.layout.filter(({ id }) => !previousIds.has(id)) : [];
    onChange([...added, ...clips]);
    setDraft(null);
  }

  function commitTransform(id, transform) {
    const clip = latest.current.layers.find((item) => item.id === id);
    if (clip && isVisualLayer(clip)) {
      commit(editClip(latest.current.layout, clip, { transform: isDefaultLayerTransform(transform) ? undefined : transform }));
    }
    setLayerEdit(null);
  }

  function cut() {
    const pieces = active && splitLayer(active, snap(time), crypto.randomUUID());
    if (!pieces) return;
    pause();
    commit(layout.flatMap((clip) => clip.id === active.id ? pieces : clip));
    setSelected(pieces[1].id);
  }

  function remove() {
    if (!active) return;
    pause();
    setInteracted(true);
    if (active.port) {
      const edge = edges.find(({ target, targetHandle, source }) => target === id && targetHandle === active.port && source === active.sourceId);
      if (edge) onDisconnect(edge.id);
    }
    commit(latest.current.layout.filter((clip) => active.port ? clip.port !== active.port : clip.id !== active.id));
    setSelected(null);
    setToolId(null);
    setLayerEdit(null);
  }

  function toggleTool() {
    pause();
    setInteracted(true);
    if (!toolOpen && !active.mask && (time < active.start || time >= active.end)) playback.seek(active.start);
    setToolId(toolOpen ? null : active.id);
  }

  function addMaskedLayer(original, settings) {
    const current = latest.current.layers.find((clip) => clip.id === original.id);
    if (!current || current.file.id !== original.file.id || current.offset !== original.offset || current.duration !== original.duration) return false;
    const inserted = makeMaskedLayer(current, { ...settings, id: crypto.randomUUID() });
    commit([inserted, ...latest.current.layout]);
    setSelected(inserted.id);
    setToolId(null);
    playback.seek(inserted.start);
    return true;
  }

  async function importFiles(files) {
    if (!files.length) return;
    setInteracted(true);
    pause();
    const queue = importQueue.current ?? { position: snap(time), files: [], busy: false, accepted: [], failed: [] };
    queue.files.push(...files);
    importQueue.current = queue;
    if (queue.busy) return;
    queue.busy = true;
    setErrors([]);
    setLoading(true);
    while (queue.files.length && importQueue.current === queue) {
      const file = queue.files.shift();
      try {
        const asset = await inspectLayerFile(file);
        queue.accepted.push({ id: crypto.randomUUID(), file: asset, start: queue.position, offset: 0, duration: null });
      } catch (issue) {
        queue.failed.push(issue.uiMessage ?? ['A médiafájl nem olvasható: {0}', file.name]);
      }
    }
    if (importQueue.current !== queue) return;
    importQueue.current = null;
    if (queue.accepted.length) {
      commit([...queue.accepted, ...latest.current.layout]);
      setSelected(queue.accepted[0].id);
    }
    setErrors(queue.failed);
    setLoading(false);
  }

  return createPortal(<dialog ref={dialog} className="video-editor-dialog layer-editor-dialog" aria-labelledby={title} data-editor-expanded={editorSize.expanded}
    onCancel={(event) => {
      if (!layerEdit) return;
      event.preventDefault();
      const target = document.activeElement;
      if (target?.hasPointerCapture?.(layerEdit.pointerId)) target.releasePointerCapture(layerEdit.pointerId);
      setLayerEdit(null);
    }}
    onClose={onClose} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
      event.stopPropagation();
      if (event.defaultPrevented || event.nativeEvent.isComposing || event.target.closest('input, textarea, select, [contenteditable]')) return;
      if (event.key === 'Delete' && active && !event.repeat && !draft && !layerEdit) {
        event.preventDefault();
        remove();
      }
      if (event.code === 'Space' && !event.target.closest('button, [role="slider"]')) { event.preventDefault(); toggle(); }
    }}>
    <header className="video-editor-header">
      <span className="video-editor-icon"><Layers3 size={19} /></span>
      <EditorHeading id={title}>{t(label.layerEditor).toLocaleUpperCase(locale())}</EditorHeading>
      <span className="video-editor-format">{fps} fps</span>
      <EditorSizeButton size={editorSize} />
      <IconButton icon={X} label={t('Videószerkesztő bezárása')} onClick={() => dialog.current.close()} />
    </header>
    <div className="video-editor-scroll">
      <div ref={audio.element} hidden />
      <div className="layer-upper">
        <section className="video-editor-media layer-media" aria-label={t('Médiatár')} onDragEnter={(event) => {
          event.preventDefault();
          if (!event.dataTransfer.types.includes('Files')) return;
          dragDepth.current += 1;
          setDropping(true);
        }} onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (!dragDepth.current) setDropping(false);
        }} onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) event.preventDefault();
        }} onDrop={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          dragDepth.current = 0;
          setDropping(false);
          void importFiles([...event.dataTransfer.files]);
        }}>
          <div className="video-editor-panel-bar"><h3>{t('Médiatár')}</h3><span>{mediaBin.length}</span></div>
          <div className="layer-bin">
            <div className="layer-drop" data-dropping={dropping}>
              <button type="button" className="button" onClick={() => fileInput.current.click()}><FolderOpen size={16} />{t('Média hozzáadása')}</button>
              <span>{t('Húzz ide kép-, videó- vagy hangfájlokat.')}</span>
              <input ref={fileInput} hidden type="file" multiple accept="image/*,video/*,audio/*,.mkv,.mov,.flac,.opus"
                onChange={(event) => {
                  void importFiles([...event.currentTarget.files]);
                  event.currentTarget.value = '';
                }} />
            </div>
            {loading && <p className="layer-import-status" role="status">{t('Média beolvasása…')}</p>}
            {errors.map((issue, index) => <p key={index} className="audio-editor-error" role="alert">{Array.isArray(issue) ? t(...issue) : t(issue)}</p>)}
            <LayerMediaBin items={mediaBin} selected={active && trackId(active)} onEditSource={onEditSource}
              onSelect={(clip) => { if (clip.kind === 'audio') seek(clip.start); focusClip(clip); }}
              onReorder={(from, to) => { if (from !== to) commit(moveTrack(layout, trackIds, from, to)); }} />
          </div>
        </section>
        <section className="video-editor-monitor" aria-label={t('Előnézet')}>
          <div className="video-editor-panel-bar"><h3>{t('Előnézet')}</h3>
            <span>{countLabel(layers.length, '{0} klip', '{0} klip (többes)')}</span>
            {activeVisual && !masking && <IconButton icon={RotateCcw} className="icon-button layer-transform-reset"
              label={t('Klip helyzetének visszaállítása')} disabled={!activeVisual.transform}
              onClick={() => commitTransform(activeVisual.id, defaultLayerTransform)} />}</div>
          <div className="video-editor-screen layer-editor-screen" ref={setMaskStage}>
            {masking ? null : duration > 0 ? <LayerMonitor timeline={timeline} time={time} playing={playing} ambient={ambient} layerEdit={layerEdit} /> :
              <div className="video-editor-empty"><Layers3 size={27} /><span>{t('Köss be egy kártyát vagy adj hozzá médiát.')}</span></div>}
            {showTransform && <LayerTransformControls key={active.id} stage={maskStage} clip={active} {...monitorSize}
              edit={layerEdit} onPreview={setLayerEdit} onCommit={commitTransform} />}
          </div>
          {audio.error && <p className="audio-editor-error" role="alert">{t(audio.error)}</p>}
          <div className="video-editor-transport">
            <div className="video-timecode"><strong>{clock(time)}</strong><span> / {clock(duration)}</span></div>
            <div className="video-transport-actions">
              <IconButton icon={SkipBack} label={t('Ugrás az elejére')} disabled={!duration} onClick={() => seek(0)} />
              <IconButton icon={playing ? Pause : Play} label={t(playing ? 'Szünet' : 'Lejátszás')} disabled={!duration || masking} onClick={toggle} />
              <IconButton icon={SkipForward} label={t('Ugrás a végére')} disabled={!duration} onClick={() => seek(duration)} />
            </div>
            <IconButton icon={Repeat2} label={t('Ismétlés')} aria-pressed={loop} onClick={() => setLoop(!loop)} />
          </div>
        </section>
        <VideoToolbox clip={active} open={toolOpen} onToggle={toggleTool} stage={masking ? maskStage : null} time={time}
          capabilities={capabilities} onAdd={addMaskedLayer}
          onFeather={(clip, feather) => commit(editClip(layout, clip, { mask: { ...clip.mask, feather } }))} />
      </div>
      <section className="video-editor-timeline" aria-label={t('Idővonal')}>
        <div className="video-editor-panel-bar video-timeline-bar layer-timeline-bar">
          <h3>{t('Idővonal')}</h3>
          {active && <div className="layer-tools">
            {canSplitLayer(active.kind) && <IconButton icon={Scissors} label={t('Vágás a lejátszófejnél')} disabled={!canSplit} onClick={cut} />}
            <IconButton icon={ArrowUp} label={t('Réteg feljebb')} disabled={activeRow < 1} onClick={() => commit(moveTrack(layout, trackIds, activeRow, activeRow - 1))} />
            <IconButton icon={ArrowDown} label={t('Réteg lejjebb')} disabled={activeRow === trackIds.length - 1} onClick={() => commit(moveTrack(layout, trackIds, activeRow, activeRow + 1))} />
            <IconButton icon={Trash2} label={t(active.port ? 'Kapcsolat törlése' : 'Klip eltávolítása')} onClick={remove} />
            <label>{t('Kezdet')}<Seconds label={t('Klip kezdete')} value={Number(active.start.toFixed(3))} min={0} max={86400}
              onChange={(start) => commit(editClip(layout, active, { start: moveStart(tracks.get(trackId(active)), active, start) }))} /></label>
            {!canSplitLayer(active.kind) && <label>{t('Hossz')}<Seconds label={t('Klip hossza')} value={Number(active.duration.toFixed(3))} min={clipFrame} max={86400}
              onChange={(value) => commit(editClip(layout, active, { duration: Math.max(clipFrame, snap(value)) }))} /></label>}
          </div>}
          <div className="video-zoom-controls">
            <IconButton icon={Minus} label={t('Idővonal kicsinyítése')} disabled={zoom === 0} onClick={() => setZoom(zoom - 1)} />
            <span className="video-zoom-value">{zooms[zoom]} px/{t('mp')}</span>
            <IconButton icon={Plus} label={t('Idővonal nagyítása')} disabled={zoom === zooms.length - 1} onClick={() => setZoom(zoom + 1)} />
          </div>
        </div>
        <LayerTimeline layout={layout} layers={layers} time={time} duration={duration} zoom={zoom} selected={selected}
          onSelect={setSelected} onFocusClip={focusClip} onSeek={seek} onDraft={(next) => {
            if (!draft) { setInteracted(true); pause(); }
            setDraft(next);
          }} onCommit={commit} onCancel={() => setDraft(null)} />
        {missingTransitionPair && <p className="layer-transition-note" role="status"><Shuffle size={14} />
          {t('Az átmenethez képi klip kell fölötte, és a kezdőpontján legyen látható képi klip valamelyik alsóbb sávon.')}</p>}
      </section>
    </div>
    <footer className="video-editor-footer"><span>{t('{0} mp teljes hossz', formatNumber(duration, { maximumFractionDigits: 2 }))}</span>
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t('Bezárás')}</button>
    </footer>
  </dialog>, document.body);
}
