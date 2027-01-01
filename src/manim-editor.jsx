import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  Blocks, ChevronDown, ClipboardPaste, Code2, CopyPlus, Redo2, SlidersHorizontal, Undo2, Copy, Eye, EyeOff, FolderOpen, Image, Move, Orbit,
  Pause, Play, Plus, Rotate3d, RotateCcw, Save, Scissors, Send, Sigma, Trash2, X,
} from 'lucide-react';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { formatNumber, t } from './i18n';
import { usePlayback, usePlaybackFocus } from './playback';
import { resolutions } from './project';
import { RangeInput } from './range-input';
import { askManim, mergeManimBlocks } from './manim-ai';
import { CodeSettings, PresetSettings } from './manim-block-settings';
import { ExitFields } from './manim-preset-panels';
import { activePreset } from './manim-presets';
import { AiProgress, AiStats, useAiRun } from './manim-ai-status';
import { sourcePayload } from './ai-sources';
import AiSources from './ai-sources-panel';
import { clipsSpan, copyToClipboard, placeClips, useClipboard } from './clip-clipboard';
import { ClipButtons, ClipMenu, useClipShortcuts } from './clip-tools';
import ManimCodeEditor from './manim-code-editor';
import ManimFontField from './manim-font-field';
import { manimSpec, mergeManimFonts, usedManimFonts } from './manim-fonts';
import { mergeManimImages, usedManimImages } from './manim-images';
import { isManim3D } from './manim-source';
import ManimStoreDialog from './manim-store-dialog';
import ManimTimelineScroll, { timelineView } from './manim-timeline-scroll';
import ManimBlockLibrary, { manimDragType as dragType } from './manim-block-library';
import { exampleTimeline, manimExampleTimelines } from './manim-showcase';
import { isSavedManimTimeline, manimTimelineContent, saveManimBlock, saveManimTimeline } from './manim-library';
import ManimClearDialog from './manim-clear-dialog';
import ManimLibraryDialog from './manim-library-dialog';
import { drawManim, loadManim, loadManimFilm, manimBlockFrame, manimErrorText, manimFilm, manimStatus, placeManimFrame, subscribeManim } from './manim-runtime';
import ManimSaveDialog from './manim-save-dialog';
import {
  defaultManim, defaultManimSeconds, manimBlocksAt, manimDuration, manimFrame, manimScene, maxManimBlocks, maxManimCode, maxManimSeconds,
  maxManimTracks,
  readManim, readManimBlock, storedManimBlock, withManimTimeline, withSplitManimBlock,
} from './manim-settings';
import './layer-effect.css';
import './manim.css';

const inputKey = ({ port, sourceId }) => `${port}:${sourceId}`;
const snap = (seconds) => Math.max(0, Math.round(seconds / manimFrame) * manimFrame);
const short = (value) => formatNumber(value, { maximumFractionDigits: 2 });
const rulerSteps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120];

function newBlockCode() {
  return 'circle = Circle(color=BLUE, fill_opacity=0.5)\nself.play(Create(circle))\nself.wait(2)\n';
}

// The first free track at `start`, so that a new block does not cover another one in time.
function freeTrack(blocks, start, duration) {
  for (let track = 0; track < maxManimTracks; track++) {
    if (!blocks.some((block) => block.track === track && block.start < start + duration && block.start + block.duration > start)) return track;
  }
  return 0;
}

// The time a block needs to show its whole animation and leave.
const fullLength = (seconds, exit) => seconds + (exit?.time ?? 0);

const historyLimit = 100;
// Changes closer together than this, or made in one drag, are one step.
const stepGap = 600;

/**
 * Undo and redo of what the editor works on. `quiet` marks the next change as one the user did
 * not make; `drag` tells which drag is going on.
 */
