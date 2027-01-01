import { defaultBackground, hexColor, range, readBackground, usableBackground } from './background';
import { defaultLayerEffect, layerEffectInput, readLayerEffect } from './layer-effect-settings';
import { defaultManim, manimDuration, manimScene, readManim } from './manim-settings';
import { defaultThree, readThree, threeDuration, threeScene } from './three-settings';
import { defaultSfx, readSfx, sfxSettings } from './sfx-settings';
import { audioVisualInput, defaultAudioVisual, readAudioVisual } from './audio-visual-settings';
import { readAudioSettings } from './audio';
import { readAudioEdits } from './audio-timeline';
import { defaultSceneSeconds, framesFor, maxSceneSeconds, readTimelineEdits } from './timeline';
import { maxTransitionSeconds, readTransitionTuning, transitionEffects } from './transitions';
import { maxCaptionLength, readCaptionAlignments, readCaptionLineSpacing, readPlacement, readTextRuns } from './caption-format';
import { readCaptionFont } from './caption-fonts';
import { captionDuration, captionEffects, maxPhaseSeconds, readCaptionLinePresentation, readCaptionPhase, readMotionTuning } from './caption-motion';
import { readCaptionExtensions } from './caption-extension';
import { readCardGroups } from './card-groups';
import { languages, message, t, translationFor } from './i18n.js';
import { defaultAiImage, readAiImageSettings, selectedAiImage } from './ai-image-settings';
import { defaultLayerEditor, layerPort, makeLayerComposition, readLayerEditor } from './layer-composition';
import { defaultMediaMotion, makeMediaMotionComposition, readMediaMotion } from './media-motion';
import { defaultText3D, readText3D, text3DMaterialPort, text3DTextureInputs } from './text3d-settings';
import { defaultRibbonText, readRibbonText } from './ribbon-text-settings';
import { defaultHtml, htmlPorts, readHtml } from './html-settings';
import { defaultTexture, readTextureGenerator, textureImagePort } from './texture-settings';
import starter from '../backups/starter.json';

export const resolutions = {
  '1280x720': { label: 'HD', width: 1280, height: 720 },
  '1920x1080': { label: 'Full HD', width: 1920, height: 1080 },
  '3840x2160': { label: '4K UHD', width: 3840, height: 2160 },
  '1080x1920': { label: 'Álló', width: 1080, height: 1920 },
  '1080x1080': { label: 'Négyzetes', width: 1080, height: 1080 },
};
export const formats = {
  mp4: { container: 'MP4', codec: 'H.264', mime: 'video/mp4' },
  webm: { container: 'WebM', codec: 'VP9', mime: 'video/webm' },
};
export const qualities = [
  { crf: 26, label: 'Gyors előnézet' },
  { crf: 20, label: 'Kiegyensúlyozott' },
  { crf: 15, label: 'Stúdió minőség' },
];
export const cardWidths = { text: 296, text3d: 320, ribbonText: 320, background: 294, aiImage: 294, texture: 310, layerEditor: 404, layerEffect: 316, audioVisual: 300, manim: 316, threejs: 316, sfx: 316, mediaMotion: 404, html: 338, transition: 280, audio: 280, render: 404, video: 572 };
export const minCardWidths = { text: 246, text3d: 246, ribbonText: 246, background: 246, aiImage: 246, texture: 246, layerEditor: 280, layerEffect: 246, audioVisual: 246, manim: 246, threejs: 246, sfx: 246, mediaMotion: 300, html: 260, transition: 246, audio: 246, render: 246, video: 264 };
export const maxCardWidth = 920;
export const cardMaxWidth = (type) => type === 'video' ? Infinity : maxCardWidth;

export const label = { text: 'Szöveg', text3d: '3D szövegek', ribbonText: '3D szalagszöveg', background: 'Háttér', aiImage: 'AI-Képgenerálás', texture: 'Textúragenerátor', layerEditor: 'Videószerkesztő', layerEffect: 'Rétegeffekt', audioVisual: 'Hangvizualizáló', manim: 'AI ManimGX', threejs: 'AI Three.js', sfx: 'Hangeffektek', mediaMotion: 'Képek és videók mozgatása', transition: 'Átmenet', audio: 'Hang', render: 'FFmpeg render', video: 'Videólejátszó', html: 'HTML mentés' };
export const isCompositionCard = (type) => type === 'layerEditor' || type === 'mediaMotion' || type === 'layerEffect' || type === 'audioVisual' || type === 'manim' || type === 'threejs';
export const isText3DCard = (type) => type === 'text3d' || type === 'ribbonText';
/** The cards whose output is sound. */
export const isSoundSource = (type) => type === 'audio' || type === 'sfx';
export const edgeType = 'signal';
export const storageKey = 'present-fflow-v1';
export const backgroundPort = 'background';
export const backgroundImagePort = 'image';
const firstSceneCount = 4;
const legacySceneCount = 10;
function numberedPort(prefix, label, index) {
  const number = String(index + 1).padStart(2, '0');
  return { id: `${prefix}-${number}`, label: t(label) + ' ' + number, labelMessage: message('{0} {1}', message(label), number) };
}
export const scenePort = (index) => numberedPort('scene', 'Jelenet', index);
export const transitionPort = (index) => numberedPort('transition', 'Átmenet', index);
export const audioPort = (index) => numberedPort('audio', 'Hangbemenet', index);

