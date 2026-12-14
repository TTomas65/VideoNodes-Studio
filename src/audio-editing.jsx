import { t } from './i18n';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AudioLines, MoveHorizontal, Scissors, Trash2, Volume2, X } from 'lucide-react';
import { Seconds } from './fields';
import { audioGain } from './audio-timeline';
import { readLayerFile } from './layer-media';

const analyzedFiles = new WeakMap();
const bins = 4096;

async function analyze(file) {
  const context = new OfflineAudioContext(1, 1, 12000);
  const blob = await readLayerFile(file);
  const audio = await context.decodeAudioData(await blob.arrayBuffer());
  const peaks = new Float32Array(bins);
  for (let channel = 0; channel < audio.numberOfChannels; channel += 1) {
    const samples = audio.getChannelData(channel);
    for (let i = 0; i < samples.length; i += 1) {
      const bin = Math.floor(i * bins / samples.length);
      peaks[bin] = Math.max(peaks[bin], Math.abs(samples[i]));
    }
  }
  return { duration: audio.duration, peaks };
}

export function useWaveforms(inputs) {
  const [waveforms, setWaveforms] = useState(() => new Map());
  useEffect(() => {
    let current = true;
    const files = new Set(inputs.map(({ data }) => data.file).filter(Boolean));
    Promise.all(Array.from(files, async (file) => {
      if (!analyzedFiles.has(file)) analyzedFiles.set(file, analyze(file).catch(() => null));
      return [file, await analyzedFiles.get(file)];
    })).then((entries) => { if (current) setWaveforms(new Map(entries)); });
    return () => { current = false; };
  }, [inputs]);
  return waveforms;
}

export function AudioWaveform({ clip, waveform }) {
  const canvas = useRef(null);
  const { offset, duration, fadeIn, fadeOut } = clip;
  useLayoutEffect(() => {
    const { width, height } = canvas.current;
    const ctx = canvas.current.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    const mid = height / 2;
    if (waveform) {
      const { peaks } = waveform;
      ctx.fillStyle = '#7fc7ffc7';
      for (let x = 0; x < width; x += 2) {
        const first = Math.floor((offset + x / width * duration) / waveform.duration * peaks.length);
        const last = Math.min(peaks.length, Math.ceil((offset + (x + 2) / width * duration) / waveform.duration * peaks.length));
        let peak = 0;
        for (let i = first; i < last; i += 1) peak = Math.max(peak, peaks[i]);
        const bar = Math.max(1, Math.min(1, peak) * height * .85);
        ctx.fillRect(x, mid - bar / 2, 1.5, bar);
      }
    }
    if (fadeIn || fadeOut) {
      ctx.fillStyle = '#08132676';
      ctx.strokeStyle = '#d4edffb8';
      ctx.beginPath();
      const envelope = { offset, start: 0, fadeIn, fadeOut };
      for (let x = 0; x <= width; x += 2) {
        ctx.lineTo(x, height - audioGain(envelope, x / width * duration) * (height - 2));
      }
      ctx.stroke();
      ctx.lineTo(width, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
    }
  }, [waveform, offset, duration, fadeIn, fadeOut]);
  return <canvas className="audio-waveform" ref={canvas} width={412} height={28} aria-hidden="true" />;
}

const digits = (value) => Math.round(value * 1000) / 1000;

export function AudioTools({ track, clip, canSplit, onSplit, onDelete, onMove, onFade, onClose }) {
  const duration = clip?.duration ?? 0;
  function fadeLength(key) {
    if (!clip?.[key]) return 0;
    const { start, length } = clip[key];
    return digits(Math.max(0, Math.min(clip.offset + duration, start + length) - Math.max(start, clip.offset)));
  }
  return <section className="video-audio-tools" aria-label={t("Hangsáv szerkesztése")}>
    <div className="video-editor-panel-bar">
      <AudioLines size={16} /><h3>{t("Hangszerkesztés")}</h3>
      <button type="button" className="icon-button" aria-label={t("Hangeszközök bezárása")} onClick={onClose}><X size={15} /></button>
    </div>
    <div className="video-audio-tools-body">
      <div className="audio-tools-source">
        <strong>{track.label}</strong><span title={track.name}>{track.name}</span>
      </div>
      <button className="button" type="button" disabled={!canSplit} onClick={onSplit} title={t("Vágás a lejátszófej helyén")}>
        <Scissors size={15} /> {t("Vágás a lejátszófejnél")}</button>
      <button className="button" type="button" disabled={!clip} onClick={onDelete}><Trash2 size={15} /> {t("Szakasz törlése")}</button>
      <label className="field"><span><MoveHorizontal size={14} /> {t("Szakasz kezdete")}</span>
        <Seconds label={t("Hangszakasz kezdete")} value={digits(clip?.start ?? 0)} min={0} max={Number.MAX_SAFE_INTEGER / 48000}
          disabled={!clip} onChange={(value) => { if (value !== digits(clip.start)) onMove(value); }} />
      </label>
      <label className="field"><span><Volume2 size={14} /> {t("Bekeverés")}</span>
        <Seconds label={t("Bekeverés hossza")} value={fadeLength('fadeIn')} min={0} max={duration} disabled={!clip}
          onChange={(value) => { if (value !== fadeLength('fadeIn')) onFade('fadeIn', value); }} />
      </label>
      <label className="field"><span><Volume2 size={14} /> {t("Lekeverés")}</span>
        <Seconds label={t("Lekeverés hossza")} value={fadeLength('fadeOut')} min={0} max={duration} disabled={!clip}
          onChange={(value) => { if (value !== fadeLength('fadeOut')) onFade('fadeOut', value); }} />
      </label>
    </div>
  </section>;
}

const meterSteps = 20;
const meterLabels = ['Bal', 'Jobb'];

export function AudioMeters({ readLevels, playing }) {
  const rails = useRef([]);
  useEffect(() => {
    let frame;
    let last;
    const displayed = [0, 0];
    function measure(now) {
      const elapsed = now - (last ?? now);
      last = now;
      const levels = playing ? readLevels() : [0, 0];
      rails.current.forEach((rail, channel) => {
        const peak = levels[channel];
        const fraction = Math.max(0, Math.min(1, (20 * Math.log10(peak) + 60) / 60));
        displayed[channel] = Math.max(fraction, displayed[channel] - elapsed / 600);
        const lit = Math.ceil(displayed[channel] * meterSteps);
        for (let i = 0; i < meterSteps; i += 1) rail.children[i].classList.toggle('lit', i < lit);
        rail.dataset.peak = String(peak);
      });
      frame = requestAnimationFrame(measure);
    }
    if (playing) frame = requestAnimationFrame(measure);
    else {
      for (const rail of rails.current) {
        rail.dataset.peak = '0';
        for (const segment of rail.children) segment.classList.remove('lit');
      }
    }
    return () => cancelAnimationFrame(frame);
  }, [playing, readLevels]);
  return <aside className="audio-meter" aria-label={t("Sztereó hangerőszint")} title={t("Digitális csúcsszint (dBFS)")}>
    <div className="audio-meter-display" aria-hidden="true">
      <div className="audio-meter-scale"><span>0</span><span>−20</span><span>−40</span><span>−60</span></div>
      {meterLabels.map((label, index) => <div key={label} className="audio-meter-rail" ref={(rail) => { rails.current[index] = rail; }}>
        {Array.from({ length: meterSteps }, (_, segment) => <i key={segment} />)}
      </div>)}
    </div>
    <span className="audio-meter-legend" aria-hidden="true">{t("B J")}</span>
  </aside>;
}
