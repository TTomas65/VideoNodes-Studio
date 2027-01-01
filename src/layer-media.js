import { accessBrowserStore } from './browser-store';
import { localizedError } from './i18n';

const mediaKit = () => import('mediabunny');
export const layerMediaStorageKey = (id) => `layer-editor/media/${id}`;
const extensions = {
  image: /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i,
  video: /\.(mp4|m4v|mov|webm|mkv|avi|mpeg|mpg|ogv)$/i,
  audio: /\.(aac|flac|m4a|mp3|oga|ogg|opus|wav|weba)$/i,
};

export function mediaFileFormat(fileName, mime) {
  const type = mime?.split('/')[1]?.split(/[;+]/)[0];
  const extension = fileName?.match(/\.([a-z0-9]{2,6})$/i)?.[1]?.toLowerCase();
  const format = (type === 'octet-stream' ? null : type) || extension;
  return format && ({ jpg: 'JPEG', 'x-icon': 'ICO', 'x-ms-bmp': 'BMP', 'x-wav': 'WAV', quicktime: 'MOV' }[format] ?? format.toUpperCase());
}

async function probeLayerMedia(blob, kind, fileName) {
  const info = { format: mediaFileFormat(fileName, blob.type), bytes: blob.size };
  if (kind === 'image') {
    const bitmap = await createImageBitmap(blob);
    Object.assign(info, { width: bitmap.width, height: bitmap.height });
    bitmap.close();
    return { duration: 0, hasAudio: false, info };
  }
  const { Input, BlobSource, ALL_FORMATS } = await mediaKit();
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const [video, audio, format, duration] = await Promise.all([
      input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack(), input.getFormat(), input.computeDuration(),
    ]);
    if ((kind === 'video' && !video) || (kind === 'audio' && !audio) || !(Number.isFinite(duration) && duration > 0)) {
      throw localizedError('Nem támogatott médiafájl: {0}', fileName);
    }
    info.format = { 'QuickTime File Format': 'MOV', Matroska: 'MKV', WAVE: 'WAV', 'MPEG Transport Stream': 'MPEG-TS' }[format.name] ?? format.name;
    await Promise.all([
      kind === 'video' && Promise.all([
        video.getDisplayWidth(), video.getDisplayHeight(), video.getCodec(), video.computePacketStats(36).catch(() => null),
      ]).then(([width, height, videoCodec, stats]) => Object.assign(info, { width, height, videoCodec, fps: stats?.averagePacketRate })).catch(() => {}),
      audio && Promise.all([audio.getCodec(), audio.getNumberOfChannels(), audio.getSampleRate()])
        .then(([audioCodec, channels, sampleRate]) => Object.assign(info, { audioCodec, channels, sampleRate })).catch(() => {}),
    ]);
    return { duration, hasAudio: Boolean(audio), info };
  } finally {
    input.dispose();
  }
}

export async function inspectLayerFile(file, accepted = Object.keys(extensions)) {
  const kind = Object.keys(extensions).find((type) => file.type.startsWith(`${type}/`)) ??
    Object.keys(extensions).find((type) => extensions[type].test(file.name));
  if (!accepted.includes(kind)) throw localizedError('Nem támogatott médiafájl: {0}', file.name);
  const data = await probeLayerMedia(file, kind, file.name);
  const asset = { id: crypto.randomUUID(), name: file.name, kind, ...data };
  await accessBrowserStore('readwrite', (store) => { store.put(file, layerMediaStorageKey(asset.id)); });
  return asset;
}

export async function readLayerFile(file, { signal } = {}) {
  // A synthesised sound is made from its code when it is first needed.
  if (file.load) return file.load();
  if (file.src) {
    const response = await fetch(file.src, { signal });
    if (response.ok) return response.blob();
  } else {
    const blob = await accessBrowserStore('readonly', (store) => {
      const request = store.get(layerMediaStorageKey(file.id));
      return () => request.result;
    });
    if (blob instanceof Blob) return blob;
  }
  throw localizedError('A médiafájl nem található: {0}', file.name);
}

const storedInfo = new Map();
const embeddedInfo = new WeakMap();

export function loadLayerFileInfo(file, kind) {
  if (file.info) return Promise.resolve(file.info);
  const cache = file.src ? embeddedInfo : storedInfo;
  const key = file.src ? file : file.id;
  if (!cache.has(key)) {
    cache.set(key, readLayerFile(file).then((blob) => probeLayerMedia(blob, kind, file.name))
      .then(({ info }) => info).catch(() => {
        cache.delete(key);
        return null;
      }));
  }
  return cache.get(key);
}

function mediaEvent(media, event) {
  return new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timer);
      media.removeEventListener(event, complete);
      media.removeEventListener('error', fail);
      error ? reject(error) : resolve();
    };
    const complete = () => finish();
    const fail = () => finish(new Error('Media decode failed'));
    const timer = setTimeout(fail, 12000);
    media.addEventListener(event, complete, { once: true });
    media.addEventListener('error', fail, { once: true });
  });
}

export function openVideoElement(blob, onError) {
  const video = document.createElement('video');
  video.defaultMuted = true;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const url = URL.createObjectURL(blob);
  if (onError) video.addEventListener('error', onError);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (onError) video.removeEventListener('error', onError);
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };
  video.src = url;
  return { video, close };
}