export function portIndex(handle, prefix) {
  if (typeof handle !== 'string' || !handle.startsWith(`${prefix}-`)) return -1;
  const number = Number(handle.slice(prefix.length + 1));
  return Number.isSafeInteger(number) && number > 0 && handle === `${prefix}-${String(number).padStart(2, '0')}` ? number - 1 : -1;
}

const includesPort = (handle, prefix, count) => {
  const index = portIndex(handle, prefix);
  return index >= 0 && index < count;
};

export const defaults = {
  text: { text: 'A történet\nitt kezdődik.', font: 'Inter', color: '#f2f3fa', effect: 'slide', seconds: 1.2 },
  text3d: defaultText3D,
  ribbonText: defaultRibbonText,
  render: { resolution: '1920x1080', fps: 30, sceneDurations: Array(firstSceneCount).fill(null), audioSlots: [null], format: 'mp4', crf: 20 },
  video: { loop: false },
  background: defaultBackground,
  aiImage: defaultAiImage,
  texture: defaultTexture,
  layerEditor: defaultLayerEditor,
  layerEffect: defaultLayerEffect,
  audioVisual: defaultAudioVisual,
  manim: defaultManim,
  threejs: defaultThree,
  sfx: defaultSfx,
  mediaMotion: defaultMediaMotion,
  html: defaultHtml,
  audio: { file: null, duration: 0 },
  transition: { effect: 'dissolve', seconds: 0.8, tuning: {} },
};

const defaultCaptionTexts = new Set(Object.keys(languages).map((code) => translationFor(defaults.text.text, code)));

export function localizeDefaultCaption(node) {
  if (node.type !== 'text' || !defaultCaptionTexts.has(node.data.text)) return node;
  const text = t(defaults.text.text);
  if (text === node.data.text) return node;
  const data = { ...node.data, text };
  if (data.runs?.length) {
    let before = 0;
    let after = 0;
    const targetLines = text.split('\n');
    const runs = node.data.text.split('\n').flatMap((line, index) => {
      const start = before;
      const targetStart = after;
      const scale = targetLines[index].length / line.length;
      before += line.length + 1;
      after += targetLines[index].length + 1;
      return data.runs.flatMap((run) => {
        const from = Math.max(0, run.start - start);
        const to = Math.min(line.length, run.end - start);
        return from < to ? [{ ...run, start: targetStart + Math.round(from * scale), end: targetStart + Math.round(to * scale) }] : [];
      });
    });
    data.runs = readTextRuns(runs, text.length);
  }
  return { ...node, data };
}

export function readTextSettings(data = {}) {
  const text = typeof data.text === 'string' ? data.text.slice(0, maxCaptionLength) : t(defaults.text.text);
  const runs = readTextRuns(data.runs, text.length, false);
  const alignments = readCaptionAlignments(data.alignments, text.split('\n').length);
  const lineSpacing = readCaptionLineSpacing(data.lineSpacing, text.split('\n').length);
  const placement = readPlacement(data.placement);
  const extensions = readCaptionExtensions(data.extensions);
  const middle = readCaptionPhase('middle', data.middle, extensions);
  const exit = readCaptionPhase('exit', data.exit, extensions);
  const motionTuning = readMotionTuning(data.motionTuning, extensions);
  const linePresentation = readCaptionLinePresentation(data.linePresentation, extensions);
  const entrance = data.effect === 'type' ? 'typewriter' : data.effect;
  return {
    text,
    font: readCaptionFont(data.font) ?? defaults.text.font,
    color: hexColor(data.color, defaults.text.color),
    effect: Object.hasOwn(captionEffects('entrance', extensions), entrance) ? entrance : defaults.text.effect,
    seconds: range(data.seconds, 0.1, maxPhaseSeconds, defaults.text.seconds),
    ...(middle && { middle }),
    ...(exit && { exit }),
    ...(motionTuning && { motionTuning }),
    ...(linePresentation && { linePresentation }),
    ...(extensions && { extensions }),
    ...(runs.length && { runs }),
    ...(Object.keys(alignments).length && { alignments }),
    ...(Object.keys(lineSpacing).length && { lineSpacing }),
    ...(placement && { placement }),
  };
}

export const makeNode = (type, position, id = crypto.randomUUID()) => ({
  id, type, position, data: { ...defaults[type], ...((type === 'text' || isText3DCard(type)) && { text: t(defaults[type].text) }) },
  dragHandle: '.node-header',
  width: cardWidths[type],
});