function useHistory(draft, dropped, restore, drag) {
  const held = useRef(null);
  const [, setSteps] = useState(0);
  const content = () => JSON.stringify([draft.tracks, draft.blocks, (draft.fonts ?? []).length, (draft.images ?? []).length, [...dropped]]);
  held.current ??= { past: [], future: [], now: { draft, dropped }, content: content(), at: 0, group: null, silent: false };
  useEffect(() => {
    const history = held.current;
    const next = content();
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
    history.content = JSON.stringify([state.draft.tracks, state.draft.blocks, (state.draft.fonts ?? []).length,
      (state.draft.images ?? []).length, [...state.dropped]]);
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

function AngleSlider({ label, value, limit, held, onChange }) {
  const [moving, setMoving] = useState(null);
  const shown = moving ?? value;
  const finish = () => {
    if (moving === null) return;
    onChange(moving);
    setMoving(null);
  };
  return <label className="background-slider">
    <span>{label}<span>{shown}°</span></span>
    <RangeInput min={-limit} max={limit} step={1} value={shown} aria-label={label}
      onChange={(event) => held ? setMoving(Number(event.target.value)) : onChange(Number(event.target.value))}
      onPointerUp={finish} onKeyUp={finish} onBlur={finish} />
  </label>;
}

/** Records the films of the code blocks, loads the wired backgrounds, and reports lengths and errors. */
function useFilms(blocks, assets, width, height) {
  const [version, setVersion] = useState(0);
  const [failure, setFailure] = useState(null);
  const own = blocks.filter((block) => !block.port);
  const specs = own.map((block) => manimSpec(block, assets));
  const codes = specs.map((spec) => [spec.code, spec.wide, spec.font, spec.view, ...spec.fonts.map(({ id }) => id),
    ...spec.images.map(({ id }) => id)].join('\u0001')).join('\u0000');
  const backgrounds = blocks.filter((block) => block.port && !block.hidden);
  const loaded = backgrounds.map((block) => block.id).join('\u0000');
  useEffect(() => {
    let current = true;
    setFailure(null);
    for (const spec of specs) {
      loadManimFilm(spec, width, height).then(() => { if (current) setVersion((value) => value + 1); },
        (issue) => { if (current) setFailure(issue.message); });
    }
    return () => { current = false; };
  }, [codes, width, height]);
  useEffect(() => {
    let current = true;
    loadManim({ blocks: backgrounds }, width, height).then(() => { if (current) setVersion((value) => value + 1); },
      (issue) => { if (current) setFailure(issue.message); });
    return () => { current = false; };
  }, [loaded, width, height]);
  const film = (block) => block.port ? undefined : manimFilm(manimSpec(block, assets), width, height);
  return { film, version, failure };
}

// What the editor works on: every wired input has its own clip from the start.
function openDraft(data, inputs) {
  const scene = manimScene(readManim(data), inputs);
  return { ports: scene.ports, tracks: scene.tracks, blocks: scene.blocks.map(storedManimBlock),
    ...(scene.fonts && { fonts: scene.fonts }), ...(scene.images && { images: scene.images }) };
}

export default function ManimEditor({ cardId, data, inputs: wired, editor, settings, onApply, onAddImageLayer, onDisconnect, onClose }) {
  const dialog = useRef(null);
  const canvas = useRef(null);
  const lanes = useRef(null);
  const drag = useRef(null);
  const request = useRef(null);
  const automatic = useRef(new Set());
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
  const [menu, setMenu] = useState(null);
  const clipboard = useClipboard();
  // The part of the timeline on screen; null shows all of it.
  const [view, setView] = useState(null);
  const [box, setBox] = useState(null);
  const trackArea = useRef(null);
  const [tab, setTab] = useState('code');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [storeOpen, setStoreOpen] = useState(false);
  // What dragging on the preview does: move the block, lean it, or turn a 3D camera.
  const [tool, setTool] = useState('move');
  const [turning, setTurning] = useState(null);
  const [saving, setSaving] = useState(null);
  const [codeEditor, setCodeEditor] = useState(null);
  const [code, setCode] = useState('');
  const [status, setStatus] = useState(null);
  const [chat, setChat] = useState([]);
  const [prompt, setPrompt] = useState('');
  const ai = useAiRun();
  const busy = Boolean(ai.run);
  const runtime = useSyncExternalStore(subscribeManim, manimStatus);
  const resolution = resolutions[settings.resolution];
  const size = editorSize.expanded ? 1280 : 854;
  const width = Math.round(size * Math.min(1, resolution.width / resolution.height) / 2) * 2;
  const height = Math.round(width * resolution.height / resolution.width / 2) * 2;
  const shown = useMemo(() => manimScene(editor ? draft : readManim(data), inputs), [editor, draft, data, inputs]);
  const { film, version, failure } = useFilms(shown.blocks, shown, width, height);
  const duration = manimDuration(shown);
  const playback = usePlayback(Math.max(duration, manimFrame), true, !editor);
  const claim = usePlaybackFocus(() => playback.setPlaying(false));
  // Blocks are edited one at a time; several can be moved, copied and removed together.
  const chosen = shown.blocks.filter((block) => selection.includes(block.id));
  const selected = chosen.length === 1 ? chosen[0] : null;
  const selectedId = selected?.id ?? null;
  const span = Math.max(10, Math.ceil(duration * 1.15));
  const total = Math.max(span, view ? view.from + view.length : 0);
  const visible = view ? timelineView(view.from, view.length, total) : { from: 0, length: span };
  const place100 = (seconds) => `${(seconds - visible.from) / visible.length * 100}%`;
  const rulerStep = rulerSteps.find((step) => visible.length / step <= 12) ?? 120;
  const marks = Array.from({ length: Math.floor((visible.from + visible.length) / rulerStep) - Math.ceil(visible.from / rulerStep) + 1 },
    (_, index) => Number(((Math.ceil(visible.from / rulerStep) + index) * rulerStep).toFixed(2)));

  const history = useHistory(draft, dropped, (state) => {
    automatic.current.clear();
    setDraft(state.draft);
    setDropped(state.dropped);
  }, drag);
  // Ctrl+Z and Ctrl+Y, except where they belong to a text being typed. They are taken from the whole window:
  // with the focus on nothing, the browser would undo the last typing in a field instead.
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
    const placed = new Set(current.blocks.map((block) => `${block.port} ${block.sourceId}`));
    if (inputs.every((input) => placed.has(`${input.port} ${input.sourceId}`))) return current;
    const scene = manimScene(current, inputs);
    history.quiet();
    return { ...current, tracks: scene.tracks, blocks: scene.blocks.map(storedManimBlock) };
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
  // Ctrl + wheel zooms around the pointer, Shift + wheel scrolls. React's own wheel events
  // cannot keep the browser from zooming the page.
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

  // A new block takes the length of its animation as soon as that is known.
  useEffect(() => {
    const known = draft.blocks.filter((block) => automatic.current.has(block.id) && film(block)?.duration);
    if (!known.length) return;
    for (const block of known) automatic.current.delete(block.id);
    // The lengths are read now: by the time the update below runs, a block may have been changed
    // into one that has not been recorded yet.
    const measured = new Map(known.map((block) => [block.id, { code: block.code, length: film(block).duration }]));
    // Fitting the length is part of the change that asked for it.
    history.quiet();
    setDraft((current) => ({ ...current, blocks: current.blocks.map((block) => {
      const found = measured.get(block.id);
      if (!found) return block;
      // Changed code is measured again when its own film is ready.
      if (found.code !== block.code) {
        automatic.current.add(block.id);
        return block;
      }
      return { ...block, duration: Math.max(manimFrame, fullLength(found.length, block.exit)) };
    }) }));
  }, [version, draft]);

  useEffect(() => {
    const context = canvas.current.getContext('2d');
    context.clearRect(0, 0, width, height);
    try { drawManim(context, shown, playback.time, width, height); }
    catch (issue) { setStatus({ error: true, text: issue.message }); }
  }, [shown, playback.time, version, width, height]);

  const update = (id, change) => setDraft((current) => ({ ...current,
    blocks: current.blocks.map((block) => block.id === id ? readManimBlock({ ...block, ...change }, id) : block) }));
  const fail = (issue) => setStatus({ error: true, text: issue.uiMessage ? t(issue.uiMessage) : issue.message });

  // An uploaded font file is kept with the card; `blockId` is the block to set in it.
  const uploadFont = (font, blockId) => setDraft((current) => {
    const fonts = mergeManimFonts(current.fonts, [font]);
    if (!fonts.some(({ data }) => data === font.data)) return current;
    return { ...current, fonts, blocks: current.blocks.map((block) => block.id === blockId ? { ...block, font: font.family } : block) };
  });
  const removeFont = (family) => setDraft((current) => ({ ...current,
    fonts: (current.fonts ?? []).filter((font) => font.family !== family),
    blocks: current.blocks.map((block) => block.font === family ? readManimBlock({ ...block, font: '' }) : block) }));

  function add(source, placement = {}) {
    if (draft.blocks.length >= maxManimBlocks) return;
    const start = snap(placement.start ?? playback.time);
    const length = source.duration ?? defaultManimSeconds;
    let track = placement.track ?? freeTrack(shown.blocks, start, length);
    // A wired background would hide a block below it: then a track is opened just above it.
    const cover = Math.min(...shown.blocks.filter((item) => item.port && !item.hidden
      && item.start < start + length && item.start + item.duration > start).map((item) => item.track));
    const insert = placement.track === undefined && track > cover && shown.tracks < maxManimTracks;
    if (insert) track = cover;
    const block = readManimBlock({ ...source, start, track }, crypto.randomUUID());
    if (!source.duration) automatic.current.add(block.id);
    setDraft((current) => {
      const fonts = mergeManimFonts(current.fonts, source.fonts);
      const images = mergeManimImages(current.images, source.images);
      const blocks = insert ? current.blocks.map((item) => item.track >= track ? { ...item, track: item.track + 1 } : item)
        : current.blocks;
      return { ...current, ...(fonts.length && { fonts }), ...(images.length && { images }), tracks: insert ? shown.tracks + 1 : Math.max(current.tracks, track + 1),
        blocks: [...blocks, block] };
    });
    select(block.id);
    setTab('code');
    if (view && (start < view.from || start >= view.from + view.length)) setView({ from: start, length: view.length });
  }

  function remove(ids) {
    // A wired input lasts as long as its cable does: it can only be hidden here.
    setDraft((current) => ({ ...current, blocks: current.blocks
      .filter((block) => block.port || !ids.includes(block.id))
      .map((block) => block.port && ids.includes(block.id) ? { ...block, hidden: true } : block) }));
    setSelection((current) => current.filter((id) => !ids.includes(id)
      || draft.blocks.some((block) => block.id === id && block.port)));
  }

  // Moves several blocks as one: none of them may leave the timeline, so they keep their places
  // relative to each other.
  function shift(items, seconds, tracks) {
    const by = Math.max(-Math.min(...items.map((item) => item.start)),
      Math.min(maxManimSeconds - Math.max(...items.map((item) => item.start)), Math.round(seconds / manimFrame) * manimFrame));
    const down = Math.max(-Math.min(...items.map((item) => item.track)),
      Math.min(shown.tracks - 1 - Math.max(...items.map((item) => item.track)), tracks));
    const moved = new Map(items.map((item) => [item.id, item]));
    setDraft((current) => ({ ...current, blocks: current.blocks.map((block) => {
      const item = moved.get(block.id);
      return item ? readManimBlock({ ...block, start: item.start + by, track: item.track + down }, block.id) : block;
    }) }));
  }

  // ── copy, paste, duplicate ──
  // A wired picture is there once for each cable.
  const copyable = chosen.filter((block) => !block.port);
  const clipsOf = (items) => {
    const blocks = items.map(storedManimBlock);
    return { cardId, blockKind: 'manim', blocks, sounds: [], fonts: usedManimFonts(blocks, draft.fonts),
      images: usedManimImages(blocks, draft.images) };
  };
  const canPaste = clipboard?.blockKind === 'manim' && clipboard.blocks.length > 0;

  // Puts copies of the blocks of `clips` on the timeline so that their first one is at `at`.
  function insert(clips, at) {
    if (draft.blocks.length + clips.blocks.length > maxManimBlocks) {
      setStatus({ error: true, text: t('Legfeljebb {0} blokk fér el a kártyán.', maxManimBlocks) });
      return;
    }
    // A block below a wired background would be hidden by it.
    const covered = (track, start, end) => shown.blocks.some((block) => block.port && !block.hidden && block.track <= track
      && block.start < end && block.start + block.duration > start);
    const blocks = placeClips(clips.blocks, shown.blocks, { from: clipsSpan(clips.blocks).from, at: snap(at), maxTracks: maxManimTracks,
      allowed: (track, start, end) => !covered(track, start, end) }).map((block) => readManimBlock(block, crypto.randomUUID()));
    setDraft((current) => {
      const fonts = mergeManimFonts(current.fonts, clips.fonts);
      const images = mergeManimImages(current.images, clips.images);
      return { ...current, ...(fonts.length && { fonts }), ...(images.length && { images }), blocks: [...current.blocks, ...blocks],
        tracks: blocks.reduce((count, block) => Math.max(count, block.track + 1), current.tracks) };
    });
    setSelection(blocks.map((block) => block.id));
  }

  function copyChosen() {
    if (!copyable.length) return;
    copyToClipboard(clipsOf(copyable));
    setStatus({ text: t('{0} elem a vágólapra került.', copyable.length) });
  }
  function cutChosen() {
    if (!copyable.length) return;
    copyChosen();
    remove(copyable.map((block) => block.id));
  }
  const pasteClips = (at = playback.time) => {
    if (canPaste) insert(clipboard, at);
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
    { label: 'Törlés', keys: 'Delete', icon: Trash2, disabled: !copyable.length, run: () => remove(copyable.map((block) => block.id)) },
  ];

  const hideChosen = (hidden) => setDraft((current) => ({ ...current,
    blocks: current.blocks.map((block) => selection.includes(block.id) ? { ...block, hidden } : block) }));

  function loadTimeline(timeline) {
    if (draft.blocks.some((block) => !block.port) && !window.confirm(t('A jelenlegi idővonal lecserélődik. Folytatod?'))) return false;
    const next = withManimTimeline(draft, timeline);
    setDraft(next);
    select(next.blocks[0]?.id);
    setView(null);
    playback.seek(0, Math.max(manimFrame, manimDuration(manimScene(next, inputs))));
    return true;
  }

  function split(id, parts) {
    const next = withSplitManimBlock(draft, id, parts);
    if (!next) {
      setStatus({ error: true, text: t('A felbontáshoz nincs elég szabad sáv vagy blokkhely.') });
      return;
    }
    setDraft(next);
    select(next.blocks.at(-1).id);
  }

  const saved = (destination) => setStatus({ text: t(destination === 'folder' ? 'A mentés a kijelölt mappába került.' : 'A mentés letöltése elindult.') });
  const saveTimeline = async (name) => {
    const destination = await saveManimTimeline(name, draft);
    savedContent.current = manimTimelineContent(draft);
    return destination;
  };

  function clearTimeline(wiring) {
    automatic.current.clear();
    playback.setPlaying(false);
    playback.seek(0);
    select(null);
    setView(null);
    if (wiring) setDropped(new Set(wired.map(inputKey)));
    setDraft((current) => {
      const blocks = wiring ? [] : current.blocks.filter((block) => block.port);
      const used = blocks.reduce((count, block) => Math.max(count, block.track + 1), 0);
      return { ...current, blocks, tracks: Math.max(defaultManim.tracks, used) };
    });
  }

  // Asks for a save first if the blocks about to be removed exist nowhere else.
  async function requestClear(wiring) {
    setMenuOpen(false);
    if (!draft.blocks.some((block) => !block.port)) return clearTimeline(wiring);
    const content = manimTimelineContent(draft);
    const known = content === savedContent.current
      || manimExampleTimelines.some(({ key }) => manimTimelineContent(readManim(exampleTimeline(key))) === content)
      || await isSavedManimTimeline(draft).catch(() => false);
    if (known) return clearTimeline(wiring);
    setClearing({ wiring });
  }

  async function ask(event) {
    event.preventDefault();
    if (busy || !prompt.trim()) return;
    const text = prompt.trim();
    const controller = new AbortController();
    request.current = controller;
    setPrompt('');
    ai.begin();
    const history = chat.filter((entry) => entry.role === 'user').map((entry) => entry.text);
    setChat((entries) => [...entries, { role: 'user', text }]);
    try {
      const sources = await sourcePayload(cardId);
      const answer = await askManim({ request: text, data: shown, selected: selected?.port ? null : selectedId, history, sources,
        width: resolution.width, height: resolution.height, signal: controller.signal, progress: ai.progress });
      // New blocks get their ids here, so that the first one can be selected for fine-tuning.
      const known = new Set(draft.blocks.map((block) => block.id));
      const blocks = answer.blocks.map((block) => known.has(block.id) ? block : { ...block, id: crypto.randomUUID() });
      setDraft((current) => mergeManimBlocks(current, { ...answer, blocks }));
      if (blocks.length) select(blocks[0].id);
      const failed = answer.failed.map(({ name, error }) => `${name}: ${error}`).join('\n');
      setChat((entries) => [...entries, { role: 'ai', stats: answer.stats, text: [answer.reply || t('Elkészült.'),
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
    const box = canvas.current.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
  }

  // Code blocks are picked by what is visible of them, a background by its frame.
  function blockAt(point, backgrounds) {
    for (const block of manimBlocksAt(shown, playback.time).reverse()) {
      if (Boolean(block.port) !== backgrounds) continue;
      const local = playback.time - block.start;
      const frame = manimBlockFrame(block, shown, local, width, height);
      if (!frame) continue;
      // The block is drawn as it is placed, around the pointer only.
      const reach = 8;
      const probe = document.createElement('canvas');
      Object.assign(probe, { width: reach * 2, height: reach * 2 });
      const context = probe.getContext('2d', { willReadFrequently: true });
      context.translate(reach - point.x * width, reach - point.y * height);
      placeManimFrame(context, { ...block, opacity: 1 }, frame, width, height);
      const pixels = context.getImageData(0, 0, reach * 2, reach * 2).data;
      for (let at = 3; at < pixels.length; at += 4) if (pixels[at] > 24) return block;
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
    const kind = tool === 'view' && !canView(block) ? 'move' : tool;
    drag.current = { kind: 'place', mode: kind, id: block.id, point, block };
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
      update(held.id, { rotateY: angle((from.rotateY ?? 0) + dx * 150), rotateX: angle((from.rotateX ?? 0) - dy * 150) });
    } else {
      // A 3D view has to be recorded again, so it changes when the pointer is let go.
      held.view = { viewTurn: angle((from.viewTurn ?? 0) - dx * 220), viewRise: angle((from.viewRise ?? 0) + dy * 160) };
      setTurning(held.view);
    }
  }

  function zoom(event) {
    if (!editor || !selected) return;
    update(selected.id, { scale: selected.scale * (event.deltaY < 0 ? 1.05 : 1 / 1.05) });
  }

  // ── dragging clips on the timeline ──
  const timeAt = (clientX) => {
    const rect = lanes.current.getBoundingClientRect();
    return Math.max(0, visible.from + (clientX - rect.left) / rect.width * visible.length);
  };
  const laneHeight = () => lanes.current.firstElementChild.offsetHeight;
  const trackAt = (clientY) => Math.max(0, Math.min(shown.tracks - 1,
    Math.floor((clientY - lanes.current.getBoundingClientRect().top) / laneHeight())));

  // Clip edges, the start and the playhead attract what is dragged near them.
  function magnet(time, ids) {
    const reach = visible.length / lanes.current.clientWidth * 7;
    const marks = [0, playback.time, ...shown.blocks.filter((block) => !ids.includes(block.id))
      .flatMap((block) => [block.start, block.start + block.duration])];
    const near = marks.reduce((best, mark) => Math.abs(mark - time) < Math.abs(best - time) ? mark : best, Infinity);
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
    startDrag(event, { kind, id: block.id, start: block.start, duration: block.duration, track: block.track,
      items: group.map(({ id, start, track }) => ({ id, start, track })) });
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

  function moveOnTimeline(event) {
    const held = drag.current;
    if (!held?.items && held?.kind !== 'box') return;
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
      setBox({ left, right, upper, lower });
      setSelection([...new Set([...held.kept, ...shown.blocks.filter((block) => block.track >= first && block.track <= last
        && block.start < right && block.start + block.duration > left).map((block) => block.id)])]);
      return;
    }
    const delta = timeAt(event.clientX) - held.from;
    const ids = held.items.map((item) => item.id);
    for (const id of ids) automatic.current.delete(id);
    if (held.kind === 'trim') {
      const end = held.start + held.duration + delta;
      update(held.id, { duration: Math.max(manimFrame, snap(magnet(end, ids) ?? end) - held.start) });
      return;
    }
    let start = held.start + delta;
    const head = magnet(start, ids);
    const tail = magnet(start + held.duration, ids);
    if (head !== null) start = head;
    else if (tail !== null) start = tail - held.duration;
    shift(held.items, start - held.start, trackAt(event.clientY) - held.track);
  }

  const release = () => {
    const held = drag.current;
    drag.current = null;
    if (!held) return;
    if (held.fit) setView(null);
    setBox(null);
    // A plain click on one of several selected clips selects that one alone.
    if (held.kind === 'move' && !held.moved && held.items.length > 1) select(held.id);
    if (!held.view) return;
    update(held.id, held.view);
    setTurning(null);
  };
  const canView = (block) => Boolean(block && !block.port && isManim3D(block.code));

  function clipKey(event, block) {
    const ids = selection.includes(block.id) ? selection : [block.id];
    if (event.key === 'Delete') remove(ids);
    else if (event.key === 'Enter' || event.key === ' ') select(block.id);
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') setSelection(shown.blocks.map(({ id }) => id));
    else if (event.key === 'Escape' && selection.length > 1) select(block.id);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      shift(shown.blocks.filter((item) => ids.includes(item.id)), event.key === 'ArrowLeft' ? -0.1 : 0.1, 0);
    } else return;
    event.preventDefault();
  }

  function dropOnTimeline(event) {
    const value = event.dataTransfer.getData(dragType);
    if (!value) return;
    event.preventDefault();
    add(JSON.parse(value), { start: timeAt(event.clientX), track: trackAt(event.clientY) });
  }

  const slider = (key, label, min, max, step, factor, unit) => <label className="background-slider">
    <span>{label}<span>{short(selected[key] * factor)}{unit}</span></span>
    <RangeInput min={min} max={max} step={step} value={selected[key] * factor} aria-label={label}
      onChange={(event) => update(selected.id, { [key]: Number(event.target.value) / factor })} />
  </label>;

  // With `held`, the value is taken over when the slider is let go.
  const angle = (key, label, limit, held) => <AngleSlider key={`${selected.id} ${key}`} label={label} limit={limit} held={held}
    value={selected[key] ?? 0} onChange={(value) => update(selected.id, { [key]: value })} />;

  const seconds = (key, label, min) => <label className="field">{label}
    <input type="number" min={min} step={0.1} value={Number(selected[key].toFixed(2))} onChange={(event) => {
      automatic.current.delete(selected.id);
      update(selected.id, { [key]: Math.max(min, Number(event.target.value) || 0) });
    }} />
  </label>;

  // A block that lasts exactly as long as its animation keeps doing so when that changes.
  const fits = (block) => {
    const length = film(block)?.duration;
    return length > 0 && Math.abs(block.duration - fullLength(length, block.exit)) < 0.1;
  };

  function rewrite(block, change, image) {
    if (change.code !== block.code && fits(block)) automatic.current.add(block.id);
    const original = block.original ?? { code: block.code, preset: block.preset, font: block.font };
    setDraft((current) => {
      const images = image ? mergeManimImages(current.images, [image]) : current.images;
      return { ...current, ...(images?.length && { images }),
        blocks: current.blocks.map((item) => item.id === block.id ? readManimBlock({ ...item, original, ...change }, item.id) : item) };
    });
  }

  function restoreOriginal(block) {
    const { code: was, preset, font } = block.original;
    if (was !== block.code && fits(block)) automatic.current.add(block.id);
    update(block.id, { code: was, preset, font, original: undefined });
  }

  // Code edited by hand is a new starting point for the controls.
  const runCode = (id, next) => update(id, { code: next, ...(next !== draft.blocks.find((item) => item.id === id)?.code && { original: undefined }) });

  function setExit(block, exit) {
    const next = exit.effect === 'none' ? undefined : exit;
    update(block.id, { exit: next, ...(fits(block) && { duration: fullLength(film(block).duration, next) }) });
  }

  const apply = () => {
    initial.current = draft;
    // Pictures no block shows any more are not kept in the card.
    onApply(readManim({ ...draft, images: usedManimImages(draft.blocks, draft.images) }));
    if (!dropped.size) return;
    onDisconnect(wired.filter((input) => dropped.has(inputKey(input))).map(({ port }) => port));
    setDropped(new Set());
  };
  const changed = () => editor && (dropped.size > 0 || JSON.stringify(readManim(draft)) !== JSON.stringify(readManim(initial.current)));
  const close = () => {
    if (!changed() || window.confirm(t('A módosítások elvesznek. Bezárod a szerkesztőt?'))) dialog.current.close();
  };
  const selectedFilm = selected && film(selected);
  const loading = shown.blocks.some((block) => !block.port && !block.hidden && !film(block)?.chunks);

  return createPortal(<dialog ref={dialog} className="gradient-dialog layer-effect-dialog manim-dialog" aria-labelledby={heading}
    data-editor-expanded={editorSize.expanded} data-editor={editor}
    onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}
    onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); close(); }}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header className="gradient-header">
      <Sigma size={19} /><EditorHeading id={heading} beforeOpen={editor ? apply : undefined}>
        {t(editor ? 'AI ManimGX szerkesztése' : 'AI ManimGX előnézete')}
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
          disabled={!shown.blocks.length} onClick={() => setMenuOpen(!menuOpen)}>
          <Trash2 size={15} />{t('Idősáv törlése')}<ChevronDown size={14} /></button>
        {menuOpen && <div className="card-menu" role="menu" aria-label={t('Idősáv törlése')}>
          <button type="button" role="menuitem" disabled={!shown.blocks.some((block) => !block.port)} onClick={() => requestClear(false)}>
            <span>{t('Csak a blokkok törlése')}</span></button>
          <button type="button" role="menuitem" disabled={!shown.blocks.some((block) => block.port)} onClick={() => requestClear(true)}>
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
        <ManimBlockLibrary fonts={draft.fonts ?? []} onUploadFont={uploadFont} onRemoveFont={removeFont}
          onAdd={add} onAddEmpty={() => add({ name: t('Üres blokk'), code: newBlockCode() })} />
      </aside>}

      <div className="manim-monitor">
        {editor && <div className="manim-tools" role="radiogroup" aria-label={t('Húzás a képen')}>
          {[['move', 'Mozgatás', Move], ['tilt', 'Forgatás', Rotate3d], ['view', '3D nézet', Orbit]].map(([key, label, Icon]) =>
            <button type="button" className="button" role="radio" key={key} aria-checked={tool === key}
              disabled={key === 'view' && !canView(selected)} onClick={() => setTool(key)}
              title={t(key === 'view' ? 'A 3D blokk kamerájának körbeforgatása' : key === 'tilt'
                ? 'Döntés jobbra-balra és előre-hátra; Shift lenyomásával síkban forog' : 'A blokk áthelyezése')}>
              <Icon size={14} /> {t(label)}</button>)}
        </div>}
        <div className="manim-stage">
          <canvas ref={canvas} width={width} height={height} aria-label={t('AI ManimGX előnézete')}
            data-draggable={editor} onPointerDown={grab} onPointerMove={place} onPointerUp={release} onPointerCancel={release} onWheel={zoom} />
        </div>
        <p className="manim-status" role="status" data-error={Boolean(failure || status?.error)}>
          {failure ?? (runtime === 'loading' ? t('A ManimGX indítása… (néhány másodperc)')
            : turning ? t('3D nézet: elfordítás {0}°, emelés {1}° – engedd el a számításhoz', turning.viewTurn, turning.viewRise)
            : loading ? t('Az animáció számítása…') : status?.text ?? (editor ? t('Húzd a réteget a képen, görgővel méretezheted.') : ''))}</p>
        <div className="manim-transport transition-stage-controls">
          <div className="transition-playback-buttons">
            <button type="button" className="icon-button" aria-label={t(playback.playing ? 'Szünet' : 'Lejátszás')} onClick={playback.toggle}>
              {playback.playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
            </button>
            <button type="button" className="icon-button" aria-label={t('Újrajátszás')} onClick={playback.restart}><RotateCcw size={15} /></button>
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
          {[['code', 'Blokk'], ['ai', 'AI chat']].map(([key, label]) => <button type="button" role="tab" className="button" key={key}
            aria-selected={tab === key} onClick={() => setTab(key)}>{t(label)}</button>)}
        </div>
        {tab === 'code' && chosen.length > 1 && <div className="manim-block">
          <p><strong>{t('{0} blokk kijelölve', chosen.length)}</strong></p>
          <p className="library-note">{t('Együtt mozgathatók az idősávon (húzással vagy a nyílbillentyűkkel). Szerkeszteni egyetlen kijelölt blokkot lehet.')}</p>
          <div className="manim-row">
            <button type="button" className="button" disabled={!copyable.length} onClick={duplicateChosen}>
              <CopyPlus size={14} /> {t('Duplikálás')}</button>
            <button type="button" className="button" onClick={() => hideChosen(!chosen.every((block) => block.hidden))}>
              {chosen.every((block) => block.hidden) ? <Eye size={14} /> : <EyeOff size={14} />} {t(chosen.every((block) => block.hidden) ? 'Megjelenítés' : 'Elrejtés')}</button>
            <button type="button" className="button" disabled={chosen.every((block) => block.port)} onClick={() => remove(selection)}>
              <Trash2 size={14} /> {t('Törlés')}</button>
          </div>
          <button type="button" className="button" onClick={() => select(null)}><X size={14} /> {t('Kijelölés megszüntetése')}</button>
        </div>}
        {tab === 'code' && !chosen.length && <p className="library-note">{t('Válassz blokkot az idővonalon, vagy adj hozzá egyet a blokktárból.')}</p>}
        {tab === 'code' && selected && <div className="manim-block">
          {selected.port ? <p className="library-note"><Image size={14} /> {t('Bekötött bemenet: {0}. A tartalmát a saját kártyáján szerkesztheted.', selected.name)}</p>
            : <>
              <label className="field">{t('Név')}
                <input value={selected.name} maxLength={80} onChange={(event) => update(selected.id, { name: event.target.value || ' ' })} />
              </label>
              {activePreset(selected) ? <PresetSettings key={`settings ${selected.id}`} block={selected} fonts={draft.fonts ?? []}
                images={draft.images ?? []} onUploadFont={uploadFont} onRemoveFont={removeFont}
                onApply={(change, image) => rewrite(selected, change, image)} onRestore={() => restoreOriginal(selected)} />
                : selected.tune ? <CodeSettings key={`settings ${selected.id}`} block={selected} onApply={(next) => rewrite(selected, { code: next })}
                  onRestore={() => restoreOriginal(selected)} />
                  : <button type="button" className="button" title={t('A kódból színválasztókat, csúszkákat és szövegmezőket készít')}
                    onClick={() => update(selected.id, { tune: true })}>
                    <SlidersHorizontal size={14} /> {t('Vezérlők létrehozása a kódból')}</button>}
              <label className="field">{t('ManimGX-kód')}
                <textarea className="manim-code" value={code} spellCheck={false} maxLength={maxManimCode} wrap="off"
                  onChange={(event) => setCode(event.target.value)} onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) runCode(selected.id, code);
                  }} />
              </label>
              {!['title', 'textbox', 'bullets', 'lower'].includes(activePreset(selected)?.kind)
                && <ManimFontField key={selected.id} value={selected.font ?? ''} fonts={draft.fonts ?? []}
                  onChange={(font) => update(selected.id, { font })}
                  onUpload={(font) => uploadFont(font, selected.id)} onRemove={removeFont} />}
              <button type="button" className="button" aria-haspopup="dialog" onClick={() => setCodeEditor({ ...selected, code })}>
                <Code2 size={14} /> {t('Kódszerkesztő')}</button>
              <button type="button" className="button primary" disabled={code === selected.code} onClick={() => runCode(selected.id, code)}>
                <Play size={14} /> {t('Kód futtatása (Ctrl+Enter)')}</button>
              {selectedFilm?.error && <p className="manim-error" role="alert">{manimErrorText(selectedFilm.error)}</p>}
            </>}
          <div className="manim-row">
            {seconds('start', t('Kezdés (mp)'), 0)}
            {seconds('duration', t('Hossz (mp)'), 0.1)}
          </div>
          {selected.port && !selected.open && <button type="button" className="button" onClick={() => update(selected.id, { duration: null })}>
            {t('Tartson az animáció végéig')}</button>}
          {selectedFilm?.duration > 0 && <button type="button" className="button"
            onClick={() => update(selected.id, { duration: fullLength(selectedFilm.duration, selected.exit) })}>
            {t('Az animáció teljes hossza: {0} mp', short(fullLength(selectedFilm.duration, selected.exit)))}</button>}
          {/* The picture block leaves through its own settings above. */}
          {activePreset(selected)?.kind !== 'picture' && <ExitFields effect={selected.exit?.effect ?? 'none'}
            time={selected.exit?.time ?? 1} onChange={(exit) => setExit(selected, exit)} />}
          <h4 className="manim-subheading">{t('A blokk elhelyezése')}</h4>
          {slider('x', t('Vízszintes eltolás'), -100, 100, 1, 100, '%')}
          {slider('y', t('Függőleges eltolás'), -100, 100, 1, 100, '%')}
          {slider('scale', t('Méret'), 10, 300, 1, 100, '%')}
          {slider('opacity', t('Átlátszatlanság'), 0, 100, 1, 100, '%')}
          {angle('rotateX', t('Döntés X tengely körül'), 75)}
          {angle('rotateY', t('Döntés Y tengely körül'), 75)}
          {angle('rotateZ', t('Forgatás Z tengely körül'), 180)}
          {canView(selected) && <>
            {angle('viewTurn', t('3D nézet: körbeforgatás'), 180, true)}
            {angle('viewRise', t('3D nézet: nézőpont magassága'), 90, true)}
          </>}
          <button type="button" className="button" disabled={!['rotateX', 'rotateY', 'rotateZ', 'viewTurn', 'viewRise'].some((key) => selected[key])}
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
        {tab === 'ai' && <div className="manim-chat">
          <div className="manim-messages" role="log">
            {!chat.length && <p className="library-note">{t('Írd le, mit szeretnél látni. Az AI elkészíti a blokkokat, és elhelyezi őket az idővonalon. Például: „Mutasd be a másodfokú függvény zérushelyeit, felirattal.”')}</p>}
            {chat.map((entry, index) => <div key={index} className="manim-message" data-role={entry.role}>
              <p>{entry.text}</p>
              {entry.stats && <AiStats stats={entry.stats} />}
            </div>)}
            {ai.run && <AiProgress run={ai.run} />}
          </div>
          <form onSubmit={ask}>
            <AiSources cardId={cardId} imageActions={[{ label: 'Háttérrétegként az idővonalra',
              done: 'A kép háttérkártyaként bekerült, és rákapcsolódott erre a kártyára.', run: ({ src, name }) => onAddImageLayer({ src, name }) }]} />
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
          <button type="button" className="button" disabled={shown.tracks >= maxManimTracks}
            onClick={() => setDraft((current) => ({ ...current, tracks: shown.tracks + 1 }))}><Plus size={13} /> {t('Sáv')}</button>
        </div>
        <div className="manim-track-area" ref={trackArea}>
          <div className="manim-ruler" onPointerDown={(event) => { playback.setPlaying(false); playback.seek(timeAt(event.clientX)); }}>
            {marks.map((mark) => <span key={mark} style={{ left: place100(mark) }}>{formatNumber(mark, { maximumFractionDigits: 1 })}</span>)}
          </div>
          <div className="manim-lanes" ref={lanes} onPointerDown={holdLanes} onPointerMove={moveOnTimeline} onPointerUp={release}
            onPointerCancel={release} onDragOver={(event) => {
              if (event.dataTransfer.types.includes(dragType)) event.preventDefault();
            }} onDrop={dropOnTimeline} onContextMenu={(event) => openMenu(event)}>
            {Array.from({ length: shown.tracks }, (_, track) => <div className="manim-lane" key={track}>
              {shown.blocks.filter((block) => block.track === track).map((block) => <div className="manim-clip" key={block.id}
                role="button" tabIndex={0} aria-label={block.name} aria-pressed={selection.includes(block.id)}
                data-input={Boolean(block.port)} data-hidden={Boolean(block.hidden)} data-error={Boolean(film(block)?.error)}
                style={{ left: place100(block.start), width: `${block.duration / visible.length * 100}%`,
                  // The name stays in sight when the clip starts left of the view.
                  ...(block.start < visible.from && { paddingLeft: `calc(${(visible.from - block.start) / visible.length * 100}% + 7px)` }) }}
                onPointerDown={(event) => holdClip(event, block, 'move')} onKeyDown={(event) => clipKey(event, block)}
                onContextMenu={(event) => openMenu(event, block)}>
                <span>{block.name}</span>
                <i aria-hidden="true" onPointerDown={(event) => holdClip(event, block, 'trim')} />
              </div>)}
            </div>)}
            {box && <div className="manim-box" aria-hidden="true" style={{ left: place100(box.left),
              width: `${(box.right - box.left) / visible.length * 100}%`, top: box.upper, height: box.lower - box.upper }} />}
          </div>
          <div className="manim-playhead" style={{ left: place100(playback.time) }} aria-hidden="true" />
        </div>
        <ManimTimelineScroll from={visible.from} length={visible.length} total={total}
          onChange={(from, length) => setView({ from, length })} onFit={() => setView(null)} />
      </div>}
    </div>
    {editor && <footer className="gradient-footer">
      <div className="manim-save-actions">
        <button type="button" className="button" aria-haspopup="dialog" disabled={!draft.blocks.some((block) => !block.port)}
          onClick={() => setSaving({ title: 'Idővonal mentése', save: saveTimeline })}>
          <Save size={15} /> {t('Idővonal mentése')}</button>
        <button type="button" className="button" aria-haspopup="dialog" disabled={!selected || Boolean(selected.port)}
          onClick={() => setSaving({ title: 'Kijelölt blokk mentése', initial: selected.name.trim(),
            save: (name) => saveManimBlock(name, { ...selected, code }, draft) })}>
          <Save size={15} /> {t('Kijelölt blokk mentése')}</button>
      </div>
      <button type="button" className="button" onClick={close}>{t('Mégse')}</button>
      <button type="button" className="button primary" onClick={() => { apply(); dialog.current.close(); }}>{t('Alkalmazás')}</button>
    </footer>}
    {menu && <ClipMenu at={menu} items={menuItems()} onClose={() => setMenu(null)} />}
    {libraryOpen && <ManimLibraryDialog onTimeline={loadTimeline} onBlock={(block) => add(block)} onClose={() => setLibraryOpen(false)} />}
    {storeOpen && <ManimStoreDialog onClose={() => setStoreOpen(false)} />}
    {saving && <ManimSaveDialog {...saving} onSaved={(destination) => { saved(destination); saving.then?.(); }}
      onClose={() => setSaving(null)} />}
    {clearing && <ManimClearDialog onClose={() => setClearing(null)} onDiscard={() => clearTimeline(clearing.wiring)}
      onSave={() => setSaving({ title: 'Idővonal mentése', save: saveTimeline, then: () => clearTimeline(clearing.wiring) })} />}
    {codeEditor && <ManimCodeEditor cardId={cardId} block={codeEditor} assets={draft} width={width} height={height} canSplit
      onApply={(next) => { setCode(next); runCode(codeEditor.id, next); }}
      onSplit={(parts) => split(codeEditor.id, parts)} onClose={() => setCodeEditor(null)} />}
  </dialog>, document.body);
}
