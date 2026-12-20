import inter from './assets/fonts/Inter-Variable.ttf?url';
import { backgroundImageSources, backgroundLayers, loadImage, movingBackground } from './background';
import { backgroundPatternLoads } from './background-patterns';
import { loadCaptionFonts, useEmbeddedFonts } from './caption-fonts';
import { transitionPairs } from './layer-composition';
import { makeTimeline, timelineBackgrounds, timelineCaptions } from './timeline';
import { makeScene, makeTimelineScene } from './scene';
import { isSpatialText, makeSpatialTextView } from './spatial-text';

const get = id => document.getElementById(id);
const page = JSON.parse(get('scene-data').textContent);
get('scene-data').remove();
const button = get('transport');
let paused = false;
let elapsed = 0, last, ended = false;
const painters = [];
const files = new Map();

function unpack() {
  const parts = new Map();
  for (const tag of document.querySelectorAll('script[data-part]')) {
    const key = tag.dataset.part;
    if (!parts.has(key)) parts.set(key, []);
    const bytes = atob(tag.textContent);
    const buffer = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i);
    parts.get(key).push(buffer);
    tag.remove();
  }
  return page.assets.map((type, index) => new Blob(parts.get(String(index)), { type }));
}

function restore(composition) {
  for (const clip of composition.layers) {
    if (clip.file) clip.file.src = files.get(clip.file.id);
    if (clip.composition) restore(clip.composition);
  }
  composition.transitions = transitionPairs(composition.layers);
  return makeTimeline([{ composition }], { fps: 30 });
}

function syncButton() {
  if (!button) return;
  button.setAttribute('aria-label', ended ? page.replay : paused ? page.play : page.pause);
  button.title = button.getAttribute('aria-label');
  button.dataset.state = ended ? 'replay' : paused ? 'play' : 'pause';
}

function sizeResponsiveSurface(surface, { width, height }) {
  const ratio = Math.min(devicePixelRatio, 1920 / Math.max(width, height));
  const pixelsAcross = Math.max(1, Math.round(width * ratio));
  const pixelsDown = Math.max(1, Math.round(height * ratio));
  if (surface.width === pixelsAcross && surface.height === pixelsDown) return false;
  surface.width = pixelsAcross;
  surface.height = pixelsDown;
  return true;
}

function drawResponsiveTitle(surface, anchor, view) {
  const context = surface.getContext('2d');
  const paint = (time) => {
    const area = surface.getBoundingClientRect();
    const text = anchor?.getBoundingClientRect();
    if (!area.width || !area.height || (text && (!text.width || !text.height))) return;
    sizeResponsiveSurface(surface, area);
    const { width, height } = surface;
    const placement = text && {
      x: (text.left - area.left + text.width / 2) / area.width - .5,
      y: .5 - (text.top - area.top + text.height / 2) / area.height,
      width: Math.min(1, text.width / area.width),
      height: Math.min(1, text.height / area.height),
    };
    const frame = view.draw(width, height, time, undefined, placement);
    context.clearRect(0, 0, width, height);
    context.drawImage(frame, 0, 0);
  };
  paint.close = () => view.dispose();
  return paint;
}

function drawResponsiveCaption(surface, caption) {
  let paint;
  return time => {
    const area = surface.getBoundingClientRect();
    if (!area.width || !area.height) return;
    if (sizeResponsiveSurface(surface, area) || !paint) {
      paint = makeScene(surface, caption.data, undefined, undefined, caption.duration, { transparent: true });
    }
    paint(time);
  };
}