// A pinned card keeps its place: nothing may drag it, and dragging on it must not pan the canvas either.
export function pinCard(node, pinned) {
  const { pinned: _pinned, draggable: _draggable, className: _className, ...card } = node;
  return pinned ? { ...card, pinned: true, draggable: false, className: 'is-pinned nopan' } : card;
}

// Copies the containers only, so media files and other objects are shared rather than rebuilt.
function copyData(value) {
  if (Array.isArray(value)) return value.map(copyData);
  if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyData(item)]));
}

export const duplicateCard = (node, position) => ({ ...makeNode(node.type, position), data: copyData(node.data), width: node.width });

export function makeExample() {
  const project = readProject(starter);
  project.name = t(project.name);
  project.nodes = project.nodes.map(localizeDefaultCaption);
  return project;
}

export function isLegacyExample(project) {
  if (project?.name !== 'Nyitó animáció' || project.nodes.length !== 3 || project.edges.length !== 2 || project.groups?.length) return false;
  const cardAt = (type, x, y) => project.nodes.find((node) => node.id === `${type}-1` && node.type === type
    && node.position.x === x && node.position.y === y);
  const text = cardAt('text', 0, 0);
  if (!text || text.data.runs?.length || text.data.placement || text.data.middle || text.data.exit || text.data.alignments || text.data.lineSpacing || text.data.motionTuning || text.data.linePresentation
    || !cardAt('render', 306, 51) || !cardAt('video', 612, 24)) return false;
  return Object.entries(defaults.text).every(([key, value]) => text.data[key] === value)
    && project.edges.some(({ source, target, targetHandle }) => source === 'text-1' && target === 'render-1' && targetHandle === scenePort(0).id)
    && project.edges.some(({ source, target, targetHandle }) => source === 'render-1' && target === 'video-1' && targetHandle == null);
}

function loopsThrough(source, target, edges) {
  const pending = new Set([target]);
  for (const id of pending) {
    if (id === source) return true;
    for (const edge of edges) if (edge.source === id) pending.add(edge.target);
  }
  return false;
}

export function canConnect({ source, target, targetHandle = null }, nodes, edges, { requireAudio = true } = {}) {
  const from = nodes.find((node) => node.id === source);
  const to = nodes.find((node) => node.id === target);
  if (!from || !to || edges.some((edge) => edge.target === target && (edge.targetHandle ?? null) === targetHandle)) return false;
  if (targetHandle === textureImagePort) return from.type === 'aiImage' && to.type === 'texture';
  if (from.type === 'texture') return to.type === 'text3d' &&
    text3DTextureInputs(to.data).some((_, index) => text3DMaterialPort(index) === targetHandle);
  const kind = isText3DCard(from.type) ? 'text3d' : from.type === 'sfx' ? 'audio' : from.type;
  if (to.type === 'audioVisual') return targetHandle === audioVisualInput && kind === 'audio';
  // A vizualizáló kimenete csak bekötött hang mellett csatlakoztatható.
  if (from.type === 'audioVisual' && requireAudio && !upstream(from.id, nodes, edges, audioVisualInput)) return false;
  if (to.type === 'layerEffect') return targetHandle === layerEffectInput &&
    ['background', 'aiImage', 'text', 'text3d', 'layerEditor', 'mediaMotion', 'manim', 'threejs'].includes(kind) && !loopsThrough(source, target, edges);
  if (to.type === 'html') return htmlPorts.some(port => port.id === targetHandle && port.types.includes(kind));
  // The AI Three.js card has inputs for sound as well, and the sound effects card has only those.
  if (to.type === 'threejs' && kind === 'audio') return includesPort(targetHandle, 'audio', to.data.soundPorts ?? 1);
  if (to.type === 'sfx') return kind === 'audio' && includesPort(targetHandle, 'audio', to.data.soundPorts ?? 1) && !loopsThrough(source, target, edges);
  if (to.type === 'manim' || to.type === 'threejs') {
    return (from.type === 'background' || from.type === 'aiImage') && includesPort(targetHandle, 'layer', to.data.ports);
  }
  if (to.type === 'layerEditor') {
    if (kind === 'layerEffect') return includesPort(targetHandle, 'layer', to.data.ports) && !loopsThrough(source, target, edges);
    return ['background', 'aiImage', 'text', 'text3d', 'audio', 'transition', 'mediaMotion', 'audioVisual', 'manim', 'threejs'].includes(kind) && includesPort(targetHandle, 'layer', to.data.ports);
  }
  if (to.type === 'mediaMotion') {
    return ['background', 'aiImage', 'text', 'text3d'].includes(kind) && includesPort(targetHandle, 'layer', to.data.ports);
  }
  if (targetHandle === backgroundPort) return (from.type === 'background' || from.type === 'aiImage') && (to.type === 'render' || to.type === 'text' || isText3DCard(to.type));
  if (targetHandle === backgroundImagePort) {
    if (to.type !== 'background' || to.data.mode !== 'image') return false;
    if (from.type === 'aiImage') return true;
    if (from.type !== 'background') return false;
    for (let node = from; node?.type === 'background'; node = upstream(node.id, nodes, edges, backgroundImagePort)) {
      if (node.id === target) return false;
    }
    return true;
  }
  if (targetHandle === null) return (from.type === 'render' || isCompositionCard(from.type)) && to.type === 'video';
  if (to.type !== 'render') return false;
  if (['text', 'text3d'].includes(kind) || isCompositionCard(kind)) return includesPort(targetHandle, 'scene', to.data.sceneDurations.length);
  if (from.type === 'transition') return includesPort(targetHandle, 'transition', to.data.sceneDurations.length - 1);
  return kind === 'audio' && includesPort(targetHandle, 'audio', to.data.audioSlots.length);
}

