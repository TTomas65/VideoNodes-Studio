import { countLabel, formatNumber, locale, t, useLanguage } from './i18n';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clapperboard, Film, Focus, Image as ImageIcon, Minus, Music2, Pause, Play, Plus, Repeat2, Shuffle, SkipBack, SkipForward, Undo2, X } from 'lucide-react';
import { AudioMeters, AudioTools, AudioWaveform, useWaveforms } from './audio-editing';
import { moveAudioClip, setAudioFade, splitAudioClip, storeAudioTrack } from './audio-timeline';
import { gradientMotion, gradientShapes } from './background';
import { backgroundPatternLabel, defaultPattern } from './background-patterns';
import { captionDuration, captionPosterTime } from './caption-motion';
import { Seconds } from './fields';
import { usePlayback, usePlaybackFocus } from './playback';
import { Preview } from './preview';
import { audioPort, scenePort, transitionPort } from './project';
import { changeClipTiming, makeTimeline, maxSceneSeconds, readTimelineEdits, sceneAt } from './timeline';
import { transitionEffects } from './transitions';
import { useTimelineAudio } from './timeline-audio';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { tickLabel } from './timeline-ruler';
import './video-editor.css';

const seconds = (value) => t("{0} mp", formatNumber(value, { maximumFractionDigits: 3 }));
const pad = (value) => String(value).padStart(2, '0');
const zoomLevels = [1, 1.5, 2, 3, 4, 6, 8, 12, 16];
const icons = { video: Film, transition: Shuffle, audio: Music2 };

function timecode(time, fps) {
  const frames = Math.floor(time * fps + 1e-6);
  const whole = Math.floor(frames / fps);
  return [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60, frames % fps].map(pad).join(':');
}

function posterFrame(scene, fps) {
  if (!scene?.text) return scene ? scene.start / fps : 0;
  const end = Math.min(scene.contentEnd, scene.transition?.start ?? scene.contentEnd);
  const frame = scene.start + Math.round(captionPosterTime(scene.text, scene.timing) * fps);
  return Math.max(scene.start, Math.min(frame, end - 1)) / fps;
}

function compositionPoster(scene, fps) {
  if (!scene?.composition) return null;
  return { scenes: [{ ...scene, transition: null }], fps, frameCount: scene.end };
}

function buildTracks({ inputs, timeline, background }) {
  const ready = new Map(timeline.scenes.filter(({ text, composition }) => text || composition).map((scene) => [scene.port, scene]));
  const movable = new Set(timeline.scenes.flatMap((scene, index) => timeline.scenes[index - 1]?.transition ? [scene.port] : []));
  const tracks = [];
  const videos = [];
  const fps = timeline.fps;
  for (const [port, { text, composition, sourceId, background: localBackground, transition, cardNames }] of inputs.entries()) {
    const scene = ready.get(port);
    if (text || composition) {
      const label = scenePort(port).label;
      const video = { kind: 'video', port, sourceId, label, name: cardNames?.split(' + ').map((name) => t(name)).join(' + '), text,
        composition, poster: compositionPoster(scene, fps), background: localBackground ?? background, scene,
        ...(scene && { start: scene.start / fps, end: scene.end / fps, hold: (scene.end - scene.contentEnd) / fps,
          movable: movable.has(port) }) };
      tracks.push(video);
      videos.push(video);
    }
    if (transition) {
      const window = scene?.transition;
      tracks.push({ kind: 'transition', port, label: transitionPort(port).label, name: t(transitionEffects[transition.effect]),
        ...(window && { start: window.start / fps, end: window.end / fps, movable: true }) });
    }
  }
  for (const { port, data, clips } of timeline.audioTracks) {
    const label = audioPort(port).label;
    const name = audioName(data) || t("Feltöltésre vár");
    tracks.push({ kind: 'audio', port, label, name, data, clips });
  }
  return { videos, tracks, duration: timeline.duration };
}

const audioName = (data) => data.file?.name || data.fileName || data.filename || data.name;

function backgroundName(data) {
  if (data.mode === 'image') return data.image?.name || t("Képfeltöltés");
  if (data.mode === 'pattern') return backgroundPatternLabel(data.pattern ?? defaultPattern);
  return [gradientShapes[data.gradient?.shape], gradientMotion[data.gradient?.motion]].filter(Boolean).map((name) => t(name)).join(' · ');
}