async function start() {
  const assets = unpack();
  for (const [id, index] of page.files) files.set(id, URL.createObjectURL(assets[index]));
  const embeddedMasks = new Map(page.masks.map(([id, mask]) => [id, { ...mask, blocks: mask.blocks.map(i => assets[i]) }]));
  useEmbeddedFonts(page.fonts);
  const items = Object.entries(page.tracks).map(([id, composition]) => ({
    id, timeline: restore(composition), caption: id === 'media' ? null : composition.layers[0],
  }));
  const backgrounds = [page.background, ...items.flatMap(item => timelineBackgrounds(item.timeline))].flatMap(backgroundLayers);
  const sources = backgroundImageSources(backgrounds);
  const fonts = new FontFace('Inter Variable', 'url("' + inter + '")', { weight: '100 900' });
  document.fonts.add(fonts);
  const [images] = await Promise.all([
    Promise.all(sources.map(async src => [src, await loadImage(src)])).then(entries => new Map(entries)),
    loadCaptionFonts(items.flatMap(item => timelineCaptions(item.timeline))),
    ...backgroundPatternLoads(backgrounds),
  ]);
  if (page.background) {
    const paint = makeScene(get('background'), null, page.background, images, 12, { transparent: true });
    if (backgroundLayers(page.background).some(movingBackground)) painters.push({ paint });
    else paint(0);
  }
  const responsiveSurfaces = [];
  for (const { id, timeline, caption } of items) {
    const surface = get(id);
    if (isSpatialText(caption?.kind)) {
      const anchor = document.querySelector('[data-text-anchor="' + id + '"]');
      const paint = drawResponsiveTitle(surface, anchor, await makeSpatialTextView(caption.kind, caption.data));
      responsiveSurfaces.push(surface);
      if (anchor) responsiveSurfaces.push(anchor);
      painters.push({ paint, duration: timeline.duration });
      continue;
    }
    if (id === 'extra') {
      responsiveSurfaces.push(surface);
      painters.push({ paint: drawResponsiveCaption(surface, caption), duration: timeline.duration });
      continue;
    }
    const cover = id === 'media' && surface.parentElement.classList.contains('art');
    const displayWidth = cover ? Math.max(surface.clientWidth, surface.clientHeight * 16 / 9) : surface.clientWidth;
    const width = Math.min(1600, Math.max(640, Math.ceil(displayWidth * devicePixelRatio / 16) * 16));
    surface.width = width;
    surface.height = width * 9 / 16;
    const paint = makeTimelineScene(surface, timeline, images, { preview: true, transparent: true, embeddedMasks });
    painters.push({ paint, duration: timeline.duration });
  }
  const total = Math.max(...items.map(item => item.timeline.duration), items.length ? 0 : 12);
  async function draw() {
    await Promise.all(painters.map(async ({ paint, duration }) => {
      const time = duration
        ? page.loop ? elapsed % duration : Math.min(elapsed, duration - 1 / 30)
        : elapsed;
      await paint.prepare?.(time, !paused);
      paint(time);
    }));
  }
  let pending = false;
  let resized = false;
  function schedule() {
    if (pending || (paused && !resized) || document.hidden) return;
    pending = true;
    requestAnimationFrame(now => frame(now).catch(fail));
  }
  async function frame(now) {
    let redraw = resized;
    resized = false;
    if (!paused && !document.hidden && (last == null || now - last >= 1000 / 30 - 1)) {
      if (last != null) elapsed += Math.max(0, now - last) / 1000;
      last = now;
      if (!page.loop && elapsed >= total) {
        paused = ended = true;
        syncButton();
      }
      redraw = true;
    }
    if (redraw) await draw();
    pending = false;
    schedule();
  }
  await draw();
  document.body.dataset.ready = 'true';
  if (!painters.length) {
    if (button) button.hidden = true;
    return;
  }
  if (button) {
    button.disabled = false;
    button.onclick = () => {
      if (ended) { elapsed = 0; ended = false; }
      paused = !paused;
      last = null;
      syncButton();
      schedule();
    };
  }
  const resize = new ResizeObserver(() => { resized = true; schedule(); });
  responsiveSurfaces.forEach(element => resize.observe(element));
  document.addEventListener('visibilitychange', () => { last = null; schedule(); });
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    paused = true;
    resize.disconnect();
    painters.forEach(({ paint }) => paint.close?.());
    files.forEach(url => URL.revokeObjectURL(url));
  });
  syncButton();
  schedule();
}

function fail(error) {
  paused = true;
  if (button) button.hidden = true;
  get('problem').textContent = error.message;
  document.body.dataset.ready = 'error';
}
start().catch(fail);
