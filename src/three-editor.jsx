// The editor of the AI Three.js card: block library, preview, inspector with AI chat, and a
// timeline. It works like the AI ManimGX editor (see manim-editor), with which it shares styles.
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  Blocks, Box, ChevronDown, ClipboardPaste, Code2, Copy, CopyPlus, Diamond, Eye, EyeOff, FolderOpen, Image, Layers, Move, Orbit, Pause,
  Play, Plus, Redo2, Rotate3d, RotateCcw, Save, Scissors, Send, Trash2, Undo2, Volume2, X,
} from 'lucide-react';
import { getActiveAiConnection, getAiConnectionRevision, subscribeAiConnection } from './ai-connections';
import { sourcePayload } from './ai-sources';
import AiSources from './ai-sources-panel';
import { clipsSpan, copyToClipboard, placeClips, useClipboard } from './clip-clipboard';
import { ClipButtons, ClipMenu, useClipShortcuts } from './clip-tools';
import { AudioWaveform, useWaveforms } from './audio-editing';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { formatNumber, t } from './i18n';
import { AiProgress, AiStats, useAiRun } from './manim-ai-status';
import ManimClearDialog from './manim-clear-dialog';
import { mergeManimFonts } from './manim-fonts';
import { mergeManimImages, readManimImageFile } from './manim-images';
import { ExitFields } from './manim-preset-panels';
import { placeManimFrame } from './manim-runtime';
import ManimSaveDialog from './manim-save-dialog';
import { manimFrame, maxManimSeconds, maxManimTracks } from './manim-settings';
import ManimTimelineScroll, { timelineView } from './manim-timeline-scroll';
import { usePlayback, usePlaybackFocus } from './playback';
import { resolutions } from './project';
import { RangeInput } from './range-input';
import { askThree } from './three-ai';
import ThreeBlockLibrary, { emptyThreeSource, threeDragType as dragType } from './three-block-library';
import ThreeCodeEditor from './three-code-editor';
import { poseThreeBlock, setThreeKey, threeKeyAt, threeKeyFields, withoutThreeKeys } from './three-keys';
import ThreeKeysPanel from './three-keys-panel';
import { ThreeFontField, ThreeLook, ThreeParams, useThreeDescription } from './three-controls';
import { isSavedThreeTimeline, saveThreeBlock, saveThreeTimeline, threeTimelineContent } from './three-library';
import { saveSfxSound } from './sfx-library';
import ThreeLibraryDialog from './three-library-dialog';
import { composeThreeFrame, closeThreeLayers, describeThreeBlock, subscribeThree, threeErrorText, threeStatus } from './three-runtime';
import {
  defaultThree, maxThreeBlocks, maxThreeCode, readThree, readThreeBlock, storedThreeBlock, storedThreeScene, threeDuration, threeScene,
  usedThreeFonts, usedThreeImages, withThreeTimeline,
} from './three-settings';
import { threeSoundDragType as soundDragType } from './three-sound-library';
import ThreeSoundPanel, { audioForRequest, readAudioChoice, ThreeAudioModels, useSettled, useSoundErrors } from './three-sound-panel';
import { renderSound } from './three-sound-render';
import { freeSoundTrack, maxSoundTracks, maxThreeSounds, readThreeSound, storedThreeSound, threeSoundClips } from './three-sounds';
import { exampleThreeTimeline, threeExampleTimelines } from './three-showcase';
import { threeStyles } from './three-skills';
import ThreeStoreDialog from './three-store-dialog';
import { useTimelineAudio } from './timeline-audio';
import './layer-effect.css';
import './manim.css';
import './three.css';

const inputKey = ({ port, sourceId }) => `${port}:${sourceId}`;
const snap = (seconds) => Math.max(0, Math.round(seconds / manimFrame) * manimFrame);
const short = (value) => formatNumber(value, { maximumFractionDigits: 2 });
const rulerSteps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120];
const blockById = (blocks, id) => blocks.find((block) => block.id === id);

// The first free track at `start`, so that a new block does not cover another one in time.
function freeTrack(blocks, start, duration) {
  for (let track = 0; track < maxManimTracks; track++) {
    if (!blocks.some((block) => block.track === track && block.start < start + duration && block.start + block.duration > start)) return track;
  }
  return 0;
}

const historyLimit = 100;
// Changes closer together than this, or made in one drag, are one step.
const stepGap = 600;

