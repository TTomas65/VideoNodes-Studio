// The editor of the sound effects card: library, mixed wave, inspector with AI chat and a timeline
// of sound tracks. Its timeline works like that of the AI Three.js editor, with which it shares styles.
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  AudioWaveform as WaveIcon, ChevronDown, ClipboardPaste, Copy, CopyPlus, Download, Eye, EyeOff, FolderOpen, Pause, Play, Plus, Redo2,
  RotateCcw, Save, Scissors, Send, Trash2, Undo2, Upload, Volume2, Wand2, X,
} from 'lucide-react';
import { getActiveAiConnection, getAiConnectionRevision, subscribeAiConnection } from './ai-connections';
import { sourcePayload } from './ai-sources';
import AiSources from './ai-sources-panel';
import { AudioWaveform, useWaveforms } from './audio-editing';
import { clipsSpan, copyToClipboard, placeClips, useClipboard } from './clip-clipboard';
import { ClipButtons, ClipMenu, useClipShortcuts } from './clip-tools';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { formatNumber, t } from './i18n';
import { AiProgress, AiStats, useAiRun } from './manim-ai-status';
import ManimClearDialog from './manim-clear-dialog';
import ManimSaveDialog from './manim-save-dialog';
import { manimFrame } from './manim-settings';
import ManimTimelineScroll, { timelineView } from './manim-timeline-scroll';
import { usePlayback, usePlaybackFocus } from './playback';
import { downloadDocument } from './save-library';
import { askSfx, generateRecording } from './sfx-ai';
import { isSavedSfxTimeline, saveSfxSound, saveSfxTimeline, sfxExamples, sfxTimelineContent } from './sfx-library';
import SfxLibraryDialog from './sfx-library-dialog';
import { defaultSfx, readSfx, sfxScene, storedSfxScene, withSfxTimeline } from './sfx-settings';
import SoundGeneratorDialog from './sound-generator-dialog';
import { isGeneratorCode } from './sound-generator';
import { mixSoundClips, soundMixFile } from './sound-mix';
import { localizedThreeCode } from './three-blocks';
import { soundGroups, threeSoundDragType as soundDragType, threeSoundPresets } from './three-sound-library';
import ThreeSoundPanel, { audioForRequest, readAudioChoice, ThreeAudioModels, useSettled, useSoundErrors } from './three-sound-panel';
import { renderSound, soundFileSeconds } from './three-sound-render';
import {
  freeSoundTrack, maxSoundData, maxSoundTracks, maxThreeSounds, readThreeSound, soundInputKey, soundsEnd, storedThreeSound,
  threeSoundClips,
} from './three-sounds';
import { useTimelineAudio } from './timeline-audio';
import './layer-effect.css';
import './manim.css';
import './three.css';
import './sfx.css';

const snap = (seconds) => Math.max(0, Math.round(seconds / manimFrame) * manimFrame);
const short = (value) => formatNumber(value, { maximumFractionDigits: 2 });
const rulerSteps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120];
const maxSeconds = 600;
const historyLimit = 100;
const stepGap = 600;
const lengthOf = (sound) => sound.duration ?? sound.length ?? 1;
const tracksFor = (sounds, most) => sounds.reduce((count, sound) => Math.max(count, sound.track + 1), most);
const problemText = (issue) => issue.uiMessage ? t(issue.uiMessage) : issue.message;
const audioTypes = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4',
  aac: 'audio/aac', flac: 'audio/flac', weba: 'audio/webm' };

const emptyCode = `const P = params({
  pitch: { value: 440, label: 'Hangmagasság (Hz)', min: 50, max: 4000, step: 1 },
});
sound.tone({ freq: P.pitch, gain: { attack: 0.01, release: 0.2, peak: 0.5 } });`;

const presetSource = (preset) => ({ name: t(preset.name), code: localizedThreeCode(preset.code), duration: preset.duration });

/** Undo and redo of what the editor works on. `quiet` marks the next change as one the user did not make. */
function useHistory(draft, dropped, restore, drag) {
  const held = useRef(null);
  const [, setSteps] = useState(0);
  const content = (state, gone) => JSON.stringify([state.soundTracks, [...gone],
    state.sounds.map((sound) => sound.file ? { ...sound, file: sound.file.id } : sound)]);
  held.current ??= { past: [], future: [], now: { draft, dropped }, content: content(draft, dropped), at: 0, group: null, silent: false };
  useEffect(() => {
    const history = held.current;
    const next = content(draft, dropped);
    const silent = history.silent;
    history.silent = false;
    if (next !== history.content && !silent) {
      const group = drag.current;
      const together = group ? history.group === group : performance.now() - history.at < stepGap;
      if (!together) history.past = [...history.past.slice(1 - historyLimit), history.now];
      history.future = [];
      history.at = performance.now();
      history.group = group;
      setSteps((value) => value + 1);
    }
    history.now = { draft, dropped };
    history.content = next;
  }, [draft, dropped]);
  const step = (from, to) => {
    const history = held.current;
    const state = history[from].pop();
    if (!state) return;
    history[to].push(history.now);
    history.now = state;
    history.content = content(state.draft, state.dropped);
    history.at = 0;
    restore(state);
    setSteps((value) => value + 1);
  };
  return {
    canUndo: held.current.past.length > 0,
    canRedo: held.current.future.length > 0,
    undo: () => step('past', 'future'),
    redo: () => step('future', 'past'),
    quiet: () => { held.current.silent = true; },
  };
}

