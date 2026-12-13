import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, X } from 'lucide-react';
import { formatNumber, t } from './i18n';
import { PlaybackButtons, usePlayback, usePlaybackFocus } from './playback';
import { Preview } from './preview';
import { RangeInput } from './range-input';
import { useTimelineAudio } from './timeline-audio';

export default function TimelinePreviewDialog({ timeline, settings, title, positionLabel = 'Lejátszási pozíció',
  duration = timeline.duration, loop = false, onClose, onPlayback }) {
  const dialog = useRef(null);
  const started = useRef(false);
  const heading = useId();
  const [ready, setReady] = useState(false);
  const playback = usePlayback(duration, loop, false);
  const { time, playing, setPlaying, seek } = playback;
  const audio = useTimelineAudio(timeline.audio, time, playing);
  const claimPlayback = usePlaybackFocus(pause);
  const spiral = timeline.scenes.length === 1 && timeline.scenes[0].composition?.motion?.effect === 'spiral';

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    if (!playing || !onPlayback) return;
    onPlayback(true);
    return () => onPlayback(false);
  }, [playing, onPlayback]);

  function pause() {
    audio.pause();
    setPlaying(false);
  }
  function restart() {
    claimPlayback();
    audio.sync(0, true, true);
    playback.restart();
  }
  function toggle() {
    if (playing) { pause(); return; }
    claimPlayback();
    audio.sync(time >= duration ? 0 : time, true, true);
    playback.toggle();
  }
  function readyToPlay() {
    if (started.current) return;
    started.current = true;
    setReady(true);
    restart();
  }

  return createPortal(<dialog ref={dialog} className="text-preview-dialog transition-preview-dialog" aria-labelledby={heading} onClose={onClose}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header><Eye size={17} /><h2 id={heading}>{t(title)}</h2>
      <button type="button" className="icon-button" aria-label={t('Előnézet bezárása')} onClick={() => dialog.current.close()}><X size={17} /></button>
    </header>
    <div ref={audio.element} hidden />
    <div className={`text-preview-stage${spiral ? ' motion-shadow-backdrop' : ''}`} aria-busy={!ready}>
      <Preview timeline={timeline} settings={settings} time={time} playing={playing} size={960} onReady={readyToPlay} label={t(title)} transparent={spiral} />
    </div>
    {audio.error && <p className="audio-editor-error" role="alert">{t(audio.error)}</p>}
    <footer className="transition-preview-footer">
      <PlaybackButtons playback={{ playing, toggle, restart }} />
      <RangeInput min={0} max={duration} step="any" value={time} aria-label={t(positionLabel)}
        onChange={(event) => { pause(); seek(Number(event.target.value)); }} />
      <span className="transition-time">{formatNumber(time, { maximumFractionDigits: 2 })} / {formatNumber(duration, { maximumFractionDigits: 2 })} {t('mp')}</span>
    </footer>
  </dialog>, document.body);
}
