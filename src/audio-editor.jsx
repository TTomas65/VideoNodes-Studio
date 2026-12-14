import { t } from './i18n';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AudioLines, Pause, Play, Upload, X } from 'lucide-react';
import { audioFileAccept, audioSeconds, prepareAudio } from './audio';
import { readLayerFile } from './layer-media';
import { usePlaybackFocus } from './playback';
import { RangeInput } from './range-input';

export default function AudioEditor({ data, onUpload, onClose }) {
  const dialog = useRef(null);
  const editorSize = useEditorSize();
  const input = useRef(null);
  const upload = useRef(null);
  const player = useRef(null);
  const title = useId();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [time, setTime] = useState(0);
  const [source, setSource] = useState('');
  const claimPlayback = usePlaybackFocus(() => player.current?.pause());

  useEffect(() => {
    dialog.current.showModal();
    const audio = player.current;
    return () => { upload.current?.abort(); audio.pause(); };
  }, []);

  useEffect(() => {
    if (!data.file) return;
    let active = true;
    let url;
    setSource('');
    readLayerFile(data.file).then((blob) => {
      if (active) setSource(url = URL.createObjectURL(blob));
    }).catch((issue) => { if (active) setError(issue.uiMessage ?? issue.message); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [data.file]);

  async function loadFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || upload.current) return;
    const controller = new AbortController();
    upload.current = controller;
    player.current.pause();
    setError('');
    setLoading(true);
    try {
      const audio = await prepareAudio(file, controller.signal);
      controller.signal.throwIfAborted();
      onUpload(audio);
    } catch (issue) {
      if (!controller.signal.aborted) setError(issue.uiMessage ?? (issue.message || "A hangfájlt nem sikerült betölteni."));
    } finally {
      if (upload.current === controller && !controller.signal.aborted) {
        upload.current = null;
        setLoading(false);
      }
    }
  }

  function togglePlayback() {
    const audio = player.current;
    if (!audio.paused) { audio.pause(); return; }
    setError('');
    claimPlayback();
    audio.play().catch((issue) => {
      if (issue.name !== 'AbortError' && dialog.current?.open) setError("A hangfájl lejátszása sikertelen.");
    });
  }

  return createPortal(<dialog className="audio-editor-dialog" ref={dialog} aria-labelledby={title} data-editor-expanded={editorSize.expanded}
    onClose={() => { upload.current?.abort(); player.current.pause(); onClose(); }}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header className="audio-editor-header">
      <AudioLines size={20} /><EditorHeading id={title}>{t("Hang szerkesztése")}</EditorHeading>
      <EditorSizeButton size={editorSize} />
      <button type="button" className="icon-button" aria-label={t("Hangszerkesztő bezárása")} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="audio-editor-body" aria-busy={loading}>
      <div className="audio-editor-file">
        <span className="audio-editor-file-icon"><AudioLines size={20} /></span>
        <div><strong className="audio-file-name" title={data.file?.name}>{data.file?.name ?? t("Feltöltésre vár")}</strong>
          <span>{t("Hangfájl")}</span>
        </div>
        <div className="audio-editor-duration"><output className="audio-length" aria-label={t("Hang hossza")}>{audioSeconds(data.duration)}</output>
          <span>{t("Időtartam")}</span>
        </div>
      </div>
      <input type="file" hidden ref={input} accept={audioFileAccept} aria-label={t("Hangfájl kiválasztása")} onChange={loadFile} />
      <audio ref={player} hidden src={source || undefined} preload="auto" onPlay={() => { setStarted(true); setPlaying(true); }}
        onLoadStart={() => { setStarted(false); setPlaying(false); setTime(0); }}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
      <div className="audio-editor-actions">
        <button type="button" className="button primary audio-upload" disabled={loading} onClick={() => input.current.click()}>
          <Upload size={16} /> {loading ? t("Hangfájl beolvasása…") : data.file ? t("Hangfájl cseréje") : t("Hangfájl feltöltése")}
        </button>
        <button type="button" className="icon-button audio-editor-play" disabled={loading || !source}
          aria-label={playing ? t("Hang szüneteltetése") : t("Hang lejátszása")} title={playing ? t("Hang szüneteltetése") : t("Hang lejátszása")} onClick={togglePlayback}>
          {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
      </div>
      {started && data.duration > 0 && <div className="audio-editor-seek">
        <RangeInput min={0} max={data.duration} step="any" value={Math.min(time, data.duration)}
          aria-label={t("Hang lejátszási pozíciója")} aria-valuetext={audioSeconds(time)}
          onChange={(event) => {
            const position = Number(event.target.value);
            player.current.currentTime = position;
            setTime(position);
          }} />
        <output>{audioSeconds(time)} / {audioSeconds(data.duration)}</output>
      </div>}
      {error && <p className="audio-editor-error" role="alert">{t(error)}</p>}
    </div>
    <footer className="audio-editor-footer"><button type="button" className="button" onClick={() => dialog.current.close()}>{t("Bezárás")}</button></footer>
  </dialog>, document.body);
}
