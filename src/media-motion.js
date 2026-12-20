import { captionPosterTime } from './caption-motion.js';
import { clipFrame, makeLayerComposition, readLayerEditor } from './layer-composition.js';
import { isSpatialText, spatialTextPosterTime } from './spatial-text.js';
import { visibleMotionPanel } from './media-motion-projection.js';
import { depthLead, passMotionPanels } from './media-motion-passing.js';
import { spiralFrames, spiralStep } from './media-motion-spiral.js';
import { galleryEffects, galleryFrames } from './media-motion-gallery.js';
import { applyMotionFocus } from './media-motion-focus.js';

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const smooth = (value) => { const p = clamp(value); return p * p * (3 - 2 * p); };
const mix = (from, to, p) => from + (to - from) * p;

export const mediaMotionEffects = {
  editorial: { label: 'Szerkesztőségi lapozás', ratio: 1.24, size: 78, spread: 100, depth: 56, tilt: 12, neighbors: 3 },
  dna: { label: 'DNS-körhinta', ratio: .72, size: 81, spread: 93, depth: 78, tilt: 49, neighbors: 4 },
  filmstrip: { label: 'Filmszalag', ratio: 1.58, size: 60, spread: 100, depth: 16, tilt: 0, neighbors: 3 },
  cascade: { label: 'Lebegő lapok', ratio: .88, size: 72, spread: 100, depth: 48, tilt: 24, neighbors: 3 },
  spotlight: { label: 'Fókuszváltás', ratio: 1.6, size: 82, spread: 76, depth: 65, tilt: 26, neighbors: 2 },
  spiral: { label: '3D spirál', ratio: 1.6, size: 78, spread: 90, depth: 64, tilt: 22, neighbors: 5, hold: 1.1, travel: .9,
    arc: 54, bend: 36, flatten: .3, focusZoom: 142, repeats: 1,
    shadowStrength: 50, shadowSoftness: 28, shadowAngle: 48, shadowDistance: 65 },
  ...galleryEffects,
};

export const mediaMotionFields = {
  hold: { label: 'Médiánkénti megállás', min: 0, max: 30, step: .05, unit: 'mp' },
  travel: { label: 'Váltás időtartama', min: .15, max: 5, step: .05, unit: 'mp' },
  size: { label: 'Kártyaméret', min: 30, max: 100, step: 1, unit: '%' },
  spread: { label: 'Kártyák távolsága', min: 35, max: 150, step: 1, unit: '%' },
  depth: { label: 'Térmélység', min: 0, max: 100, step: 1, unit: '%' },
  tilt: { label: 'Kártyák fordulása', min: 0, max: 75, step: 1, unit: '°' },
  neighbors: { label: 'Szomszédos kártyák oldalanként', min: 0, max: 5, step: 1, unit: '' },
};
const spiralFields = {
  arc: { label: 'Spirál íve laponként', min: 20, max: 105, step: 1, unit: '°' },
  bend: { label: 'Lapok hajlítása', min: 0, max: 110, step: 1, unit: '°' },
  flatten: { label: 'Kiegyenesítés és visszahajlás ideje', min: .1, max: 2, step: .05, unit: 'mp' },
  focusZoom: { label: 'Középső lap nagyítása', min: 100, max: 220, step: 1, unit: '%' },
  repeats: { label: 'Körök száma a kimeneten', min: 1, max: 12, step: 1, unit: '' },
};
export const spiralShadowFields = {
  shadowStrength: { label: 'Árnyék erőssége', min: 0, max: 100, step: 1, unit: '%' },
  shadowSoftness: { label: 'Árnyék lágysága', min: 0, max: 100, step: 1, unit: '%' },
  shadowAngle: { label: 'Árnyék iránya', min: 0, max: 360, step: 1, unit: '°' },
  shadowDistance: { label: 'Árnyék eltolása', min: 0, max: 150, step: 1, unit: '%' },
};
export const motionFocusFields = {
  focusBlur: { label: 'Távoli lapok elmosása', min: 0, max: 100, step: 1, unit: '%' },
  focusMist: { label: 'Tejüveghatás erőssége', min: 0, max: 100, step: 1, unit: '%' },
};
export function mediaMotionFieldsFor(effect) {
  if (effect === 'spiral') return { ...mediaMotionFields, ...spiralFields };
  if (galleryEffects[effect]) return { ...mediaMotionFields,
    amount: { label: galleryEffects[effect].amountLabel, min: 0, max: 100, step: 1, unit: '%' } };
  return mediaMotionFields;
}
export const defaultMediaMotion = { ports: 3, clips: [], order: [], effect: 'editorial', tuning: {} };
const shapes = { template: null, wide: 16 / 9, portrait: 3 / 4, square: 1 };