function linkedMedia({ inputs, audio, background, backgroundId }) {
  const transitions = [];
  const backgrounds = new Map();
  if (backgroundId) backgrounds.set(backgroundId, { sourceId: backgroundId, title: t("Közös háttér"), subtitle: backgroundName(background) });
  for (const [port, input] of inputs.entries()) {
    if (input.transitionId) transitions.push({
      sourceId: input.transitionId, title: transitionPort(port).label, subtitle: t(transitionEffects[input.transition.effect]),
    });
    if (input.backgroundId && input.backgroundId !== backgroundId) {
      const item = backgrounds.get(input.backgroundId);
      if (item) item.scenes.push(scenePort(port).label);
      else backgrounds.set(input.backgroundId, { sourceId: input.backgroundId, scenes: [scenePort(port).label], subtitle: backgroundName(input.background) });
    }
  }
  return [
    { name: t("Átmenetek"), kind: 'transition', icon: Shuffle, items: transitions },
    { name: t("Hátterek"), kind: 'background', icon: ImageIcon, items: [...backgrounds.values()].map(({ scenes, ...item }) => ({
      ...item, title: item.title ?? scenes.join(' · '),
    })) },
    { name: t("Hangbemenetek"), kind: 'audio', icon: Music2, items: audio.map(({ port, sourceId, data }) => ({
      sourceId, title: audioPort(port).label, subtitle: audioName(data) || t("Feltöltésre vár"),
    })) },
  ].filter(({ items }) => items.length);
}

function IconButton({ icon: Icon, label, ...props }) {
  return <button type="button" className="icon-button" title={label} aria-label={label} {...props}><Icon size={16} /></button>;
}

function EditSourceButton({ label, sourceId, onEdit }) {
  return sourceId && <IconButton icon={Undo2} className="icon-button video-source-edit"
    label={t("{0} forráskártyájának szerkesztése", label)} aria-haspopup="dialog" onClick={() => onEdit(sourceId)} />;
}

