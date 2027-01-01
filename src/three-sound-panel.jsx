// What the editor of the AI Three.js card shows for sounds: the settings of the selected one, and
// the choice of the audio models the AI chat may use for music and speech.
import { useEffect, useRef, useState } from 'react';
import { CopyPlus, Eye, EyeOff, Play, RotateCcw, Square, Trash2, Volume2, Wand2 } from 'lucide-react';
import { getAiSession } from './ai-connections';
import { formatNumber, t } from './i18n';
import { readLayerFile } from './layer-media';
import { RangeInput } from './range-input';
import { ThreeParams } from './three-controls';
import { renderSound, soundErrorText } from './three-sound-render';
import { maxSoundCode, maxSynthSeconds } from './three-sounds';

const short = (value) => formatNumber(value, { maximumFractionDigits: 2 });
const problemText = (issue) => issue.uiMessage ? t(issue.uiMessage) : issue.message;

/** The controls a synthesised sound declares, and its error if it has one. */
function useSoundDescription(sound) {
  const [found, setFound] = useState({ controls: [], error: null });
  const synth = sound.code !== undefined;
  useEffect(() => {
    if (!synth) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      renderSound(sound).then(({ controls, error }) => {
        if (current) setFound({ controls, error: error ? soundErrorText(error) : null });
      }, (issue) => { if (current) setFound({ controls: [], error: problemText(issue) }); });
    }, 150);
    return () => { clearTimeout(timer); current = false; };
  }, [sound.id, sound.code, sound.values, sound.duration]);
  return synth ? found : { controls: [], error: null };
}

// Plays the selected sound alone, as its settings make it.
function useAudition(sound) {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(null);
  const player = useRef(null);
  const stop = () => {
    player.current?.stop();
    player.current = null;
    setPlaying(false);
  };
  useEffect(() => stop, [sound.id, sound.file, sound.offset, sound.duration, sound.volume]);
  async function start() {
    stop();
    setError(null);
    setPlaying(true);
    const audio = new Audio();
    let url = null;
    let ended = false;
    let timer = null;
    const held = { stop: () => {
      ended = true;
      clearTimeout(timer);
      audio.pause();
      if (url) URL.revokeObjectURL(url);
    } };
    player.current = held;
    try {
      const blob = await readLayerFile(sound.file);
      if (ended) return;
      url = URL.createObjectURL(blob);
      audio.src = url;
      audio.loop = Boolean(sound.loop);
      audio.volume = Math.min(1, sound.volume);
      audio.currentTime = sound.offset;
      audio.onended = stop;
      await audio.play();
      timer = setTimeout(stop, sound.duration * 1000);
    } catch (issue) {
      if (ended) return;
      stop();
      setError(problemText(issue));
    }
  }
  return { playing, error, start, stop };
}

export default function ThreeSoundPanel({ sound, onChange, onRun, onCopy, onRemove, onGenerator, endLabel = 'Tartson az animáció végéig' }) {
  const info = useSoundDescription(sound);
  const audition = useAudition(sound);
  const [code, setCode] = useState(sound.code ?? '');
  useEffect(() => { setCode(sound.code ?? ''); }, [sound.id, sound.code]);
  const synth = sound.code !== undefined;
  const slider = (key, label, max, step, factor, unit) => <label className="background-slider">
    <span>{label}<span>{short(sound[key] * factor)}{unit}</span></span>
    <RangeInput min={0} max={max} step={step} value={sound[key] * factor} aria-label={label}
      onChange={(event) => onChange({ [key]: Number(event.target.value) / factor })} />
  </label>;
  const seconds = (key, label, min, max) => <label className="field">{label}
    <input type="number" min={min} max={max} step={0.1} value={Number((sound[key] ?? 0).toFixed(2))} onChange={(event) =>
      onChange({ [key]: Math.min(max, Math.max(min, Number(event.target.value) || 0)) })} />
  </label>;
  const error = audition.error ?? info.error;

  return <div className="manim-block">
    {sound.port && <p className="library-note"><Volume2 size={14} /> {t('Bekötött hang: {0}. A fájlt a Hang kártyán cserélheted.', sound.file?.name ?? sound.name)}</p>}
    {!sound.port && !synth && <p className="library-note"><Volume2 size={14} /> {t('Hangmodellel készült felvétel.')} {sound.prompt}</p>}
    <label className="field">{t('Név')}
      <input value={sound.name} maxLength={80} onChange={(event) => onChange({ name: event.target.value || ' ' })} />
    </label>
    <button type="button" className="button" disabled={!sound.file} onClick={audition.playing ? audition.stop : audition.start}>
      {audition.playing ? <Square size={14} /> : <Play size={14} />} {t(audition.playing ? 'Leállítás' : 'Meghallgatás')}</button>
    {onGenerator && <button type="button" className="button" aria-haspopup="dialog" onClick={onGenerator}>
      <Wand2 size={14} /> {t('Megnyitás a generátorban')}</button>}
    {error && <p className="manim-error" role="alert">{error}</p>}
    {info.controls.length > 0 && <div className="three-params" key={sound.id}>
      <ThreeParams controls={info.controls} values={sound.values} images={[]}
        onChange={(key, value) => onChange({ values: { ...sound.values, [key]: value } })} />
      <button type="button" className="button" disabled={!sound.values} onClick={() => onChange({ values: undefined })}>
        <RotateCcw size={14} /> {t('Alapértékek a kód szerint')}</button>
    </div>}
    {slider('volume', t('Hangerő'), 200, 1, 100, '%')}
    {slider('fadeIn', t('Felfutás'), 5, 0.05, 1, ` ${t('mp')}`)}
    {slider('fadeOut', t('Lecsengés'), 5, 0.05, 1, ` ${t('mp')}`)}
    <div className="manim-row">
      {seconds('start', t('Kezdés (mp)'), 0, 600)}
      {seconds('duration', t('Hossz (mp)'), 0.05, synth ? maxSynthSeconds : 600)}
    </div>
    {!synth && <>
      {seconds('offset', t('Kezdés a hangfájlban (mp)'), 0, Math.max(0, (sound.length ?? 0) - 0.05))}
      <label className="manim-check">
        <input type="checkbox" checked={Boolean(sound.loop)} onChange={(event) => onChange({ loop: event.target.checked })} />
        <span>{t('Ismétlés, amíg a megadott hossz tart')}</span>
      </label>
      {!sound.open && <button type="button" className="button" onClick={() => onChange({ duration: null })}>
        {t(endLabel)}</button>}
    </>}
    {synth && <>
      <label className="field">{t('A hang kódja')}
        <textarea className="manim-code" value={code} spellCheck={false} maxLength={maxSoundCode} wrap="off"
          onChange={(event) => setCode(event.target.value)} onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) onRun(code);
          }} />
      </label>
      <button type="button" className="button primary" disabled={code === sound.code} onClick={() => onRun(code)}>
        <Play size={14} /> {t('Kód futtatása (Ctrl+Enter)')}</button>
    </>}
    <div className="manim-row">
      <button type="button" className="button" onClick={onCopy}><CopyPlus size={14} /> {t('Duplikálás')}</button>
      <button type="button" className="button" onClick={() => onChange({ hidden: !sound.hidden })}>
        {sound.hidden ? <Eye size={14} /> : <EyeOff size={14} />} {t(sound.hidden ? 'Megjelenítés' : 'Elrejtés')}</button>
      <button type="button" className="button" onClick={onRemove}><Trash2 size={14} /> {t('Törlés')}</button>
    </div>
  </div>;
}

