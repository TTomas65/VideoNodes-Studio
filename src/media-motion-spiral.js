import { clipFrame } from './layer-composition.js';
import { makeSpiralShadowView } from './media-motion-spiral-shadow.js';

const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (value) => { const p = clamp(value); return p * p * (3 - 2 * p); };
const radians = Math.PI / 180;
const wrap = (index, count) => ((index % count) + count) % count;
const fade = (distance, limit) => 1 - smooth(Math.abs(distance) - limit);

export const spiralCamera = { fov: 38, distance: 8 };

export function spiralStep(options) {
  return options.travel + (options.hold > 0 ? options.hold + 2 * options.flatten : 0);
}

export function spiralFrames(layers, options, time, ratio, viewport) {
  const step = spiralStep(options);
  const turn = Math.floor(time / step + 1e-8);
  const within = Math.max(0, time - turn * step);
  const locked = step - options.travel;
  const focus = turn + (locked ? smooth((within - locked) / options.travel) : within / options.travel);
  const flatten = locked && Math.min(smooth(within / options.flatten), smooth((locked - within) / options.flatten));
  const direction = options.direction === 'right' ? -1 : 1;
  const halfHeight = Math.tan(spiralCamera.fov * radians / 2) * spiralCamera.distance;
  const aspect = viewport ? viewport.width / viewport.height : 16 / 9;
  const radius = .7 + options.depth * .02;
  const shadow = options.castShadow && options.shadowStrength > 0 && {
    receiver: -2 * radius - 1.2,
    angle: options.shadowAngle * radians,
    distance: options.shadowDistance / 100 * .46,
    softness: options.shadowSoftness / 100,
    strength: options.shadowStrength / 100,
    casters: [],
  };
  const pitch = .70 * options.spread / 100;
  const limit = Math.max(1, options.neighbors);
  const selected = wrap(turn, layers.length);
  const items = [];
  for (let slot = Math.floor(focus) - limit - 1; slot <= Math.ceil(focus) + limit + 1; slot++) {
    const relative = slot - focus;
    const opacity = fade(relative, limit);
    if (opacity < .004) continue;
    const index = wrap(slot, layers.length);
    const clip = layers[index];
    const emphasis = slot === turn ? flatten : 0;
    const theta = relative * options.arc * radians * direction;
    const sin = Math.sin(theta), cos = Math.cos(theta);
    const x = (radius * sin + relative * .14 * direction) * (1 - emphasis);
    const y = relative * pitch * direction;
    const z = radius * (cos - 1) + emphasis * .55;
    const width = Math.min(2.85 * options.size / 100, halfHeight * aspect * 1.65) * (1 + (options.focusZoom / 100 - 1) * emphasis);
    const yaw = theta + sin * options.tilt * radians * .45;
    const roll = (-.24 * cos + .09 * sin) * direction * (1 - emphasis);
    const bend = options.bend * radians * direction * (1 - emphasis);
    const shade = .42 + .58 * ((cos + 1) / 2) ** 1.45;
    const magnification = spiralCamera.distance / (spiralCamera.distance - z);
    const fit = options.fit === 'auto' ? (['text', 'text3d', 'ribbonText'].includes(clip.kind) ? 'contain' : 'cover') : options.fit;
    const surface = { x, y, z, width, yaw: yaw * (1 - emphasis), roll, bend, shade, emphasis };
    if (shadow) shadow.casters.push({ ratio, opacity, spiral: surface });
    const panel = {
      x: .5 + x * magnification / (2 * halfHeight * aspect), y: .5 - y * magnification / (2 * halfHeight),
      scale: width * magnification / (2 * halfHeight * ratio), widthLimit: 2,
      yaw: Math.asin(Math.sin(yaw)) * .82 * (1 - emphasis), angle: -roll, opacity, z, border: .07, ratio, fit,
      spiral: { ...surface, shadow },
    };
    const still = !clip.loopDuration && index !== selected;
    const isVideo = clip.kind === 'video';
    const end = Math.max(0, (isVideo ? clip.duration : clip.length) - clipFrame);
    const sourceTime = clip.loopDuration ? time % clip.loopDuration : still ? clip.poster : Math.min(within, end);
    const moving = isVideo && !still && (Boolean(clip.loopDuration) || within < end);
    items.push({ clip, panel, still, moving, time: clip.start + sourceTime });
  }
  return items.sort((a, b) => b.panel.z - a.panel.z);
}

let renderer;
let loading;
export function loadSpiralView() {
  return loading ??= import('./media-motion-spiral-three').then(module => { renderer = module.makeSpiralView; }).catch(() => {});
}

export function makeSpiralPainter() {
  let view;
  let shadow;
  return {
    shadow(items, viewport) {
      const settings = items[0]?.panel?.spiral?.shadow;
      if (!settings) return null;
      shadow ??= makeSpiralShadowView(spiralCamera);
      return shadow(viewport, settings);
    },
    draw(items, source, { width, height }) {
      if (!renderer || !(items[0]?.panel?.spiral || items[0]?.panel?.gallery)) return null;
      view ??= renderer();
      return view.draw(items, source, width, height);
    },
    close() { view?.close(); },
  };
}