// The whole timeline mixed, as the cards wired to this one get it.
function MixView({ file, duration, time, onSeek }) {
  const canvas = useRef(null);
  const inputs = useMemo(() => file ? [{ data: { file } }] : [], [file]);
  const waveform = useWaveforms(inputs).get(file);
  useEffect(() => {
    const { width, height } = canvas.current;
    const context = canvas.current.getContext('2d');
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#ffffff24';
    context.fillRect(0, height / 2, width, 1);
    if (!waveform) return;
    context.fillStyle = '#e8c27a';
    const { peaks } = waveform;
    for (let x = 0; x < width; x += 3) {
      const first = Math.floor(x / width * peaks.length);
      const last = Math.max(first + 1, Math.ceil((x + 3) / width * peaks.length));
      let peak = 0;
      for (let i = first; i < last && i < peaks.length; i++) peak = Math.max(peak, peaks[i]);
      const bar = Math.max(1, Math.min(1, peak) * height * 0.92);
      context.fillRect(x, (height - bar) / 2, 2, bar);
    }
  }, [waveform]);
  const seek = (event) => {
    if (!duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * duration);
  };
  return <div className="sfx-mix" onPointerDown={seek}>
    <canvas ref={canvas} width={900} height={200} role="img" aria-label={t('A teljes hangkeverék hullámformája')} />
    {duration > 0 ? <div className="sfx-mix-head" style={{ left: `${Math.min(100, time / duration * 100)}%` }} aria-hidden="true" />
      : <p>{t('Adj hangot az idővonalhoz a blokktárból, a generátorral vagy az AI-val.')}</p>}
  </div>;
}

