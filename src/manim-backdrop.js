// Wired background cards and placing a picture in the frame: what the AI ManimGX and AI Three.js cards share
// without either's engine. The standalone HTML player carries this too.
import { backgroundImageSources, backgroundLayers, loadImage, prepareBackdrop, usableBackground } from './background';
import { backgroundPatternLoads } from './background-patterns';
import { t } from './i18n';
import { tiltedFrame } from './manim-tilt';

export const manimErrorText = (error) =>
  `${error.line ? `${t('{0}. sor', error.line)}: ` : ''}${error.type ? `${error.type}: ` : ''}${
    // Python names a line of the generated file, which is not a line of the block.
    String(error.message).replace(/\s*\(scene\.py, line \d+\)/, '').replace(/ on line \d+/, '')}`;

// ── wired background cards ──
const images = new Map();
const painters = new WeakMap();

export async function loadBackdrop(background) {
  const layers = backgroundLayers(background);
  await Promise.all([
    ...backgroundImageSources(layers).map(async (source) => {
      if (!images.has(source)) images.set(source, await loadImage(source).catch(() => null));
    }),
    ...backgroundPatternLoads(layers),
  ]);
}

/** The picture of a background at `time`; null if it has nothing to show or is not loaded yet. */
export function manimBackdropAt(background, time, width, height) {
  if (!usableBackground(background)) return null;
  if (backgroundImageSources(backgroundLayers(background)).some((source) => !images.has(source))) return null;
  let sizes = painters.get(background);
  if (!sizes) painters.set(background, sizes = new Map());
  const key = `${width}x${height}`;
  let painter = sizes.get(key);
  if (!painter) {
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width, height });
    painter = { canvas, context: canvas.getContext('2d'), paint: prepareBackdrop(canvas, background, images) };
    sizes.set(key, painter);
  }
  painter.context.clearRect(0, 0, width, height);
  painter.paint(time);
  return painter.canvas;
}

/** Draws a block's frame where the block is placed in the output. */
export function placeManimFrame(context, block, frame, width, height) {
  const [overX, overY] = frame.over ?? [1, 1];
  const tilted = (block.rotateX || block.rotateY)
    && tiltedFrame(frame, block.rotateX ?? 0, block.rotateY ?? 0, Math.max(frame.width / overX, frame.height / overY));
  // A tilted frame reaches beyond its own rectangle, on a canvas twice as large.
  const reach = tilted ? 2 : 1;
  context.save();
  context.globalAlpha *= block.opacity;
  context.translate(width * (0.5 + block.x), height * (0.5 + block.y));
  context.rotate((block.rotateZ ?? 0) * Math.PI / 180);
  context.scale(block.scale, block.scale);
  const [w, h] = [width * reach * overX, height * reach * overY];
  context.drawImage(tilted || frame, -w / 2, -h / 2, w, h);
  context.restore();
}
