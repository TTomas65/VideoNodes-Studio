import { loadImage } from './background';
import { dataUrl } from './project-archive';
import { localizedError } from './i18n';
import { textureCrop, textureMapKeys } from './texture-settings';

function runWorker(image, options, signal, progress) {
  const worker = new Worker(new URL('./texture-bake-worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    function finish(callback, value) {
      worker.terminate();
      signal.removeEventListener('abort', abort);
      callback(value);
    }
    const abort = () => finish(reject, signal.reason);
    const fail = () => finish(reject, localizedError('A textúratérképek generálása sikertelen.'));
    if (signal.aborted) { abort(); return; }
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.error) fail();
      else if (data.maps) finish(resolve, data.maps);
      else progress(data.progress);
    };
    worker.postMessage({ bytes: image.data.buffer, size: image.width, options }, [image.data.buffer]);
  });
}

const sources = new WeakMap();
function sourceImage(source) {
  if (!sources.has(source)) {
    sources.set(source, loadImage(source.src).catch((error) => { sources.delete(source); throw error; }));
  }
  return sources.get(source);
}

async function bakePixels(source, options, size, signal, progress) {
  const image = await sourceImage(source);
  signal.throwIfAborted();
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const crop = textureCrop(image.naturalWidth, image.naturalHeight, options);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, crop.x, crop.y, crop.size, crop.size, 0, 0, size, size);
  progress(.10);
  const maps = await runWorker(ctx.getImageData(0, 0, size, size), options, signal, progress);
  return { canvas, ctx, maps };
}

export async function bakeTexture(source, options, name, signal, progress) {
  const size = options.resolution;
  const { canvas, ctx, maps } = await bakePixels(source, options, size, signal, progress);
  const encoded = {};
  for (const [index, key] of textureMapKeys.entries()) {
    signal.throwIfAborted();
    ctx.putImageData(new ImageData(maps[key], size, size), 0, 0);
    delete maps[key];
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw localizedError('A textúratérképek generálása sikertelen.');
    encoded[key] = { src: await dataUrl(blob) };
    progress(.7 + .3 * (index + 1) / textureMapKeys.length);
  }
  signal.throwIfAborted();
  return { version: 1, name, resolution: size, maps: encoded };
}

export async function bakeTexturePreview(source, options, signal, size = 256) {
  const { maps } = await bakePixels(source, options, size, signal, () => {});
  signal.throwIfAborted();
  const image = (bytes) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    canvas.getContext('2d').putImageData(new ImageData(bytes, size, size), 0, 0);
    return canvas;
  };
  const packed = new Uint8ClampedArray(maps.ao.length);
  for (let i = 0; i < packed.length; i += 4) {
    packed[i] = maps.ao[i];
    packed[i + 1] = maps.roughness[i];
    packed[i + 2] = maps.metallic[i];
    packed[i + 3] = 255;
  }
  return { baseColor: image(maps.baseColor), normal: image(maps.normal), packed: image(packed) };
}