export const upstream = (target, nodes, edges, handle = null) => nodes.find((node) => node.id === edges.find((edge) => edge.target === target && (edge.targetHandle ?? null) === handle)?.source);

const generatedBackground = { ...defaultBackground, mode: 'image' };
const generatedBackgrounds = new WeakMap();
const stackedBackgrounds = new WeakMap();

function generatedImageBackground(background, image) {
  const key = background === generatedBackground && image ? image : background;
  const cached = generatedBackgrounds.get(key);
  if (cached?.image === image) return cached;
  const effective = { ...background, image, imageSource: 'ai' };
  generatedBackgrounds.set(key, effective);
  return effective;
}

export function withBackgroundUnderlay(background, underlay) {
  if (!underlay) return background;
  let variants = stackedBackgrounds.get(background);
  if (!variants) {
    variants = new WeakMap();
    stackedBackgrounds.set(background, variants);
  }
  if (!variants.has(underlay)) variants.set(underlay, { ...background, underlay });
  return variants.get(underlay);
}

export function backgroundFromSource(source, nodes, edges) {
  if (source?.type === 'aiImage') {
    return generatedImageBackground(generatedBackground, selectedAiImage(source.data) ?? null);
  }
  if (source?.type !== 'background') return undefined;
  const { data } = source;
  if (data.mode !== 'image') return data;
  const input = upstream(source.id, nodes, edges, backgroundImagePort);
  if (input?.type === 'background') return withBackgroundUnderlay(data, backgroundFromSource(input, nodes, edges));
  return input?.type === 'aiImage' && !data.image ? generatedImageBackground(data, selectedAiImage(input.data) ?? null) : data;
}

export const linkedBackground = (target, nodes, edges) => backgroundFromSource(upstream(target, nodes, edges, backgroundPort), nodes, edges);

export function linkedTextures(target, data, nodes, edges) {
  return text3DTextureInputs(data).map((_, index) => {
    const source = upstream(target, nodes, edges, text3DMaterialPort(index));
    return source?.type === 'texture' ? source.data.material : null;
  });
}

const linkedTextSettings = new WeakMap();
const linkedVisualSettings = new WeakMap();
const silentAudio = {};
const manimSources = new WeakMap();
// What a wired sound card gives: the file and length of an Audio card, or the mix of a sound effects card.
const soundData = (source, nodes, edges) => source.type === 'sfx' ? sourceSettings(source, nodes, edges) : source.data;

/** The cards wired into an AI ManimGX or AI Three.js card: backgrounds, and for Three.js sounds too.
 * A sound effects card takes sounds only. */
export function manimInputs(node, nodes, edges) {
  const pictures = node.type === 'sfx' ? [] : Array.from({ length: node.data.ports ?? 1 }, (_, index) => {
    const port = layerPort(index);
    const source = upstream(node.id, nodes, edges, port);
    return source && { port, sourceId: source.id, name: `${t(label[source.type])} ${index + 1}`,
      background: backgroundFromSource(source, nodes, edges) };
  }).filter(Boolean);
  if (node.type !== 'threejs' && node.type !== 'sfx') return pictures;
  const sounds = Array.from({ length: node.data.soundPorts ?? 1 }, (_, index) => {
    const port = audioPort(index).id;
    const source = upstream(node.id, nodes, edges, port);
    const data = source && soundData(source, nodes, edges);
    // A card without a sound yet has nothing to play.
    return data?.file && { port, sourceId: source.id, name: `${t(label[source.type])} ${index + 1}`,
      file: data.file, duration: data.duration };
  }).filter(Boolean);
  return sounds.length ? [...pictures, ...sounds] : pictures;
}

