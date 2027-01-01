// Frames of the AI Three.js card on the page side: talks to the worker that draws the blocks,
// lays the blocks and the wired backgrounds over each other, and keeps frames for the renderer.
import interSource from './assets/fonts/Inter-Variable.ttf?url';
import poppinsSource from './assets/fonts/Poppins-Bold.ttf?url';
import { localizedError, t } from './i18n';
import { exitFrame } from './manim-exit';
import { manimFontBytes } from './manim-fonts';
import { manimImageBytes } from './manim-images';
import { loadBackdrop, manimBackdropAt, manimErrorText, placeManimFrame } from './manim-backdrop';
import { manimBlocksAt } from './manim-settings';
import { poseThreeBlock } from './three-keys';
import { threeBlockFonts, threeBlockImages } from './three-settings';
import { createThreeWorker } from './three-worker-host';

const bootTimeout = 60000;
const workTimeout = 30000;

let worker = null;
let ready = null;
let jobs = new Map();
let sent = new Set();
let sequence = 0;
let status = 'idle';
const listeners = new Set();
// Blocks whose code never finished: asking again would only hang the worker again.
const endless = new Map();

const setStatus = (next) => {
  if (status === next) return;
  status = next;
  for (const listener of listeners) listener();
};
export const threeStatus = () => status;
export function subscribeThree(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function stop(error) {
  worker?.terminate();
  worker = null;
  ready = null;
  for (const job of jobs.values()) {
    clearTimeout(job.timer);
    job.reject(error);
  }
  jobs = new Map();
  sent = new Set();
  setStatus('idle');
}

async function fontFile(source) {
  const response = await fetch(source);
  if (!response.ok) throw new Error(`Font HTTP ${response.status}`);
  return response.arrayBuffer();
}

function start() {
  if (ready) return ready;
  if (typeof OffscreenCanvas === 'undefined') return Promise.reject(localizedError('Az AI Three.js kártyához friss Chrome, Edge vagy Firefox szükséges.'));
  setStatus('loading');
  worker = createThreeWorker();
  const own = worker;
  ready = new Promise((resolve, reject) => {
    const fail = (error) => {
      clearTimeout(timer);
      if (worker === own) stop(error);
      reject(error);
    };
    const timer = setTimeout(() => fail(localizedError('A Three.js megjelenítő nem indult el időben.')), bootTimeout);
    own.onerror = (event) => fail(localizedError('A Three.js megjelenítő nem indítható el: {0}', event.message ?? ''));
    own.onmessage = async ({ data }) => {
      if (data.ready) {
        try {
          for (const [family, source] of [['Inter', interSource], ['Poppins', poppinsSource]]) {
            const bytes = await fontFile(source);
            own.postMessage({ type: 'font', family, bytes }, [bytes]);
          }
        } catch (issue) { return fail(localizedError('A Three.js megjelenítő nem indítható el: {0}', issue.message)); }
        clearTimeout(timer);
        setStatus('ready');
        return resolve();
      }
      const job = jobs.get(data.id);
      if (!job) return data.result?.bitmap?.close();
      if (data.started) {
        // A block that never finishes can only be stopped together with its worker.
        job.timer = setTimeout(() => {
          const error = localizedError('A blokk kódja túl sokáig fut. Ellenőrizd, nincs-e benne végtelen ciklus.');
          endless.set(job.code, error);
          stop(error);
        }, workTimeout);
        return;
      }
      clearTimeout(job.timer);
      jobs.delete(data.id);
      if (data.failure) job.reject(localizedError('A Three.js megjelenítő hibát jelzett: {0}', data.failure));
      else job.resolve(data.result);
    };
  });
  ready.catch(() => {});
  return ready;
}

/** What identifies a block for the worker. */
export const threeSpec = (block, data) => ({
  code: block.code,
  values: block.values ?? null,
  duration: block.duration,
  font: block.font ?? '',
  look: block.look ?? null,
  view: [block.viewTurn ?? 0, block.viewRise ?? 0],
  rotate: [block.rotateX ?? 0, block.rotateY ?? 0, block.rotateZ ?? 0],
  place: { x: block.x ?? 0, y: block.y ?? 0, scale: block.scale ?? 1 },
  fonts: threeBlockFonts(block, data.fonts).map(({ id }) => id),
  images: threeBlockImages(block, data.images).map(({ id }) => id),
});

async function call(type, block, data, extra, transfer = []) {
  if (endless.has(block.code)) throw endless.get(block.code);
  await start();
  for (const font of threeBlockFonts(block, data.fonts)) {
    if (sent.has(font.id)) continue;
    sent.add(font.id);
    const bytes = manimFontBytes(font);
    worker.postMessage({ type: 'font', family: font.family, bytes: bytes.buffer }, [bytes.buffer]);
  }
  for (const image of threeBlockImages(block, data.images)) {
    if (sent.has(image.id)) continue;
    sent.add(image.id);
    const bytes = manimImageBytes(image);
    worker.postMessage({ type: 'image', id: image.id, bytes: bytes.buffer,
      mime: image.id.endsWith('.png') ? 'image/png' : 'image/jpeg' }, [bytes.buffer]);
  }
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject, code: block.code });
    worker.postMessage({ type, id, spec: threeSpec(block, data), ...extra }, transfer);
  });
}