export function readMediaMotionOptions(effect, value = {}) {
  const preset = { hold: 1.65, travel: .68, focusBlur: 65, focusMist: 35, ...mediaMotionEffects[effect] };
  const fields = { ...mediaMotionFieldsFor(effect), ...motionFocusFields, ...(effect === 'spiral' && spiralShadowFields) };
  const numbers = Object.fromEntries(Object.entries(fields).map(([key, { min, max, step }]) => {
    const number = Number.isFinite(value?.[key]) ? clamp(value[key], min, max) : preset[key];
    return [key, Math.round(number / step) * step];
  }));
  return { ...numbers, direction: value?.direction === 'right' ? 'right' : 'left', fit: ['contain', 'cover'].includes(value?.fit) ? value.fit : 'auto',
    shape: Object.hasOwn(shapes, value?.shape) ? value.shape : 'template',
    loopVideos: value?.loopVideos !== false,
    depthFocus: value?.depthFocus === true,
    ...(effect === 'spiral' && { castShadow: value?.castShadow !== false }),
    intro: effect === 'editorial' && value?.intro !== false, mosaic: effect === 'editorial' && value?.mosaic !== false };
}

export function readMediaMotion(value = {}) {
  const effect = Object.hasOwn(mediaMotionEffects, value.effect) ? value.effect : defaultMediaMotion.effect;
  const { ports, clips } = readLayerEditor(value);
  const tuning = Object.fromEntries(Object.keys(mediaMotionEffects).filter((key) => value.tuning?.[key]).map((key) => [key, readMediaMotionOptions(key, value.tuning[key])]));
  const order = Array.isArray(value.order) ? [...new Set(value.order.filter((id) => typeof id === 'string').slice(0, 1000))] : [];
  return { ports, clips: clips.filter(({ file }) => file?.kind === 'image' || file?.kind === 'video'), order, effect, tuning };
}

const cache = new WeakMap();
const rounded = (seconds) => Math.round(seconds * 1e8) / 1e8;

export function makeMediaMotionComposition(settings, sources) {
  const base = makeLayerComposition(settings, sources);
  if (cache.has(base)) return cache.get(base);
  const effect = settings.effect;
  const options = readMediaMotionOptions(effect, settings.tuning[effect]);
  const step = rounded(effect === 'spiral' ? spiralStep(options) : options.hold + options.travel);
  const ranks = new Map(settings.order.map((id, index) => [id, index]));
  const ports = new Map(sources.map(({ port }, index) => [port, index]));
  const linked = base.layers.filter(({ file, kind, background }) => !file && (kind !== 'background' || background));
  const items = [...linked.sort((a, b) => ports.get(a.port) - ports.get(b.port)), ...base.layers.filter(({ file }) => file)]
    .sort((a, b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity));
  const intro = options.intro && items.length > 1 ? .75 : 0;
  const outro = options.mosaic && items.length > 1 ? 1.25 : 0;
  const layers = items.map((clip, index) => {
    const start = rounded(intro + index * step);
    const loopDuration = clip.kind === 'video' && options.loopVideos ? clip.file.duration : 0;
    const duration = clip.kind === 'video' && !loopDuration ? Math.min(step, clip.duration) : step;
    const length = clip.kind === 'video' || clip.kind === 'text' || isSpatialText(clip.kind) ? clip.duration : duration;
    const poster = clip.kind === 'text' ? captionPosterTime(clip.data) : isSpatialText(clip.kind) ? spatialTextPosterTime(clip.kind, clip.data) : 0;
    return { ...clip, start, end: start + duration, duration, offset: 0, length, poster,
      ...(loopDuration && { loopDuration, audioOffset: start % loopDuration }) };
  });
  const duration = layers.length ? rounded(intro + layers.length * step * (options.repeats ?? 1) + outro) : 0;
  const composition = { layout: layers.map(({ edit }) => edit), layers, duration, transitions: new Map(),
    motion: { effect, options, step, intro, outro } };
  cache.set(base, composition);
  return composition;
}

