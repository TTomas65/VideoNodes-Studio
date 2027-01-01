import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, AudioLines, Box, Eye, EyeOff, Film, Focus, FolderOpen, Image, Images, Layers3, Minus, Music2, Pause, Play, Plus, Redo2, Repeat2, RotateCcw, ScanLine, Scissors, Shuffle, Sigma, SkipBack, SkipForward, Trash2, Type, Undo2, Volume2, VolumeX, X } from 'lucide-react';
import { AudioMeters, AudioWaveform, useWaveforms } from './audio-editing';
import { movingBackground } from './background';
import { captionPosterTime, captionTiming } from './caption-motion';
import { Seconds } from './fields';
import { countLabel, formatNumber, locale, t, useLanguage } from './i18n';
import { canSplitLayer, clipFrame, compositionFps, hasMutableSound, hasVideoSound, isSoundClip, isVisualLayer, layerTrackId as trackId,
  makeLayerComposition, makeMaskedLayer, splitLayer, videoSoundMuted } from './layer-composition';
import { clipPhase, clipPhases } from './layer-effects';
import { ClipEffectMarker, ClipEffectTools } from './layer-effect-tools';
import { inspectLayerFile } from './layer-media';
import { LayerMediaBin } from './layer-media-bin';
import { defaultLayerTransform, isDefaultLayerTransform } from './layer-transform';
import { LayerTransformControls } from './layer-transform-controls';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { tickLabel } from './timeline-ruler';
import { TimelineViewRange } from './timeline-view-range';
import { usePlayback, usePlaybackFocus } from './playback';
import { Preview } from './preview';
import { defaults, editorSignalEdges, label } from './project';
import { makeTimeline } from './timeline';
import { useTimelineAudio } from './timeline-audio';
import { transitionEffects } from './transitions';
import { isSpatialText, spatialTextPosterTime } from './spatial-text.js';
import { maskCanStart, VideoToolbox } from './video-mask-tool';
import './video-editor.css';
import './layer-editor.css';
import './audio-visual.css';

const icons = { background: Image, image: Image, video: Film, audio: Music2, text: Type, text3d: Box, ribbonText: Box, transition: Shuffle, mediaMotion: Images, layerEffect: Layers3, audioVisual: AudioLines, manim: Sigma, threejs: Box };
const kinds = { background: 'Háttér', image: 'Kép', video: 'Videó', audio: 'Hang', text: 'Szöveg', text3d: '3D szöveg', ribbonText: '3D szalagszöveg', transition: 'Átmenet', mediaMotion: 'Kompozíció', layerEffect: 'Rétegeffekt', audioVisual: 'Hangvizualizáló', manim: 'AI ManimGX', threejs: 'AI Three.js' };
const labelWidth = 178;
const initialScale = 100;
const fps = compositionFps;
const monitorSize = { width: 960, height: 540 };
const historyLimit = 40;
const snap = (value) => Math.round(value * fps) / fps;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const seconds = (value) => t('{0} mp', formatNumber(value, { maximumFractionDigits: 2 }));
const clipName = (clip) => clip.mask ? t('{0} · kivágás', clip.file.name)
  : clip.kind === 'transition' ? t(transitionEffects[clip.data.effect])
  : clip.file?.name ?? (isSoundClip(clip.kind) ? clip.data.file.name : null)
  ?? (clip.kind === 'background' && clip.background?.mode === 'image' ? clip.background.image?.name : null)
  ?? t(label[clip.kind]);
// A hullámforma a klip be- és lekeverését is kirajzolja.
function soundFades(clip) {
  const enter = clipPhase(clip, 'entrance');
  const exit = clipPhase(clip, 'exit');
  return {
    fadeIn: enter && { start: clip.offset, length: enter.seconds, curve: enter.effect },
    fadeOut: exit && { start: clip.offset + clip.duration - exit.seconds, length: exit.seconds, curve: exit.effect },
  };
}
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
  return layout.map((edit) => edit.id === clip.id && Object.entries(change).some(([key, value]) => edit[key] !== value)
    ? { ...edit, ...change } : edit);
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