export function sourceSettings(node, nodes, edges) {
  if (node.type === 'audioVisual') {
    const source = upstream(node.id, nodes, edges, audioVisualInput);
    const audio = (source && soundData(source, nodes, edges)) ?? silentAudio;
    if (!linkedVisualSettings.has(node.data)) linkedVisualSettings.set(node.data, new WeakMap());
    const variants = linkedVisualSettings.get(node.data);
    if (!variants.has(audio)) {
      variants.set(audio, { ...node.data, file: audio.file ?? null, duration: audio.duration ?? 0 });
    }
    return variants.get(audio);
  }
  if (node.type === 'manim' || node.type === 'threejs' || node.type === 'sfx') {
    const inputs = manimInputs(node, nodes, edges);
    const prior = manimSources.get(node.data);
    if (prior?.inputs.length === inputs.length && inputs.every((input, index) => {
      const old = prior.inputs[index];
      return old.port === input.port && old.sourceId === input.sourceId && old.name === input.name && old.background === input.background
        && old.file === input.file && old.duration === input.duration;
    })) return prior.settings;
    const scene = node.type === 'sfx' ? null : (node.type === 'manim' ? manimScene : threeScene)(node.data, inputs);
    const settings = scene ? { ...scene, duration: (node.type === 'manim' ? manimDuration : threeDuration)(scene) }
      : sfxSettings(node.data, inputs);
    manimSources.set(node.data, { inputs, settings });
    return settings;
  }
  if (node.type !== 'text3d') return node.data;
  const inputs = text3DTextureInputs(node.data);
  const linked = linkedTextures(node.id, node.data, nodes, edges).map((material, index) =>
    inputs[index].textureTarget === 'none' ? null : material);
  if (!linked.some(Boolean)) return node.data;
  const prior = linkedTextSettings.get(node.data);
  if (prior?.linkedTextures.every((material, index) => material === linked[index])) return prior;
  const settings = { ...node.data, linkedTextures: linked };
  linkedTextSettings.set(node.data, settings);
  return settings;
}

export function layerConnections(id, nodes, edges) {
  const editor = nodes.find((node) => node.id === id && (node.type === 'layerEditor' || node.type === 'mediaMotion'));
  if (!editor) return [];
  return Array.from({ length: editor.data.ports }, (_, index) => {
    const port = layerPort(index);
    const source = upstream(id, nodes, edges, port);
    if (!source) return null;
    const kind = source.type === 'aiImage' ? 'background' : source.type === 'sfx' ? 'audio' : source.type;
    const backdrop = kind === 'text' || isText3DCard(kind) ? upstream(source.id, nodes, edges, backgroundPort) : source;
    // A vizualizáló a videószerkesztőben saját, hanggal együtt vágható klip, nem beágyazott kompozíció.
    const composition = isCompositionCard(source.type) && !['audioVisual', 'manim', 'threejs'].includes(source.type) ? editorComposition(source, nodes, edges) : undefined;
    const adjustment = editor.type === 'layerEditor' && kind === 'layerEffect' && !composition.effectSourceId;
    return { port, id: source.id, kind,
      data: sourceSettings(source, nodes, edges), background: backgroundFromSource(backdrop, nodes, edges), backgroundId: backdrop?.id,
      ...(adjustment ? { adjustment: composition.layerEffect } : { composition }) };
  });
}

const effectSample = makeLayerComposition({}, [{ port: layerEffectInput, id: 'effect-sample', kind: 'effectSample' }]);
const effectCompositions = new WeakMap();
const effectSourceKeys = new WeakMap();

export function effectSourceComposition(id, nodes, edges) {
  const source = upstream(id, nodes, edges, layerEffectInput);
  if (!source) return effectSample;
  if (isCompositionCard(source.type)) {
    const composition = editorComposition(source, nodes, edges);
    return composition.duration ? composition : effectSample;
  }
  const data = sourceSettings(source, nodes, edges);
  if (!effectSourceKeys.has(data)) effectSourceKeys.set(data, {});
  const kind = source.type === 'aiImage' ? 'background' : source.type;
  const backdrop = kind === 'background' ? source : upstream(source.id, nodes, edges, backgroundPort);
  const background = backgroundFromSource(backdrop, nodes, edges);
  if (kind === 'background' && !usableBackground(background)) return effectSample;
  const composition = makeLayerComposition(effectSourceKeys.get(data), [{ port: layerEffectInput, id: source.id,
    kind, data, background, backgroundId: backdrop?.id }]);
  return composition.duration ? composition : effectSample;
}

export function editorComposition(node, nodes, edges) {
  if (node.type === 'audioVisual' || node.type === 'manim' || node.type === 'threejs') {
    const data = sourceSettings(node, nodes, edges);
    return makeLayerComposition(data, [{ port: layerPort(0), id: node.id, kind: node.type, data }]);
  }
  if (node.type === 'layerEffect') {
    const base = effectSourceComposition(node.id, nodes, edges);
    const sourceId = upstream(node.id, nodes, edges, layerEffectInput)?.id;
    const prior = effectCompositions.get(node.data);
    if (prior?.base === base && prior.sourceId === sourceId) return prior.composition;
    const composition = { ...base, layerEffect: node.data, effectSourceId: sourceId };
    effectCompositions.set(node.data, { base, sourceId, composition });
    return composition;
  }
  const sources = layerConnections(node.id, nodes, edges).filter(Boolean);
  return node.type === 'mediaMotion' ? makeMediaMotionComposition(node.data, sources) : makeLayerComposition(node.data, sources);
}