function filmPose(effect, options, index, focus) {
  const relative = index - focus;
  const offset = relative * (options.direction === 'right' ? -1 : 1);
  const distance = Math.abs(relative);
  const falloff = Math.min(1, distance);
  const depth = options.depth / 100;
  const spread = options.spread / 100;
  const tilt = options.tilt * Math.PI / 180;
  const side = Math.sign(offset);
  const pose = { x: .5, y: .5, scale: options.size / 100, yaw: 0, angle: 0, opacity: 1, z: -distance, border: .7 };
  if (effect === 'editorial') {
    Object.assign(pose, { x: .5 + offset * .62 * spread, y: .48 + offset * .39 * spread,
      angle: side * falloff * tilt * .46, yaw: -side * falloff * tilt * .6, border: 1 });
  } else if (effect === 'dna') {
    const alternating = index % 2 ? -1 : 1;
    Object.assign(pose, { x: .5 + offset * .24 * spread / (1 + distance * .10), y: .51 + alternating * falloff * .085 * depth,
      yaw: tilt * (.25 * Math.cos(Math.PI * relative) + side * falloff * .48), angle: alternating * falloff * tilt * .12, border: .15 });
  } else if (effect === 'filmstrip') {
    Object.assign(pose, { x: .5 + offset * .41 * spread, yaw: -side * falloff * tilt, border: .42 });
  } else if (effect === 'cascade') {
    Object.assign(pose, { x: .5 + .24 * Math.sin(offset * 1.17) * spread * Math.min(1, distance), y: .5 + offset * .26 * spread,
      angle: Math.sin(offset * 1.1) * tilt, yaw: side * falloff * tilt * .48, border: .93 });
  } else {
    Object.assign(pose, { x: .5 + side * Math.pow(distance, .66) * .28 * spread, y: .5 - falloff * (.11 + depth * .13),
      yaw: -side * falloff * tilt, angle: side * falloff * tilt * .18, border: .4 });
  }
  pose.scale /= 1 + depth * distance * (effect === 'editorial' ? .74 : .55);
  pose.opacity = (1 - depth * Math.min(.60, distance * .28)) * (1 - smooth(distance - options.neighbors));
  return pose;
}

function fanPose(pose, index, time, direction) {
  const progress = smooth(time);
  if (progress === 1) return pose;
  const sign = direction === 'right' ? -1 : 1;
  return { ...pose, x: mix(.55 - index * .027 * sign, pose.x, progress), y: mix(.63 + index * .018, pose.y, progress),
    angle: mix((.13 - index * .10) * sign, pose.angle, progress), yaw: mix(.13 * sign, pose.yaw, progress),
    scale: mix(.48 - Math.min(.17, index * .024), pose.scale, progress), opacity: mix(1, pose.opacity, progress) };
}