function VideoTimeline({ model, plan, settings, time, selected, selectedAudio, onSelect, onSelectAudio, onSeek, onDragStart,
  onTimingChange, onAudioEdits, waveforms, zoom }) {
  const [draft, setDraft] = useState(null);
  const gesture = useRef(null);
  const clickAfterDrag = useRef(null);
  const trackScroll = useRef(null);
  const tracksElement = useRef(null);
  const rulerLabel = useRef(null);
  const [viewport, setViewport] = useState({ width: 0, overflow: 0 });
  const [scrollLeft, setScrollLeft] = useState(0);
  const { fps } = settings;
  const { timeline } = plan;
  const preview = useMemo(() => draft ? buildTracks({
    ...plan, timeline: makeTimeline(plan.inputs, { ...settings, [draft.key]: draft.edits }, plan.background, plan.audio),
  }) : model, [draft, plan, settings, model]);
  const { tracks, duration } = preview;
  const span = draft ? Math.max(duration, draft.span) : selectedAudio ? duration + Math.max(.5, duration * .13) : duration || 1;
  const width = draft ? Math.round(span * draft.scale) : Math.round(viewport.width * zoomLevels[zoom]);
  const desired = Math.max(1 / fps, span / 110, width ? span * 90 / width : span / 7);
  const power = 10 ** Math.floor(Math.log10(desired));
  const step = power * [1, 2, 5, 10].find((unit) => unit * power >= desired);
  const major = step / span * 100;
  const ticks = Array.from({ length: Math.floor(span / step + 1e-7) + 1 }, (_, index) => index * step);
  const fraction = (value) => `${value / span * 100}%`;

  useLayoutEffect(() => {
    const pane = trackScroll.current;
    function measure() {
      const width = Math.max(0, pane.clientWidth - rulerLabel.current.offsetWidth);
      const overflow = Math.max(0, pane.scrollWidth - pane.clientWidth);
      setViewport((current) => current.width === width && current.overflow === overflow ? current : { width, overflow });
      setScrollLeft(pane.scrollLeft);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    observer.observe(tracksElement.current);
    observer.observe(rulerLabel.current);
    measure();
    return () => observer.disconnect();
  }, []);

  function scrub(event) {
    const bounds = event.currentTarget.getBoundingClientRect();
    onSeek(Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) * span);
  }

  function seekByKey(event) {
    const delta = { ArrowLeft: -1 / fps, ArrowRight: 1 / fps, PageDown: -step, PageUp: step }[event.key];
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? duration : delta !== undefined ? time + delta : null;
    if (next === null) return;
    event.preventDefault();
    onSeek(next);
  }

  function changeTiming(edits, port, action, delta, snap, id) {
    if (action !== 'audio') return changeClipTiming(timeline, edits, port, action, delta, snap);
    const track = timeline.audioTracks.find((track) => track.port === port);
    const clip = track?.clips.find((clip) => clip.id === id);
    const moved = clip && moveAudioClip(track, clip, clip.start + delta);
    return moved ? storeAudioTrack(edits, track, track.clips.map((entry) => entry === clip ? moved : entry)) : edits;
  }

  function clipGesture(port, action, id) {
    const audio = action === 'audio';
    const key = audio ? 'audioEdits' : 'timelineEdits';
    function commit(edits) {
      if (audio) onAudioEdits(edits);
      else onTimingChange(readTimelineEdits(edits, settings.sceneDurations.length));
    }
    return {
      onPointerDown(event) {
        if (event.button !== 0 || !event.isPrimary) return;
        clickAfterDrag.current = null;
        const lane = event.currentTarget.closest('.video-track-lane');
        const scrollLeft = trackScroll.current.scrollLeft;
        const pixelsPerSecond = lane.getBoundingClientRect().width / span;
        if (!pixelsPerSecond) return;
        gesture.current = { x: event.clientX, scrollLeft, span, scale: pixelsPerSecond, editions: settings[key], pointer: event.pointerId };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const drag = gesture.current;
        if (drag?.pointer !== event.pointerId) return;
        const distance = event.clientX - drag.x + trackScroll.current.scrollLeft - drag.scrollLeft;
        if (!drag.moved && Math.abs(distance) < 4) return;
        if (!drag.moved) {
          onDragStart();
          if (audio) onSelectAudio(port, id);
        }
        drag.moved = true;
        const delta = audio ? Math.round(1000 * distance / drag.scale) / 1000 : Math.round(distance * fps / drag.scale);
        if (drag.delta === delta) return;
        drag.delta = delta;
        const snap = action === 'move' ? Math.min(Math.round(6 * fps / drag.scale), Math.round(fps * .15)) : 0;
        drag.edits = changeTiming(drag.editions, port, action, delta, snap, id);
        setDraft({ key, edits: drag.edits, scale: drag.scale, span: drag.span });
      },
      onPointerUp(event) {
        const drag = gesture.current;
        if (drag?.pointer !== event.pointerId) return;
        gesture.current = null;
        if (!drag.moved) return;
        clickAfterDrag.current = event.currentTarget;
        setDraft(null);
        if (drag.edits !== drag.editions) commit(drag.edits);
      },
      onLostPointerCapture() {
        if (!gesture.current) return;
        gesture.current = null;
        setDraft(null);
      },
      onKeyDown(event) {
        const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!direction) return;
        event.preventDefault();
        if (audio) onSelectAudio(port, id);
        const amount = event.shiftKey ? (audio ? 1 : fps) : (audio ? .01 : 1);
        const edits = changeTiming(settings[key], port, action, direction * amount, 0, id);
        if (edits !== settings[key]) commit(edits);
      },
    };
  }

  return <div className="video-timeline-content">
  <div className="video-tracks-scroll" ref={trackScroll} onScroll={(event) => setScrollLeft(event.currentTarget.scrollLeft)}>
    <div className="video-tracks" ref={tracksElement} style={{ '--track-width': `${width}px`, '--major-tick': `${major}%`, '--minor-tick': `${major / 5}%` }}>
      <div className="video-ruler">
        <div className="video-track-label video-ruler-label" ref={rulerLabel}>{t("IDŐKÓD")}</div>
        <div className="video-ruler-scale" role="slider" aria-label={t("Idővonal pozíciója")} tabIndex={0}
          aria-valuemin={0} aria-valuemax={duration} aria-valuenow={time} aria-valuetext={timecode(time, fps)}
          onKeyDown={seekByKey} onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            scrub(event);
          }}
          onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) scrub(event); }}>
          {ticks.map((at) => <span className={at > span * .98 ? 'end-tick' : ''} key={at} style={{ left: fraction(at) }}>{tickLabel(at, step)}</span>)}
        </div>
      </div>
      <div className="video-track-rows">
        {tracks.map((track) => {
          const Icon = icons[track.kind];
          const active = track.kind === 'video' && track.port === selected;
          const action = track.kind === 'transition' ? 'transition' : 'move';
          const number = track.label.toLocaleUpperCase(locale());
          if (track.kind === 'audio') {
            const laneSelected = selectedAudio?.port === track.port;
            return <div className="video-track video-track-audio" data-track-kind="audio" data-port={track.port + 1}
              data-selected={laneSelected} key={`audio-${track.port}`}>
              <button type="button" className="video-track-label" title={track.label} aria-pressed={laneSelected}
                onClick={() => onSelectAudio(track.port, track.clips.find((clip) => time >= clip.start && time < clip.end)?.id ?? track.clips[0]?.id)}>
                <Icon size={15} /><strong>{number}</strong>
              </button>
              <div className="video-track-lane" onClick={(event) => {
                if (event.target.closest('button')) return;
                onSelectAudio(track.port);
                scrub(event);
              }}>
                {!track.clips.length && <span className="video-idle-clip">{track.data.file ? t("Üres hangsáv") : track.name}</span>}
                {track.clips.map((clip) => {
                  const clipSelected = laneSelected && selectedAudio.id === clip.id;
                  return <div className="video-timeline-clip" data-selected={clipSelected} key={clip.id}
                    style={{ left: fraction(clip.start), width: fraction(clip.duration) }}>
                    <AudioWaveform clip={clip} waveform={waveforms.get(track.data.file)} />
                    <button type="button" className="video-clip-body is-movable" aria-pressed={clipSelected}
                      aria-label={`${track.label} · ${track.name} · ${seconds(clip.start)}`}
                      title={`${track.name} · ${seconds(clip.duration)}`} {...clipGesture(track.port, 'audio', clip.id)}
                      onClick={(event) => {
                        if (clickAfterDrag.current === event.currentTarget && event.detail > 0) { clickAfterDrag.current = null; return; }
                        onSelectAudio(track.port, clip.id);
                        if (event.detail) {
                          const { left, width } = event.currentTarget.getBoundingClientRect();
                          onSeek(clip.start + Math.max(0, Math.min(1, (event.clientX - left) / width)) * clip.duration);
                        }
                      }}>
                      <Icon size={14} /><span className="video-clip-labels"><strong>{number}</strong><span>{track.name}</span></span>
                      <small>{seconds(clip.duration)}</small>
                    </button>
                  </div>;
                })}
              </div>
            </div>;
          }
          return <div className={`video-track video-track-${track.kind}`} data-track-kind={track.kind} data-port={track.port + 1} key={`${track.kind}-${track.port}`}>
            <div className="video-track-label"><Icon size={15} /><strong>{number}</strong></div>
            <div className="video-track-lane">
              {track.start === undefined
                ? <span className="video-idle-clip" title={track.name}>{track.kind === 'transition' ? t("Jelenetpárra vár") : track.name}</span>
                : <div className="video-timeline-clip" data-selected={active} style={{ left: fraction(track.start), width: fraction(track.end - track.start) }}>
                  {track.hold > 0 && <div className="video-background-tail" aria-hidden="true" style={{ width: `${track.hold / (track.end - track.start) * 100}%` }} />}
                  <button type="button" className={`video-clip-body${track.movable ? ' is-movable' : ''}`}
                    aria-label={`${track.label} · ${track.name}`} aria-pressed={track.kind === 'video' ? active : undefined}
                    title={`${track.name} · ${seconds(track.end - track.start)}`}
                    {...(track.movable && clipGesture(track.port, action))}
                    onClick={(event) => {
                      if (clickAfterDrag.current === event.currentTarget && event.detail > 0) { clickAfterDrag.current = null; return; }
                      if (track.kind === 'video') onSelect(track.port, track.start);
                      else onSeek(track.start);
                    }}>
                    <Icon size={14} /><span className="video-clip-labels"><strong>{number}</strong><span>{track.name}</span></span>
                    <small>{seconds(track.end - track.start)}</small>
                  </button>
                  {track.kind === 'video' && <button type="button" className="video-clip-end" aria-label={t("{0} végének húzása", track.label)}
                    title={t("Háttér hosszabbítása · {0} hozzáadva", seconds(track.hold))} {...clipGesture(track.port, 'extend')} />}
                </div>}
            </div>
          </div>;
        })}
        {!tracks.length && <div className="video-timeline-empty">{t("A bekötött bemenetek sávjai itt jelennek meg.")}</div>}
      </div>
      <div className="video-playhead-area" aria-hidden="true"><div className="video-playhead" style={{ left: fraction(time) }} /></div>
    </div>
  </div>
  {viewport.overflow > 1 && <div className="video-timeline-scrollbar">
    <input type="range" aria-label={t("Idővonal vízszintes görgetése")} min={0} max={viewport.overflow}
      value={Math.min(viewport.overflow, Math.round(scrollLeft))}
      style={{ '--scroll-thumb': `${viewport.width / (viewport.width + viewport.overflow) * 100}%` }}
      onChange={(event) => {
        trackScroll.current.scrollLeft = Number(event.target.value);
        setScrollLeft(trackScroll.current.scrollLeft);
      }} />
  </div>}
  </div>;
}