function LayerTimeline({ layout, layers, time, duration, px, extent, viewStart, visible, minimum, selected, activeTool,
  onSelect, onFocusClip, onEffect, onToggleTrack, onToggleSound, onWidth, onViewStart, onView, onSeek, onDraft, onCommit, onCancel }) {
  const scrollId = useId();
  const scroll = useRef(null);
  const tracksRoot = useRef(null);
  const ruler = useRef(null);
  const gesture = useRef(null);
  const [moving, setMoving] = useState(null);
  const [destinationRow, setDestinationRow] = useState(-1);
  const soundSources = useMemo(() => layers.filter(clip => clip.kind === 'audioVisual').map(({ data }) => ({ data })), [layers]);
  const waveforms = useWaveforms(soundSources);
  const tracks = Map.groupBy(layers, trackId);
  const ids = [...tracks.keys()];
  const tickStep = Math.max(.25, 2 ** Math.ceil(Math.log2(Math.max(75 / px, visible / 180))));
  const firstTick = Math.max(0, Math.floor(viewStart / tickStep) - 1);
  const lastTick = Math.min(Math.floor(extent / tickStep), Math.ceil((viewStart + visible) / tickStep) + 1);
  const ticks = Array.from({ length: lastTick - firstTick + 1 }, (_, index) => (firstTick + index) * tickStep);

  useEffect(() => {
    const observer = new ResizeObserver(() => onWidth(scroll.current.clientWidth));
    observer.observe(scroll.current);
    return () => observer.disconnect();
  }, [onWidth]);

  useLayoutEffect(() => {
    const left = viewStart * px;
    if (Math.abs(scroll.current.scrollLeft - left) >= 1) scroll.current.scrollLeft = left;
  }, [viewStart, px]);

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

  return <div className="layer-timeline-viewport">
    <div ref={scroll} id={scrollId} className="video-tracks-scroll layer-tracks-scroll"
      onScroll={(event) => onViewStart(event.currentTarget.scrollLeft / px)}>
    <div className="layer-tracks-inner" style={{ width: labelWidth + extent * px, '--label-width': `${labelWidth}px` }}>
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
          const disabled = track.every(clip => clip.disabled);
          const embeddedSound = track.some(hasMutableSound);
          const muted = track.every(clip => !hasMutableSound(clip) || videoSoundMuted(clip));
          const soundLabel = first.kind === 'audioVisual' || first.kind === 'threejs' ? ['{0} hang bekapcsolása', '{0} hang némítása'] : ['{0} videóhang bekapcsolása', '{0} videóhang némítása'];
          return <div className="layer-track" key={id} data-kind={first.kind} data-masked={Boolean(first.mask)} data-destination={index === destinationRow}
            data-disabled={disabled}>
            <div className="layer-track-label" title={clipName(first)}>
              <IconButton icon={disabled ? EyeOff : Eye} className="icon-button layer-track-toggle" aria-pressed={!disabled}
                label={t(disabled ? '{0} sáv bekapcsolása' : '{0} sáv kikapcsolása', clipName(first))}
                onClick={() => onToggleTrack(id, !disabled)} />
              {embeddedSound && <IconButton icon={muted ? VolumeX : Volume2} className="icon-button layer-track-toggle" aria-pressed={!muted}
                label={t(soundLabel[muted ? 0 : 1], clipName(first))}
                onClick={() => onToggleSound(id, !muted)} />}
              <span className="layer-track-number">{String(index + 1).padStart(2, '0')}</span><Icon size={15} />
              <span className="layer-track-name">{clipName(first)}</span>
            </div>
            <div className="layer-track-lane" style={{ '--tick-spacing': `${tickStep * px}px` }}
              onPointerDown={(event) => { if (event.target === event.currentTarget && event.button === 0) seekAt(event); }}>
              {track.map((clip) => <div key={clip.id} className="layer-clip" data-selected={selected === clip.id}
                data-moving={moving === clip.id} data-disabled={Boolean(clip.disabled)}
                data-audio-muted={hasMutableSound(clip) && videoSoundMuted(clip)} style={{ left: clip.start * px, width: clip.duration * px }}>
                <button type="button" className="layer-clip-body" aria-pressed={selected === clip.id}
                  aria-label={t('{0} klip kiválasztása', clipName(clip))}
                  title={`${clipName(clip)} · ${seconds(clip.duration)}`} {...drag(clip)}
                  onClick={(event) => { if (event.detail === 0) onFocusClip(clip); }}>
                  {clip.kind === 'audioVisual' && <AudioWaveform clip={{ ...clip,
                    ...soundFades(clip) }} waveform={waveforms.get(clip.data.file)} />}
                  <Icon size={14} /><span><strong>{clipName(clip)}</strong><small>{seconds(clip.duration)}</small></span>
                </button>
                {clipPhases.map((phase) => <ClipEffectMarker key={phase} clip={clip} phase={phase}
                  selected={selected === clip.id && activeTool === phase} onSelect={() => onEffect(clip, phase)} />)}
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
    </div>
    <TimelineViewRange controls={scrollId} extent={extent} start={viewStart} visible={visible} minimum={minimum} onView={onView} />
  </div>;
}

export default function LayerEditor({ id, composition, sources, edges, capabilities, reportSignals, onChange, onDisconnect, onReconnect, onEditSource, onClose }) {
  const dialog = useRef(null);
  const editorSize = useEditorSize();
  const fileInput = useRef(null);
  const title = useId();
  useLanguage();
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [layerEdit, setLayerEdit] = useState(null);
  const [loop, setLoop] = useState(false);
  const [zoom, setZoom] = useState(initialScale);
  const [timelineWidth, setTimelineWidth] = useState(0);
  const [viewStart, setViewStart] = useState(0);
  const [loading, setLoading] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [errors, setErrors] = useState([]);
  const [interacted, setInteracted] = useState(false);
  const [tool, setTool] = useState(null);
  const [history, setHistory] = useState({ past: [], future: [] });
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
  const hasAudio = layers.some(clip => isSoundClip(clip.kind) || hasVideoSound(clip)) || timeline.audio.length > 0;
  const viewportPixels = Math.max(1, timelineWidth - labelWidth);
  const extent = Math.max(10, duration, viewportPixels / initialScale);
  const fitScale = viewportPixels / extent;
  const maximumScale = Math.max(initialScale, Math.min(360, 12_000_000 / extent));
  const px = clamp(zoom ?? fitScale, fitScale, maximumScale);
  const visible = Math.min(extent, viewportPixels / px);
  const start = clamp(viewStart, 0, extent - visible);
  const canDisconnect = active?.port && !layout.some(clip => clip.port === active.port && clip.id !== active.id);
  const audio = useTimelineAudio(timeline.audio, time, playing, hasAudio);
  const claimPlayback = usePlaybackFocus(() => { audio.pause(); playback.setPlaying(false); });
  const ambient = !interacted && layers.some((clip) => !clip.disabled && clip.start === 0 && (clip.kind === 'text' || isSpatialText(clip.kind) || movingBackground(clip.background)));
  const canSplit = Boolean(active && splitLayer(active, snap(time), ''));
  const activeTool = active && tool?.id === active.id ? tool.kind : null;
  const toolOpen = activeTool === 'mask';
  const masking = toolOpen && !active.mask && maskCanStart(capabilities);
  const activeVisual = active && !active.disabled && isVisualLayer(active) ? active : null;
  const missingTransitionPair = active?.kind === 'transition' && !active.disabled && !plan.transitions.has(active.id);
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
    const showPoster = time === clip.start && (clip.kind === 'text' || isSpatialText(clip.kind) || clip.kind === 'transition');
    if (time < clip.start || time >= clip.end || showPoster) {
      const local = clip.kind === 'text' ? captionPosterTime(clip.data, captionTiming(clip.data, clip.duration))
        : isSpatialText(clip.kind) ? spatialTextPosterTime(clip.kind, clip.data) : clip.kind === 'transition' ? clip.duration / 2 : 0;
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

  function commit(clips, before, disconnected) {
    const previous = latest.current.layout;
    const previousIds = before && new Set(before.map(({ id }) => id));
    const added = previousIds ? previous.filter(({ id }) => !previousIds.has(id)) : [];
    const next = added.length ? [...added, ...clips] : clips;
    setDraft(null);
    if (!disconnected && previous.length === next.length && previous.every((clip, index) => clip === next[index])) return;
    setHistory(({ past }) => ({ past: [...past.slice(1 - historyLimit), { before: previous, after: next, disconnected, selected }], future: [] }));
    if (disconnected) onDisconnect(disconnected.id);
    onChange(next);
  }

  function stepHistory(redo = false) {
    if (draft || layerEdit) return;
    const { past, future } = history;
    const step = (redo ? future : past).at(-1);
    if (!step) return;
    if (!redo && step.disconnected && !onReconnect(step.disconnected)) {
      setErrors(['A törölt kapcsolat visszaállítása sikertelen.']);
      return;
    }
    if (redo && step.disconnected) onDisconnect(step.disconnected.id);
    pause();
    setInteracted(true);
    onChange(redo ? step.after : step.before);
    setSelected(step.selected);
    setTool(null);
    setHistory(redo ? { past: [...past, step], future: future.slice(0, -1) }
      : { past: past.slice(0, -1), future: [...future, step] });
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
    dialog.current.querySelector('.video-ruler-scale')?.focus({ preventScroll: true });
  }

  function remove() {
    if (!active) return;
    pause();
    setInteracted(true);
    const edge = canDisconnect && edges.find(({ target, targetHandle, source }) =>
      target === id && targetHandle === active.port && source === active.sourceId);
    commit(latest.current.layout.filter((clip) => clip.id !== active.id), null, edge);
    setSelected(null);
    setTool(null);
    setLayerEdit(null);
  }

  function toggleTool() {
    pause();
    setInteracted(true);
    if (!toolOpen && !active.mask && (time < active.start || time >= active.end)) playback.seek(active.start);
    setTool(toolOpen ? null : { id: active.id, kind: 'mask' });
  }

  function toggleTrack(track, disabled) {
    pause();
    setInteracted(true);
    commit(layout.map((clip) => trackId(clip) === track ? { ...clip, disabled: disabled || undefined } : clip));
  }

  function toggleSound(track, audioMuted) {
    setInteracted(true);
    const ids = new Set(tracks.get(track).filter(hasMutableSound).map(clip => clip.id));
    commit(layout.map(clip => ids.has(clip.id) ? { ...clip, audioMuted } : clip));
  }

  function changeViewRange(from, to) {
    const width = clamp(to - from, viewportPixels / maximumScale, extent);
    setZoom(width >= extent - 1e-7 ? null : viewportPixels / width);
    setViewStart(clamp(from, 0, extent - width));
  }

  function changeScale(value) {
    const next = clamp(value, fitScale, maximumScale);
    const anchor = time >= start && time <= start + visible ? time : start + visible / 2;
    const width = viewportPixels / next;
    const from = clamp(anchor - (anchor - start) / visible * width, 0, Math.max(0, extent - width));
    changeViewRange(from, from + width);
  }

  function changeEffect(clip, phase, settings) {
    const effects = { ...clip.effects };
    const opposite = phase === 'entrance' ? 'exit' : 'entrance';
    const other = clipPhase(clip, opposite);
    if (other) effects[opposite] = other;
    if (settings) effects[phase] = settings;
    else {
      delete effects[phase];
      setTool(null);
    }
    pause();
    commit(editClip(layout, clip, { effects }));
  }

  function openEffect(clip, phase, toggle = false) {
    if (toggle && tool?.id === clip.id && tool.kind === phase) {
      setTool(null);
      return;
    }
    const effect = clipPhase(clip, phase) ?? { effect: isSoundClip(clip.kind) ? 'smooth' : 'dissolve', seconds: Math.min(1, clip.duration / 3) };
    if (!clipPhase(clip, phase)) changeEffect(clip, phase, effect);
    setSelected(clip.id);
    setTool({ id: clip.id, kind: phase });
    const midpoint = effect.seconds / 2;
    seek(phase === 'entrance' ? clip.start + midpoint : clip.end - midpoint);
  }

  function addMaskedLayer(original, settings) {
    const current = latest.current.layers.find((clip) => clip.id === original.id);
    if (!current || current.file.id !== original.file.id || current.offset !== original.offset || current.duration !== original.duration) return false;
    const inserted = makeMaskedLayer(current, { ...settings, id: crypto.randomUUID() });
    commit([inserted, ...latest.current.layout]);
    setSelected(inserted.id);
    setTool(null);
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
    onClose={onClose} onClick={(event) => event.stopPropagation()} onKeyDownCapture={(event) => {
      if (!['Delete', 'Backspace'].includes(event.key) || event.target.closest('input, textarea, select, [contenteditable]')) return;
      event.stopPropagation();
      event.preventDefault();
      if (event.key === 'Delete' && active && !event.repeat && !draft && !layerEdit) remove();
    }} onKeyDown={(event) => {
      event.stopPropagation();
      if (event.defaultPrevented || event.nativeEvent.isComposing || event.target.closest('input, textarea, select, [contenteditable]')) return;
      if ((event.ctrlKey || event.metaKey) && !event.altKey && ['z', 'y'].includes(event.key.toLowerCase())) {
        event.preventDefault();
        if (!event.repeat) stepHistory(event.shiftKey || event.key.toLowerCase() === 'y');
        return;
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
          onFeather={(clip, feather) => commit(editClip(layout, clip, { mask: { ...clip.mask, feather } }))}>
          <ClipEffectTools key={active?.id} clip={active} activePhase={activeTool}
            onOpen={(phase) => openEffect(active, phase, true)} onChange={(phase, settings) => changeEffect(active, phase, settings)} />
        </VideoToolbox>
      </div>
      <section className="video-editor-timeline" aria-label={t('Idővonal')}>
        <div className="video-editor-panel-bar video-timeline-bar layer-timeline-bar">
          <h3>{t('Idővonal')}</h3>
          <div className="layer-history" role="group" aria-label={t('Szerkesztési előzmények')}>
            <IconButton icon={Undo2} label={t('Visszavonás')} aria-keyshortcuts="Control+Z Meta+Z"
              disabled={!history.past.length || Boolean(draft || layerEdit)} onClick={() => stepHistory()} />
            <IconButton icon={Redo2} label={t('Újra végrehajtás')} aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z"
              disabled={!history.future.length || Boolean(draft || layerEdit)} onClick={() => stepHistory(true)} />
          </div>
          {active && <div className="layer-tools">
            {canSplitLayer(active.kind) && <IconButton icon={Scissors} label={t('Vágás a lejátszófejnél')} disabled={!canSplit} onClick={cut} />}
            <IconButton icon={ArrowUp} label={t('Réteg feljebb')} disabled={activeRow < 1} onClick={() => commit(moveTrack(layout, trackIds, activeRow, activeRow - 1))} />
            <IconButton icon={ArrowDown} label={t('Réteg lejjebb')} disabled={activeRow === trackIds.length - 1} onClick={() => commit(moveTrack(layout, trackIds, activeRow, activeRow + 1))} />
            <IconButton icon={Trash2} label={t(canDisconnect ? 'Kapcsolat törlése' : 'Klip eltávolítása')} onClick={remove} />
            <label>{t('Kezdet')}<Seconds label={t('Klip kezdete')} value={Number(active.start.toFixed(3))} min={0} max={86400}
              onChange={(start) => commit(editClip(layout, active, { start: moveStart(tracks.get(trackId(active)), active, start) }))} /></label>
            {!canSplitLayer(active.kind) && <label>{t('Hossz')}<Seconds label={t('Klip hossza')} value={Number(active.duration.toFixed(3))} min={clipFrame} max={86400}
              onChange={(value) => commit(editClip(layout, active, { duration: Math.max(clipFrame, snap(value)) }))} /></label>}
          </div>}
          <div className="video-zoom-controls">
            <IconButton icon={Minus} label={t('Idővonal kicsinyítése')} disabled={px <= fitScale + 1e-7} onClick={() => changeScale(px / 1.6)} />
            <label className="video-zoom-value layer-zoom-field">
              <input key={px} type="number" step="any" defaultValue={Number(px.toPrecision(4))} aria-label={t('Idővonal léptéke')}
                onBlur={(event) => {
                  const exact = Number(px.toPrecision(4));
                  const requested = event.currentTarget.valueAsNumber;
                  if (Number.isFinite(requested) && requested !== exact) {
                    const value = clamp(requested, fitScale, maximumScale);
                    event.currentTarget.value = Number(value.toPrecision(4));
                    changeScale(value);
                  } else event.currentTarget.value = exact;
                }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
              <span>px/{t('mp')}</span>
            </label>
            <IconButton icon={Plus} label={t('Idővonal nagyítása')} disabled={px >= maximumScale - 1e-7} onClick={() => changeScale(px * 1.6)} />
            <IconButton icon={Focus} label={t('Teljes idővonal a nézetbe')} onClick={() => changeViewRange(0, extent)} />
          </div>
        </div>
        <div className="video-timeline-with-meter layer-timeline-with-meter">
          <LayerTimeline layout={layout} layers={layers} time={time} duration={duration} px={px} extent={extent} selected={selected} activeTool={activeTool}
          viewStart={start} visible={visible} minimum={viewportPixels / maximumScale} onWidth={setTimelineWidth} onViewStart={setViewStart} onView={changeViewRange}
          onEffect={openEffect} onToggleTrack={toggleTrack} onToggleSound={toggleSound}
          onSelect={setSelected} onFocusClip={focusClip} onSeek={seek} onDraft={(next) => {
            if (!draft) { setInteracted(true); pause(); }
            setDraft(next);
          }} onCommit={commit} onCancel={() => setDraft(null)} />
          {hasAudio && <AudioMeters readLevels={audio.readLevels} playing={playing} />}
        </div>
        {missingTransitionPair && <p className="layer-transition-note" role="status"><Shuffle size={14} />
          {t('Az átmenethez képi klip kell fölötte, és a kezdőpontján legyen látható képi klip valamelyik alsóbb sávon.')}</p>}
        {active?.adjustment && <p className="layer-transition-note"><Layers3 size={14} />
          {t('Az effekt a sáv alatti, éppen látható rétegekre hat.')}</p>}
      </section>
    </div>
    <footer className="video-editor-footer"><span>{t('{0} mp teljes hossz', formatNumber(duration, { maximumFractionDigits: 2 }))}</span>
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t('Bezárás')}</button>
    </footer>
  </dialog>, document.body);
}
