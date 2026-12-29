// Films and frames for the AI ManimGX card.
//  - A worker runs a block's Python once and records a take (resolution independent).
//  - A player of the ManimGX engine draws that take, on a transparent canvas, at any time.
import { backgroundImageSources, backgroundLayers, loadImage, prepareBackdrop, usableBackground } from './background';
import { backgroundPatternLoads } from './background-patterns';
import { localizedError, t } from './i18n';
import { exitFrame } from './manim-exit';
import { manimFontBytes, manimSpec } from './manim-fonts';
import { manimImageBytes } from './manim-images';
import { prepareManimSource } from './manim-source';
import { manimBlocksAt } from './manim-settings';
import { tiltedFrame } from './manim-tilt';

const filmFps = 60;
const maxFilms = 80;
const maxPlayers = 24;
const bootTimeout = 120000;
const runTimeout = 90000;

// The engine composites its film over black and draws its own controls on top. Its web player
// has no option for either, so on our canvases the two WebGPU calls involved are adjusted.
// This depends on the pinned ManimGX version (vendor/manimgx).
const transparentShader = `@fragment fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let xy = vec2<i32>(floor(p.xy)); let f = place[0];
  if (p.x >= f.x && p.x < f.z && p.y >= f.y && p.y < f.w) { return textureLoad(film, xy - vec2<i32>(f.xy), 0); }
  return vec4<f32>(0.0);
}`;

let patched = false;
function patchWebGpu() {
  if (patched) return;
  if (!globalThis.GPUDevice || !globalThis.GPUCanvasContext) {
    throw localizedError('A ManimGX megjelenítéséhez WebGPU szükséges. Használj friss Chrome vagy Edge böngészőt.');
  }
  patched = true;
  const configure = GPUCanvasContext.prototype.configure;
  GPUCanvasContext.prototype.configure = function (options) {
    return configure.call(this, this.canvas.manimgxFrame ? { ...options, alphaMode: 'premultiplied' } : options);
  };
  const createShaderModule = GPUDevice.prototype.createShaderModule;
  GPUDevice.prototype.createShaderModule = function (descriptor) {
    const code = descriptor.label === 'composite' && descriptor.code;
    const at = code && code.includes('var face') ? code.indexOf('@fragment') : -1;
    return createShaderModule.call(this, at < 0 ? descriptor : { ...descriptor, code: code.slice(0, at) + transparentShader });
  };
}

let worker = null;
let engine = null;
let jobs = new Map();
let sequence = 0;
let status = 'idle';
const listeners = new Set();
const setStatus = (next) => {
  if (status === next) return;
  status = next;
  for (const listener of listeners) listener();
};
export const manimStatus = () => status;
export function subscribeManim(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function stop(error) {
  worker?.terminate();
  worker = null;
  for (const job of jobs.values()) job.reject(error);
  jobs = new Map();
  setStatus('idle');
}

async function startEngine({ js, wasm, fonts }) {
  if (engine) return;
  patchWebGpu();
  const url = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
  try {
    const module = await new Function('url', 'return import(url)')(url);
    await module.default({ module_or_path: wasm });
    await module.init(fonts);
    engine = module;
  } finally { URL.revokeObjectURL(url); }
}

let ready = null;
function startWorker() {
  if (worker) return;
  patchWebGpu();
  setStatus('loading');
  worker = new Worker(new URL('./manim-worker.js', import.meta.url), { type: 'module' });
  let resolve;
  let reject;
  ready = new Promise((done, fail) => { resolve = done; reject = fail; });
  ready.catch(() => {});
  const bootTimer = setTimeout(() => fail(localizedError('A ManimGX nem indult el időben.')), bootTimeout);
  function fail(error) {
    clearTimeout(bootTimer);
    reject(error);
    stop(error);
  }
  worker.onerror = (event) => fail(localizedError('A ManimGX nem indítható el: {0}', event.message ?? ''));
  worker.onmessage = async ({ data }) => {
    if (data.failure) return fail(localizedError('A ManimGX nem indítható el: {0}', data.failure));
    if (data.engine) {
      try { await startEngine(data.engine); }
      catch (issue) { return fail(localizedError('A ManimGX nem indítható el: {0}', issue.message)); }
      clearTimeout(bootTimer);
      setStatus('ready');
      resolve();
      return;
    }
    const job = jobs.get(data.id);
    if (!job) return;
    if (data.started) {
      // A block that never finishes (an endless loop) can only be stopped with its worker.
      job.timer = setTimeout(() => stop(localizedError('A blokk kódja túl sokáig fut. Ellenőrizd, nincs-e benne végtelen ciklus.')), runTimeout);
    } else if (data.chunk) job.chunks.push(data.chunk);
    else if (data.done) {
      clearTimeout(job.timer);
      jobs.delete(data.id);
      job.resolve({ chunks: job.chunks, error: data.error });
    }
  };
  worker.postMessage({ boot: new URL(`${import.meta.env.BASE_URL}manimgx/`, document.baseURI).href });
}

async function record(source, width, height, over, { font, fonts, images, view }) {
  startWorker();
  await ready;
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    jobs.set(id, { chunks: [], resolve, reject });
    worker.postMessage({ id, source, width, height, over, fps: filmFps, font, view,
      fonts: fonts.map((item) => ({ id: item.id, bytes: manimFontBytes(item) })),
      images: images.map((item) => ({ id: item.id, bytes: manimImageBytes(item) })) });
  });
}