export default function VideoEditor({ settings, plan, onClose, onEditSource, onSceneDuration, onTimelineEdits, onAudioEdits, onPreviewPlaying }) {
  const dialog = useRef(null);
  const editorSize = useEditorSize();
  const title = useId();
  const { timeline } = plan;
  const language = useLanguage();
  const model = useMemo(() => buildTracks(plan), [plan, language]);
  const sources = useMemo(() => linkedMedia(plan), [plan, language]);
  const { videos, tracks, duration } = model;
  const [selectedPort, setSelectedPort] = useState(videos[0]?.port);
  const [selectedAudio, setSelectedAudio] = useState(null);
  const selected = videos.find(({ port }) => port === selectedPort) ?? videos[0];
  const [showPoster, setShowPoster] = useState(true);
  const [loop, setLoop] = useState(false);
  const [zoom, setZoom] = useState(0);
  const playback = usePlayback(duration, loop, false);
  const time = playback.time;
  const fps = settings.fps;
  const audio = useTimelineAudio(timeline.audio, time, playback.playing, true);
  const waveforms = useWaveforms(plan.audio);
  const claimPlayback = usePlaybackFocus(() => { audio.pause(); playback.setPlaying(false); });
  const position = showPoster ? posterFrame(timeline.scenes[0], fps) : Math.min(time, timeline.duration);
  const shown = timeline.scenes[sceneAt(timeline, position)];
  const audioTrack = tracks.find((track) => track.kind === 'audio' && track.port === selectedAudio?.port);
  const audioClip = audioTrack?.clips.find((clip) => clip.id === selectedAudio?.id);
  const splitAt = Math.round(time * 1000) / 1000;
  const canSplit = Boolean(audioClip && splitAudioClip(audioClip, splitAt, ''));

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    if (!playback.playing) return;
    onPreviewPlaying?.(true);
    return () => onPreviewPlaying?.(false);
  }, [playback.playing, onPreviewPlaying]);

  function seek(value) {
    setShowPoster(false);
    playback.setPlaying(false);
    playback.seek(value);
    audio.sync(Math.max(0, Math.min(duration, value)), false, true);
  }

  function select(port, start) {
    setSelectedAudio(null);
    setSelectedPort(port);
    if (start !== undefined) seek(start);
  }

  function replaceAudioClip(replacements) {
    audio.pause();
    playback.setPlaying(false);
    onAudioEdits(storeAudioTrack(settings.audioEdits, audioTrack,
      audioTrack.clips.flatMap((clip) => clip === audioClip ? replacements : [clip])));
  }

  function deleteAudioClip() {
    if (!audioClip) return;
    replaceAudioClip([]);
    setSelectedAudio({ port: audioTrack.port });
  }

  function playFrom(port, scene) {
    if (!scene) return;
    select(port, scene.start / fps);
    claimPlayback();
    audio.sync(scene.start / fps, true, true);
    playback.setPlaying(true);
  }

  function togglePlayback() {
    if (!duration) return;
    setShowPoster(false);
    if (!playback.playing) {
      claimPlayback();
      audio.sync(time >= duration ? 0 : time, true, true);
    } else audio.pause();
    playback.toggle();
  }

  return createPortal(<dialog ref={dialog} className="video-editor-dialog" aria-labelledby={title} data-editor-expanded={editorSize.expanded}
    onClose={onClose} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
      event.stopPropagation();
      if (event.key === 'Delete' && audioClip && !event.target.closest('input, textarea, select, [contenteditable]')) {
        event.preventDefault();
        deleteAudioClip();
      }
      if (event.code === 'Space' && !event.target.closest('button, input, select, [role="slider"]')) {
        event.preventDefault();
        togglePlayback();
      }
    }}>
    <header className="video-editor-header">
      <span className="video-editor-icon"><Clapperboard size={20} /></span>
      <EditorHeading id={title}>{t("Videók szerkesztése")}</EditorHeading>
      <span className="video-editor-format">{settings.resolution.replace('x', ' × ')} <span>·</span> {fps} fps</span>
      <EditorSizeButton size={editorSize} />
      <IconButton icon={X} label={t("Videószerkesztő bezárása")} onClick={() => dialog.current.close()} />
    </header>
    <div className="video-editor-scroll">
      <div ref={audio.element} hidden />
      <div className={`video-editor-upper${audioTrack ? ' has-audio-tools' : ''}`}>
        {audioTrack && <AudioTools track={audioTrack} clip={audioClip} canSplit={canSplit}
          onSplit={() => {
            const clips = splitAudioClip(audioClip, splitAt, crypto.randomUUID());
            if (!clips) return;
            replaceAudioClip(clips);
            setSelectedAudio({ port: audioTrack.port, id: clips[1].id });
          }}
          onDelete={deleteAudioClip} onMove={(position) => {
            const moved = moveAudioClip(audioTrack, audioClip, position);
            if (moved) replaceAudioClip([moved]);
          }}
          onFade={(key, length) => replaceAudioClip([setAudioFade(audioClip, key, length)])}
          onClose={() => setSelectedAudio(null)} />}
        <section className="video-editor-monitor" aria-label={t("Videó előnézete")}>
          <div className="video-editor-panel-bar"><h3>{t("Előnézet")}</h3><span>{shown?.text || shown?.composition ? scenePort(shown.port).label : shown ? t("Háttér") : ''}</span></div>
          <div className="video-editor-screen">
            {timeline.frameCount ? <Preview timeline={timeline} settings={settings} time={position} playing={playback.playing} size={1024} label={t("Videó-idővonal előnézete")} />
              : <div className="video-editor-empty"><Film size={25} /><span>{t("Köss be egy jelenetet az előnézethez.")}</span></div>}
            {duration > 0 && showPoster && <button type="button" className="video-editor-overlay-play" aria-label={t("Előnézet lejátszása")} onClick={togglePlayback}><Play size={24} fill="currentColor" /></button>}
          </div>
          {audio.error && <p className="audio-editor-error" role="alert">{t(audio.error)}</p>}
          <div className="video-editor-transport">
            <div className="video-timecode"><strong>{timecode(time, fps)}</strong><span> / {timecode(duration, fps)}</span></div>
            <div className="video-transport-actions">
              <IconButton icon={SkipBack} label={t("Ugrás az elejére")} disabled={!duration} onClick={() => seek(0)} />
              <IconButton icon={playback.playing ? Pause : Play} label={playback.playing ? t("Szünet") : t("Lejátszás")} disabled={!duration} onClick={togglePlayback} />
              <IconButton icon={SkipForward} label={t("Ugrás a végére")} disabled={!duration} onClick={() => seek(duration)} />
            </div>
            <IconButton icon={Repeat2} label={t("Ismétlés")} disabled={!duration} aria-pressed={loop} onClick={() => setLoop(!loop)} />
          </div>
        </section>
        <section className="video-editor-media" aria-label={t("Bekötött források")}>
          <div className="video-editor-panel-bar"><h3>{t("Bekötött jelenetek")}</h3><span>{videos.length}</span></div>
          <div className="video-media-library">
            <div className="video-media-grid">
              {videos.map(({ port, sourceId, label, name, text, composition, poster, background, scene }) => <div className="video-media-entry" key={port}>
                <button className="video-media-item" type="button" aria-label={t("{0} kiválasztása", label)} aria-pressed={selected?.port === port}
                  title={name} onClick={() => select(port, scene?.start / fps || 0)} onDoubleClick={() => playFrom(port, scene)}>
                  <div className="video-media-thumbnail" aria-hidden="true">
                    <Preview text={text} timeline={poster} background={background} settings={settings}
                      duration={scene && (scene.contentEnd - scene.start) / fps} time={composition ? posterFrame(scene, fps) : captionPosterTime(text)} size={176} snapshot />
                    <span>{seconds(composition?.duration ?? captionDuration(text?.text.trim() ? text : null))}</span>
                  </div>
                  <strong>{label.toLocaleUpperCase(locale())}</strong><span className="video-media-title">{name}</span>
                </button>
                <EditSourceButton label={label} sourceId={sourceId} onEdit={onEditSource} />
              </div>)}
              {!videos.length && <p className="video-media-empty">{t("A jelenetbemenetekhez kötött feliratok itt jelennek meg.")}</p>}
            </div>
            {sources.map(({ name, kind, icon: Icon, items }) => <section className={`video-source-group video-source-${kind}`} aria-label={name} key={kind}>
              <h4>{name}</h4>
              {items.map(({ sourceId, title, subtitle }) => <div className="video-source-entry" key={`${sourceId}-${title}`}>
                <span className="video-source-icon"><Icon size={15} /></span>
                <div className="video-source-name"><strong title={title}>{title.toLocaleUpperCase(locale())}</strong><span title={subtitle}>{subtitle}</span></div>
                <EditSourceButton label={kind === 'background' && sourceId !== plan.backgroundId ? t("{0} háttere", title) : title}
                  sourceId={sourceId} onEdit={onEditSource} />
              </div>)}
            </section>)}
          </div>
          {selected && <div className="video-media-selection">
            <div><strong>{selected.label}</strong><span>{seconds(selected.composition?.duration ?? captionDuration(selected.scene?.text))} {t("forrás")}</span></div>
            <label className="field field-inline">{t("Minimális jelenethossz")}<Seconds label={t("{0} minimális hossza", selected.label)} value={settings.sceneDurations[selected.port]}
                max={maxSceneSeconds} placeholder={formatNumber(captionDuration(selected.scene?.text))}
                disabled={!selected.scene || Boolean(selected.composition)} onChange={(value) => {
                  if (value !== settings.sceneDurations[selected.port]) onSceneDuration(selected.port, value);
                }} />
            </label>
          </div>}
        </section>
      </div>
      <section className="video-editor-timeline" aria-label={t("Idővonal")}>
        <div className="video-editor-panel-bar video-timeline-bar">
          <h3>{t("Idővonal")}</h3><span>{countLabel(tracks.length, '{0} sáv', '{0} sáv (többes)')} <span>·</span> {seconds(duration)}</span>
          <div className="video-zoom-controls">
            <IconButton icon={Minus} label={t("Idővonal kicsinyítése")} disabled={zoom === 0} onClick={() => setZoom(zoom - 1)} />
            <span className="video-zoom-value">{zoomLevels[zoom] * 100}%</span>
            <IconButton icon={Focus} label={t("Teljes idővonal a nézetben")} aria-pressed={zoom === 0} onClick={() => setZoom(0)} />
            <IconButton icon={Plus} label={t("Idővonal nagyítása")} disabled={zoom >= zoomLevels.length - 1} onClick={() => setZoom(zoom + 1)} />
          </div>
        </div>
        <div className="video-timeline-with-meter">
          <VideoTimeline model={model} plan={plan} settings={settings} time={time} selected={selected?.port} onSelect={select} onSeek={seek} zoom={zoom}
            selectedAudio={selectedAudio} onSelectAudio={(port, id) => setSelectedAudio({ port, id })} waveforms={waveforms} onAudioEdits={onAudioEdits}
            onDragStart={() => { audio.pause(); playback.setPlaying(false); }} onTimingChange={onTimelineEdits} />
          {timeline.audioTracks.length > 0 && <AudioMeters readLevels={audio.readLevels} playing={playback.playing} />}
        </div>
      </section>
    </div>
    <footer className="video-editor-footer">{plan.audio.length > 0 && <span><Music2 size={13} />{countLabel(plan.audio.length, '{0} hangsáv', '{0} hangsáv (többes)')}</span>}
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t("Bezárás")}</button>
    </footer>
  </dialog>, document.body);
}