/** The errors of the sound codes, by sound. */
export function useSoundErrors(sounds) {
  const [errors, setErrors] = useState(() => new Map());
  const written = sounds.filter((sound) => sound.code !== undefined);
  const key = JSON.stringify(written.map(({ id, code, values, duration }) => [id, code, values, duration]));
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const found = new Map();
      for (const sound of written) {
        try {
          const { error } = await renderSound(sound);
          if (error) found.set(sound.id, soundErrorText(error));
        } catch (issue) { found.set(sound.id, issue.uiMessage ? t(issue.uiMessage) : issue.message); }
      }
      if (current) setErrors(found);
    }, 200);
    return () => { current = false; clearTimeout(timer); };
  }, [key]);
  return errors;
}

// The value, once it has stayed the same for a moment: a clip being trimmed is not redrawn at every step.
export function useSettled(value, delay) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

const preferenceKey = 'videonodes-three-audio';

/** The audio models chosen for the AI chat, kept by the browser. */
export function readAudioChoice() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey));
    return { music: typeof saved?.music === 'string' ? saved.music : '',
      speech: typeof saved?.speech?.model === 'string' ? saved.speech : null };
  } catch { return { music: '', speech: null }; }
}

/** What askThree may use: nothing while OpenRouter is not connected. */
export const audioForRequest = (choice) => getAiSession('openrouter')
  ? { music: choice.music ? { model: choice.music } : null, speech: choice.speech } : {};

let catalogue = null;

export function ThreeAudioModels({ value, onChange }) {
  const connected = Boolean(getAiSession('openrouter'));
  const [found, setFound] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!connected) return undefined;
    let current = true;
    catalogue ??= import('./ai-audio').then(({ listAudioModels }) => listAudioModels());
    catalogue.then((models) => { if (current) setFound(models); }, (issue) => {
      catalogue = null;
      if (current) setError(problemText(issue));
    });
    return () => { current = false; };
  }, [connected]);

  const change = (next) => {
    onChange(next);
    try { localStorage.setItem(preferenceKey, JSON.stringify(next)); } catch { /* kept until the editor is closed */ }
  };
  const speech = (model) => {
    const chosen = found.speech.find(({ id }) => id === model);
    change({ ...value, speech: chosen ? { model, voice: chosen.voices[0] ?? '', formats: chosen.formats } : null });
  };
  const voices = found?.speech.find(({ id }) => id === value.speech?.model)?.voices ?? [];

  return <details className="manim-preset three-audio-models">
    <summary>{t('Hang: effektek, zene, beszéd')}</summary>
    <p className="library-note">{t('A hangeffekteket az AI kódként írja meg, és a program szintetizálja: ezt bármelyik modell tudja.')}</p>
    {!connected && <p className="library-note">{t('Zenéhez vagy beszédhez hangmodell kell: csatlakoztasd az OpenRoutert a Rendszerbeállításokban.')}</p>}
    {connected && !found && !error && <p className="library-note">{t('Hangmodellek betöltése…')}</p>}
    {error && <p className="manim-error" role="alert">{error}</p>}
    {connected && found && <div className="three-params">
      <label className="field">{t('Zenemodell (OpenRouter, fizetős)')}
        <select value={value.music} onChange={(event) => change({ ...value, music: event.target.value })}>
          <option value="">{t('Nincs: szintetizált zene')}</option>
          {found.music.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="field">{t('Beszédmodell (OpenRouter, fizetős)')}
        <select value={value.speech?.model ?? ''} onChange={(event) => speech(event.target.value)}>
          <option value="">{t('Nincs: nem készül beszéd')}</option>
          {found.speech.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {voices.length > 0 && <label className="field">{t('Beszélő hangja')}
        <select value={value.speech.voice} onChange={(event) => change({ ...value, speech: { ...value.speech, voice: event.target.value } })}>
          {voices.map((voice) => <option key={voice} value={voice}>{voice}</option>)}
        </select>
      </label>}
    </div>}
  </details>;
}