export function spatialTextComposition({ id, type, data }) {
  return makeLayerComposition(data, [{ port: layerPort(0), id, kind: type, data }]);
}
export const text3DComposition = (source) => spatialTextComposition({ ...source, type: 'text3d' });

export function renderSources(target, nodes, edges) {
  const renderer = nodes.find(({ id, type }) => id === target && type === 'render');
  if (!renderer) return { inputs: [], background: undefined, audio: [] };
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const incoming = new Map(edges.filter((edge) => edge.target === target).map((edge) => [edge.targetHandle, edge]));
  const sourceAt = (handle) => byId.get(incoming.get(handle)?.source);
  const backgroundSource = sourceAt(backgroundPort);
  return {
    background: backgroundFromSource(backgroundSource, nodes, edges),
    backgroundId: backgroundSource?.id,
    inputs: renderer.data.sceneDurations.map((_, index) => {
      const source = sourceAt(scenePort(index).id);
      const transition = transitionPort(index).id;
      const local = source && upstream(source.id, nodes, edges, backgroundPort);
      const transitionSource = sourceAt(transition);
      const cardNames = source && [label[source.type], label[(local ?? backgroundSource)?.type]].filter(Boolean).join(' + ');
      return { text: source?.type === 'text' ? source.data : undefined,
        composition: isCompositionCard(source?.type) ? editorComposition(source, nodes, edges)
          : isText3DCard(source?.type) ? spatialTextComposition({ ...source, data: sourceSettings(source, nodes, edges) }) : undefined,
        sourceId: source?.id, background: backgroundFromSource(local, nodes, edges), backgroundId: local?.id, cardNames,
        transition: transitionSource?.data, transitionId: transitionSource?.id, legacyGap: incoming.get(transition)?.legacyGap === true };
    }),
    audio: renderer.data.audioSlots.flatMap((_, index) => {
      const source = sourceAt(audioPort(index).id);
      return isSoundSource(source?.type) ? [{ port: index, sourceId: source.id, data: soundData(source, nodes, edges) }] : [];
    }),
  };
}

export function renderSignature(settings, { inputs, background, backgroundId, audio }) {
  return [settings, background, backgroundId,
    ...inputs.flatMap(({ text, composition, sourceId, background, backgroundId, cardNames, transition, transitionId, legacyGap }) =>
      [text, composition, sourceId, background, backgroundId, cardNames, transition, transitionId, legacyGap]),
    ...audio.flatMap(({ port, sourceId, data }) => [port, sourceId, data])];
}

export const sameRenderSignature = (left, right) =>
  Boolean(left && right && left.length === right.length && left.every((part, index) => part === right[index]));

export function renderSignalEdges(renderer, scenes, edges, audio = []) {
  const incoming = new Map();
  for (const edge of edges) {
    if (!incoming.has(edge.target)) incoming.set(edge.target, new Map());
    incoming.get(edge.target).set(edge.targetHandle ?? null, edge);
  }

  const signals = new Set();
  function include(target, handle) {
    const edge = incoming.get(target)?.get(handle);
    if (edge) signals.add(edge.id);
    return edge?.source;
  }

  for (const scene of scenes) {
    const source = scene.text || scene.composition ? include(renderer, scenePort(scene.port).id) : null;
    if (scene.composition) {
      for (const signal of editorSignalEdges(source, scene.composition, edges)) signals.add(signal);
    }
    if (scene.transition) include(renderer, transitionPort(scene.port).id);
    const background = include(source, backgroundPort) ?? include(renderer, backgroundPort);
    backgroundSignalEdges(background, scene.background, include);
  }
  for (const clip of audio) {
    if (Number.isInteger(clip.port) && clip.end > clip.start) include(renderer, audioPort(clip.port).id);
  }
  return signals;
}

function backgroundSignalEdges(id, background, include) {
  while (id && (background?.underlay || background?.imageSource === 'ai')) {
    id = include(id, backgroundImagePort);
    background = background.underlay;
  }
}