function mosaicPose(pose, index, count, progress) {
  const columns = Math.ceil(Math.sqrt(count * 1.3));
  const rows = Math.ceil(count / columns);
  const inRow = Math.min(columns, count - Math.floor(index / columns) * columns);
  const t = smooth((progress - index / count * .18) / .82);
  const x = .5 + (index % columns - (inRow - 1) / 2) * .88 / columns;
  const y = .5 + (Math.floor(index / columns) - (rows - 1) / 2) * .82 / rows;
  const sourceX = pose.opacity > .02 ? pose.x : x;
  const sourceY = pose.opacity > .02 ? pose.y : y + .14;
  return { ...pose, x: mix(sourceX, x, t), y: mix(sourceY, y, t), angle: pose.angle * (1 - t), yaw: pose.yaw * (1 - t),
    scale: mix(pose.opacity > .02 ? pose.scale : .08, .74 / rows, t), widthLimit: mix(.93, .79 / columns, t), opacity: mix(pose.opacity, 1, t) };
}

export function mediaMotionFrames(composition, time, viewport) {
  const { layers, motion: { effect, options, step, intro, outro } } = composition;
  if (!layers.length) return [];
  const ratio = shapes[options.shape] ?? mediaMotionEffects[effect].ratio;
  if (Object.hasOwn(galleryEffects, effect)) return applyMotionFocus(galleryFrames(layers, effect, options, Math.max(0, time), ratio, viewport), options);
  if (effect === 'spiral') return applyMotionFocus(spiralFrames(layers, options, Math.max(0, time), ratio, viewport)
    .filter(({ panel }) => !viewport || visibleMotionPanel(panel, viewport)), options);
  const elapsed = Math.max(0, time - intro);
  const current = Math.min(layers.length - 1, Math.floor(elapsed / step));
  const expansion = outro ? clamp((elapsed - layers.length * step) / outro) : 0;
  const within = elapsed - current * step;
  const focus = options.hold === 0 ? Math.min(layers.length - .5, elapsed / step - .5)
    : current + (current < layers.length - 1 ? smooth((within - options.hold) / options.travel) : 0);
  const radius = Math.max(options.neighbors, intro && time < intro ? 3 : 0) + 1;
  const start = expansion ? 0 : Math.max(0, Math.floor(focus) - radius);
  const end = expansion ? layers.length : Math.min(layers.length, Math.ceil(focus) + radius + 1);
  const opening = intro && time < intro;
  const panels = new Map();
  const poseAt = (index, position) => ({ ...filmPose(effect, options, index, position), ratio });
  for (let index = start; index < end; index++) {
    let panel = filmPose(effect, options, index, focus);
    if (opening && index <= 3) panel = fanPose(panel, index, time / intro, options.direction);
    if (expansion) panel = mosaicPose(panel, index, layers.length, expansion);
    if (!opening && !expansion) panel.z = -Math.abs(index - focus - depthLead);
    panels.set(index, { ...panel, ratio });
  }
  if (!opening && !expansion) passMotionPanels(panels, focus, poseAt, viewport);
  const items = [...panels].flatMap(([index, panel]) => {
    const clip = layers[index];
    if (panel.opacity < .004 || panel.x < -.75 || panel.x > 1.75 || panel.y < -.8 || panel.y > 1.8) return [];
    const still = !clip.loopDuration && (time < intro || expansion > 0 || current !== index);
    const isVideo = clip.kind === 'video';
    const endTime = Math.max(0, (isVideo ? clip.duration : clip.length) - clipFrame);
    const local = clip.loopDuration ? Math.max(0, time) % clip.loopDuration
      : still ? (isVideo && index < current ? endTime : clip.poster) : clamp(within, 0, endTime);
    const fit = options.fit === 'auto' ? (clip.kind === 'text' || isSpatialText(clip.kind) ? 'contain' : 'cover') : options.fit;
    const pose = { ...panel, fit };
    if (viewport && !visibleMotionPanel(pose, viewport)) return [];
    const moving = isVideo && !still && (Boolean(clip.loopDuration) || within < endTime);
    return [{ clip, time: clip.start + local, still, panel: pose, moving }];
  }).sort((a, b) => b.panel.z - a.panel.z);
  return applyMotionFocus(items, options, options.depth / 100 * (1 - expansion));
}