async function openNativeVideo(blob) {
  const { video, close } = openVideoElement(blob);
  try {
    if (video.readyState < 2) await mediaEvent(video, 'loadeddata');
  } catch (error) {
    close();
    throw error;
  }
  return { close, async at(time) {
    const next = Math.min(time, Math.max(0, video.duration - .001));
    if (Math.abs(video.currentTime - next) > .001) {
      const sought = mediaEvent(video, 'seeked');
      video.currentTime = next;
      await sought;
    }
    return video;
  } };
}

async function openVideo(blob, viewport, directVideo) {
  const { Input, BlobSource, ALL_FORMATS, CanvasSink, VideoSampleSink } = await mediaKit();
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack().catch(() => null);
  const firstTime = track && await track.canDecode().catch(() => false)
    ? await track.getFirstTimestamp().catch(() => null) : null;
  if (firstTime == null) {
    input.dispose();
    return openNativeVideo(blob);
  }
  // Rotated tracks use CanvasSink's metadata-aware conversion. Other GPU layers can sample
  // the decoder frame directly, including its YUV planes, without an RGBA canvas per video.
  const raw = directVideo && await track.getRotation() === 0;
  let width;
  if (!raw && viewport) {
    const [w, h] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight()]);
    const scale = Math.max(viewport.width / w, viewport.height / h);
    if (scale < 1) width = Math.max(1, Math.ceil(w * scale));
  }
  const sink = raw ? new VideoSampleSink(track) : new CanvasSink(track, { width, poolSize: 3, alpha: true });
  let iterator;
  let next;
  let previous;
  let frame;
  let closed = false;
  const release = () => { frame?.close(); frame = null; previous?.close?.(); previous = null; };
  const seek = async (time) => {
    release();
    next?.close?.();
    next = null;
    await iterator?.return();
    iterator = raw ? sink.samples(time) : sink.canvases(time);
    next = (await iterator.next()).value;
    if (!next || next.timestamp > time + 1e-7) previous = await (raw ? sink.getSample(time) : sink.getCanvas(time));
  };
  function close() {
    closed = true;
    release();
    next?.close?.();
    next = null;
    input.dispose();
    void iterator?.return().catch(() => {});
  }
  return { close, async at(time) {
    time = Math.max(firstTime, time);
    if (!iterator || !previous || time < previous.timestamp - 1e-7 || time > (next?.timestamp ?? previous.timestamp) + .75) {
      await seek(time);
    }
    while (next && next.timestamp <= time + 1e-7) {
      release();
      previous = next;
      next = null;
      next = (await iterator.next()).value;
    }
    if (closed) { close(); return null; }
    if (raw && previous) return frame ??= previous.toVideoFrame();
    return previous?.canvas;
  } };
}

const videoKey = (sceneIndex, id) => JSON.stringify([sceneIndex, id]);

export function createLayerMedia(viewport, directVideo = false) {
  const files = new Map();
  const images = new Map();
  const videos = new Map();
  const dispose = (resource) => resource.then((item) => item.close(), () => {});
  let closed = false;
  return {
    async frame(clip, time, sceneIndex, proxy, reader = clip.id) {
      const { file } = clip;
      const video = file.kind === 'video';
      const resources = video ? videos : images;
      const key = video ? videoKey(sceneIndex, reader) : file.id;
      if (!proxy && !files.has(file.id)) files.set(file.id, readLayerFile(file));
      if (!resources.has(key)) {
        resources.set(key, Promise.resolve(proxy ?? files.get(file.id)).then(async (blob) => {
          if (video) return openVideo(blob, viewport, directVideo);
          const w = file.info?.width, h = file.info?.height;
          const scale = viewport && w && h ? Math.max(viewport.width / w, viewport.height / h) : 1;
          const bitmap = await createImageBitmap(blob, scale < 1 ? { resizeWidth: Math.max(1, Math.ceil(w * scale)), resizeQuality: 'high' } : {});
          return { at: () => bitmap, close: () => bitmap.close() };
        }));
      }
      try {
        const resource = await resources.get(key);
        if (!closed) return await resource.at(time);
      } catch (issue) {
        if (issue.uiMessage) throw issue;
        const error = localizedError('A médiafájl nem játszható le: {0}', file.name);
        error.cause = issue;
        throw error;
      }
    },
    retain(scenes) {
      const active = new Set();
      const visibleFiles = new Set();
      for (const [scope, items] of scenes) for (const { clip, still, reader } of items) {
        if (clip.kind === 'video' && !still) active.add(videoKey(scope, reader ?? clip.id));
        if (clip.file) visibleFiles.add(clip.file.id);
      }
      for (const [key, resource] of videos) {
        if (active.has(key)) continue;
        dispose(resource);
        videos.delete(key);
      }
      for (const [id, resource] of images) if (!visibleFiles.has(id)) { dispose(resource); images.delete(id); }
      for (const id of files.keys()) if (!visibleFiles.has(id)) files.delete(id);
    },
    close() {
      closed = true;
      for (const resource of [...images.values(), ...videos.values()]) dispose(resource);
      images.clear();
      videos.clear();
      files.clear();
    },
  };
}