export function editorSignalEdges(editorId, composition, edges) {
  const signals = new Set();
  function include(target, port) {
    const edge = edges.find((edge) => edge.target === target && edge.targetHandle === port);
    if (edge) signals.add(edge.id);
    return edge?.source;
  }
  function collect(id, current) {
    if (current.effectSourceId) id = include(id, layerEffectInput) ?? current.effectSourceId;
    for (const clip of current.layers) {
      if (clip.disabled) continue;
      if (clip.port) include(id, clip.port);
      if (clip.composition) collect(clip.sourceId, clip.composition);
      if (clip.kind === 'audioVisual') include(clip.sourceId, audioVisualInput);
      // The sound clips of an AI Three.js card, and of a sound effects card, may come through cables.
      if (clip.kind === 'threejs' || clip.kind === 'audio') for (const sound of clip.data?.sounds ?? []) {
        if (sound.port && !sound.hidden) include(clip.sourceId, sound.port);
      }
      if (clip.kind === 'manim' || clip.kind === 'threejs') for (const block of clip.data.blocks) {
        if (block.port) backgroundSignalEdges(include(clip.sourceId, block.port), block.background, include);
      }
      if (clip.kind === 'text3d') clip.data?.linkedTextures?.forEach((material, index) => {
        if (material) include(clip.sourceId, text3DMaterialPort(index));
      });
      if ((clip.kind === 'text' || isText3DCard(clip.kind)) && clip.background) include(clip.sourceId, backgroundPort);
      backgroundSignalEdges(clip.backgroundId, clip.background, include);
    }
  }
  collect(editorId, composition);
  return [...signals];
}

export function outgoingRender(source, nodes, edges) {
  const pending = [source];
  const visited = new Set(pending);
  for (const id of pending) {
    for (const edge of edges) {
      if (edge.source !== id || visited.has(edge.target)) continue;
      const node = nodes.find((node) => node.id === edge.target);
      if (node?.type === 'render') return node;
      visited.add(edge.target);
      pending.push(edge.target);
    }
  }
}

export function serialize(name, nodes, edges, viewport, wireStyle, groups = []) {
  return { version: 1, name, viewport, ...(wireStyle === 'orthogonal' && { wireStyle }), ...(groups.length > 0 && { groups }),
    nodes: nodes.map(({ id, type, position, data, width, pinned }) => ({
    id, type, position, data, width, ...(pinned && { pinned }),
  })),
    edges: edges.map(({ id, source, target, targetHandle, legacyGap }) =>
      ({ id, source, target, ...(targetHandle && { targetHandle }), ...(legacyGap && { legacyGap }) })) };
}