/** Undo and redo of what the editor works on. `quiet` marks the next change as one the user did not make. */
function useHistory(draft, dropped, restore, drag) {
  const held = useRef(null);
  const [, setSteps] = useState(0);
  const content = (state, gone) => JSON.stringify([state.tracks, state.blocks, (state.fonts ?? []).length, (state.images ?? []).length, [...gone],
    state.soundTracks, state.sounds.map((sound) => sound.file ? { ...sound, file: sound.file.id } : sound)]);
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

/**
 * Draws the frame of the playhead. One frame is made at a time; while it is, only the newest
 * request is kept. `layers` are the pictures of the blocks in the frame shown.
 */
function usePreview(data, time, width, height, canvas) {
  const state = useRef({ wanted: null, busy: false, alive: true, layers: [] });
  const [report, setReport] = useState({ rendering: true, errors: new Map(), failure: null });

  async function pump() {
    const held = state.current;
    if (held.busy) return;
    held.busy = true;
    let done = null;
    // A short frame is not announced, so that the message below the picture does not flicker.
    const slow = setTimeout(() => setReport((current) => ({ ...current, rendering: true })), 400);
    while (held.alive && held.wanted !== done) {
      done = held.wanted;
      try {
        const frame = await composeThreeFrame(done.data, done.time, done.width, done.height);
        if (!held.alive || !canvas.current) { closeThreeLayers(frame.layers); break; }
        closeThreeLayers(held.layers);
        held.layers = frame.layers;
        const context = canvas.current.getContext('2d');
        context.clearRect(0, 0, done.width, done.height);
        context.drawImage(frame.canvas, 0, 0, done.width, done.height);
        setReport((current) => {
          const errors = new Map(current.errors);
          for (const { block } of frame.layers) errors.delete(block.id);
          for (const { block, error } of frame.errors) errors.set(block.id, { code: block.code, text: threeErrorText(error) });
          return { ...current, errors, failure: null };
        });
      } catch (issue) {
        setReport((current) => ({ ...current, failure: issue.uiMessage ? t(issue.uiMessage) : issue.message }));
      }
    }
    clearTimeout(slow);
    held.busy = false;
    setReport((current) => ({ ...current, rendering: false }));
  }

  useEffect(() => {
    state.current.wanted = { data, time, width, height };
    pump();
  }, [data, time, width, height]);
  useEffect(() => {
    state.current.alive = true;
    return () => {
      state.current.alive = false;
      closeThreeLayers(state.current.layers);
      state.current.layers = [];
    };
  }, []);
  return { ...report, layers: () => state.current.layers };
}

// What the editor works on: every wired input has its own clip from the start.
function openDraft(data, inputs) {
  const scene = threeScene(readThree(data), inputs);
  return { ports: scene.ports, soundPorts: scene.soundPorts, ...storedThreeScene(scene),
    ...(scene.fonts && { fonts: scene.fonts }), ...(scene.images && { images: scene.images }) };
}

// How many sound tracks a list of sounds needs, at least `most`.
const soundTracksFor = (sounds, most) => sounds.reduce((count, sound) => Math.max(count, sound.track + 1), most);

const reviewKey = 'videonodes-three-review';
const readReview = () => { try { return localStorage.getItem(reviewKey) === '1'; } catch { return false; } };

export default function ThreeEditor({ cardId, data, inputs: wired, editor, settings, onApply, onAddImageLayer, onDisconnect, onClose }) {
  const dialog = useRef(null);
  const canvas = useRef(null);
  const lanes = useRef(null);
  const drag = useRef(null);
  const request = useRef(null);
  const savedContent = useRef(null);
  const clearMenu = useRef(null);
  // Wires removed in the editor are only cut on the card when the changes are applied.
  const [dropped, setDropped] = useState(() => new Set());
  const inputs = useMemo(() => wired.filter((input) => !dropped.has(inputKey(input))), [wired, dropped]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [clearing, setClearing] = useState(null);
  const heading = useId();
  const editorSize = useEditorSize();
  const [draft, setDraft] = useState(() => openDraft(data, inputs));
  const initial = useRef(draft);
  const [selection, setSelection] = useState(() => draft.blocks[0] ? [draft.blocks[0].id] : []);
  const select = (id) => setSelection(id ? [id] : []);
  // The part of the timeline on screen; null shows all of it.
  const [view, setView] = useState(null);
  const [marquee, setMarquee] = useState(null);
  const [menu, setMenu] = useState(null);
  const clipboard = useClipboard();
  const trackArea = useRef(null);
  const [tab, setTab] = useState('block');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [storeOpen, setStoreOpen] = useState(false);
  // What dragging on the preview does: move the block, turn its objects, or move the camera around.
  const [tool, setTool] = useState('move');
  const [saving, setSaving] = useState(null);
  const [codeEditor, setCodeEditor] = useState(null);
  const [code, setCode] = useState('');
  const [status, setStatus] = useState(null);
  const [chat, setChat] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('auto');
  const [audioChoice, setAudioChoice] = useState(readAudioChoice);
  const [review, setReview] = useState(readReview);
  const ai = useAiRun();
  const busy = Boolean(ai.run);
  const runtime = useSyncExternalStore(subscribeThree, threeStatus);
  useSyncExternalStore(subscribeAiConnection, getAiConnectionRevision);
  const seesImages = Boolean(getActiveAiConnection()?.input?.includes('image'));
  const resolution = resolutions[settings.resolution];
  const size = editorSize.expanded ? 1280 : 854;
  const width = Math.round(size * Math.min(1, resolution.width / resolution.height) / 2) * 2;
  const height = Math.round(width * resolution.height / resolution.width / 2) * 2;
  const shown = useMemo(() => threeScene(editor ? draft : readThree(data), inputs), [editor, draft, data, inputs]);
  const duration = threeDuration(shown);
  const playback = usePlayback(Math.max(duration, manimFrame), true, !editor);
  const claim = usePlaybackFocus(() => playback.setPlaying(false));
  const preview = usePreview(shown, Math.min(playback.time, Math.max(0, duration - manimFrame / 2)), width, height, canvas);
  // Blocks and sounds share the timeline: the sound tracks are the rows below those of the picture.
  const items = useMemo(() => [...shown.blocks, ...shown.sounds.map((sound) => ({ ...sound, sound: true }))], [shown]);
  const rows = shown.tracks + shown.soundTracks;
  const rowOf = (item) => item.sound ? shown.tracks + item.track : item.track;
  // Blocks are edited one at a time; several can be moved, copied and removed together.
  const chosen = items.filter((item) => selection.includes(item.id));
  const selected = chosen.length === 1 && !chosen[0].sound ? chosen[0] : null;
  const selectedSound = chosen.length === 1 && chosen[0].sound ? chosen[0] : null;
  const selectedId = selected?.id ?? null;
  const soundClips = useMemo(() => threeSoundClips(shown.sounds).map((clip) => ({ ...clip, port: clip.id })), [shown]);
  const heard = useTimelineAudio(soundClips, playback.time, playback.playing, true);
  const soundErrors = useSoundErrors(shown.sounds);
  const waveSources = useMemo(() => shown.sounds.filter((sound) => sound.file).map((sound) => ({ data: { file: sound.file } })), [shown]);
  const waveforms = useWaveforms(useSettled(waveSources, 250));
  const info = useThreeDescription(selected && !selected.port ? selected.code : '', shown, width, height);
  const errorOf = (block) => {
    const found = preview.errors.get(block.id);
    return found && found.code === block.code ? found.text : null;
  };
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
    if (!editor || codeEditor || !(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y')) return;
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

  useEffect(() => { dialog.current.showModal(); }, []);
  // A picture added as a layer while the editor is open gets its clip in the draft too.
  useEffect(() => setDraft((current) => {
    const placed = new Set([...current.blocks, ...current.sounds].map((item) => `${item.port} ${item.sourceId}`));
    if (inputs.every((input) => placed.has(`${input.port} ${input.sourceId}`))) return current;
    const scene = threeScene(current, inputs);
    history.quiet();
    return { ...current, ...storedThreeScene(scene) };
  }), [inputs]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!menuOpen) return;
    const outside = (event) => { if (!clearMenu.current.contains(event.target)) setMenuOpen(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [menuOpen]);
  useEffect(() => { if (playback.playing) claim(); }, [playback.playing]);
  // A zoomed timeline turns the page as the playhead runs off it.
  useEffect(() => {
    if (view && playback.playing && (playback.time < view.from || playback.time > view.from + view.length)) {
      setView({ from: playback.time, length: view.length });
    }
  }, [playback.time, playback.playing]);
  // Ctrl + wheel zooms around the pointer, Shift + wheel scrolls.
  useEffect(() => {
    const element = trackArea.current;
    if (!element) return;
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
  useEffect(() => { setCode(selected?.code ?? ''); }, [selectedId, selected?.code]);

  const patch = (id, change) => setDraft((current) => ({ ...current,
    blocks: current.blocks.map((block) => block.id === id
      ? readThreeBlock({ ...block, ...(typeof change === 'function' ? change(block) : change) }, id) : block) }));

  const patchSound = (id, change) => setDraft((current) => {
    const sounds = current.sounds.map((sound) => sound.id === id ? readThreeSound({ ...sound, ...change }, id) : sound);
    return { ...current, sounds, soundTracks: soundTracksFor(sounds, current.soundTracks) };
  });

  // Sound code edited by hand: like that of a block, a control whose default changed follows the code.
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

  function addSound(source, placement = {}) {
    if (draft.sounds.length >= maxThreeSounds) {
      setStatus({ error: true, text: t('Legfeljebb {0} hang fér el a kártyán.', maxThreeSounds) });
      return;
    }
    const start = snap(placement.start ?? playback.time);
    const track = placement.track ?? freeSoundTrack(shown.sounds, shown.soundTracks, start, source.duration ?? 1);
    const sound = readThreeSound({ ...source, start, track }, crypto.randomUUID());
    setDraft((current) => ({ ...current, sounds: [...current.sounds, sound], soundTracks: Math.max(shown.soundTracks, track + 1) }));
    select(sound.id);
    setTab('block');
    if (view && (start < view.from || start >= view.from + view.length)) setView({ from: start, length: view.length });
  }

  // The playhead in seconds from the start of a block, or null while it is outside of it.
  function localAt(block) {
    const local = playback.time - block.start;
    if (local < -0.001 || local > block.duration + 0.001) return null;
    return Math.min(block.duration, Math.max(0, snap(local)));
  }
  const poseAt = (block) => poseThreeBlock(block, Math.min(block.duration, Math.max(0, playback.time - block.start)));

  // A block with position points is posed at the playhead: a change there is kept as a point.
  function update(id, change) {
    const block = blockById(shown.blocks, id);
    const posed = block?.keys ? Object.keys(change).filter((key) => threeKeyFields.includes(key)) : [];
    if (!posed.length) return patch(id, change);
    const local = localAt(block);
    if (local === null) {
      setStatus({ error: true, text: t('Állítsd az idővonal jelzőjét a blokk idejére.') });
      return;
    }
    playback.setPlaying(false);
    const pose = Object.fromEntries(posed.map((key) => [key, change[key]]));
    const rest = Object.fromEntries(Object.entries(change).filter(([key]) => !threeKeyFields.includes(key)));
    patch(id, (current) => ({ ...rest, keys: setThreeKey({ ...current, duration: block.duration }, local, pose) }));
  }

  function addKey(block) {
    const local = localAt(block);
    if (local === null) {
      setStatus({ error: true, text: t('Állítsd az idővonal jelzőjét a blokk idejére.') });
      return;
    }
    playback.setPlaying(false);
    patch(block.id, (current) => ({ keys: setThreeKey(current, local) }));
    setStatus({ text: t('Pozíciópont elmentve: {0} mp.', short(local)) });
  }
  const removeKey = (block, index) => patch(block.id, (current) => withoutThreeKeys(current, index));
  // Without its last point a block stays as it looks at the playhead.
  const clearKeys = (block) => patch(block.id, () => {
    const { keys, ...pose } = poseAt(block);
    return { keys: undefined, ...Object.fromEntries(threeKeyFields.map((key) => [key, pose[key]])) };
  });
  // Just inside the block, so that its last point shows it too.
  const seekKey = (block, at) => {
    playback.setPlaying(false);
    playback.seek(block.start + Math.max(0, Math.min(at, block.duration - manimFrame / 2)), Math.max(duration, manimFrame));
  };

  // An uploaded font file is kept with the card; `blockId` is the block to set in it.
  const uploadFont = (font, blockId) => setDraft((current) => {
    const fonts = mergeManimFonts(current.fonts, [font]);
    if (!fonts.some(({ data: bytes }) => bytes === font.data)) return current;
    return { ...current, fonts, blocks: current.blocks.map((block) => block.id === blockId ? { ...block, font: font.family } : block) };
  });
  const removeFont = (family) => setDraft((current) => ({ ...current,
    fonts: (current.fonts ?? []).filter((font) => font.family !== family),
    blocks: current.blocks.map((block) => block.font === family ? readThreeBlock({ ...block, font: '' }) : block) }));
  const uploadImage = (image) => setDraft((current) => ({ ...current, images: mergeManimImages(current.images, [image]) }));

  function add(source, placement = {}) {
    if (draft.blocks.length >= maxThreeBlocks) {
      setStatus({ error: true, text: t('Legfeljebb {0} blokk fér el a kártyán.', maxThreeBlocks) });
      return;
    }
    const start = snap(placement.start ?? playback.time);
    const length = source.duration ?? 5;
    let track = placement.track ?? freeTrack(shown.blocks, start, length);
    // A wired background would hide a block below it: then a track is opened just above it.
    const cover = Math.min(...shown.blocks.filter((item) => item.port && !item.hidden
      && item.start < start + length && item.start + item.duration > start).map((item) => item.track));
    const insert = placement.track === undefined && track > cover && shown.tracks < maxManimTracks;
    if (insert) track = cover;
    const block = readThreeBlock({ ...source, start, track }, crypto.randomUUID());
    setDraft((current) => {
      const fonts = mergeManimFonts(current.fonts, source.fonts);
      const images = mergeManimImages(current.images, source.images);
      const blocks = insert ? current.blocks.map((item) => item.track >= track ? { ...item, track: item.track + 1 } : item)
        : current.blocks;
      return { ...current, ...(fonts.length && { fonts }), ...(images.length && { images }),
        tracks: insert ? shown.tracks + 1 : Math.max(current.tracks, track + 1), blocks: [...blocks, block] };
    });
    select(block.id);
    setTab('block');
    if (view && (start < view.from || start >= view.from + view.length)) setView({ from: start, length: view.length });
    // The playhead goes where the new block shows itself.
    if (!playback.playing && (playback.time < start || playback.time >= start + length)) {
      playback.seek(start + Math.min(1.5, length / 2), Math.max(duration, start + length));
    }
  }

  function remove(ids) {
    // A wired input lasts as long as its cable does: its last clip can only be hidden here.
    const plug = (sound) => `${sound.port} ${sound.sourceId}`;
    const kept = new Set(draft.sounds.filter((sound) => sound.port && !ids.includes(sound.id)).map(plug));
    const hiding = new Set();
    for (const sound of draft.sounds) {
      if (!sound.port || !ids.includes(sound.id) || kept.has(plug(sound))) continue;
      kept.add(plug(sound));
      hiding.add(sound.id);
    }
    setDraft((current) => ({ ...current,
      blocks: current.blocks.filter((block) => block.port || !ids.includes(block.id))
        .map((block) => block.port && ids.includes(block.id) ? { ...block, hidden: true } : block),
      sounds: current.sounds.filter((sound) => !ids.includes(sound.id) || hiding.has(sound.id))
        .map((sound) => hiding.has(sound.id) ? { ...sound, hidden: true } : sound) }));
    setSelection((current) => current.filter((id) => !ids.includes(id) || hiding.has(id)
      || draft.blocks.some((block) => block.id === id && block.port)));
  }

  // Moves several items as one, keeping their places relative to each other. Pictures and sounds
  // stay on their own tracks.
  function shift(moving, seconds, tracks) {
    const by = Math.max(-Math.min(...moving.map((item) => item.start)),
      Math.min(maxManimSeconds - Math.max(...moving.map((item) => item.start)), Math.round(seconds / manimFrame) * manimFrame));
    const down = (group, count) => group.length ? Math.max(-Math.min(...group.map((item) => item.track)),
      Math.min(count - 1 - Math.max(...group.map((item) => item.track)), tracks)) : 0;
    const pictures = down(moving.filter((item) => !item.sound), shown.tracks);
    const sounds = down(moving.filter((item) => item.sound), shown.soundTracks);
    const moved = new Map(moving.map((item) => [item.id, item]));
    setDraft((current) => ({ ...current,
      blocks: current.blocks.map((block) => {
        const item = moved.get(block.id);
        return item ? readThreeBlock({ ...block, start: item.start + by, track: item.track + pictures }, block.id) : block;
      }),
      sounds: current.sounds.map((sound) => {
        const item = moved.get(sound.id);
        return item ? readThreeSound({ ...sound, start: item.start + by, track: item.track + sounds }, sound.id) : sound;
      }) }));
  }

  // ── copy, paste, duplicate ──
  // A wired picture is there once for each cable; sounds may be repeated, wired ones too.
  const copyable = chosen.filter((item) => item.sound || !item.port);
  const clipsOf = (items) => {
    const blocks = items.filter((item) => !item.sound).map((item) => storedThreeBlock(item));
    const sounds = items.filter((item) => item.sound)
      .map((item) => ({ ...storedThreeSound(blockById(shown.sounds, item.id)), span: item.duration }));
    const fonts = usedThreeFonts(blocks, draft.fonts);
    const images = usedThreeImages(blocks, draft.images);
    return { cardId, blockKind: 'three', blocks, sounds, fonts, images };
  };
  // What of the clipboard this card can take: a wired sound belongs to the card it was copied from.
  const pasteable = clipboard && {
    blocks: clipboard.blockKind === 'three' ? clipboard.blocks : [],
    sounds: clipboard.sounds.filter((sound) => !sound.port || clipboard.cardId === cardId),
  };
  const canPaste = Boolean(pasteable && (pasteable.blocks.length || pasteable.sounds.length));

  // Puts copies of `clips` on the timeline so that their first one is at `at`.
  function insert(clips, at) {
    const all = [...clips.blocks, ...clips.sounds];
    if (!all.length) return;
    if (draft.blocks.length + clips.blocks.length > maxThreeBlocks) {
      setStatus({ error: true, text: t('Legfeljebb {0} blokk fér el a kártyán.', maxThreeBlocks) });
      return;
    }
    if (draft.sounds.length + clips.sounds.length > maxThreeSounds) {
      setStatus({ error: true, text: t('Legfeljebb {0} hang fér el a kártyán.', maxThreeSounds) });
      return;
    }
    const { from } = clipsSpan(all);
    // A block below a wired background would be hidden by it.
    const covered = (track, start, end) => shown.blocks.some((block) => block.port && !block.hidden && block.track <= track
      && block.start < end && block.start + block.duration > start);
    const blocks = placeClips(clips.blocks, shown.blocks, { from, at: snap(at), maxTracks: maxManimTracks,
      allowed: (track, start, end) => !covered(track, start, end) }).map((block) => readThreeBlock(block, crypto.randomUUID()));
    const sounds = placeClips(clips.sounds, shown.sounds, { from, at: snap(at), maxTracks: maxSoundTracks })
      .map((sound) => readThreeSound(sound, crypto.randomUUID()));
    setDraft((current) => {
      const fonts = mergeManimFonts(current.fonts, clips.fonts);
      const images = mergeManimImages(current.images, clips.images);
      return { ...current, ...(fonts.length && { fonts }), ...(images.length && { images }),
        blocks: [...current.blocks, ...blocks], sounds: [...current.sounds, ...sounds],
        tracks: blocks.reduce((count, block) => Math.max(count, block.track + 1), current.tracks),
        soundTracks: soundTracksFor(sounds, current.soundTracks) };
    });
    setSelection([...blocks, ...sounds].map((item) => item.id));
  }

  function copyChosen() {
    if (!copyable.length) return;
    copyToClipboard(clipsOf(copyable));
    setStatus({ text: t('{0} elem a vágólapra került.', copyable.length) });
  }
  function cutChosen() {
    if (!copyable.length) return;
    copyChosen();
    remove(copyable.map((item) => item.id));
  }
  const pasteClips = (at = playback.time) => {
    if (canPaste) insert({ ...pasteable, fonts: clipboard.fonts, images: clipboard.images }, at);
    else setStatus({ text: t('Nincs beilleszthető elem a vágólapon.') });
  };
  // The duplicates follow the last of the originals, arranged as they were.
  function duplicateChosen() {
    if (copyable.length) insert(clipsOf(copyable), clipsSpan(copyable).to);
  }
  useClipShortcuts(dialog, editor && !codeEditor ? { copy: copyChosen, cut: cutChosen, paste: () => pasteClips(), duplicate: duplicateChosen } : null);

  // The menu of the right mouse button: on a clip for the selection, on an empty spot for pasting there.
  function openMenu(event, item) {
    event.preventDefault();
    event.stopPropagation();
    drag.current = null;
    if (item && !selection.includes(item.id)) select(item.id);
    setMenu({ x: event.clientX, y: event.clientY, time: item ? null : timeAt(event.clientX) });
  }
  const menuItems = () => [
    { label: 'Másolás a vágólapra', keys: 'Ctrl+C', icon: Copy, disabled: !copyable.length, run: copyChosen },
    { label: 'Kivágás', keys: 'Ctrl+X', icon: Scissors, disabled: !copyable.length, run: cutChosen },
    { label: menu.time === null ? 'Beillesztés a lejátszófejhez' : 'Beillesztés ide', keys: 'Ctrl+V', icon: ClipboardPaste,
      disabled: !canPaste, run: () => pasteClips(menu.time ?? playback.time) },
    { label: 'Duplikálás', keys: 'Ctrl+D', icon: CopyPlus, disabled: !copyable.length, run: duplicateChosen },
    { label: 'Törlés', keys: 'Delete', icon: Trash2, disabled: !copyable.length, run: () => remove(copyable.map((entry) => entry.id)) },
  ];

  const hideChosen = (hidden) => setDraft((current) => ({ ...current,
    blocks: current.blocks.map((block) => selection.includes(block.id) ? { ...block, hidden } : block),
    sounds: current.sounds.map((sound) => selection.includes(sound.id) ? { ...sound, hidden } : sound) }));

  const ownWork = () => draft.blocks.some((block) => !block.port) || draft.sounds.some((sound) => !sound.port);

  function loadTimeline(timeline) {
    if (ownWork() && !window.confirm(t('A jelenlegi idővonal lecserélődik. Folytatod?'))) return false;
    const next = openDraft(withThreeTimeline(draft, timeline), inputs);
    setDraft(next);
    select(next.blocks[0]?.id ?? next.sounds[0]?.id);
    setView(null);
    const length = threeDuration(threeScene(next, inputs));
    playback.seek(Math.min(1.5, length), Math.max(manimFrame, length));
    return true;
  }

  const saved = (destination) => setStatus({ text: t(destination === 'folder' ? 'A mentés a kijelölt mappába került.' : 'A mentés letöltése elindult.') });
  const saveTimeline = async (name) => {
    const destination = await saveThreeTimeline(name, draft);
    savedContent.current = threeTimelineContent(draft);
    return destination;
  };

  function clearTimeline(wiring) {
    playback.setPlaying(false);
    playback.seek(0);
    select(null);
    setView(null);
    if (wiring) setDropped(new Set(wired.map(inputKey)));
    setDraft((current) => {
      const blocks = wiring ? [] : current.blocks.filter((block) => block.port);
      const sounds = wiring ? [] : current.sounds.filter((sound) => sound.port);
      const used = blocks.reduce((count, block) => Math.max(count, block.track + 1), 0);
      return { ...current, blocks, sounds, tracks: Math.max(defaultThree.tracks, used), soundTracks: soundTracksFor(sounds, 1) };
    });
  }

  // Asks for a save first if the blocks about to be removed exist nowhere else.
  async function requestClear(wiring) {
    setMenuOpen(false);
    if (!ownWork()) return clearTimeline(wiring);
    const content = threeTimelineContent(draft);
    const known = content === savedContent.current
      || threeExampleTimelines.some(({ key }) => threeTimelineContent(readThree(exampleThreeTimeline(key))) === content)
      || await isSavedThreeTimeline(draft).catch(() => false);
    if (known) return clearTimeline(wiring);
    setClearing({ wiring });
  }

  // Works what the model made into the draft, which may have been edited while it worked.
  function takeAnswer(before, result) {
    const was = new Map(before.blocks.map((block) => [block.id, JSON.stringify(storedThreeBlock(block))]));
    const altered = new Map(result.data.blocks.filter((block) => !block.port && was.get(block.id) !== JSON.stringify(storedThreeBlock(block)))
      .map((block) => [block.id, storedThreeBlock(block)]));
    const removed = new Set([...was.keys()].filter((id) => !blockById(result.data.blocks, id)));
    const heardBefore = new Map(before.sounds.map((sound) => [sound.id, JSON.stringify(storedThreeSound(sound))]));
    const sounded = new Map(result.data.sounds.filter((sound) => heardBefore.get(sound.id) !== JSON.stringify(sound))
      .map((sound) => [sound.id, sound]));
    const silenced = new Set([...heardBefore.keys()].filter((id) => !blockById(result.data.sounds, id)));
    setDraft((current) => {
      // Points set while the model worked stay.
      const kept = current.blocks.filter((block) => !removed.has(block.id)).map((block) => altered.has(block.id)
        ? readThreeBlock({ ...altered.get(block.id), keys: block.keys }, block.id) : block);
      const blocks = [...kept, ...[...altered.values()].filter((block) => !blockById(current.blocks, block.id))].slice(0, maxThreeBlocks);
      const sounds = [...current.sounds.filter((sound) => !silenced.has(sound.id)).map((sound) => sounded.get(sound.id) ?? sound),
        ...[...sounded.values()].filter((sound) => !blockById(current.sounds, sound.id))].slice(0, maxThreeSounds);
      return { ...current, blocks, tracks: blocks.reduce((count, block) => Math.max(count, block.track + 1), current.tracks),
        sounds, soundTracks: soundTracksFor(sounds, current.soundTracks) };
    });
    const byStart = (a, b) => a.start - b.start || a.track - b.track;
    return [...[...altered.values()].sort(byStart), ...[...sounded.values()].sort(byStart)];
  }

  async function ask(event) {
    event.preventDefault();
    if (busy || !prompt.trim()) return;
    const text = prompt.trim();
    const controller = new AbortController();
    request.current = controller;
    setPrompt('');
    ai.begin();
    const past = chat.filter((entry) => entry.role === 'user').map((entry) => entry.text);
    setChat((entries) => [...entries, { role: 'user', text }]);
    const before = shown;
    try {
      const sources = await sourcePayload(cardId);
      const result = await askThree({ request: text, data: before, selected: selected?.port ? null : selectedId ?? selectedSound?.id,
        history: past, sources, style, audio: audioForRequest(audioChoice),
        review: review && seesImages, width: resolution.width, height: resolution.height, signal: controller.signal, progress: ai.progress });
      const altered = takeAnswer(before, result);
      if (altered.length) {
        select(altered[0].id);
        setView(null);
        playback.seek(Math.min(altered[0].start + 1.5, altered[0].start + (altered[0].duration ?? 0) / 2),
          Math.max(manimFrame, threeDuration(threeScene(readThree(result.data), inputs))));
      }
      const failed = result.failed.map(({ name, error }) => `${name}: ${error}`).join('\n');
      setChat((entries) => [...entries, { role: 'ai', stats: result.stats, text: [result.reply || t('Elkészült.'),
        failed && `${t('Ezek a blokkok még hibásak:')}\n${failed}`].filter(Boolean).join('\n\n') }]);
    } catch (issue) {
      if (!controller.signal.aborted) {
        setPrompt(text);
        setChat((entries) => [...entries, { role: 'error', text: issue.uiMessage ? t(issue.uiMessage) : issue.message }]);
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        ai.end();
      }
    }
  }

  // ── dragging blocks on the preview ──
  function canvasPoint(event) {
    const rect = canvas.current.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }

  // Blocks are picked by what is visible of them, a background by its frame.
  function blockAt(point, backgrounds) {
    for (const { block, frame } of [...preview.layers()].reverse()) {
      if (Boolean(block.port) !== backgrounds) continue;
      const current = blockById(shown.blocks, block.id);
      if (!current) continue;
      const reach = 8;
      const probe = document.createElement('canvas');
      Object.assign(probe, { width: reach * 2, height: reach * 2 });
      const context = probe.getContext('2d', { willReadFrequently: true });
      context.translate(reach - point.x * width, reach - point.y * height);
      if (block.port) placeManimFrame(context, { ...poseAt(current), opacity: 1 }, frame, width, height);
      else context.drawImage(frame, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, reach * 2, reach * 2).data;
      for (let at = 3; at < pixels.length; at += 4) if (pixels[at] > 24) return current;
    }
    return null;
  }

  function grab(event) {
    if (!editor || event.button !== 0) return;
    const point = canvasPoint(event);
    const block = blockAt(point, false) ?? selected ?? blockAt(point, true);
    if (!block) return;
    playback.setPlaying(false);
    select(block.id);
    if (block.keys && localAt(block) === null) {
      setStatus({ error: true, text: t('Állítsd az idővonal jelzőjét a blokk idejére.') });
      return;
    }
    drag.current = { kind: 'place', mode: tool === 'view' && block.port ? 'move' : tool, id: block.id, point, block: poseAt(block) };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function place(event) {
    const held = drag.current;
    if (held?.kind !== 'place') return;
    const point = canvasPoint(event);
    const [dx, dy] = [point.x - held.point.x, point.y - held.point.y];
    const near = (value) => Math.abs(value) < 0.012 ? 0 : value;
    const angle = (value) => Math.abs(value) < 3 ? 0 : Math.round(value);
    const from = held.block;
    if (held.mode === 'move') update(held.id, { x: near(from.x + dx), y: near(from.y + dy) });
    else if (held.mode === 'tilt' && event.shiftKey) update(held.id, { rotateZ: angle((from.rotateZ ?? 0) + dx * 180) });
    else if (held.mode === 'tilt') {
      update(held.id, { rotateY: angle((from.rotateY ?? 0) + dx * 180), rotateX: angle((from.rotateX ?? 0) + dy * 180) });
    } else update(held.id, { viewTurn: angle((from.viewTurn ?? 0) - dx * 220), viewRise: angle((from.viewRise ?? 0) + dy * 160) });
  }

  function zoom(event) {
    if (!editor || !selected) return;
    update(selected.id, { scale: poseAt(selected).scale * (event.deltaY < 0 ? 1.05 : 1 / 1.05) });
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
    // Position points too: a sound is often meant for the moment an object arrives.
    const points = [0, playback.time, ...items.filter((item) => !ids.includes(item.id))
      .flatMap((item) => [item.start, item.start + item.duration, ...(item.keys ?? []).map((key) => item.start + key.at)])];
    const near = points.reduce((best, mark) => Math.abs(mark - time) < Math.abs(best - time) ? mark : best, Infinity);
    return Math.abs(near - time) <= reach ? near : null;
  }

  // The lanes keep the pointer: a clip moved to another track is a new element.
  function startDrag(event, held) {
    // While dragging, the scale stays put even if the timeline grows.
    drag.current = { ...held, fit: !view, x: event.clientX, y: event.clientY, from: timeAt(event.clientX) };
    if (!view) setView(visible);
    lanes.current.setPointerCapture(event.pointerId);
  }

  const adds = (event) => event.ctrlKey || event.metaKey || event.shiftKey;

  function holdClip(event, block, kind) {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.closest('.manim-clip').focus();
    playback.setPlaying(false);
    if (kind === 'move' && adds(event)) {
      setSelection((current) => current.includes(block.id) ? current.filter((id) => id !== block.id) : [...current, block.id]);
      return;
    }
    // Dragging one of several selected clips moves all of them.
    const group = kind === 'move' && selection.includes(block.id) && chosen.length > 1 ? chosen : [block];
    if (group.length === 1) select(block.id);
    startDrag(event, { kind, id: block.id, sound: block.sound, start: block.start, duration: block.duration, row: rowOf(block),
      items: group.map(({ id, start, track, sound }) => ({ id, start, track, sound })) });
  }

  // A rectangle drawn from an empty spot selects every clip it touches.
  function holdLanes(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    playback.setPlaying(false);
    const kept = adds(event) ? selection : [];
    setSelection(kept);
    startDrag(event, { kind: 'box', kept, top: event.clientY - lanes.current.getBoundingClientRect().top });
  }

  // A point is dragged along its block to another moment; a click jumps to it.
  function holdKey(event, block, point) {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.focus();
    select(block.id);
    seekKey(block, point.at);
    startDrag(event, { kind: 'key', id: block.id, block, point, others: block.keys.filter((other) => other !== point) });
  }

  function keyKey(event, block, index) {
    if (event.key === 'Delete') removeKey(block, index);
    else if (event.key === 'Enter' || event.key === ' ') seekKey(block, block.keys[index].at);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  function moveOnTimeline(event) {
    const held = drag.current;
    if (!held?.items && held?.kind !== 'box' && held?.kind !== 'key') return;
    if (!held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) < 4) return;
    held.moved = true;
    const rect = lanes.current.getBoundingClientRect();
    // Held beyond either end, the timeline scrolls under the pointer.
    const beyond = event.clientX > rect.right ? 1 : event.clientX < rect.left ? -1 : 0;
    if (beyond) setView((current) => ({ ...current, from: Math.max(0, current.from + beyond * current.length / 50) }));
    if (held.kind === 'box') {
      const top = Math.max(0, Math.min(rect.height - 1, event.clientY - rect.top));
      const [left, right] = [held.from, timeAt(event.clientX)].sort((a, b) => a - b);
      const [upper, lower] = [held.top, top].sort((a, b) => a - b);
      const [first, last] = [upper, lower].map((y) => Math.floor(y / laneHeight()));
      setMarquee({ left, right, upper, lower });
      setSelection([...new Set([...held.kept, ...items.filter((item) => rowOf(item) >= first && rowOf(item) <= last
        && item.start < right && item.start + item.duration > left).map((item) => item.id)])]);
      return;
    }
    const delta = timeAt(event.clientX) - held.from;
    if (held.kind === 'key') {
      const at = Math.min(held.block.duration, Math.max(0, snap(held.point.at + delta)));
      // Two points cannot share a moment.
      if (held.others.some((other) => Math.abs(other.at - at) < 0.05)) return;
      patch(held.id, { keys: [...held.others, { ...held.point, at }] });
      seekKey(held.block, at);
      return;
    }
    const ids = held.items.map((item) => item.id);
    if (held.kind === 'trim') {
      const end = held.start + held.duration + delta;
      let length = Math.max(manimFrame, snap(magnet(end, ids) ?? end) - held.start);
      if (!held.sound) return update(held.id, { duration: length });
      const sound = blockById(shown.sounds, held.id);
      // A recording played once cannot last longer than what is left of its file.
      if (sound.code === undefined && !sound.loop) length = Math.min(length, Math.max(manimFrame, sound.length - sound.offset));
      return patchSound(held.id, { duration: length });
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
    // A plain click on one of several selected clips selects that one alone.
    if (held.kind === 'move' && !held.moved && held.items.length > 1) select(held.id);
  };

  function clipKey(event, block) {
    const ids = selection.includes(block.id) ? selection : [block.id];
    if (event.key === 'Delete') remove(ids);
    else if (event.key === 'Enter' || event.key === ' ') select(block.id);
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') setSelection(items.map(({ id }) => id));
    else if (event.key === 'Escape' && selection.length > 1) select(block.id);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      shift(items.filter((item) => ids.includes(item.id)), event.key === 'ArrowLeft' ? -0.1 : 0.1, 0);
    } else return;
    event.preventDefault();
  }

  function dropOnTimeline(event) {
    const block = event.dataTransfer.getData(dragType);
    const sound = event.dataTransfer.getData(soundDragType);
    if (!block && !sound) return;
    event.preventDefault();
    const row = trackAt(event.clientY);
    const start = timeAt(event.clientX);
    // Dropped among the tracks of the other kind, it finds its own.
    if (block) add(JSON.parse(block), { start, track: Math.min(shown.tracks - 1, row) });
    else addSound(JSON.parse(sound), { start, ...(row >= shown.tracks && { track: row - shown.tracks }) });
  }

  // Code edited by hand: a control whose default changed in the code follows the code.
  async function runCode(block, next) {
    if (next === block.code) return;
    let values = block.values;
    if (values) {
      try {
        const [was, now] = await Promise.all([block.code, next].map(async (source) => Object.fromEntries((await describeThreeBlock(
          { code: source, duration: 4 }, shown, width, height)).controls.map((control) => [control.key, control.initial]))));
        values = Object.fromEntries(Object.entries(values).filter(([key]) => was[key] === now[key]));
      } catch { /* the renderer reports the error of the code itself */ }
    }
    update(block.id, { code: next, values });
  }

  // The sliders show the selected block as it stands at the playhead.
  const posed = selected && poseAt(selected);
  const local = selected ? localAt(selected) : null;
  const slider = (key, label, min, max, step, factor, unit) => <label className="background-slider">
    <span>{label}<span>{short((posed[key] ?? 0) * factor)}{unit}</span></span>
    <RangeInput min={min} max={max} step={step} value={(posed[key] ?? 0) * factor} aria-label={label}
      disabled={Boolean(selected.keys) && local === null}
      onChange={(event) => update(selected.id, { [key]: Number(event.target.value) / factor })} />
  </label>;

  const seconds = (key, label, min) => <label className="field">{label}
    <input type="number" min={min} step={0.1} value={Number(selected[key].toFixed(2))} onChange={(event) =>
      update(selected.id, { [key]: Math.max(min, Number(event.target.value) || 0) })} />
  </label>;

  const apply = () => {
    initial.current = draft;
    // Pictures no block shows any more are not kept in the card.
    onApply(readThree({ ...draft, images: usedThreeImages(draft.blocks, draft.images) }));
    if (!dropped.size) return;
    onDisconnect(wired.filter((input) => dropped.has(inputKey(input))).map(({ port }) => port));
    setDropped(new Set());
  };
  const changed = () => editor && (dropped.size > 0 || JSON.stringify(readThree(draft)) !== JSON.stringify(readThree(initial.current)));
  const close = () => {
    if (!changed() || window.confirm(t('A módosítások elvesznek. Bezárod a szerkesztőt?'))) dialog.current.close();
  };
  const blockError = selected && !selected.port ? errorOf(selected) ?? info.error : null;
  const clipPlace = (item) => ({ left: place100(item.start), width: `${item.duration / visible.length * 100}%`,
    // The name stays in sight when the clip starts left of the view.
    ...(item.start < visible.from && { paddingLeft: `calc(${(visible.from - item.start) / visible.length * 100}% + 7px)` }) });
  const drawn = new Map(soundClips.map((clip) => [clip.id, clip]));

  return createPortal(<dialog ref={dialog} className="gradient-dialog layer-effect-dialog manim-dialog three-dialog" aria-labelledby={heading}
    data-editor-expanded={editorSize.expanded} data-editor={editor}
    onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}
    onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); close(); }}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header className="gradient-header">
      <Box size={19} /><EditorHeading id={heading} beforeOpen={editor ? apply : undefined}>
        {t(editor ? 'AI Three.js szerkesztése' : 'AI Three.js előnézete')}
      </EditorHeading>
      {editor && <div className="manim-history">
        <button type="button" className="icon-button" disabled={!history.canUndo} onClick={history.undo}
          aria-label={t('Visszavonás')} title={`${t('Visszavonás')} (Ctrl+Z)`}><Undo2 size={16} /></button>
        <button type="button" className="icon-button" disabled={!history.canRedo} onClick={history.redo}
          aria-label={t('Újra')} title={`${t('Újra')} (Ctrl+Y)`}><Redo2 size={16} /></button>
      </div>}
      {editor && <div className="manim-clear" ref={clearMenu} onKeyDown={(event) => {
        if (event.key !== 'Escape' || !menuOpen) return;
        event.preventDefault();
        setMenuOpen(false);
      }}>
        <button type="button" className="button" aria-haspopup="menu" aria-expanded={menuOpen}
          disabled={!items.length} onClick={() => setMenuOpen(!menuOpen)}>
          <Trash2 size={15} />{t('Idősáv törlése')}<ChevronDown size={14} /></button>
        {menuOpen && <div className="card-menu" role="menu" aria-label={t('Idősáv törlése')}>
          <button type="button" role="menuitem" disabled={!items.some((item) => !item.port)} onClick={() => requestClear(false)}>
            <span>{t('Csak a blokkok törlése')}</span></button>
          <button type="button" role="menuitem" disabled={!items.some((item) => item.port)} onClick={() => requestClear(true)}>
            <span>{t('Blokkok és bekötések törlése')}</span></button>
        </div>}
      </div>}
      {editor && <button type="button" className="button manim-load-button" aria-haspopup="dialog" onClick={() => setLibraryOpen(true)}>
        <FolderOpen size={15} />{t('Mentések betöltése')}</button>}
      {editor && <button type="button" className="button manim-load-button" aria-haspopup="dialog" onClick={() => setStoreOpen(true)}>
        <Blocks size={15} />{t('Blokkbővítmények')}</button>}
      <EditorSizeButton size={editorSize} />
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={close}><X size={18} /></button>
    </header>
    <div className="manim-workspace" data-editor={editor}>
      {editor && <aside className="manim-library">
        <ThreeBlockLibrary images={draft.images ?? []} onUploadImage={uploadImage} width={width} height={height}
          onAdd={add} onAddEmpty={() => add(emptyThreeSource())} onAddSound={addSound} />
      </aside>}

      <div className="manim-monitor">
        {editor && <div className="manim-tools" role="radiogroup" aria-label={t('Húzás a képen')}>
          {[['move', 'Mozgatás', Move], ['tilt', 'Forgatás', Rotate3d], ['view', '3D nézet', Orbit]].map(([key, label, Icon]) =>
            <button type="button" className="button" role="radio" key={key} aria-checked={tool === key}
              disabled={key === 'view' && Boolean(selected?.port)} onClick={() => setTool(key)}
              title={t(key === 'view' ? 'A 3D blokk kamerájának körbeforgatása' : key === 'tilt'
                ? 'Döntés jobbra-balra és előre-hátra; Shift lenyomásával síkban forog' : 'A blokk áthelyezése')}>
              <Icon size={14} /> {t(label)}</button>)}
        </div>}
        <div className="manim-stage">
          <canvas ref={canvas} width={width} height={height} aria-label={t('AI Three.js előnézete')}
            data-draggable={editor} onPointerDown={grab} onPointerMove={place} onPointerUp={release} onPointerCancel={release} onWheel={zoom} />
        </div>
        <p className="manim-status" role="status" data-error={Boolean(preview.failure || heard.error || status?.error)}>
          {preview.failure ?? (heard.error ? t(heard.error) : runtime === 'loading' ? t('A Three.js indítása…')
            : preview.rendering && !playback.playing ? t('Az animáció számítása…')
              : status?.text ?? (editor ? t('Húzd a réteget a képen, görgővel méretezheted.') : ''))}</p>
        <div ref={heard.element} hidden />
        <div className="manim-transport transition-stage-controls">
          <div className="transition-playback-buttons">
            <button type="button" className="icon-button" aria-label={t(playback.playing ? 'Szünet' : 'Lejátszás')} onClick={playback.toggle}>
              {playback.playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
            </button>
            <button type="button" className="icon-button" aria-label={t('Újrajátszás')} onClick={playback.restart}><RotateCcw size={15} /></button>
            {editor && selected && <button type="button" className="icon-button three-key-button" disabled={local === null}
              aria-pressed={local !== null && threeKeyAt(selected, local) >= 0}
              aria-label={t(local !== null && threeKeyAt(selected, local) >= 0 ? 'Az itt lévő pozíciópont törlése' : 'Pozíciópont mentése itt')}
              title={t(local !== null && threeKeyAt(selected, local) >= 0 ? 'Az itt lévő pozíciópont törlése' : 'Pozíciópont mentése itt')}
              onClick={() => {
                const here = threeKeyAt(selected, local);
                if (here >= 0) removeKey(selected, here);
                else addKey(selected);
              }}><Diamond size={15} fill={local !== null && threeKeyAt(selected, local) >= 0 ? 'currentColor' : 'none'} /></button>}
          </div>
          {editor && <ClipButtons canCopy={copyable.length > 0} canPaste={canPaste} onCopy={copyChosen} onPaste={() => pasteClips()}
            onDuplicate={duplicateChosen} />}
          <RangeInput aria-label={t('Előnézet pozíciója')} min={0} max={Math.max(duration, manimFrame)} step={0.01} value={playback.time}
            onChange={(event) => playback.seek(Number(event.target.value))} />
          <span className="transition-time">{short(playback.time)} / {short(duration)} {t('mp')}</span>
        </div>
      </div>

      {editor && <aside className="manim-inspector">
        <div className="manim-tabs" role="tablist">
          {[['block', 'Blokk'], ['ai', 'AI chat']].map(([key, label]) => <button type="button" role="tab" className="button" key={key}
            aria-selected={tab === key} onClick={() => setTab(key)}>{t(label)}</button>)}
        </div>
        {tab === 'block' && chosen.length > 1 && <div className="manim-block">
          <p><strong>{t(chosen.some((item) => item.sound) ? '{0} elem kijelölve' : '{0} blokk kijelölve', chosen.length)}</strong></p>
          <p className="library-note">{t('Együtt mozgathatók az idősávon (húzással vagy a nyílbillentyűkkel). Szerkeszteni egyetlen kijelölt blokkot lehet.')}</p>
          <div className="manim-row">
            <button type="button" className="button" disabled={!copyable.length} onClick={duplicateChosen}>
              <CopyPlus size={14} /> {t('Duplikálás')}</button>
            <button type="button" className="button" onClick={() => hideChosen(!chosen.every((block) => block.hidden))}>
              {chosen.every((block) => block.hidden) ? <Eye size={14} /> : <EyeOff size={14} />} {t(chosen.every((block) => block.hidden) ? 'Megjelenítés' : 'Elrejtés')}</button>
            <button type="button" className="button" disabled={chosen.every((item) => item.port && !item.sound)} onClick={() => remove(selection)}>
              <Trash2 size={14} /> {t('Törlés')}</button>
          </div>
          <button type="button" className="button" onClick={() => select(null)}><X size={14} /> {t('Kijelölés megszüntetése')}</button>
        </div>}
        {tab === 'block' && !chosen.length && <p className="library-note">{t('Válassz blokkot az idővonalon, vagy adj hozzá egyet a blokktárból.')}</p>}
        {tab === 'block' && selected && <div className="manim-block">
          {selected.port ? <p className="library-note"><Image size={14} /> {t('Bekötött bemenet: {0}. A tartalmát a saját kártyáján szerkesztheted.', selected.name)}</p>
            : <>
              <label className="field">{t('Név')}
                <input value={selected.name} maxLength={80} onChange={(event) => update(selected.id, { name: event.target.value || ' ' })} />
              </label>
              {blockError && <p className="manim-error" role="alert">{blockError}</p>}
              {info.controls.length > 0 && <div className="three-params" key={selected.id}>
                <ThreeParams controls={info.controls} values={selected.values} images={draft.images ?? []} onUpload={uploadImage}
                  onChange={(key, value) => setDraft((current) => ({ ...current, blocks: current.blocks.map((block) => block.id === selected.id
                    ? readThreeBlock({ ...block, values: { ...block.values, [key]: value } }, block.id) : block) }))} />
                <button type="button" className="button" disabled={!selected.values} onClick={() => update(selected.id, { values: undefined })}>
                  <RotateCcw size={14} /> {t('Alapértékek a kód szerint')}</button>
              </div>}
              <details className="manim-preset" open>
                <summary>{t('Kinézet')}</summary>
                <div className="three-params">
                  <ThreeLook look={selected.look} seeThrough={info.seeThrough} onChange={(look) => update(selected.id, { look })} />
                  <ThreeFontField value={selected.font ?? ''} fonts={draft.fonts ?? []} onChange={(font) => update(selected.id, { font })}
                    onUpload={(font) => uploadFont(font, selected.id)} onRemove={removeFont} />
                </div>
              </details>
              <label className="field">{t('Three.js-kód')}
                <textarea className="manim-code" value={code} spellCheck={false} maxLength={maxThreeCode} wrap="off"
                  onChange={(event) => setCode(event.target.value)} onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) runCode(selected, code);
                  }} />
              </label>
              <button type="button" className="button" aria-haspopup="dialog" onClick={() => setCodeEditor({ ...selected, code })}>
                <Code2 size={14} /> {t('Kódszerkesztő')}</button>
              <button type="button" className="button primary" disabled={code === selected.code} onClick={() => runCode(selected, code)}>
                <Play size={14} /> {t('Kód futtatása (Ctrl+Enter)')}</button>
            </>}
          <div className="manim-row">
            {seconds('start', t('Kezdés (mp)'), 0)}
            {seconds('duration', t('Hossz (mp)'), 0.1)}
          </div>
          {selected.port && !selected.open && <button type="button" className="button" onClick={() => update(selected.id, { duration: null })}>
            {t('Tartson az animáció végéig')}</button>}
          <ExitFields effect={selected.exit?.effect ?? 'none'} time={selected.exit?.time ?? 0.5}
            onChange={(exit) => update(selected.id, { exit: exit.effect === 'none' ? undefined : exit })} />
          <ThreeKeysPanel block={selected} local={local} onAdd={() => addKey(selected)} onRemove={(index) => removeKey(selected, index)}
            onClear={() => clearKeys(selected)} onSeek={(at) => seekKey(selected, at)} />
          <h4 className="manim-subheading">{t('A blokk elhelyezése')}</h4>
          {slider('x', t('Vízszintes eltolás'), -100, 100, 1, 100, '%')}
          {slider('y', t('Függőleges eltolás'), -100, 100, 1, 100, '%')}
          {slider('scale', t('Méret'), 10, 300, 1, 100, '%')}
          {slider('opacity', t('Átlátszatlanság'), 0, 100, 1, 100, '%')}
          {slider('rotateX', t('Döntés X tengely körül'), selected.port ? -75 : -360, selected.port ? 75 : 360, 1, 1, '°')}
          {slider('rotateY', t('Döntés Y tengely körül'), selected.port ? -75 : -360, selected.port ? 75 : 360, 1, 1, '°')}
          {slider('rotateZ', t('Forgatás Z tengely körül'), -360, 360, 1, 1, '°')}
          {!selected.port && <>
            {slider('viewTurn', t('3D nézet: körbeforgatás'), -360, 360, 1, 1, '°')}
            {slider('viewRise', t('3D nézet: nézőpont magassága'), -80, 80, 1, 1, '°')}
          </>}
          <button type="button" className="button" disabled={!['rotateX', 'rotateY', 'rotateZ', 'viewTurn', 'viewRise'].some((key) => posed[key])}
            onClick={() => update(selected.id, { rotateX: 0, rotateY: 0, rotateZ: 0, viewTurn: 0, viewRise: 0 })}>
            <RotateCcw size={14} /> {t('Forgatás alaphelyzetbe')}</button>
          <div className="manim-row">
            <button type="button" className="button" onClick={() => update(selected.id, { x: 0, y: 0, scale: 1 })}>
              <RotateCcw size={14} /> {t('Középre')}</button>
            <button type="button" className="button" onClick={() => update(selected.id, { hidden: !selected.hidden })}>
              {selected.hidden ? <Eye size={14} /> : <EyeOff size={14} />} {t(selected.hidden ? 'Megjelenítés' : 'Elrejtés')}</button>
            {!selected.port && <>
              <button type="button" className="button" onClick={duplicateChosen}>
                <CopyPlus size={14} /> {t('Duplikálás')}</button>
              <button type="button" className="button" onClick={() => remove([selected.id])}><Trash2 size={14} /> {t('Törlés')}</button>
            </>}
          </div>
        </div>}
        {tab === 'block' && selectedSound && <ThreeSoundPanel sound={selectedSound} onChange={(change) => patchSound(selectedSound.id, change)}
          onRun={(next) => runSound(selectedSound, next)} onCopy={duplicateChosen} onRemove={() => remove([selectedSound.id])} />}
        {tab === 'ai' && <div className="manim-chat">
          <div className="manim-messages" role="log">
            {!chat.length && <p className="library-note">{t('Írd le, milyen jelenetet vagy videót szeretnél. Az AI külön blokkokra bontva elkészíti, és elhelyezi az idővonalon. Például: „15 másodperces reklám egy kávémárkának: forgó csésze, három előny, a végén akció.” Utána kérhetsz módosítást is, például a kijelölt blokkra.')}{' '}
              {t('Hangot is kérhetsz, akár egy kész animáció alá: „készíts hozzá hangeffekteket”.')}</p>}
            {chat.map((entry, index) => <div key={index} className="manim-message" data-role={entry.role}>
              <p>{entry.text}</p>
              {entry.stats && <AiStats stats={entry.stats} />}
            </div>)}
            {ai.run && <AiProgress run={ai.run} />}
          </div>
          <form onSubmit={ask}>
            <AiSources cardId={cardId} imageActions={[
              { label: 'A kártya képei közé', done: 'A kép bekerült a kártya képei közé: a blokkokban és az AI-kérésben használható.',
                run: async ({ src, name }) => uploadImage(await readManimImageFile(new File([await (await fetch(src)).blob()], name))) },
              { label: 'Háttérrétegként az idővonalra', done: 'A kép háttérkártyaként bekerült, és rákapcsolódott erre a kártyára.',
                run: ({ src, name }) => onAddImageLayer({ src, name }) },
            ]} />
            <label className="field">{t('Videó jellege')}
              <select value={style} onChange={(event) => setStyle(event.target.value)}>
                {Object.entries(threeStyles).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
              </select>
            </label>
            <ThreeAudioModels value={audioChoice} onChange={setAudioChoice} />
            {seesImages && <label className="manim-check" title={t('Még egy AI-kérés: a modell képkockákon átnézi az eredményt, és javítja, amit gyengének lát.')}>
              <input type="checkbox" checked={review} onChange={(event) => {
                setReview(event.target.checked);
                try { localStorage.setItem(reviewKey, event.target.checked ? '1' : '0'); } catch { /* kept until the editor is closed */ }
              }} />
              <span>{t('Képi átnézés a végén (egy további AI-kérés)')}</span>
            </label>}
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
      </aside>}

      {editor && <div className="manim-timeline">
        <div className="manim-track-names">
          <span />
          {Array.from({ length: shown.tracks }, (_, track) => <span key={track}>{t('{0}. sáv', track + 1)}</span>)}
          {Array.from({ length: shown.soundTracks }, (_, track) => <span className="three-sound-name" key={`sound-${track}`}>
            <Volume2 size={11} aria-hidden="true" /> {t('{0}. hang', track + 1)}</span>)}
          <div className="three-track-adders">
            <button type="button" className="button" disabled={shown.tracks >= maxManimTracks} aria-label={t('Sáv')} title={t('Új képsáv')}
              onClick={() => setDraft((current) => ({ ...current, tracks: shown.tracks + 1 }))}><Plus size={12} /><Layers size={12} /></button>
            <button type="button" className="button" disabled={shown.soundTracks >= maxSoundTracks} aria-label={t('Hangsáv')}
              title={t('Új hangsáv')} onClick={() => setDraft((current) => ({ ...current, soundTracks: shown.soundTracks + 1 }))}>
              <Plus size={12} /><Volume2 size={12} /></button>
          </div>
        </div>
        <div className="manim-track-area" ref={trackArea}>
          <div className="manim-ruler" onPointerDown={(event) => { playback.setPlaying(false); playback.seek(timeAt(event.clientX)); }}>
            {marks.map((mark) => <span key={mark} style={{ left: place100(mark) }}>{formatNumber(mark, { maximumFractionDigits: 1 })}</span>)}
          </div>
          <div className="manim-lanes" ref={lanes} onPointerDown={holdLanes} onPointerMove={moveOnTimeline} onPointerUp={release}
            onPointerCancel={release} onDragOver={(event) => {
              if (event.dataTransfer.types.includes(dragType) || event.dataTransfer.types.includes(soundDragType)) event.preventDefault();
            }} onDrop={dropOnTimeline} onContextMenu={(event) => openMenu(event)}>
            {Array.from({ length: rows }, (_, row) => <div className={row < shown.tracks ? 'manim-lane' : 'manim-lane three-sound-lane'} key={row}>
              {items.filter((item) => rowOf(item) === row).map((block) => block.sound ? <div className="manim-clip three-sound-clip"
                key={block.id} role="button" tabIndex={0} aria-label={block.name} aria-pressed={selection.includes(block.id)}
                data-input={Boolean(block.port)} data-hidden={Boolean(block.hidden)} data-error={soundErrors.has(block.id) || !block.file}
                style={clipPlace(block)} onPointerDown={(event) => holdClip(event, block, 'move')} onKeyDown={(event) => clipKey(event, block)}
                onContextMenu={(event) => openMenu(event, block)}>
                {block.file && <AudioWaveform clip={drawn.get(block.id) ?? block} waveform={waveforms.get(block.file)} />}
                <span>{block.name}</span>
                <i aria-hidden="true" onPointerDown={(event) => holdClip(event, block, 'trim')} />
              </div> : <div className="manim-clip" key={block.id}
                role="button" tabIndex={0} aria-label={block.name} aria-pressed={selection.includes(block.id)}
                data-input={Boolean(block.port)} data-hidden={Boolean(block.hidden)} data-error={Boolean(errorOf(block))}
                style={clipPlace(block)}
                onPointerDown={(event) => holdClip(event, block, 'move')} onKeyDown={(event) => clipKey(event, block)}
                onContextMenu={(event) => openMenu(event, block)}>
                <span>{block.name}</span>
                <i aria-hidden="true" onPointerDown={(event) => holdClip(event, block, 'trim')} />
                {block.keys?.map((point, index) => point.at <= block.duration + 0.001
                  && <b className="three-key" key={index} role="button" tabIndex={0}
                    style={{ left: `clamp(7px, ${point.at / block.duration * 100}%, calc(100% - 7px))` }}
                    data-here={selectedId === block.id && local !== null && threeKeyAt(block, local) === index}
                    aria-label={t('Pozíciópont: {0} mp', short(point.at))}
                    title={t('Pozíciópont: {0} mp. Kattintás: ugrás ide; húzás: áthelyezés; jobb gomb vagy Delete: törlés.', short(point.at))}
                    onPointerDown={(event) => holdKey(event, block, point)} onKeyDown={(event) => keyKey(event, block, index)}
                    onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); removeKey(block, index); }} />)}
              </div>)}
            </div>)}
            {marquee && <div className="manim-box" aria-hidden="true" style={{ left: place100(marquee.left),
              width: `${(marquee.right - marquee.left) / visible.length * 100}%`, top: marquee.upper, height: marquee.lower - marquee.upper }} />}
          </div>
          <div className="manim-playhead" style={{ left: place100(playback.time) }} aria-hidden="true" />
        </div>
        <ManimTimelineScroll from={visible.from} length={visible.length} total={total}
          onChange={(from, length) => setView({ from, length })} onFit={() => setView(null)} />
      </div>}
    </div>
    {editor && <footer className="gradient-footer">
      <div className="manim-save-actions">
        <button type="button" className="button" aria-haspopup="dialog" disabled={!ownWork()}
          onClick={() => setSaving({ title: 'Idővonal mentése', save: saveTimeline })}>
          <Save size={15} /> {t('Idővonal mentése')}</button>
        <button type="button" className="button" aria-haspopup="dialog"
          disabled={!(selected && !selected.port) && !(selectedSound && !selectedSound.port)}
          onClick={() => setSaving({ title: 'Kijelölt blokk mentése', initial: (selected ?? selectedSound).name.trim(),
            save: (name) => selected ? saveThreeBlock(name, { ...selected, code }, draft) : saveSfxSound(name, selectedSound) })}>
          <Save size={15} /> {t('Kijelölt blokk mentése')}</button>
      </div>
      <button type="button" className="button" onClick={close}>{t('Mégse')}</button>
      <button type="button" className="button primary" onClick={() => { apply(); dialog.current.close(); }}>{t('Alkalmazás')}</button>
    </footer>}
    {menu && <ClipMenu at={menu} items={menuItems()} onClose={() => setMenu(null)} />}
    {libraryOpen && <ThreeLibraryDialog onTimeline={loadTimeline} onBlock={(block) => add(block)}
      onSound={(sound) => addSound(sound)} onClose={() => setLibraryOpen(false)} />}
    {storeOpen && <ThreeStoreDialog onClose={() => setStoreOpen(false)} />}
    {saving && <ManimSaveDialog {...saving} onSaved={(destination) => { saved(destination); saving.then?.(); }}
      onClose={() => setSaving(null)} />}
    {clearing && <ManimClearDialog onClose={() => setClearing(null)} onDiscard={() => clearTimeline(clearing.wiring)}
      onSave={() => setSaving({ title: 'Idővonal mentése', save: saveTimeline, then: () => clearTimeline(clearing.wiring) })} />}
    {codeEditor && <ThreeCodeEditor cardId={cardId} block={codeEditor} assets={draft} width={width} height={height}
      onApply={(next) => { setCode(next); runCode(blockById(draft.blocks, codeEditor.id) ?? codeEditor, next); }}
      onClose={() => setCodeEditor(null)} />}
  </dialog>, document.body);
}