const descriptions = new Map();

/** The controls a block declares, whether it bends what is beneath, and its error if it has one. */
export function describeThreeBlock(block, data, width, height) {
  const { view, rotate, place, look, ...spec } = threeSpec(block, data);
  const key = JSON.stringify([spec, width >= height]);
  let found = descriptions.get(key);
  if (!found) {
    // Nothing is drawn, so a small size is enough.
    const scale = 480 / Math.max(width, height);
    found = call('describe', block, data, { width: Math.round(width * scale / 2) * 2, height: Math.round(height * scale / 2) * 2 });
    descriptions.set(key, found);
    found.catch(() => descriptions.delete(key));
    if (descriptions.size > 200) descriptions.delete(descriptions.keys().next().value);
  }
  return found;
}

/** Runs a block at several moments: errors, whether it shows anything, whether time alone decides it. */
export const checkThreeBlock = (block, data, width, height) => {
  const scale = 640 / Math.max(width, height);
  return call('check', block, data, { width: Math.round(width * scale / 2) * 2, height: Math.round(height * scale / 2) * 2 });
};

export const threeErrorText = manimErrorText;

async function blockBitmap(block, data, local, width, height, beneath) {
  const underlay = beneath ? await createImageBitmap(beneath) : undefined;
  return call('frame', block, data, { time: local, width, height, underlay }, underlay ? [underlay] : []);
}

/** Loads the wired backgrounds; code blocks need no preparation beyond their first frame. */
export const loadThreeBackdrops = (data) =>
  Promise.all(data.blocks.filter((block) => block.port && !block.hidden).map((block) => loadBackdrop(block.background)));

/**
 * The card's picture at `time`: every block, from the lowest track up, on a transparent canvas.
 * `layers` holds the picture of each block, for picking one with the pointer; close them when done.
 */
export async function composeThreeFrame(data, time, width, height) {
  await loadThreeBackdrops(data);
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const context = canvas.getContext('2d');
  const layers = [];
  const errors = [];
  let drawn = 0;
  for (const stored of manimBlocksAt(data, time)) {
    const local = time - stored.start;
    // Where the block stands now, by its position points.
    const block = poseThreeBlock(stored, local);
    let frame = null;
    if (block.port) frame = manimBackdropAt(block.background, local, width, height);
    else {
      try {
        // The worker uses what lies beneath only for a block that bends it.
        const bends = drawn > 0 && block.look?.seeThrough !== false;
        const answer = await blockBitmap(block, data, local, width, height, bends ? canvas : null);
        frame = answer.bitmap;
        if (answer.error) errors.push({ block, error: answer.error });
      } catch (issue) {
        errors.push({ block, error: { message: issue.uiMessage ? t(issue.uiMessage) : issue.message } });
      }
    }
    if (!frame) continue;
    layers.push({ block, frame });
    let shown = frame;
    const { exit } = block;
    if (exit) shown = exitFrame(frame, exit.effect, (block.duration - local - 1 / 60) / Math.min(exit.time, block.duration));
    // A background is placed here; a 3D block has already been drawn in its place.
    if (block.port) placeManimFrame(context, block, shown, width, height);
    else {
      context.globalAlpha = block.opacity;
      context.drawImage(shown, 0, 0, width, height);
      context.globalAlpha = 1;
    }
    drawn++;
  }
  return { canvas, layers, errors };
}

export const closeThreeLayers = (layers) => {
  for (const { frame } of layers) frame.close?.();
};

const blockFailure = (block, error) => localizedError('Hiba a(z) „{0}” blokkban: {1}', block.name, manimErrorText(error));

/** Checks every block before a render, so that a broken one is reported by name. */
export async function loadThree(data, width, height, { strict = true } = {}) {
  await loadThreeBackdrops(data);
  for (const block of data.blocks) {
    if (block.hidden || block.port) continue;
    const info = await describeThreeBlock(block, data, width, height);
    if (info.error && strict) throw blockFailure(block, info.error);
  }
}

// ── frames for the painter, which draws without waiting ──
const prepared = new WeakMap();
const frameKey = (time, width, height) => `${width}x${height}@${time.toFixed(4)}`;
const keptFrames = 4;

export async function prepareThreeFrame(data, time, width, height) {
  let frames = prepared.get(data);
  if (!frames) prepared.set(data, frames = new Map());
  const key = frameKey(time, width, height);
  if (frames.has(key)) return;
  const { canvas, layers, errors } = await composeThreeFrame(data, time, width, height);
  closeThreeLayers(layers);
  if (errors.length) throw blockFailure(errors[0].block, errors[0].error);
  frames.set(key, { canvas, time, width, height });
  for (const oldest of frames.keys()) {
    if (frames.size <= keptFrames) break;
    frames.delete(oldest);
  }
}

/** Draws the prepared frame of `time`, or the nearest one of that size. */
export function drawThree(context, data, time, width, height) {
  const frames = prepared.get(data);
  if (!frames) return;
  let found = frames.get(frameKey(time, width, height));
  if (!found) {
    for (const frame of frames.values()) {
      if (frame.width === width && frame.height === height && (!found || Math.abs(frame.time - time) < Math.abs(found.time - time))) found = frame;
    }
  }
  if (found) context.drawImage(found.canvas, 0, 0);
}