export function readProject(value) {
  if (value?.version !== 1 || !Array.isArray(value.nodes) || !Array.isArray(value.edges)) {
    throw new Error('A fájl nem érvényes VideoNodes Studio-projekt.');
  }
  const ids = new Set();
  const removedIds = new Set();
  const legacyLengths = new Map();
  const legacyRenderers = new Set();
  const nodes = [];
  for (const item of value.nodes) {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) || removedIds.has(item.id)
      || (item.type !== 'diffusion' && !Object.hasOwn(defaults, item.type))) {
      throw new Error('A projekt hibás vagy ismétlődő kártyát tartalmaz.');
    }
    // Older projects can still load after the embedded editor was retired.
    if (item.type === 'diffusion') {
      removedIds.add(item.id);
      continue;
    }
    ids.add(item.id);
    const node = makeNode(item.type, {
      x: range(item.position?.x, -50000, 50000, 0), y: range(item.position?.y, -50000, 50000, 0),
    }, item.id);
    node.width = range(item.width, minCardWidths[item.type], cardMaxWidth(item.type), cardWidths[item.type]);
    const data = item.data ?? {};
    if (item.type === 'html') node.data = readHtml(data);
    if (item.type === 'text') node.data = readTextSettings(data);
    if (item.type === 'render') {
      const modern = Array.isArray(data.audioSlots);
      const storedDurations = Array.isArray(data.sceneDurations) ? data.sceneDurations : [];
      const count = modern ? storedDurations.length : storedDurations.slice(0, legacySceneCount).findLastIndex((seconds) => seconds != null) + 1;
      Object.assign(node.data, {
        resolution: Object.hasOwn(resolutions, data.resolution) ? data.resolution : defaults.render.resolution,
        fps: [24, 25, 30, 60].includes(data.fps) ? data.fps : defaults.render.fps,
        sceneDurations: Array.from({ length: Math.max(firstSceneCount, count) }, (_, index) =>
          range(storedDurations[index], 0.1, maxSceneSeconds, null)),
        audioSlots: Array(Math.max(1, modern ? data.audioSlots.length : 0)).fill(null),
        format: Object.hasOwn(formats, data.format) ? data.format : defaults.render.format,
        crf: qualities.some(({ crf }) => crf === data.crf) ? data.crf : defaults.render.crf,
        ...(data.encoder === 'ffmpeg' && { encoder: 'ffmpeg' }),
      });
      if (!modern) legacyRenderers.add(node.id);
      if (!Array.isArray(data.sceneDurations)) legacyLengths.set(node.id, range(data.duration, 0.1, maxSceneSeconds, defaultSceneSeconds));
      const timelineEdits = readTimelineEdits(data.timelineEdits, node.data.sceneDurations.length);
      if (timelineEdits) node.data.timelineEdits = timelineEdits;
      const audioEdits = readAudioEdits(data.audioEdits, node.data.audioSlots.length);
      if (audioEdits) node.data.audioEdits = audioEdits;
    }
    if (item.type === 'video') node.data.loop = data.loop === true;
    if (item.type === 'background') node.data = readBackground(data);
    if (item.type === 'aiImage') node.data = readAiImageSettings(data);
    if (item.type === 'texture') node.data = readTextureGenerator(data);
    if (item.type === 'layerEditor') node.data = readLayerEditor(data);
    if (item.type === 'layerEffect') node.data = readLayerEffect(data);
    if (item.type === 'audioVisual') node.data = readAudioVisual(data);
    if (item.type === 'mediaMotion') node.data = readMediaMotion(data);
    if (item.type === 'manim') node.data = readManim(data);
    if (item.type === 'threejs') node.data = readThree(data);
    if (item.type === 'sfx') node.data = readSfx(data);
    if (item.type === 'text3d') node.data = readText3D(data);
    if (item.type === 'ribbonText') node.data = readRibbonText(data);
    if (item.type === 'audio') node.data = readAudioSettings(data);
    if (item.type === 'transition') Object.assign(node.data, {
      effect: Object.hasOwn(transitionEffects, data.effect) ? data.effect : defaults.transition.effect,
      seconds: range(data.seconds, 0.1, maxTransitionSeconds, defaults.transition.seconds),
      tuning: readTransitionTuning(data.tuning),
    });
    nodes.push(item.pinned === true ? pinCard(node, true) : node);
  }
  const storedEdges = value.edges.filter((item) => {
    if (!item) throw new Error('A projekt érvénytelen összekötést tartalmaz.');
    return !removedIds.has(item.source) && !removedIds.has(item.target);
  });
  const edges = [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const legacyTransitionTexts = new Map();
  const isLegacyText = (item) => item.targetHandle == null && byId.get(item.source)?.type === 'text' && byId.get(item.target)?.type === 'transition';
  for (const item of storedEdges) {
    if (!isLegacyText(item)) continue;
    if (legacyTransitionTexts.has(item.target)) throw new Error('A projekt érvénytelen összekötést tartalmaz.');
    legacyTransitionTexts.set(item.target, item.source);
  }
  function addConnection(source, target, targetHandle, legacyGap = false) {
    const connection = { source, target, targetHandle };
    if (!canConnect(connection, nodes, edges, { requireAudio: false })) throw new Error('A projekt érvénytelen összekötést tartalmaz.');
    edges.push({ ...connection, id: crypto.randomUUID(), type: edgeType, ...(legacyGap && { legacyGap }) });
  }
  for (const item of storedEdges) {
    if (isLegacyText(item)) continue;
    const { source, target } = item;
    const from = byId.get(source);
    const to = byId.get(target);
    const isLegacyScene = item.targetHandle == null && from?.type === 'text' && to?.type === 'render';
    const handle = isLegacyScene ? scenePort(0).id : item.targetHandle ?? null;
    const index = portIndex(handle, 'scene');
    if (legacyRenderers.has(target) && index >= 0 && index < legacySceneCount) {
      const transition = from?.type === 'transition';
      while (to.data.sceneDurations.length < index + (transition ? 2 : 1)) to.data.sceneDurations.push(null);
      if (transition) {
        const text = legacyTransitionTexts.get(source);
        if (text) addConnection(text, target, handle);
        addConnection(source, target, transitionPort(index).id, true);
        continue;
      }
    }
    addConnection(source, target, handle, portIndex(handle, 'transition') >= 0 && item.legacyGap === true);
  }
  for (const node of nodes) {
    if (!legacyLengths.has(node.id)) continue;
    const { fps, sceneDurations } = node.data;
    const minimum = framesFor(legacyLengths.get(node.id), fps);
    const lengths = renderSources(node.id, nodes, edges).inputs.map(({ text }) => text?.text.trim() ? framesFor(captionDuration(text), fps) : 0);
    const last = lengths.findLastIndex(Boolean);
    const hold = minimum - lengths.reduce((sum, frames) => sum + frames, 0);
    if (last === -1) sceneDurations[0] = minimum / fps;
    else lengths.forEach((length, index) => {
      if (length) sceneDurations[index] = (length + (index === last ? Math.max(0, hold) : 0)) / fps;
    });
  }
  const viewport = value.viewport ? {
    x: range(value.viewport.x, -150000, 150000, 0), y: range(value.viewport.y, -150000, 150000, 0),
    zoom: range(value.viewport.zoom, 0.22, 2, 1),
  } : undefined;
  const name = typeof value.name === 'string' ? value.name.trim().slice(0, 64) : '';
  return { name: name || t(starter.name), nodes, edges, viewport,
    groups: readCardGroups(value.groups, ids),
    wireStyle: value.wireStyle === 'orthogonal' ? 'orthogonal' : 'bezier' };
}