// The film's frame has the proportions of the output; its pixels are the player's canvas.
function filmSize(width, height) {
  const ratio = width / height;
  const long = 1920;
  return ratio >= 1 ? [long, Math.round(long / ratio / 2) * 2] : [Math.round(long * ratio / 2) * 2, long];
}

// How much more than the frame is recorded around a block that is not simply in its place, so
// that moving or shrinking it brings in what lay outside: at least 18 by 10 units.
function overscan([width, height], wide) {
  if (!wide) return [1, 1];
  const across = 8 * Math.max(1, width / height);
  const down = 8 * Math.max(1, height / width);
  const even = (side, units, least) => Math.round(side * Math.max(1.5, least / units) / 2) * 2 / side;
  return [even(width, across, 18), even(height, down, 10)];
}

const films = new Map();
const players = new Map();
const remember = (map, key, value, limit, dispose) => {
  map.delete(key);
  map.set(key, value);
  for (const [oldest, entry] of map) {
    if (map.size <= limit) break;
    map.delete(oldest);
    dispose?.(entry);
  }
};
const filmKey = ({ code, font, fonts, images, view, wide }, size) =>
  `${size[0]}x${size[1]}${wide ? '+' : ''}\n${font}\n${[...fonts, ...images].map(({ id }) => id).join(',')}\n${view}\n${code}`;
const disposePlayer = ({ player }) => player.free();

/** The film of a block (see manimSpec), recorded once. Rejects if ManimGX cannot run at all. */
export function loadManimFilm(spec, width, height) {
  const { code } = spec;
  const size = filmSize(width, height);
  const key = filmKey(spec, size);
  let film = films.get(key);
  if (!film) {
    const { source, offset } = prepareManimSource(code);
    film = { key, over: overscan(size, spec.wide) };
    film.promise = record(source, ...size, film.over, spec).then(({ chunks, error }) => {
      film.chunks = chunks;
      film.error = error && { ...error, line: error.line ? Math.max(1, error.line - offset) : null };
      if (!film.error) film.duration = measure(chunks, size.map((side, axis) => side * film.over[axis]));
      return film;
    });
    film.promise.catch(() => films.delete(key));
  }
  remember(films, key, film, maxFilms);
  return film.promise;
}

export const manimFilm = (spec, width, height) => films.get(filmKey(spec, filmSize(width, height)));