export default function SfxEditor({ cardId, data, inputs: wired, onApply, onDisconnect, onClose }) {
  const dialog = useRef(null);
  const lanes = useRef(null);
  const drag = useRef(null);
  const request = useRef(null);
  const savedContent = useRef(null);
  const clearMenu = useRef(null);
  const audition = useRef(null);
  const fileInput = useRef(null);
  // Wires removed in the editor are only cut on the card when the changes are applied.
  const [dropped, setDropped] = useState(() => new Set());
  const inputs = useMemo(() => wired.filter((input) => !dropped.has(soundInputKey(input))), [wired, dropped]);
  const heading = useId();
  const editorSize = useEditorSize();
  const [draft, setDraft] = useState(() => ({ soundPorts: data.soundPorts ?? 1, ...storedSfxScene(sfxScene(readSfx(data), inputs)) }));
  const initial = useRef(draft);
  const [selection, setSelection] = useState(() => draft.sounds[0] ? [draft.sounds[0].id] : []);
  const select = (id) => setSelection(id ? [id] : []);
  const [view, setView] = useState(null);
  const [marquee, setMarquee] = useState(null);
  const trackArea = useRef(null);
  const [tab, setTab] = useState('block');
  const [menu, setMenu] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [generator, setGenerator] = useState(null);
  const [saving, setSaving] = useState(null);
  const [clearing, setClearing] = useState(null);
  const [status, setStatus] = useState(null);
  const [search, setSearch] = useState('');
  const [chat, setChat] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [audioChoice, setAudioChoice] = useState(readAudioChoice);
  const [direct, setDirect] = useState({ kind: 'speech', text: '' });
  const clipboard = useClipboard();
  const ai = useAiRun();
  const busy = Boolean(ai.run);
  useSyncExternalStore(subscribeAiConnection, getAiConnectionRevision);
  const connection = getActiveAiConnection();

  const shown = useMemo(() => sfxScene(draft, inputs), [draft, inputs]);
  const sounds = shown.sounds;
  const clips = useMemo(() => threeSoundClips(sounds).map((clip) => ({ ...clip, port: clip.id })), [shown]);
  const duration = clips.length ? soundsEnd(sounds) : 0;
  const playback = usePlayback(Math.max(duration, manimFrame), true, false);
  const claim = usePlaybackFocus(() => playback.setPlaying(false));
  const heard = useTimelineAudio(clips, playback.time, playback.playing, true);
  const soundErrors = useSoundErrors(sounds);
  const waveSources = useMemo(() => sounds.filter((sound) => sound.file).map((sound) => ({ data: { file: sound.file } })), [shown]);
  const waveforms = useWaveforms(useSettled(waveSources, 250));
  const settled = useSettled(clips, 350);
  const mixFile = useMemo(() => settled.length
    ? soundMixFile(settled, Math.max(...settled.map((clip) => clip.end)), 'mix.wav') : null, [settled]);
  const chosen = sounds.filter((sound) => selection.includes(sound.id));
  const selected = chosen.length === 1 ? chosen[0] : null;
  const rows = shown.soundTracks;
  const span = Math.max(10, Math.ceil(duration * 1.15));
  const total = Math.max(span, view ? view.from + view.length : 0);
  const visible = view ? timelineView(view.from, view.length, total) : { from: 0, length: span };
  const place100 = (seconds) => `${(seconds - visible.from) / visible.length * 100}%`;
  const rulerStep = rulerSteps.find((step) => visible.length / step <= 12) ?? 120;
  const marks = Array.from({ length: Math.floor((visible.from + visible.length) / rulerStep) - Math.ceil(visible.from / rulerStep) + 1 },
    (_, index) => Number(((Math.ceil(visible.from / rulerStep) + index) * rulerStep).toFixed(2)));

  const history = useHistory(draft, dropped, (state) => {
    setDraft(state.draft);
    setDropped(state.dropped);
  }, drag);
  // Ctrl+Z and Ctrl+Y, except where they belong to a text being typed.
  function historyKey(event) {
    const key = event.key.toLowerCase();
    if (generator || !(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y')) return;
    if (event.target.matches('textarea, input:not([type=range]):not([type=color]):not([type=checkbox])')) return;
    event.preventDefault();
    if (key === 'y' || event.shiftKey) history.redo();
    else history.undo();
  }
  const keys = useRef(historyKey);
  keys.current = historyKey;
  useEffect(() => {
    const listen = (event) => keys.current(event);
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, []);

  const stopAudition = () => {
    audition.current?.audio?.pause();
    if (audition.current?.url) URL.revokeObjectURL(audition.current.url);
    audition.current = null;
  };
  useEffect(() => {
    dialog.current.showModal();
    return () => {
      request.current?.abort();
      stopAudition();
    };
  }, []);
  // A card wired in while the editor is open gets its clip in the draft too.
  useEffect(() => setDraft((current) => {
    const placed = new Set(current.sounds.filter((sound) => sound.port).map(soundInputKey));
    if (inputs.every((input) => placed.has(soundInputKey(input)))) return current;
    history.quiet();
    return { ...current, ...storedSfxScene(sfxScene(current, inputs)) };
  }), [inputs]);
  useEffect(() => {
    if (!menuOpen) return;
    const outside = (event) => { if (!clearMenu.current.contains(event.target)) setMenuOpen(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [menuOpen]);
  useEffect(() => {
    if (!playback.playing) return;
    stopAudition();
    claim();
  }, [playback.playing]);
  // A zoomed timeline turns the page as the playhead runs off it.
  useEffect(() => {
    if (view && playback.playing && (playback.time < view.from || playback.time > view.from + view.length)) {
      setView({ from: playback.time, length: view.length });
    }
  }, [playback.time, playback.playing]);
  // Ctrl + wheel zooms around the pointer, Shift + wheel scrolls.
  useEffect(() => {
    const element = trackArea.current;
    const wheel = (event) => {
      const sideways = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (!event.ctrlKey && !event.metaKey && !sideways) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const at = (event.clientX - rect.left) / rect.width;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      const length = sideways ? visible.length : visible.length * (delta < 0 ? 1 / 1.2 : 1.2);
      const from = sideways ? visible.from + Math.sign(delta) * visible.length / 10 : visible.from + at * (visible.length - length);
      setView(timelineView(from, length, Math.max(span, visible.from + visible.length)));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [visible.from, visible.length, span]);

  // ── changing sounds ──
  const patchSound = (id, change) => setDraft((current) => {
    const next = current.sounds.map((sound) => sound.id === id ? readThreeSound({ ...sound, ...change }, id) : sound);
    return { ...current, sounds: next, soundTracks: tracksFor(next, current.soundTracks) };
  });

  // Sound code edited by hand: a control whose default changed in the code follows the code.
  async function runSound(sound, next) {
    if (next === sound.code) return;
    let values = sound.values;
    if (values) {
      try {
        const [was, now] = await Promise.all([sound.code, next].map(async (code) => Object.fromEntries((await renderSound(
          { code, duration: 0.5 })).controls.map((control) => [control.key, control.initial]))));
        values = Object.fromEntries(Object.entries(values).filter(([key]) => was[key] === now[key]));
      } catch { /* the sound reports the error of the code itself */ }
    }
    patchSound(sound.id, { code: next, values });
  }

  const full = () => setStatus({ error: true, text: t('Legfeljebb {0} hang fér el a kártyán.', maxThreeSounds) });

  function addSound(source, placement = {}) {
    if (draft.sounds.length >= maxThreeSounds) {
      full();
      return false;
    }
    const start = snap(placement.start ?? playback.time);
    const track = placement.track ?? freeSoundTrack(shown.sounds, shown.soundTracks, start, source.duration ?? source.length ?? 1);
    const sound = readThreeSound({ ...source, start, track }, crypto.randomUUID());
    setDraft((current) => ({ ...current, sounds: [...current.sounds, sound], soundTracks: Math.max(current.soundTracks, track + 1) }));
    select(sound.id);
    setTab('block');
    if (view && (start < view.from || start >= view.from + view.length)) setView({ from: start, length: view.length });
    return true;
  }

  // Audio files of the user become recordings of their own, one after the other.
  async function addFiles(files, placement = {}) {
    let start = placement.start ?? playback.time;
    for (const file of files) {
      const extension = file.name.split('.').pop().toLowerCase();
      const type = file.type.startsWith('audio/') ? file.type : audioTypes[extension];
      try {
        if (!type) throw new Error(t('Nem támogatott médiafájl: {0}', file.name));
        if (file.size * 4 / 3 > maxSoundData - 100) {
          throw new Error(t('A(z) „{0}” túl nagy ({1} MB-nál hosszabb felvételt Hang kártyán kösd be).', file.name, 12));
        }
        const blob = new Blob([file], { type });
        const length = await soundFileSeconds(blob);
        const src = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        const name = file.name.replace(/\.[^.]+$/, '').slice(0, 80);
        if (!addSound({ name, file: { src, name: file.name }, length, duration: length }, { ...placement, start })) break;
        start += length;
      } catch (issue) {
        setStatus({ error: true, text: issue.name === 'EncodingError' ? t('Nem támogatott médiafájl: {0}', file.name) : problemText(issue) });
      }
    }
  }

  async function listen(preset) {
    stopAudition();
    playback.setPlaying(false);
    const held = {};
    audition.current = held;
    try {
      const { blob } = await renderSound(presetSource(preset));
      if (audition.current !== held) return;
      held.url = URL.createObjectURL(blob);
      held.audio = new Audio(held.url);
      await held.audio.play();
    } catch (issue) {
      if (audition.current === held) setStatus({ error: true, text: problemText(issue) });
    }
  }

  function remove(ids) {
    // A wired input lasts as long as its cable does: its last clip can only be hidden here.
    const plug = soundInputKey;
    const kept = new Set(draft.sounds.filter((sound) => sound.port && !ids.includes(sound.id)).map(plug));
    const hiding = new Set();
    for (const sound of draft.sounds) {
      if (!sound.port || !ids.includes(sound.id) || kept.has(plug(sound))) continue;
      kept.add(plug(sound));
      hiding.add(sound.id);
    }
    setDraft((current) => ({ ...current, sounds: current.sounds.filter((sound) => !ids.includes(sound.id) || hiding.has(sound.id))
      .map((sound) => hiding.has(sound.id) ? { ...sound, hidden: true } : sound) }));
    setSelection((current) => current.filter((id) => !ids.includes(id) || hiding.has(id)));
  }

  function shift(moving, seconds, tracks) {
    const by = Math.max(-Math.min(...moving.map((item) => item.start)),
      Math.min(maxSeconds - Math.max(...moving.map((item) => item.start)), Math.round(seconds / manimFrame) * manimFrame));
    const down = Math.max(-Math.min(...moving.map((item) => item.track)),
      Math.min(shown.soundTracks - 1 - Math.max(...moving.map((item) => item.track)), tracks));
    const moved = new Map(moving.map((item) => [item.id, item]));
    setDraft((current) => ({ ...current, sounds: current.sounds.map((sound) => {
      const item = moved.get(sound.id);
      return item ? readThreeSound({ ...sound, start: item.start + by, track: item.track + down }, sound.id) : sound;
    }) }));
  }

  const hideChosen = (hidden) => setDraft((current) => ({ ...current,
    sounds: current.sounds.map((sound) => selection.includes(sound.id) ? { ...sound, hidden } : sound) }));

  // ── copy, paste, duplicate ──
  const clipsOf = (items) => ({ cardId, blockKind: null, blocks: [],
    sounds: items.map((item) => ({ ...storedThreeSound(item), span: item.duration })) });
  // A wired sound belongs to the card it was copied from.
  const pasteable = clipboard?.sounds.filter((sound) => !sound.port || clipboard.cardId === cardId) ?? [];

  function insert(copies, at) {
    if (!copies.length) return;
    if (draft.sounds.length + copies.length > maxThreeSounds) {
      full();
      return;
    }
    const added = placeClips(copies, shown.sounds, { from: clipsSpan(copies).from, at: snap(at), maxTracks: maxSoundTracks })
      .map((sound) => readThreeSound(sound, crypto.randomUUID()));
    setDraft((current) => ({ ...current, sounds: [...current.sounds, ...added], soundTracks: tracksFor(added, current.soundTracks) }));
    setSelection(added.map((sound) => sound.id));
  }

  function copyChosen() {
    if (!chosen.length) return;
    copyToClipboard(clipsOf(chosen));
    setStatus({ text: t('{0} elem a vágólapra került.', chosen.length) });
  }
  function cutChosen() {
    if (!chosen.length) return;
    copyChosen();
    remove(chosen.map((item) => item.id));
  }
  const pasteClips = (at = playback.time) => {
    if (pasteable.length) insert(pasteable, at);
    else setStatus({ text: t('Nincs beilleszthető elem a vágólapon.') });
  };
  // The duplicates follow the last of the originals, arranged as they were.
  const duplicateChosen = () => { if (chosen.length) insert(clipsOf(chosen).sounds, clipsSpan(chosen).to); };
  useClipShortcuts(dialog, { copy: copyChosen, cut: cutChosen, paste: () => pasteClips(), duplicate: duplicateChosen });

  function openMenu(event, item) {
    event.preventDefault();
    event.stopPropagation();
    drag.current = null;
    if (item && !selection.includes(item.id)) select(item.id);
    setMenu({ x: event.clientX, y: event.clientY, time: item ? null : timeAt(event.clientX) });
  }
  const menuItems = () => [
    { label: 'Másolás a vágólapra', keys: 'Ctrl+C', icon: Copy, disabled: !chosen.length, run: copyChosen },
    { label: 'Kivágás', keys: 'Ctrl+X', icon: Scissors, disabled: !chosen.length, run: cutChosen },
    { label: menu.time === null ? 'Beillesztés a lejátszófejhez' : 'Beillesztés ide', keys: 'Ctrl+V', icon: ClipboardPaste,
      disabled: !pasteable.length, run: () => pasteClips(menu.time ?? playback.time) },
    { label: 'Duplikálás', keys: 'Ctrl+D', icon: CopyPlus, disabled: !chosen.length, run: duplicateChosen },
    { label: 'Törlés', keys: 'Delete', icon: Trash2, disabled: !chosen.length, run: () => remove(chosen.map((entry) => entry.id)) },
  ];

  // ── saves ──
  const ownWork = () => draft.sounds.some((sound) => !sound.port);
  function loadTimeline(timeline) {
    if (ownWork() && !window.confirm(t('A jelenlegi idővonal lecserélődik. Folytatod?'))) return false;
    const next = { ...draft, ...storedSfxScene(sfxScene(withSfxTimeline(draft, timeline), inputs)) };
    setDraft(next);
    select(next.sounds[0]?.id);
    setView(null);
    playback.setPlaying(false);
    playback.seek(0);
    return true;
  }
  const saved = (destination) => setStatus({ text: t(destination === 'folder' ? 'A mentés a kijelölt mappába került.' : 'A mentés letöltése elindult.') });
  const saveTimeline = async (name) => {
    const destination = await saveSfxTimeline(name, draft);
    savedContent.current = sfxTimelineContent(draft);
    return destination;
  };

  function clearTimeline(wiring) {
    playback.setPlaying(false);
    playback.seek(0);
    select(null);
    setView(null);
    if (wiring) setDropped(new Set(wired.map(soundInputKey)));
    setDraft((current) => {
      const kept = wiring ? [] : current.sounds.filter((sound) => sound.port);
      return { ...current, sounds: kept, soundTracks: tracksFor(kept, defaultSfx.soundTracks) };
    });
  }

  // Asks for a save first if the sounds about to be removed exist nowhere else.
  async function requestClear(wiring) {
    setMenuOpen(false);
    if (!ownWork()) return clearTimeline(wiring);
    const content = sfxTimelineContent(draft);
    const known = content === savedContent.current
      || sfxExamples().some(({ data: example }) => sfxTimelineContent(example) === content)
      || await isSavedSfxTimeline(draft).catch(() => false);
    if (known) return clearTimeline(wiring);
    setClearing({ wiring });
  }

  async function download() {
    try {
      downloadDocument(await mixSoundClips(clips, duration), `${t('hangeffektek')}.wav`);
    } catch (issue) { setStatus({ error: true, text: problemText(issue) }); }
  }

  // ── AI ──
  // Works what the model made into the draft, which may have been edited while it worked.
  function takeSounds(before, result, removedBefore = true) {
    const was = new Map(before.map((sound) => [sound.id, JSON.stringify(storedThreeSound(sound))]));
    const altered = new Map(result.filter((sound) => was.get(sound.id) !== JSON.stringify(sound)).map((sound) => [sound.id, sound]));
    const silenced = new Set(removedBefore ? [...was.keys()].filter((id) => !result.some((sound) => sound.id === id)) : []);
    setDraft((current) => {
      const next = [...current.sounds.filter((sound) => !silenced.has(sound.id)).map((sound) => altered.get(sound.id) ?? sound),
        ...[...altered.values()].filter((sound) => !current.sounds.some((item) => item.id === sound.id))].slice(0, maxThreeSounds);
      return { ...current, sounds: next, soundTracks: tracksFor(next, current.soundTracks) };
    });
    const ordered = [...altered.values()].sort((a, b) => a.start - b.start || a.track - b.track);
    if (ordered.length) {
      setSelection(ordered.map((sound) => sound.id));
      setView(null);
      playback.setPlaying(false);
      playback.seek(ordered[0].start, maxSeconds);
    }
  }

  async function run(text, work) {
    const controller = new AbortController();
    request.current = controller;
    ai.begin();
    setChat((entries) => [...entries, { role: 'user', text }]);
    try {
      const { reply, failed, stats } = await work(controller.signal);
      const problems = failed.map(({ name, error }) => `${name}: ${error}`).join('\n');
      setChat((entries) => [...entries, { role: 'ai', stats, text: [reply || t('Elkészült.'),
        problems && `${t('Ezek a hangok még hibásak:')}\n${problems}`].filter(Boolean).join('\n\n') }]);
      return true;
    } catch (issue) {
      if (!controller.signal.aborted) setChat((entries) => [...entries, { role: 'error', text: problemText(issue) }]);
      return false;
    } finally {
      if (request.current === controller) {
        request.current = null;
        ai.end();
      }
    }
  }

  async function ask(event) {
    event.preventDefault();
    if (busy || !prompt.trim()) return;
    const text = prompt.trim();
    setPrompt('');
    const past = chat.filter((entry) => entry.role === 'user').map((entry) => entry.text);
    const before = shown.sounds;
    const done = await run(text, async (signal) => {
      const result = await askSfx({ request: text, data: shown, selected: selected?.id, history: past,
        sources: await sourcePayload(cardId), audio: audioForRequest(audioChoice), signal, progress: ai.progress });
      takeSounds(before, result.sounds);
      return result;
    });
    if (!done) setPrompt(text);
  }

  // Speech or music straight from an audio model, with no text model in between.
  const recorders = audioForRequest(audioChoice);
  const kinds = [['speech', 'Beszéd'], ['music', 'Zene']].filter(([key]) => recorders[key]);
  const directKind = recorders[direct.kind] ? direct.kind : kinds[0]?.[0];
  async function record() {
    const text = direct.text.trim();
    if (busy || !text || !directKind) return;
    const start = snap(playback.time);
    const track = freeSoundTrack(shown.sounds, shown.soundTracks, start, 5);
    await run(text, async (signal) => {
      const made = await generateRecording({ kind: directKind, text, audio: recorders, start, track, sounds: [], signal, progress: ai.progress });
      if (made.sounds.length) takeSounds([], made.sounds.map(storedThreeSound), false);
      return { reply: made.sounds.length ? t('A felvétel az idővonalra került.') : '', failed: made.failed };
    });
  }

  // ── dragging clips on the timeline ──
  const timeAt = (clientX) => {
    const rect = lanes.current.getBoundingClientRect();
    return Math.max(0, visible.from + (clientX - rect.left) / rect.width * visible.length);
  };
  const laneHeight = () => lanes.current.firstElementChild.offsetHeight;
  const trackAt = (clientY) => Math.max(0, Math.min(rows - 1,
    Math.floor((clientY - lanes.current.getBoundingClientRect().top) / laneHeight())));

  // Clip edges, the start and the playhead attract what is dragged near them.
  function magnet(time, ids) {
    const reach = visible.length / lanes.current.clientWidth * 7;
    const points = [0, playback.time, ...sounds.filter((item) => !ids.includes(item.id))
      .flatMap((item) => [item.start, item.start + item.duration])];
    const near = points.reduce((best, mark) => Math.abs(mark - time) < Math.abs(best - time) ? mark : best, Infinity);
    return Math.abs(near - time) <= reach ? near : null;
  }

  function startDrag(event, held) {
    drag.current = { ...held, fit: !view, x: event.clientX, y: event.clientY, from: timeAt(event.clientX) };
    if (!view) setView(visible);
    lanes.current.setPointerCapture(event.pointerId);
  }

  const adds = (event) => event.ctrlKey || event.metaKey || event.shiftKey;

  function holdClip(event, sound, kind) {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.closest('.manim-clip').focus();
    playback.setPlaying(false);
    if (kind === 'move' && adds(event)) {
      setSelection((current) => current.includes(sound.id) ? current.filter((id) => id !== sound.id) : [...current, sound.id]);
      return;
    }
    const group = kind === 'move' && selection.includes(sound.id) && chosen.length > 1 ? chosen : [sound];
    if (group.length === 1) select(sound.id);
    startDrag(event, { kind, id: sound.id, start: sound.start, duration: sound.duration, row: sound.track,
      items: group.map(({ id, start, track }) => ({ id, start, track })) });
  }

  function holdLanes(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    playback.setPlaying(false);
    const kept = adds(event) ? selection : [];
    setSelection(kept);
    startDrag(event, { kind: 'box', kept, top: event.clientY - lanes.current.getBoundingClientRect().top });
  }

  function moveOnTimeline(event) {
    const held = drag.current;
    if (!held) return;
    if (!held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) < 4) return;
    held.moved = true;
    const rect = lanes.current.getBoundingClientRect();
    const beyond = event.clientX > rect.right ? 1 : event.clientX < rect.left ? -1 : 0;
    if (beyond) setView((current) => ({ ...current, from: Math.max(0, current.from + beyond * current.length / 50) }));
    if (held.kind === 'box') {
      const top = Math.max(0, Math.min(rect.height - 1, event.clientY - rect.top));
      const [left, right] = [held.from, timeAt(event.clientX)].sort((a, b) => a - b);
      const [upper, lower] = [held.top, top].sort((a, b) => a - b);
      const [first, last] = [upper, lower].map((y) => Math.floor(y / laneHeight()));
      setMarquee({ left, right, upper, lower });
      setSelection([...new Set([...held.kept, ...sounds.filter((item) => item.track >= first && item.track <= last
        && item.start < right && item.start + item.duration > left).map((item) => item.id)])]);
      return;
    }
    const delta = timeAt(event.clientX) - held.from;
    const ids = held.items.map((item) => item.id);
    if (held.kind === 'trim') {
      const end = held.start + held.duration + delta;
      let length = Math.max(manimFrame, snap(magnet(end, ids) ?? end) - held.start);
      const sound = sounds.find((item) => item.id === held.id);
      // A recording played once cannot last longer than what is left of its file.
      if (sound.code === undefined && !sound.loop) length = Math.min(length, Math.max(manimFrame, sound.length - sound.offset));
      patchSound(held.id, { duration: length });
      return;
    }
    let start = held.start + delta;
    const head = magnet(start, ids);
    const tail = magnet(start + held.duration, ids);
    if (head !== null) start = head;
    else if (tail !== null) start = tail - held.duration;
    shift(held.items, start - held.start, trackAt(event.clientY) - held.row);
  }

  const release = () => {
    const held = drag.current;
    drag.current = null;
    if (!held) return;
    if (held.fit) setView(null);
    setMarquee(null);
    if (held.kind === 'move' && !held.moved && held.items.length > 1) select(held.id);
  };

  function clipKey(event, sound) {
    const ids = selection.includes(sound.id) ? selection : [sound.id];
    if (event.key === 'Delete') remove(ids);
    else if (event.key === 'Enter' || event.key === ' ') select(sound.id);
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') setSelection(sounds.map(({ id }) => id));
    else if (event.key === 'Escape' && selection.length > 1) select(sound.id);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      shift(sounds.filter((item) => ids.includes(item.id)), event.key === 'ArrowLeft' ? -0.1 : 0.1, 0);
    } else return;
    event.preventDefault();
  }

  const takes = (event) => event.dataTransfer.types.includes(soundDragType) || event.dataTransfer.types.includes('Files');
  function dropOnTimeline(event) {
    const value = event.dataTransfer.getData(soundDragType);
    const files = [...event.dataTransfer.files];
    if (!value && !files.length) return;
    event.preventDefault();
    const placement = { start: timeAt(event.clientX), track: trackAt(event.clientY) };
    if (value) addSound(JSON.parse(value), placement);
    else addFiles(files, placement);
  }

  // ── closing ──
  const apply = () => {
    initial.current = draft;
    onApply(readSfx(draft));
    if (!dropped.size) return;
    onDisconnect(wired.filter((input) => dropped.has(soundInputKey(input))).map(({ port }) => port));
    setDropped(new Set());
  };
  const changed = () => dropped.size > 0 || JSON.stringify(readSfx(draft)) !== JSON.stringify(readSfx(initial.current));
  const close = () => {
    if (!changed() || window.confirm(t('A módosítások elvesznek. Bezárod a szerkesztőt?'))) dialog.current.close();
  };
  const clipPlace = (item) => ({ left: place100(item.start), width: `${item.duration / visible.length * 100}%`,
    ...(item.start < visible.from && { paddingLeft: `calc(${(visible.from - item.start) / visible.length * 100}% + 7px)` }) });
  const drawn = new Map(clips.map((clip) => [clip.id, clip]));
  const words = search.trim().toLocaleLowerCase();
  const matches = (preset) => !words || t(preset.name).toLocaleLowerCase().includes(words);

  return createPortal(<dialog ref={dialog} className="gradient-dialog layer-effect-dialog manim-dialog three-dialog sfx-dialog"
    aria-labelledby={heading} data-editor-expanded={editorSize.expanded} data-editor="true"
    onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}
    onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); close(); }}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header className="gradient-header">
      <WaveIcon size={19} /><EditorHeading id={heading} beforeOpen={apply}>{t('Hangeffektek szerkesztése')}</EditorHeading>
      <div className="manim-history">
        <button type="button" className="icon-button" disabled={!history.canUndo} onClick={history.undo}
          aria-label={t('Visszavonás')} title={`${t('Visszavonás')} (Ctrl+Z)`}><Undo2 size={16} /></button>
        <button type="button" className="icon-button" disabled={!history.canRedo} onClick={history.redo}
          aria-label={t('Újra')} title={`${t('Újra')} (Ctrl+Y)`}><Redo2 size={16} /></button>
      </div>
      <div className="manim-clear" ref={clearMenu} onKeyDown={(event) => {
        if (event.key !== 'Escape' || !menuOpen) return;
        event.preventDefault();
        setMenuOpen(false);
      }}>
        <button type="button" className="button" aria-haspopup="menu" aria-expanded={menuOpen}
          disabled={!sounds.length} onClick={() => setMenuOpen(!menuOpen)}>
          <Trash2 size={15} />{t('Idősáv törlése')}<ChevronDown size={14} /></button>
        {menuOpen && <div className="card-menu" role="menu" aria-label={t('Idősáv törlése')}>
          <button type="button" role="menuitem" disabled={!sounds.some((item) => !item.port)} onClick={() => requestClear(false)}>
            <span>{t('Csak a blokkok törlése')}</span></button>
          <button type="button" role="menuitem" disabled={!sounds.some((item) => item.port)} onClick={() => requestClear(true)}>
            <span>{t('Blokkok és bekötések törlése')}</span></button>
        </div>}
      </div>
      <button type="button" className="button manim-load-button" aria-haspopup="dialog" onClick={() => setLibraryOpen(true)}>
        <FolderOpen size={15} />{t('Mentések betöltése')}</button>
      <button type="button" className="button manim-load-button" aria-haspopup="dialog" onClick={() => setGenerator({})}>
        <Wand2 size={15} />{t('Hanggenerátor')}</button>
      <EditorSizeButton size={editorSize} />
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={close}><X size={18} /></button>
    </header>
    <div className="manim-workspace" data-editor="true">
      <aside className="manim-library">
        <section>
          <h3>{t('Blokktár')}</h3>
          <div className="manim-item"><button type="button" className="manim-entry sfx-generate" aria-haspopup="dialog" onClick={() => setGenerator({})}>
            <Wand2 size={15} aria-hidden="true" /><span>{t('Hangeffekt-generátor')}</span></button></div>
          <div className="manim-item"><button type="button" className="manim-entry" onClick={() => fileInput.current.click()}>
            <Upload size={15} aria-hidden="true" /><span>{t('Saját hangfájl feltöltése')}</span></button>
            <input ref={fileInput} type="file" accept="audio/*" multiple hidden onChange={(event) => {
              const files = [...event.target.files];
              event.target.value = '';
              addFiles(files);
            }} /></div>
          <div className="manim-item"><button type="button" className="manim-entry"
            onClick={() => addSound({ name: t('Új hang'), code: localizedThreeCode(emptyCode), duration: 0.6 })}>
            <Plus size={15} aria-hidden="true" /><span>{t('Üres hangblokk')}</span></button></div>
          <input type="search" className="sfx-search" value={search} placeholder={t('Keresés a hangok között…')}
            aria-label={t('Keresés a hangok között…')} onChange={(event) => setSearch(event.target.value)} />
          {Object.entries(soundGroups).map(([group, title], index) => {
            const found = threeSoundPresets.filter((preset) => preset.group === group && matches(preset));
            if (!found.length) return null;
            return <details className="sfx-group" key={`${group}${words ? ' found' : ''}`} open={Boolean(words) || index === 0}>
              <summary>{t(title)} <small>{found.length}</small></summary>
              {found.map((preset) => <div className="manim-entry-line" key={preset.key}>
                <button type="button" className="manim-entry" draggable onClick={() => addSound(presetSource(preset))}
                  title={t('Kattintás: a lejátszófejhez kerül; húzással a hangsávra tehető.')} onDragStart={(event) => {
                    event.dataTransfer.setData(soundDragType, JSON.stringify(presetSource(preset)));
                    event.dataTransfer.effectAllowed = 'copy';
                  }}><Volume2 size={15} aria-hidden="true" /><span>{t(preset.name)}</span><Plus size={14} aria-hidden="true" /></button>
                <button type="button" className="icon-button" aria-label={t('{0} meghallgatása', t(preset.name))}
                  title={t('{0} meghallgatása', t(preset.name))} onClick={() => listen(preset)}><Play size={13} /></button>
              </div>)}
            </details>;
          })}
        </section>
      </aside>

      <div className="manim-monitor">
        <div className="manim-stage"><MixView file={mixFile} duration={duration} time={playback.time}
          onSeek={(time) => playback.seek(time)} /></div>
        <p className="manim-status" role="status" data-error={Boolean(heard.error || status?.error)}>
          {heard.error ? t(heard.error) : status?.text ?? (duration ? t('A hangkeverék hossza: {0} mp. Kattints a hullámformára az ugráshoz.', short(duration)) : '')}</p>
        <div ref={heard.element} hidden />
        <div className="manim-transport transition-stage-controls">
          <div className="transition-playback-buttons">
            <button type="button" className="icon-button" aria-label={t(playback.playing ? 'Szünet' : 'Lejátszás')} onClick={playback.toggle}>
              {playback.playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
            </button>
            <button type="button" className="icon-button" aria-label={t('Újrajátszás')} onClick={playback.restart}><RotateCcw size={15} /></button>
          </div>
          <ClipButtons canCopy={chosen.length > 0} canPaste={pasteable.length > 0} onCopy={copyChosen} onPaste={() => pasteClips()}
            onDuplicate={duplicateChosen} />
          <input className="sfx-seek" type="range" aria-label={t('Előnézet pozíciója')} min={0} max={Math.max(duration, manimFrame)} step={0.01}
            value={playback.time} onChange={(event) => playback.seek(Number(event.target.value))} />
          <span className="transition-time">{short(playback.time)} / {short(duration)} {t('mp')}</span>
        </div>
      </div>

      <aside className="manim-inspector">
        <div className="manim-tabs" role="tablist">
          {[['block', 'Blokk'], ['ai', 'AI chat']].map(([key, label]) => <button type="button" role="tab" className="button" key={key}
            aria-selected={tab === key} onClick={() => setTab(key)}>{t(label)}</button>)}
        </div>
        {tab === 'block' && chosen.length > 1 && <div className="manim-block">
          <p><strong>{t('{0} elem kijelölve', chosen.length)}</strong></p>
          <p className="library-note">{t('Együtt mozgathatók az idősávon (húzással vagy a nyílbillentyűkkel). Szerkeszteni egyetlen kijelölt blokkot lehet.')}</p>
          <div className="manim-row">
            <button type="button" className="button" onClick={duplicateChosen}><CopyPlus size={14} /> {t('Duplikálás')}</button>
            <button type="button" className="button" onClick={() => hideChosen(!chosen.every((sound) => sound.hidden))}>
              {chosen.every((sound) => sound.hidden) ? <Eye size={14} /> : <EyeOff size={14} />} {t(chosen.every((sound) => sound.hidden) ? 'Megjelenítés' : 'Elrejtés')}</button>
            <button type="button" className="button" onClick={() => remove(selection)}><Trash2 size={14} /> {t('Törlés')}</button>
          </div>
          <button type="button" className="button" onClick={() => select(null)}><X size={14} /> {t('Kijelölés megszüntetése')}</button>
        </div>}
        {tab === 'block' && !chosen.length && <p className="library-note">{t('Válassz blokkot az idővonalon, vagy adj hozzá egyet a blokktárból.')}</p>}
        {tab === 'block' && selected && <ThreeSoundPanel sound={selected} onChange={(change) => patchSound(selected.id, change)}
          onRun={(next) => runSound(selected, next)} onCopy={duplicateChosen} onRemove={() => remove([selected.id])}
          onGenerator={isGeneratorCode(selected.code) ? () => setGenerator({ id: selected.id, initial: selected }) : undefined}
          endLabel="A felvétel teljes hossza" />}
        {tab === 'ai' && <div className="manim-chat">
          <div className="manim-messages" role="log">
            {!chat.length && <p className="library-note">{t('Írd le, milyen hangot szeretnél: effektet, hangulatot, dallamot vagy narrációt. Az AI külön hangblokkokra bontva elkészíti, és elhelyezi az idősávokon. Például: „Készíts egy 6 másodperces logó-nyitányt suhanással, becsapódással és csengéssel.” Utána kérhetsz módosítást is.')}{' '}
              {!connection && t('Előbb csatlakoztass egy AI-szolgáltatást a Rendszerbeállításokban.')}</p>}
            {chat.map((entry, index) => <div key={index} className="manim-message" data-role={entry.role}>
              <p>{entry.text}</p>
              {entry.stats && <AiStats stats={entry.stats} />}
            </div>)}
            {ai.run && <AiProgress run={ai.run} />}
          </div>
          <form onSubmit={ask}>
            <AiSources cardId={cardId} imageActions={[]} />
            <ThreeAudioModels value={audioChoice} onChange={setAudioChoice} />
            {kinds.length > 0 && <details className="manim-preset sfx-direct">
              <summary>{t('Közvetlen generálás hangmodellel')}</summary>
              <div className="three-params">
                <label className="field">{t('Fajta')}
                  <select value={directKind} onChange={(event) => setDirect({ ...direct, kind: event.target.value })}>
                    {kinds.map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
                  </select>
                </label>
                <label className="field">{t(directKind === 'speech' ? 'A kimondandó szöveg' : 'A zene leírása (angolul)')}
                  <textarea rows={3} maxLength={2000} value={direct.text} onChange={(event) => setDirect({ ...direct, text: event.target.value })} />
                </label>
                <button type="button" className="button" disabled={busy || !direct.text.trim()} onClick={record}>
                  <Wand2 size={14} /> {t('Felvétel készítése (fizetős)')}</button>
              </div>
            </details>}
            <label className="field">{t('Kérés az AI-nak')}
              <textarea value={prompt} rows={4} onChange={(event) => setPrompt(event.target.value)} onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) ask(event);
              }} />
            </label>
            {busy ? <button type="button" className="button" onClick={() => { request.current?.abort(); request.current = null; ai.end(); }}>
              <X size={14} /> {t('Megszakítás')}</button>
              : <button type="submit" className="button primary" disabled={!prompt.trim()}><Send size={14} /> {t('Küldés')}</button>}
          </form>
        </div>}
      </aside>

      <div className="manim-timeline">
        <div className="manim-track-names">
          <span />
          {Array.from({ length: rows }, (_, track) => <span className="three-sound-name" key={track}>
            <Volume2 size={11} aria-hidden="true" /> {t('{0}. sáv', track + 1)}</span>)}
          <button type="button" className="button" disabled={rows >= maxSoundTracks}
            onClick={() => setDraft((current) => ({ ...current, soundTracks: rows + 1 }))}><Plus size={13} /> {t('Sáv')}</button>
        </div>
        <div className="manim-track-area" ref={trackArea}>
          <div className="manim-ruler" onPointerDown={(event) => { playback.setPlaying(false); playback.seek(timeAt(event.clientX)); }}>
            {marks.map((mark) => <span key={mark} style={{ left: place100(mark) }}>{formatNumber(mark, { maximumFractionDigits: 1 })}</span>)}
          </div>
          <div className="manim-lanes" ref={lanes} onPointerDown={holdLanes} onPointerMove={moveOnTimeline} onPointerUp={release}
            onPointerCancel={release} onDragOver={(event) => { if (takes(event)) event.preventDefault(); }} onDrop={dropOnTimeline}
            onContextMenu={(event) => openMenu(event)}>
            {Array.from({ length: rows }, (_, row) => <div className="manim-lane three-sound-lane" key={row}>
              {sounds.filter((sound) => sound.track === row).map((sound) => <div className="manim-clip three-sound-clip"
                key={sound.id} role="button" tabIndex={0} aria-label={sound.name} title={`${sound.name} · ${short(lengthOf(sound))} ${t('mp')}`}
                aria-pressed={selection.includes(sound.id)} data-input={Boolean(sound.port)} data-hidden={Boolean(sound.hidden)}
                data-error={soundErrors.has(sound.id) || !sound.file} style={clipPlace(sound)}
                onPointerDown={(event) => holdClip(event, sound, 'move')} onKeyDown={(event) => clipKey(event, sound)}
                onContextMenu={(event) => openMenu(event, sound)}>
                {sound.file && <AudioWaveform clip={drawn.get(sound.id) ?? sound} waveform={waveforms.get(sound.file)} />}
                <span>{sound.name}</span>
                <i aria-hidden="true" onPointerDown={(event) => holdClip(event, sound, 'trim')} />
              </div>)}
            </div>)}
            {marquee && <div className="manim-box" aria-hidden="true" style={{ left: place100(marquee.left),
              width: `${(marquee.right - marquee.left) / visible.length * 100}%`, top: marquee.upper, height: marquee.lower - marquee.upper }} />}
          </div>
          <div className="manim-playhead" style={{ left: place100(playback.time) }} aria-hidden="true" />
        </div>
        <ManimTimelineScroll from={visible.from} length={visible.length} total={total}
          onChange={(from, length) => setView({ from, length })} onFit={() => setView(null)} />
      </div>
    </div>
    <footer className="gradient-footer">
      <div className="manim-save-actions">
        <button type="button" className="button" aria-haspopup="dialog" disabled={!ownWork()}
          onClick={() => setSaving({ title: 'Idővonal mentése', save: saveTimeline })}>
          <Save size={15} /> {t('Idővonal mentése')}</button>
        <button type="button" className="button" aria-haspopup="dialog" disabled={!selected || Boolean(selected.port)}
          onClick={() => setSaving({ title: 'Kijelölt blokk mentése', initial: selected.name.trim(),
            save: (name) => saveSfxSound(name, selected) })}>
          <Save size={15} /> {t('Kijelölt blokk mentése')}</button>
        <button type="button" className="button" disabled={!duration} onClick={download}>
          <Download size={15} /> {t('WAV letöltése')}</button>
      </div>
      <button type="button" className="button" onClick={close}>{t('Mégse')}</button>
      <button type="button" className="button primary" onClick={() => { apply(); dialog.current.close(); }}>{t('Alkalmazás')}</button>
    </footer>
    {menu && <ClipMenu at={menu} items={menuItems()} onClose={() => setMenu(null)} />}
    {libraryOpen && <SfxLibraryDialog onTimeline={loadTimeline} onSound={(sound) => addSound(sound)} onClose={() => setLibraryOpen(false)} />}
    {generator && <SoundGeneratorDialog initial={generator.initial}
      onAdd={(block) => addSound(block)}
      onUpdate={generator.id ? (block) => patchSound(generator.id, block) : undefined}
      onSave={(block) => setSaving({ title: 'Kijelölt blokk mentése', initial: block.name,
        save: (name) => saveSfxSound(name, readThreeSound(block)) })}
      onClose={() => setGenerator(null)} />}
    {saving && <ManimSaveDialog {...saving} onSaved={(destination) => { saved(destination); saving.then?.(); }}
      onClose={() => setSaving(null)} />}
    {clearing && <ManimClearDialog onClose={() => setClearing(null)} onDiscard={() => clearTimeline(clearing.wiring)}
      onSave={() => setSaving({ title: 'Idővonal mentése', save: saveTimeline, then: () => clearTimeline(clearing.wiring) })} />}
  </dialog>, document.body);
}