export const manimErrorText = (error) =>
  `${error.line ? `${t('{0}. sor', error.line)}: ` : ''}${error.type ? `${error.type}: ` : ''}${
    // Python names a line of the generated file, which is not a line of the block.
    String(error.message).replace(/\s*\(scene\.py, line \d+\)/, '').replace(/ on line \d+/, '')}`;

function makePlayer(chunks, width, height) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height, manimgxFrame: true });
  const player = new engine.Player(canvas, 0, false, false);
  player.resize(width, height, 1);
  for (const chunk of chunks) player.feed(chunk);
  player.pause();
  const copy = document.createElement('canvas');
  Object.assign(copy, { width, height });
  return { canvas, player, copy, context: copy.getContext('2d'), time: null };
}

function measure(chunks, [width, height]) {
  const probe = makePlayer(chunks, Math.round(width / 8), Math.round(height / 8));
  try { return probe.player.duration; }
  finally { probe.player.free(); }
}

/** The frame of a recorded film at `time`, as a canvas with alpha; null until it is recorded. */
export function manimFrameAt(spec, time, width, height) {
  const film = manimFilm(spec, width, height);
  if (!film?.chunks || film.error) return null;
  // A shrunk block needs no more pixels than it covers.
  const quality = spec.wide ? Math.min(1, Math.max(0.25, spec.quality)) : 1;
  const [w, h] = [width, height].map((side, axis) => Math.round(side * film.over[axis] * quality / 2) * 2);
  const key = `${w}x${h}:${film.key}`;
  const entry = players.get(key) ?? makePlayer(film.chunks, w, h);
  // How large the frame is next to the output, for placing it.
  entry.copy.over = film.over;
  remember(players, key, entry, maxPlayers, disposePlayer);
  const at = Math.max(0, Math.min(time, film.duration - 1e-4));
  if (entry.time === null || Math.abs(entry.time - at) > 1e-6) {
    entry.player.time = at;
    entry.player.wake();
    entry.player.draw();
    // A WebGPU canvas holds its picture only during the task that drew it.
    entry.context.clearRect(0, 0, w, h);
    entry.context.drawImage(entry.canvas, 0, 0);
    entry.time = at;
  }
  return entry.copy;
}

// ── wired background cards ──
const images = new Map();
const painters = new WeakMap();

async function loadBackdrop(background) {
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

/** Records every block of a card, so that its frames can be drawn synchronously. */
export async function loadManim(data, width, height, { strict = true } = {}) {
  await Promise.all(data.blocks.filter((block) => !block.hidden).map(async (block) => {
    if (block.port) return loadBackdrop(block.background);
    const film = await loadManimFilm(manimSpec(block, data), width, height);
    if (film.error && strict) throw localizedError('Hiba a(z) „{0}” blokkban: {1}', block.name, manimErrorText(film.error));
  }));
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

// The frame last shown for a block: it stands in while a changed block is recorded again.
const shownSpecs = new Map();

/**
 * The picture of a block at `local` seconds. While a changed code block is recorded again, the
 * frame of what it was stands in.
 */
export function manimBlockFrame(block, data, local, width, height) {
  if (block.port) return manimBackdropAt(block.background, local, width, height);
  const spec = manimSpec(block, data);
  const frame = manimFrameAt(spec, local, width, height);
  if (frame) {
    remember(shownSpecs, block.id, spec, maxFilms);
    return frame;
  }
  return !manimFilm(spec, width, height)?.error && shownSpecs.has(block.id)
    ? manimFrameAt(shownSpecs.get(block.id), local, width, height) : null;
}

export function drawManim(context, data, time, width, height) {
  for (const block of manimBlocksAt(data, time)) {
    const local = time - block.start;
    let frame = manimBlockFrame(block, data, local, width, height);
    if (!frame) continue;
    const { exit } = block;
    if (exit) frame = exitFrame(frame, exit.effect, (block.duration - local - 1 / filmFps) / Math.min(exit.time, block.duration));
    placeManimFrame(context, block, frame, width, height);
  }
}
